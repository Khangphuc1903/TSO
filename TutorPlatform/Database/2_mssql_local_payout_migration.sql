-- =============================================================================
-- TSO: ký quỹ học phí theo kỳ 1 tháng và chi hộ payOS - bản SQL Server (máy cá nhân)
--
-- Cách chạy: mở bằng SSMS > chọn database TutorPlatformDB ở ô Available Databases > Execute.
-- Chạy lại nhiều lần được: chỉ thêm bảng, cột, cấu hình còn thiếu; không xóa hay ghi đè dữ liệu cũ.
-- Backend cũng chạy chính file này lúc khởi động (TutorPlatformDbContext.EnsurePayoutSchemaAsync),
-- nên không dùng GO. Câu lệnh đọc cột vừa thêm phải bọc trong EXEC, nếu không SQL Server báo lỗi biên dịch.
-- Sửa file này thì sửa cả 1_supabase_postgres_payout_migration.sql.
-- =============================================================================
SET NOCOUNT ON;
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;

IF OBJECT_ID(N'dbo.Bookings', N'U') IS NULL OR OBJECT_ID(N'dbo.Users', N'U') IS NULL
BEGIN
    RAISERROR(N'Không thấy bảng dbo.Bookings hoặc dbo.Users. Hãy chọn đúng database TutorPlatformDB rồi chạy lại.', 16, 1);
    RETURN;
END;

-- 1. Bookings: kỳ học 1 tháng và trạng thái đóng băng ký quỹ
IF COL_LENGTH(N'dbo.Bookings', N'SeriesId') IS NULL
    ALTER TABLE dbo.Bookings ADD SeriesId NVARCHAR(64) NULL;
IF COL_LENGTH(N'dbo.Bookings', N'BillingCycleIndex') IS NULL
    ALTER TABLE dbo.Bookings ADD BillingCycleIndex INT NOT NULL CONSTRAINT DF_Bookings_BillingCycleIndex DEFAULT (0);
IF COL_LENGTH(N'dbo.Bookings', N'EscrowDisputeFrozen') IS NULL
    ALTER TABLE dbo.Bookings ADD EscrowDisputeFrozen BIT NOT NULL CONSTRAINT DF_Bookings_EscrowDisputeFrozen DEFAULT (0);
IF COL_LENGTH(N'dbo.Bookings', N'EscrowAdminReleased') IS NULL
    ALTER TABLE dbo.Bookings ADD EscrowAdminReleased BIT NOT NULL CONSTRAINT DF_Bookings_EscrowAdminReleased DEFAULT (0);

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_Bookings_SeriesId' AND object_id = OBJECT_ID(N'dbo.Bookings'))
    EXEC(N'CREATE INDEX IX_Bookings_SeriesId ON dbo.Bookings (SeriesId) WHERE SeriesId IS NOT NULL;');

