using System.Data;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using PayOS;
using PayOS.Models.V2.PaymentRequests;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Hubs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public sealed class SosService
{
    private static readonly HashSet<string> AllowedExtensions = new(StringComparer.OrdinalIgnoreCase)
    {
        ".jpg", ".jpeg", ".png", ".webp"
    };

    private readonly TutorPlatformDbContext _db;
    private readonly IHubContext<AppHub> _hub;
    private readonly NotificationService _notifications;
    private readonly CloudinaryStorageService _storage;
    private readonly ILogger<SosService> _logger;
    private readonly PayOSClient? _payOS;
    private readonly IConfiguration? _config;

    public SosService(
        TutorPlatformDbContext db,
        IHubContext<AppHub> hub,
        NotificationService notifications,
        CloudinaryStorageService storage,
        ILogger<SosService> logger,
        PayOSClient? payOS = null,
        IConfiguration? config = null)
    {
        _db = db;
        _hub = hub;
        _notifications = notifications;
        _storage = storage;
        _logger = logger;
        _payOS = payOS;
        _config = config;
    }

    public async Task<SosRequestDto> CreateRequestAsync(
        int studentId,
        CreateSosRequestDto dto,
        IFormFile image,
        CancellationToken cancellationToken)
    {
        if (image is null || image.Length == 0)
            throw new InvalidOperationException("Ảnh bài tập là bắt buộc.");
        if (image.Length > 8 * 1024 * 1024)
            throw new InvalidOperationException("Ảnh không được vượt quá 8 MB.");
        if (!AllowedExtensions.Contains(Path.GetExtension(image.FileName)))
            throw new InvalidOperationException("Định dạng ảnh không được hỗ trợ.");
        if (!IsSupportedImage(await ReadHeaderAsync(image, cancellationToken)))
            throw new InvalidOperationException("Nội dung tệp không phải là ảnh hợp lệ.");

        var subject = await _db.Subjects
            .AsNoTracking()
            .FirstOrDefaultAsync(s => s.SubjectId == dto.SubjectId && s.IsActive, cancellationToken)
            ?? throw new KeyNotFoundException("Môn học không tồn tại hoặc đã bị khóa.");

        var fee = await GetSettingDecimalAsync("SosFeeAmount", cancellationToken);
        var now = DateTime.UtcNow;
        var relativePath = await SaveImageAsync(image, cancellationToken);
        var requiresPayment = fee > 0m;

        var request = new SosRequest
        {
            StudentId = studentId,
            SubjectId = dto.SubjectId,
            TopicId = dto.TopicId,
            ImageUrl = relativePath,
            QuestionNote = string.IsNullOrWhiteSpace(dto.QuestionNote) ? null : dto.QuestionNote.Trim(),
            FeeAmount = fee,
            Status = requiresPayment ? "AwaitingPayment" : "Open",
            PaymentStatus = requiresPayment ? "Pending" : "Paid",
            PaidAt = requiresPayment ? null : now,
            CreatedAt = now,
            ExpiresAt = requiresPayment ? now.AddMinutes(15) : now.AddMinutes(10)
        };

        await using var transaction = await _db.Database.BeginTransactionAsync(cancellationToken);
        try
        {
            _db.SosRequests.Add(request);
            await _db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }
        catch
        {
            await transaction.RollbackAsync(cancellationToken);
            TryDelete(relativePath);
            throw;
        }

        if (requiresPayment)
        {
            if (_payOS == null)
            {
                request.Status = "Cancelled";
                request.PaymentStatus = "Failed";
                await _db.SaveChangesAsync(cancellationToken);
                throw new InvalidOperationException("Cổng thanh toán PayOS chưa được cấu hình.");
            }

            long amountInt = Math.Max(10000L, (long)Math.Round(fee, 0));
            long orderCode = long.Parse($"8{now:yyMMddHHmmss}{request.RequestId % 100:D2}");
            var desc = $"TSG SOS {request.RequestId}";
            if (desc.Length > 25) desc = $"SOS {request.RequestId}";

            var returnBase = _config?["PayOS:ReturnUrl"] ?? "http://localhost:5173/payment/result";
            var frontendOrigin = Uri.TryCreate(returnBase, UriKind.Absolute, out var uri)
                ? uri.GetLeftPart(UriPartial.Authority)
                : "http://localhost:5173";

            var itemName = $"Cuu vien SOS {subject.SubjectName}";
            if (itemName.Length > 50) itemName = itemName[..50];

            var paymentReq = new CreatePaymentLinkRequest
            {
                OrderCode = orderCode,
                Amount = amountInt,
                Description = desc,
                Items = new List<PaymentLinkItem>
                {
                    new PaymentLinkItem { Name = itemName, Quantity = 1, Price = amountInt }
                },
                ReturnUrl = $"{frontendOrigin}/sos?requestId={request.RequestId}&paid=1",
                CancelUrl = $"{frontendOrigin}/sos?requestId={request.RequestId}&cancelled=1"
            };

            try
            {
                var payRes = await _payOS.PaymentRequests.CreateAsync(paymentReq);
                var finalDesc = !string.IsNullOrEmpty(payRes.Description) ? payRes.Description : desc;
                var qrImg = !string.IsNullOrEmpty(payRes.Bin) && !string.IsNullOrEmpty(payRes.AccountNumber)
                    ? $"https://img.vietqr.io/image/{payRes.Bin}-{payRes.AccountNumber}-compact2.png?amount={amountInt}&addInfo={Uri.EscapeDataString(finalDesc)}&accountName={Uri.EscapeDataString(payRes.AccountName ?? "")}"
                    : null;

                request.PaymentOrderCode = orderCode.ToString();
                request.PaymentUrl = TrimTo(payRes.CheckoutUrl, 1000);
                request.PaymentQrCode = TrimTo(payRes.QrCode, 1000);
                request.PaymentQrImageUrl = TrimTo(qrImg, 500);
                request.GatewayTransactionId = TrimTo($"{payRes.Bin}|{payRes.AccountNumber}|{payRes.AccountName}|{finalDesc}", 100);
                await _db.SaveChangesAsync(cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Không tạo được link PayOS cho SOS request #{RequestId}", request.RequestId);
                request.Status = "Cancelled";
                request.PaymentStatus = "Failed";
                await _db.SaveChangesAsync(cancellationToken);
                throw new InvalidOperationException("Không tạo được mã thanh toán PayOS cho SOS: " + ex.Message);
            }

            return MapRequest(request, subject.SubjectName);
        }

        await BroadcastPaidRequestAsync(request, subject.SubjectName, cancellationToken);
        return MapRequest(request, subject.SubjectName);
    }

    public async Task<SosRequestDto> CheckRequestPaymentStatusAsync(
        int userId,
        int requestId,
        CancellationToken cancellationToken)
    {
        var request = await _db.SosRequests
            .Include(r => r.Subject)
            .SingleOrDefaultAsync(r => r.RequestId == requestId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy yêu cầu SOS.");

        if (request.StudentId != userId)
            throw new UnauthorizedAccessException();

        if (request.Status == "AwaitingPayment" &&
            request.PaymentStatus == "Pending" &&
            _payOS != null &&
            long.TryParse(request.PaymentOrderCode, out var orderCode))
        {
            try
            {
                var info = await _payOS.PaymentRequests.GetAsync(orderCode);
                if (info != null && (info.Status == PaymentLinkStatus.Paid || info.AmountPaid >= (long)Math.Round(request.FeeAmount, 0)))
                {
                    await MarkRequestPaidAndBroadcastAsync(request.RequestId, null, cancellationToken);
                    request = await _db.SosRequests
                        .AsNoTracking()
                        .Include(r => r.Subject)
                        .SingleAsync(r => r.RequestId == requestId, cancellationToken);
                }
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Không kiểm tra được trạng thái PayOS cho SOS #{RequestId}", requestId);
            }
        }

        var sessionId = await _db.SosSessions.AsNoTracking()
            .Where(s => s.RequestId == request.RequestId)
            .Select(s => (int?)s.SessionId)
            .FirstOrDefaultAsync(cancellationToken);
        return MapRequest(request, request.Subject.SubjectName, sessionId);
    }

    public async Task MarkRequestPaidAndBroadcastAsync(
        int requestId,
        string? gatewayRef,
        CancellationToken cancellationToken)
    {
        var request = await _db.SosRequests
            .Include(r => r.Subject)
            .SingleOrDefaultAsync(r => r.RequestId == requestId, cancellationToken);
        if (request == null || request.PaymentStatus is "Paid" or "Refunded")
            return;
        if (request.Status is "Cancelled" or "Expired")
        {
            await RefundLatePaymentAsync(request, gatewayRef, cancellationToken);
            return;
        }
        if (request.Status is not ("AwaitingPayment" or "Open"))
            return;

        var now = DateTime.UtcNow;
        request.Status = "Open";
        request.PaymentStatus = "Paid";
        request.PaidAt = now;
        request.ExpiresAt = now.AddMinutes(10);
        if (!string.IsNullOrWhiteSpace(gatewayRef))
            request.GatewayTransactionId = TrimTo(gatewayRef, 100);

        await _db.SaveChangesAsync(cancellationToken);

        await BroadcastPaidRequestAsync(request, request.Subject.SubjectName, cancellationToken);

        try
        {
            await _notifications.NotifyAsync(
                request.StudentId,
                "SosRequestPaid",
                "Đã thanh toán phí SOS",
                $"Đã nhận {request.FeeAmount:N0} ₫. Tín hiệu SOS đang được phát tới các gia sư môn {request.Subject.SubjectName}.",
                "SosRequest",
                request.RequestId,
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Unable to notify student for paid SOS request {RequestId}", request.RequestId);
        }

        try
        {
            await _hub.Clients.User(request.StudentId.ToString())
                .SendAsync("SosPaymentSucceeded", new
                {
                    requestId = request.RequestId,
                    status = request.Status,
                    paymentStatus = request.PaymentStatus
                }, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Unable to push SosPaymentSucceeded for SOS request {RequestId}", request.RequestId);
        }
    }

    /// <summary>Tiền về khi yêu cầu SOS đã hủy/hết hạn: đưa vào danh sách chờ hoàn 100% của admin.</summary>
    private async Task RefundLatePaymentAsync(SosRequest request, string? gatewayRef, CancellationToken cancellationToken)
    {
        request.PaymentStatus = "Refunded";
        request.PaidAt = DateTime.UtcNow;
        if (!string.IsNullOrWhiteSpace(gatewayRef))
            request.GatewayTransactionId = TrimTo(gatewayRef, 100);
        await _db.SaveChangesAsync(cancellationToken);

        await _notifications.NotifyAsync(
            request.StudentId,
            "SosRefundPending",
            "Đã nhận tiền SOS nhưng yêu cầu đã đóng",
            $"Hệ thống nhận {request.FeeAmount:N0} ₫ cho yêu cầu SOS #{request.RequestId} sau khi yêu cầu đã hủy hoặc hết hạn. Khoản tiền đang chờ hoàn 100%.",
            "SosRequest",
            request.RequestId,
            cancellationToken);
        await _notifications.NotifyAdminsAsync(
            "SosRefundPending",
            "Có phí SOS cần hoàn cho học viên",
            $"Nhận {request.FeeAmount:N0} ₫ cho yêu cầu SOS #{request.RequestId} sau khi yêu cầu đã đóng. Cần hoàn 100%.",
            "SosRequest",
            request.RequestId,
            cancellationToken);
    }

    public async Task<SosRequestDto> CancelRequestAsync(
        int userId,
        int requestId,
        CancellationToken cancellationToken)
    {
        var request = await _db.SosRequests
            .Include(r => r.Subject)
            .SingleOrDefaultAsync(r => r.RequestId == requestId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy yêu cầu SOS.");

        if (request.StudentId != userId)
            throw new UnauthorizedAccessException();
        if (request.Status == "Claimed")
            throw new InvalidOperationException("Yêu cầu đã được gia sư nhận, không thể hủy.");
        if (request.Status is "Cancelled" or "Expired")
            return MapRequest(request, request.Subject.SubjectName);

        var wasPaid = request.PaymentStatus == "Paid";
        request.Status = "Cancelled";
        request.PaymentStatus = wasPaid ? "Refunded" : "Cancelled";
        await _db.SaveChangesAsync(cancellationToken);

        if (wasPaid)
        {
            await NotifyTutorAsync(
                request.StudentId,
                "SosRefunded",
                "Đã hủy yêu cầu SOS & hoàn phí",
                $"Yêu cầu SOS #{request.RequestId} đã được hủy trước khi có gia sư nhận. Phí {request.FeeAmount:N0} ₫ đã được đánh dấu hoàn trả 100%.",
                request.RequestId,
                cancellationToken);

            var tutorIds = await SubjectTutorIdsAsync(request.SubjectId, cancellationToken);
            if (tutorIds.Count > 0)
            {
                await _hub.Clients.Users(tutorIds.Select(id => id.ToString()).ToList())
                    .SendAsync("SosRequestExpired", new { requestId = request.RequestId }, cancellationToken);
            }
        }

        return MapRequest(request, request.Subject.SubjectName);
    }

    private async Task BroadcastPaidRequestAsync(
        SosRequest request,
        string subjectName,
        CancellationToken cancellationToken)
    {
        var tutorIds = await SubjectTutorIdsAsync(request.SubjectId, cancellationToken);
        var notification = new
        {
            requestId = request.RequestId,
            subjectId = request.SubjectId,
            subjectName,
            imageUrl = request.ImageUrl,
            questionNote = request.QuestionNote,
            feeAmount = request.FeeAmount,
            expiresAt = request.ExpiresAt
        };

        if (tutorIds.Count > 0)
        {
            try
            {
                await _hub.Clients.Users(tutorIds.Select(id => id.ToString()).ToList())
                    .SendAsync("SosRequestCreated", notification, cancellationToken);
            }
            catch (Exception ex)
            {
                _logger.LogWarning(ex, "Unable to broadcast SOS request {RequestId}", request.RequestId);
            }
        }

        foreach (var tutorId in tutorIds)
        {
            await NotifyTutorAsync(
                tutorId,
                "SosRequest",
                "Có yêu cầu SOS mới (đã thanh toán)",
                $"Có yêu cầu trợ giúp môn {subjectName}.",
                request.RequestId,
                cancellationToken);
        }
    }

    public async Task<object> GetConfigAsync(CancellationToken cancellationToken)
    {
        decimal fee;
        try { fee = await GetSettingDecimalAsync("SosFeeAmount", cancellationToken); }
        catch { fee = 25000m; }
        var minutes = await GetSettingIntAsync("SosDurationMinutes", 15, cancellationToken);
        return new { feeAmount = fee, durationMinutes = minutes };
    }

    public async Task<List<SosRequestDto>> OpenRequestsAsync(int tutorId, CancellationToken cancellationToken)
    {
        await RequireEligibleTutorAsync(tutorId, cancellationToken);
        var now = DateTime.UtcNow;
        var requests = await _db.SosRequests.AsNoTracking()
            .Include(r => r.Subject)
            .Where(r => r.Status == "Open" && r.PaymentStatus == "Paid" && r.ExpiresAt > now &&
                        r.Subject.TutorSubjects.Any(ts => ts.TutorId == tutorId && ts.IsVerified))
            .OrderBy(r => r.CreatedAt)
            .ToListAsync(cancellationToken);
        return await MapRequestsAsync(requests, cancellationToken);
    }

    public async Task<List<SosRequestDto>> MyRequestsAsync(int userId, CancellationToken cancellationToken)
    {
        var requests = await _db.SosRequests.AsNoTracking()
            .Include(r => r.Subject)
            .Where(r => r.StudentId == userId)
            .OrderByDescending(r => r.CreatedAt)
            .ToListAsync(cancellationToken);
        return await MapRequestsAsync(requests, cancellationToken);
    }

    public async Task<SosRequestDto> GetRequestAsync(
        int userId,
        int requestId,
        bool isTutor,
        CancellationToken cancellationToken)
    {
        var request = await _db.SosRequests.AsNoTracking()
            .Include(r => r.Subject)
            .SingleOrDefaultAsync(r => r.RequestId == requestId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy yêu cầu SOS.");

        var allowed = request.StudentId == userId;
        if (isTutor)
        {
            var teaches = await TeachesSubjectAsync(userId, request.SubjectId, cancellationToken);
            allowed = await IsEligibleTutorAsync(userId, cancellationToken) &&
                      ((request.Status == "Open" && request.PaymentStatus == "Paid" && teaches) || request.ClaimedByTutorId == userId);
        }

        if (!allowed)
            throw new UnauthorizedAccessException();

        var sessionId = await _db.SosSessions.AsNoTracking()
            .Where(s => s.RequestId == request.RequestId)
            .Select(s => (int?)s.SessionId)
            .FirstOrDefaultAsync(cancellationToken);
        return MapRequest(request, request.Subject.SubjectName, sessionId);
    }

    public async Task<SosRequestDto> ClaimAsync(int tutorId, int requestId, CancellationToken cancellationToken)
    {
        await RequireEligibleTutorAsync(tutorId, cancellationToken);
        var request = await _db.SosRequests.AsNoTracking().Include(r => r.Subject)
            .FirstOrDefaultAsync(r => r.RequestId == requestId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy yêu cầu SOS.");
        if (!await TeachesSubjectAsync(tutorId, request.SubjectId, cancellationToken))
            throw new UnauthorizedAccessException("Bạn không dạy môn của yêu cầu SOS này.");
        if (request.PaymentStatus != "Paid")
            throw new InvalidOperationException("Học viên chưa thanh toán phí SOS này.");

        var now = DateTime.UtcNow;
        SosRequest claimed;
        SosSession session;
        await using var transaction = await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, cancellationToken);
        try
        {
        var changed = await _db.SosRequests
            .Where(r => r.RequestId == requestId && r.Status == "Open" && r.PaymentStatus == "Paid" && r.ExpiresAt > now)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(r => r.Status, "Claimed")
                .SetProperty(r => r.ClaimedByTutorId, tutorId)
                .SetProperty(r => r.ClaimedAt, now), cancellationToken);
        if (changed != 1)
            throw new InvalidOperationException("Yêu cầu đã được gia sư khác nhận hoặc đã hết hạn.");

        claimed = await _db.SosRequests.AsNoTracking().Include(r => r.Subject)
            .SingleAsync(r => r.RequestId == requestId, cancellationToken);
        var duration = await GetSettingIntAsync("SosDurationMinutes", 15, cancellationToken);
        var sessionEndsAt = now.AddMinutes(duration);
        session = new SosSession
        {
            RequestId = claimed.RequestId,
            StudentId = claimed.StudentId,
            TutorId = tutorId,
            StartedAt = now,
            EndsAt = sessionEndsAt,
            DurationMinutes = duration,
            FeeAmount = claimed.FeeAmount,
            // Trạng thái trả tiền cho gia sư, không phải trạng thái học viên thanh toán.
            PayoutStatus = "Pending",
            GatewayTransactionId = TrimTo(claimed.GatewayTransactionId, 100)
        };
        _db.SosSessions.Add(session);
        await _db.SaveChangesAsync(cancellationToken);

        var localStart = now.AddHours(7);
        var localEnd = sessionEndsAt.AddHours(7);
        var booking = new Booking
        {
            StudentId = claimed.StudentId,
            TutorId = tutorId,
            SubjectId = claimed.SubjectId,
            ScheduledDate = DateOnly.FromDateTime(localStart),
            StartTime = TimeOnly.FromDateTime(localStart),
            EndTime = TimeOnly.FromDateTime(localEnd),
            TeachingMode = "Online",
            Location = $"SOS:{session.SessionId}",
            Price = claimed.FeeAmount,
            PaymentType = "Online",
            Status = "Confirmed",
            CreatedAt = now,
            ConfirmedAt = now
        };
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync(cancellationToken);

        if (claimed.FeeAmount > 0m)
        {
            _db.Payments.Add(new Payment
            {
                BookingId = booking.BookingId,
                PayerUserId = claimed.StudentId,
                Amount = claimed.FeeAmount,
                PaymentMethod = "PayOS",
                TransactionCode = TrimTo(claimed.PaymentOrderCode, 100),
                Status = "Success",
                PaidAt = claimed.PaidAt ?? now,
                CreatedAt = claimed.PaidAt ?? now,
                GatewayTransactionId = TrimTo(claimed.GatewayTransactionId, 100),
                GatewayResponseCode = "00"
            });
        }

        session.BookingId = booking.BookingId;
        await _db.SaveChangesAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
        }
        catch (InvalidOperationException)
        {
            throw;
        }
        catch (Exception ex)
        {
            var detail = ex.InnerException?.Message ?? ex.Message;
            _logger.LogError(ex, "Unable to claim SOS request {RequestId} for tutor {TutorId}: {Detail}", requestId, tutorId, detail);
            throw new InvalidOperationException($"Không nhận được đơn SOS: {detail}");
        }

        await _hub.Clients.User(claimed.StudentId.ToString()).SendAsync("SosRequestClaimed",
            new { requestId, tutorId, sessionId = session.SessionId }, cancellationToken);
        await _hub.Clients.User(tutorId.ToString()).SendAsync("SosSessionStarted",
            new { requestId, sessionId = session.SessionId }, cancellationToken);

        var otherTutorIds = (await SubjectTutorIdsAsync(claimed.SubjectId, cancellationToken))
            .Where(id => id != tutorId)
            .ToList();

        foreach (var otherTutorId in otherTutorIds)
        {
            await NotifyTutorAsync(
                otherTutorId,
                "SosRequestClaimed",
                "Yêu cầu SOS đã được nhận",
                "Yêu cầu SOS này đã được một gia sư khác nhận.",
                requestId,
                cancellationToken);
        }

        await _hub.Clients.Users(otherTutorIds.Select(id => id.ToString()).ToList())
            .SendAsync("SosRequestClaimedByOther",
                new { requestId, tutorId, sessionId = session.SessionId }, cancellationToken);
        return MapRequest(claimed, claimed.Subject.SubjectName, session.SessionId);
    }

    public async Task SetReadyAsync(int tutorId, bool isReady, CancellationToken cancellationToken)
    {
        await RequireEligibleTutorAsync(tutorId, cancellationToken);
        var profile = await _db.TutorProfiles.FirstAsync(t => t.TutorId == tutorId, cancellationToken);
        profile.IsSosReady = true;
        profile.SosReadyAt ??= DateTime.UtcNow;
        profile.LastSosHeartbeat = DateTime.UtcNow;
        await _db.SaveChangesAsync(cancellationToken);
        await _hub.Clients.User(tutorId.ToString()).SendAsync("SosTutorPresenceChanged",
            new { tutorId, isSosReady = true, online = SosPresence.IsOnline(tutorId) }, cancellationToken);
    }

    public async Task<object> GetReadyAsync(int tutorId, CancellationToken cancellationToken)
    {
        var profile = await _db.TutorProfiles.AsNoTracking()
            .SingleOrDefaultAsync(t => t.TutorId == tutorId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy hồ sơ gia sư.");
        return new
        {
            tutorId,
            isSosReady = true,
            online = SosPresence.IsOnline(tutorId),
            lastSosHeartbeat = profile.LastSosHeartbeat
        };
    }

    public async Task<List<SosSessionDto>> ListHistoryAsync(int userId, bool asTutor, CancellationToken cancellationToken)
    {
        var sessions = await _db.SosSessions.AsNoTracking()
            .Include(s => s.Request).ThenInclude(r => r.Subject)
            .Include(s => s.Student)
            .Include(s => s.Tutor).ThenInclude(t => t.Tutor)
            .Where(s => asTutor ? s.TutorId == userId : s.StudentId == userId)
            .OrderByDescending(s => s.StartedAt)
            .Take(12)
            .ToListAsync(cancellationToken);

        var list = new List<SosSessionDto>();
        foreach (var session in sessions)
        {
            var ended = session.EndedAt != null || (session.EndsAt != null && session.EndsAt <= DateTime.UtcNow);
            if (ended)
                await EnsurePayableBookingAsync(session, cancellationToken);
            list.Add(MapSession(session));
        }
        return list;
    }

    public async Task<SosSessionDto> GetSessionAsync(int userId, int sessionId, CancellationToken cancellationToken)
    {
        var session = await _db.SosSessions.AsNoTracking()
            .Include(s => s.Request).ThenInclude(r => r.Subject)
            .Include(s => s.Student)
            .Include(s => s.Tutor).ThenInclude(t => t.Tutor)
            .SingleOrDefaultAsync(s => s.SessionId == sessionId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên SOS.");
        if (session.StudentId != userId && session.TutorId != userId)
            throw new UnauthorizedAccessException();
        if (session.EndedAt != null || (session.EndsAt != null && session.EndsAt <= DateTime.UtcNow))
            await EnsurePayableBookingAsync(session, cancellationToken);
        return await WithReviewAsync(session, userId, cancellationToken);
    }

    public async Task<List<SosMessageDto>> ListMessagesAsync(int userId, int sessionId, CancellationToken cancellationToken)
    {
        await RequireParticipantAsync(userId, sessionId, cancellationToken);
        var items = await _db.SosSessionMessages.AsNoTracking()
            .Include(m => m.Sender)
            .Where(m => m.SessionId == sessionId)
            .OrderBy(m => m.SentAt).ThenBy(m => m.SosMessageId)
            .ToListAsync(cancellationToken);
        return items.Select(m => MapMessage(m, m.Sender)).ToList();
    }

    public async Task<SosMessageDto> SendMessageAsync(
        int userId,
        int sessionId,
        string? content,
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        // Kiểm tra quyền và trạng thái phiên trước khi tải tệp lên kho lưu trữ.
        var session = await RequireParticipantAsync(userId, sessionId, cancellationToken);
        if (session.HasEnded(DateTime.UtcNow))
            throw new InvalidOperationException("Phiên SOS đã kết thúc, không thể gửi tin nhắn.");
        if (content is { Length: > 4000 })
            throw new InvalidOperationException("Tin nhắn tối đa 4000 ký tự.");
        if (string.IsNullOrWhiteSpace(content) && file is null)
            throw new InvalidOperationException("Nhập tin nhắn hoặc đính kèm ảnh/tệp.");

        string? attachmentUrl = null;
        string? attachmentType = null;
        if (file is not null)
        {
            (attachmentUrl, attachmentType) = await ChatAttachmentStore.SaveAsync(
                _storage, file, "sos-chat", cancellationToken);
        }

        var sender = await _db.Users.AsNoTracking().SingleAsync(u => u.UserId == userId, cancellationToken);
        var message = new SosSessionMessage
        {
            SessionId = sessionId,
            SenderId = userId,
            Content = ChatAttachmentStore.FallbackContent(content, attachmentType),
            AttachmentUrl = attachmentUrl,
            AttachmentType = attachmentType,
            SentAt = DateTime.UtcNow
        };
        _db.SosSessionMessages.Add(message);
        await _db.SaveChangesAsync(cancellationToken);

        var dto = MapMessage(message, sender);
        await _hub.Clients.Group($"sos-session-{sessionId}")
            .SendAsync("SosMessageReceived", dto, cancellationToken);
        return dto;
    }

    private async Task<SosSession> RequireParticipantAsync(int userId, int sessionId, CancellationToken cancellationToken)
    {
        var session = await _db.SosSessions.AsNoTracking()
            .SingleOrDefaultAsync(s => s.SessionId == sessionId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên SOS.");
        if (session.StudentId != userId && session.TutorId != userId)
            throw new UnauthorizedAccessException();
        return session;
    }

    private static SosMessageDto MapMessage(SosSessionMessage message, User sender) => new()
    {
        SosMessageId = message.SosMessageId,
        SessionId = message.SessionId,
        SenderId = message.SenderId,
        SenderName = sender.FullName,
        SenderAvatarUrl = sender.AvatarUrl,
        Content = message.Content,
        AttachmentUrl = message.AttachmentUrl,
        AttachmentType = message.AttachmentType,
        SentAt = AsUtc(message.SentAt)
    };

    public async Task<SosSessionDto> EndSessionAsync(
        int userId,
        int sessionId,
        CancellationToken cancellationToken)
    {
        var session = await _db.SosSessions.AsNoTracking()
            .SingleOrDefaultAsync(s => s.SessionId == sessionId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên SOS.");
        if (session.StudentId != userId && session.TutorId != userId)
            throw new UnauthorizedAccessException();

        var endedAt = DateTime.UtcNow;
        var changed = await _db.SosSessions
            .Where(s => s.SessionId == sessionId && s.EndedAt == null)
            .ExecuteUpdateAsync(setters => setters
                .SetProperty(s => s.EndedAt, endedAt), cancellationToken);

        var updated = await _db.SosSessions.AsNoTracking()
            .Include(s => s.Request).ThenInclude(r => r.Subject)
            .Include(s => s.Student)
            .Include(s => s.Tutor).ThenInclude(t => t.Tutor)
            .SingleAsync(s => s.SessionId == sessionId, cancellationToken);
        if (changed == 1)
            await PublishSessionEndedAsync(updated, cancellationToken);

        try
        {
            await EnsurePayableBookingAsync(updated, cancellationToken);
            if (updated.BookingId is int linkedBookingId)
            {
                await _db.Bookings
                    .Where(b => b.BookingId == linkedBookingId && b.Status != "Completed")
                    .ExecuteUpdateAsync(s => s
                        .SetProperty(b => b.Status, "Completed")
                        .SetProperty(b => b.CompletedAt, endedAt)
                        .SetProperty(b => b.TutorCompleted, true)
                        .SetProperty(b => b.StudentCompleted, true), cancellationToken);
            }
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Khong tao duoc booking sau khi ket thuc SOS #{SessionId}", sessionId);
        }

        try
        {
            return await WithReviewAsync(updated, userId, cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Khong gan danh gia sau khi ket thuc SOS #{SessionId}", sessionId);
            return MapSession(updated);
        }
    }

    public async Task<SosSessionDto> ReviewSessionAsync(
        int studentId,
        int sessionId,
        byte rating,
        string? comment,
        CancellationToken cancellationToken)
    {
        if (rating is < 1 or > 5)
            throw new InvalidOperationException("Số sao phải từ 1 đến 5.");

        var session = await _db.SosSessions
            .Include(s => s.Request)
            .SingleOrDefaultAsync(s => s.SessionId == sessionId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy phiên SOS.");
        if (session.StudentId != studentId)
            throw new UnauthorizedAccessException();
        if (session.EndedAt == null && (session.EndsAt == null || session.EndsAt > DateTime.UtcNow))
            throw new InvalidOperationException("Hãy đợi phiên kết thúc rồi mới đánh giá.");
        var paid = session.Request?.PaymentStatus == "Paid"
            || (session.BookingId != null && await _db.Payments.AnyAsync(
                p => p.BookingId == session.BookingId && p.Status == "Success", cancellationToken));
        if (!paid)
            throw new InvalidOperationException("Hãy thanh toán phí SOS trước khi đánh giá gia sư.");
        var alreadyReviewed = await _db.Reviews.AnyAsync(
            r => r.SosSessionId == sessionId || (session.BookingId != null && r.BookingId == session.BookingId),
            cancellationToken);
        if (alreadyReviewed)
            throw new InvalidOperationException("Bạn đã đánh giá phiên này.");

        _db.Reviews.Add(new Review
        {
            SosSessionId = sessionId,
            BookingId = session.BookingId,
            StudentId = studentId,
            TutorId = session.TutorId,
            Rating = rating,
            Comment = string.IsNullOrWhiteSpace(comment) ? null : comment.Trim(),
            IsHidden = false,
            CreatedAt = DateTime.UtcNow
        });
        await _db.SaveChangesAsync(cancellationToken);
        await RefreshTutorRatingAsync(session.TutorId, cancellationToken);
        var full = await _db.SosSessions.AsNoTracking()
            .Include(s => s.Request).ThenInclude(r => r.Subject)
            .Include(s => s.Student)
            .Include(s => s.Tutor).ThenInclude(t => t.Tutor)
            .SingleAsync(s => s.SessionId == sessionId, cancellationToken);
        return await WithReviewAsync(full, studentId, cancellationToken);
    }

    public async Task HeartbeatAsync(int tutorId, CancellationToken cancellationToken)
    {
        await RequireEligibleTutorAsync(tutorId, cancellationToken);
        await _db.TutorProfiles
            .Where(t => t.TutorId == tutorId)
            .ExecuteUpdateAsync(setters => setters.SetProperty(
                t => t.LastSosHeartbeat, DateTime.UtcNow), cancellationToken);
    }

    public async Task EndExpiredAsync(CancellationToken cancellationToken)
    {
        var now = DateTime.UtcNow;

        await _db.SosRequests
            .Where(r => r.Status == "AwaitingPayment" && r.ExpiresAt <= now)
            .ExecuteUpdateAsync(s => s
                .SetProperty(r => r.Status, "Expired")
                .SetProperty(r => r.PaymentStatus, "Cancelled"), cancellationToken);

        var expiredRequests = await _db.SosRequests
            .Where(r => r.Status == "Open" && r.ExpiresAt <= now)
            .Select(r => new { r.RequestId, r.PaymentStatus, r.FeeAmount })
            .ToListAsync(cancellationToken);
        foreach (var item in expiredRequests)
        {
            var requestId = item.RequestId;
            var wasPaid = item.PaymentStatus == "Paid";
            var changed = await _db.SosRequests
                .Where(r => r.RequestId == requestId && r.Status == "Open" && r.ExpiresAt <= now)
                .ExecuteUpdateAsync(s => s
                    .SetProperty(r => r.Status, "Expired")
                    .SetProperty(r => r.PaymentStatus, wasPaid ? "Refunded" : item.PaymentStatus), cancellationToken);
            if (changed == 1)
            {
                var row = await _db.SosRequests
                    .Where(r => r.RequestId == requestId)
                    .Select(r => new { r.StudentId, r.SubjectId })
                    .SingleAsync(cancellationToken);
                if (wasPaid)
                {
                    await NotifyTutorAsync(
                        row.StudentId,
                        "SosRefunded",
                        "Yêu cầu SOS hết hạn — đã hoàn phí",
                        $"Không có gia sư nhận yêu cầu SOS #{requestId} trong thời gian quy định. Phí {item.FeeAmount:N0} ₫ đã được hoàn trả 100%.",
                        requestId,
                        cancellationToken);
                }
                await _hub.Clients.User(row.StudentId.ToString()).SendAsync(
                    "SosRequestExpired", new { requestId, refunded = wasPaid }, cancellationToken);
                var tutorIds = await SubjectTutorIdsAsync(row.SubjectId, cancellationToken);
                if (tutorIds.Count > 0)
                {
                    await _hub.Clients.Users(tutorIds.Select(id => id.ToString()).ToList())
                        .SendAsync("SosRequestExpired", new { requestId }, cancellationToken);
                }
            }
        }

        var sessions = await _db.SosSessions
            .Where(s => s.EndedAt == null && s.EndsAt <= now)
            .Select(s => s.SessionId)
            .ToListAsync(cancellationToken);
        foreach (var sessionId in sessions)
        {
            var changed = await _db.SosSessions
                .Where(s => s.SessionId == sessionId && s.EndedAt == null &&
                            s.EndsAt <= now)
                .ExecuteUpdateAsync(s => s.SetProperty(x => x.EndedAt, now), cancellationToken);
            if (changed == 1)
            {
                var session = await _db.SosSessions.AsNoTracking()
                    .SingleAsync(s => s.SessionId == sessionId, cancellationToken);
                if (session.BookingId is int linkedBookingId)
                {
                    await _db.Bookings
                        .Where(b => b.BookingId == linkedBookingId && b.Status != "Completed")
                        .ExecuteUpdateAsync(s => s
                            .SetProperty(b => b.Status, "Completed")
                            .SetProperty(b => b.CompletedAt, now)
                            .SetProperty(b => b.TutorCompleted, true)
                            .SetProperty(b => b.StudentCompleted, true), cancellationToken);
                }
                await PublishSessionEndedAsync(session, cancellationToken);
            }
        }
    }

    private async Task PublishSessionEndedAsync(SosSession session, CancellationToken cancellationToken)
    {
        var payload = new { sessionId = session.SessionId, endedAt = session.EndedAt };
        await _hub.Clients.Group($"sos-session-{session.SessionId}")
            .SendAsync("SosSessionEnded", payload, cancellationToken);
        await _hub.Clients.Users(new[] { session.StudentId.ToString(), session.TutorId.ToString() })
            .SendAsync("SosSessionEnded", payload, cancellationToken);
    }

    private IQueryable<TutorProfile> EligibleTutors() =>
        _db.TutorProfiles.Where(t =>
            t.IsPublished &&
            t.VerificationStatus == "Verified" &&
            t.Tutor.Status == "Active");

    private IQueryable<TutorProfile> SubjectTutors(int subjectId) =>
        EligibleTutors().Where(t => t.TutorSubjects.Any(ts => ts.SubjectId == subjectId && ts.IsVerified));

    private Task<List<int>> SubjectTutorIdsAsync(int subjectId, CancellationToken cancellationToken) =>
        SubjectTutors(subjectId).Select(t => t.TutorId).ToListAsync(cancellationToken);

    private Task<bool> TeachesSubjectAsync(int tutorId, int subjectId, CancellationToken cancellationToken) =>
        SubjectTutors(subjectId).AnyAsync(t => t.TutorId == tutorId, cancellationToken);

    private Task<bool> IsEligibleTutorAsync(int tutorId, CancellationToken cancellationToken) =>
        EligibleTutors().AnyAsync(t => t.TutorId == tutorId, cancellationToken);

    private async Task RequireEligibleTutorAsync(int tutorId, CancellationToken cancellationToken)
    {
        if (!await IsEligibleTutorAsync(tutorId, cancellationToken))
            throw new UnauthorizedAccessException("Hồ sơ gia sư chưa đủ điều kiện SOS.");
    }

    private async Task NotifyTutorAsync(
        int tutorId,
        string type,
        string title,
        string content,
        int requestId,
        CancellationToken cancellationToken)
    {
        try
        {
            await _notifications.NotifyAsync(
                tutorId,
                type,
                title,
                content,
                "SosRequest",
                requestId,
                cancellationToken);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(
                ex,
                "Unable to persist SOS notification for tutor {TutorId}, request {RequestId}",
                tutorId,
                requestId);
        }
    }

    private async Task<decimal> GetSettingDecimalAsync(string key, CancellationToken ct)
    {
        var value = await _db.PlatformSettings.Where(s => s.SettingKey == key)
            .Select(s => s.SettingValue).SingleOrDefaultAsync(ct);
        if (!decimal.TryParse(value, out var amount) || amount < 0)
            return 25000m;
        return amount;
    }

    private async Task<int> GetSettingIntAsync(string key, int fallback, CancellationToken ct)
    {
        var value = await _db.PlatformSettings.Where(s => s.SettingKey == key)
            .Select(s => s.SettingValue).SingleOrDefaultAsync(ct);
        return int.TryParse(value, out var minutes) && minutes > 0 && minutes <= 120 ? minutes : fallback;
    }

    private async Task<string> SaveImageAsync(IFormFile image, CancellationToken ct)
    {
        var bytes = await ReadHeaderAsync(image, ct);
        var extension = ".jpg";
        if (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47)
            extension = ".png";
        else if (bytes.Length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F')
            extension = ".webp";
        var fileName = $"{Guid.NewGuid():N}{extension}";
        return await _storage.UploadFormFileAsync(image, "sos", fileName, ct);
    }

    private static async Task<byte[]> ReadHeaderAsync(IFormFile file, CancellationToken ct)
    {
        await using var stream = file.OpenReadStream();
        var header = new byte[12];
        var read = await stream.ReadAsync(header.AsMemory(), ct);
        return header[..read];
    }

    private static bool IsSupportedImage(byte[] bytes) =>
        (bytes.Length >= 3 && bytes[0] == 0xFF && bytes[1] == 0xD8 && bytes[2] == 0xFF) ||
        (bytes.Length >= 8 && bytes[0] == 0x89 && bytes[1] == 0x50 && bytes[2] == 0x4E && bytes[3] == 0x47 &&
         bytes[4] == 0x0D && bytes[5] == 0x0A && bytes[6] == 0x1A && bytes[7] == 0x0A) ||
        (bytes.Length >= 12 && bytes[0] == 'R' && bytes[1] == 'I' && bytes[2] == 'F' && bytes[3] == 'F' &&
         bytes[8] == 'W' && bytes[9] == 'E' && bytes[10] == 'B' && bytes[11] == 'P');

    private void TryDelete(string relativePath)
    {
        _storage.TryDeleteLocalIfRelative(relativePath);
    }

    private async Task<List<SosRequestDto>> MapRequestsAsync(List<SosRequest> requests, CancellationToken cancellationToken)
    {
        if (requests.Count == 0) return new List<SosRequestDto>();
        var ids = requests.Select(r => r.RequestId).ToList();
        var sessions = await _db.SosSessions.AsNoTracking()
            .Where(s => ids.Contains(s.RequestId))
            .Select(s => new { s.RequestId, s.SessionId })
            .ToListAsync(cancellationToken);
        var map = sessions.ToDictionary(s => s.RequestId, s => (int?)s.SessionId);
        return requests.Select(r =>
        {
            map.TryGetValue(r.RequestId, out var sid);
            return MapRequest(r, r.Subject.SubjectName, sid);
        }).ToList();
    }

    private static SosRequestDto MapRequest(SosRequest request, string subjectName, int? sessionId = null) => new()
    {
        RequestId = request.RequestId, StudentId = request.StudentId, SubjectId = request.SubjectId,
        SubjectName = subjectName, ImageUrl = request.ImageUrl, QuestionNote = request.QuestionNote,
        FeeAmount = request.FeeAmount, Status = request.Status,
        PaymentStatus = request.PaymentStatus,
        PaymentOrderCode = request.PaymentOrderCode,
        PaymentUrl = request.PaymentUrl,
        QrCode = request.PaymentQrCode,
        QrImageUrl = request.PaymentQrImageUrl,
        PaidAt = AsUtc(request.PaidAt),
        ClaimedByTutorId = request.ClaimedByTutorId,
        ConversationId = request.ConversationId, SessionId = sessionId,
        CreatedAt = AsUtc(request.CreatedAt), ExpiresAt = AsUtc(request.ExpiresAt),
        ClaimedAt = AsUtc(request.ClaimedAt)
    };

    private async Task<SosSessionDto> WithReviewAsync(SosSession session, int viewerId, CancellationToken cancellationToken)
    {
        var dto = MapSession(session);
        var rating = await _db.Reviews.AsNoTracking()
            .Where(r => r.SosSessionId == session.SessionId ||
                        (session.BookingId != null && r.BookingId == session.BookingId))
            .Select(r => (byte?)r.Rating)
            .FirstOrDefaultAsync(cancellationToken);
        var ended = session.EndedAt != null || (session.EndsAt != null && session.EndsAt <= DateTime.UtcNow);
        var paid = session.Request?.PaymentStatus == "Paid";
        if (!paid && session.BookingId != null)
        {
            paid = await _db.Payments.AnyAsync(
                p => p.BookingId == session.BookingId && p.Status == "Success", cancellationToken);
        }
        dto.BookingId = session.BookingId;
        dto.Paid = paid;
        dto.MyRating = rating;
        dto.CanReview = ended && paid && viewerId == session.StudentId && rating == null;
        return dto;
    }

    private async Task EnsurePayableBookingAsync(SosSession session, CancellationToken cancellationToken)
    {
        if (session.BookingId != null) return;
        var current = await _db.SosSessions.AsNoTracking()
            .Where(s => s.SessionId == session.SessionId)
            .Select(s => s.BookingId)
            .SingleAsync(cancellationToken);
        if (current != null)
        {
            session.BookingId = current;
            return;
        }

        var subjectId = session.Request?.SubjectId
            ?? await _db.SosRequests.Where(r => r.RequestId == session.RequestId)
                .Select(r => r.SubjectId)
                .SingleAsync(cancellationToken);
        var start = session.StartedAt.Kind == DateTimeKind.Utc
            ? session.StartedAt
            : DateTime.SpecifyKind(session.StartedAt, DateTimeKind.Utc);
        var end = session.EndsAt ?? start.AddMinutes(session.DurationMinutes);
        var localStart = start.AddHours(7);
        var localEnd = end.AddHours(7);
        var booking = new Booking
        {
            StudentId = session.StudentId,
            TutorId = session.TutorId,
            SubjectId = subjectId,
            ScheduledDate = DateOnly.FromDateTime(localStart),
            StartTime = TimeOnly.FromDateTime(localStart),
            EndTime = TimeOnly.FromDateTime(localEnd),
            TeachingMode = "Online",
            Location = $"SOS:{session.SessionId}",
            Price = session.FeeAmount,
            Status = "Completed",
            CreatedAt = DateTime.UtcNow,
            CompletedAt = DateTime.UtcNow
        };
        _db.Bookings.Add(booking);
        await _db.SaveChangesAsync(cancellationToken);
        var linked = await _db.SosSessions
            .Where(s => s.SessionId == session.SessionId && s.BookingId == null)
            .ExecuteUpdateAsync(s => s.SetProperty(x => x.BookingId, booking.BookingId), cancellationToken);
        if (linked == 1)
            session.BookingId = booking.BookingId;
        else
        {
            _db.Bookings.Remove(booking);
            await _db.SaveChangesAsync(cancellationToken);
            session.BookingId = await _db.SosSessions.Where(s => s.SessionId == session.SessionId)
                .Select(s => s.BookingId)
                .SingleAsync(cancellationToken);
        }
    }

    private async Task RefreshTutorRatingAsync(int tutorId, CancellationToken cancellationToken)
    {
        var summary = await _db.Reviews
            .Where(review => review.TutorId == tutorId && !review.IsHidden)
            .GroupBy(review => review.TutorId)
            .Select(group => new
            {
                Average = group.Average(review => (decimal)review.Rating),
                Count = group.Count()
            })
            .SingleOrDefaultAsync(cancellationToken);
        var tutor = await _db.TutorProfiles.SingleAsync(profile => profile.TutorId == tutorId, cancellationToken);
        tutor.AverageRating = summary == null ? 0 : Math.Round(summary.Average, 2);
        tutor.TotalReviews = summary?.Count ?? 0;
        await _db.SaveChangesAsync(cancellationToken);
    }

    private static string? TrimTo(string? value, int max)
    {
        if (string.IsNullOrEmpty(value) || value.Length <= max) return value;
        return value[..max];
    }

    private static DateTime AsUtc(DateTime value) =>
        value.Kind == DateTimeKind.Utc ? value : DateTime.SpecifyKind(value, DateTimeKind.Utc);

    private static DateTime? AsUtc(DateTime? value) =>
        value.HasValue ? AsUtc(value.Value) : null;

    private static SosSessionDto MapSession(SosSession session) => new()
    {
        SessionId = session.SessionId, RequestId = session.RequestId, StudentId = session.StudentId,
        StudentName = session.Student?.FullName,
        TutorId = session.TutorId, TutorName = session.Tutor?.Tutor?.FullName,
        ConversationId = session.ConversationId,
        SubjectName = session.Request?.Subject?.SubjectName,
        ImageUrl = session.Request?.ImageUrl,
        QuestionNote = session.Request?.QuestionNote,
        StartedAt = AsUtc(session.StartedAt),
        EndsAt = AsUtc(session.EndsAt ?? session.StartedAt.AddMinutes(session.DurationMinutes)),
        EndedAt = AsUtc(session.EndedAt), DurationMinutes = session.DurationMinutes, FeeAmount = session.FeeAmount,
        PayoutStatus = session.PayoutStatus, BookingId = session.BookingId
    };
}
