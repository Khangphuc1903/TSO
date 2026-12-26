using System;

namespace TutorPlatform.Model;

/// <summary>Tin nhắn trong phòng SOS, tách khỏi bảng Messages của chat 1-1.</summary>
public partial class SosSessionMessage
{
    public int SosMessageId { get; set; }
    public int SessionId { get; set; }
    public int SenderId { get; set; }
    public string Content { get; set; } = null!;
    public string? AttachmentUrl { get; set; }
    public string? AttachmentType { get; set; }
    public DateTime SentAt { get; set; }

    public virtual SosSession Session { get; set; } = null!;
    public virtual User Sender { get; set; } = null!;
}
