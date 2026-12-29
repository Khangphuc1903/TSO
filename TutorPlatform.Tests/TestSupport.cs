using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging.Abstractions;
using PayOS;
using TutorPlatform.Datas;
using TutorPlatform.Hubs;
using TutorPlatform.Model;
using TutorPlatform.Services;

namespace TutorPlatform.Tests;

/// <summary>Dữ liệu và đối tượng giả dùng chung: học viên 10, 11; gia sư 20; admin 1.</summary>
internal static class TestSupport
{
    public const string ChecksumKey = "test-checksum-key";

    public static TutorPlatformDbContext CreateDb()
    {
        var db = new TutorPlatformDbContext(new DbContextOptionsBuilder<TutorPlatformDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options);
        db.Roles.AddRange(
            new Role { RoleId = 1, RoleName = "Student" },
            new Role { RoleId = 2, RoleName = "Tutor" },
            new Role { RoleId = 3, RoleName = "Admin" });
        db.Users.AddRange(
            new User { UserId = 1, FullName = "Admin", Email = "admin@test", PasswordHash = "x", RoleId = 3, Status = "Active" },
            new User { UserId = 10, FullName = "Học viên", Email = "s@test", PasswordHash = "x", RoleId = 1, Status = "Active" },
            new User { UserId = 11, FullName = "Học viên khác", Email = "s2@test", PasswordHash = "x", RoleId = 1, Status = "Active" });
        db.TutorProfiles.Add(new TutorProfile
        {
            TutorId = 20,
            Tutor = new User
            {
                UserId = 20, FullName = "Gia sư", Email = "gs@test", PhoneNumber = "0900000000",
                Address = "Số 1", City = "Hà Nội", PasswordHash = "x", RoleId = 2, Status = "Active"
            },
            TeachingMode = "Online",
            VerificationStatus = "Verified",
            IsPublished = true,
            HourlyRateMin = 100000m,
            HourlyRateMax = 100000m
        });
        db.Subjects.Add(new Subject { SubjectId = 1, SubjectName = "Toán", EducationLevel = "THPT", IsActive = true });
        db.TutorSubjects.Add(new TutorSubject { TutorId = 20, SubjectId = 1, GradeLevel = "Lớp 12", IsVerified = true });
        db.SaveChanges();
        return db;
    }

    public static Booking AddBooking(
        TutorPlatformDbContext db, int id, string status, DateTime startVn, string? paymentStatus = null, DateTime? createdAt = null)
    {
        var booking = new Booking
        {
            BookingId = id,
            StudentId = 10,
            TutorId = 20,
            SubjectId = 1,
            ScheduledDate = DateOnly.FromDateTime(startVn),
            StartTime = TimeOnly.FromDateTime(startVn),
            EndTime = TimeOnly.FromDateTime(startVn).AddHours(1),
            TeachingMode = "Online-PRIVATE",
            Price = 100000m,
            Status = status,
            CreatedAt = createdAt ?? DateTime.UtcNow
        };
        db.Bookings.Add(booking);
        if (paymentStatus != null)
            AddPayment(db, id, id, paymentStatus, id.ToString());
        db.SaveChanges();
        return booking;
    }

    public static Payment AddPayment(TutorPlatformDbContext db, int paymentId, int bookingId, string status, string orderCode)
    {
        var payment = new Payment
        {
            PaymentId = paymentId,
            BookingId = bookingId,
            PayerUserId = 10,
            Amount = 100000m,
            PaymentMethod = "PayOS",
            Status = status,
            TransactionCode = orderCode,
            CreatedAt = DateTime.UtcNow
        };
        db.Payments.Add(payment);
        db.SaveChanges();
        return payment;
    }

    /// <summary>12h trưa giờ Việt Nam, cách hôm nay số ngày cho trước.</summary>
    public static DateTime NoonVn(int days) => DateTime.UtcNow.AddHours(7).Date.AddDays(days).AddHours(12);

    public static NotificationService Notifications(TutorPlatformDbContext db) => new(db, new FakeHub());

    public static BookingService Bookings(TutorPlatformDbContext db) => new(db, Notifications(db), null!);

    /// <param name="payouts">Bỏ trống thì mọi lệnh rút chờ Admin chuyển tay.</param>
    public static WalletService Wallet(TutorPlatformDbContext db, WithdrawalPayoutService? payouts = null) =>
        new(db, Notifications(db), payouts);

    public static WithdrawalPayoutService Payouts(TutorPlatformDbContext db, IPayoutGateway gateway, FakeHub? hub = null) =>
        new(db, gateway, Notifications(db), hub ?? new FakeHub(),
            new EmailService(new ConfigurationBuilder().Build()), NullLogger<WithdrawalPayoutService>.Instance);

    /// <summary>Tài khoản ngân hàng của gia sư 20.</summary>
    public static void AddBank(TutorPlatformDbContext db)
    {
        db.UserBankAccounts.Add(new UserBankAccount
        {
            Id = 1, UserId = 20, BankCode = "MB", BankName = "MB Bank", AccountNumber = "0909123456",
            AccountHolderName = "GIA SU", IsDefault = true
        });
        db.SaveChanges();
    }

    public static SosService Sos(TutorPlatformDbContext db) =>
        new(db, new FakeHub(), Notifications(db), null!, NullLogger<SosService>.Instance);

    public static PayOSClient PayOs() => new("client", "api", ChecksumKey);

    public static PaymentService Payments(
        TutorPlatformDbContext db, string environment = "Production", string? allowSimulation = null) =>
        new(db, PayOs(),
            new ConfigurationBuilder().AddInMemoryCollection(new Dictionary<string, string?>
            {
                ["Payment:AllowSimulation"] = allowSimulation
            }).Build(),
            Notifications(db), new FakeHub(), NullLogger<PaymentService>.Instance,
            sosService: Sos(db), env: new FakeEnvironment(environment));

    private sealed class FakeEnvironment(string name) : IHostEnvironment
    {
        public string EnvironmentName { get; set; } = name;
        public string ApplicationName { get; set; } = "Tests";
        public string ContentRootPath { get; set; } = "";
        public IFileProvider ContentRootFileProvider { get; set; } = new NullFileProvider();
    }

    /// <summary>Hub giả, ghi lại sự kiện đã gửi cho từng người dùng.</summary>
    internal sealed class FakeHub : IHubContext<AppHub>, IHubClients, IClientProxy, IGroupManager
    {
        public List<(string UserId, string Method, object? Payload)> SentToUsers { get; } = new();

        public IHubClients Clients => this;
        public IGroupManager Groups => this;
        public IClientProxy All => this;
        public IClientProxy AllExcept(IReadOnlyList<string> excludedConnectionIds) => this;
        public IClientProxy Client(string connectionId) => this;
        IClientProxy IHubClients<IClientProxy>.Clients(IReadOnlyList<string> connectionIds) => this;
        public IClientProxy Group(string groupName) => this;
        public IClientProxy GroupExcept(string groupName, IReadOnlyList<string> excludedConnectionIds) => this;
        IClientProxy IHubClients<IClientProxy>.Groups(IReadOnlyList<string> groupNames) => this;
        public IClientProxy User(string userId) => new UserProxy(this, userId);
        public IClientProxy Users(IReadOnlyList<string> userIds) => this;
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;
        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) => Task.CompletedTask;

        private sealed class UserProxy(FakeHub hub, string userId) : IClientProxy
        {
            public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default)
            {
                hub.SentToUsers.Add((userId, method, args.FirstOrDefault()));
                return Task.CompletedTask;
            }
        }
    }
}
