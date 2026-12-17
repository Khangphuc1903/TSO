namespace TutorPlatform.DTOs;

public class TutorCertificateItemDto
{
    public int CertificateId { get; set; }
    public string CertificateName { get; set; } = null!;
    public string? IssuedBy { get; set; }
    public DateOnly? IssuedDate { get; set; }
    public string FileUrl { get; set; } = null!;
}

public class TutorSubjectItemDto
{
    public int SubjectId { get; set; }
    public string SubjectName { get; set; } = null!;
    public string EducationLevel { get; set; } = null!;
    public string? GradeLevel { get; set; }
    public bool IsVerified { get; set; }
}

public class SubjectRegistrationDto
{
    public int SubjectId { get; set; }
    public string? GradeLevel { get; set; }
}

public class AvailabilitySlotDto
{
    public int SlotId { get; set; }
    public byte? DayOfWeek { get; set; }
    public DateOnly? SpecificDate { get; set; }
    public string StartTime { get; set; } = null!;
    public string EndTime { get; set; } = null!;
    public bool IsRecurring { get; set; }
    public bool IsBooked { get; set; }
    public List<string> BookedDates { get; set; } = new();
    public int CurrentStudents { get; set; }
    public int MaxCapacity { get; set; } = 5;
    public string SessionStatus { get; set; } = "Available";
    public string LearningType { get; set; } = "Private";
}

public class BusySlotDto
{
    public string ScheduledDate { get; set; } = null!;
    public string StartTime { get; set; } = null!;
    public string EndTime { get; set; } = null!;
    public int CurrentStudents { get; set; }
    public int MaxCapacity { get; set; } = 5;
    public string SessionStatus { get; set; } = "Available";
    public string LearningType { get; set; } = "Private";
}

public class TutorDetailDto
{
    public int TutorId { get; set; }
    public string? FullName { get; set; }
    public string? Email { get; set; }
    public string? PhoneNumber { get; set; }
    public string? City { get; set; }
    public string? District { get; set; }
    public string? Address { get; set; }
    public string? AvatarUrl { get; set; }
    public string? Bio { get; set; }
    public string? University { get; set; }
    public string? Major { get; set; }
    public int? YearsOfExperience { get; set; }
    public decimal? HourlyRateMin { get; set; }
    public decimal? HourlyRateMax { get; set; }
    public string? TeachingMode { get; set; }
    public decimal AverageRating { get; set; }
    public int TotalReviews { get; set; }
    public string? VerificationStatus { get; set; }
    public bool IsPublished { get; set; }
    public List<string> Subjects { get; set; } = new();
    public List<TutorSubjectItemDto> SubjectDetails { get; set; } = new();
    public List<TutorCertificateItemDto> Certificates { get; set; } = new();
    public List<AvailabilitySlotDto> AvailableSlots { get; set; } = new();
    public List<BusySlotDto> BusySlots { get; set; } = new();
}

public class CreateBookingDto
{
    public int TutorId { get; set; }
    public int? SlotId { get; set; }
    public int SubjectId { get; set; }
    public DateOnly? ScheduledDate { get; set; }
    public string? StartTime { get; set; }
    public string? EndTime { get; set; }
    public string? TeachingMode { get; set; }
    public decimal? Price { get; set; }
    public string? PaymentType { get; set; }
    public bool IsRecurringPackage { get; set; }
    public string? RecurringWeekPattern { get; set; }
    public int RecurringMonths { get; set; } = 1;
    public string? RecurringPaymentPlan { get; set; }
    public DateOnly? RecurringEndDate { get; set; }
    public string? LearningType { get; set; }
}

public class AbsenceRequestDto
{
    public string? Reason { get; set; }
}

public class ScheduleChangeRequestDto
{
    public DateOnly NewDate { get; set; }
    public TimeOnly NewStartTime { get; set; }
    public TimeOnly NewEndTime { get; set; }
    public string? Reason { get; set; }
}

public class UpdateTutorTeachingProfileDto
{
    public string? Bio { get; set; }
    public string? University { get; set; }
    public string? Major { get; set; }
    public int? YearsOfExperience { get; set; }
    public decimal? HourlyRateMin { get; set; }
    public decimal? HourlyRateMax { get; set; }
    public string TeachingMode { get; set; } = "Both";
    public bool IsPublished { get; set; }
    public List<int> SubjectIds { get; set; } = new();
    public List<SubjectRegistrationDto> SubjectRegistrations { get; set; } = new();
}

public class CreateAvailabilitySlotDto
{
    public byte? DayOfWeek { get; set; }
    public DateOnly? SpecificDate { get; set; }
    public string StartTime { get; set; } = null!;
    public string EndTime { get; set; } = null!;
    public bool IsRecurring { get; set; } = true;
}

public class TutorWorkspaceDto
{
    public int TutorId { get; set; }
    public string? Bio { get; set; }
    public string? University { get; set; }
    public string? Major { get; set; }
    public int? YearsOfExperience { get; set; }
    public decimal? HourlyRateMin { get; set; }
    public decimal? HourlyRateMax { get; set; }
    public string TeachingMode { get; set; } = "Both";
    public bool IsPublished { get; set; }
    public bool SubjectsLocked { get; set; }
    public string VerificationStatus { get; set; } = "Pending";
    public bool IdentityCompleted { get; set; }
    public int PassedTestCount { get; set; }
    public bool CanOpenSchedule { get; set; }
    public decimal AverageRating { get; set; }
    public int TotalReviews { get; set; }
    public List<TutorSubjectItemDto> Subjects { get; set; } = new();
    public List<TutorCertificateItemDto> Certificates { get; set; } = new();
    public List<AvailabilitySlotDto> Slots { get; set; } = new();
}

public class MentorInviteDto
{
    public int GroupId { get; set; }
    public string Title { get; set; } = null!;
    public string SubjectName { get; set; } = null!;
    public string? InviteMessage { get; set; }
    public string Status { get; set; } = null!;
    public string InvitedByName { get; set; } = null!;
    public DateTime InvitedAt { get; set; }
    public DateTime? RespondedAt { get; set; }
}

public class RespondMentorInviteDto
{
    public bool Accept { get; set; }
}
