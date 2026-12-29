using System;
using System.Collections.Generic;

namespace TutorPlatform.Model;

public partial class Booking
{
    public int BookingId { get; set; }

    public int StudentId { get; set; }

    public int TutorId { get; set; }

    public int SubjectId { get; set; }

    public int? SlotId { get; set; }

    public DateOnly ScheduledDate { get; set; }

    public TimeOnly StartTime { get; set; }

    public TimeOnly EndTime { get; set; }

    public string TeachingMode { get; set; } = null!;

    public string? Location { get; set; }

    public decimal Price { get; set; }

    public string Status { get; set; } = null!;

    public string? CancellationReason { get; set; }

    public int? CancelledBy { get; set; }

    public DateTime CreatedAt { get; set; }

    public DateTime? ConfirmedAt { get; set; }

    public DateTime? PaymentDeadlineAt { get; set; }

    public DateTime? CompletedAt { get; set; }

    public DateTime? CancelledAt { get; set; }

    public bool TutorCompleted { get; set; }

    public bool StudentCompleted { get; set; }

    public string PaymentType { get; set; } = "Online";

    public string? MeetingUrl { get; set; }

    public string? GoogleEventId { get; set; }

    /// <summary>Chung cho mọi buổi của một đợt đặt lịch. Null ở dữ liệu cũ và buổi đặt lẻ.</summary>
    public string? SeriesId { get; set; }

    /// <summary>Kỳ học phí 1 tháng thứ mấy trong đợt (0 = tháng đầu).</summary>
    public int BillingCycleIndex { get; set; }

    /// <summary>Gia sư tự ý hủy buổi này, học phí cả kỳ bị giữ lại chờ Admin đối soát.</summary>
    public bool EscrowDisputeFrozen { get; set; }

    /// <summary>Admin đã đối soát buổi gia sư hủy và cho giải ngân kỳ.</summary>
    public bool EscrowAdminReleased { get; set; }

    public virtual LessonReport? LessonReport { get; set; }

    public virtual ICollection<BookingReschedule> BookingReschedules { get; set; } = new List<BookingReschedule>();

    public virtual ICollection<Conversation> Conversations { get; set; } = new List<Conversation>();

    public virtual ICollection<Payment> Payments { get; set; } = new List<Payment>();

    public virtual ICollection<Refund> Refunds { get; set; } = new List<Refund>();

    public virtual Review? Review { get; set; }

    public virtual AvailabilitySlot? Slot { get; set; }

    public virtual User Student { get; set; } = null!;

    public virtual Subject Subject { get; set; } = null!;

    public virtual TutorProfile Tutor { get; set; } = null!;
}
