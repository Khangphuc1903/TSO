using Microsoft.EntityFrameworkCore;
using TutorPlatform.DTOs;
using TutorPlatform.Model;
using TutorPlatform.Services;
using static TutorPlatform.Tests.TestSupport;

namespace TutorPlatform.Tests;

public class PaymentDeadlineTests
{
    [Fact]
    public async Task ApprovedPackage_FirstMonthDueIn12Hours_LaterMonthDue3DaysBeforeItsFirstLesson()
    {
        using var db = CreateDb();
        // Gói 1 buổi/tuần: các tuần 0–3 thuộc tháng đầu, tuần 5 và 6 thuộc tháng thứ hai.
        var weeks = new[] { 0, 1, 2, 3, 5, 6 };
        var bookings = weeks.Select((w, i) => AddBooking(db, 100 + i, "AwaitingTutor", NoonVn(3 + 7 * w))).ToList();

        Assert.Equal(weeks.Length, (await Bookings(db).ConfirmBatchAsync(20, bookings.Select(b => b.BookingId).ToList())).ConfirmedCount);

        foreach (var first in bookings.Take(4))
            Assert.InRange((first.PaymentDeadlineAt!.Value - DateTime.UtcNow).TotalHours, 11.9, 12.1);
        var expected = NoonVn(3 + 7 * 5).AddHours(-7).AddDays(-3);
        Assert.Equal(expected, bookings[4].PaymentDeadlineAt);
        Assert.Equal(expected, bookings[5].PaymentDeadlineAt);
    }

    [Fact]
    public async Task LaterMonth_SurvivesAfter12Hours_AndIsCancelledOnlyAfterItsOwnDeadline()
    {
        using var db = CreateDb();
        AddBooking(db, 100, "AwaitingTutor", NoonVn(3));
        var later = AddBooking(db, 101, "AwaitingTutor", NoonVn(45));
        var service = Bookings(db);
        await service.ConfirmBatchAsync(20, new[] { 100, 101 });
        db.Bookings.Single(b => b.BookingId == 100).PaymentDeadlineAt = DateTime.UtcNow.AddMinutes(-1);
        db.SaveChanges();

        Assert.Equal(1, await service.CancelExpiredUnpaidBookingsAsync());
        Assert.Equal("Pending", later.Status);

        later.PaymentDeadlineAt = DateTime.UtcNow.AddMinutes(-1);
        db.SaveChanges();
        Assert.Equal(1, await service.CancelExpiredUnpaidBookingsAsync());
        Assert.Equal("Cancelled", later.Status);
    }

    [Fact]
    public async Task GroupPackage_LaterMonthUsesSameRule()
    {
        using var db = CreateDb();
        var firstDate = DateOnly.FromDateTime(NoonVn(3));
        var iso = firstDate.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)firstDate.DayOfWeek;
        db.AvailabilitySlots.Add(new AvailabilitySlot
        {
            SlotId = 1, TutorId = 20, DayOfWeek = iso, IsRecurring = true,
            StartTime = new TimeOnly(12, 0), EndTime = new TimeOnly(13, 0)
        });
        db.SaveChanges();

        var result = await Bookings(db).CreateFromSlotAsync(10, new CreateBookingDto
        {
            TutorId = 20, SlotId = 1, SubjectId = 1, ScheduledDate = firstDate, LearningType = "Group",
            IsRecurringPackage = true, RecurringMonths = 2
        });

        Assert.True(result.Success, result.Message);
        var monthTwoStart = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7)).AddMonths(1);
        var monthTwo = db.Bookings.Where(b => b.ScheduledDate >= monthTwoStart).OrderBy(b => b.ScheduledDate).ToList();
        Assert.NotEmpty(monthTwo);
        var expected = monthTwo[0].ScheduledDate.ToDateTime(new TimeOnly(12, 0)).AddHours(-7).AddDays(-3);
        Assert.All(monthTwo, b => Assert.Equal(expected, b.PaymentDeadlineAt));
        Assert.All(db.Bookings.Where(b => b.ScheduledDate < monthTwoStart).ToList(),
            b => Assert.InRange((b.PaymentDeadlineAt!.Value - DateTime.UtcNow).TotalHours, 11.9, 12.1));
    }

    [Fact]
    public async Task Confirm_AfterLessonTimePassed_IsRefused()
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, "AwaitingTutor", NoonVn(-2));

        Assert.Equal(400, (await Bookings(db).ConfirmAsync(20, 100, default)).StatusCode);
        Assert.Equal("AwaitingTutor", booking.Status);
    }

    [Fact]
    public void Deadline_NeverLaterThanLessonStart()
    {
        var now = new DateTime(2027, 1, 1, 0, 0, 0, DateTimeKind.Utc);
        var lessonVn = now.AddHours(7 + 5);
        Assert.Equal(now.AddHours(5), BillingCycle.PaymentDeadlineUtc(now, lessonVn, 0, lessonVn));
    }

    [Fact]
    public async Task Reminder_SentOncePerMonth_AndNotForFreshlyApprovedLessons()
    {
        using var db = CreateDb();
        foreach (var id in new[] { 100, 101 })
            AddBooking(db, id, "Pending", NoonVn(3 + id - 100)).PaymentDeadlineAt = DateTime.UtcNow.Date.AddDays(1).AddHours(DateTime.UtcNow.Hour - 2);
        AddBooking(db, 102, "Pending", NoonVn(3)).PaymentDeadlineAt = DateTime.UtcNow.AddHours(12);
        db.SaveChanges();
        var service = Bookings(db);

        Assert.Equal(1, await service.RemindUpcomingPaymentDeadlinesAsync());
        Assert.Equal(0, await service.RemindUpcomingPaymentDeadlinesAsync());
        Assert.Contains("2 buổi học", (await db.Notifications.SingleAsync()).Content);
    }
}
