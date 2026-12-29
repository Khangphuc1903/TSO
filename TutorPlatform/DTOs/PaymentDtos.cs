using TutorPlatform.Services;

namespace TutorPlatform.DTOs;

public class CreatePaymentIntentRequest
{
    public int BookingId { get; set; }
    public List<int>? BookingIds { get; set; }
    public string? CouponCode { get; set; }
}

public class PaymentIntentResponse
{
    public int PaymentId { get; set; }
    public int BookingId { get; set; }
    public List<int> BookingIds { get; set; } = new();
    public long OrderCode { get; set; }
    public string CheckoutUrl { get; set; } = string.Empty;
    public string QrCode { get; set; } = string.Empty;
    public string Bin { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountName { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string QrImageUrl { get; set; } = string.Empty;
    public decimal Amount { get; set; }
    public string Status { get; set; } = "Pending";
}

public class PaymentStatusDto
{
    public int PaymentId { get; set; }
    public int BookingId { get; set; }
    public string? TransactionCode { get; set; }
    public string Status { get; set; } = "Pending";
    public decimal Amount { get; set; }
    public string PaymentMethod { get; set; } = "PayOS";
    public DateTime? PaidAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class RefundPreviewDto
{
    public int BookingId { get; set; }
    public decimal OriginalPrice { get; set; }
    public double HoursRemaining { get; set; }
    public decimal RefundPercentage { get; set; }
    public decimal RefundAmount { get; set; }
    public string PolicyType { get; set; } = "Moderate";
    public string Description { get; set; } = string.Empty;
}

public class CancelBookingWithRefundRequest
{
    public string? Reason { get; set; }
}

public class UserBankAccountDto
{
    public int Id { get; set; }
    public int UserId { get; set; }
    public string BankCode { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountHolderName { get; set; } = string.Empty;
    public string? QrCodeUrl { get; set; }
    public bool IsDefault { get; set; } = true;
    public DateTime CreatedAt { get; set; }
}

public class SaveUserBankAccountRequest
{
    public string BankCode { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountHolderName { get; set; } = string.Empty;
    public string? QrCodeUrl { get; set; }
    public bool IsDefault { get; set; } = true;
}

public class UserPaymentHistoryDto
{
    /// <summary>Payment (học phí), Withdrawal (gia sư rút ví), BookingRefund hoặc SosRefund (hoàn tiền cho học viên).</summary>
    public string Kind { get; set; } = "Payment";
    /// <summary>Mã của khoản này trong loại của nó; ghép với Kind mới là duy nhất.</summary>
    public int Id { get; set; }
    public int? BookingId { get; set; }
    public string? SubjectName { get; set; }
    public string? TutorName { get; set; }
    public decimal Amount { get; set; }
    /// <summary>Trạng thái của thanh toán hoặc lệnh rút. Với hoàn tiền: Pending (chờ Admin chuyển khoản), Processed (đã chuyển).</summary>
    public string Status { get; set; } = "Pending";
    public string PaymentMethod { get; set; } = "PayOS";
    /// <summary>Mã giao dịch payOS, hoặc mã Napas với lệnh rút.</summary>
    public string? TransactionCode { get; set; }
    public DateTime CreatedAt { get; set; }
    /// <summary>Lúc học viên thanh toán.</summary>
    public DateTime? PaidAt { get; set; }
    /// <summary>Lúc tiền hoàn hoặc tiền rút được chuyển đi.</summary>
    public DateTime? ProcessedAt { get; set; }
    /// <summary>Ngày học theo giờ Việt Nam, dạng yyyy-MM-dd.</summary>
    public DateOnly? ScheduledDate { get; set; }
    public TimeOnly? StartTime { get; set; }
    public decimal? RefundPercent { get; set; }
    public string? Reason { get; set; }
    /// <summary>Tài khoản nhận và tiến trình chuyển tiền, chỉ có với lệnh rút.</summary>
    public TutorWithdrawalDto? Withdrawal { get; set; }
}
