using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TutorPlatform.Datas;
using TutorPlatform.Hubs;
using TutorPlatform.Model;
using TutorPlatform.Services;

namespace TutorPlatform.Tests;

public class WalletServiceTests
{
    [Fact]
    public async Task Wallet_HoldsWholeMonthInEscrow_ThenHandlesWithdrawalLifecycle()
    {
        await using var db = CreateDb();
        SeedWalletScenario(db);
        var service = new WalletService(db, new NotificationService(db, new TestHubContext()));

        var initial = await service.GetTutorWalletAsync(20);
        // Booking 101 Completed (200,000 * 80% = 160,000) and 102 Confirmed (100,000 * 80% = 80,000) share one month.
        // One lesson is still open, so both stay in escrow.
        Assert.Equal(0m, initial.AvailableBalance);
        Assert.Equal(240000m, initial.EscrowBalance);
        Assert.Equal(60000m, initial.TotalPlatformFee);
        var tooEarly = await service.CreateWithdrawalRequestAsync(20, new CreateWithdrawalRequestDto { Amount = 100000m });
        Assert.False(tooEarly.Success);

        // Finishing the last lesson unlocks the whole month
        db.Bookings.Single(b => b.BookingId == 102).Status = "Completed";
        await db.SaveChangesAsync();
        var unlocked = await service.GetTutorWalletAsync(20);
        Assert.Equal(240000m, unlocked.AvailableBalance);
        Assert.Equal(0m, unlocked.EscrowBalance);

        // Request exceeding available balance must fail
        var tooHigh = await service.CreateWithdrawalRequestAsync(20, new CreateWithdrawalRequestDto { Amount = 250000m });
        Assert.False(tooHigh.Success);

        // Valid request (100,000) moves to pending
        var created = await service.CreateWithdrawalRequestAsync(20, new CreateWithdrawalRequestDto { Amount = 100000m, Note = "Test" });
        Assert.True(created.Success);
        Assert.NotNull(created.Data);

        var afterRequest = await service.GetTutorWalletAsync(20);
        Assert.Equal(140000m, afterRequest.AvailableBalance);
        Assert.Equal(100000m, afterRequest.PendingWithdrawalAmount);

        // Rejecting restores available balance
        var rejected = await service.RejectWithdrawalAsync(1, created.Data!.WithdrawalId, "Sai STK");
        Assert.True(rejected.Success);

        var afterReject = await service.GetTutorWalletAsync(20);
        Assert.Equal(240000m, afterReject.AvailableBalance);
        Assert.Equal(0m, afterReject.PendingWithdrawalAmount);

        // Second request approved moves to TotalWithdrawn
        var second = await service.CreateWithdrawalRequestAsync(20, new CreateWithdrawalRequestDto { Amount = 120000m });
        Assert.True(second.Success);
        var approved = await service.ApproveWithdrawalAsync(1, second.Data!.WithdrawalId, "/uploads/payout-proofs/proof.png");
        Assert.True(approved.Success);

        var afterApprove = await service.GetTutorWalletAsync(20);
        Assert.Equal(120000m, afterApprove.AvailableBalance);
        Assert.Equal(0m, afterApprove.PendingWithdrawalAmount);
        Assert.Equal(120000m, afterApprove.TotalWithdrawn);
    }

    private static TutorPlatformDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<TutorPlatformDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        return new TutorPlatformDbContext(options);
    }

    private static void SeedWalletScenario(TutorPlatformDbContext db)
    {
        var student = new User { UserId = 10, FullName = "Học Viên", Email = "s@test.com", PasswordHash = "x", RoleId = 1, Status = "Active" };
        var tutorUser = new User { UserId = 20, FullName = "Gia Sư", Email = "t@test.com", PasswordHash = "x", RoleId = 2, Status = "Active" };
        var tutorProfile = new TutorProfile { TutorId = 20, Tutor = tutorUser, TeachingMode = "Online", VerificationStatus = "Verified", IsPublished = true };
        var subject = new Subject { SubjectId = 1, SubjectName = "Toán", EducationLevel = "THPT", IsActive = true };

        db.Users.AddRange(student, tutorUser);
        db.TutorProfiles.Add(tutorProfile);
        db.Subjects.Add(subject);
        db.UserBankAccounts.Add(new UserBankAccount
        {
            Id = 1,
            UserId = 20,
            BankCode = "MB",
            BankName = "MB Bank",
            AccountNumber = "0909123456",
            AccountHolderName = "GIA SU",
            IsDefault = true
        });

        var completedBooking = new Booking
        {
            BookingId = 101,
            StudentId = 10,
            TutorId = 20,
            SubjectId = 1,
            ScheduledDate = new DateOnly(2026, 12, 1),
            StartTime = new TimeOnly(18, 0),
            EndTime = new TimeOnly(19, 0),
            TeachingMode = "Online-PRIVATE",
            Price = 200000m,
            Status = "Completed",
            CompletedAt = DateTime.UtcNow.AddDays(-1)
        };
        var confirmedBooking = new Booking
        {
            BookingId = 102,
            StudentId = 10,
            TutorId = 20,
            SubjectId = 1,
            ScheduledDate = new DateOnly(2026, 12, 20),
            StartTime = new TimeOnly(18, 0),
            EndTime = new TimeOnly(19, 0),
            TeachingMode = "Online-PRIVATE",
            Price = 100000m,
            Status = "Confirmed"
        };
        db.Bookings.AddRange(completedBooking, confirmedBooking);
        db.Payments.AddRange(
            new Payment { PaymentId = 1, BookingId = 101, PayerUserId = 10, Amount = 200000m, PaymentMethod = "PayOS", Status = "Success", PaidAt = DateTime.UtcNow.AddDays(-2) },
            new Payment { PaymentId = 2, BookingId = 102, PayerUserId = 10, Amount = 100000m, PaymentMethod = "PayOS", Status = "Success", PaidAt = DateTime.UtcNow }
        );
        db.SaveChanges();
    }

    private sealed class TestHubContext : IHubContext<AppHub>
    {
        public IHubClients Clients { get; } = new TestHubClients();
        public IGroupManager Groups { get; } = new TestGroupManager();
    }

    private sealed class TestHubClients : IHubClients
    {
        private readonly IClientProxy _client = new TestClientProxy();
        public IClientProxy All => _client;
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => _client;
        public IClientProxy Client(string connectionId) => _client;
        public IClientProxy Clients(IReadOnlyList<string> connectionIds) => _client;
        public IClientProxy Group(string groupName) => _client;
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => _client;
        public IClientProxy Groups(IReadOnlyList<string> groupNames) => _client;
        public IClientProxy User(string userId) => _client;
        public IClientProxy Users(IReadOnlyList<string> userIds) => _client;
    }

    private sealed class TestClientProxy : IClientProxy
    {
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }

    private sealed class TestGroupManager : IGroupManager
    {
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
    }
}
