-- =============================================================================
-- BỔ SUNG SCHEMA: CHI TRẢ 3 PHẦN & ẢNH MINH CHỨNG CHUYỂN KHOẢN (SQL SERVER)
-- Có kiểm tra OBJECT_ID & COL_LENGTH nên chạy lại nhiều lần không bị lỗi.
-- =============================================================================

-- 1. Bảng Payments: lưu ảnh minh chứng Admin chuyển tiền buổi học cho gia sư
IF OBJECT_ID(N'dbo.Payments', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Payments', 'TutorPaidAt') IS NULL
        ALTER TABLE dbo.Payments ADD TutorPaidAt DATETIME2 NULL;
    IF COL_LENGTH('dbo.Payments', 'PayoutProofUrl') IS NULL
        ALTER TABLE dbo.Payments ADD PayoutProofUrl NVARCHAR(500) NULL;
END
GO

-- 2. Bảng Refunds: lưu ảnh minh chứng & thời điểm Admin chuyển hoàn tiền hủy buổi
IF OBJECT_ID(N'dbo.Refunds', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Refunds', 'RefundProofUrl') IS NULL
        ALTER TABLE dbo.Refunds ADD RefundProofUrl NVARCHAR(500) NULL;
    IF COL_LENGTH('dbo.Refunds', 'AdminConfirmedAt') IS NULL
        ALTER TABLE dbo.Refunds ADD AdminConfirmedAt DATETIME2 NULL;
END
GO

-- 3. Bảng SosRequests: lưu ảnh minh chứng & thời điểm Admin hoàn phí SOS (hết 30p hoặc học viên tự hủy)
IF OBJECT_ID(N'dbo.SosRequests', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.SosRequests', 'RefundProofUrl') IS NULL
        ALTER TABLE dbo.SosRequests ADD RefundProofUrl NVARCHAR(500) NULL;
    IF COL_LENGTH('dbo.SosRequests', 'RefundConfirmedAt') IS NULL
        ALTER TABLE dbo.SosRequests ADD RefundConfirmedAt DATETIME2 NULL;
END
GO

-- 4. Bảng SosSessions: lưu ảnh minh chứng & thời điểm Admin chuyển thù lao cứu viện SOS cho gia sư
IF OBJECT_ID(N'dbo.SosSessions', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.SosSessions', 'TutorPaidAt') IS NULL
        ALTER TABLE dbo.SosSessions ADD TutorPaidAt DATETIME2 NULL;
    IF COL_LENGTH('dbo.SosSessions', 'PayoutProofUrl') IS NULL
        ALTER TABLE dbo.SosSessions ADD PayoutProofUrl NVARCHAR(500) NULL;
END
GO
