using System.Globalization;
using System.Net;
using System.Text;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using PayOS.Exceptions;
using PayOS.Models.V1.Payouts;
using TutorPlatform.Datas;
using TutorPlatform.Hubs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

/// <summary>
/// Chuyển tiền một lệnh rút qua kênh chi hộ và theo dõi tới khi tiền vào tài khoản gia sư.
/// Trạng thái: Pending (chờ Admin), Disbursing (đã giao cho payOS), Approved (tiền đã tới), Rejected (đã hoàn ví).
/// Chống chuyển hai lần: IdempotencyKey được lưu trước khi gọi payOS và chỉ bị xóa khi chắc chắn payOS
/// không giữ lệnh chi nào với khóa đó.
/// </summary>
public class WithdrawalPayoutService
{
    public const string ProgressEvent = "WithdrawalProgressUpdated";

    /// <summary>Lệnh gửi đi mà chưa có mã lệnh chi: chờ hết thời gian của lần gọi payOS rồi mới đối soát.</summary>
    private static readonly TimeSpan ReconcileAfter = TimeSpan.FromMilliseconds(PayOSPayoutGateway.TimeoutMs + 5_000);
    /// <summary>Đối soát quá lâu vẫn không thấy lệnh chi thì trả về cho Admin xử lý.</summary>
    private static readonly TimeSpan GiveUpAfter = TimeSpan.FromMinutes(2);

    private readonly TutorPlatformDbContext _db;
    private readonly IPayoutGateway _gateway;
    private readonly NotificationService _notifications;
    private readonly IHubContext<AppHub> _hub;
    private readonly EmailService _email;
    private readonly ILogger<WithdrawalPayoutService> _logger;

    public WithdrawalPayoutService(
        TutorPlatformDbContext db,
        IPayoutGateway gateway,
        NotificationService notifications,
        IHubContext<AppHub> hub,
        EmailService email,
        ILogger<WithdrawalPayoutService> logger)
    {
        _db = db;
        _gateway = gateway;
        _notifications = notifications;
        _hub = hub;
        _email = email;
        _logger = logger;
    }

    /// <summary>Lý do không tự chuyển được tới tài khoản này, hoặc null nếu chuyển được.</summary>
    public string? CannotSendReason(string bankCode)
    {
        if (!_gateway.IsReady)
            return "Chưa cấu hình kênh chi hộ payOS (PayOSPayout). Hãy chuyển khoản tay kèm ảnh minh chứng.";
        if (NapasBins.Find(bankCode) == null)
            return $"Ngân hàng {bankCode} chưa có mã Napas để chuyển tự động. Hãy chuyển khoản tay kèm ảnh minh chứng.";
        return null;
    }

    /// <summary>Đánh dấu lệnh rút sắp được gửi sang payOS. Phải lưu xuống DB trước khi gọi SubmitAsync.</summary>
    public static void MarkSending(TutorWithdrawalRequest w, string mode)
    {
        w.Status = "Disbursing";
        w.DisbursementMode = mode;
        w.IdempotencyKey ??= Guid.NewGuid().ToString("N");
        w.PayOsPayoutId = null;
        w.PayOsTransactionState = null;
        w.DisbursementError = null;
        w.SubmittedToBankAt = DateTime.UtcNow;
    }

