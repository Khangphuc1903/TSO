using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.Logging.Abstractions;
using TutorPlatform.Datas;
using TutorPlatform.Model;
using TutorPlatform.Services;

namespace TutorPlatform.Tests;

public class SosServiceTests
{
    private static TutorPlatformDbContext CreateDb(string dbName)
    {
        var options = new DbContextOptionsBuilder<TutorPlatformDbContext>()
            .UseInMemoryDatabase(dbName)
            .ConfigureWarnings(w => w.Ignore(InMemoryEventId.TransactionIgnoredWarning))
            .Options;

        var db = new TutorPlatformDbContext(options);

        db.Roles.AddRange(
            new Role { RoleId = 1, RoleName = "Student" },
            new Role { RoleId = 2, RoleName = "Tutor" }
        );

        var student = new User
        {
            UserId = 10,
            FullName = "Nguyễn Học Viên",
            Email = "student.sos@test.com",
            PasswordHash = "hash",
            RoleId = 1,
            Status = "Active"
        };
        var tutorUser = new User
        {
            UserId = 20,
            FullName = "Trần Gia Sư",
            Email = "tutor.sos@test.com",
            PasswordHash = "hash",
            RoleId = 2,
            Status = "Active"
        };
        var tutorProfile = new TutorProfile
        {
            TutorId = 20,
            Tutor = tutorUser,
            IsPublished = true,
            VerificationStatus = "Verified",
            TeachingMode = "Online"
        };
        var subject = new Subject
        {
            SubjectId = 1,
            SubjectName = "Toán",
            EducationLevel = "THPT",
            IsActive = true
        };
        db.Users.AddRange(student, tutorUser);
        db.TutorProfiles.Add(tutorProfile);
        db.Subjects.Add(subject);
        db.TutorSubjects.Add(new TutorSubject
        {
            TutorId = 20,
            SubjectId = 1,
            IsVerified = true
        });
        db.SaveChanges();

        return db;
    }

    private static SosService CreateService(TutorPlatformDbContext db) =>
        new(db, null!, null!, null!, NullLogger<SosService>.Instance, null, null);

    [Fact]
    public async Task OpenRequests_ShouldExcludeUnpaidAwaitingPaymentRequests()
    {
        using var db = CreateDb("Sos_ExcludeUnpaid");
        var now = DateTime.UtcNow;

        db.SosRequests.AddRange(
            new SosRequest
            {
                RequestId = 1,
                StudentId = 10,
                SubjectId = 1,
                ImageUrl = "/uploads/sos/a.jpg",
                FeeAmount = 25000m,
                Status = "AwaitingPayment",
                PaymentStatus = "Pending",
                CreatedAt = now,
                ExpiresAt = now.AddMinutes(10)
            },
            new SosRequest
            {
                RequestId = 2,
                StudentId = 10,
                SubjectId = 1,
                ImageUrl = "/uploads/sos/b.jpg",
                FeeAmount = 25000m,
                Status = "Open",
                PaymentStatus = "Paid",
                PaidAt = now,
                CreatedAt = now,
                ExpiresAt = now.AddMinutes(10)
            }
        );
        await db.SaveChangesAsync();

        var service = CreateService(db);
        var open = await service.OpenRequestsAsync(20, CancellationToken.None);

        Assert.Single(open);
        Assert.Equal(2, open[0].RequestId);
        Assert.Equal("Paid", open[0].PaymentStatus);
    }

    [Fact]
    public async Task ClaimAsync_WhenRequestNotPaid_ShouldThrow()
    {
        using var db = CreateDb("Sos_ClaimRequiresPaid");
        var now = DateTime.UtcNow;
        db.SosRequests.Add(new SosRequest
        {
            RequestId = 1,
            StudentId = 10,
            SubjectId = 1,
            ImageUrl = "/uploads/sos/a.jpg",
            FeeAmount = 25000m,
            Status = "Open",
            PaymentStatus = "Pending",
            CreatedAt = now,
            ExpiresAt = now.AddMinutes(10)
        });
        await db.SaveChangesAsync();

        var service = CreateService(db);
        var ex = await Assert.ThrowsAsync<InvalidOperationException>(
            () => service.ClaimAsync(20, 1, CancellationToken.None));

        Assert.Contains("chưa thanh toán", ex.Message);
    }

    [Fact]
    public async Task ReviewSession_WhenEndedAndPaid_ShouldLinkBothSosSessionAndBooking()
    {
        using var db = CreateDb("Sos_ReviewSyncsBooking");
        var now = DateTime.UtcNow;

        var request = new SosRequest
        {
            RequestId = 1,
            StudentId = 10,
            SubjectId = 1,
            ImageUrl = "/uploads/sos/a.jpg",
            FeeAmount = 25000m,
            Status = "Claimed",
            PaymentStatus = "Paid",
            PaidAt = now.AddMinutes(-5),
            CreatedAt = now.AddMinutes(-6),
            ExpiresAt = now.AddMinutes(5)
        };
        var booking = new Booking
        {
            BookingId = 50,
            StudentId = 10,
            TutorId = 20,
            SubjectId = 1,
            ScheduledDate = DateOnly.FromDateTime(DateTime.Today),
            StartTime = new TimeOnly(20, 0),
            EndTime = new TimeOnly(20, 15),
            TeachingMode = "Online",
            Location = "SOS:100",
            Price = 25000m,
            Status = "Completed",
            CreatedAt = now.AddMinutes(-5)
        };
        var session = new SosSession
        {
            SessionId = 100,
            RequestId = 1,
            StudentId = 10,
            TutorId = 20,
            BookingId = 50,
            StartedAt = now.AddMinutes(-5),
            EndedAt = now.AddMinutes(-1),
            DurationMinutes = 15,
            FeeAmount = 25000m,
            PayoutStatus = "Paid"
        };
        db.SosRequests.Add(request);
        db.Bookings.Add(booking);
        db.SosSessions.Add(session);
        await db.SaveChangesAsync();

        var service = CreateService(db);
        var dto = await service.ReviewSessionAsync(10, 100, 5, "Giải bài dễ hiểu", CancellationToken.None);

        Assert.Equal((byte)5, dto.MyRating);
        Assert.False(dto.CanReview);

        var savedReview = await db.Reviews.SingleAsync();
        Assert.Equal(100, savedReview.SosSessionId);
        Assert.Equal(50, savedReview.BookingId);
    }

    [Fact]
    public async Task CancelRequest_WhenAwaitingPayment_ShouldCancelWithoutRefund()
    {
        using var db = CreateDb("Sos_CancelUnpaid");
        var now = DateTime.UtcNow;
        db.SosRequests.Add(new SosRequest
        {
            RequestId = 7,
            StudentId = 10,
            SubjectId = 1,
            ImageUrl = "/uploads/sos/a.jpg",
            FeeAmount = 25000m,
            Status = "AwaitingPayment",
            PaymentStatus = "Pending",
            CreatedAt = now,
            ExpiresAt = now.AddMinutes(15)
        });
        await db.SaveChangesAsync();

        var service = CreateService(db);
        var res = await service.CancelRequestAsync(10, 7, CancellationToken.None);

        Assert.Equal("Cancelled", res.Status);
        Assert.Equal("Cancelled", res.PaymentStatus);
    }
}
