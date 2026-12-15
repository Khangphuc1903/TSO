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
        // Chỉ gửi nhắc thanh toán học phí vào đầu tháng (từ mùng 1 đến mùng 5)
        if (vnNow.Day > 5) return;

        var monthStart = new DateOnly(vnNow.Year, vnNow.Month, 1);
        var monthEnd = monthStart.AddMonths(1).AddDays(-1);
        var monthKeyId = vnNow.Year * 100 + vnNow.Month;

        var pendingByStudent = await db.Bookings
            .AsNoTracking()
            .Where(b =>
                b.Status == "Pending" &&
                b.Price > 0 &&
                b.ScheduledDate >= monthStart &&
                b.ScheduledDate <= monthEnd)
            .GroupBy(b => b.StudentId)
            .Select(g => new
            {
                StudentId = g.Key,
                Count = g.Count(),
                Total = g.Sum(x => x.Price)
            })
            .ToListAsync(cancellationToken);

        foreach (var item in pendingByStudent)
        {
            var alreadySent = await db.Notifications.AnyAsync(n =>
                n.UserId == item.StudentId &&
                n.Type == "MonthlyPaymentReminder" &&
                n.RelatedEntityType == "MonthlyBilling" &&
                n.RelatedEntityId == monthKeyId, cancellationToken);

            if (alreadySent) continue;

            var title = $"Nhắc thanh toán học phí tháng {vnNow.Month:00}/{vnNow.Year}";
            var body = $"Đầu tháng {vnNow.Month:00}/{vnNow.Year}: bạn có {item.Count} buổi học chờ thanh toán (tổng {item.Total:N0} ₫). Vui lòng thanh toán theo tháng để giữ lịch học.";
            await notifications.NotifyAsync(
                item.StudentId,
                "MonthlyPaymentReminder",
                title,
                body,
                "MonthlyBilling",
                monthKeyId,
                cancellationToken);
        }
    }
}