    /// <summary>
    /// Gọi payOS chuyển tiền. Chỉ ghi nhận là đã gửi; tiền tới hay chưa do SyncAsync hỏi lại.
    /// Không nhận CancellationToken: gia sư đóng trình duyệt giữa chừng cũng không được bỏ dở.
    /// </summary>
    /// <param name="keyUsedBefore">Khóa này từng được gửi mà không rõ kết quả.</param>
    public async Task SubmitAsync(TutorWithdrawalRequest w, bool keyUsedBefore = false)
    {
        var request = new PayoutRequest
        {
            ReferenceId = w.IdempotencyKey!,
            Amount = decimal.ToInt64(w.Amount),
            Description = $"TSO rut vi {w.WithdrawalId}",
            ToBin = NapasBins.Find(w.BankCode)!,
            ToAccountNumber = w.AccountNumber
        };

        try
        {
            await AttachAsync(w, await _gateway.CreateAsync(request, w.IdempotencyKey!));
        }
        catch (Exception ex) when (WasRefused(ex, keyUsedBefore))
        {
            _logger.LogWarning(ex, "payOS từ chối lệnh rút #{WithdrawalId}", w.WithdrawalId);
            await FailAsync(w, DescribeError(ex));
        }
        catch (Exception ex)
        {
            // payOS có thể đã nhận lệnh. Giữ nguyên khóa để worker đối soát, không gửi lại.
            _logger.LogError(ex, "Chưa rõ kết quả gửi lệnh rút #{WithdrawalId} sang payOS, chờ đối soát", w.WithdrawalId);
            w.DisbursementError = "Chưa nhận được phản hồi của payOS, hệ thống đang đối soát.";
            if (await TrySaveAsync(w))
                await PushProgressAsync(w);
        }
    }

    /// <summary>Hỏi payOS trạng thái mới nhất. Trả về null nếu không có lệnh rút này.</summary>
    public async Task<TutorWithdrawalRequest?> SyncAsync(int withdrawalId, CancellationToken ct = default)
    {
        var w = await _db.TutorWithdrawalRequests.FirstOrDefaultAsync(x => x.WithdrawalId == withdrawalId, ct);
        if (w is not { Status: "Disbursing" })
            return w;

        if (w.PayOsPayoutId == null)
        {
            await ReconcileAsync(w, ct);
            return w;
        }

        var payout = await _gateway.GetAsync(w.PayOsPayoutId, ct);
        var transfer = payout.Transactions?.FirstOrDefault();
        if (transfer?.State == PayoutTransactionState.Succeeded)
        {
            await CompleteAsync(w, transfer);
        }
        else if (transfer?.State is PayoutTransactionState.Failed or PayoutTransactionState.Cancelled or PayoutTransactionState.Reversed
            || payout.ApprovalState is PayoutApprovalState.Rejected or PayoutApprovalState.Cancelled or PayoutApprovalState.Failed)
        {
            w.PayOsTransactionState = transfer?.State.ToString();
            var error = string.IsNullOrWhiteSpace(transfer?.ErrorMessage)
                ? $"Lệnh chi {payout.Id} không thành công ({transfer?.State}, duyệt chi: {payout.ApprovalState})"
                : transfer.ErrorMessage;
            await FailAsync(w, WithCode(error, transfer?.ErrorCode));
        }
        else if (transfer != null && w.PayOsTransactionState != transfer.State.ToString())
        {
            w.PayOsTransactionState = transfer.State.ToString();
            if (await TrySaveAsync(w))
                await PushProgressAsync(w);
        }
        return w;
    }

    /// <summary>
    /// Lần chuyển trước chưa rõ kết quả thì hỏi lại payOS trước khi cho chuyển lại, chuyển tay hoặc từ chối.
    /// Trả về null nếu chắc chắn payOS không giữ lệnh chi nào; ngược lại là lý do phải dừng
    /// (lệnh rút đã chuyển về Disbursing nếu tìm thấy lệnh chi cũ).
    /// </summary>
    public async Task<string?> CheckPreviousAttemptAsync(TutorWithdrawalRequest w)
    {
        if (w.IdempotencyKey == null || !_gateway.IsReady)
            return null;

        Payout? found;
        try
        {
            found = await _gateway.FindByReferenceAsync(w.IdempotencyKey);
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Không đối soát được lệnh rút #{WithdrawalId} với payOS", w.WithdrawalId);
            return "Lần chuyển trước chưa rõ kết quả và hiện chưa hỏi được payOS. Hãy thử lại sau ít phút để tránh trả tiền hai lần.";
        }
        if (found == null)
            return null;

        w.Status = "Disbursing";
        await AttachAsync(w, found);
        return "payOS đã nhận lệnh chi này từ lần trước. Hệ thống tiếp tục theo dõi, không chuyển thêm lần nữa.";
    }

