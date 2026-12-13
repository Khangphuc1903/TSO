using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Hubs;
using TutorPlatform.Model;
using TutorPlatform.Services;

namespace TutorPlatform.Tests;

public class BookingScheduleChangeTests
{
    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task ScheduleChange_CanBeRequestedByEitherPartyAndAccepted(bool tutorRequests)
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        var service = CreateService(db);
        var requestUserId = tutorRequests ? 20 : 10;
        var reviewerId = tutorRequests ? 10 : 20;
        var newDate = booking.ScheduledDate.AddDays(2);
        var result = await service.RequestScheduleChangeAsync(requestUserId, booking.BookingId,
            new ScheduleChangeRequestDto
            {
                NewDate = newDate,
                NewStartTime = new TimeOnly(18, 0),
                NewEndTime = new TimeOnly(19, 0),
                Reason = "Phát sinh lịch cá nhân"
            }, CancellationToken.None);

        Assert.True(result.Success);
        Assert.Equal("Pending", db.BookingReschedules.Single().Status);
        Assert.Equal(new DateOnly(2035, 6, 15), booking.ScheduledDate);
        Assert.Equal(new TimeOnly(16, 0), booking.StartTime);

        var response = await service.RespondScheduleChangeAsync(
            reviewerId, booking.BookingId, result.Data!.Value, true, CancellationToken.None);

        Assert.True(response.Success);
        Assert.Equal("Accepted", db.BookingReschedules.Single().Status);
        Assert.Equal(newDate, booking.ScheduledDate);
        Assert.Equal(new TimeOnly(18, 0), booking.StartTime);
        Assert.Equal(new TimeOnly(19, 0), booking.EndTime);
        Assert.Equal(3, await db.Notifications.CountAsync());
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task RejectFromEitherParty_KeepsOriginalSchedule(bool tutorRequests)
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        var service = CreateService(db);
        var requestUserId = tutorRequests ? 20 : 10;
        var reviewerId = tutorRequests ? 10 : 20;
        var result = await service.RequestScheduleChangeAsync(requestUserId, booking.BookingId,
            NewSchedule(booking.ScheduledDate.AddDays(2)), CancellationToken.None);

        var response = await service.RespondScheduleChangeAsync(
            reviewerId, booking.BookingId, result.Data!.Value, false, CancellationToken.None);

