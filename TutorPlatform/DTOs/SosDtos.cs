using System.ComponentModel.DataAnnotations;

namespace TutorPlatform.DTOs;

public sealed class CreateSosRequestDto
{
    [Range(1, int.MaxValue)]
    public int SubjectId { get; set; }

    public int? TopicId { get; set; }

    [MaxLength(1000)]
    public string? QuestionNote { get; set; }
}

public sealed class SosReadyDto
{
    public bool IsReady { get; set; }
}

public sealed class SosRequestDto
{
    public int RequestId { get; set; }
    public int StudentId { get; set; }
    public int SubjectId { get; set; }
    public string SubjectName { get; set; } = null!;
    public string ImageUrl { get; set; } = null!;
    public string? QuestionNote { get; set; }
    public decimal FeeAmount { get; set; }
    public string Status { get; set; } = null!;
    public string PaymentStatus { get; set; } = "Unpaid";
    public string? PaymentOrderCode { get; set; }
    public string? PaymentUrl { get; set; }
    public string? QrCode { get; set; }
    public string? QrImageUrl { get; set; }
    public DateTime? PaidAt { get; set; }
    public int? ClaimedByTutorId { get; set; }
    public int? ConversationId { get; set; }
    public int? SessionId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime ExpiresAt { get; set; }
    public DateTime? ClaimedAt { get; set; }
}

public sealed class SosSessionDto
{
    public int SessionId { get; set; }
    public int RequestId { get; set; }
    public int StudentId { get; set; }
    public string? StudentName { get; set; }
    public int TutorId { get; set; }
    public string? TutorName { get; set; }
    public int? ConversationId { get; set; }
    public string? SubjectName { get; set; }
    public string? ImageUrl { get; set; }
    public string? QuestionNote { get; set; }
    public DateTime StartedAt { get; set; }
    public DateTime? EndsAt { get; set; }
    public DateTime? EndedAt { get; set; }
    public int DurationMinutes { get; set; }
    public decimal FeeAmount { get; set; }
    public string PayoutStatus { get; set; } = null!;
    public int? BookingId { get; set; }
    public bool Paid { get; set; }
    public bool CanReview { get; set; }
    public byte? MyRating { get; set; }
}

public sealed class SosReviewDto
{
    public byte Rating { get; set; }
    public string? Comment { get; set; }
}

public sealed class SendSosMessageDto
{
    [MaxLength(4000)]
    public string? Content { get; set; }
}

public sealed class SosMessageDto
{
    public int SosMessageId { get; set; }
    public int SessionId { get; set; }
    public int SenderId { get; set; }
    public string SenderName { get; set; } = null!;
    public string? SenderAvatarUrl { get; set; }
    public string Content { get; set; } = null!;
    public string? AttachmentUrl { get; set; }
    public string? AttachmentType { get; set; }
    public DateTime SentAt { get; set; }
}