    public Task<List<int>> ListDisbursingIdsAsync(CancellationToken ct = default) =>
        _db.TutorWithdrawalRequests.AsNoTracking()
            .Where(w => w.Status == "Disbursing")
            .OrderBy(w => w.WithdrawalId)
            .Select(w => w.WithdrawalId)
            .ToListAsync(ct);

    /// <summary>Báo tiến trình mới cho gia sư (và Admin đã duyệt lệnh) qua SignalR.</summary>
    public async Task PushProgressAsync(TutorWithdrawalRequest w)
    {
        try
        {
            await _hub.Clients.User(w.TutorId.ToString()).SendAsync(ProgressEvent, TutorWithdrawalDto.ForTutor(w));
            if (w.ProcessedByAdminId is int adminId)
            {
                await _db.Entry(w).Reference(x => x.Tutor).LoadAsync(); // Thẻ lệnh rút của Admin có tên và email gia sư.
                await _hub.Clients.User(adminId.ToString()).SendAsync(ProgressEvent, TutorWithdrawalDto.ForAdmin(w));
            }
        }
        catch (Exception ex)
        {
            // Giao diện vẫn tự tải lại được; lỗi SignalR không được làm hỏng luồng chuyển tiền.
            _logger.LogWarning(ex, "Không gửi được tiến trình lệnh rút #{WithdrawalId}", w.WithdrawalId);
        }
    }

    /// <summary>Gửi xong nhưng chưa biết mã lệnh chi (hết giờ chờ hoặc backend tắt giữa chừng).</summary>
    private async Task ReconcileAsync(TutorWithdrawalRequest w, CancellationToken ct)
    {
        var waited = DateTime.UtcNow - (w.SubmittedToBankAt ?? w.CreatedAt);
        if (waited < ReconcileAfter)
            return;

        try
        {
            var found = await _gateway.FindByReferenceAsync(w.IdempotencyKey!, ct);
            if (found != null)
            {
                await AttachAsync(w, found);
                return;
            }
        }
        catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
        {
            _logger.LogWarning(ex, "Chưa đối soát được lệnh rút #{WithdrawalId} với payOS", w.WithdrawalId);
        }

        if (waited < GiveUpAfter)
            return;

        // Giữ IdempotencyKey: khi Admin bấm duyệt lại, hệ thống đối soát lần nữa trước khi gửi.
        await ReturnToAdminAsync(w, "payOS không phản hồi khi nhận lệnh chi. Bấm duyệt để hệ thống đối soát rồi chuyển lại.");
    }

    private async Task AttachAsync(TutorWithdrawalRequest w, Payout payout)
    {
        w.PayOsPayoutId = payout.Id;
        w.PayOsTransactionState = payout.Transactions?.FirstOrDefault()?.State.ToString();
        w.ProgressStep = 3;
        w.DisbursementError = null;
        if (await TrySaveAsync(w))
            await PushProgressAsync(w);
    }

    private async Task CompleteAsync(TutorWithdrawalRequest w, PayoutTransaction transfer)
    {
        w.Status = "Approved";
        w.ProgressStep = 4;
        w.PayOsTransactionState = PayoutTransactionState.Succeeded.ToString();
        w.BankReferenceId = Trim(transfer.Reference, 100);
        w.VerifiedAccountName = Trim(transfer.ToAccountName, 150);
        w.DisbursementError = null;
        w.ProcessedAt = DateTime.UtcNow;
        if (!await TrySaveAsync(w))
            return; // Tiến trình khác đã ghi nhận và đã báo cho gia sư.

        await PushProgressAsync(w);
        var reference = w.BankReferenceId == null ? "" : $" Mã giao dịch: {w.BankReferenceId}.";
        await NotifySafelyAsync(w, () => _notifications.NotifyAsync(
            w.TutorId, "WithdrawalApproved", "Tiền rút ví đã vào tài khoản",
            $"{w.Amount:N0} ₫ đã vào tài khoản {w.BankCode} {w.AccountNumber}.{reference}",
            "Withdrawal", w.WithdrawalId));
        await NotifySafelyAsync(w, () => SendSuccessEmailAsync(w));
    }

