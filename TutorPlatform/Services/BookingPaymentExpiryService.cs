namespace TutorPlatform.Services;

public sealed class BookingPaymentExpiryService : BackgroundService
{
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<BookingPaymentExpiryService> _logger;

    public BookingPaymentExpiryService(IServiceScopeFactory scopeFactory, ILogger<BookingPaymentExpiryService> logger)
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
                using var scope = _scopeFactory.CreateScope();
                var bookings = scope.ServiceProvider.GetRequiredService<BookingService>();
                await bookings.RemindUpcomingPaymentDeadlinesAsync(stoppingToken);
                var cancelled = await bookings.CancelExpiredUnpaidBookingsAsync(stoppingToken);
                if (cancelled > 0)
                {
                    _logger.LogInformation("Auto-cancelled {Count} unpaid bookings past their payment deadline.", cancelled);
                }
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Booking payment expiry processing failed");
            }

            await Task.Delay(TimeSpan.FromMinutes(1), stoppingToken);
        }
    }
}
