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
    public string Status { get; set; } = "Pending"; // Pending, Disbursing, Approved, Rejected
    public string? Note { get; set; }
    public string? ProofUrl { get; set; }
    public int? ProcessedByAdminId { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public DateTime CreatedAt { get; set; }

    /// <summary>Auto (trong hạn mức), AdminApproved (Admin duyệt rồi tự chuyển), Manual (Admin tự chuyển tay).</summary>
    public string? DisbursementMode { get; set; }
    /// <summary>1 Đang xác nhận, 2 Xét duyệt, 3 Đang chuyển Napas 247, 4 Rút tiền thành công.</summary>
    public int ProgressStep { get; set; } = 1;
    public string? PayOsPayoutId { get; set; }
    public string? PayOsTransactionState { get; set; }
    /// <summary>Mã giao dịch ngân hàng (Napas) khi tiền đã vào tài khoản.</summary>
    public string? BankReferenceId { get; set; }
    /// <summary>Tên chủ tài khoản do ngân hàng nhận trả về.</summary>
    public string? VerifiedAccountName { get; set; }
    /// <summary>Khóa chống chuyển tiền hai lần, cũng là referenceId của lệnh chi trên payOS.</summary>
    public string? IdempotencyKey { get; set; }
    public string? DisbursementError { get; set; }
    public DateTime? SubmittedToBankAt { get; set; }

    public virtual User Tutor { get; set; } = null!;
}