    /// <summary>Chuyển tiền không thành công và chắc chắn tiền chưa đi: hoàn ví nếu sai tài khoản, còn lại trả về cho Admin.</summary>
    private async Task FailAsync(TutorWithdrawalRequest w, string error)
    {
        if (!IsWrongRecipient(error))
        {
            w.IdempotencyKey = null;
            w.PayOsPayoutId = null;
            await ReturnToAdminAsync(w, error);
            return;
        }

        w.Status = "Rejected";
        w.DisbursementError = Trim(error, 500);
        w.Note = Trim($"Ngân hàng báo tài khoản nhận không đúng: {error}", 500);
        w.ProcessedAt = DateTime.UtcNow;
        if (!await TrySaveAsync(w))
            return;

        await PushProgressAsync(w);
        await NotifySafelyAsync(w, () => _notifications.NotifyAsync(
            w.TutorId, "WithdrawalRejected", "Không chuyển được tiền rút ví",
            $"Ngân hàng báo tài khoản {w.BankCode} {w.AccountNumber} không đúng. {w.Amount:N0} ₫ đã hoàn về ví và không tính vào số lần rút hôm nay. Hãy sửa lại tài khoản nhận tiền rồi rút lại.",
            "Withdrawal", w.WithdrawalId));
    }

    private async Task ReturnToAdminAsync(TutorWithdrawalRequest w, string error)
    {
        w.Status = "Pending";
        w.ProgressStep = 2;
        w.DisbursementError = Trim(error, 500);
        if (!await TrySaveAsync(w))
            return;

        await PushProgressAsync(w);
        await NotifySafelyAsync(w, () => _notifications.NotifyAdminsAsync(
            "WithdrawalNeedsAdmin", "Lệnh rút tiền chưa chuyển được",
            $"Lệnh rút #{w.WithdrawalId} ({w.Amount:N0} ₫) chưa chuyển được: {w.DisbursementError}",
            "Withdrawal", w.WithdrawalId));
    }

    private async Task SendSuccessEmailAsync(TutorWithdrawalRequest w)
    {
        var tutor = await _db.Users.AsNoTracking()
            .Where(u => u.UserId == w.TutorId)
            .Select(u => new { u.Email, u.FullName })
            .FirstOrDefaultAsync();
        if (string.IsNullOrWhiteSpace(tutor?.Email))
            return;

        static string E(string? value) => WebUtility.HtmlEncode(value ?? "");
        await _email.SendEmailAsync(tutor.Email, $"TSO: {w.Amount:N0} ₫ đã vào tài khoản {w.BankCode} của bạn",
            $"""
            <p>Chào {E(tutor.FullName)},</p>
            <p>Lệnh rút tiền #{w.WithdrawalId} đã hoàn tất, <strong>{w.Amount:N0} ₫</strong> đã vào tài khoản của bạn.</p>
            <ul>
              <li>Ngân hàng: {E(w.BankName)}</li>
              <li>Số tài khoản: {E(w.AccountNumber)}</li>
              <li>Chủ tài khoản: {E(w.VerifiedAccountName ?? w.AccountHolderName)}</li>
              <li>Mã giao dịch: {E(w.BankReferenceId ?? "không có")}</li>
              <li>Thời gian: {w.ProcessedAt!.Value.AddHours(7):HH:mm dd/MM/yyyy} (giờ Việt Nam)</li>
            </ul>
            <p>Nếu chưa thấy tiền, hãy kiểm tra sao kê theo mã giao dịch hoặc liên hệ TSO.</p>
            """);
    }

