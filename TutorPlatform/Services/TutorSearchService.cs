using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;

namespace TutorPlatform.Services
{
    public class TutorSearchResultItem
    {
        public int TutorId { get; set; }
        public string? FullName { get; set; }
        public string? City { get; set; }
        public string? District { get; set; }
        public string? AvatarUrl { get; set; }
        public string? Bio { get; set; }
        public string? University { get; set; }
        public string? Major { get; set; }
        public int? YearsOfExperience { get; set; }
        public decimal? HourlyRateMin { get; set; }
        public decimal? HourlyRateMax { get; set; }
        public string? TeachingMode { get; set; }
        public string? Gender { get; set; }
        public int CertificatesCount { get; set; }
        public decimal AverageRating { get; set; }
        public int TotalReviews { get; set; }
        public string? VerificationStatus { get; set; }
        public bool IsPublished { get; set; }
        public List<string> Subjects { get; set; } = new();
    }

    public class TutorSearchService
    {
        private readonly TutorPlatformDbContext _db;

        public TutorSearchService(TutorPlatformDbContext db)
        {
            _db = db;
        }

        public static List<TutorProfile> ApplyFilters(IEnumerable<TutorProfile> tutors, TutorSearchRequest? request)
        {
            var search = request ?? new TutorSearchRequest();
            var query = tutors.AsQueryable();

            if (search.IsPublishedOnly)
            {
                query = query.Where(tp => tp.IsPublished);
            }

            if (!string.IsNullOrWhiteSpace(search.Keyword))
            {
                var keyword = search.Keyword.Trim();
                query = query.Where(tp =>
                    (tp.Tutor != null && !string.IsNullOrWhiteSpace(tp.Tutor.FullName) && tp.Tutor.FullName.Contains(keyword, StringComparison.OrdinalIgnoreCase)) ||
                    (!string.IsNullOrWhiteSpace(tp.Bio) && tp.Bio.Contains(keyword, StringComparison.OrdinalIgnoreCase)) ||
                    (!string.IsNullOrWhiteSpace(tp.University) && tp.University.Contains(keyword, StringComparison.OrdinalIgnoreCase)) ||
                    (!string.IsNullOrWhiteSpace(tp.Major) && tp.Major.Contains(keyword, StringComparison.OrdinalIgnoreCase)) ||
                    tp.TutorSubjects.Any(ts => ts.Subject != null && !string.IsNullOrWhiteSpace(ts.Subject.SubjectName) && ts.Subject.SubjectName.Contains(keyword, StringComparison.OrdinalIgnoreCase))
                );
            }

            if (search.SubjectId.HasValue)
            {
                query = query.Where(tp => tp.TutorSubjects.Any(ts => ts.SubjectId == search.SubjectId.Value));
            }

            if (!string.IsNullOrWhiteSpace(search.SubjectName))
            {
                var subjectName = search.SubjectName.Trim();
                query = query.Where(tp => tp.TutorSubjects.Any(ts =>
                    ts.Subject != null &&
                    !string.IsNullOrWhiteSpace(ts.Subject.SubjectName) &&
                    ts.Subject.SubjectName.Contains(subjectName, StringComparison.OrdinalIgnoreCase)));
            }

            if (!string.IsNullOrWhiteSpace(search.City))
            {
                var city = search.City.Trim();
                query = query.Where(tp => tp.Tutor != null && !string.IsNullOrWhiteSpace(tp.Tutor.City) && tp.Tutor.City.Contains(city, StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(search.District))
            {
                var district = search.District.Trim();
                query = query.Where(tp => tp.Tutor != null && !string.IsNullOrWhiteSpace(tp.Tutor.District) && tp.Tutor.District.Contains(district, StringComparison.OrdinalIgnoreCase));
            }

            if (search.MinPrice.HasValue)
            {
                var minPrice = search.MinPrice.Value;
                query = query.Where(tp =>
                    (tp.HourlyRateMin.HasValue && tp.HourlyRateMin.Value >= minPrice) ||
                    (tp.HourlyRateMax.HasValue && tp.HourlyRateMax.Value >= minPrice));
            }

            if (search.MaxPrice.HasValue)
            {
                var maxPrice = search.MaxPrice.Value;
                query = query.Where(tp =>
                    (!tp.HourlyRateMin.HasValue || tp.HourlyRateMin.Value <= maxPrice) &&
                    (!tp.HourlyRateMax.HasValue || tp.HourlyRateMax.Value <= maxPrice));
            }

            if (search.MinExperience.HasValue)
            {
                query = query.Where(tp => tp.YearsOfExperience.HasValue && tp.YearsOfExperience.Value >= search.MinExperience.Value);
            }

            if (search.MaxExperience.HasValue)
            {
                query = query.Where(tp => !tp.YearsOfExperience.HasValue || tp.YearsOfExperience.Value <= search.MaxExperience.Value);
            }

            if (!string.IsNullOrWhiteSpace(search.TeachingMode))
            {
                var mode = search.TeachingMode.Trim();
                query = query.Where(tp => !string.IsNullOrWhiteSpace(tp.TeachingMode) && tp.TeachingMode.Contains(mode, StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(search.VerificationStatus))
            {
                var status = search.VerificationStatus.Trim();
                query = query.Where(tp => !string.IsNullOrWhiteSpace(tp.VerificationStatus) && tp.VerificationStatus.Contains(status, StringComparison.OrdinalIgnoreCase));
            }

            if (!string.IsNullOrWhiteSpace(search.EducationLevel))
            {
                var level = search.EducationLevel.Trim();
                query = query.Where(tp => tp.TutorSubjects.Any(ts =>
                    ts.Subject != null &&
                    !string.IsNullOrWhiteSpace(ts.Subject.EducationLevel) &&
                    ts.Subject.EducationLevel.Contains(level, StringComparison.OrdinalIgnoreCase)));
            }

            if (!string.IsNullOrWhiteSpace(search.Gender))
            {
                var g = search.Gender.Trim();
                if (g.Equals("Male", StringComparison.OrdinalIgnoreCase) || g.Equals("Nam", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(tp => tp.Tutor != null && tp.Tutor.Gender != null &&
                        (tp.Tutor.Gender.Equals("Male", StringComparison.OrdinalIgnoreCase) ||
                         tp.Tutor.Gender.Equals("Nam", StringComparison.OrdinalIgnoreCase)));
                }
                else if (g.Equals("Female", StringComparison.OrdinalIgnoreCase) || g.Equals("Nữ", StringComparison.OrdinalIgnoreCase) || g.Equals("Nu", StringComparison.OrdinalIgnoreCase))
                {
                    query = query.Where(tp => tp.Tutor != null && tp.Tutor.Gender != null &&
                        (tp.Tutor.Gender.Equals("Female", StringComparison.OrdinalIgnoreCase) ||
                         tp.Tutor.Gender.Equals("Nữ", StringComparison.OrdinalIgnoreCase) ||
                         tp.Tutor.Gender.Equals("Nu", StringComparison.OrdinalIgnoreCase)));
                }
            }

            var ordered = search.SortBy?.Trim().ToLowerInvariant() switch
            {
                "price_asc" => query.OrderBy(tp => tp.HourlyRateMin ?? tp.HourlyRateMax ?? decimal.MaxValue).ThenByDescending(tp => tp.AverageRating),
                "price_desc" => query.OrderByDescending(tp => tp.HourlyRateMax ?? tp.HourlyRateMin ?? 0m).ThenByDescending(tp => tp.AverageRating),
                "experience" => query.OrderByDescending(tp => tp.YearsOfExperience ?? 0).ThenByDescending(tp => tp.AverageRating),
                _ => query.OrderByDescending(tp => tp.AverageRating).ThenByDescending(tp => tp.TotalReviews).ThenByDescending(tp => tp.CreatedAt)
            };

            return ordered.ToList();
        }

        public async Task<List<TutorSearchResultItem>> SearchAsync(TutorSearchRequest? request, CancellationToken cancellationToken = default)
        {
            var search = request ?? new TutorSearchRequest();

            var query = _db.TutorProfiles
                .AsNoTracking()
                .Include(tp => tp.Tutor)
                .Include(tp => tp.TutorCertificates)
                .Include(tp => tp.TutorSubjects)
                    .ThenInclude(ts => ts.Subject)
                .Where(tp => !search.IsPublishedOnly || tp.IsPublished);

            if (!string.IsNullOrWhiteSpace(search.Keyword))
            {
                var keyword = search.Keyword.Trim();
                query = query.Where(tp =>
                    (tp.Tutor != null && !string.IsNullOrWhiteSpace(tp.Tutor.FullName) && tp.Tutor.FullName.Contains(keyword)) ||
                    (!string.IsNullOrWhiteSpace(tp.Bio) && tp.Bio.Contains(keyword)) ||
                    (!string.IsNullOrWhiteSpace(tp.University) && tp.University.Contains(keyword)) ||
                    (!string.IsNullOrWhiteSpace(tp.Major) && tp.Major.Contains(keyword)) ||
                    tp.TutorSubjects.Any(ts => ts.Subject != null && !string.IsNullOrWhiteSpace(ts.Subject.SubjectName) && ts.Subject.SubjectName.Contains(keyword))
                );
            }

            if (search.SubjectId.HasValue)
            {
                query = query.Where(tp => tp.TutorSubjects.Any(ts => ts.SubjectId == search.SubjectId.Value));
            }

            if (!string.IsNullOrWhiteSpace(search.SubjectName))
            {
                var subjectName = search.SubjectName.Trim();
                query = query.Where(tp => tp.TutorSubjects.Any(ts =>
                    ts.Subject != null &&
                    !string.IsNullOrWhiteSpace(ts.Subject.SubjectName) &&
                    ts.Subject.SubjectName.Contains(subjectName)));
            }

            if (!string.IsNullOrWhiteSpace(search.City))
            {
                var city = search.City.Trim();
                query = query.Where(tp => tp.Tutor != null && !string.IsNullOrWhiteSpace(tp.Tutor.City) && tp.Tutor.City.Contains(city));
            }

            if (!string.IsNullOrWhiteSpace(search.District))
            {
                var district = search.District.Trim();
                query = query.Where(tp => tp.Tutor != null && !string.IsNullOrWhiteSpace(tp.Tutor.District) && tp.Tutor.District.Contains(district));
            }

            if (search.MinPrice.HasValue)
            {
                var minPrice = search.MinPrice.Value;
                query = query.Where(tp =>
                    (tp.HourlyRateMin.HasValue && tp.HourlyRateMin.Value >= minPrice) ||
                    (tp.HourlyRateMax.HasValue && tp.HourlyRateMax.Value >= minPrice));
            }

            if (search.MaxPrice.HasValue)
            {
                var maxPrice = search.MaxPrice.Value;
                query = query.Where(tp =>
                    (!tp.HourlyRateMin.HasValue || tp.HourlyRateMin.Value <= maxPrice) &&
                    (!tp.HourlyRateMax.HasValue || tp.HourlyRateMax.Value <= maxPrice));
            }

            if (search.MinExperience.HasValue)
            {
                query = query.Where(tp => tp.YearsOfExperience.HasValue && tp.YearsOfExperience.Value >= search.MinExperience.Value);
            }

            if (search.MaxExperience.HasValue)
            {
                query = query.Where(tp => !tp.YearsOfExperience.HasValue || tp.YearsOfExperience.Value <= search.MaxExperience.Value);
            }

            if (!string.IsNullOrWhiteSpace(search.TeachingMode))
            {
                var mode = search.TeachingMode.Trim();
                query = query.Where(tp => !string.IsNullOrWhiteSpace(tp.TeachingMode) && tp.TeachingMode.Contains(mode));
            }

            if (!string.IsNullOrWhiteSpace(search.VerificationStatus))
            {
                var status = search.VerificationStatus.Trim();
                query = query.Where(tp => !string.IsNullOrWhiteSpace(tp.VerificationStatus) && tp.VerificationStatus.Contains(status));
            }

            if (!string.IsNullOrWhiteSpace(search.EducationLevel))
            {
                var level = search.EducationLevel.Trim();
                query = query.Where(tp => tp.TutorSubjects.Any(ts =>
                    ts.Subject != null &&
                    !string.IsNullOrWhiteSpace(ts.Subject.EducationLevel) &&
                    ts.Subject.EducationLevel.Contains(level)));
            }

            if (!string.IsNullOrWhiteSpace(search.Gender))
            {
                var g = search.Gender.Trim().ToLower();
                if (g is "male" or "nam")
                {
                    query = query.Where(tp => tp.Tutor != null && (tp.Tutor.Gender == "Male" || tp.Tutor.Gender == "Nam"));
                }
                else if (g is "female" or "nữ" or "nu")
                {
                    query = query.Where(tp => tp.Tutor != null && (tp.Tutor.Gender == "Female" || tp.Tutor.Gender == "Nữ" || tp.Tutor.Gender == "Nu"));
                }
            }

            var orderedQuery = search.SortBy?.Trim().ToLowerInvariant() switch
            {
                "price_asc" => query.OrderBy(tp => tp.HourlyRateMin ?? tp.HourlyRateMax ?? decimal.MaxValue).ThenByDescending(tp => tp.AverageRating),
                "price_desc" => query.OrderByDescending(tp => tp.HourlyRateMax ?? tp.HourlyRateMin ?? 0m).ThenByDescending(tp => tp.AverageRating),
                "experience" => query.OrderByDescending(tp => tp.YearsOfExperience ?? 0).ThenByDescending(tp => tp.AverageRating),
                _ => query.OrderByDescending(tp => tp.AverageRating).ThenByDescending(tp => tp.TotalReviews).ThenByDescending(tp => tp.CreatedAt)
            };

            var tutors = await orderedQuery.ToListAsync(cancellationToken);

            var tutorIds = tutors.Select(tp => tp.TutorId).ToList();
            var reviewStats = tutorIds.Count == 0
                ? new Dictionary<int, (decimal Avg, int Count)>()
                : (await _db.Reviews
                    .AsNoTracking()
                    .Where(r => !r.IsHidden && tutorIds.Contains(r.TutorId))
                    .GroupBy(r => r.TutorId)
                    .Select(g => new
                    {
                        TutorId = g.Key,
                        Avg = g.Average(r => (decimal)r.Rating),
                        Count = g.Count()
                    })
                    .ToListAsync(cancellationToken))
                    .ToDictionary(x => x.TutorId, x => (Avg: Math.Round(x.Avg, 2), Count: x.Count));

            return tutors.Select(tp =>
            {
                var hasStats = reviewStats.TryGetValue(tp.TutorId, out var rs);
                return new TutorSearchResultItem
                {
                    TutorId = tp.TutorId,
                    FullName = tp.Tutor?.FullName,
                    City = tp.Tutor?.City,
                    District = tp.Tutor?.District,
                    AvatarUrl = tp.Tutor?.AvatarUrl,
                    Bio = tp.Bio,
                    University = tp.University,
                    Major = tp.Major,
                    YearsOfExperience = tp.YearsOfExperience,
                    HourlyRateMin = tp.HourlyRateMin,
                    HourlyRateMax = tp.HourlyRateMax,
                    TeachingMode = tp.TeachingMode,
                    Gender = tp.Tutor?.Gender,
                    CertificatesCount = tp.TutorCertificates.Count,
                    AverageRating = hasStats ? rs.Avg : 0,
                    TotalReviews = hasStats ? rs.Count : 0,
                    VerificationStatus = tp.VerificationStatus,
                    IsPublished = tp.IsPublished,
                    Subjects = tp.TutorSubjects
                        .Where(ts => ts.Subject != null)
                        .Select(ts => ts.Subject.SubjectName)
                        .Distinct()
                        .ToList()
                };
            }).ToList();
        }

        /// <summary>
        /// Chi tiết gia sư cho trang công khai. Không bao giờ trả email và địa chỉ nhà.
        /// Số điện thoại chỉ trả cho chính gia sư, admin, hoặc học viên đã có buổi học được xác nhận với gia sư.
        /// </summary>
        public async Task<TutorDetailDto?> GetDetailAsync(
            int tutorId,
            CancellationToken cancellationToken = default,
            int? viewerId = null,
            bool viewerIsAdmin = false)
        {
            var tp = await _db.TutorProfiles
                .AsNoTracking()
                .Include(x => x.Tutor)
                .Include(x => x.TutorSubjects).ThenInclude(ts => ts.Subject)
                .Include(x => x.TutorCertificates)
                .Include(x => x.AvailabilitySlots)
                .FirstOrDefaultAsync(x => x.TutorId == tutorId, cancellationToken);

            if (tp == null) return null;

            var canSeePhone = viewerIsAdmin
                || viewerId == tutorId
                || (viewerId is int studentId && await _db.Bookings.AsNoTracking().AnyAsync(b =>
                    b.TutorId == tutorId
                    && b.StudentId == studentId
                    && (b.Status == "Confirmed" || b.Status == "Completed"), cancellationToken));

            var nowVn = DateTime.UtcNow.AddHours(7);
            var today = DateOnly.FromDateTime(nowVn);
            var nowTime = TimeOnly.FromDateTime(nowVn);
            var activeBookings = await _db.Bookings
                .AsNoTracking()
                .Where(b => b.TutorId == tutorId
                    && b.ScheduledDate >= today
                    && b.Status != "Cancelled"
                    && b.Status != "Rejected"
                    && b.Status != "Excused")
                .Select(b => new { b.SlotId, b.StudentId, b.ScheduledDate, b.StartTime, b.EndTime, b.TeachingMode, b.Status })
                .ToListAsync(cancellationToken);

            static byte ToIsoDay(DateOnly d)
            {
                var dow = (int)d.DayOfWeek;
                return (byte)(dow == 0 ? 7 : dow);
            }

            static byte? NormalizeDay(byte? d) => d == 0 ? (byte)7 : d;

            static string ResolveLearningType(string? teachingMode)
            {
                if (string.Equals(teachingMode?.Trim(), "GROUP", StringComparison.OrdinalIgnoreCase) ||
                    teachingMode?.Contains("GROUP", StringComparison.OrdinalIgnoreCase) == true)
                    return "Group";
                return "Private";
            }

            bool HasFullOrPrivateOverlapBooking(DateOnly date, TimeOnly start, TimeOnly end)
            {
                var overlapping = activeBookings
                    .Where(b => b.ScheduledDate == date && b.StartTime < end && b.EndTime > start)
                    .ToList();
                if (overlapping.Count == 0) return false;
                if (overlapping.Any(b => ResolveLearningType(b.TeachingMode) == "Private")) return true;
                var groupCount = overlapping
                    .Where(b => ResolveLearningType(b.TeachingMode) == "Group")
                    .Select(b => b.StudentId)
                    .Distinct()
                    .Count();
                return groupCount >= 5;
            }

            var recurringSignatures = tp.AvailabilitySlots
                .Where(s => s.IsRecurring)
                .Select(s => (Day: NormalizeDay(s.DayOfWeek), s.StartTime, s.EndTime))
                .ToHashSet();

            var reviewSummary = await _db.Reviews
                .AsNoTracking()
                .Where(r => r.TutorId == tutorId && !r.IsHidden)
                .GroupBy(r => r.TutorId)
                .Select(g => new
                {
                    Avg = g.Average(r => (decimal)r.Rating),
                    Count = g.Count()
                })
                .FirstOrDefaultAsync(cancellationToken);

            return new TutorDetailDto
            {
                TutorId = tp.TutorId,
                FullName = tp.Tutor?.FullName,
                PhoneNumber = canSeePhone ? tp.Tutor?.PhoneNumber : null,
                City = tp.Tutor?.City,
                District = tp.Tutor?.District,
                AvatarUrl = tp.Tutor?.AvatarUrl,
                Bio = tp.Bio,
                University = tp.University,
                Major = tp.Major,
                YearsOfExperience = tp.YearsOfExperience,
                HourlyRateMin = tp.HourlyRateMin,
                HourlyRateMax = tp.HourlyRateMax,
                TeachingMode = tp.TeachingMode,
                AverageRating = reviewSummary != null ? Math.Round(reviewSummary.Avg, 2) : 0,
                TotalReviews = reviewSummary?.Count ?? 0,
                VerificationStatus = tp.VerificationStatus,
                IsPublished = tp.IsPublished,
                Subjects = tp.TutorSubjects
                    .Where(ts => ts.Subject != null)
                    .Select(ts => ts.Subject.SubjectName)
                    .Distinct()
                    .ToList(),
                SubjectDetails = tp.TutorSubjects
                    .Where(ts => ts.Subject != null)
                    .Select(ts => new TutorSubjectItemDto
                    {
                        SubjectId = ts.SubjectId,
                        SubjectName = ts.Subject.SubjectName,
                        IsVerified = ts.IsVerified
                    })
                    .ToList(),
                Certificates = tp.TutorCertificates
                    .OrderByDescending(c => c.IssuedDate)
                    .Select(c => new TutorCertificateItemDto
                    {
                        CertificateId = c.CertificateId,
                        CertificateName = c.CertificateName,
                        IssuedBy = c.IssuedBy,
                        IssuedDate = c.IssuedDate,
                        FileUrl = c.FileUrl
                    })
                    .ToList(),
                AvailableSlots = tp.AvailabilitySlots
                    .Where(s =>
                    {
                        if (s.IsRecurring) return true;
                        if (s.IsBooked || s.SpecificDate == null) return false;
                        if (s.SpecificDate < today) return false;
                        if (s.SpecificDate == today && s.StartTime <= nowTime) return false;
                        if (HasFullOrPrivateOverlapBooking(s.SpecificDate.Value, s.StartTime, s.EndTime)) return false;
                        if (recurringSignatures.Contains((ToIsoDay(s.SpecificDate.Value), s.StartTime, s.EndTime))) return false;
                        return true;
                    })
                    .OrderBy(s => NormalizeDay(s.DayOfWeek) ?? (s.SpecificDate.HasValue ? ToIsoDay(s.SpecificDate.Value) : (byte)99))
                    .ThenBy(s => s.SpecificDate)
                    .ThenBy(s => s.StartTime)
                    .Select(s =>
                    {
                        var normDay = NormalizeDay(s.DayOfWeek);
                        var bookedDates = s.IsRecurring
                            ? activeBookings
                                .Where(b => b.SlotId == s.SlotId ||
                                    ((normDay == null || ToIsoDay(b.ScheduledDate) == normDay)
                                        && b.StartTime < s.EndTime && b.EndTime > s.StartTime))
                                .GroupBy(b => b.ScheduledDate)
                                .Where(group =>
                                {
                                    var privateBooking = group.Any(b => ResolveLearningType(b.TeachingMode) == "Private");
                                    if (privateBooking) return true;
                                    var groupStudents = group
                                        .Where(b => ResolveLearningType(b.TeachingMode) == "Group")
                                        .Select(b => b.StudentId)
                                        .Distinct()
                                        .Count();
                                    return groupStudents >= 5;
                                })
                                .Select(group => group.Key.ToString("yyyy-MM-dd"))
                                .OrderBy(d => d)
                                .ToList()
                            : new List<string>();

                        return new AvailabilitySlotDto
                        {
                            SlotId = s.SlotId,
                            DayOfWeek = normDay,
                            SpecificDate = s.SpecificDate,
                            StartTime = s.StartTime.ToString("HH:mm"),
                            EndTime = s.EndTime.ToString("HH:mm"),
                            IsRecurring = s.IsRecurring,
                            IsBooked = s.IsBooked,
                            BookedDates = bookedDates,
                            CurrentStudents = 0,
                            MaxCapacity = 5,
                            SessionStatus = "Available",
                            LearningType = "Group"
                        };
                    })
                    .ToList(),
                BusySlots = activeBookings
                    .GroupBy(b => new { b.ScheduledDate, b.StartTime, b.EndTime })
                    .Select(group =>
                    {
                        var learningType = group.Any(b => ResolveLearningType(b.TeachingMode) == "Group")
                            ? "Group"
                            : "Private";
                        var current = learningType == "Group"
                            ? group.Where(b => ResolveLearningType(b.TeachingMode) == "Group")
                                .Select(b => b.StudentId)
                                .Distinct()
                                .Count()
                            : 1;
                        return new BusySlotDto
                        {
                            ScheduledDate = group.Key.ScheduledDate.ToString("yyyy-MM-dd"),
                            StartTime = group.Key.StartTime.ToString("HH:mm"),
                            EndTime = group.Key.EndTime.ToString("HH:mm"),
                            CurrentStudents = current,
                            MaxCapacity = learningType == "Group" ? 5 : 1,
                            SessionStatus = learningType == "Group"
                                ? (current >= 5 ? "Full" : "Available")
                                : "Private",
                            LearningType = learningType
                        };
                    })
                    .OrderBy(b => b.ScheduledDate)
                    .ThenBy(b => b.StartTime)
                    .ToList()
            };
        }
    }
}
