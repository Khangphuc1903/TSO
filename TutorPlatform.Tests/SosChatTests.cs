using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.Model;

namespace TutorPlatform.Tests;

public class SosChatTests
{
    private static TutorPlatformDbContext DbWithSession(int minutesLeft)
    {
        var db = TestSupport.CreateDb();
        var now = DateTime.UtcNow;
        db.SosRequests.Add(new SosRequest
        {
            RequestId = 1, StudentId = 10, SubjectId = 1, ImageUrl = "/a.jpg", FeeAmount = 25000m,
            Status = "Claimed", PaymentStatus = "Paid", CreatedAt = now, ExpiresAt = now.AddMinutes(10)
        });
        db.SosSessions.Add(new SosSession
        {
            SessionId = 5, RequestId = 1, StudentId = 10, TutorId = 20, StartedAt = now, DurationMinutes = 15,
            EndedAt = minutesLeft > 0 ? null : now, FeeAmount = 25000m, PayoutStatus = "Pending"
        });
        db.SaveChanges();
        return db;
    }

    [Fact]
    public async Task Messages_AreStoredInSosTableOnly_AndSeenByBothSides()
    {
        using var db = DbWithSession(10);
        var sos = TestSupport.Sos(db);

        await sos.SendMessageAsync(10, 5, " Em chào thầy ", null, default);
        await sos.SendMessageAsync(20, 5, "Chào em", null, default);

        foreach (var userId in new[] { 10, 20 })
        {
            var list = await sos.ListMessagesAsync(userId, 5, default);
            Assert.Equal(new[] { "Em chào thầy", "Chào em" }, list.Select(m => m.Content));
            Assert.All(list, m => Assert.Equal(DateTimeKind.Utc, m.SentAt.Kind));
        }
        Assert.Empty(await db.Messages.ToListAsync());
        Assert.Empty(await db.Conversations.ToListAsync());
    }

    [Fact]
    public async Task Outsider_CannotReadOrSend()
    {
        using var db = DbWithSession(10);
        var sos = TestSupport.Sos(db);
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => sos.ListMessagesAsync(11, 5, default));
        await Assert.ThrowsAsync<UnauthorizedAccessException>(() => sos.SendMessageAsync(11, 5, "x", null, default));
    }

    [Fact]
    public async Task EndedSession_CanReadButNotSend()
    {
        using var db = DbWithSession(0);
        var sos = TestSupport.Sos(db);
        await Assert.ThrowsAsync<InvalidOperationException>(() => sos.SendMessageAsync(10, 5, "x", null, default));
        Assert.Empty(await sos.ListMessagesAsync(10, 5, default));
    }

    [Fact]
    public async Task PaymentHistory_ReturnsUtcTimesAndLessonDate()
    {
        using var db = TestSupport.CreateDb();
        var start = TestSupport.NoonVn(3);
        TestSupport.AddBooking(db, 1, "Confirmed", start, "Success");
        var payment = await db.Payments.SingleAsync();
        // SQL Server trả DateTime không kèm Kind.
        payment.CreatedAt = DateTime.SpecifyKind(payment.CreatedAt, DateTimeKind.Unspecified);
        payment.PaidAt = payment.CreatedAt;
        await db.SaveChangesAsync();

        var row = Assert.Single(await TestSupport.Payments(db).GetMyPaymentsAsync(10));

        Assert.Equal(DateTimeKind.Utc, row.CreatedAt.Kind);
        Assert.Equal(DateTimeKind.Utc, row.PaidAt!.Value.Kind);
        Assert.Equal(DateOnly.FromDateTime(start), row.ScheduledDate);
        Assert.Equal(new TimeOnly(12, 0), row.StartTime);
    }
}
