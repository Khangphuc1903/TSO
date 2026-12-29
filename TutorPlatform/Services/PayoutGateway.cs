using System.Globalization;
using System.Net;
using System.Text.Json;
using PayOS;
using PayOS.Models;
using PayOS.Models.V1.Payouts;
using PayOS.Models.V1.PayoutsAccount;

namespace TutorPlatform.Services;

/// <summary>Kênh chi hộ. Tách interface để máy dev chạy giả lập và để test không gọi payOS thật.</summary>
public interface IPayoutGateway
{
    /// <summary>False khi chưa cấu hình khóa: không gọi được payOS, mọi lệnh rút phải chờ Admin.</summary>
    bool IsReady { get; }

    Task<Payout> CreateAsync(PayoutRequest request, string idempotencyKey, CancellationToken ct = default);

    Task<Payout> GetAsync(string payoutId, CancellationToken ct = default);

    /// <summary>Tìm lệnh chi theo referenceId. Null khi payOS chưa từng nhận lệnh này.</summary>
    Task<Payout?> FindByReferenceAsync(string referenceId, CancellationToken ct = default);

    Task<PayoutAccountInfo> GetBalanceAsync(CancellationToken ct = default);
}

/// <summary>Chuyển tiền thật qua payOS Payout SDK.</summary>
public sealed class PayOSPayoutGateway : IPayoutGateway
{
    /// <summary>Quá thời gian này không có phản hồi thì coi là chưa rõ kết quả.</summary>
    public const int TimeoutMs = 25_000;

    private readonly PayOSClient? _client;

    public PayOSPayoutGateway(string? clientId, string? apiKey, string? checksumKey, string? baseUrl = null)
    {
        if (string.IsNullOrWhiteSpace(clientId) || string.IsNullOrWhiteSpace(apiKey) || string.IsNullOrWhiteSpace(checksumKey))
            return;
        _client = new PayOSClient(new PayOSOptions
        {
            ClientId = clientId.Trim(),
            ApiKey = apiKey.Trim(),
            ChecksumKey = checksumKey.Trim(),
            BaseUrl = baseUrl!, // Null thì SDK dùng địa chỉ mặc định của payOS.
            // Đặt ở đây vì SDK 2.1.0 bỏ qua TimeoutMs của từng request.
            TimeoutMs = TimeoutMs,
            HttpClient = new HttpClient(new KeepErrorBodyHandler(new SocketsHttpHandler
            {
                AllowAutoRedirect = false,
                UseCookies = false,
                PooledConnectionLifetime = TimeSpan.FromMinutes(15)
            }))
        });
    }

    public bool IsReady => _client != null;

    private PayOSClient Client => _client
        ?? throw new InvalidOperationException("Chưa cấu hình kênh chi hộ payOS (PayOSPayout:ClientId, ApiKey, ChecksumKey).");

    // Không để SDK tự gửi lại lệnh chuyển tiền: kết quả chưa rõ thì phải đối soát theo referenceId trước.
    public Task<Payout> CreateAsync(PayoutRequest request, string idempotencyKey, CancellationToken ct = default) =>
        Client.Payouts.CreateAsync(request, idempotencyKey,
            new RequestOptions<Payout> { MaxRetries = 0, CancellationToken = ct });

    public Task<Payout> GetAsync(string payoutId, CancellationToken ct = default) =>
        Client.Payouts.GetAsync(payoutId, Options(ct));

    public async Task<Payout?> FindByReferenceAsync(string referenceId, CancellationToken ct = default)
    {
        var page = await Client.Payouts.ListAsync(new GetPayoutListParam { ReferenceId = referenceId, Limit = 10 }, Options(ct));
        // So lại mã tham chiếu, phòng khi payOS bỏ qua bộ lọc và trả về lệnh chi của người khác.
        return page.Data.FirstOrDefault(p => p.ReferenceId == referenceId);
    }

    public Task<PayoutAccountInfo> GetBalanceAsync(CancellationToken ct = default) =>
        Client.PayoutsAccount.GetBalanceAsync(Options(ct));

    private static RequestOptions Options(CancellationToken ct) => new() { MaxRetries = 1, CancellationToken = ct };

    /// <summary>
    /// SDK 2.1.0 bỏ nội dung của phản hồi 4xx, Admin chỉ còn thấy "API request failed". Khi payOS trả lỗi dạng
    /// { code, desc } thì đổi mã HTTP về 200 để SDK đọc được mã lỗi và mô tả.
    /// </summary>
    private sealed class KeepErrorBodyHandler(HttpMessageHandler inner) : DelegatingHandler(inner)
    {
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct)
        {
            var response = await base.SendAsync(request, ct);
            if ((int)response.StatusCode is < 400 or >= 500 or 408 or 429)
                return response;
            if (HasErrorCode(await response.Content.ReadAsStringAsync(ct)))
                response.StatusCode = HttpStatusCode.OK;
            return response;
        }