    private async Task NotifySafelyAsync(TutorWithdrawalRequest w, Func<Task> send)
    {
        try
        {
            await send();
        }
        catch (Exception ex)
        {
            _logger.LogError(ex, "Không gửi được thông báo cho lệnh rút #{WithdrawalId}", w.WithdrawalId);
        }
    }

    /// <summary>False khi tiến trình khác vừa đổi trạng thái lệnh rút này; khi đó entity được nạp lại theo DB.</summary>
    private async Task<bool> TrySaveAsync(TutorWithdrawalRequest w)
    {
        try
        {
            await _db.SaveChangesAsync();
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            await _db.Entry(w).ReloadAsync();
            return false;
        }
    }

    /// <summary>payOS trả lời rõ là không nhận lệnh. Lỗi mạng, hết giờ chờ, 5xx, sai chữ ký... đều là chưa rõ kết quả.</summary>
    private static bool WasRefused(Exception ex, bool keyUsedBefore)
    {
        if (ex is not ApiException api)
            return false;
        if (!string.IsNullOrEmpty(api.ErrorCode))
            return api.ErrorCode != "00" && !Normalize(api.ErrorDescription).Contains("idempotency");
        // 4xx không kèm mã lỗi: với khóa đã gửi trước đó, có thể đây chính là lỗi trùng khóa.
        return !keyUsedBefore && (int?)api.StatusCode is 400 or 401 or 403 or 404 or 422 or 429;
    }

    /// <summary>Vì sao payOS không làm theo yêu cầu, viết để Admin biết phải sửa ở đâu.</summary>
    public static string DescribeError(Exception ex) => ex switch
    {
        ApiException { ErrorCode: { Length: > 0 } code, ErrorDescription: { Length: > 0 } description } => WithCode(description, code),
        ApiException { StatusCode: 401 or 403 } api =>
            $"payOS từ chối (HTTP {api.StatusCode}). Kiểm tra khóa PayOSPayout và IP máy chủ đã khai báo ở kênh chuyển tiền",
        ApiException { StatusCode: > 0 } api => $"payOS trả lỗi HTTP {api.StatusCode}", // SDK ghi 0 khi mất kết nối.
        _ => "payOS không phản hồi"
    };

    private static string WithCode(string error, string? code) =>
        string.IsNullOrWhiteSpace(code) ? error : $"{error} (mã {code})";

    /// <summary>
    /// Lỗi do tài khoản nhận. Lỗi không nhận ra được thì trả về cho Admin, vì từ chối nhầm sẽ hoàn ví
    /// trong khi sự cố nằm ở phía quỹ chi hộ.
    /// </summary>
    private static bool IsWrongRecipient(string? error)
    {
        var text = Normalize(error);
        if (Regex.IsMatch(text, "so du|balance|insufficient|tai khoan (nguon|chi ho)|source account"))
            return false;
        return Regex.IsMatch(text, @"tai khoan|\bstk\b|account|beneficiary")
            && Regex.IsMatch(text, @"khong tim thay|khong ton tai|khong hop le|khong dung|\bsai\b|da dong|not found|not exist|invalid|closed");
    }

    private static string Normalize(string? text)
    {
        var plain = new StringBuilder();
        foreach (var c in (text ?? "").Normalize(NormalizationForm.FormD))
        {
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark)
                plain.Append(c);
        }
        return plain.Replace('đ', 'd').Replace('Đ', 'D').ToString().ToLowerInvariant();
    }

    private static string? Trim(string? value, int max)
    {
        value = value?.Trim();
        return string.IsNullOrEmpty(value) ? null : value.Length <= max ? value : value[..max];
    }
}
