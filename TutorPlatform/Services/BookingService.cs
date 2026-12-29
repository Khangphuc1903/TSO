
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

            if (!slot.IsRecurring && slot.IsBooked &&
                string.Equals(dto.LearningType?.Trim(), "Private", StringComparison.OrdinalIgnoreCase))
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

            // Lịch theo yêu cầu: học viên tự chọn ca 2 giờ nằm ngoài các lịch đã mở / đã có người đặt của gia sư.
            if (Math.Abs(durationMinutes - 120) > 0.5)
                return (false, StatusCodes.Status400BadRequest, "Ca học theo yêu cầu phải kéo dài đúng 2 giờ.", null);
            if (startTime < new TimeOnly(6, 0) || endTime > new TimeOnly(22, 0))
                return (false, StatusCodes.Status400BadRequest, "Ca học theo yêu cầu phải nằm trong khung 06:00 – 22:00.", null);

            scheduledDate = dto.ScheduledDate.Value;

            var customIsoDay = scheduledDate.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)scheduledDate.DayOfWeek;
            var customIsSunday = customIsoDay == 7;
            var overlapsTutorSlot = await _db.AvailabilitySlots
                .AsNoTracking()
                .AnyAsync(s =>
                    s.TutorId == dto.TutorId &&
                    s.StartTime < endTime &&
                    s.EndTime > startTime &&
                    ((s.SpecificDate.HasValue && s.SpecificDate.Value == scheduledDate) ||
                     (s.IsRecurring && s.DayOfWeek.HasValue &&
                      (s.DayOfWeek.Value == customIsoDay || (customIsSunday && s.DayOfWeek.Value == 0)))),
                    cancellationToken);
            if (overlapsTutorSlot)
                return (false, StatusCodes.Status409Conflict,
                    "Ca học này trùng với lịch dạy đã mở của gia sư. Vui lòng chọn ca rảnh khác.", null);
        }

        if (dto.IsRecurringPackage)
        {
            if (!string.IsNullOrWhiteSpace(dto.StartTime) || !string.IsNullOrWhiteSpace(dto.EndTime))
            {
                if (!TimeOnly.TryParse(dto.StartTime, out var recurringStart) ||
                    !TimeOnly.TryParse(dto.EndTime, out var recurringEnd))
                    return (false, StatusCodes.Status400BadRequest, "Vui lòng chọn giờ bắt đầu và kết thúc hợp lệ.", null);
                if (recurringEnd <= recurringStart)
                    return (false, StatusCodes.Status400BadRequest, "Giờ kết thúc phải sau giờ bắt đầu.", null);

                var recurringDuration = recurringEnd.ToTimeSpan() - recurringStart.ToTimeSpan();
                if (recurringDuration.TotalMinutes < 30 || recurringDuration.TotalMinutes > 480)
                    return (false, StatusCodes.Status400BadRequest, "Thời lượng buổi học phải từ 30 phút đến 8 giờ.", null);

                startTime = recurringStart;
                endTime = recurringEnd;
            }
        }

        var nowVn = DateTime.UtcNow.AddHours(7);
        var lessonStartVn = scheduledDate.ToDateTime(startTime);
        if (lessonStartVn <= nowVn)
            return (false, StatusCodes.Status400BadRequest, "Không thể đặt lịch trong quá khứ.", null);
        if (lessonStartVn < nowVn.AddHours(13))
            return (false, StatusCodes.Status400BadRequest, "Không thể đặt lịch trong vòng 13 giờ trước khi buổi học bắt đầu.", null);

        var learningType = (dto.LearningType ?? "Private").Trim();
        if (!learningType.Equals("Group", StringComparison.OrdinalIgnoreCase) &&
            !learningType.Equals("Private", StringComparison.OrdinalIgnoreCase))
            learningType = "Private";

        await using var capacityTx = dto.IsRecurringPackage
            ? null
            : await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        if (capacityTx != null)
        {
            await LockTutorProfileAsync(dto.TutorId, cancellationToken);
        }

        var sessionBookings = await _db.Bookings
            .AsNoTracking()
            .Where(b =>
                b.TutorId == dto.TutorId &&
                b.ScheduledDate == scheduledDate &&
                b.Status != "Cancelled" &&
                b.Status != "Rejected" &&
                b.Status != "Excused" &&
                b.StartTime < endTime &&
                b.EndTime > startTime)
            .Select(b => new { b.StudentId, b.TeachingMode })
            .ToListAsync(cancellationToken);

        if (learningType.Equals("Private", StringComparison.OrdinalIgnoreCase))
        {
            if (sessionBookings.Count > 0)
                return (false, StatusCodes.Status409Conflict,
                    "Khung giờ này đã được học viên khác đăng ký theo hình thức 1-1 hoặc lớp học.", null);
        }
        else
        {
            var privateSession = sessionBookings.Any(b =>
                b.TeachingMode != null &&
                b.TeachingMode.Contains("PRIVATE", StringComparison.OrdinalIgnoreCase));
            if (privateSession)
                return (false, StatusCodes.Status409Conflict, "Khung giờ này đã được đăng ký học kèm 1-1.", null);

            var groupStudents = sessionBookings
                .Where(b => b.TeachingMode != null &&
                    b.TeachingMode.Contains("GROUP", StringComparison.OrdinalIgnoreCase))
                .Select(b => b.StudentId)
                .Distinct()
                .Count();
            if (groupStudents >= 5)
                return (false, StatusCodes.Status409Conflict, "Lớp học này đã đủ 5 học viên.", null);
            if (sessionBookings.Any(b => b.StudentId == studentId))
                return (false, StatusCodes.Status409Conflict, "Bạn đã đăng ký khung giờ này.", null);
        }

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

        // FIX 1: Đảm bảo mode không bị null trước khi gọi Equals.
        var mode = string.IsNullOrWhiteSpace(dto.TeachingMode)
            ? (tutorProfile.TeachingMode ?? "Online")
            : dto.TeachingMode.Trim();

        mode = learningType.Equals("Group", StringComparison.OrdinalIgnoreCase)
            ? (mode.Equals("Offline", StringComparison.OrdinalIgnoreCase) ? "Offline-GROUP" : "Online-GROUP")
            : (mode.Equals("Offline", StringComparison.OrdinalIgnoreCase) ? "Offline-PRIVATE" : "Online-PRIVATE");

        var hourlyMin = tutorProfile.HourlyRateMin ?? tutorProfile.HourlyRateMax ?? 0;
        var hourlyMax = tutorProfile.HourlyRateMax ?? tutorProfile.HourlyRateMin ?? hourlyMin;
        if (hourlyMax < hourlyMin) hourlyMax = hourlyMin;
        var sessionMin = Math.Round(hourlyMin, 0);
        var sessionMax = Math.Round(hourlyMax, 0);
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

        bool isPrivateBooking = learningType.Equals("Private", StringComparison.OrdinalIgnoreCase);
        bool needsTutorApproval = isCustomRequest || isPrivateBooking;

        var initialStatus = needsTutorApproval
            ? "AwaitingTutor"
            : (price <= 0 ? "Confirmed" : "Pending");

        var nowUtc = DateTime.UtcNow;
        var paymentDeadline = initialStatus == "Pending" ? nowUtc.AddHours(12) : (DateTime?)null;

        if (dto.IsRecurringPackage)
        {
            if (dto.RecurringMonths < 1 || dto.RecurringMonths > 12)
                return (false, StatusCodes.Status400BadRequest, "Thời hạn gói học phải từ 1 đến 12 tháng.", null);
            if (!isCustomRequest && !slot!.DayOfWeek.HasValue)
                return (false, StatusCodes.Status400BadRequest, "Gói học định kỳ yêu cầu khung giờ lặp lại theo thứ.", null);

            var selectedIsoDay = isCustomRequest
                ? (scheduledDate.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)scheduledDate.DayOfWeek)
                : (slot!.DayOfWeek == 0 ? (byte)7 : slot.DayOfWeek!.Value);

            var rawPattern = (dto.RecurringWeekPattern ?? "weekly").Trim();
            var patternDays = new HashSet<byte>();
            string normalizedPattern;

            if (string.IsNullOrEmpty(rawPattern) ||
                rawPattern.Equals("weekly", StringComparison.OrdinalIgnoreCase))
            {
                patternDays.Add(selectedIsoDay);
                normalizedPattern = "weekly";
            }
            else if (rawPattern == "246")
            {
                patternDays.UnionWith(new byte[] { 1, 3, 5 });
                normalizedPattern = "246";
            }
            else if (rawPattern == "357")
            {
                patternDays.UnionWith(new byte[] { 2, 4, 6 });
                normalizedPattern = "357";
            }
            else if (rawPattern == "67")
            {
                patternDays.UnionWith(new byte[] { 6, 7 });
                normalizedPattern = "67";
            }
            else
            {
                foreach (var token in rawPattern.Split(
                    ',',
                    StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
                {
                    if (byte.TryParse(token, out var dayNum))
                    {
                        var iso = dayNum == 0 ? (byte)7 : dayNum;

                        if (iso is >= 1 and <= 7)
                            patternDays.Add(iso);
                    }
                }

                if (patternDays.Count == 0)
                    return (false, StatusCodes.Status400BadRequest,
                        "Mẫu lặp hàng tuần không hợp lệ.", null);

                normalizedPattern = string.Join(",", patternDays.OrderBy(d => d));
            }

            if (!patternDays.Contains(selectedIsoDay))
                return (false, StatusCodes.Status400BadRequest, "Khung giờ đã chọn không thuộc lịch lặp lại đã chọn.", null);

            var slotIdByIsoDay = new Dictionary<byte, int>();
            if (!isCustomRequest)
            {
                var tutorRecurringSlots = await _db.AvailabilitySlots
                    .AsNoTracking()
                    .Where(s => s.TutorId == dto.TutorId && s.IsRecurring && s.StartTime == startTime && s.EndTime == endTime)
                    .ToListAsync(cancellationToken);

                foreach (var rs in tutorRecurringSlots)
                {
                    if (!rs.DayOfWeek.HasValue) continue;
                    var iso = rs.DayOfWeek.Value == 0 ? (byte)7 : rs.DayOfWeek.Value;
                    slotIdByIsoDay.TryAdd(iso, rs.SlotId);
                }
                slotIdByIsoDay.TryAdd(selectedIsoDay, slot!.SlotId);

                foreach (var reqDay in patternDays)
                {
                    if (!slotIdByIsoDay.ContainsKey(reqDay))
                    {
                        return (false, StatusCodes.Status400BadRequest,
                            $"Gia sư chưa mở lịch lặp lại cùng khung giờ {startTime:HH\\:mm}–{endTime:HH\\:mm} cho đủ các thứ đã chọn.", null);
                    }
                }
            }

            var bookingDateVn = DateOnly.FromDateTime(nowUtc.AddHours(7));
            var cycleAnchorDate = scheduledDate >= bookingDateVn && scheduledDate <= bookingDateVn.AddDays(7)
                ? bookingDateVn
                : scheduledDate;

            var recurringDates = GenerateRecurringDatesFromAnchor(scheduledDate, cycleAnchorDate, dto.RecurringMonths, patternDays);
            if (recurringDates.Count == 0)
                return (false, StatusCodes.Status400BadRequest, "Không có buổi học nào trong thời hạn gói đã chọn.", null);

            await using var recurringTx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
            await LockTutorProfileAsync(dto.TutorId, cancellationToken);

            // FIX 3: Buổi Excused không còn chiếm khung giờ.
            var activeStatuses = new[] { "Pending", "AwaitingTutor", "Confirmed", "Completed" };

            foreach (var date in recurringDates)
            {
                var lessonStart = date.ToDateTime(startTime);
                var recurNowVn = DateTime.UtcNow.AddHours(7);
                if (lessonStart <= recurNowVn || lessonStart < recurNowVn.AddHours(13))
                    return (false, StatusCodes.Status400BadRequest, $"Buổi ngày {date:dd/MM/yyyy} nằm trong quá khứ hoặc không đủ 13 giờ để đặt.", null);

                var dateBookings = await _db.Bookings
                    .AsNoTracking()
                    .Where(b =>
                        b.TutorId == dto.TutorId &&
                        b.ScheduledDate == date &&
                        activeStatuses.Contains(b.Status) &&
                        b.StartTime < endTime &&
                        b.EndTime > startTime)
                    .Select(b => new { b.StudentId, b.TeachingMode })
                    .ToListAsync(cancellationToken);

                if (learningType.Equals("Private", StringComparison.OrdinalIgnoreCase))
                {
                    if (dateBookings.Count > 0)
                        return (false, StatusCodes.Status409Conflict, $"Gia sư đã có xung đột lịch tại buổi ngày {date:dd/MM/yyyy}.", null);
                }
                else
                {
                    if (dateBookings.Any(b => b.TeachingMode != null && b.TeachingMode.Contains("PRIVATE", StringComparison.OrdinalIgnoreCase)))
                        return (false, StatusCodes.Status409Conflict, $"Khung giờ ngày {date:dd/MM/yyyy} đã được đăng ký 1-1.", null);

                    var groupStudents = dateBookings
                        .Where(b => b.TeachingMode != null && b.TeachingMode.Contains("GROUP", StringComparison.OrdinalIgnoreCase))
                        .Select(b => b.StudentId)
                        .Distinct()
                        .Count();
                    if (groupStudents >= 5)
                        return (false, StatusCodes.Status409Conflict, $"Lớp học ngày {date:dd/MM/yyyy} đã đủ 5 học viên.", null);
                    if (dateBookings.Any(b => b.StudentId == studentId))
                        return (false, StatusCodes.Status409Conflict, $"Bạn đã đăng ký buổi ngày {date:dd/MM/yyyy}.", null);
                }

                if (isCustomRequest)
                {
                    var reqDay = (byte)date.DayOfWeek;
                    var overlapsTutorSlot = await _db.AvailabilitySlots
                        .AsNoTracking()
                        .AnyAsync(s =>
                            s.TutorId == dto.TutorId &&
                            s.StartTime < endTime &&
                            s.EndTime > startTime &&
                            ((s.IsRecurring && s.DayOfWeek == reqDay) ||
                             (!s.IsRecurring && s.SpecificDate == date)),
                            cancellationToken);
                    if (overlapsTutorSlot)
                        return (false, StatusCodes.Status409Conflict,
                            $"Ca học ngày {date:dd/MM/yyyy} trùng với lịch dạy đã mở của gia sư. Vui lòng chọn ca rảnh khác.", null);
                }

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
                var dateIso = date.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)date.DayOfWeek;
                int? mappedSlotId = isCustomRequest
                    ? null
                    : (slotIdByIsoDay.TryGetValue(dateIso, out var sid) ? sid : slot!.SlotId);

                // Hạn thanh toán theo kỳ 1 tháng tính từ ngày đặt lịch.
                DateTime? sessionDeadline = null;
                if (initialStatus == "Pending")
                {
                    var cycleIndex = BillingCycle.IndexOf(date, bookingDateVn, recurringDates);
                    var cycleFirstDate = recurringDates.First(d =>
                        BillingCycle.IndexOf(d, bookingDateVn, recurringDates) == cycleIndex);
                    sessionDeadline = BillingCycle.PaymentDeadlineUtc(
                        nowUtc, date.ToDateTime(startTime), cycleIndex, cycleFirstDate.ToDateTime(startTime));
                }
                var recurringBooking = new Booking
                {
                    StudentId = studentId,
                    TutorId = dto.TutorId,
                    SubjectId = dto.SubjectId,
                    SlotId = mappedSlotId,
                    ScheduledDate = date,
                    StartTime = startTime,
                    EndTime = endTime,
                    TeachingMode = mode,
                    Location = tutorProfile.Tutor?.City,
                    Price = price,
                    PaymentType = "Online",
                    Status = initialStatus,
                    ConfirmedAt = initialStatus == "Confirmed" ? nowUtc : null,
                    PaymentDeadlineAt = sessionDeadline,
                    CreatedAt = nowUtc
                };
                _db.Bookings.Add(recurringBooking);
                bookings.Add(recurringBooking);
            }

            await AssignSeriesAsync(bookings, bookingDateVn, cancellationToken);
            await _db.SaveChangesAsync(cancellationToken);
            await recurringTx.CommitAsync(cancellationToken);

            if (initialStatus == "Confirmed")
            {
                foreach (var b in bookings)
                {
                    var meetRes = await _googleMeet.EnsureBookingMeetingAsync(b.BookingId, cancellationToken);
                    if (meetRes.Ok && !string.IsNullOrWhiteSpace(meetRes.MeetingUrl))
                        b.MeetingUrl = meetRes.MeetingUrl;
                }
            }

            var first = bookings[0];
            var firstMonthEndDate = cycleAnchorDate.AddMonths(1);
            var firstMonthBookingIds = bookings
                .Where(b => b.ScheduledDate < firstMonthEndDate)
                .Select(b => b.BookingId)
                .ToArray();
            var remainingBookingIds = bookings
                .Where(b => b.ScheduledDate >= firstMonthEndDate)
                .Select(b => b.BookingId)
                .ToArray();
            var paymentPlan = string.Equals(dto.RecurringPaymentPlan, "FirstMonth", StringComparison.OrdinalIgnoreCase) && dto.RecurringMonths > 1
                ? "FirstMonth"
                : "FullPackage";
            var firstMonthPrice = bookings
                .Where(b => b.ScheduledDate < firstMonthEndDate)
                .Sum(b => b.Price);
            var totalPackagePrice = bookings.Sum(b => b.Price);
            await _notifications.NotifyAsync(
                dto.TutorId,
                "RecurringBookingRequest",
                "Có gói lịch học theo tháng mới",
                $"Học viên đã đăng ký gói {dto.RecurringMonths} tháng ({bookings.Count} buổi lặp lại hàng tuần, bắt đầu từ {first.ScheduledDate:dd/MM/yyyy}).",
                "Booking",
                first.BookingId,
                cancellationToken);

            return (true, StatusCodes.Status201Created,
                needsTutorApproval
                    ? $"Đã gửi yêu cầu gói {dto.RecurringMonths} tháng ({bookings.Count} buổi) — cần đợi gia sư xác nhận trước khi thanh toán."
                    : $"Đăng ký gói {dto.RecurringMonths} tháng thành công — đã tạo {bookings.Count} buổi học lặp lại hàng tuần.",
                new
                {
                    bookingIds = bookings.Select(b => b.BookingId).ToArray(),
                    firstMonthBookingIds,
                    remainingBookingIds,
                    paymentPlan,
                    firstMonthPrice,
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
                    recurringWeekPattern = normalizedPattern,
                    recurringMonths = dto.RecurringMonths,
                    totalPrice = totalPackagePrice,
                    endDate = bookings[^1].ScheduledDate.ToString("yyyy-MM-dd"),
                    needsTutorApproval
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
            ConfirmedAt = initialStatus == "Confirmed" ? nowUtc : null,
            PaymentDeadlineAt = paymentDeadline,
            CreatedAt = nowUtc
        };

        // Buổi đặt lẻ để trống SeriesId và được gom kỳ theo cửa sổ 1 tháng, trừ khi kỳ đó đã mở khóa hoặc bị đóng băng.
        var sameCourse = await LoadCourseBookingsAsync(booking, cancellationToken);
        if (MonthlyEscrow.WouldJoinClosedCycle(sameCourse, booking))
            await AssignSeriesAsync(new[] { booking }, MonthlyEscrow.VnDate(nowUtc), cancellationToken);

        _db.Bookings.Add(booking);

        if (slot is { IsRecurring: false })
        {
            if (learningType.Equals("Private", StringComparison.OrdinalIgnoreCase))
            {
                slot.IsBooked = true;
            }
            else
            {
                var groupCountAfter = sessionBookings
                    .Where(b => b.TeachingMode != null &&
                        b.TeachingMode.Contains("GROUP", StringComparison.OrdinalIgnoreCase))
                    .Select(b => b.StudentId)
                    .Append(studentId)
                    .Distinct()
                    .Count();
                if (groupCountAfter >= 5)
                    slot.IsBooked = true;
            }
        }

        await _db.SaveChangesAsync(cancellationToken);
        if (capacityTx != null)
            await capacityTx.CommitAsync(cancellationToken);

        if (initialStatus == "Confirmed")
        {
            var meetRes = await _googleMeet.EnsureBookingMeetingAsync(booking.BookingId, cancellationToken);
            if (meetRes.Ok && !string.IsNullOrWhiteSpace(meetRes.MeetingUrl))
                booking.MeetingUrl = meetRes.MeetingUrl;
        }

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
        else if (isPrivateBooking)
        {
            await _notifications.NotifyAsync(
                dto.TutorId,
                "PrivateBookingRequest",
                "Yêu cầu đặt lịch kèm 1-1 mới",
                $"Học viên muốn đặt lịch kèm 1-1 vào ngày {scheduledDate:dd/MM/yyyy} ({startTime:HH\\:mm}–{endTime:HH\\:mm}). Vui lòng xác nhận hoặc từ chối.",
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

        var responseMsg = needsTutorApproval
            ? "Đã gửi yêu cầu đặt lịch — cần đợi gia sư xác nhận. Sau khi gia sư đồng ý, bạn cần thanh toán trong vòng 12 giờ."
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
            needsTutorApproval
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
                .ThenInclude(r => r.RequestedByNavigation)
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
                .Take(50)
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
                .FirstOrDefault(IsAbsenceRequest);
            var latestScheduleChange = b.BookingReschedules
                .Where(IsScheduleChangeRequest)
                .OrderByDescending(r => r.CreatedAt)
                .FirstOrDefault();
            return new BookingListItemDto
            {
                BookingId = b.BookingId,
                StudentId = b.StudentId,
                TutorId = b.TutorId,
                SubjectId = b.SubjectId,
                StudentName = b.Student.FullName,
                TutorName = b.Tutor.Tutor.FullName,
                SubjectName = b.Subject.SubjectName,
                ScheduledDate = b.ScheduledDate.ToString("yyyy-MM-dd"),
                StartTime = b.StartTime.ToString("HH:mm"),
                EndTime = b.EndTime.ToString("HH:mm"),
                CreatedAt = DateTime.SpecifyKind(b.CreatedAt, DateTimeKind.Utc),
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
                PaymentDeadlineAt = (b.PaymentDeadlineAt ?? (b.Status == "Pending" && b.Price > 0 ? b.CreatedAt.AddHours(12) : (DateTime?)null)) is DateTime deadlineVal
                    ? DateTime.SpecifyKind(deadlineVal, DateTimeKind.Utc)
                    : null,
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
                AbsenceRequesterId = latestAbsence?.RequestedBy,
                ScheduleChangeStatus = latestScheduleChange?.Status,
                ScheduleChangeReason = latestScheduleChange?.Reason,
                ScheduleChangeRequestId = latestScheduleChange?.RescheduleId,
                ScheduleChangeRequesterId = latestScheduleChange?.RequestedBy,
                ScheduleChangeRequesterName = latestScheduleChange?.RequestedByNavigation.FullName,
                ScheduleChangeOldDate = latestScheduleChange?.OldDate.ToString("yyyy-MM-dd"),
                ScheduleChangeOldStartTime = latestScheduleChange?.OldStartTime.ToString("HH:mm"),
                ScheduleChangeOldEndTime = latestScheduleChange?.OldEndTime.ToString("HH:mm"),
                ScheduleChangeNewDate = latestScheduleChange?.NewDate.ToString("yyyy-MM-dd"),
                ScheduleChangeNewStartTime = latestScheduleChange?.NewStartTime.ToString("HH:mm"),
                ScheduleChangeNewEndTime = latestScheduleChange?.NewEndTime.ToString("HH:mm")
            };
        }).ToList();
    }

    public async Task<(bool Success, int StatusCode, string Message, int? Data)> RequestAbsenceAsync(
        int userId, int bookingId, AbsenceRequestDto dto, CancellationToken cancellationToken)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await LockBookingRowAsync(bookingId, cancellationToken);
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
        await tx.CommitAsync(cancellationToken);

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
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await LockBookingRowAsync(bookingId, cancellationToken);
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .Include(b => b.Payments)
            .Include(b => b.Slot)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");

        var request = booking.BookingReschedules.FirstOrDefault(r => r.RescheduleId == requestId && IsAbsenceRequest(r));
        if (request == null)
            return (false, 404, "Không tìm thấy yêu cầu xin nghỉ.");
        if (request.Status != "Pending")
            return (false, 400, "Yêu cầu xin nghỉ không còn ở trạng thái chờ xử lý.");
        if (request.RequestedBy == userId)
            return (false, 403, "Người gửi yêu cầu không thể tự duyệt yêu cầu của chính mình.");

        request.Status = approve ? "Approved" : "Rejected";
        request.ReviewedBy = userId;
        request.ReviewedAt = DateTime.Now;
        var refundAmount = 0m;

        if (approve)
        {
            if (booking.Status == "Completed")
            {
                await tx.RollbackAsync(cancellationToken);
                return (false, 400, "Không thể duyệt nghỉ buổi học đã hoàn thành.");
            }

            // FIX 4: Không duyệt nghỉ nếu booking đã ở trạng thái kết thúc.
            if (booking.Status is "Cancelled" or "Rejected" or "Excused")
            {
                await tx.RollbackAsync(cancellationToken);
                return (false, 400, "Buổi học không còn ở trạng thái có thể duyệt xin nghỉ.");
            }

            booking.Status = "Excused";
            booking.CancelledBy = userId;
            booking.CancelledAt = DateTime.UtcNow;
            booking.CancellationReason = $"Nghỉ được duyệt: {request.Reason}";
            if (booking.Slot is { IsRecurring: false })
                booking.Slot.IsBooked = false;

            // Buổi nghỉ được duyệt: hoàn 100% học phí, không giữ tiền trong ký quỹ.
            foreach (var payment in booking.Payments)
            {
                if (payment.Status == "Success" && payment.TutorPaidAt == null)
                {
                    _db.Refunds.Add(RefundFactory.Create(payment, payment.Amount, 100m, booking.CancellationReason));
                    refundAmount += payment.Amount;
                }
                else if (payment.Status == "Pending")
                {
                    payment.Status = "Cancelled";
                }
            }
        }

        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        if (approve && _googleMeet != null)
            await _googleMeet.DeleteEventAsync(booking.GoogleEventId, cancellationToken);

        var refundNotice = refundAmount > 0
            ? $" Học phí {refundAmount:N0} ₫ đang chờ hoàn 100% cho học viên."
            : string.Empty;
        await _notifications.NotifyAsync(
            request.RequestedBy,
            approve ? "AbsenceApproved" : "AbsenceRejected",
            approve ? "Yêu cầu xin nghỉ đã được duyệt" : "Yêu cầu xin nghỉ bị từ chối",
            approve
                ? $"Yêu cầu xin nghỉ buổi ngày {booking.ScheduledDate:dd/MM/yyyy} đã được duyệt.{refundNotice}"
                : $"Yêu cầu xin nghỉ buổi ngày {booking.ScheduledDate:dd/MM/yyyy} đã bị từ chối.",
            "Booking",
            bookingId,
            cancellationToken);

        return (true, 200, approve ? $"Đã duyệt yêu cầu xin nghỉ.{refundNotice}" : "Đã từ chối yêu cầu xin nghỉ.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> CancelAbsenceAsync(
        int userId, int bookingId, int requestId, CancellationToken cancellationToken)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await LockBookingRowAsync(bookingId, cancellationToken);
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");

        var request = booking.BookingReschedules.FirstOrDefault(r => r.RescheduleId == requestId && IsAbsenceRequest(r));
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
        await tx.CommitAsync(cancellationToken);

        var recipientId = userId == booking.StudentId ? booking.TutorId : booking.StudentId;
        await _notifications.NotifyAsync(
            recipientId,
            "AbsenceCancelled",
            "Yêu cầu xin nghỉ đã được hủy",
            $"Yêu cầu xin nghỉ buổi ngày {booking.ScheduledDate:dd/MM/yyyy} đã được người gửi hủy.",
            "Booking",
            bookingId,
            cancellationToken);
        return (true, 200, "Đã hủy yêu cầu xin nghỉ.");
    }

    public async Task<(bool Success, int StatusCode, string Message, int? Data)> RequestScheduleChangeAsync(
        int userId, int bookingId, ScheduleChangeRequestDto dto, CancellationToken cancellationToken)
    {
        var reason = (dto.Reason ?? "").Trim();
        if (dto.NewDate == default || dto.NewEndTime <= dto.NewStartTime)
            return (false, 400, "Ngày và khung giờ mới không hợp lệ.", null);

        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await LockBookingRowAsync(bookingId, cancellationToken);
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.", null);
        if (booking.Status != "Confirmed" || booking.TutorCompleted || booking.StudentCompleted)
            return (false, 400, "Chỉ có thể đổi lịch cho buổi học đã xác nhận và chưa hoàn thành.", null);

        var nowVn = DateTime.UtcNow.AddHours(7);
        if (booking.ScheduledDate.ToDateTime(booking.StartTime) <= nowVn)
            return (false, 400, "Không thể đổi lịch cho buổi học đã bắt đầu hoặc đã qua.", null);
        if (dto.NewDate.ToDateTime(dto.NewStartTime) <= nowVn)
            return (false, 400, "Thời gian mới phải nằm trong tương lai.", null);
        if (dto.NewDate == booking.ScheduledDate &&
            dto.NewStartTime == booking.StartTime &&
            dto.NewEndTime == booking.EndTime)
            return (false, 400, "Thời gian mới phải khác lịch hiện tại.", null);
        if (dto.NewEndTime.ToTimeSpan() - dto.NewStartTime.ToTimeSpan()
            != booking.EndTime.ToTimeSpan() - booking.StartTime.ToTimeSpan())
            return (false, 400, "Thời lượng buổi học phải được giữ nguyên khi đổi lịch.", null);
        if (booking.BookingReschedules.Any(r => r.Status == "Pending"))
            return (false, 409, "Buổi học đang có một yêu cầu xin nghỉ hoặc đổi lịch chờ xử lý.", null);

        var request = new BookingReschedule
        {
            BookingId = bookingId,
            RequestedBy = userId,
            OldDate = booking.ScheduledDate,
            OldStartTime = booking.StartTime,
            OldEndTime = booking.EndTime,
            NewDate = dto.NewDate,
            NewStartTime = dto.NewStartTime,
            NewEndTime = dto.NewEndTime,
            Status = "Pending",
            Reason = reason.Length == 0 ? null : reason,
            CreatedAt = DateTime.Now
        };
        _db.BookingReschedules.Add(request);
        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var recipientId = userId == booking.StudentId ? booking.TutorId : booking.StudentId;
        var senderLabel = userId == booking.TutorId ? "Gia sư" : "Học viên/Phụ huynh";
        await _notifications.NotifyAsync(
            recipientId,
            "BookingRescheduleRequested",
            "Có yêu cầu đổi lịch học",
            $"{senderLabel} đề xuất đổi lịch từ {FormatSchedule(booking.ScheduledDate, booking.StartTime, booking.EndTime)} sang {FormatSchedule(dto.NewDate, dto.NewStartTime, dto.NewEndTime)}.",
            "Booking",
            bookingId,
            cancellationToken);

        return (true, 201, "Đã gửi yêu cầu đổi lịch. Lịch học chỉ cập nhật sau khi bên còn lại chấp nhận.", request.RescheduleId);
    }

    public async Task<(bool Success, int StatusCode, string Message)> RespondScheduleChangeAsync(
        int userId, int bookingId, int requestId, bool accept, CancellationToken cancellationToken)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await LockBookingRowAsync(bookingId, cancellationToken);
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");

        var request = booking.BookingReschedules.FirstOrDefault(r =>
            r.RescheduleId == requestId && IsScheduleChangeRequest(r));
        if (request == null)
            return (false, 404, "Không tìm thấy yêu cầu đổi lịch.");
        if (request.Status != "Pending")
            return (false, 409, "Yêu cầu đổi lịch đã được xử lý hoặc không còn chờ xác nhận.");
        if (request.RequestedBy == userId)
            return (false, 403, "Người gửi không thể tự xác nhận yêu cầu đổi lịch.");

        var expectedReviewerId = request.RequestedBy == booking.StudentId
            ? booking.TutorId
            : booking.StudentId;
        if (userId != expectedReviewerId)
            return (false, 403, "Chỉ bên còn lại của buổi học mới được xử lý yêu cầu này.");

        var now = DateTime.Now;
        string? conflictMessage = null;
        if (!accept)
        {
            request.Status = "Rejected";
            request.ReviewedBy = userId;
            request.ReviewedAt = now;
        }
        else
        {
            var scheduleIsUnchanged =
                booking.ScheduledDate == request.OldDate &&
                booking.StartTime == request.OldStartTime &&
                booking.EndTime == request.OldEndTime;
            if (!scheduleIsUnchanged)
            {
                conflictMessage = "Lịch học đã được thay đổi trước đó. Yêu cầu đổi lịch đã bị từ chối để tránh ghi đè lịch mới.";
            }
            else if (booking.Status != "Confirmed" || booking.TutorCompleted || booking.StudentCompleted)
            {
                conflictMessage = "Buổi học không còn ở trạng thái có thể đổi lịch. Yêu cầu đã bị từ chối.";
            }
            else if (request.NewDate.ToDateTime(request.NewStartTime) <= DateTime.UtcNow.AddHours(7))
            {
                conflictMessage = "Thời gian đề xuất đã qua. Yêu cầu đổi lịch đã bị từ chối.";
            }
            else
            {
                var tutorConflict = await _db.Bookings.AnyAsync(b =>
                    b.BookingId != bookingId &&
                    b.TutorId == booking.TutorId &&
                    b.ScheduledDate == request.NewDate &&
                    b.Status != "Cancelled" &&
                    b.Status != "Rejected" &&
                    b.Status != "Excused" &&
                    b.StartTime < request.NewEndTime &&
                    b.EndTime > request.NewStartTime, cancellationToken);

                var studentConflict = await _db.Bookings.AnyAsync(b =>
                    b.BookingId != bookingId &&
                    b.StudentId == booking.StudentId &&
                    b.ScheduledDate == request.NewDate &&
                    b.Status != "Cancelled" &&
                    b.Status != "Rejected" &&
                    b.Status != "Excused" &&
                    b.StartTime < request.NewEndTime &&
                    b.EndTime > request.NewStartTime, cancellationToken);
                if (tutorConflict || studentConflict)
                    conflictMessage = tutorConflict
                        ? "Gia sư đã có buổi học khác trùng khung giờ đề xuất. Yêu cầu đã bị từ chối."
                        : "Học viên đã có buổi học khác trùng khung giờ đề xuất. Yêu cầu đã bị từ chối.";
            }

            request.Status = conflictMessage == null ? "Accepted" : "Rejected";
            request.ReviewedBy = userId;
            request.ReviewedAt = now;
            if (conflictMessage == null)
            {
                if (booking.SlotId is int oldSlotId)
                {
                    var oldSlot = await _db.AvailabilitySlots
                        .FirstOrDefaultAsync(s => s.SlotId == oldSlotId, cancellationToken);
                    if (oldSlot is { IsRecurring: false })
                        oldSlot.IsBooked = false;
                }

                await PinLooseCyclesAsync(booking, cancellationToken);
                booking.ScheduledDate = request.NewDate;
                booking.StartTime = request.NewStartTime;
                booking.EndTime = request.NewEndTime;
                booking.SlotId = null;
            }
        }

        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var oldSchedule = FormatSchedule(request.OldDate, request.OldStartTime, request.OldEndTime);
        var newSchedule = FormatSchedule(request.NewDate, request.NewStartTime, request.NewEndTime);
        if (conflictMessage != null)
        {
            await _notifications.NotifyAsync(
                request.RequestedBy,
                "BookingRescheduleRejected",
                "Yêu cầu đổi lịch không thể thực hiện",
                conflictMessage,
                "Booking",
                bookingId,
                cancellationToken);
            return (false, 409, conflictMessage);
        }

        if (accept)
        {
            var calendarNotice = "";
            if (!string.IsNullOrWhiteSpace(booking.GoogleEventId))
            {
                var calendarUpdate = await _googleMeet.UpdateBookingEventAsync(
                    booking.BookingId, booking.GoogleEventId, cancellationToken);
                if (!calendarUpdate.Ok)
                    calendarNotice = " Lịch Google Calendar chưa đồng bộ được; vui lòng kiểm tra lại.";
            }

            await _notifications.NotifyAsync(
                request.RequestedBy,
                "BookingRescheduleAccepted",
                "Yêu cầu đổi lịch đã được chấp nhận",
                $"Lịch học đã đổi từ {oldSchedule} sang {newSchedule}.{calendarNotice}",
                "Booking",
                bookingId,
                cancellationToken);
            await _notifications.NotifyAsync(
                userId,
                "BookingRescheduleAccepted",
                "Bạn đã chấp nhận yêu cầu đổi lịch",
                $"Lịch học đã đổi từ {oldSchedule} sang {newSchedule}.{calendarNotice}",
                "Booking",
                bookingId,
                cancellationToken);
            return (true, 200, calendarNotice.Length == 0
                ? "Đã chấp nhận yêu cầu và cập nhật lịch học."
                : "Đã cập nhật lịch học. Lịch Google Calendar chưa đồng bộ được.");
        }

        await _notifications.NotifyAsync(
            request.RequestedBy,
            "BookingRescheduleRejected",
            "Yêu cầu đổi lịch đã bị từ chối",
            $"Lịch học ban đầu ({oldSchedule}) vẫn được giữ nguyên.",
            "Booking",
            bookingId,
            cancellationToken);
        return (true, 200, "Đã từ chối yêu cầu. Lịch học ban đầu được giữ nguyên.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> CancelScheduleChangeAsync(
        int userId, int bookingId, int requestId, CancellationToken cancellationToken)
    {
        await using var tx = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        await LockBookingRowAsync(bookingId, cancellationToken);
        var booking = await _db.Bookings
            .Include(b => b.BookingReschedules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId &&
                (b.StudentId == userId || b.TutorId == userId), cancellationToken);
        if (booking == null)
            return (false, 404, "Không tìm thấy buổi học.");

        var request = booking.BookingReschedules.FirstOrDefault(r =>
            r.RescheduleId == requestId && IsScheduleChangeRequest(r));
        if (request == null)
            return (false, 404, "Không tìm thấy yêu cầu đổi lịch.");
        if (request.RequestedBy != userId)
            return (false, 403, "Chỉ người gửi yêu cầu mới được hủy.");
        if (request.Status != "Pending")
            return (false, 409, "Chỉ có thể hủy yêu cầu đổi lịch đang chờ xử lý.");

        request.Status = "Cancelled";
        request.ReviewedBy = userId;
        request.ReviewedAt = DateTime.Now;
        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        var recipientId = userId == booking.StudentId ? booking.TutorId : booking.StudentId;
        await _notifications.NotifyAsync(
            recipientId,
            "BookingRescheduleCancelled",
            "Yêu cầu đổi lịch đã được hủy",
            "Người gửi đã hủy yêu cầu đổi lịch. Lịch hiện tại không thay đổi.",
            "Booking",
            bookingId,
            cancellationToken);

        return (true, 200, "Đã hủy yêu cầu đổi lịch. Lịch học ban đầu được giữ nguyên.");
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
        booking.CancelledAt = DateTime.UtcNow;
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
            _db.Refunds.Add(RefundFactory.Create(
                successPayment, successPayment.Amount, 100m, "Gia sư từ chối đơn đặt lịch"));
        }

        await _db.SaveChangesAsync(cancellationToken);
        await tx.CommitAsync(cancellationToken);

        await _googleMeet.DeleteEventAsync(booking.GoogleEventId, cancellationToken);

        var notifyMsg = successPayment != null
            ? $"Gia sư đã từ chối buổi học ngày {booking.ScheduledDate:dd/MM/yyyy}. Số tiền {successPayment.Amount:N0} ₫ giữ chỗ của bạn đang chờ hoàn 100%."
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
            ? "Đã từ chối đơn đặt lịch. Tiền giữ chỗ đang chờ hoàn 100% cho học viên."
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

    public async Task<(bool Success, int StatusCode, string Message, int ConfirmedCount)> ConfirmBatchAsync(
        int tutorId,
        IReadOnlyList<int> bookingIds,
        CancellationToken cancellationToken = default)
    {
        var distinctIds = bookingIds?.Where(id => id > 0).Distinct().ToList() ?? new List<int>();
        if (distinctIds.Count == 0)
            return (false, StatusCodes.Status400BadRequest, "Không có buổi học nào để duyệt.", 0);

        int confirmed = 0;
        string? lastError = null;
        foreach (var id in distinctIds)
        {
            var res = await ConfirmAsync(tutorId, id, cancellationToken);
            if (res.Success)
                confirmed++;
            else
                lastError = res.Message;
        }

        if (confirmed == 0)
            return (false, StatusCodes.Status400BadRequest, lastError ?? "Không thể duyệt các buổi học đã chọn.", 0);

        return (true, StatusCodes.Status200OK, $"Đã duyệt {confirmed} buổi học 1-1.", confirmed);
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

            if (booking.ScheduledDate.ToDateTime(booking.StartTime) <= DateTime.UtcNow.AddHours(7))
                return (false, 400, "Giờ học đã qua, không thể xác nhận yêu cầu này.");

            booking.Status = booking.Price <= 0 ? "Confirmed" : "Pending";
            if (booking.Status == "Confirmed")
                booking.ConfirmedAt = DateTime.UtcNow;
            else
                booking.PaymentDeadlineAt = await ResolvePaymentDeadlineAsync(booking, cancellationToken);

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
                "Gia sư đã xác nhận lịch học — Vui lòng thanh toán",
                $"Gia sư đã đồng ý lịch học theo yêu cầu ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}). Vui lòng thanh toán trước {booking.PaymentDeadlineAt?.AddHours(7):HH:mm dd/MM/yyyy}, nếu không lịch sẽ tự động bị hủy.",
                "Booking",
                booking.BookingId,
                cancellationToken);

            return (true, 200, $"Đã xác nhận yêu cầu đặt lịch và gửi thông báo yêu cầu học viên thanh toán trước {booking.PaymentDeadlineAt?.AddHours(7):HH:mm dd/MM/yyyy}.");
        }

        if (booking.Status != "Pending")
            return (false, 400, "Booking không ở trạng thái chờ xác nhận.");

        var hasPaid = booking.Payments.Any(p => p.Status == "Success");
        if (booking.Price > 0 && !hasPaid)
        {
            return (false, 400, "Học viên chưa hoàn tất thanh toán tiền giữ chỗ. Vui lòng chờ học viên thanh toán.");
        }

        booking.Status = "Confirmed";
        booking.ConfirmedAt = DateTime.UtcNow;
        if (booking.SlotId is int slotId)
        {
            var slot = await _db.AvailabilitySlots.FirstOrDefaultAsync(s => s.SlotId == slotId, cancellationToken);
            if (slot is { IsRecurring: false })
            {
                var isGroupBooking = booking.TeachingMode != null &&
                    booking.TeachingMode.Contains("GROUP", StringComparison.OrdinalIgnoreCase);
                if (!isGroupBooking)
                {
                    slot.IsBooked = true;
                }
                else
                {
                    var groupCount = await _db.Bookings
                        .Where(b => b.TutorId == booking.TutorId &&
                            b.ScheduledDate == booking.ScheduledDate &&
                            b.Status != "Cancelled" &&
                            b.Status != "Rejected" &&
                            b.Status != "Excused" &&
                            b.StartTime < booking.EndTime &&
                            b.EndTime > booking.StartTime &&
                            b.TeachingMode != null &&
                            b.TeachingMode.Contains("GROUP"))
                        .Select(b => b.StudentId)
                        .Distinct()
                        .CountAsync(cancellationToken);
                    if (groupCount >= 5)
                        slot.IsBooked = true;
                }
            }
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
            booking.CompletedAt = DateTime.UtcNow;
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

        return (true, 200, "Đã lưu báo cáo học tập & điểm danh.");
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
            .Where(b => b.Status == "Confirmed" || b.Status == "Completed");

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
        var now = DateTime.UtcNow;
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
            booking.CancellationReason = "Tự động hủy do học viên không thanh toán đúng hạn.";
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
                    $"Buổi học ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}) đã tự động hủy vì chưa được thanh toán đúng hạn.",
                    "Booking",
                    booking.BookingId,
                    cancellationToken);

                await _notifications.NotifyAsync(
                    booking.TutorId,
                    "BookingAutoCancelled",
                    "Lịch học đã tự động hủy do học viên quá hạn thanh toán",
                    $"Buổi học ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}) đã tự động hủy vì học viên không thanh toán đúng hạn.",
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

    /// <summary>
    /// Hạn thanh toán khi gia sư duyệt: tháng đầu 12 giờ, các tháng sau theo buổi đầu của tháng đó.
    /// Đợt đặt lịch = cùng học viên, gia sư, môn và cùng ngày đặt (giống cách frontend nhóm theo tháng).
    /// </summary>
    private async Task<DateTime> ResolvePaymentDeadlineAsync(Booking booking, CancellationToken cancellationToken)
    {
        var bookingDateVn = DateOnly.FromDateTime(booking.CreatedAt.AddHours(7));
        var batchFromUtc = bookingDateVn.ToDateTime(TimeOnly.MinValue).AddHours(-7);
        var batchToUtc = batchFromUtc.AddDays(1);
        var batch = await _db.Bookings
            .AsNoTracking()
            .Where(b => b.StudentId == booking.StudentId
                && b.TutorId == booking.TutorId
                && b.SubjectId == booking.SubjectId
                && b.CreatedAt >= batchFromUtc
                && b.CreatedAt < batchToUtc
                && b.Status != "Cancelled"
                && b.Status != "Rejected")
            .Select(b => new { b.ScheduledDate, b.StartTime })
            .ToListAsync(cancellationToken);

        var dates = batch.Select(b => b.ScheduledDate).Append(booking.ScheduledDate).Distinct().ToList();
        var lessonStart = booking.ScheduledDate.ToDateTime(booking.StartTime);
        var cycleIndex = BillingCycle.IndexOf(booking.ScheduledDate, bookingDateVn, dates);
        var cycleFirstLesson = batch
            .Where(b => BillingCycle.IndexOf(b.ScheduledDate, bookingDateVn, dates) == cycleIndex)
            .Select(b => b.ScheduledDate.ToDateTime(b.StartTime))
            .Append(lessonStart)
            .Min();

        return BillingCycle.PaymentDeadlineUtc(DateTime.UtcNow, lessonStart, cycleIndex, cycleFirstLesson);
    }

    /// <summary>
    /// Nhắc học viên khoảng 24 giờ trước hạn thanh toán của các tháng sau. Hạn 12 giờ của tháng đầu
    /// đã được báo ngay khi duyệt nên không nhắc lại.
    /// </summary>
    public async Task<int> RemindUpcomingPaymentDeadlinesAsync(CancellationToken cancellationToken = default)
    {
        var now = DateTime.UtcNow;
        var from = now.AddHours(BillingCycle.FirstPaymentHours);
        var to = now.AddHours(24);
        var due = await _db.Bookings
            .AsNoTracking()
            .Where(b => b.Status == "Pending"
                && b.Price > 0
                && b.PaymentDeadlineAt > from
                && b.PaymentDeadlineAt <= to
                && !b.Payments.Any(p => p.Status == "Success"))
            .ToListAsync(cancellationToken);

        var sent = 0;
        foreach (var group in due.GroupBy(b => new { b.StudentId, b.TutorId, b.SubjectId, b.PaymentDeadlineAt }))
        {
            var ids = group.Select(b => b.BookingId).ToList();
            var reminded = await _db.Notifications.AnyAsync(n =>
                n.UserId == group.Key.StudentId &&
                n.Type == "PaymentDeadlineReminder" &&
                n.RelatedEntityId != null &&
                ids.Contains(n.RelatedEntityId.Value), cancellationToken);
            if (reminded) continue;

            var first = group.OrderBy(b => b.ScheduledDate).ThenBy(b => b.StartTime).First();
            await _notifications.NotifyAsync(
                group.Key.StudentId,
                "PaymentDeadlineReminder",
                "Sắp đến hạn thanh toán học phí tháng tới",
                $"{ids.Count} buổi học từ ngày {first.ScheduledDate:dd/MM/yyyy} cần thanh toán {group.Sum(b => b.Price):N0} ₫ trước {group.Key.PaymentDeadlineAt?.AddHours(7):HH:mm dd/MM/yyyy}, nếu không lịch sẽ tự động hủy.",
                "Booking",
                first.BookingId,
                cancellationToken);
            sent++;
        }
        return sent;
    }

    /// <summary>
    /// Gắn SeriesId và BillingCycleIndex cho đợt đặt lịch vừa tạo. Trang đặt lịch gửi mỗi thứ trong tuần một request,
    /// nên các buổi cùng học viên, gia sư, môn đặt trong cùng ngày mà chưa buổi nào học hoặc hủy được tính là một đợt
    /// (giống ResolvePaymentDeadlineAsync và src/utils/billingCycle.js).
    /// </summary>
    private async Task AssignSeriesAsync(IReadOnlyList<Booking> created, DateOnly bookingDateVn, CancellationToken cancellationToken)
    {
        var sameBatch = (await LoadCourseBookingsAsync(created[0], cancellationToken))
            .Where(b => !string.IsNullOrEmpty(b.SeriesId))
            .GroupBy(b => b.SeriesId!)
            .Where(g => g.All(b => EscrowCycle.IsOpen(b) && MonthlyEscrow.VnDate(b.CreatedAt) == bookingDateVn))
            .MaxBy(g => g.Max(b => b.BookingId));

        var seriesId = sameBatch?.Key ?? Guid.NewGuid().ToString("N");
        var batch = created.Concat(sameBatch ?? Enumerable.Empty<Booking>()).ToList();
        var dates = batch.Select(b => b.ScheduledDate).Distinct().ToList();
        foreach (var booking in batch)
        {
            booking.SeriesId = seriesId;
            booking.BillingCycleIndex = BillingCycle.IndexOf(booking.ScheduledDate, bookingDateVn, dates);
        }
    }

    /// <summary>
    /// Buổi đặt lẻ được gom kỳ theo ngày học, nên đổi ngày một buổi có thể khóa lại tiền đã mở hoặc mở sớm tiền của kỳ.
    /// Chốt kỳ hiện tại bằng SeriesId trước khi đổi lịch để buổi đó vẫn thuộc kỳ cũ, giống buổi đặt theo đợt.
    /// </summary>
    private async Task PinLooseCyclesAsync(Booking booking, CancellationToken cancellationToken)
    {
        if (!string.IsNullOrEmpty(booking.SeriesId))
            return;

        var loose = (await LoadCourseBookingsAsync(booking, cancellationToken)).Where(b => string.IsNullOrEmpty(b.SeriesId));
        var seriesId = Guid.NewGuid().ToString("N");
        foreach (var cycle in MonthlyEscrow.Group(loose))
        foreach (var b in cycle.Bookings)
        {
            b.SeriesId = seriesId;
            b.BillingCycleIndex = cycle.Index;
        }
    }

    /// <summary>Các buổi đã có của cùng học viên, gia sư và môn (không gồm ca SOS).</summary>
    private Task<List<Booking>> LoadCourseBookingsAsync(Booking booking, CancellationToken cancellationToken) =>
        _db.Bookings
            .Where(b => b.StudentId == booking.StudentId
                && b.TutorId == booking.TutorId
                && b.SubjectId == booking.SubjectId
                && (b.Location == null || !b.Location.StartsWith("SOS:")))
            .ToListAsync(cancellationToken);

    private async Task LockTutorProfileAsync(int tutorId, CancellationToken cancellationToken)
    {
        if (_db.Database.IsSqlServer())
        {
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE dbo.TutorProfiles WITH (UPDLOCK, HOLDLOCK) SET UpdatedAt = UpdatedAt WHERE TutorId = {tutorId}",
                cancellationToken);
        }
        else if (_db.Database.IsNpgsql())
        {
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT \"TutorId\" FROM \"TutorProfiles\" WHERE \"TutorId\" = {tutorId} FOR UPDATE",
                cancellationToken);
        }
    }

    private async Task LockBookingRowAsync(int bookingId, CancellationToken cancellationToken)
    {
        if (_db.Database.IsSqlServer())
        {
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT BookingId FROM dbo.Bookings WITH (UPDLOCK, HOLDLOCK) WHERE BookingId = {bookingId}",
                cancellationToken);
        }
        else if (_db.Database.IsNpgsql())
        {
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT \"BookingId\" FROM \"Bookings\" WHERE \"BookingId\" = {bookingId} FOR UPDATE",
                cancellationToken);
        }
    }

    private static bool IsScheduleChangeRequest(BookingReschedule request) =>
        request.OldDate != request.NewDate ||
        request.OldStartTime != request.NewStartTime ||
        request.OldEndTime != request.NewEndTime;

    private static bool IsAbsenceRequest(BookingReschedule request) =>
        request.OldDate == request.NewDate &&
        request.OldStartTime == request.NewStartTime &&
        request.OldEndTime == request.NewEndTime;

    private static string FormatSchedule(DateOnly date, TimeOnly start, TimeOnly end) =>
        $"{date:dd/MM/yyyy} ({start:HH\\:mm}-{end:HH\\:mm})";

    private static List<DateOnly> GenerateRecurringDates(DateOnly startDate, int months, HashSet<byte> patternDays) =>
        GenerateRecurringDatesFromAnchor(startDate, startDate, months, patternDays);

    private static List<DateOnly> GenerateRecurringDatesFromAnchor(DateOnly startDate, DateOnly cycleAnchorDate, int months, HashSet<byte> patternDays)
    {
        var endDate = cycleAnchorDate.AddMonths(months);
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