        private static bool HasErrorCode(string body)
        {
            try
            {
                using var json = JsonDocument.Parse(body);
                return json.RootElement.ValueKind == JsonValueKind.Object
                    && json.RootElement.TryGetProperty("code", out var code)
                    && code.ValueKind == JsonValueKind.String
                    && code.GetString() is { Length: > 0 } value
                    && value != "00";
            }
            catch (JsonException)
            {
                return false;
            }
        }
    }
}

/// <summary>
/// Giả lập cho máy dev, không có tiền nào được chuyển: Received, sau 2 giây là Processing, sau 5 giây là Succeeded.
/// Thời điểm tạo nằm trong mã lệnh chi nên khởi động lại backend vẫn theo dõi tiếp được.
/// </summary>
public sealed class SandboxDelayPayoutGateway : IPayoutGateway
{
    private const string IdPrefix = "sandbox-";

    public bool IsReady => true;

    public Task<Payout> CreateAsync(PayoutRequest request, string idempotencyKey, CancellationToken ct = default) =>
        Task.FromResult(Build(DateTimeOffset.UtcNow, request.ReferenceId));

    public Task<Payout> GetAsync(string payoutId, CancellationToken ct = default)
    {
        var parts = payoutId.StartsWith(IdPrefix, StringComparison.Ordinal) ? payoutId[IdPrefix.Length..].Split('-', 2) : [];
        if (parts.Length != 2 || !long.TryParse(parts[0], NumberStyles.None, CultureInfo.InvariantCulture, out var createdMs))
            throw new InvalidOperationException($"Lệnh chi {payoutId} không do chế độ giả lập SandboxDelay tạo ra.");
        return Task.FromResult(Build(DateTimeOffset.FromUnixTimeMilliseconds(createdMs), parts[1]));
    }

    public Task<Payout?> FindByReferenceAsync(string referenceId, CancellationToken ct = default) =>
        Task.FromResult<Payout?>(null);

    public Task<PayoutAccountInfo> GetBalanceAsync(CancellationToken ct = default) =>
        Task.FromResult(new PayoutAccountInfo
        {
            AccountNumber = "SANDBOX", AccountName = "QUY CHI HO GIA LAP", Currency = "VND", Balance = "100000000"
        });

    private static Payout Build(DateTimeOffset createdAt, string referenceId)
    {
        var elapsed = DateTimeOffset.UtcNow - createdAt;
        var state = elapsed < TimeSpan.FromSeconds(2) ? PayoutTransactionState.Received
            : elapsed < TimeSpan.FromSeconds(5) ? PayoutTransactionState.Processing
            : PayoutTransactionState.Succeeded;
        var createdMs = createdAt.ToUnixTimeMilliseconds();
        return new Payout
        {
            Id = $"{IdPrefix}{createdMs}-{referenceId}",
            ReferenceId = referenceId,
            ApprovalState = state == PayoutTransactionState.Succeeded ? PayoutApprovalState.Completed : PayoutApprovalState.Processing,
            Transactions =
            [
                new PayoutTransaction
                {
                    ReferenceId = referenceId,
                    State = state,
                    Reference = state == PayoutTransactionState.Succeeded ? $"SANDBOX{createdMs}" : null,
                    ToAccountName = state == PayoutTransactionState.Succeeded ? "TAI KHOAN GIA LAP" : null
                }
            ]
        };
    }
}

/// <summary>Mã ngân hàng trong src/components/BankAccountManager.jsx sang mã BIN Napas 6 số (toBin của lệnh chi).</summary>
public static class NapasBins
{
    private static readonly Dictionary<string, string> ByCode = new(StringComparer.OrdinalIgnoreCase)
    {
        ["MB"] = "970422",
        ["VCB"] = "970436",
        ["TCB"] = "970407",
        ["BIDV"] = "970418",
        ["ICB"] = "970415",
        ["ACB"] = "970416",
        ["TPB"] = "970423",
        ["VPB"] = "970432",
        ["VBA"] = "970405",
        ["OCB"] = "970448",
        ["STB"] = "970403",
        ["VIB"] = "970441",
        ["SHB"] = "970443",
        ["HDB"] = "970437",
        ["MSB"] = "970426",
        ["LPB"] = "970449",
        ["SEAB"] = "970440",
        ["BVB"] = "970454",
        ["CAKE"] = "546034",
        ["TIMO"] = "963388"
    };

    public static IReadOnlyCollection<string> Codes => ByCode.Keys;

    public static string? Find(string? bankCode) =>
        bankCode != null && ByCode.TryGetValue(bankCode.Trim(), out var bin) ? bin : null;
}