-- 2. Minh chứng và thời điểm đối soát trên các bảng thanh toán, hoàn tiền, SOS
IF OBJECT_ID(N'dbo.Payments', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.Payments', N'TutorPaidAt') IS NULL
        ALTER TABLE dbo.Payments ADD TutorPaidAt DATETIME NULL;
    IF COL_LENGTH(N'dbo.Payments', N'PayoutProofUrl') IS NULL
        ALTER TABLE dbo.Payments ADD PayoutProofUrl NVARCHAR(500) NULL;
END;

IF OBJECT_ID(N'dbo.Refunds', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.Refunds', N'RefundProofUrl') IS NULL
        ALTER TABLE dbo.Refunds ADD RefundProofUrl NVARCHAR(500) NULL;
    IF COL_LENGTH(N'dbo.Refunds', N'AdminConfirmedAt') IS NULL
        ALTER TABLE dbo.Refunds ADD AdminConfirmedAt DATETIME2 NULL;
END;

IF OBJECT_ID(N'dbo.SosRequests', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.SosRequests', N'RefundProofUrl') IS NULL
        ALTER TABLE dbo.SosRequests ADD RefundProofUrl NVARCHAR(500) NULL;
    IF COL_LENGTH(N'dbo.SosRequests', N'RefundConfirmedAt') IS NULL
        ALTER TABLE dbo.SosRequests ADD RefundConfirmedAt DATETIME2 NULL;
END;

IF OBJECT_ID(N'dbo.SosSessions', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH(N'dbo.SosSessions', N'TutorPaidAt') IS NULL
        ALTER TABLE dbo.SosSessions ADD TutorPaidAt DATETIME2 NULL;
    IF COL_LENGTH(N'dbo.SosSessions', N'PayoutProofUrl') IS NULL
        ALTER TABLE dbo.SosSessions ADD PayoutProofUrl NVARCHAR(500) NULL;
END;

-- 3. TutorWithdrawalRequests: lệnh rút tiền của gia sư
IF OBJECT_ID(N'dbo.TutorWithdrawalRequests', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.TutorWithdrawalRequests (
        WithdrawalId       INT IDENTITY(1,1) NOT NULL CONSTRAINT PK_TutorWithdrawalRequests PRIMARY KEY,
        TutorId            INT            NOT NULL,
        Amount             DECIMAL(12, 0) NOT NULL,
        BankCode           NVARCHAR(30)   NOT NULL,
        BankName           NVARCHAR(150)  NOT NULL,
        AccountNumber      NVARCHAR(50)   NOT NULL,
        AccountHolderName  NVARCHAR(150)  NOT NULL,
        QrCodeUrl          NVARCHAR(500)  NULL,
        Status             NVARCHAR(20)   NOT NULL CONSTRAINT DF_TWR_Status DEFAULT (N'Pending'),
        Note               NVARCHAR(500)  NULL,
        ProofUrl           NVARCHAR(500)  NULL,
        ProcessedByAdminId INT            NULL,
        ProcessedAt        DATETIME2      NULL,
        CreatedAt          DATETIME2      NOT NULL CONSTRAINT DF_TWR_CreatedAt DEFAULT (GETUTCDATE()),
        CONSTRAINT FK_TWR_Tutor FOREIGN KEY (TutorId) REFERENCES dbo.Users (UserId)
    );
END;

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TWR_Tutor_Created' AND object_id = OBJECT_ID(N'dbo.TutorWithdrawalRequests'))
    CREATE INDEX IX_TWR_Tutor_Created ON dbo.TutorWithdrawalRequests (TutorId, CreatedAt DESC);

-- Theo dõi tiến trình chuyển tiền qua payOS
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'DisbursementMode') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD DisbursementMode NVARCHAR(30) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'ProgressStep') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD ProgressStep INT NOT NULL CONSTRAINT DF_TWR_ProgressStep DEFAULT (1);
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'PayOsPayoutId') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD PayOsPayoutId NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'PayOsTransactionState') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD PayOsTransactionState NVARCHAR(30) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'BankReferenceId') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD BankReferenceId NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'VerifiedAccountName') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD VerifiedAccountName NVARCHAR(150) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'IdempotencyKey') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD IdempotencyKey NVARCHAR(100) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'DisbursementError') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD DisbursementError NVARCHAR(500) NULL;
IF COL_LENGTH(N'dbo.TutorWithdrawalRequests', N'SubmittedToBankAt') IS NULL
    ALTER TABLE dbo.TutorWithdrawalRequests ADD SubmittedToBankAt DATETIME2 NULL;

-- Mỗi khóa chống trùng chỉ thuộc về một lệnh rút
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'UX_TutorWithdrawalRequests_IdempotencyKey' AND object_id = OBJECT_ID(N'dbo.TutorWithdrawalRequests'))
    EXEC(N'CREATE UNIQUE INDEX UX_TutorWithdrawalRequests_IdempotencyKey
           ON dbo.TutorWithdrawalRequests (IdempotencyKey) WHERE IdempotencyKey IS NOT NULL;');

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = N'IX_TutorWithdrawalRequests_Status' AND object_id = OBJECT_ID(N'dbo.TutorWithdrawalRequests'))
    CREATE INDEX IX_TutorWithdrawalRequests_Status ON dbo.TutorWithdrawalRequests (Status);

-- Lệnh rút có từ trước khi có thanh tiến trình 4 bước
EXEC(N'UPDATE dbo.TutorWithdrawalRequests SET ProgressStep = 4 WHERE Status = N''Approved'' AND ProgressStep < 4;
       UPDATE dbo.TutorWithdrawalRequests SET ProgressStep = 2 WHERE Status = N''Pending'' AND ProgressStep < 2;');

-- 4. Cấu hình mặc định. Giá trị Admin đã sửa được giữ nguyên.
IF OBJECT_ID(N'dbo.PlatformSettings', N'U') IS NOT NULL
    INSERT INTO dbo.PlatformSettings (SettingKey, SettingValue, Description, UpdatedAt)
    SELECT s.SettingKey, s.SettingValue, s.Description, GETUTCDATE()
    FROM (VALUES
        (N'AutoDisbursementEnabled', N'true',
         N'Tự động chuyển tiền rút ví qua payOS (true/false). Đặt false thì mọi lệnh rút đều chờ Admin duyệt.'),
        (N'MinimumWithdrawalAmount', N'100000',
         N'Số tiền tối thiểu mỗi lần gia sư rút ví (VNĐ).'),
        (N'MaximumWithdrawalsPerDay', N'2',
         N'Số lần rút ví tối đa mỗi ngày của một gia sư, tính theo giờ Việt Nam.'),
        (N'AutoDisbursementDailyLimit', N'3000000',
         N'Tổng tiền tự động chuyển tối đa mỗi ngày cho một gia sư (VNĐ). Vượt mức này thì Admin duyệt xong hệ thống mới chuyển.')
    ) AS s (SettingKey, SettingValue, Description)
    WHERE NOT EXISTS (SELECT 1 FROM dbo.PlatformSettings p WHERE p.SettingKey = s.SettingKey);
