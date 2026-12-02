-- =============================================================================
-- BỔ SUNG SCHEMA: GOOGLE MEET & GOOGLE CALENDAR CHO BUỔI HỌC (SQL SERVER)
-- Có kiểm tra OBJECT_ID & COL_LENGTH nên chạy lại nhiều lần không bị lỗi.
-- =============================================================================

IF OBJECT_ID(N'dbo.Bookings', N'U') IS NOT NULL
BEGIN
    IF COL_LENGTH('dbo.Bookings', 'MeetingUrl') IS NULL
        ALTER TABLE dbo.Bookings ADD MeetingUrl NVARCHAR(500) NULL;
    IF COL_LENGTH('dbo.Bookings', 'GoogleEventId') IS NULL
        ALTER TABLE dbo.Bookings ADD GoogleEventId NVARCHAR(200) NULL;
END
GO
