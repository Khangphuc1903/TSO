-- Chạy trực tiếp trên Azure SQL Database (hoặc SSMS)
-- 1) Tạo bảng NaturalSearchQueries cho AI Natural Search (nếu chưa có)
IF OBJECT_ID(N'dbo.NaturalSearchQueries', N'U') IS NULL
BEGIN
    CREATE TABLE dbo.NaturalSearchQueries (
        QueryId       INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        UserId        INT NULL,
        PromptText    NVARCHAR(1000) NOT NULL,
        ParsedJson    NVARCHAR(MAX) NULL,
        SubjectId     INT NULL,
        GradeLevel    NVARCHAR(50) NULL,
        Gender        NVARCHAR(10) NULL,
        TeachingMode  NVARCHAR(20) NULL,
        PreferredDays NVARCHAR(50) NULL,
        PreferredTime NVARCHAR(50) NULL,
        MinPrice      DECIMAL(10, 0) NULL,
        MaxPrice      DECIMAL(10, 0) NULL,
        CreatedAt     DATETIME NOT NULL CONSTRAINT DF_NSQ_CreatedAt DEFAULT (GETDATE()),
        CONSTRAINT FK_NSQ_User    FOREIGN KEY (UserId)    REFERENCES dbo.Users(UserId),
        CONSTRAINT FK_NSQ_Subject FOREIGN KEY (SubjectId) REFERENCES dbo.Subjects(SubjectId)
    );
END
GO

-- 2) Bổ sung cột Điểm danh & Đánh giá học tập cho bảng LessonReports (báo cáo phụ huynh)
IF OBJECT_ID(N'dbo.LessonReports', N'U') IS NOT NULL AND COL_LENGTH('dbo.LessonReports', 'AttendanceStatus') IS NULL
    ALTER TABLE dbo.LessonReports
        ADD AttendanceStatus NVARCHAR(20) NOT NULL CONSTRAINT DF_LessonReports_Attendance DEFAULT (N'Present');
GO

IF OBJECT_ID(N'dbo.LessonReports', N'U') IS NOT NULL AND COL_LENGTH('dbo.LessonReports', 'PerformanceLevel') IS NULL
    ALTER TABLE dbo.LessonReports
        ADD PerformanceLevel NVARCHAR(30) NOT NULL CONSTRAINT DF_LessonReports_Performance DEFAULT (N'Good');
GO

-- Bổ sung cột lưu ảnh minh chứng chuyển khoản & thời điểm Admin xác nhận chi trả / hoàn tiền
IF COL_LENGTH('Payments', 'PayoutProofUrl') IS NULL
    ALTER TABLE Payments ADD PayoutProofUrl NVARCHAR(500) NULL;
IF COL_LENGTH('Refunds', 'RefundProofUrl') IS NULL
    ALTER TABLE Refunds ADD RefundProofUrl NVARCHAR(500) NULL;
IF COL_LENGTH('Refunds', 'AdminConfirmedAt') IS NULL
    ALTER TABLE Refunds ADD AdminConfirmedAt DATETIME2 NULL;
IF COL_LENGTH('SosRequests', 'RefundProofUrl') IS NULL
    ALTER TABLE SosRequests ADD RefundProofUrl NVARCHAR(500) NULL;
IF COL_LENGTH('SosRequests', 'RefundConfirmedAt') IS NULL
    ALTER TABLE SosRequests ADD RefundConfirmedAt DATETIME2 NULL;
IF COL_LENGTH('SosSessions', 'TutorPaidAt') IS NULL
    ALTER TABLE SosSessions ADD TutorPaidAt DATETIME2 NULL;
IF COL_LENGTH('SosSessions', 'PayoutProofUrl') IS NULL
    ALTER TABLE SosSessions ADD PayoutProofUrl NVARCHAR(500) NULL;
GO

-- Google Meet & Google Calendar cho từng buổi học
IF OBJECT_ID(N'dbo.Bookings', N'U') IS NOT NULL AND COL_LENGTH('dbo.Bookings', 'MeetingUrl') IS NULL
    ALTER TABLE dbo.Bookings ADD MeetingUrl NVARCHAR(500) NULL;
IF OBJECT_ID(N'dbo.Bookings', N'U') IS NOT NULL AND COL_LENGTH('dbo.Bookings', 'GoogleEventId') IS NULL
    ALTER TABLE dbo.Bookings ADD GoogleEventId NVARCHAR(200) NULL;
GO

-- Ví tiền gia sư & yêu cầu rút tiền
IF OBJECT_ID(N'dbo.TutorWithdrawalRequests', N'U') IS NULL AND OBJECT_ID(N'dbo.Users', N'U') IS NOT NULL
BEGIN
    CREATE TABLE dbo.TutorWithdrawalRequests (
        WithdrawalId INT IDENTITY(1,1) NOT NULL PRIMARY KEY,
        TutorId INT NOT NULL,
        Amount DECIMAL(12, 0) NOT NULL,
        BankCode NVARCHAR(30) NOT NULL,
        BankName NVARCHAR(150) NOT NULL,
        AccountNumber NVARCHAR(50) NOT NULL,
        AccountHolderName NVARCHAR(150) NOT NULL,
        QrCodeUrl NVARCHAR(500) NULL,
        Status NVARCHAR(20) NOT NULL CONSTRAINT DF_TWR_Status DEFAULT N'Pending',
        Note NVARCHAR(500) NULL,
        ProofUrl NVARCHAR(500) NULL,
        ProcessedByAdminId INT NULL,
        ProcessedAt DATETIME2 NULL,
        CreatedAt DATETIME2 NOT NULL CONSTRAINT DF_TWR_CreatedAt DEFAULT (GETUTCDATE()),
        CONSTRAINT FK_TWR_Tutor FOREIGN KEY (TutorId) REFERENCES dbo.Users(UserId)
    );
    CREATE INDEX IX_TWR_Tutor_Created ON dbo.TutorWithdrawalRequests(TutorId, CreatedAt DESC);
END
GO
