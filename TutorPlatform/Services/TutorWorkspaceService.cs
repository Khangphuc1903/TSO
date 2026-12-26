using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class TutorWorkspaceService
{
    private static readonly HashSet<string> AllowedCertExt = new(StringComparer.OrdinalIgnoreCase)
    {
        ".pdf", ".jpg", ".jpeg", ".png", ".webp"
    };

    private readonly TutorPlatformDbContext _db;
    private readonly CloudinaryStorageService _storage;

    public TutorWorkspaceService(TutorPlatformDbContext db, CloudinaryStorageService storage)
    {
        _db = db;
        _storage = storage;
    }

    public async Task<TutorProfile> EnsureProfileAsync(int tutorId, CancellationToken cancellationToken)
    {
        var profile = await _db.TutorProfiles.FirstOrDefaultAsync(t => t.TutorId == tutorId, cancellationToken);
        if (profile != null) return profile;

        profile = new TutorProfile
        {
            TutorId = tutorId,
            TeachingMode = "Both",
            VerificationStatus = "Pending",
            IsPublished = false,
            AverageRating = 0,
            TotalReviews = 0,
            CreatedAt = DateTime.Now
        };
        _db.TutorProfiles.Add(profile);
        await _db.SaveChangesAsync(cancellationToken);
        return profile;
    }

    public async Task<TutorWorkspaceDto> GetWorkspaceAsync(int tutorId, CancellationToken cancellationToken)
    {
        await EnsureProfileAsync(tutorId, cancellationToken);

        var tp = await _db.TutorProfiles
            .AsNoTracking()
            .Include(t => t.TutorSubjects).ThenInclude(s => s.Subject)
            .Include(t => t.TutorCertificates)
            .Include(t => t.AvailabilitySlots)
            .FirstAsync(t => t.TutorId == tutorId, cancellationToken);

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var activeSlotIds = (await _db.Bookings
            .AsNoTracking()
            .Where(b => b.TutorId == tutorId
                && b.SlotId != null
                && b.ScheduledDate >= today
                && b.Status != "Cancelled"
                && b.Status != "Rejected")
            .Select(b => b.SlotId!.Value)
            .Distinct()
            .ToListAsync(cancellationToken))
            .ToHashSet();

        var dto = new TutorWorkspaceDto
        {
            TutorId = tp.TutorId,
            Bio = tp.Bio,
            University = tp.University,
            Major = tp.Major,
            YearsOfExperience = tp.YearsOfExperience,
            HourlyRateMin = tp.HourlyRateMin,
            HourlyRateMax = tp.HourlyRateMax,
            TeachingMode = tp.TeachingMode,
            IsPublished = tp.IsPublished,
            SubjectsLocked = tp.SubjectsLocked,
            VerificationStatus = tp.VerificationStatus,
            IdentityCompleted = false,
            PassedTestCount = 0,
            CanOpenSchedule = false,
            AverageRating = tp.AverageRating,
            TotalReviews = tp.TotalReviews,
            Subjects = tp.TutorSubjects.Select(s => new TutorSubjectItemDto
            {
                SubjectId = s.SubjectId,
                SubjectName = s.Subject.SubjectName,
                EducationLevel = s.Subject.EducationLevel ?? "",
                GradeLevel = s.GradeLevel,
                IsVerified = s.IsVerified
            }).ToList(),
            Certificates = tp.TutorCertificates
                .OrderByDescending(c => c.UploadedAt)
                .Select(MapCert)
                .ToList(),
            Slots = tp.AvailabilitySlots
                .Where(s => s.IsRecurring || (s.SpecificDate != null && s.SpecificDate >= today))
                .OrderBy(s => s.DayOfWeek ?? ResolveIsoDay(s.SpecificDate) ?? 99)
                .ThenBy(s => s.SpecificDate)
                .ThenBy(s => s.StartTime)
                .Select(s => MapSlot(s, activeSlotIds.Contains(s.SlotId)))
                .ToList()
        };

        try
        {
            var identityDone = tp.VerificationStatus == "Verified"
                && await _db.IdentityDocuments.AsNoTracking()
                    .AnyAsync(d => d.TutorId == tutorId && d.Status == "Approved", cancellationToken);
            var pedagogyPassed = await _db.TutorTestAttempts.AsNoTracking()
                .AnyAsync(a => a.TutorId == tutorId && a.IsPassed && a.TestType == "Pedagogical", cancellationToken);
            var professionalPassed = await _db.TutorTestAttempts.AsNoTracking()
                .AnyAsync(a => a.TutorId == tutorId && a.IsPassed && a.TestType == "Professional", cancellationToken);
            var allSubjectsVerified = dto.Subjects.Count > 0 && dto.Subjects.All(s => s.IsVerified);
            dto.IdentityCompleted = identityDone;
            dto.PassedTestCount = (pedagogyPassed ? 1 : 0) + (professionalPassed ? 1 : 0);
            dto.CanOpenSchedule = identityDone && pedagogyPassed && professionalPassed && allSubjectsVerified;
        }
        catch
        {
            /* giữ lịch đóng nếu bảng xác thực chưa sẵn sàng */
        }

        return dto;
    }

    public async Task<(bool Success, int Status, string Message, TutorWorkspaceDto? Data)> UpdateProfileAsync(
        int tutorId, UpdateTutorTeachingProfileDto dto, CancellationToken cancellationToken)
    {
        var profile = await EnsureProfileAsync(tutorId, cancellationToken);
        var mode = string.IsNullOrWhiteSpace(dto.TeachingMode) ? "Both" : dto.TeachingMode.Trim();
        if (mode is not ("Online" or "Offline" or "Both"))
            return (false, 400, "Hình thức dạy phải là Online, Offline hoặc Both.", null);

        if (dto.HourlyRateMin is > 0 && dto.HourlyRateMax is > 0 && dto.HourlyRateMin > dto.HourlyRateMax)
            return (false, 400, "Giá tối thiểu không được lớn hơn giá tối đa.", null);

        profile.Bio = string.IsNullOrWhiteSpace(dto.Bio) ? null : dto.Bio.Trim();
        profile.University = string.IsNullOrWhiteSpace(dto.University) ? null : dto.University.Trim();
        profile.Major = string.IsNullOrWhiteSpace(dto.Major) ? null : dto.Major.Trim();
        profile.YearsOfExperience = dto.YearsOfExperience;
        profile.HourlyRateMin = dto.HourlyRateMin;
        profile.HourlyRateMax = dto.HourlyRateMax;
        profile.TeachingMode = mode;

        var wanted = BuildWantedRegistrations(dto);
        if (wanted.Count > 0)
        {
            var wantedIds = wanted.Select(reg => reg.SubjectId).Distinct().ToList();
            var validCount = await _db.Subjects.CountAsync(s => wantedIds.Contains(s.SubjectId) && s.IsActive, cancellationToken);
            if (validCount != wantedIds.Count)
                return (false, 400, "Có môn học không hợp lệ.", null);
        }

        var existing = await _db.TutorSubjects.Where(s => s.TutorId == tutorId).ToListAsync(cancellationToken);
        List<TutorSubject> keptRows;
        var newRows = new List<TutorSubject>();

        if (profile.SubjectsLocked)
        {
            var lockedIds = existing.Select(row => row.SubjectId).Distinct().OrderBy(id => id).ToList();
            var sentIds = wanted.Select(reg => reg.SubjectId).Distinct().OrderBy(id => id).ToList();
            if (sentIds.Count > 0 && !sentIds.SequenceEqual(lockedIds))
                return (false, 400, "Bạn đã chọn môn dạy và không sửa lại được.", null);
            keptRows = existing;
        }
        else
        {
            var wantedKeys = wanted.Select(reg => (reg.SubjectId, Grade: reg.gradeLevel)).ToHashSet();
            keptRows = existing.Where(row => wantedKeys.Contains((row.SubjectId, Grade: row.GradeLevel))).ToList();
            _db.TutorSubjects.RemoveRange(existing.Where(row => !wantedKeys.Contains((row.SubjectId, Grade: row.GradeLevel))));

            foreach (var reg in wanted.Where(reg =>
                keptRows.All(row => !(row.SubjectId == reg.SubjectId && NormalizeGrade(row.GradeLevel) == reg.gradeLevel))))
            {
                var row = new TutorSubject
                {
                    TutorId = tutorId,
                    SubjectId = reg.SubjectId,
                    GradeLevel = reg.gradeLevel,
                    IsVerified = false
                };
                newRows.Add(row);
                _db.TutorSubjects.Add(row);
            }
        }

        // Bắt buộc hoàn thành bài kiểm tra chuyên môn trước khi công bố hồ sơ giảng dạy.
        if (dto.IsPublished)
        {
            var totalCombos = keptRows.Count + newRows.Count;
            if (totalCombos == 0)
                return (false, 400,
                    "Chưa thể công bố hồ sơ: hãy chọn ít nhất một tổ hợp (cấp học + môn học + lớp) rồi hoàn thành bài kiểm tra chuyên môn tương ứng.",
                    null);

            var hasPassedPedagogicalTest = await _db.TutorTestAttempts.AnyAsync(attempt =>
                attempt.TutorId == tutorId
                && attempt.TestType == TutorTestService.PedagogicalTestType
                && attempt.SubjectId == null
                && attempt.GradeLevel == null
                && attempt.IsPassed, cancellationToken);
            if (!hasPassedPedagogicalTest)
                return (false, 400,
                    "Không có quyền công bố hồ sơ: gia sư phải đạt bài kiểm tra kỹ năng sư phạm bắt buộc trước.",
                    null);

            // Case 1: tổ hợp nào chưa đạt chuyên môn thì không được công bố.
            var pending = keptRows.Where(row => !row.IsVerified)
                .Concat(newRows)
                .OrderBy(row => row.SubjectId)
                .ToList();
            if (pending.Count > 0)
            {
                var pendingSubjects = await _db.Subjects
                    .Where(s => pending.Select(p => p.SubjectId).Contains(s.SubjectId))
                    .Select(s => new { s.SubjectId, s.SubjectName })
                    .ToListAsync(cancellationToken);
                var names = pendingSubjects.ToDictionary(s => s.SubjectId, s => s.SubjectName);
                var descriptions = pending
                    .Select(p => (names.TryGetValue(p.SubjectId, out var name) ? name : ("môn " + p.SubjectId))
                        + (string.IsNullOrWhiteSpace(p.GradeLevel) ? " (chưa chọn lớp)" : (" – " + p.GradeLevel)))
                    .ToList();
                return (false, 400,
                    "Không có quyền công bố hồ sơ: hoàn thành bài kiểm tra chuyên môn bắt buộc trước cho: " + string.Join(", ", descriptions) + ".",
                    null);
            }

            // Trạng thái "Verified" chỉ do quy trình duyệt CCCD đặt, công bố hồ sơ không được tự đặt.
            var identityApproved = profile.VerificationStatus == "Verified"
                && await _db.IdentityDocuments.AnyAsync(
                    d => d.TutorId == tutorId && d.Status == "Approved", cancellationToken);
            if (!identityApproved)
                return (false, 400,
                    "Không có quyền công bố hồ sơ: CCCD của bạn chưa được duyệt. Hãy hoàn tất xác thực danh tính trước.",
                    null);
        }

        profile.IsPublished = dto.IsPublished;
        profile.UpdatedAt = DateTime.Now;

        await _db.SaveChangesAsync(cancellationToken);
        return (true, 200, "Đã lưu hồ sơ dạy học.", await GetWorkspaceAsync(tutorId, cancellationToken));
    }

    public async Task<(bool Success, int Status, string Message, TutorCertificateItemDto? Data)> UploadCertificateAsync(
        int tutorId, string certificateName, string? issuedBy, string? issuedDate, IFormFile? file, CancellationToken cancellationToken)
    {
        if (string.IsNullOrWhiteSpace(certificateName))
            return (false, 400, "Nhập tên chứng chỉ.", null);
        if (file == null || file.Length == 0)
            return (false, 400, "Chọn tệp chứng chỉ.", null);
        if (file.Length > 8 * 1024 * 1024)
            return (false, 400, "Tệp tối đa 8MB.", null);

        var ext = Path.GetExtension(file.FileName);
        if (!AllowedCertExt.Contains(ext))
            return (false, 400, "Chỉ nhận PDF, JPG, PNG hoặc WEBP.", null);

        await EnsureProfileAsync(tutorId, cancellationToken);

        var safeName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var uploadedUrl = await _storage.UploadFormFileAsync(file, $"certs/{tutorId}", safeName, cancellationToken);

        DateOnly? issued = null;
        if (DateOnly.TryParse(issuedDate, out var parsed))
            issued = parsed;

        if (uploadedUrl.Length > 500)
            return (false, 400, "Đường dẫn tệp quá dài.", null);

        var cert = new TutorCertificate
        {
            TutorId = tutorId,
            CertificateName = certificateName.Trim(),
            FileUrl = uploadedUrl,
            IssuedBy = string.IsNullOrWhiteSpace(issuedBy) ? null : issuedBy.Trim(),
            IssuedDate = issued,
            UploadedAt = DateTime.Now
        };
        _db.TutorCertificates.Add(cert);
        await _db.SaveChangesAsync(cancellationToken);
        return (true, 201, "Đã tải chứng chỉ.", MapCert(cert));
    }

    public async Task<(bool Success, int Status, string Message)> DeleteCertificateAsync(
        int tutorId, int certificateId, CancellationToken cancellationToken)
    {
        var cert = await _db.TutorCertificates
            .FirstOrDefaultAsync(c => c.CertificateId == certificateId && c.TutorId == tutorId, cancellationToken);
        if (cert == null)
            return (false, 404, "Không tìm thấy chứng chỉ.");

        _storage.TryDeleteLocalIfRelative(cert.FileUrl);

        _db.TutorCertificates.Remove(cert);
        await _db.SaveChangesAsync(cancellationToken);
        return (true, 200, "Đã xóa chứng chỉ.");
    }

    public async Task<(bool Success, int Status, string Message, AvailabilitySlotDto? Data)> CreateSlotAsync(
        int tutorId, CreateAvailabilitySlotDto dto, CancellationToken cancellationToken)
    {
        await EnsureProfileAsync(tutorId, cancellationToken);

        var (ok, status, err, normalized) = await ValidateSlotInputAsync(tutorId, null, dto, cancellationToken);
        if (!ok || normalized == null)
            return (false, status, err, null);

        var (day, specificDate, start, end, isRecurring) = normalized.Value;
        var slot = new AvailabilitySlot
        {
            TutorId = tutorId,
            DayOfWeek = day,
            SpecificDate = specificDate,
            StartTime = start,
            EndTime = end,
            IsRecurring = isRecurring,
            IsBooked = false
        };
        _db.AvailabilitySlots.Add(slot);
        await _db.SaveChangesAsync(cancellationToken);
        return (true, 201, "Đã thêm lịch trống.", MapSlot(slot, false));
    }

    public async Task<(bool Success, int Status, string Message, AvailabilitySlotDto? Data)> UpdateSlotAsync(
        int tutorId, int slotId, CreateAvailabilitySlotDto dto, CancellationToken cancellationToken)
    {
        var slot = await _db.AvailabilitySlots
            .Include(s => s.Bookings)
            .FirstOrDefaultAsync(s => s.SlotId == slotId && s.TutorId == tutorId, cancellationToken);
        if (slot == null)
            return (false, 404, "Không tìm thấy khung giờ.", null);

        if (slot.Bookings.Any(b => b.Status is "Pending" or "Confirmed"))
            return (false, 400, "Khung giờ đang có lịch học chờ/đã xác nhận, không thể sửa.", null);

        var (ok, status, err, normalized) = await ValidateSlotInputAsync(tutorId, slotId, dto, cancellationToken);
        if (!ok || normalized == null)
            return (false, status, err, null);

        var (day, specificDate, start, end, isRecurring) = normalized.Value;
        slot.DayOfWeek = day;
        slot.SpecificDate = specificDate;
        slot.StartTime = start;
        slot.EndTime = end;
        slot.IsRecurring = isRecurring;
        await _db.SaveChangesAsync(cancellationToken);
        return (true, 200, "Đã cập nhật khung giờ.", MapSlot(slot, slot.IsBooked));
    }

    public async Task<(bool Success, int Status, string Message)> DeleteSlotAsync(
        int tutorId, int slotId, CancellationToken cancellationToken)
    {
        var slot = await _db.AvailabilitySlots
            .Include(s => s.Bookings)
            .FirstOrDefaultAsync(s => s.SlotId == slotId && s.TutorId == tutorId, cancellationToken);
        if (slot == null)
            return (false, 404, "Không tìm thấy khung giờ.");

        var active = slot.Bookings.Any(b => b.Status is "Pending" or "Confirmed");
        if (active)
            return (false, 400, "Khung giờ đang có booking, không xóa được.");

        // Detach historical bookings (snapshots remain in ScheduledDate/StartTime/EndTime) before removing slot row.
        foreach (var booking in slot.Bookings)
            booking.SlotId = null;

        _db.AvailabilitySlots.Remove(slot);
        await _db.SaveChangesAsync(cancellationToken);
        return (true, 200, "Đã xóa khung giờ.");
    }

    private async Task<(bool Ok, int Status, string Message, (byte? Day, DateOnly? SpecificDate, TimeOnly Start, TimeOnly End, bool IsRecurring)? Normalized)> ValidateSlotInputAsync(
        int tutorId, int? excludeSlotId, CreateAvailabilitySlotDto dto, CancellationToken cancellationToken)
    {
        if (!TimeOnly.TryParse(dto.StartTime, out var start) || !TimeOnly.TryParse(dto.EndTime, out var end))
            return (false, 400, "Giờ bắt đầu/kết thúc không hợp lệ.", null);
        if (end <= start)
            return (false, 400, "Giờ kết thúc phải sau giờ bắt đầu.", null);

        var today = DateOnly.FromDateTime(DateTime.UtcNow.AddHours(7));
        var isRecurring = dto.IsRecurring || !dto.SpecificDate.HasValue;
        byte? day = dto.DayOfWeek;
        DateOnly? specificDate = isRecurring ? null : dto.SpecificDate;

        if (isRecurring)
        {
            if (day is not byte d || d is < 1 or > 7)
                return (false, 400, "Chọn thứ trong tuần (1–7, thứ Hai đến Chủ nhật).", null);
        }
        else
        {
            if (specificDate == null || specificDate < today)
                return (false, 400, "Ngày cụ thể phải từ hôm nay trở đi.", null);
            day = ResolveIsoDay(specificDate);
        }

        var existingSlots = await _db.AvailabilitySlots
            .AsNoTracking()
            .Where(s => s.TutorId == tutorId
                && (excludeSlotId == null || s.SlotId != excludeSlotId.Value)
                && (s.IsRecurring || (s.SpecificDate != null && s.SpecificDate >= today)))
            .ToListAsync(cancellationToken);

        var hasOverlap = existingSlots.Any(s =>
        {
            if (s.StartTime >= end || s.EndTime <= start) return false;
            if (isRecurring && s.IsRecurring)
                return (s.DayOfWeek == 0 ? (byte)7 : s.DayOfWeek) == day;
            if (!isRecurring && !s.IsRecurring)
                return s.SpecificDate == specificDate;
            if (isRecurring && !s.IsRecurring)
                return s.IsBooked && ResolveIsoDay(s.SpecificDate) == day;
            return (s.DayOfWeek == 0 ? (byte)7 : s.DayOfWeek) == ResolveIsoDay(specificDate);
        });

        if (hasOverlap)
            return (false, 409, "Khung giờ này bị trùng hoặc chồng chéo với ca dạy đã có.", null);

        return (true, 200, "", (day, specificDate, start, end, isRecurring));
    }

    private static List<(int SubjectId, string? gradeLevel)> BuildWantedRegistrations(UpdateTutorTeachingProfileDto dto)
    {
        if (dto.SubjectRegistrations != null && dto.SubjectRegistrations.Count > 0)
            return dto.SubjectRegistrations
                .Select(reg => (SubjectId: reg.SubjectId, gradeLevel: NormalizeGrade(reg.GradeLevel)))
                .Distinct()
                .ToList();
        return (dto.SubjectIds ?? new List<int>())
            .Select(id => (SubjectId: id, gradeLevel: (string?)null))
            .Distinct()
            .ToList();
    }

    private static string? NormalizeGrade(string? grade)
    {
        if (string.IsNullOrWhiteSpace(grade)) return null;
        var trimmed = grade.Trim();
        return trimmed.Length > 50 ? trimmed.Substring(0, 50) : trimmed;
    }

    private static TutorCertificateItemDto MapCert(TutorCertificate c) => new()
    {
        CertificateId = c.CertificateId,
        CertificateName = c.CertificateName,
        IssuedBy = c.IssuedBy,
        IssuedDate = c.IssuedDate,
        FileUrl = c.FileUrl
    };

    private static byte? ResolveIsoDay(DateOnly? date)
    {
        if (!date.HasValue) return null;
        var dow = (int)date.Value.DayOfWeek;
        return (byte)(dow == 0 ? 7 : dow);
    }

    private static AvailabilitySlotDto MapSlot(AvailabilitySlot s, bool hasActiveBooking = false)
    {
        var dayOfWeek = s.DayOfWeek == 0 ? (byte)7 : s.DayOfWeek;
        if ((!dayOfWeek.HasValue || dayOfWeek < 1 || dayOfWeek > 7) && s.SpecificDate.HasValue)
            dayOfWeek = ResolveIsoDay(s.SpecificDate);

        return new()
        {
            SlotId = s.SlotId,
            DayOfWeek = dayOfWeek,
            SpecificDate = s.SpecificDate,
            StartTime = s.StartTime.ToString("HH:mm"),
            EndTime = s.EndTime.ToString("HH:mm"),
            IsRecurring = s.IsRecurring,
            IsBooked = (!s.IsRecurring && s.IsBooked) || hasActiveBooking
        };
    }
}
