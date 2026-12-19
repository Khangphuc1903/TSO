using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;

namespace TutorPlatform.Services;

public class LessonReminderService : BackgroundService
{
    private readonly IServiceScopeFactory _scopes;
    private readonly ILogger<LessonReminderService> _logger;

    public LessonReminderService(IServiceScopeFactory scopes, ILogger<LessonReminderService> logger)
    {
        _scopes = scopes;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await SendReminders(stoppingToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Lesson reminder failed");
            }

            await Task.Delay(TimeSpan.FromMinutes(15), stoppingToken);
        }
    }

    private async Task SendReminders(CancellationToken cancellationToken)
    {
        using var scope = _scopes.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<TutorPlatformDbContext>();
        var notifications = scope.ServiceProvider.GetRequiredService<NotificationService>();
        var today = DateOnly.FromDateTime(DateTime.Today);

        var bookings = await db.Bookings
            .Where(b => b.ScheduledDate == today && (b.Status == "Confirmed" || b.Status == "Pending"))
            .ToListAsync(cancellationToken);

        foreach (var booking in bookings)
        {
            var exists = await db.Notifications.AnyAsync(n =>
                n.Type == "LessonReminder" &&
                n.RelatedEntityType == "Booking" &&
                n.RelatedEntityId == booking.BookingId, cancellationToken);
            if (exists) continue;

            var body = $"Hôm nay bạn có buổi học lúc {booking.StartTime:HH\\:mm}.";
            await notifications.NotifyAsync(booking.StudentId, "LessonReminder", "Nhắc lịch học hôm nay", body, "Booking", booking.BookingId, cancellationToken);
            await notifications.NotifyAsync(booking.TutorId, "LessonReminder", "Nhắc lịch dạy hôm nay", body, "Booking", booking.BookingId, cancellationToken);
        }

        await SendMonthlyPaymentRemindersAsync(db, notifications, cancellationToken);
    }

    private static async Task SendMonthlyPaymentRemindersAsync(
        TutorPlatformDbContext db,
        NotificationService notifications,
        CancellationToken cancellationToken)
    {
        var vnNow = DateTime.UtcNow.AddHours(7);
        var vnToday = DateOnly.FromDateTime(vnNow);

        // Nhắc theo chu kỳ 1 tháng tính từ đúng ngày đặt lịch (không cố định mùng 1-5 và không tách ngang giữa tháng)
        var pendingBookings = await db.Bookings
            .AsNoTracking()
            .Where(b =>
                b.Status == "Pending" &&
                b.Price > 0 &&
                b.ScheduledDate >= vnToday)
            .OrderBy(b => b.ScheduledDate)
            .Select(b => new
            {
                b.BookingId,
                b.StudentId,
                b.TutorId,
                b.SubjectId,
                b.ScheduledDate,
                b.Price,
                b.CreatedAt
            })
            .ToListAsync(cancellationToken);

        foreach (var group in pendingBookings.GroupBy(b => new
        {
            b.StudentId,
            b.TutorId,
            b.SubjectId,
            BookingDate = DateOnly.FromDateTime(DateTime.SpecifyKind(b.CreatedAt, DateTimeKind.Utc).AddHours(7))
        }))
        {
            var firstPending = group.First();
            var anchor = firstPending.ScheduledDate >= group.Key.BookingDate &&
                         firstPending.ScheduledDate <= group.Key.BookingDate.AddDays(7)
                ? group.Key.BookingDate
                : firstPending.ScheduledDate;
            int cycleIdx = 0;
            while (firstPending.ScheduledDate >= anchor.AddMonths(cycleIdx + 1))
                cycleIdx++;
            var cycleStart = anchor.AddMonths(cycleIdx);
            var cycleEnd = anchor.AddMonths(cycleIdx + 1);

            // Kiểm tra xem học viên đã hoàn thành hết các buổi trước chu kỳ này chưa, hoặc đã cận ngày bắt đầu chu kỳ (trước <= 3 ngày)
            var hasUnfinishedBefore = await db.Bookings.AnyAsync(b =>
                b.StudentId == group.Key.StudentId &&
                b.TutorId == group.Key.TutorId &&
                b.SubjectId == group.Key.SubjectId &&
                b.ScheduledDate < cycleStart &&
                (b.Status == "Pending" || b.Status == "AwaitingTutor" || b.Status == "Confirmed"), cancellationToken);

            var hasCompletedBefore = await db.Bookings.AnyAsync(b =>
                b.StudentId == group.Key.StudentId &&
                b.TutorId == group.Key.TutorId &&
                b.SubjectId == group.Key.SubjectId &&
                b.ScheduledDate < cycleStart &&
                b.Status == "Completed", cancellationToken);

            var isDueSoon = vnToday >= cycleStart.AddDays(-3) && vnToday <= cycleStart;
            var finishedPreviousMonth = hasCompletedBefore && !hasUnfinishedBefore;

            if (!isDueSoon && !finishedPreviousMonth)
                continue;

            var cycleBookings = group.Where(b => b.ScheduledDate < cycleEnd).ToList();
            var cycleTotal = cycleBookings.Sum(b => b.Price);
            var cycleEntityId = firstPending.BookingId;

            var alreadySent = await db.Notifications.AnyAsync(n =>
                n.UserId == group.Key.StudentId &&
                n.Type == "MonthlyPaymentReminder" &&
                n.RelatedEntityType == "MonthlyBilling" &&
                n.RelatedEntityId == cycleEntityId, cancellationToken);
            if (alreadySent) continue;

            var endDisplay = cycleEnd.AddDays(-1);
            var title = $"Nhắc nộp học phí chu kỳ {cycleStart:dd/MM} – {endDisplay:dd/MM/yyyy}";
            var body = finishedPreviousMonth
                ? $"Bạn đã học xong chu kỳ tháng trước! Chu kỳ tiếp theo ({cycleStart:dd/MM} – {endDisplay:dd/MM/yyyy}) có {cycleBookings.Count} buổi chờ thanh toán ({cycleTotal:N0} ₫). Bạn có thể nộp 1 tháng tiếp theo hoặc nộp hết gói."
                : $"Sắp đến kỳ học mới ({cycleStart:dd/MM} – {endDisplay:dd/MM/yyyy}): bạn có {cycleBookings.Count} buổi chờ thanh toán ({cycleTotal:N0} ₫). Bạn có thể nộp 1 tháng tiếp theo hoặc nộp hết gói.";

            await notifications.NotifyAsync(
                group.Key.StudentId,
                "MonthlyPaymentReminder",
                title,
                body,
                "MonthlyBilling",
                cycleEntityId,
                cancellationToken);
        }
    }
}
