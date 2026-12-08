using Microsoft.EntityFrameworkCore;
using System.Data;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class BookingService
{
    private readonly TutorPlatformDbContext _db;
    private readonly NotificationService _notifications;
    private readonly GoogleCalendarMeetService _googleMeet;

    public BookingService(TutorPlatformDbContext db, NotificationService notifications, GoogleCalendarMeetService googleMeet)
    {
        _db = db;
        _notifications = notifications;
        _googleMeet = googleMeet;
    }

    public async Task<(bool Success, int StatusCode, string Message, object? Data)> CreateFromSlotAsync(
        int studentId,
        CreateBookingDto dto,
        CancellationToken cancellationToken = default)
    {
        if (studentId == dto.TutorId)
            return (false, StatusCodes.Status400BadRequest, "Bạn không thể đặt lịch với chính mình.", null);

        var teachesSubject = await _db.TutorSubjects
            .AnyAsync(ts => ts.TutorId == dto.TutorId && ts.SubjectId == dto.SubjectId, cancellationToken);

        if (!teachesSubject)
            return (false, StatusCodes.Status400BadRequest, "Gia sư không dạy môn học này.", null);

        AvailabilitySlot? slot = null;
        TutorProfile? tutorProfile;
        DateOnly scheduledDate;
        TimeOnly startTime;
        TimeOnly endTime;
        bool isCustomRequest = !(dto.SlotId is int slotId && slotId > 0);

        if (!isCustomRequest)
        {
            slot = await _db.AvailabilitySlots
                .Include(s => s.Tutor)
                    .ThenInclude(tp => tp.Tutor)
                .FirstOrDefaultAsync(s => s.SlotId == dto.SlotId!.Value && s.TutorId == dto.TutorId, cancellationToken);

            if (slot == null)
                return (false, StatusCodes.Status404NotFound, "Không tìm thấy lịch trống của gia sư.", null);

            if (!slot.IsRecurring && slot.IsBooked)
                return (false, StatusCodes.Status409Conflict, "Khung giờ này đã được đặt.", null);

            tutorProfile = slot.Tutor;
            startTime = slot.StartTime;
            endTime = slot.EndTime;

            if (slot.SpecificDate.HasValue)
            {
                scheduledDate = slot.SpecificDate.Value;
            }
            else if (dto.ScheduledDate.HasValue)
            {
                scheduledDate = dto.ScheduledDate.Value;
                if (slot.DayOfWeek.HasValue && !MatchesDay(slot.DayOfWeek.Value, scheduledDate))
                    return (false, StatusCodes.Status400BadRequest, "Ngày chọn không khớp thứ trong lịch của gia sư.", null);
            }
            else
            {
                return (false, StatusCodes.Status400BadRequest, "Vui lòng chọn ngày học cho khung giờ lặp lại.", null);
            }
        }
        else
        {
            tutorProfile = await _db.TutorProfiles
                .Include(tp => tp.Tutor)
                .FirstOrDefaultAsync(tp => tp.TutorId == dto.TutorId, cancellationToken);
            if (tutorProfile == null)
                return (false, StatusCodes.Status404NotFound, "Không tìm thấy gia sư.", null);

            if (!dto.ScheduledDate.HasValue)
                return (false, StatusCodes.Status400BadRequest, "Vui lòng chọn ngày học.", null);
            if (!TimeOnly.TryParse(dto.StartTime, out startTime) || !TimeOnly.TryParse(dto.EndTime, out endTime))
                return (false, StatusCodes.Status400BadRequest, "Vui lòng chọn giờ bắt đầu và kết thúc hợp lệ.", null);
            if (endTime <= startTime)
                return (false, StatusCodes.Status400BadRequest, "Giờ kết thúc phải sau giờ bắt đầu.", null);

            var durationMinutes = (endTime.ToTimeSpan() - startTime.ToTimeSpan()).TotalMinutes;
            if (durationMinutes < 30 || durationMinutes > 480)
                return (false, StatusCodes.Status400BadRequest, "Thời lượng buổi học phải từ 30 phút đến 8 giờ.", null);

            scheduledDate = dto.ScheduledDate.Value;
        }

        var nowVn = DateTime.UtcNow.AddHours(7);
        var lessonStartVn = scheduledDate.ToDateTime(startTime);
        if (lessonStartVn <= nowVn)
            return (false, StatusCodes.Status400BadRequest, "Không thể đặt lịch trong quá khứ.", null);
        if (lessonStartVn < nowVn.AddHours(13))
            return (false, StatusCodes.Status400BadRequest, "Không thể đặt lịch trong vòng 13 giờ trước khi buổi học bắt đầu.", null);

        var tutorOverlap = await _db.Bookings.AnyAsync(b =>
            b.TutorId == dto.TutorId &&
            b.ScheduledDate == scheduledDate &&
            b.Status != "Cancelled" &&
            b.Status != "Rejected" &&
            b.StartTime < endTime &&
            b.EndTime > startTime, cancellationToken);

        if (tutorOverlap)
            return (false, StatusCodes.Status409Conflict,
                isCustomRequest
                    ? "Đã trùng lịch với buổi học/yêu cầu khác của gia sư trong khung giờ này. Vui lòng chọn thời gian khác."
                    : "Khung giờ ngày này đã có người đặt.", null);

        var studentOverlap = await _db.Bookings.AnyAsync(b =>
            b.StudentId == studentId &&
            b.ScheduledDate == scheduledDate &&
            b.Status != "Cancelled" &&
            b.Status != "Rejected" &&
            b.Status != "Excused" &&
            b.StartTime < endTime &&
            b.EndTime > startTime, cancellationToken);

        if (studentOverlap)
            return (false, StatusCodes.Status409Conflict, "Bạn đã có một lịch học khác trùng vào khung giờ này.", null);

        var mode = string.IsNullOrWhiteSpace(dto.TeachingMode)
            ? tutorProfile.TeachingMode
            : dto.TeachingMode.Trim();

        var hours = (endTime.ToTimeSpan() - startTime.ToTimeSpan()).TotalHours;
        if (hours <= 0) hours = 1;
        var hourlyMin = tutorProfile.HourlyRateMin ?? tutorProfile.HourlyRateMax ?? 0;
        var hourlyMax = tutorProfile.HourlyRateMax ?? tutorProfile.HourlyRateMin ?? hourlyMin;
        if (hourlyMax < hourlyMin) hourlyMax = hourlyMin;
        var sessionMin = Math.Round((decimal)hours * hourlyMin, 0);
        var sessionMax = Math.Round((decimal)hours * hourlyMax, 0);
        decimal price;
        if (dto.Price.HasValue)
        {
            price = Math.Round(dto.Price.Value, 0);
            if (price < sessionMin || price > sessionMax)
                return (false, StatusCodes.Status400BadRequest,
                    $"Giá buổi học phải trong khoảng {sessionMin:N0} – {sessionMax:N0} ₫.", null);
        }
        else
        {
            price = sessionMin;
        }

        var initialStatus = isCustomRequest
            ? "AwaitingTutor"
            : (price <= 0 ? "Confirmed" : "Pending");

        var nowLocal = DateTime.Now;
        var paymentDeadline = initialStatus == "Pending" ? nowLocal.AddHours(12) : (DateTime?)null;

        if (dto.IsRecurringPackage)
        {
            if (isCustomRequest)
                return (false, StatusCodes.Status400BadRequest, "Lịch định kỳ chỉ áp dụng cho khung giờ có sẵn của gia sư.", null);
            if (dto.RecurringMonths < 1 || dto.RecurringMonths > 12)
                return (false, StatusCodes.Status400BadRequest, "Thời hạn gói học phải từ 1 đến 12 tháng.", null);

            var pattern = (dto.RecurringWeekPattern ?? "").Trim();
            if (pattern is not ("246" or "357"))
                return (false, StatusCodes.Status400BadRequest, "Chỉ hỗ trợ lịch thứ 2-4-6 hoặc thứ 3-5-7.", null);

            var patternDays = pattern == "246"
                ? new HashSet<byte> { 1, 3, 5 }
                : new HashSet<byte> { 2, 4, 6 };
            if (!slot!.DayOfWeek.HasValue)
                return (false, StatusCodes.Status400BadRequest, "Gói học định kỳ yêu cầu khung giờ lặp lại theo thứ.", null);

            var selectedIsoDay = slot.DayOfWeek == 0 ? (byte)7 : slot.DayOfWeek.Value;
            if (!patternDays.Contains(selectedIsoDay))
                return (false, StatusCodes.Status400BadRequest, "Khung giờ đã chọn không thuộc lịch định kỳ đã chọn.", null);

            var recurringDates = GenerateRecurringDates(scheduledDate, dto.RecurringMonths, patternDays);
            if (recurringDates.Count == 0)
                return (false, StatusCodes.Status400BadRequest, "Không có buổi học nào trong thời hạn gói đã chọn.", null);

            await using var recurringTx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE dbo.TutorProfiles WITH (UPDLOCK, HOLDLOCK) SET UpdatedAt = UpdatedAt WHERE TutorId = {dto.TutorId}",
                cancellationToken);

            var activeStatuses = new[] { "Pending", "AwaitingTutor", "Confirmed", "Completed", "Excused" };
            foreach (var date in recurringDates)
            {
                var lessonStart = date.ToDateTime(startTime);
                var recurNowVn = DateTime.UtcNow.AddHours(7);
                if (lessonStart <= recurNowVn || lessonStart < recurNowVn.AddHours(13))
                    return (false, StatusCodes.Status400BadRequest, $"Buổi ngày {date:dd/MM/yyyy} nằm trong quá khứ hoặc không đủ 13 giờ để đặt.", null);

                var tutorConflict = await _db.Bookings.AnyAsync(b =>
                    b.TutorId == dto.TutorId &&
                    b.ScheduledDate == date &&
                    activeStatuses.Contains(b.Status) &&
                    b.StartTime < endTime &&
                    b.EndTime > startTime, cancellationToken);
                if (tutorConflict)
                    return (false, StatusCodes.Status409Conflict, $"Gia sư đã có xung đột lịch tại buổi ngày {date:dd/MM/yyyy}.", null);

                var studentConflict = await _db.Bookings.AnyAsync(b =>
                    b.StudentId == studentId &&
                    b.ScheduledDate == date &&
                    b.Status != "Cancelled" &&
                    b.Status != "Rejected" &&
                    b.Status != "Excused" &&
                    b.StartTime < endTime &&
                    b.EndTime > startTime, cancellationToken);
                if (studentConflict)
                    return (false, StatusCodes.Status409Conflict, $"Bạn đã có lịch học trùng tại buổi ngày {date:dd/MM/yyyy}.", null);
            }

            var bookings = new List<Booking>();
            foreach (var date in recurringDates)
            {
                var recurringBooking = new Booking
                {
                    StudentId = studentId,
                    TutorId = dto.TutorId,
                    SubjectId = dto.SubjectId,
                    SlotId = slot.SlotId,
                    ScheduledDate = date,
                    StartTime = startTime,
                    EndTime = endTime,
                    TeachingMode = mode,
                    Location = tutorProfile.Tutor?.City,
                    Price = price,
                    PaymentType = "Online",
                    Status = initialStatus,
                    ConfirmedAt = initialStatus == "Confirmed" ? nowLocal : null,
                    PaymentDeadlineAt = paymentDeadline,
                    CreatedAt = nowLocal
                };
                _db.Bookings.Add(recurringBooking);
                bookings.Add(recurringBooking);
            }

            await _db.SaveChangesAsync(cancellationToken);
            await recurringTx.CommitAsync(cancellationToken);

            var first = bookings[0];
            await _notifications.NotifyAsync(
                dto.TutorId,
                "RecurringBookingRequest",
                "Có gói lịch học định kỳ mới",
                $"Học viên đã đặt gói {dto.RecurringMonths} tháng với {bookings.Count} buổi theo lịch {pattern}.",
                "Booking",
                first.BookingId,
                cancellationToken);

            return (true, StatusCodes.Status201Created,
                $"Đặt lịch định kỳ thành công — đã tạo {bookings.Count} buổi trong {dto.RecurringMonths} tháng.",
                new
                {
                    bookingIds = bookings.Select(b => b.BookingId).ToArray(),
                    booking = new
                    {
                        first.BookingId,
                        first.TutorId,
                        first.SlotId,
                        first.SubjectId,
                        scheduledDate = first.ScheduledDate.ToString("yyyy-MM-dd"),
                        startTime = first.StartTime.ToString("HH:mm"),
                        endTime = first.EndTime.ToString("HH:mm"),
                        first.TeachingMode,
                        first.Price,
                        first.Status,
                        first.PaymentDeadlineAt
                    },
                    recurringCount = bookings.Count,
                    recurringWeekPattern = pattern,
                    recurringMonths = dto.RecurringMonths
                });
        }

        var booking = new Booking
        {
            StudentId = studentId,
            TutorId = dto.TutorId,
            SubjectId = dto.SubjectId,
            SlotId = slot?.SlotId,
            ScheduledDate = scheduledDate,
            StartTime = startTime,
            EndTime = endTime,
            TeachingMode = mode,
            Location = tutorProfile.Tutor?.City,
            Price = price,
            PaymentType = "Online",
            Status = initialStatus,
            ConfirmedAt = initialStatus == "Confirmed" ? nowLocal : null,
            PaymentDeadlineAt = paymentDeadline,
            CreatedAt = nowLocal
        };

        _db.Bookings.Add(booking);

        if (slot is { IsRecurring: false })
            slot.IsBooked = true;

        await _db.SaveChangesAsync(cancellationToken);

        if (isCustomRequest)
        {
            await _notifications.NotifyAsync(
                dto.TutorId,
                "CustomBookingRequest",
                "Yêu cầu đặt lịch mới (Other)",
                $"Học viên muốn đặt lịch theo yêu cầu vào ngày {scheduledDate:dd/MM/yyyy} ({startTime:HH\\:mm}–{endTime:HH\\:mm}). Vui lòng xác nhận hoặc từ chối.",
                "Booking",
                booking.BookingId,
                cancellationToken);
        }
        else
        {
            await _notifications.NotifyAsync(
                dto.TutorId,
                "BookingRequest",
                initialStatus == "Confirmed" ? "Có lịch học mới đã xác nhận" : "Học viên đã giữ khung giờ có sẵn",
                initialStatus == "Confirmed"
                    ? $"Học viên đã đặt khung giờ ngày {scheduledDate:dd/MM/yyyy} ({startTime:HH\\:mm}–{endTime:HH\\:mm}). Buổi học đã được xác nhận tự động."
                    : $"Học viên vừa đặt khung giờ mở sẵn ngày {scheduledDate:dd/MM/yyyy} ({startTime:HH\\:mm}–{endTime:HH\\:mm}). Buổi học sẽ tự động xác nhận ngay khi học viên thanh toán.",
                "Booking",
                booking.BookingId,
                cancellationToken);
        }

        var responseMsg = isCustomRequest
            ? "Đã đặt lịch theo yêu cầu — cần đợi gia sư xác nhận. Sau khi gia sư đồng ý, bạn cần thanh toán trong vòng 12 giờ."
            : (initialStatus == "Pending"
                ? "Đặt lịch thành công. Vui lòng thanh toán trong vòng 12 giờ, nếu không lịch sẽ tự động hủy."
                : "Đặt lịch thành công.");

        return (true, StatusCodes.Status201Created, responseMsg, new
        {
            booking.BookingId,
            booking.TutorId,
            booking.SlotId,
            booking.SubjectId,
            scheduledDate = booking.ScheduledDate.ToString("yyyy-MM-dd"),
            startTime = booking.StartTime.ToString("HH:mm"),
            endTime = booking.EndTime.ToString("HH:mm"),
            booking.TeachingMode,
            booking.Price,
            booking.Status,
            booking.PaymentDeadlineAt,
            isCustomRequest,
            needsTutorApproval = isCustomRequest
        });
    }

    public async Task<List<BookingListItemDto>> ListMineAsync(int userId, string role, CancellationToken cancellationToken)
    {
        var query = _db.Bookings
            .AsNoTracking()
            .Include(b => b.Student)
            .Include(b => b.Tutor).ThenInclude(t => t.Tutor)
            .Include(b => b.Subject)
            .Include(b => b.Payments)
            .Include(b => b.Review)
            .Include(b => b.BookingReschedules)
            .AsQueryable();

        var asTutor = role.Equals("Tutor", StringComparison.OrdinalIgnoreCase)
            || await _db.TutorProfiles.AsNoTracking().AnyAsync(t => t.TutorId == userId, cancellationToken);
        query = asTutor
            ? query.Where(b => b.TutorId == userId)
            : query.Where(b => b.StudentId == userId);

        var items = await query
            .Include(b => b.Student).ThenInclude(s => s.Role)
            .Include(b => b.LessonReport)
            .OrderByDescending(b => b.ScheduledDate)
            .ToListAsync(cancellationToken);

        // Tự động tạo sẵn link Google Meet cho các buổi học đã xác nhận nhưng chưa có link
        var meetErrors = new Dictionary<int, string>();
        if (_googleMeet.IsConfigured)
        {
            var missingMeet = items
                .Where(b => b.Status == "Confirmed"
                    && string.IsNullOrWhiteSpace(b.MeetingUrl)
                    && !(b.Location != null && b.Location.StartsWith("SOS:", StringComparison.Ordinal)))
                .Take(5)
                .ToList();
            foreach (var b in missingMeet)
            {
                var res = await _googleMeet.EnsureBookingMeetingAsync(b.BookingId, cancellationToken);
                if (res.Ok && !string.IsNullOrWhiteSpace(res.MeetingUrl))
                {
                    b.MeetingUrl = res.MeetingUrl;
                }
                else if (!string.IsNullOrWhiteSpace(res.ErrorMessage))
                {
                    meetErrors[b.BookingId] = res.ErrorMessage;
                }
            }
        }

        return items.Select(b =>
        {
            var successOrRefunded = b.Payments
                .OrderByDescending(p => p.PaidAt ?? p.CreatedAt)
                .FirstOrDefault(p => p.Status is "Success" or "Refunded" or "PartiallyRefunded");
            var lastPayment = successOrRefunded ?? b.Payments.OrderByDescending(p => p.CreatedAt).FirstOrDefault();
            var latestAbsence = b.BookingReschedules
                .OrderByDescending(r => r.CreatedAt)
                .FirstOrDefault(r => r.Reason != null);
            return new BookingListItemDto
            {
                BookingId = b.BookingId,
                StudentId = b.StudentId,
                TutorId = b.TutorId,
                StudentName = b.Student.FullName,
                TutorName = b.Tutor.Tutor.FullName,
                SubjectName = b.Subject.SubjectName,
                ScheduledDate = b.ScheduledDate.ToString("yyyy-MM-dd"),
                StartTime = b.StartTime.ToString("HH:mm"),
                EndTime = b.EndTime.ToString("HH:mm"),
                Status = b.Status,
                Price = b.Price,
                TeachingMode = b.TeachingMode,
                Location = b.Location,
                MeetingUrl = b.MeetingUrl,
                MeetingError = meetErrors.TryGetValue(b.BookingId, out var mErr) ? mErr : null,
                IsToday = b.ScheduledDate == DateOnly.FromDateTime(DateTime.Today),
                PaymentType = "Online",
                PaymentStatus = lastPayment?.Status ?? (b.Status == "Confirmed" ? "Success" : "Unpaid"),
                HasReview = b.Review != null,
                ReviewId = b.Review?.ReviewId,
                ReviewRating = b.Review?.Rating,
                ReviewComment = b.Review?.Comment,
                PaymentDeadlineAt = b.PaymentDeadlineAt ?? (b.Status == "Pending" && b.Price > 0 ? b.CreatedAt.AddHours(12) : null),
                PaymentUrl = lastPayment?.PaymentUrl,
                TutorCompleted = b.TutorCompleted,
                StudentCompleted = b.StudentCompleted,
                LearnerIsParent = b.Student.Role?.RoleName == "Parent",
                IsCustomRequest = b.SlotId == null,
                LessonReport = b.LessonReport?.Content,
                LessonHomework = b.LessonReport?.Homework,
                LessonReportAt = (b.LessonReport?.UpdatedAt ?? b.LessonReport?.CreatedAt)?.ToString("yyyy-MM-dd HH:mm"),
                LessonAttendanceStatus = b.LessonReport?.AttendanceStatus,
                LessonPerformanceLevel = b.LessonReport?.PerformanceLevel,
                AbsenceRequestStatus = latestAbsence?.Status,
                AbsenceRequestReason = latestAbsence?.Reason,
                AbsenceRequestId = latestAbsence?.RescheduleId,
                AbsenceRequesterId = latestAbsence?.RequestedBy
            };
        }).ToList();
    }

    public async Task<(bool Success, int StatusCode, string Message, int? Data)> RequestAbsenceAsync(
        int userId, int bookingId, AbsenceRequestDto dto, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.", null);
        if (booking.Status == "Completed" || (booking.TutorCompleted && booking.StudentCompleted))
            return (false, 400, "Không thể xin nghỉ buổi học đã hoàn thành.", null);
        if (booking.Status is "Cancelled" or "Rejected" or "Excused")
            return (false, 400, "Buổi học không còn ở trạng thái có thể xin nghỉ.", null);
        if (booking.BookingReschedules.Any(r => r.Status == "Pending"))
            return (false, 409, "Buổi học này đã có yêu cầu xin nghỉ đang chờ xử lý.", null);

        var reason = (dto.Reason ?? "").Trim();
        if (reason.Length == 0)
            return (false, 400, "Vui lòng nhập lý do xin nghỉ.", null);
        if (reason.Length > 300)
            return (false, 400, "Lý do xin nghỉ không được vượt quá 300 ký tự.", null);

        var request = new BookingReschedule
        {
            BookingId = bookingId,
            RequestedBy = userId,
            OldDate = booking.ScheduledDate,
            OldStartTime = booking.StartTime,
            OldEndTime = booking.EndTime,
            NewDate = booking.ScheduledDate,
            NewStartTime = booking.StartTime,
            NewEndTime = booking.EndTime,
            Status = "Pending",
            Reason = reason,
            CreatedAt = DateTime.Now
        };
        _db.BookingReschedules.Add(request);
        await _db.SaveChangesAsync(cancellationToken);

        var recipientId = userId == booking.StudentId ? booking.TutorId : booking.StudentId;
        var senderLabel = userId == booking.StudentId ? "Học viên" : "Gia sư";
        await _notifications.NotifyAsync(
            recipientId,
            "AbsenceRequest",
            "Có yêu cầu xin nghỉ buổi học",
            $"{senderLabel} xin nghỉ buổi ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}-{booking.EndTime:HH\\:mm}). Lý do: {reason}",
            "Booking",
            bookingId,
            cancellationToken);

        return (true, 201, "Đã gửi yêu cầu xin nghỉ.", request.RescheduleId);
    }

    public async Task<(bool Success, int StatusCode, string Message)> RespondAbsenceAsync(
        int userId, int bookingId, int requestId, bool approve, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");

        var request = booking.BookingReschedules.FirstOrDefault(r => r.RescheduleId == requestId);
        if (request == null)
            return (false, 404, "Không tìm thấy yêu cầu xin nghỉ.");
        if (request.Status != "Pending")
            return (false, 400, "Yêu cầu xin nghỉ không còn ở trạng thái chờ xử lý.");
        if (request.RequestedBy == userId)
            return (false, 403, "Người gửi yêu cầu không thể tự duyệt yêu cầu của chính mình.");

        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);

        request.Status = approve ? "Approved" : "Rejected";
        request.ReviewedBy = userId;
        request.ReviewedAt = DateTime.Now;

        if (approve)
        {
            if (booking.Status == "Completed")
            {
                await tx.RollbackAsync(cancellationToken);
                return (false, 400, "Không thể duyệt nghỉ buổi học đã hoàn thành.");
            }
            booking.Status = "Excused";
            booking.CancelledBy = userId;
            booking.CancelledAt = DateTime.Now;
            booking.CancellationReason = $"Nghỉ được duyệt: {request.Reason}";
        }

        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        await _notifications.NotifyAsync(
            request.RequestedBy,
            approve ? "AbsenceApproved" : "AbsenceRejected",
            approve ? "Yêu cầu xin nghỉ đã được duyệt" : "Yêu cầu xin nghỉ bị từ chối",
            approve
                ? $"Yêu cầu xin nghỉ buổi ngày {booking.ScheduledDate:dd/MM/yyyy} đã được duyệt."
                : $"Yêu cầu xin nghỉ buổi ngày {booking.ScheduledDate:dd/MM/yyyy} đã bị từ chối.",
            "Booking",
            bookingId,
            cancellationToken);

        return (true, 200, approve ? "Đã duyệt yêu cầu xin nghỉ." : "Đã từ chối yêu cầu xin nghỉ.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> CancelAbsenceAsync(
        int userId, int bookingId, int requestId, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");

        var request = booking.BookingReschedules.FirstOrDefault(r => r.RescheduleId == requestId);
        if (request == null)
            return (false, 404, "Không tìm thấy yêu cầu xin nghỉ.");
        if (request.RequestedBy != userId)
            return (false, 403, "Chỉ người gửi yêu cầu mới được hủy.");
        if (request.Status != "Pending")
            return (false, 400, "Chỉ có thể hủy yêu cầu đang chờ xử lý.");

        request.Status = "Cancelled";
        request.ReviewedBy = userId;
        request.ReviewedAt = DateTime.Now;
        await _db.SaveChangesAsync(cancellationToken);
        return (true, 200, "Đã hủy yêu cầu xin nghỉ.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> RejectAsync(int tutorId, int bookingId, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .Include(b => b.Payments)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId && b.TutorId == tutorId, cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy booking.");
        if (booking.Status is not ("Pending" or "AwaitingTutor"))
            return (false, 400, "Chỉ từ chối được đơn đang chờ xác nhận.");

        using var tx = await _db.Database.BeginTransactionAsync(cancellationToken);

        booking.Status = "Rejected";
        booking.CancelledAt = DateTime.Now;
        booking.CancelledBy = tutorId;
        if (booking.SlotId is int slotId)
        {
            var slot = await _db.AvailabilitySlots.FirstOrDefaultAsync(s => s.SlotId == slotId, cancellationToken);
            if (slot is { IsRecurring: false })
                slot.IsBooked = false;
        }

        // Tự động hoàn tiền 100% nếu học viên đã thanh toán tiền giữ chỗ
        var successPayment = booking.Payments.FirstOrDefault(p => p.Status == "Success");
        if (successPayment != null)
        {
            var refund = new Refund
            {
                PaymentId = successPayment.PaymentId,
                BookingId = booking.BookingId,
                Amount = successPayment.Amount,
                RefundPercent = 100m,
                Reason = "Gia sư từ chối đơn đặt lịch",
                Status = "Processed",
                ProcessedAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            };
            _db.Refunds.Add(refund);
            successPayment.Status = "Refunded";
        }

        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        await _googleMeet.DeleteEventAsync(booking.GoogleEventId, cancellationToken);

        var notifyMsg = successPayment != null
            ? $"Gia sư đã từ chối buổi học ngày {booking.ScheduledDate:dd/MM/yyyy}. Số tiền {successPayment.Amount:N0} ₫ giữ chỗ của bạn đã được hệ thống tự động hoàn trả 100%."
            : $"Buổi {booking.ScheduledDate:dd/MM/yyyy} không được xác nhận. Bạn có thể đặt khung giờ khác.";

        await _notifications.NotifyAsync(
            booking.StudentId,
            "BookingRejected",
            "Gia sư đã từ chối buổi học",
            notifyMsg,
            "Booking",
            booking.BookingId,
            cancellationToken);

        return (true, 200, successPayment != null 
            ? "Đã từ chối đơn đặt lịch và tự động hoàn trả 100% tiền giữ chỗ cho học viên." 
            : "Đã từ chối đơn đặt lịch.");
    }

    public async Task EnsureTodayRemindersAsync(int userId, CancellationToken cancellationToken)
    {
        var today = DateOnly.FromDateTime(DateTime.Today);
        var bookings = await _db.Bookings
            .Where(b =>
                (b.StudentId == userId || b.TutorId == userId) &&
                b.ScheduledDate == today &&
                (b.Status == "Confirmed" || b.Status == "Pending"))
            .ToListAsync(cancellationToken);

        foreach (var booking in bookings)
        {
            var exists = await _db.Notifications.AnyAsync(n =>
                n.UserId == userId &&
                n.Type == "LessonReminder" &&
                n.RelatedEntityType == "Booking" &&
                n.RelatedEntityId == booking.BookingId, cancellationToken);
            if (exists) continue;

            var isTutor = booking.TutorId == userId;
            await _notifications.NotifyAsync(
                userId,
                "LessonReminder",
                isTutor ? "Nhắc lịch dạy hôm nay" : "Nhắc lịch học hôm nay",
                $"Hôm nay bạn có buổi lúc {booking.StartTime:HH\\:mm}.",
                "Booking",
                booking.BookingId,
                cancellationToken);
        }
    }

    public async Task<(bool Success, int StatusCode, string Message)> ConfirmAsync(int tutorId, int bookingId, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .Include(b => b.Payments)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId && b.TutorId == tutorId, cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy booking.");

        if (booking.Status == "AwaitingTutor")
        {
            var conflict = await _db.Bookings.AnyAsync(b =>
                b.BookingId != booking.BookingId &&
                b.TutorId == tutorId &&
                b.ScheduledDate == booking.ScheduledDate &&
                b.Status != "Cancelled" &&
                b.Status != "Rejected" &&
                b.Status != "AwaitingTutor" &&
                b.StartTime < booking.EndTime &&
                b.EndTime > booking.StartTime, cancellationToken);

            if (conflict)
                return (false, 409, "Khung giờ này đã trùng với một buổi học khác của bạn.");

            booking.Status = booking.Price <= 0 ? "Confirmed" : "Pending";
            if (booking.Status == "Confirmed")
                booking.ConfirmedAt = DateTime.Now;
            else
                booking.PaymentDeadlineAt = DateTime.Now.AddHours(12);

            await _db.SaveChangesAsync(cancellationToken);

            if (booking.Status == "Confirmed")
            {
                await _googleMeet.EnsureBookingMeetingAsync(booking.BookingId, cancellationToken);
                await _notifications.NotifyAsync(
                    booking.StudentId,
                    "BookingConfirmed",
                    "Gia sư đã xác nhận buổi học",
                    $"Buổi học ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}-{booking.EndTime:HH\\:mm}) đã được xác nhận.",
                    "Booking",
                    booking.BookingId,
                    cancellationToken);
                return (true, 200, "Đã xác nhận buổi học.");
            }

            await _notifications.NotifyAsync(
                booking.StudentId,
                "BookingApprovedForPayment",
                "Gia sư đã xác nhận lịch học — Vui lòng thanh toán trong 12 giờ",
                $"Gia sư đã đồng ý lịch học theo yêu cầu ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}). Vui lòng thanh toán trong vòng 12 giờ (trước {booking.PaymentDeadlineAt:HH:mm dd/MM/yyyy}), nếu không lịch sẽ tự động bị hủy.",
                "Booking",
                booking.BookingId,
                cancellationToken);

            return (true, 200, "Đã xác nhận yêu cầu đặt lịch và gửi thông báo yêu cầu học viên thanh toán trong 12 giờ.");
        }

        if (booking.Status != "Pending")
            return (false, 400, "Booking không ở trạng thái chờ xác nhận.");

        var hasPaid = booking.Payments.Any(p => p.Status == "Success");
        if (booking.Price > 0 && !hasPaid)
        {
            return (false, 400, "Học viên chưa hoàn tất thanh toán tiền giữ chỗ. Vui lòng chờ học viên thanh toán.");
        }

        booking.Status = "Confirmed";
        booking.ConfirmedAt = DateTime.Now;
        if (booking.SlotId is int slotId)
        {
            var slot = await _db.AvailabilitySlots.FirstOrDefaultAsync(s => s.SlotId == slotId, cancellationToken);
            if (slot is { IsRecurring: false })
                slot.IsBooked = true;
        }
        await _db.SaveChangesAsync(cancellationToken);

        await _googleMeet.EnsureBookingMeetingAsync(booking.BookingId, cancellationToken);

        await _notifications.NotifyAsync(
            booking.StudentId,
            "BookingConfirmed",
            "Gia sư đã xác nhận buổi học",
            $"Buổi học ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}-{booking.EndTime:HH\\:mm}) đã được xác nhận.",
            "Booking",
            booking.BookingId,
            cancellationToken);

        return (true, 200, "Đã xác nhận buổi học.");
    }

    public async Task<(bool Success, int StatusCode, string? MeetingUrl, string Message)> EnsureMeetLinkAsync(
        int userId, int bookingId, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .FirstOrDefaultAsync(b => b.BookingId == bookingId && (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, null, "Không tìm thấy buổi học.");
        if (booking.Status is not ("Confirmed" or "Completed"))
            return (false, 400, null, "Chỉ tạo phòng Google Meet cho buổi học đã xác nhận.");
        if (booking.Location != null && booking.Location.StartsWith("SOS:", StringComparison.Ordinal))
            return (false, 400, null, "Phiên SOS sử dụng phòng gọi trực tiếp trên hệ thống.");

        string? meetErr = null;
        if (string.IsNullOrWhiteSpace(booking.MeetingUrl))
        {
            var res = await _googleMeet.EnsureBookingMeetingAsync(booking.BookingId, cancellationToken);
            meetErr = res.ErrorMessage;
            if (res.Ok && !string.IsNullOrWhiteSpace(res.MeetingUrl))
                booking.MeetingUrl = res.MeetingUrl;
            else
                await _db.Entry(booking).ReloadAsync(cancellationToken);
        }

        if (string.IsNullOrWhiteSpace(booking.MeetingUrl))
            return (false, 502, null, meetErr ?? "Chưa thể tạo link Google Meet từ Google Calendar. Vui lòng kiểm tra cấu hình hoặc thử lại.");

        return (true, 200, booking.MeetingUrl, "Đã sẵn sàng phòng Google Meet.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> CompleteAsync(
        int userId, int bookingId, CancellationToken cancellationToken)
    {
        var booking = await _db.Bookings
            .Include(b => b.Student).ThenInclude(s => s.Role)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId, cancellationToken);
        if (booking == null || (booking.StudentId != userId && booking.TutorId != userId))
            return (false, 404, "Không tìm thấy buổi học.");
        if (booking.Status == "Completed")
            return (true, 200, "Buổi học đã hoàn thành.");
        if (booking.Status != "Confirmed")
            return (false, 400, "Chỉ hoàn thành được buổi đã được xác nhận.");

        var isTutor = booking.TutorId == userId;
        var nowVn = DateTime.UtcNow.AddHours(7);
        var lessonEndVn = booking.ScheduledDate.ToDateTime(booking.EndTime);
        if (lessonEndVn <= booking.ScheduledDate.ToDateTime(booking.StartTime))
            lessonEndVn = lessonEndVn.AddDays(1);

        if (nowVn < lessonEndVn)
        {
            return (false, 400, $"Buổi học chưa kết thúc ({booking.ScheduledDate:dd/MM/yyyy} {booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}), chưa thể xác nhận hoàn thành.");
        }

        if (isTutor)
        {
            if (booking.TutorCompleted)
                return (true, 200, "Bạn đã xác nhận dạy xong. Đang chờ phía bên kia.");
            booking.TutorCompleted = true;
        }
        else
        {
            if (booking.StudentCompleted)
                return (true, 200, "Bạn đã xác nhận học xong. Đang chờ gia sư.");
            booking.StudentCompleted = true;
        }

        var finished = booking.TutorCompleted && booking.StudentCompleted;
        if (finished)
        {
            booking.Status = "Completed";
            booking.CompletedAt = DateTime.Now;
        }
        await _db.SaveChangesAsync(cancellationToken);

        if (!finished)
        {
            await _notifications.NotifyAsync(
                isTutor ? booking.StudentId : booking.TutorId,
                "BookingComplete",
                isTutor ? "Gia sư đã xác nhận dạy xong" : "Phụ huynh/học viên đã xác nhận học xong",
                $"Buổi {booking.ScheduledDate:dd/MM/yyyy} đang chờ bạn xác nhận hoàn thành.",
                "Booking",
                booking.BookingId,
                cancellationToken);
            return (true, 200, isTutor
                ? "Đã ghi nhận. Buổi học hoàn thành khi học viên hoặc phụ huynh cũng xác nhận."
                : "Đã ghi nhận. Buổi học hoàn thành khi gia sư cũng xác nhận.");
        }

        await _notifications.NotifyAsync(
            booking.StudentId,
            "BookingComplete",
            "Buổi học đã hoàn thành",
            $"Buổi {booking.ScheduledDate:dd/MM/yyyy} đã hoàn thành.",
            "Booking",
            booking.BookingId,
            cancellationToken);

        if (booking.Student.Role?.RoleName == "Parent")
        {
            await _notifications.NotifyAsync(
                booking.TutorId,
                "LessonReport",
                "Gửi đánh giá buổi học cho phụ huynh",
                $"Buổi {booking.ScheduledDate:dd/MM/yyyy} đã xong. Hãy viết nhận xét để phụ huynh biết con học thế nào.",
                "Booking",
                booking.BookingId,
                cancellationToken);
        }

        return (true, 200, "Buổi học đã hoàn thành.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> SaveLessonReportAsync(
        int tutorId, int bookingId, LessonReportDto dto, CancellationToken cancellationToken)
    {
        var attendance = (dto.AttendanceStatus ?? "Present").Trim();
        if (attendance is not ("Present" or "Late" or "Absent" or "Excused"))
            return (false, 400, "Trạng thái điểm danh không hợp lệ.");

        var performance = (dto.PerformanceLevel ?? "Good").Trim();
        if (performance is not ("Good" or "Fair" or "NeedsImprovement"))
            return (false, 400, "Mức độ đánh giá học tập không hợp lệ.");

        var content = (dto.Content ?? "").Trim();
        var homework = string.IsNullOrWhiteSpace(dto.Homework) ? null : dto.Homework.Trim();
        if (content.Length < 10)
            return (false, 400, "Nội dung báo cáo cần ít nhất 10 ký tự.");
        if (content.Length > 2000)
            return (false, 400, "Nội dung báo cáo tối đa 2000 ký tự.");
        if (homework != null && homework.Length > 500)
            return (false, 400, "Bài tập về nhà tối đa 500 ký tự.");

        var booking = await _db.Bookings
            .Include(b => b.Student).ThenInclude(s => s.Role)
            .Include(b => b.LessonReport)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId && b.TutorId == tutorId, cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");
        if (booking.Status is not ("Confirmed" or "Completed"))
            return (false, 400, "Chỉ lập báo cáo cho buổi học đã xác nhận hoặc đã hoàn thành.");
        if (booking.Student.Role?.RoleName != "Parent")
            return (false, 400, "Báo cáo học tập & điểm danh áp dụng cho lịch học do phụ huynh đặt.");

        var now = DateTime.Now;
        if (booking.LessonReport == null)
        {
            booking.LessonReport = new LessonReport
            {
                BookingId = booking.BookingId,
                TutorId = tutorId,
                AttendanceStatus = attendance,
                PerformanceLevel = performance,
                Content = content,
                Homework = homework,
                CreatedAt = now
            };
        }
        else
        {
            booking.LessonReport.AttendanceStatus = attendance;
            booking.LessonReport.PerformanceLevel = performance;
            booking.LessonReport.Content = content;
            booking.LessonReport.Homework = homework;
            booking.LessonReport.UpdatedAt = now;
        }
        await _db.SaveChangesAsync(cancellationToken);

        var attendanceLabel = attendance switch
        {
            "Present" => "Có mặt",
            "Late" => "Đi muộn",
            "Absent" => "Vắng mặt",
            "Excused" => "Nghỉ có phép",
            _ => attendance
        };
        var performanceLabel = performance switch
        {
            "Good" => "Học tốt",
            "Fair" => "Khá",
            "NeedsImprovement" => "Cần cố gắng",
            _ => performance
        };

        await _notifications.NotifyAsync(
            booking.StudentId,
            "LessonReport",
            "Gia sư đã cập nhật báo cáo học tập & điểm danh",
            $"Buổi {booking.ScheduledDate:dd/MM/yyyy}: {attendanceLabel} • {performanceLabel}. Mở bảng báo cáo học tập để xem chi tiết.",
            "Booking",
            booking.BookingId,
            cancellationToken);

        return (true, 200, "Đã lưu báo cáo học tập & điểm danh cho phụ huynh.");
    }

    public async Task<LearningReportSummaryDto> GetLearningReportsAsync(
        int userId, string role, CancellationToken cancellationToken)
    {
        var isTutor = role.Equals("Tutor", StringComparison.OrdinalIgnoreCase);

        var query = _db.Bookings
            .AsNoTracking()
            .Include(b => b.Student).ThenInclude(s => s.Role)
            .Include(b => b.Tutor).ThenInclude(t => t.Tutor)
            .Include(b => b.Subject)
            .Include(b => b.LessonReport)
            .Where(b => (b.Status == "Confirmed" || b.Status == "Completed")
                        && b.Student.Role != null
                        && b.Student.Role.RoleName == "Parent");

        query = isTutor
            ? query.Where(b => b.TutorId == userId)
            : query.Where(b => b.StudentId == userId);

        var bookings = await query
            .OrderByDescending(b => b.ScheduledDate)
            .ThenByDescending(b => b.StartTime)
            .ToListAsync(cancellationToken);

        var rows = bookings.Select(b => new LearningReportRowDto
        {
            BookingId = b.BookingId,
            StudentId = b.StudentId,
            TutorId = b.TutorId,
            StudentName = b.Student.FullName,
            TutorName = b.Tutor.Tutor.FullName,
            SubjectName = b.Subject.SubjectName,
            ScheduledDate = b.ScheduledDate.ToString("yyyy-MM-dd"),
            StartTime = b.StartTime.ToString("HH:mm"),
            EndTime = b.EndTime.ToString("HH:mm"),
            BookingStatus = b.Status,
            TeachingMode = b.TeachingMode,
            HasReport = b.LessonReport != null,
            AttendanceStatus = b.LessonReport?.AttendanceStatus,
            PerformanceLevel = b.LessonReport?.PerformanceLevel,
            Content = b.LessonReport?.Content,
            Homework = b.LessonReport?.Homework,
            ReportedAt = (b.LessonReport?.UpdatedAt ?? b.LessonReport?.CreatedAt)?.ToString("yyyy-MM-dd HH:mm")
        }).ToList();

        return new LearningReportSummaryDto
        {
            TotalLessons = rows.Count,
            ReportedCount = rows.Count(r => r.HasReport),
            PresentCount = rows.Count(r => r.AttendanceStatus == "Present"),
            LateCount = rows.Count(r => r.AttendanceStatus == "Late"),
            AbsentCount = rows.Count(r => r.AttendanceStatus is "Absent" or "Excused"),
            GoodCount = rows.Count(r => r.PerformanceLevel == "Good"),
            FairCount = rows.Count(r => r.PerformanceLevel == "Fair"),
            NeedsImprovementCount = rows.Count(r => r.PerformanceLevel == "NeedsImprovement"),
            Items = rows
        };
    }

    public async Task<int> CancelExpiredUnpaidBookingsAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.Now;
        var expired = await _db.Bookings
            .Include(b => b.Slot)
            .Include(b => b.Payments)
            .Where(b => b.Status == "Pending"
                        && b.Price > 0
                        && !b.Payments.Any(p => p.Status == "Success")
                        && (b.PaymentDeadlineAt != null
                            ? b.PaymentDeadlineAt <= now
                            : b.CreatedAt.AddHours(12) <= now))
            .ToListAsync(cancellationToken);

        if (expired.Count == 0)
            return 0;

        foreach (var booking in expired)
        {
            booking.Status = "Cancelled";
            booking.CancelledAt = now;
            booking.CancellationReason = "Tự động hủy do học viên không thanh toán trong vòng 12 giờ.";
            if (booking.Slot != null && !booking.Slot.IsRecurring)
                booking.Slot.IsBooked = false;

            foreach (var pendingPayment in booking.Payments.Where(p => p.Status == "Pending"))
                pendingPayment.Status = "Cancelled";
        }

        await _db.SaveChangesAsync(cancellationToken);

        foreach (var booking in expired)
        {
            try
            {
                await _notifications.NotifyAsync(
                    booking.StudentId,
                    "BookingAutoCancelled",
                    "Lịch học đã tự động hủy do quá hạn thanh toán",
                    $"Buổi học ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}) đã tự động hủy vì chưa được thanh toán trong vòng 12 giờ.",
                    "Booking",
                    booking.BookingId,
                    cancellationToken);

                await _notifications.NotifyAsync(
                    booking.TutorId,
                    "BookingAutoCancelled",
                    "Lịch học đã tự động hủy do học viên quá hạn thanh toán",
                    $"Buổi học ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}) đã tự động hủy vì học viên không thanh toán trong vòng 12 giờ.",
                    "Booking",
                    booking.BookingId,
                    cancellationToken);
            }
            catch
            {
                /* Lỗi gửi thông báo không làm gián đoạn vòng lặp hủy đơn */
            }
        }

        return expired.Count;
    }

    private static List<DateOnly> GenerateRecurringDates(DateOnly startDate, int months, HashSet<byte> patternDays)
    {
        var endDate = startDate.AddMonths(months);
        var dates = new List<DateOnly>();
        for (var date = startDate; date < endDate; date = date.AddDays(1))
        {
            var isoDay = date.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)date.DayOfWeek;
            if (patternDays.Contains(isoDay))
                dates.Add(date);
        }
        return dates;
    }

    private static bool MatchesDay(byte slotDay, DateOnly date)
    {
        var isoDay = date.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)date.DayOfWeek;
        var normalizedSlotDay = slotDay == 0 ? (byte)7 : slotDay;
        return normalizedSlotDay == isoDay;
    }
}
