using TutorPlatform.Model;

namespace TutorPlatform.Services;

/// <summary>Nơi duy nhất tạo khoản hoàn tiền, để mọi luồng ghi nhận giống nhau.</summary>
public static class RefundFactory
{
    /// <summary>
    /// Tạo khoản hoàn ở trạng thái "Pending" (chờ admin chuyển khoản) và cập nhật trạng thái thanh toán.
    /// Chỉ thành "Processed" khi admin xác nhận đã chuyển tiền.
    /// </summary>
    public static Refund Create(Payment payment, decimal amount, decimal percent, string? reason)
    {
        payment.Status = percent >= 100m ? "Refunded" : "PartiallyRefunded";
        return new Refund
        {
            PaymentId = payment.PaymentId,
            BookingId = payment.BookingId,
            Amount = amount,
            RefundPercent = percent,
            Reason = reason,
            Status = "Pending",
            CreatedAt = DateTime.UtcNow
        };
    }
}
