using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class ReviewService
{
    private readonly TutorPlatformDbContext _db;
    private readonly NotificationService _notifications;

    public ReviewService(TutorPlatformDbContext db, NotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    public async Task<(bool Success, int StatusCode, string Message, TutorReviewsDto? Data)> GetTutorReviewsAsync(
        int tutorId,
        CancellationToken cancellationToken = default)
    {
        var tutorExists = await _db.TutorProfiles
            .AsNoTracking()
            .AnyAsync(tutor => tutor.TutorId == tutorId, cancellationToken);

        if (!tutorExists)
        {
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy gia sư.", null);
        }

        var reviews = await _db.Reviews
            .AsNoTracking()
            .Where(review => review.TutorId == tutorId && !review.IsHidden)
            .OrderByDescending(review => review.CreatedAt)
            .Select(review => new ReviewListItemDto
            {
                ReviewId = review.ReviewId,
                BookingId = review.BookingId,
                ReviewerName = review.Student.FullName,
                SubjectName = review.Booking != null ? review.Booking.Subject.SubjectName : null,
                ScheduledDate = review.Booking != null ? review.Booking.ScheduledDate.ToString("yyyy-MM-dd") : null,
                Rating = review.Rating,
                Comment = review.Comment,
                TutorReply = review.TutorReply,
                RepliedAt = review.RepliedAt,
                CreatedAt = review.CreatedAt
            })
            .ToListAsync(cancellationToken);

        return (true, StatusCodes.Status200OK, string.Empty, new TutorReviewsDto
        {
            TutorId = tutorId,
            AverageRating = reviews.Count == 0 ? null : Math.Round(reviews.Average(review => (decimal)review.Rating), 2),
            TotalReviews = reviews.Count,
            Reviews = reviews
        });
    }

    public async Task<List<ReviewableBookingDto>> GetEligibleBookingsAsync(
        int tutorId,
        int userId,
        CancellationToken cancellationToken = default)
    {
        var items = await EligibleBookingsQuery(tutorId, userId)
            .Include(b => b.Subject)
            .OrderByDescending(b => b.ScheduledDate)
            .ThenByDescending(b => b.StartTime)
            .ToListAsync(cancellationToken);

        return items.Select(b => new ReviewableBookingDto
        {
            BookingId = b.BookingId,
            SubjectName = b.Subject.SubjectName,
            ScheduledDate = b.ScheduledDate.ToString("yyyy-MM-dd"),
            StartTime = b.StartTime.ToString("HH:mm"),
            EndTime = b.EndTime.ToString("HH:mm"),
            Status = b.Status
        }).ToList();
    }

    private IQueryable<Booking> EligibleBookingsQuery(int tutorId, int userId)
    {
        var reviewedIds = _db.Reviews.Where(r => r.StudentId == userId && r.TutorId == tutorId).Select(r => r.BookingId);
        return _db.Bookings.Where(b =>
            b.TutorId == tutorId &&
            b.StudentId == userId &&
            b.Status == "Completed" &&
            !reviewedIds.Contains(b.BookingId));
    }

    public async Task<(bool Success, int StatusCode, string Message, TutorReviewsDto? Data)> CreateReviewAsync(
        int tutorId,
        int userId,
        CreateReviewDto dto,
        CancellationToken cancellationToken = default)
    {
        if (dto.Rating is < 1 or > 5)
        {
            return (false, StatusCodes.Status400BadRequest, "Số sao phải từ 1 đến 5.", null);
        }

        var eligible = await EligibleBookingsQuery(tutorId, userId).ToListAsync(cancellationToken);
        if (eligible.Count == 0)
        {
            return (false, StatusCodes.Status400BadRequest,
                "Cả hai bên xác nhận học xong rồi mới đánh giá được.", null);
        }

        var booking = dto.BookingId is > 0
            ? eligible.FirstOrDefault(item => item.BookingId == dto.BookingId)
            : eligible.OrderByDescending(item => item.ScheduledDate).ThenByDescending(item => item.StartTime).First();

        if (booking == null)
        {
            return (false, StatusCodes.Status400BadRequest, "Buổi học này chưa được xác nhận hoặc đã đánh giá rồi.", null);
        }

        int? sosSessionId = null;
        if (booking.Location != null && booking.Location.StartsWith("SOS:", StringComparison.Ordinal) &&
            int.TryParse(booking.Location["SOS:".Length..], out var parsedSosId))
        {
            var hasSosReview = await _db.Reviews.AnyAsync(r => r.SosSessionId == parsedSosId, cancellationToken);
            if (hasSosReview)
            {
                return (false, StatusCodes.Status400BadRequest, "Phiên SOS này đã được đánh giá rồi.", null);
            }
            sosSessionId = parsedSosId;
        }

        var newReview = new Review
        {
            BookingId = booking.BookingId,
            SosSessionId = sosSessionId,
            StudentId = userId,
            TutorId = tutorId,
            Rating = dto.Rating,
            Comment = string.IsNullOrWhiteSpace(dto.Comment) ? null : dto.Comment.Trim(),
            IsHidden = false,
            CreatedAt = DateTime.UtcNow
        };
        _db.Reviews.Add(newReview);

        await _db.SaveChangesAsync(cancellationToken);
        await RefreshTutorRatingAsync(tutorId, cancellationToken);

        var studentName = await _db.Users
            .AsNoTracking()
            .Where(u => u.UserId == userId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken);

        var commentPreview = string.IsNullOrWhiteSpace(dto.Comment)
            ? string.Empty
            : $": \"{dto.Comment.Trim()}\"";
        try
        {
            await _notifications.NotifyAsync(
                tutorId,
                "NewReview",
                "Bạn nhận được đánh giá mới",
                $"{studentName ?? "Học viên"} đã đánh giá {dto.Rating}★{commentPreview}",
                "Review",
                newReview.ReviewId,
                cancellationToken);
        }
        catch
        {
            /* Lỗi gửi thông báo không làm hỏng kết quả tạo đánh giá */
        }

        var result = await GetTutorReviewsAsync(tutorId, cancellationToken);
        return (true, StatusCodes.Status201Created, "Gửi đánh giá thành công.", result.Data);
    }

    public async Task<(bool Success, int StatusCode, string Message, TutorReviewsDto? Data)> ReplyToReviewAsync(
        int reviewId,
        int tutorUserId,
        string? reply,
        CancellationToken cancellationToken = default)
    {
        var trimmed = (reply ?? string.Empty).Trim();
        if (string.IsNullOrEmpty(trimmed))
        {
            return (false, StatusCodes.Status400BadRequest, "Nội dung phản hồi không được để trống.", null);
        }

        if (trimmed.Length > 1000)
        {
            return (false, StatusCodes.Status400BadRequest, "Phản hồi tối đa 1000 ký tự.", null);
        }

        var review = await _db.Reviews
            .FirstOrDefaultAsync(r => r.ReviewId == reviewId && !r.IsHidden, cancellationToken);

        if (review == null)
        {
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy đánh giá.", null);
        }

        if (review.TutorId != tutorUserId)
        {
            return (false, StatusCodes.Status403Forbidden, "Bạn không có quyền trả lời đánh giá này.", null);
        }

        review.TutorReply = trimmed;
        review.RepliedAt = DateTime.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);

        var tutorName = await _db.Users
            .AsNoTracking()
            .Where(u => u.UserId == tutorUserId)
            .Select(u => u.FullName)
            .FirstOrDefaultAsync(cancellationToken);

        try
        {
            await _notifications.NotifyAsync(
                review.StudentId,
                "ReviewReply",
                "Gia sư đã trả lời đánh giá của bạn",
                $"{tutorName ?? "Gia sư"}: \"{trimmed}\"",
                "Review",
                review.ReviewId,
                cancellationToken);
        }
        catch
        {
            /* Lỗi gửi thông báo không làm hỏng kết quả phản hồi */
        }

        var result = await GetTutorReviewsAsync(review.TutorId, cancellationToken);
        return (true, StatusCodes.Status200OK, "Đã gửi phản hồi.", result.Data);
    }

    private async Task RefreshTutorRatingAsync(int tutorId, CancellationToken cancellationToken)
    {
        var summary = await _db.Reviews
            .Where(review => review.TutorId == tutorId && !review.IsHidden)
            .GroupBy(review => review.TutorId)
            .Select(group => new
            {
                Average = group.Average(review => (decimal)review.Rating),
                Count = group.Count()
            })
            .SingleOrDefaultAsync(cancellationToken);

        var tutor = await _db.TutorProfiles
            .SingleAsync(profile => profile.TutorId == tutorId, cancellationToken);

        tutor.AverageRating = summary?.Average ?? 0;
        tutor.TotalReviews = summary?.Count ?? 0;
        await _db.SaveChangesAsync(cancellationToken);
    }
}