        Assert.True(response.Success);
        Assert.Equal("Rejected", db.BookingReschedules.Single().Status);
        Assert.Equal(new DateOnly(2035, 6, 15), booking.ScheduledDate);
        Assert.Equal(new TimeOnly(16, 0), booking.StartTime);
    }

    [Fact]
    public async Task RequesterCanCancelPendingRequest_WithoutChangingSchedule()
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        var service = CreateService(db);
        var result = await service.RequestScheduleChangeAsync(10, booking.BookingId,
            NewSchedule(booking.ScheduledDate.AddDays(2)), CancellationToken.None);

        var cancelled = await service.CancelScheduleChangeAsync(10, booking.BookingId, result.Data!.Value, CancellationToken.None);
        var repeated = await service.RespondScheduleChangeAsync(20, booking.BookingId, result.Data.Value, true, CancellationToken.None);

        Assert.True(cancelled.Success);
        Assert.Equal("Cancelled", db.BookingReschedules.Single().Status);
        Assert.False(repeated.Success);
        Assert.Equal(409, repeated.StatusCode);
        Assert.Equal(new DateOnly(2035, 6, 15), booking.ScheduledDate);
    }

    [Fact]
    public async Task OnlyOtherBookingParticipantCanRespond()
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        var service = CreateService(db);
        var result = await service.RequestScheduleChangeAsync(10, booking.BookingId,
            NewSchedule(booking.ScheduledDate.AddDays(2)), CancellationToken.None);

        var requesterResponse = await service.RespondScheduleChangeAsync(10, booking.BookingId, result.Data!.Value, true, CancellationToken.None);
        var outsiderResponse = await service.RespondScheduleChangeAsync(30, booking.BookingId, result.Data.Value, true, CancellationToken.None);

        Assert.Equal(403, requesterResponse.StatusCode);
        Assert.Equal(404, outsiderResponse.StatusCode);
        Assert.Equal("Pending", db.BookingReschedules.Single().Status);
        Assert.Equal(new DateOnly(2035, 6, 15), booking.ScheduledDate);
    }

    [Theory]
    [InlineData(true)]
    [InlineData(false)]
    public async Task AcceptWithTutorOrStudentConflict_RejectsRequestWithoutMovingBooking(bool tutorConflict)
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        if (tutorConflict)
        {
            AddStudent(db, 30);
            db.Bookings.Add(CreateConflictingBooking(booking, studentId: 30, tutorId: 20));
        }
        else
        {
            AddTutor(db, 21);
            db.Bookings.Add(CreateConflictingBooking(booking, studentId: 10, tutorId: 21));
        }
        await db.SaveChangesAsync();

        var service = CreateService(db);
        var result = await service.RequestScheduleChangeAsync(20, booking.BookingId,
            NewSchedule(booking.ScheduledDate.AddDays(2)), CancellationToken.None);
        var response = await service.RespondScheduleChangeAsync(10, booking.BookingId, result.Data!.Value, true, CancellationToken.None);

        Assert.False(response.Success);
        Assert.Equal(409, response.StatusCode);
        Assert.Equal("Rejected", db.BookingReschedules.Single().Status);
        Assert.Equal(new DateOnly(2035, 6, 15), booking.ScheduledDate);
    }

    [Fact]
    public async Task AcceptAfterScheduleWasChangedElsewhere_DoesNotOverwriteNewTime()
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        var service = CreateService(db);
        var result = await service.RequestScheduleChangeAsync(20, booking.BookingId,
            NewSchedule(booking.ScheduledDate.AddDays(2)), CancellationToken.None);
        var externallyUpdatedDate = booking.ScheduledDate.AddDays(1);
        booking.ScheduledDate = externallyUpdatedDate;
        await db.SaveChangesAsync();

        var response = await service.RespondScheduleChangeAsync(10, booking.BookingId, result.Data!.Value, true, CancellationToken.None);

        Assert.False(response.Success);
        Assert.Equal(409, response.StatusCode);
        Assert.Equal("Rejected", db.BookingReschedules.Single().Status);
        Assert.Equal(externallyUpdatedDate, booking.ScheduledDate);
    }

    [Fact]
    public async Task AbsenceEndpointsCannotProcessScheduleChangeRequests()
    {
        await using var db = CreateDb();
        var booking = CreateBooking(db);
        var service = CreateService(db);
        var result = await service.RequestScheduleChangeAsync(20, booking.BookingId,
            NewSchedule(booking.ScheduledDate.AddDays(2)), CancellationToken.None);

        var response = await service.RespondAbsenceAsync(10, booking.BookingId, result.Data!.Value, true, CancellationToken.None);

        Assert.Equal(404, response.StatusCode);
        Assert.Equal("Pending", db.BookingReschedules.Single().Status);
        Assert.Equal("Confirmed", booking.Status);
    }

    private static ScheduleChangeRequestDto NewSchedule(DateOnly date) => new()
    {
        NewDate = date,
        NewStartTime = new TimeOnly(18, 0),
        NewEndTime = new TimeOnly(19, 0)
    };

    private static Booking CreateConflictingBooking(Booking source, int studentId, int tutorId) => new()
    {
        StudentId = studentId,
        TutorId = tutorId,
        SubjectId = source.SubjectId,
        ScheduledDate = source.ScheduledDate.AddDays(2),
        StartTime = new TimeOnly(18, 15),
        EndTime = new TimeOnly(19, 15),
        TeachingMode = "Online",
        Price = 100000,
        Status = "Confirmed",
        CreatedAt = DateTime.Now
    };

    private static BookingService CreateService(TutorPlatformDbContext db)
    {
        var notifications = new NotificationService(db, new TestHubContext());
        return new BookingService(db, notifications, null!);
    }

    private static TutorPlatformDbContext CreateDb()
    {
        var options = new DbContextOptionsBuilder<TutorPlatformDbContext>()
            .UseInMemoryDatabase(Guid.NewGuid().ToString())
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;
        var db = new TutorPlatformDbContext(options);
        db.Roles.AddRange(
            new Role { RoleId = 1, RoleName = "Student" },
            new Role { RoleId = 2, RoleName = "Tutor" });
        AddStudent(db, 10);
        AddTutor(db, 20);
        db.Subjects.Add(new Subject
        {
            SubjectId = 1,
            SubjectName = "Toán",
            EducationLevel = "THPT",
            IsActive = true
        });
        db.SaveChanges();
        return db;
    }

    private static void AddStudent(TutorPlatformDbContext db, int userId)
    {
        if (db.Users.Any(u => u.UserId == userId)) return;
        db.Users.Add(new User
        {
            UserId = userId,
            FullName = $"Học viên {userId}",
            Email = $"student{userId}@test.local",
            PasswordHash = "test",
            RoleId = 1,
            Status = "Active",
            CreatedAt = DateTime.Now
        });
    }

    private static void AddTutor(TutorPlatformDbContext db, int userId)
    {
        if (db.Users.Any(u => u.UserId == userId)) return;
        var user = new User
        {
            UserId = userId,
            FullName = $"Gia sư {userId}",
            Email = $"tutor{userId}@test.local",
            PasswordHash = "test",
            RoleId = 2,
            Status = "Active",
            CreatedAt = DateTime.Now
        };
        db.TutorProfiles.Add(new TutorProfile
        {
            TutorId = userId,
            Tutor = user,
            IsPublished = true,
            VerificationStatus = "Verified",
            TeachingMode = "Online"
        });
    }

    private static Booking CreateBooking(TutorPlatformDbContext db)
    {
        var booking = new Booking
        {
            BookingId = 100,
            StudentId = 10,
            TutorId = 20,
            SubjectId = 1,
            ScheduledDate = new DateOnly(2035, 6, 15),
            StartTime = new TimeOnly(16, 0),
            EndTime = new TimeOnly(17, 0),
            TeachingMode = "Online",
            Price = 100000,
            Status = "Confirmed",
            CreatedAt = DateTime.Now
        };
        db.Bookings.Add(booking);
        db.SaveChanges();
        return booking;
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
        public Task SendCoreAsync(string method, object?[] args, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
    }

    private sealed class TestGroupManager : IGroupManager
    {
        public Task AddToGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;

        public Task RemoveFromGroupAsync(string connectionId, string groupName, CancellationToken cancellationToken = default) =>
            Task.CompletedTask;
    }
}
