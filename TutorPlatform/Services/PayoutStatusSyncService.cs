namespace TutorPlatform.Services;

/// <summary>Cứ 5 giây hỏi payOS trạng thái các lệnh rút đang chuyển. Chỉ khi tiền đã tới thì gia sư mới được báo thành công.</summary>
public sealed class PayoutStatusSyncService : BackgroundService
{
    private static readonly TimeSpan Interval = TimeSpan.FromSeconds(5);

    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<PayoutStatusSyncService> _logger;

    public PayoutStatusSyncService(IServiceScopeFactory scopeFactory, ILogger<PayoutStatusSyncService> logger)
    {
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await SyncOnceAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Payout status sync failed");
            }

            await Task.Delay(Interval, stoppingToken);
        }
    }

    public async Task SyncOnceAsync(CancellationToken ct = default)
    {
        List<int> ids;
        using (var scope = _scopeFactory.CreateScope())
            ids = await scope.ServiceProvider.GetRequiredService<WithdrawalPayoutService>().ListDisbursingIdsAsync(ct);

        foreach (var id in ids)
        {
            // Mỗi lệnh một scope riêng để lỗi của lệnh này không ảnh hưởng lệnh khác.
            using var scope = _scopeFactory.CreateScope();
            try
            {
                await scope.ServiceProvider.GetRequiredService<WithdrawalPayoutService>().SyncAsync(id, ct);
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                _logger.LogWarning(ex, "Chưa cập nhật được trạng thái lệnh rút #{WithdrawalId}", id);
            }
        }
    }
}
