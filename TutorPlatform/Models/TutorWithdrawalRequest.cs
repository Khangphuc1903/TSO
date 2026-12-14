using System;

namespace TutorPlatform.Model;

public class TutorWithdrawalRequest
{
    public int WithdrawalId { get; set; }
    public int TutorId { get; set; }
    public decimal Amount { get; set; }
    public string BankCode { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountHolderName { get; set; } = string.Empty;
    public string? QrCodeUrl { get; set; }
    public string Status { get; set; } = "Pending"; // Pending, Approved, Rejected
    public string? Note { get; set; }
    public string? ProofUrl { get; set; }
    public int? ProcessedByAdminId { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public DateTime CreatedAt { get; set; }

    public virtual User Tutor { get; set; } = null!;
}
