using System.Collections.Concurrent;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using PayOS;
using PayOS.Models.V2.PaymentRequests;
using PayOS.Models.Webhooks;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Hubs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class PaymentService
{
    private static readonly ConcurrentDictionary<long, PaymentIntentResponse> _intentCache = new();

    private readonly TutorPlatformDbContext _db;
    private readonly PayOSClient _payOS;
    private readonly IConfiguration _config;
    private readonly NotificationService _notifications;
    private readonly IHubContext<AppHub> _hub;
    private readonly ILogger<PaymentService> _logger;
    private readonly CloudinaryStorageService? _storage;
    private readonly SosService? _sosService;
    private readonly GoogleCalendarMeetService? _googleMeet;
    private readonly IHostEnvironment? _env;

    private static readonly HashSet<string> AllowedQrExt = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp", ".jfif"
    };

    public PaymentService(
        TutorPlatformDbContext db,
        PayOSClient payOS,
        IConfiguration config,
        NotificationService notifications,
        IHubContext<AppHub> hub,
        ILogger<PaymentService> logger,
        CloudinaryStorageService? storage = null,
        SosService? sosService = null,
        GoogleCalendarMeetService? googleMeet = null,
        IHostEnvironment? env = null)
    {
        _db = db;
        _payOS = payOS;
        _config = config;
        _notifications = notifications;
        _hub = hub;
        _logger = logger;
        _storage = storage;
        _sosService = sosService;
        _googleMeet = googleMeet;
        _env = env;
    }

    public async Task<(bool Success, int StatusCode, string Message, PaymentIntentResponse? Data)> CreatePaymentIntentAsync(
        int studentId,
        CreatePaymentIntentRequest request,
        CancellationToken ct = default)
    {
        var targetIds = (request.BookingIds ?? new List<int>())
            .Where(id => id > 0)
            .Distinct()
            .ToList();
        if (request.BookingId > 0 && !targetIds.Contains(request.BookingId))
            targetIds.Insert(0, request.BookingId);

        if (targetIds.Count == 0)
            return (false, StatusCodes.Status400BadRequest, "Thiếu mã buổi học cần thanh toán.", null);

        var bookings = await _db.Bookings
            .Include(b => b.Tutor)
                .ThenInclude(t => t.Tutor)
            .Include(b => b.Subject)
            .Where(b => targetIds.Contains(b.BookingId))
            .ToListAsync(ct);

        if (bookings.Count != targetIds.Count)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy thông tin một hoặc nhiều buổi học.", null);

        bookings = targetIds.Select(id => bookings.First(b => b.BookingId == id)).ToList();
        var booking = bookings[0];

        foreach (var b in bookings)
        {
            if (b.StudentId != studentId)
                return (false, StatusCodes.Status403Forbidden, $"Bạn không có quyền thanh toán cho buổi học #{b.BookingId} (đơn thuộc học viên #{b.StudentId}, bạn đang đăng nhập tài khoản #{studentId}).", null);

            if (b.Status == "AwaitingTutor")
                return (false, StatusCodes.Status400BadRequest, $"Buổi học #{b.BookingId} đang chờ gia sư xác nhận, chưa thể thanh toán.", null);

            if (b.Status == "Confirmed")
                return (false, StatusCodes.Status400BadRequest, $"Buổi học #{b.BookingId} đã được xác nhận thanh toán rồi.", null);

            if (b.Status == "Cancelled" || b.Status == "Rejected")
                return (false, StatusCodes.Status400BadRequest, $"Buổi học #{b.BookingId} đã bị hủy hoặc từ chối.", null);

            if (b.Status == "Pending" && b.Price > 0)
            {
                var deadline = b.PaymentDeadlineAt ?? b.CreatedAt.AddHours(12);
                if (DateTime.UtcNow > deadline)
                {
                    b.Status = "Cancelled";
                    b.CancelledAt = DateTime.UtcNow;
                    b.CancellationReason = "Tự động hủy do học viên không thanh toán đúng hạn.";
                    if (b.SlotId is int slotId)
                    {
                        var slot = await _db.AvailabilitySlots.FirstOrDefaultAsync(s => s.SlotId == slotId, ct);
                        if (slot is { IsRecurring: false })
                            slot.IsBooked = false;
                    }
                    await _db.SaveChangesAsync(ct);
                    return (false, StatusCodes.Status400BadRequest, $"Đơn đặt lịch #{b.BookingId} đã quá hạn thanh toán và đã tự động bị hủy.", null);
                }
            }
        }

        var existingSuccess = await _db.Payments
            .FirstOrDefaultAsync(p => targetIds.Contains(p.BookingId) && p.Status == "Success", ct);
        if (existingSuccess != null)
            return (false, StatusCodes.Status400BadRequest, $"Buổi học #{existingSuccess.BookingId} đã được thanh toán thành công trước đó.", null);

        var totalRawPrice = bookings.Sum(b => b.Price);
        var priced = ResolvePayableAmount(totalRawPrice, request.CouponCode);
        if (!priced.Ok)
            return (false, StatusCodes.Status400BadRequest, priced.Message, null);

        var tutorName = booking.Tutor?.Tutor?.FullName ?? "Gia su";
        var subjectName = booking.Subject?.SubjectName ?? "Mon hoc";
        var desc = bookings.Count > 1
            ? $"TSG goi {bookings.Count}b {booking.BookingId}"
            : $"TSG buoi hoc {booking.BookingId}";
        if (desc.Length > 25) desc = $"TSG {booking.BookingId}";

        long amountInt = priced.Amount;

        // Chỉ dùng lại mã còn hạn khi khớp đúng số buổi và tổng số tiền
        var pendingPayments = await _db.Payments
            .Where(p => targetIds.Contains(p.BookingId) && p.Status == "Pending")
            .OrderByDescending(p => p.CreatedAt)
            .ToListAsync(ct);

        Payment? recentPending = null;
        if (bookings.Count == 1)
        {
            recentPending = pendingPayments.FirstOrDefault(p =>
                p.Amount == amountInt &&
                !string.IsNullOrEmpty(p.PaymentUrl) &&
                p.CreatedAt >= DateTime.UtcNow.AddMinutes(-14));
        }
        else
        {
            var matchedGroup = pendingPayments
                .Where(p => !string.IsNullOrEmpty(p.TransactionCode) &&
                            !string.IsNullOrEmpty(p.PaymentUrl) &&
                            p.CreatedAt >= DateTime.UtcNow.AddMinutes(-14))
                .GroupBy(p => p.TransactionCode!)
                .FirstOrDefault(g =>
                    g.Select(x => x.BookingId).Distinct().Count() == targetIds.Count &&
                    g.Sum(x => x.Amount) == amountInt);
            recentPending = matchedGroup?.FirstOrDefault();
        }

        var reuseOrderCode = recentPending?.TransactionCode;
        foreach (var old in pendingPayments)
        {
            if (reuseOrderCode != null && old.TransactionCode == reuseOrderCode) continue;
            old.Status = "Cancelled";
        }

        if (pendingPayments.Any(p => p.Status == "Cancelled"))
            await _db.SaveChangesAsync(ct);

        if (recentPending != null && !string.IsNullOrEmpty(recentPending.PaymentUrl))
        {
            if (long.TryParse(recentPending.TransactionCode, out var existingOrderCode))
            {
                if (_intentCache.TryGetValue(existingOrderCode, out var cachedIntent))
                {
                    return (true, StatusCodes.Status200OK, "Sử dụng lại mã thanh toán VietQR còn hiệu lực.", cachedIntent);
                }

                string bin = "";
                string accNum = "";
                string accName = "";
                string savedDesc = desc;
                if (!string.IsNullOrEmpty(recentPending.GatewayTransactionId))
                {
                    var parts = recentPending.GatewayTransactionId.Split('|');
                    if (parts.Length > 0) bin = parts[0];
                    if (parts.Length > 1) accNum = parts[1];
                    if (parts.Length > 2) accName = parts[2];
                    if (parts.Length > 3 && !string.IsNullOrEmpty(parts[3])) savedDesc = parts[3];
                }

                var qrImg = !string.IsNullOrEmpty(bin) && !string.IsNullOrEmpty(accNum)
                    ? $"https://img.vietqr.io/image/{bin}-{accNum}-compact2.png?amount={amountInt}&addInfo={Uri.EscapeDataString(savedDesc)}&accountName={Uri.EscapeDataString(accName)}"
                    : string.Empty;

                var recoveredIntent = new PaymentIntentResponse
                {
                    PaymentId = recentPending.PaymentId,
                    BookingId = booking.BookingId,
                    BookingIds = targetIds,
                    OrderCode = existingOrderCode,
                    CheckoutUrl = recentPending.PaymentUrl,
                    QrCode = recentPending.GatewayResponseCode ?? string.Empty,
                    Bin = bin,
                    AccountNumber = accNum,
                    AccountName = accName,
                    Description = savedDesc,
                    QrImageUrl = qrImg,
                    Amount = amountInt,
                    Status = recentPending.Status
                };

                _intentCache[existingOrderCode] = recoveredIntent;
                return (true, StatusCodes.Status200OK, "Sử dụng lại mã thanh toán VietQR còn hiệu lực.", recoveredIntent);
            }
        }

        // Sinh orderCode duy nhất dạng long theo timestamp + bookingId
        long orderCode = long.Parse($"{DateTime.UtcNow:yyMMddHHmmss}{booking.BookingId % 1000:D3}");

        var returnUrl = _config["PayOS:ReturnUrl"] ?? "http://localhost:5173/payment/result";
        var cancelUrl = _config["PayOS:CancelUrl"] ?? "http://localhost:5173/checkout";

        var idsQuery = targetIds.Count > 1 ? $"&ids={string.Join(",", targetIds)}" : "";
        var cancelQuery = targetIds.Count > 1 ? $"?cancelled=true&ids={string.Join(",", targetIds)}" : "?cancelled=true";

        var paymentReq = new CreatePaymentLinkRequest
        {
            OrderCode = orderCode,
            Amount = amountInt,
            Description = desc,
            Items = new List<PaymentLinkItem>
            {
                new PaymentLinkItem
                {
                    Name = bookings.Count > 1
                        ? $"Goi {bookings.Count} buoi {subjectName} ({tutorName})"
                        : $"Hoc phi {subjectName} ({tutorName})",
                    Quantity = 1,
                    Price = amountInt
                }
            },
            CancelUrl = $"{cancelUrl}/{booking.BookingId}{cancelQuery}",
            ReturnUrl = $"{returnUrl}?orderCode={orderCode}&bookingId={booking.BookingId}{idsQuery}"
        };

        if (_env?.IsDevelopment() == true && string.IsNullOrWhiteSpace(_config?["PayOS:ApiKey"]))
            return (false, StatusCodes.Status503ServiceUnavailable,
                "Máy này chưa có khóa PayOS nên không tạo được mã QR. Hãy thử thanh toán trên bản đã deploy.", null);

        CreatePaymentLinkResponse result;
        try
        {
            result = await _payOS.PaymentRequests.CreateAsync(paymentReq);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Lỗi tạo payment link từ PayOS cho booking #{BookingId}", booking.BookingId);
            return (false, StatusCodes.Status502BadGateway, $"Lỗi kết nối cổng thanh toán PayOS: {ex.Message}", null);
        }

        var finalDesc = !string.IsNullOrEmpty(result.Description) ? result.Description : desc;
        var ratio = totalRawPrice > 0 ? (decimal)amountInt / totalRawPrice : 1m;
        var createdPayments = new List<Payment>();
        long allocated = 0;

        for (int i = 0; i < bookings.Count; i++)
        {
            var b = bookings[i];
            long itemAmount = i == bookings.Count - 1
                ? Math.Max(0, amountInt - allocated)
                : Math.Max(0, (long)Math.Round(b.Price * ratio, 0, MidpointRounding.AwayFromZero));
            allocated += itemAmount;

            var p = new Payment
            {
                BookingId = b.BookingId,
                PayerUserId = studentId,
                Amount = itemAmount,
                PaymentMethod = "PayOS",
                TransactionCode = orderCode.ToString(),
                Status = "Pending",
                PaymentUrl = result.CheckoutUrl,
                GatewayResponseCode = TrimTo(result.QrCode, 1000),
                GatewayTransactionId = TrimTo($"{result.Bin}|{result.AccountNumber}|{result.AccountName}|{finalDesc}", 200),
                CreatedAt = DateTime.UtcNow
            };
            _db.Payments.Add(p);
            createdPayments.Add(p);
        }

        var payment = createdPayments[0];
        try
        {
            await _db.SaveChangesAsync(ct);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Đã tạo link PayOS nhưng không lưu được payment cho booking #{BookingId}", booking.BookingId);
            return (false, StatusCodes.Status500InternalServerError,
                "PayOS đã tạo mã nhưng hệ thống chưa lưu được. " + (ex.InnerException?.Message ?? ex.Message), null);
        }

        var qrImageUrl = !string.IsNullOrEmpty(result.Bin) && !string.IsNullOrEmpty(result.AccountNumber)
            ? $"https://img.vietqr.io/image/{result.Bin}-{result.AccountNumber}-compact2.png?amount={amountInt}&addInfo={Uri.EscapeDataString(finalDesc)}&accountName={Uri.EscapeDataString(result.AccountName ?? "")}"
            : string.Empty;

        var intentResponse = new PaymentIntentResponse
        {
            PaymentId = payment.PaymentId,
            BookingId = booking.BookingId,
            BookingIds = targetIds,
            OrderCode = orderCode,
            CheckoutUrl = result.CheckoutUrl,
            QrCode = result.QrCode ?? string.Empty,
            Bin = result.Bin ?? string.Empty,
            AccountNumber = result.AccountNumber ?? string.Empty,
            AccountName = result.AccountName ?? string.Empty,
            Description = finalDesc,
            QrImageUrl = qrImageUrl,
            Amount = amountInt,
            Status = payment.Status
        };

        _intentCache[orderCode] = intentResponse;

        return (true, StatusCodes.Status200OK, "Tạo link thanh toán VietQR thành công.", intentResponse);
    }

    public async Task<(bool Success, string Message)> ProcessPayOsWebhookAsync(Webhook webhookBody, CancellationToken ct = default)
    {
        WebhookData verifiedData;
        try
        {
            verifiedData = await _payOS.Webhooks.VerifyAsync(webhookBody);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Chữ ký webhook PayOS không hợp lệ.");
            return (false, "Chữ ký không hợp lệ: " + ex.Message);
        }

        var orderCodeStr = verifiedData.OrderCode.ToString();
        var matchingPayments = await _db.Payments
            .Include(p => p.Booking)
            .Where(p => p.TransactionCode == orderCodeStr)
            .ToListAsync(ct);
        var payment = matchingPayments.FirstOrDefault();

        if (payment == null)
        {
            var sosRequest = await _db.SosRequests
                .FirstOrDefaultAsync(r => r.PaymentOrderCode == orderCodeStr, ct);
            if (sosRequest != null)
            {
                if (webhookBody.Code == "00" && _sosService != null)
                {
                    await _sosService.MarkRequestPaidAndBroadcastAsync(sosRequest.RequestId, verifiedData.Reference, ct);
                    return (true, "Xử lý webhook SOS thành công.");
                }
                if (webhookBody.Code != "00" && sosRequest.PaymentStatus == "Pending")
                {
                    sosRequest.PaymentStatus = "Failed";
                    await _db.SaveChangesAsync(ct);
                }
                return (true, "Đã nhận webhook SOS.");
            }

            _logger.LogWarning("Không tìm thấy Payment với TransactionCode = {OrderCode}", orderCodeStr);
            return (true, "Đã nhận webhook nhưng không tìm thấy mã đơn nội bộ");
        }

        // Idempotency: khoản đã ghi nhận (kể cả đã hoàn) thì bỏ qua, không xử lý trùng
        var unsettledPayments = matchingPayments.Where(p => !IsSettled(p.Status)).ToList();
        if (unsettledPayments.Count == 0)
        {
            return (true, "Giao dịch đã được ghi nhận thành công trước đó.");
        }

        if (webhookBody.Code == "00") // Thanh toán thành công
        {
            using var tx = await _db.Database.BeginTransactionAsync(ct);
            var notificationsPending = new List<(Payment P, PaidOutcome Outcome)>();
            foreach (var p in unsettledPayments)
            {
                p.Status = "Success";
                p.PaidAt = DateTime.UtcNow;
                p.CallbackReceivedAt = DateTime.UtcNow;
                p.GatewayTransactionId = verifiedData.Reference;
                p.GatewayResponseCode = webhookBody.Code;

                notificationsPending.Add((p, await ApplyPaidPaymentAsync(p, p.Booking, ct)));
            }

            await _db.SaveChangesAsync(ct);
            await tx.CommitAsync(ct);

            foreach (var (p, outcome) in notificationsPending)
                await NotifyPaymentSettledAsync(p, p.Booking, outcome, verifiedData.OrderCode.ToString(), ct);
        }
        else
        {
            foreach (var p in unsettledPayments.Where(x => x.Status == "Pending"))
            {
                p.Status = "Failed";
                p.GatewayResponseCode = webhookBody.Code;
                p.CallbackReceivedAt = DateTime.UtcNow;
            }
            await _db.SaveChangesAsync(ct);
        }

        return (true, "Xử lý webhook thành công.");
    }

    public async Task<PaymentStatusDto?> GetPaymentByBookingIdAsync(int bookingId, int userId, CancellationToken ct = default)
    {
        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);
        if (booking == null || (booking.StudentId != userId && booking.TutorId != userId))
            return null;

        var successOrRefunded = await _db.Payments
            .Where(p => p.BookingId == bookingId && (p.Status == "Success" || p.Status == "Refunded" || p.Status == "PartiallyRefunded"))
            .OrderByDescending(p => p.PaidAt ?? p.CreatedAt)
            .FirstOrDefaultAsync(ct);

        var payment = successOrRefunded ?? await _db.Payments
            .Where(p => p.BookingId == bookingId)
            .OrderByDescending(p => p.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (payment == null)
            return null;

        // Tự động kiểm tra trực tiếp từ PayOS nếu payment vẫn đang ở trạng thái Pending
        if (payment.Status == "Pending" && long.TryParse(payment.TransactionCode, out var orderCode))
        {
            try
            {
                var orderCodeStr = payment.TransactionCode!;
                var siblingPayments = await _db.Payments
                    .Include(p => p.Booking)
                    .Where(p => p.TransactionCode == orderCodeStr && p.Status == "Pending")
                    .ToListAsync(ct);
                var expectedTotal = siblingPayments.Sum(p => p.Amount);
                var payOsInfo = await _payOS.PaymentRequests.GetAsync(orderCode);
                if (payOsInfo != null && (payOsInfo.Status == PaymentLinkStatus.Paid || payOsInfo.AmountPaid >= expectedTotal))
                {
                    _logger.LogInformation("Khớp lệnh tự động từ PayOS thành công cho booking #{BookingId}, orderCode={OrderCode}", bookingId, orderCode);
                    var notificationsPending = new List<(Payment P, PaidOutcome Outcome)>();
                    foreach (var sp in siblingPayments)
                    {
                        sp.Status = "Success";
                        sp.PaidAt = DateTime.UtcNow;
                        sp.CallbackReceivedAt = DateTime.UtcNow;
                        notificationsPending.Add((sp, await ApplyPaidPaymentAsync(sp, sp.Booking, ct)));
                    }
                    await _db.SaveChangesAsync(ct);

                    foreach (var (sp, outcome) in notificationsPending)
                        await NotifyPaymentSettledAsync(sp, sp.Booking, outcome, orderCode.ToString(), ct);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Không thể kiểm tra PayOS cho orderCode {OrderCode}: {Message}", orderCode, ex.Message);
            }
        }

        return new PaymentStatusDto
        {
            PaymentId = payment.PaymentId,
            BookingId = payment.BookingId,
            TransactionCode = payment.TransactionCode,
            Status = payment.Status,
            Amount = payment.Amount,
            PaymentMethod = payment.PaymentMethod,
            PaidAt = payment.PaidAt,
            CreatedAt = payment.CreatedAt
        };
    }

    private sealed record PaidOutcome(int? SosSessionId, bool Refunded);

    private static bool IsSettled(string? status) =>
        status is "Success" or "Refunded" or "PartiallyRefunded";

    private static bool IsSosBooking(Booking booking) =>
        booking.Location != null && booking.Location.StartsWith("SOS:", StringComparison.Ordinal);

    /// <summary>
    /// Xử lý một khoản tiền vừa về. Nếu buổi học đã hủy, hoặc đã được trả bằng giao dịch khác,
    /// thì tạo khoản hoàn 100% thay vì giữ tiền của học viên.
    /// </summary>
    private async Task<PaidOutcome> ApplyPaidPaymentAsync(Payment payment, Booking? booking, CancellationToken ct)
    {
        if (booking != null && !IsSosBooking(booking))
        {
            var closed = booking.Status is "Cancelled" or "Rejected" or "Excused";
            var paidTwice = !closed && await _db.Payments.AnyAsync(p =>
                p.BookingId == booking.BookingId &&
                p.PaymentId != payment.PaymentId &&
                p.Status == "Success", ct);
            if (closed || paidTwice)
            {
                _db.Refunds.Add(RefundFactory.Create(payment, payment.Amount, 100m, closed
                    ? "Tiền về sau khi buổi học đã hủy"
                    : "Buổi học đã được thanh toán bằng giao dịch khác"));
                return new PaidOutcome(null, true);
            }
        }

        return new PaidOutcome(await ApplyPaidBookingUpdateAsync(booking, ct), false);
    }

    private async Task NotifyPaymentSettledAsync(
        Payment payment, Booking? booking, PaidOutcome outcome, string? orderCode, CancellationToken ct)
    {
        if (!outcome.Refunded)
        {
            await NotifyPaymentSucceededAsync(payment, booking, outcome.SosSessionId, orderCode, ct);
            return;
        }

        await _notifications.NotifyAsync(
            payment.PayerUserId,
            "PaymentRefundPending",
            "Đã nhận tiền nhưng không thể xác nhận buổi học",
            $"Hệ thống nhận {payment.Amount:N0} ₫ cho buổi học #{payment.BookingId}, nhưng buổi này đã hủy hoặc đã được thanh toán. Khoản tiền đang chờ hoàn 100%. Hãy kiểm tra tài khoản ngân hàng nhận tiền trong hồ sơ của bạn.",
            "Booking",
            payment.BookingId,
            ct);
        await _notifications.NotifyAdminsAsync(
            "RefundPending",
            "Có khoản tiền cần hoàn cho học viên",
            $"Nhận {payment.Amount:N0} ₫ cho buổi học #{payment.BookingId} khi buổi đã hủy hoặc đã được thanh toán. Cần hoàn 100%.",
            "Booking",
            payment.BookingId,
            ct);
    }

    private async Task<int?> ApplyPaidBookingUpdateAsync(Booking? booking, CancellationToken ct)
    {
        var sosSessionId = await MarkSosPaidAsync(booking, ct);
        if (sosSessionId == null && booking != null && booking.Status == "Pending")
        {
            booking.Status = "Confirmed";
            booking.ConfirmedAt ??= DateTime.UtcNow;
            if (booking.SlotId is int slotId)
            {
                var slot = await _db.AvailabilitySlots.FirstOrDefaultAsync(s => s.SlotId == slotId, ct);
                if (slot is { IsRecurring: false })
                {
                    var isGroupBooking = booking.TeachingMode != null &&
                        booking.TeachingMode.Contains("GROUP", StringComparison.OrdinalIgnoreCase);
                    if (!isGroupBooking)
                    {
                        slot.IsBooked = true;
                    }
                    else
                    {
                        var groupCount = await _db.Bookings
                            .Where(b => b.TutorId == booking.TutorId &&
                                b.ScheduledDate == booking.ScheduledDate &&
                                b.Status != "Cancelled" &&
                                b.Status != "Rejected" &&
                                b.Status != "Excused" &&
                                b.StartTime < booking.EndTime &&
                                b.EndTime > booking.StartTime &&
                                b.TeachingMode != null &&
                                b.TeachingMode.Contains("GROUP"))
                            .Select(b => b.StudentId)
                            .Distinct()
                            .CountAsync(ct);
                        if (groupCount >= 5)
                            slot.IsBooked = true;
                    }
                }
            }
        }
        return sosSessionId;
    }

    private async Task NotifyPaymentSucceededAsync(
        Payment payment, Booking? booking, int? sosSessionId, string? orderCode, CancellationToken ct)
    {
        if (booking == null) return;

        if (sosSessionId != null)
        {
            await _notifications.NotifyAsync(
                payment.PayerUserId,
                "SosPaid",
                "Đã thanh toán SOS",
                $"Đã nhận {payment.Amount:N0} ₫ cho phiên cứu viện. Bạn có thể đánh giá gia sư.",
                "SosSession",
                sosSessionId,
                ct);
            await _notifications.NotifyAsync(
                booking.TutorId,
                "SosPaid",
                "Học viên đã thanh toán phí SOS",
                $"Học viên đã thanh toán {payment.Amount:N0} ₫ cho phiên cứu viện.",
                "SosSession",
                sosSessionId,
                ct);
        }
        else
        {
            string? createdMeetUrl = booking.MeetingUrl;
            if (booking.Status == "Confirmed" && _googleMeet != null)
            {
                var meetRes = await _googleMeet.EnsureBookingMeetingAsync(booking.BookingId, ct);
                if (meetRes.Ok && !string.IsNullOrWhiteSpace(meetRes.MeetingUrl))
                    createdMeetUrl = meetRes.MeetingUrl;
            }
            var meetSuffix = !string.IsNullOrWhiteSpace(createdMeetUrl)
                ? $" Phòng Google Meet: {createdMeetUrl}"
                : string.Empty;
            await _notifications.NotifyAsync(
                payment.PayerUserId,
                "PaymentSuccess",
                "Thanh toán & xác nhận buổi học thành công!",
                $"Hệ thống đã nhận tạm giữ {payment.Amount:N0} ₫ cho buổi học #{payment.BookingId}. Buổi học đã được xác nhận tự động.{meetSuffix}",
                "Booking",
                payment.BookingId,
                ct);

            await _notifications.NotifyAsync(
                booking.TutorId,
                "BookingConfirmed",
                "Học viên đã thanh toán — Buổi học đã xác nhận",
                $"Học viên đã hoàn tất thanh toán tạm giữ {payment.Amount:N0} ₫ cho buổi học #{payment.BookingId} ngày {booking.ScheduledDate:dd/MM/yyyy} ({booking.StartTime:HH\\:mm}–{booking.EndTime:HH\\:mm}). Buổi học đã được xác nhận.{meetSuffix}",
                "Booking",
                payment.BookingId,
                ct);
        }

        await _hub.Clients.User(payment.PayerUserId.ToString()).SendAsync("PaymentSucceeded", new
        {
            bookingId = payment.BookingId,
            sessionId = sosSessionId,
            amount = payment.Amount,
            orderCode
        }, ct);
    }

    private async Task<int?> MarkSosPaidAsync(Booking? booking, CancellationToken ct)
    {
        if (booking?.Location == null || !IsSosBooking(booking))
            return null;
        booking.Status = "Completed";
        booking.CompletedAt ??= DateTime.UtcNow;
        var session = await _db.SosSessions.FirstOrDefaultAsync(s => s.BookingId == booking.BookingId, ct);
        if (session == null && int.TryParse(booking.Location["SOS:".Length..], out var sessionId))
            session = await _db.SosSessions.FirstOrDefaultAsync(s => s.SessionId == sessionId, ct);
        if (session == null) return null;
        session.BookingId ??= booking.BookingId;
        return session.SessionId;
    }

    public async Task<RefundPreviewDto?> GetRefundPreviewAsync(int bookingId, int userId, CancellationToken ct = default)
    {
        var booking = await _db.Bookings
            .Include(b => b.Tutor)
                .ThenInclude(t => t.CancellationPolicies)
                    .ThenInclude(cp => cp.RefundRules)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);

        if (booking == null || (booking.StudentId != userId && booking.TutorId != userId))
            return null;

        var isTutor = booking.TutorId == userId;
        var startDateTime = booking.ScheduledDate.ToDateTime(booking.StartTime);
        var hoursRemaining = (startDateTime - DateTime.Now).TotalHours;

        var policy = booking.Tutor?.CancellationPolicies?.FirstOrDefault();
        decimal refundPercentage;
        string policyType;
        string description;

        if (isTutor)
        {
            refundPercentage = 100m;
            policyType = "Gia sư hủy buổi học (Hoàn 100%)";
            description = "Gia sư hủy buổi học: Hệ thống sẽ hoàn trả 100% số tiền học viên đã thanh toán. "
                + "Học phí các buổi khác trong cùng kỳ tháng, kể cả buổi đã dạy, sẽ bị đóng băng trong ký quỹ cho tới khi Admin đối soát.";
        }
        else if (booking.Status is "Pending" or "AwaitingTutor")
        {
            refundPercentage = 100m;
            policyType = "Đơn chưa xác nhận (Hoàn 100%)";
            description = "Buổi học đang chờ xác nhận/thanh toán. Bạn được hoàn/hủy 100% ở trạng thái này.";
        }
        else
        {
            policyType = policy?.PolicyType ?? "Chính sách hủy chuẩn";
            description = "Chính sách hủy buổi học: Hủy trước 24h hoàn 100%, trước 12–24h hoàn 50%, trong vòng 12h trước buổi học hoàn 20%.";
            if (hoursRemaining >= 24) refundPercentage = 100m;
            else if (hoursRemaining >= 12) refundPercentage = 50m;
            else refundPercentage = 20m;
        }

        var paidAmount = await _db.Payments
            .Where(p => p.BookingId == booking.BookingId && (p.Status == "Success" || p.Status == "Refunded" || p.Status == "PartiallyRefunded"))
            .Select(p => (decimal?)p.Amount)
            .FirstOrDefaultAsync(ct);
        var refundBase = paidAmount ?? booking.Price;
        var refundAmount = Math.Round(refundBase * (refundPercentage / 100m), 0);

        return new RefundPreviewDto
        {
            BookingId = booking.BookingId,
            OriginalPrice = refundBase,
            HoursRemaining = Math.Round(hoursRemaining, 1),
            RefundPercentage = refundPercentage,
            RefundAmount = refundAmount,
            PolicyType = policyType,
            Description = description
        };
    }

    public async Task<(bool Success, int StatusCode, string Message, int CancelledCount)> CancelMonthBookingsAsync(
        int userId,
        IReadOnlyList<int> bookingIds,
        string? reason,
        CancellationToken ct = default)
    {
        var distinctIds = bookingIds?.Where(id => id > 0).Distinct().ToList() ?? new List<int>();
        if (distinctIds.Count == 0)
            return (false, StatusCodes.Status400BadRequest, "Không có buổi học nào trong tháng để hủy.", 0);

        int cancelled = 0;
        string? lastError = null;
        foreach (var id in distinctIds)
        {
            var res = await CancelAndRefundBookingAsync(id, userId, reason, ct);
            if (res.Success)
                cancelled++;
            else
                lastError = res.Message;
        }

        if (cancelled == 0)
            return (false, StatusCodes.Status400BadRequest, lastError ?? "Không thể hủy các buổi học trong tháng này.", 0);

        return (true, StatusCodes.Status200OK, $"Đã hủy cả tháng ({cancelled} buổi học).", cancelled);
    }

    public async Task<(bool Success, int StatusCode, string Message)> CancelAndRefundBookingAsync(
        int bookingId,
        int userId,
        string? reason,
        CancellationToken ct = default)
    {
        var booking = await _db.Bookings
            .Include(b => b.Slot)
            .Include(b => b.Payments)
            .FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);

        if (booking == null)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy buổi học.");

        var isStudent = booking.StudentId == userId;
        var isTutor = booking.TutorId == userId;
        if (!isStudent && !isTutor)
            return (false, StatusCodes.Status403Forbidden, "Bạn không có quyền hủy buổi học này.");

        if (booking.Status == "Cancelled")
            return (false, StatusCodes.Status400BadRequest, "Buổi học này đã được hủy trước đó.");

        if (booking.Status == "Completed")
            return (false, StatusCodes.Status400BadRequest, "Buổi học đã hoàn thành, không thể hủy.");

        if (booking.Location != null && booking.Location.StartsWith("SOS:", StringComparison.Ordinal))
            return (false, StatusCodes.Status400BadRequest, "Phiên SOS đang diễn ra không thể hủy theo lịch học thường.");

        var preview = await GetRefundPreviewAsync(bookingId, userId, ct);
        if (preview == null)
            return (false, StatusCodes.Status400BadRequest, "Không thể tính toán chính sách hoàn tiền.");

        using var tx = await _db.Database.BeginTransactionAsync(ct);

        booking.Status = "Cancelled";
        booking.CancelledBy = userId;
        booking.CancelledAt = DateTime.UtcNow;
        booking.CancellationReason = string.IsNullOrWhiteSpace(reason)
            ? (isTutor ? "Gia sư chủ động hủy buổi học" : "Học viên chủ động hủy")
            : reason.Trim();
        booking.EscrowDisputeFrozen = isTutor;

        // Giải phóng slot nếu slot riêng lẻ
        if (booking.Slot != null && !booking.Slot.IsRecurring)
        {
            booking.Slot.IsBooked = false;
        }

        // Tìm payment thành công nếu có
        var successPayment = booking.Payments.FirstOrDefault(p => p.Status == "Success");
        if (successPayment != null)
        {
            _db.Refunds.Add(RefundFactory.Create(
                successPayment, preview.RefundAmount, preview.RefundPercentage, booking.CancellationReason));
        }
        else
        {
            foreach (var pending in booking.Payments.Where(p => p.Status == "Pending"))
                pending.Status = "Cancelled";
        }

        await _db.SaveChangesAsync(ct);
        await tx.CommitAsync(ct);

        if (_googleMeet != null)
            await _googleMeet.DeleteEventAsync(booking.GoogleEventId, ct);

        if (isTutor)
        {
            var studentMsg = successPayment != null
                ? $"Gia sư đã hủy buổi học #{booking.BookingId}. Số tiền {preview.RefundAmount:N0} ₫ (100%) sẽ được hoàn trả cho bạn. Lý do: {booking.CancellationReason}"
                : $"Gia sư đã hủy buổi học #{booking.BookingId}. Lý do: {booking.CancellationReason}";
            await _notifications.NotifyAsync(
                booking.StudentId,
                "BookingCancelled",
                "Gia sư đã hủy buổi học",
                studentMsg,
                "Booking",
                booking.BookingId,
                ct);

            var frozenAmount = await NotifyCycleFrozenAsync(booking, ct);
            return (true, StatusCodes.Status200OK, (successPayment != null
                ? $"Đã hủy buổi học. Học viên được hoàn 100% ({preview.RefundAmount:N0} ₫)."
                : "Đã hủy buổi học thành công.")
                + (frozenAmount > 0 ? $" {frozenAmount:N0} ₫ học phí của kỳ tháng này bị đóng băng chờ Admin đối soát." : ""));
        }

        // Thông báo cho gia sư khi học viên hủy
        await _notifications.NotifyAsync(
            booking.TutorId,
            "BookingCancelled",
            "Buổi học đã bị hủy",
            $"Học viên đã hủy buổi học #{booking.BookingId}. Lý do: {booking.CancellationReason}",
            "Booking",
            booking.BookingId,
            ct);

        var message = successPayment != null
            ? $"Hủy buổi học thành công. Bạn được hoàn {preview.RefundPercentage}% ({preview.RefundAmount:N0} ₫)."
            : "Đã hủy buổi học. Bạn chưa chuyển khoản nên không phát sinh khoản hoàn.";

        return (true, StatusCodes.Status200OK, message);
    }

    /// <summary>Báo Admin đối soát khi gia sư hủy buổi làm đóng băng tiền của kỳ. Trả về số tiền bị đóng băng.</summary>
    private async Task<decimal> NotifyCycleFrozenAsync(Booking booking, CancellationToken ct)
    {
        var cycle = await MonthlyEscrow.FindCycleAsync(_db, booking.BookingId, ct);
        var frozenAmount = cycle is { IsFrozen: true } ? MonthlyEscrow.TutorShareOf(cycle) : 0m;
        if (frozenAmount <= 0)
            return 0m;

        // Hủy nhiều buổi trong cùng kỳ thì chỉ báo Admin một lần cho tới khi đối soát xong.
        var unsettled = cycle!.TutorCancellations.Select(b => (int?)b.BookingId).ToList();
        if (!await _db.Notifications.AnyAsync(n => n.Type == "EscrowCycleFrozen" && unsettled.Contains(n.RelatedEntityId), ct))
        {
            await _notifications.NotifyAdminsAsync(
                "EscrowCycleFrozen",
                "Kỳ học bị đóng băng chờ đối soát",
                $"Gia sư #{booking.TutorId} hủy buổi #{booking.BookingId} giữa kỳ tháng (đã dạy {cycle.CompletedSessions} buổi). {frozenAmount:N0} ₫ đang bị đóng băng. Lý do hủy: {booking.CancellationReason}",
                "EscrowCycle",
                booking.BookingId,
                ct);
        }
        return frozenAmount;
    }

    public async Task<string> ConfirmWebhookAsync(string webhookUrl)
    {
        var res = await _payOS.Webhooks.ConfirmAsync(webhookUrl);
        return res?.WebhookUrl ?? webhookUrl;
    }

    /// <summary>Chỉ dùng khi phát triển: cần môi trường Development và Payment:AllowSimulation = true.</summary>
    private bool IsSimulationAllowed =>
        _env?.IsDevelopment() == true &&
        bool.TryParse(_config?["Payment:AllowSimulation"], out var allowed) && allowed;

    public async Task<(bool Success, int StatusCode, string Message)> SimulateSuccessAsync(int bookingId, int userId, CancellationToken ct = default)
    {
        if (!IsSimulationAllowed)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy.");

        var booking = await _db.Bookings.FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);
        if (booking == null || (booking.StudentId != userId && booking.TutorId != userId))
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy buổi học.");

        if (booking.Status == "AwaitingTutor")
            return (false, StatusCodes.Status400BadRequest, "Yêu cầu đặt lịch đang chờ gia sư xác nhận, chưa thể thanh toán.");

        var payment = await _db.Payments
            .Where(p => p.BookingId == bookingId)
            .OrderByDescending(p => p.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (payment == null)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy thông tin thanh toán.");
        if (IsSettled(payment.Status))
            return (true, StatusCodes.Status200OK, "Giao dịch đã được ghi nhận trước đó.");

        var orderCodeStr = payment.TransactionCode;
        var siblingPayments = !string.IsNullOrWhiteSpace(orderCodeStr)
            ? await _db.Payments.Include(p => p.Booking).Where(p => p.TransactionCode == orderCodeStr && p.Status == "Pending").ToListAsync(ct)
            : new List<Payment> { payment };
        if (siblingPayments.Count == 0)
            siblingPayments.Add(payment);

        var notificationsPending = new List<(Payment P, PaidOutcome Outcome)>();
        foreach (var sp in siblingPayments)
        {
            sp.Status = "Success";
            sp.PaidAt = DateTime.UtcNow;
            sp.CallbackReceivedAt = DateTime.UtcNow;
            sp.GatewayResponseCode = "00";
            notificationsPending.Add((sp, await ApplyPaidPaymentAsync(sp, sp.Booking ?? booking, ct)));
        }

        await _db.SaveChangesAsync(ct);

        foreach (var (sp, outcome) in notificationsPending)
            await NotifyPaymentSettledAsync(sp, sp.Booking ?? booking, outcome, sp.TransactionCode, ct);

        return (true, StatusCodes.Status200OK, "Thanh toán thành công!");
    }

    /// <summary>Lịch sử thanh toán hợp nhất: học phí, lệnh rút ví của gia sư và tiền hoàn cho học viên.</summary>
    public async Task<List<UserPaymentHistoryDto>> GetMyPaymentsAsync(int userId, CancellationToken ct = default)
    {
        var payments = await _db.Payments
            .AsNoTracking()
            .Include(p => p.Booking)
                .ThenInclude(b => b.Subject)
            .Include(p => p.Booking)
                .ThenInclude(b => b.Tutor)
                    .ThenInclude(t => t.Tutor)
            .Where(p => p.PayerUserId == userId || p.Booking.TutorId == userId)
            .ToListAsync(ct);

        var withdrawals = await _db.TutorWithdrawalRequests
            .AsNoTracking()
            .Where(w => w.TutorId == userId)
            .ToListAsync(ct);

        var refunds = await _db.Refunds
            .AsNoTracking()
            .Include(r => r.Booking).ThenInclude(b => b.Subject)
            .Include(r => r.Booking).ThenInclude(b => b.Tutor).ThenInclude(t => t.Tutor)
            .Where(r => r.Amount > 0 && (r.Booking.StudentId == userId || r.Payment.PayerUserId == userId))
            .ToListAsync(ct);

        var sosRefunds = await _db.SosRequests
            .AsNoTracking()
            .Include(r => r.Subject)
            .Where(r => r.StudentId == userId && r.PaymentStatus == "Refunded" && r.FeeAmount > 0)
            .ToListAsync(ct);

        var history = payments.Select(p => new UserPaymentHistoryDto
        {
            Kind = "Payment",
            Id = p.PaymentId,
            BookingId = p.BookingId,
            SubjectName = p.Booking?.Subject?.SubjectName ?? "Môn học",
            TutorName = p.Booking?.Tutor?.Tutor?.FullName ?? "Gia sư",
            Amount = p.Amount,
            Status = p.Status,
            PaymentMethod = p.PaymentMethod,
            TransactionCode = p.TransactionCode,
            CreatedAt = AsUtc(p.CreatedAt),
            PaidAt = AsUtc(p.PaidAt),
            ScheduledDate = p.Booking?.ScheduledDate,
            StartTime = p.Booking?.StartTime
        })
        .Concat(withdrawals.Select(w => new UserPaymentHistoryDto
        {
            Kind = "Withdrawal",
            Id = w.WithdrawalId,
            Amount = w.Amount,
            Status = w.Status,
            PaymentMethod = w.DisbursementMode == "Manual" ? "Chuyển khoản" : "Napas 247",
            TransactionCode = w.BankReferenceId,
            CreatedAt = AsUtc(w.CreatedAt),
            ProcessedAt = AsUtc(w.ProcessedAt),
            Withdrawal = TutorWithdrawalDto.ForTutor(w)
        }))
        .Concat(refunds.Select(r => new UserPaymentHistoryDto
        {
            Kind = "BookingRefund",
            Id = r.RefundId,
            BookingId = r.BookingId,
            SubjectName = r.Booking.Subject?.SubjectName ?? "Môn học",
            TutorName = r.Booking.Tutor?.Tutor?.FullName ?? "Gia sư",
            Amount = r.Amount,
            // Chỉ AdminConfirmedAt chứng minh tiền hoàn đã được chuyển.
            Status = r.AdminConfirmedAt == null ? "Pending" : "Processed",
            PaymentMethod = "Chuyển khoản",
            CreatedAt = AsUtc(r.CreatedAt),
            ProcessedAt = AsUtc(r.AdminConfirmedAt),
            ScheduledDate = r.Booking.ScheduledDate,
            StartTime = r.Booking.StartTime,
            RefundPercent = r.RefundPercent,
            Reason = r.Reason
        }))
        .Concat(sosRefunds.Select(r => new UserPaymentHistoryDto
        {
            Kind = "SosRefund",
            Id = r.RequestId,
            SubjectName = r.Subject?.SubjectName ?? "Môn học",
            Amount = r.FeeAmount,
            Status = r.RefundConfirmedAt == null ? "Pending" : "Processed",
            PaymentMethod = "Chuyển khoản",
            CreatedAt = AsUtc(r.CreatedAt),
            PaidAt = AsUtc(r.PaidAt),
            ProcessedAt = AsUtc(r.RefundConfirmedAt),
            RefundPercent = 100m,
            Reason = r.Status == "Expired" ? "Hết 30 phút không có gia sư nhận" : "Đã hủy yêu cầu SOS"
        }));

        return history.OrderByDescending(x => x.CreatedAt).ToList();
    }

    // DB lưu UTC nhưng EF đọc lên không kèm Kind; gắn lại để JSON có hậu tố Z.
    private static DateTime AsUtc(DateTime value) => DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private static DateTime? AsUtc(DateTime? value) => value.HasValue ? AsUtc(value.Value) : null;

    public async Task<UserBankAccountDto?> GetUserBankAccountAsync(int userId, CancellationToken ct = default)
    {
        var account = await _db.UserBankAccounts
            .Where(b => b.UserId == userId)
            .OrderByDescending(b => b.IsDefault)
            .ThenByDescending(b => b.CreatedAt)
            .FirstOrDefaultAsync(ct);

        if (account == null) return null;

        return new UserBankAccountDto
        {
            Id = account.Id,
            UserId = account.UserId,
            BankCode = account.BankCode,
            BankName = account.BankName,
            AccountNumber = account.AccountNumber,
            AccountHolderName = account.AccountHolderName,
            QrCodeUrl = account.QrCodeUrl,
            IsDefault = account.IsDefault,
            CreatedAt = account.CreatedAt
        };
    }

    public async Task<(bool Success, int StatusCode, string Message, UserBankAccountDto? Data)> SaveUserBankAccountAsync(
        int userId,
        SaveUserBankAccountRequest request,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(request.BankCode))
            return (false, StatusCodes.Status400BadRequest, "Vui lòng chọn ngân hàng.", null);

        if (string.IsNullOrWhiteSpace(request.AccountNumber))
            return (false, StatusCodes.Status400BadRequest, "Vui lòng nhập số tài khoản ngân hàng.", null);

        if (string.IsNullOrWhiteSpace(request.AccountHolderName))
            return (false, StatusCodes.Status400BadRequest, "Vui lòng nhập tên chủ tài khoản.", null);

        var cleanAccNum = request.AccountNumber.Trim().Replace(" ", "").Replace("-", "");
        var cleanHolder = request.AccountHolderName.Trim().ToUpper();
        var cleanBankCode = request.BankCode.Trim().ToUpper();

        // Tự động sinh link mã VietQR chuẩn nếu không tải ảnh riêng
        var qrUrl = request.QrCodeUrl;
        if (string.IsNullOrWhiteSpace(qrUrl))
        {
            qrUrl = $"https://img.vietqr.io/image/{cleanBankCode}-{cleanAccNum}-compact2.png?accountName={Uri.EscapeDataString(cleanHolder)}";
        }

        var existing = await _db.UserBankAccounts
            .FirstOrDefaultAsync(b => b.UserId == userId, ct);

        if (existing != null)
        {
            existing.BankCode = cleanBankCode;
            existing.BankName = string.IsNullOrWhiteSpace(request.BankName) ? cleanBankCode : request.BankName.Trim();
            existing.AccountNumber = cleanAccNum;
            existing.AccountHolderName = cleanHolder;
            existing.QrCodeUrl = qrUrl;
            existing.IsDefault = request.IsDefault;
            existing.UpdatedAt = DateTime.UtcNow;
        }
        else
        {
            existing = new UserBankAccount
            {
                UserId = userId,
                BankCode = cleanBankCode,
                BankName = string.IsNullOrWhiteSpace(request.BankName) ? cleanBankCode : request.BankName.Trim(),
                AccountNumber = cleanAccNum,
                AccountHolderName = cleanHolder,
                QrCodeUrl = qrUrl,
                IsDefault = request.IsDefault,
                CreatedAt = DateTime.UtcNow
            };
            _db.UserBankAccounts.Add(existing);
        }

        await _db.SaveChangesAsync(ct);

        var dto = new UserBankAccountDto
        {
            Id = existing.Id,
            UserId = existing.UserId,
            BankCode = existing.BankCode,
            BankName = existing.BankName,
            AccountNumber = existing.AccountNumber,
            AccountHolderName = existing.AccountHolderName,
            QrCodeUrl = existing.QrCodeUrl,
            IsDefault = existing.IsDefault,
            CreatedAt = existing.CreatedAt
        };

        return (true, StatusCodes.Status200OK, "Lưu thông tin tài khoản ngân hàng và tạo mã VietQR thành công.", dto);
    }

    public async Task<(bool Success, int StatusCode, string Message, string? Url)> UploadQrImageAsync(
        int userId,
        IFormFile? file,
        CancellationToken ct = default)
    {
        if (file == null || file.Length == 0)
            return (false, StatusCodes.Status400BadRequest, "Vui lòng chọn tệp ảnh mã QR.", null);

        if (file.Length > 10 * 1024 * 1024)
            return (false, StatusCodes.Status400BadRequest, "Dung lượng ảnh tối đa 10MB.", null);

        var ext = Path.GetExtension(file.FileName);
        if (string.IsNullOrEmpty(ext) || !AllowedQrExt.Contains(ext))
            return (false, StatusCodes.Status400BadRequest, "Chỉ chấp nhận định dạng ảnh JPG, PNG, WEBP.", null);

        var safeName = $"qr_{userId}_{DateTime.UtcNow.Ticks}{ext.ToLowerInvariant()}";
        if (_storage == null)
            return (false, StatusCodes.Status500InternalServerError, "Dịch vụ lưu trữ chưa sẵn sàng.", null);
        var uploadedUrl = await _storage.UploadFormFileAsync(file, $"qr/{userId}", safeName, ct);
        return (true, StatusCodes.Status200OK, "Tải ảnh mã QR thành công.", uploadedUrl);
    }

    private static (bool Ok, string Message, long Amount) ResolvePayableAmount(decimal price, string? couponCode)
    {
        var baseAmount = (long)Math.Round(price, 0);
        if (baseAmount <= 0) baseAmount = 10000;

        var code = (couponCode ?? string.Empty).Trim().ToUpperInvariant();
        long discount = 0;
        if (string.IsNullOrEmpty(code))
        {
            discount = 0;
        }
        else if (code == "TSG50K")
        {
            discount = 50000;
        }
        else if (code == "TSGNEW" || code == "HOCVIENMOI")
        {
            discount = (long)Math.Round(price * 0.1m, 0);
        }
        else
        {
            return (false, "Mã ưu đãi không hợp lệ.", 0);
        }

        var amount = baseAmount - discount;
        if (amount < 10000)
            return (false, "Số tiền sau giảm giá thấp hơn mức tối thiểu 10.000 ₫.", 0);

        return (true, string.Empty, amount);
    }

    private static string? TrimTo(string? value, int max)
    {
        if (string.IsNullOrEmpty(value) || value.Length <= max) return value;
        return value.Substring(0, max);
    }
}
