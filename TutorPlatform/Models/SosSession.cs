using System;

namespace TutorPlatform.Model;

public partial class SosSession
{
    public int SessionId { get; set; }
    public int RequestId { get; set; }
    public int StudentId { get; set; }
    public int TutorId { get; set; }
    /// <summary>Chỉ còn ở phiên cũ. Phiên mới chat qua SosSessionMessages.</summary>
    public int? ConversationId { get; set; }
    public string? VideoRoomId { get; set; }
    public DateTime StartedAt { get; set; }
    public int DurationMinutes { get; set; }
    public DateTime? EndsAt { get; internal set; }
    public DateTime? EndedAt { get; set; }
    public decimal FeeAmount { get; set; }
    public string PayoutStatus { get; set; } = null!;
    public DateTime? TutorPaidAt { get; set; }
    public string? PayoutProofUrl { get; set; }
    public int? BookingId { get; set; }
    public string? GatewayTransactionId { get; set; }

    public bool HasEnded(DateTime utcNow) => EndedAt != null || (EndsAt != null && EndsAt <= utcNow);

    public virtual SosRequest Request { get; set; } = null!;
    public virtual User Student { get; set; } = null!;
    public virtual TutorProfile Tutor { get; set; } = null!;
    public virtual Conversation? Conversation { get; set; }
}
