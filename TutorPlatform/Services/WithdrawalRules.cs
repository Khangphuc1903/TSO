using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;

namespace TutorPlatform.Services;

/// <summary>Quy tắc rút ví, Admin chỉnh trong tab Cấu hình. Thiếu hoặc nhập sai số thì dùng giá trị mặc định.</summary>
public sealed record WithdrawalRules(bool AutoEnabled, decimal Minimum, int MaximumPerDay, decimal AutoDailyLimit)
{
    private const string AutoEnabledKey = "AutoDisbursementEnabled";
    private const string MinimumKey = "MinimumWithdrawalAmount";
    private const string MaximumPerDayKey = "MaximumWithdrawalsPerDay";
    private const string AutoDailyLimitKey = "AutoDisbursementDailyLimit";
    private static readonly string[] Keys = [AutoEnabledKey, MinimumKey, MaximumPerDayKey, AutoDailyLimitKey];

    public static async Task<WithdrawalRules> LoadAsync(TutorPlatformDbContext db, CancellationToken ct = default)
    {
        var values = await db.PlatformSettings.AsNoTracking()
            .Where(s => Keys.Contains(s.SettingKey))
            .ToDictionaryAsync(s => s.SettingKey, s => s.SettingValue, ct);

        return new WithdrawalRules(
            // Có nhập mà không phải true/1 thì coi là tắt: không tự chuyển tiền khi cấu hình mơ hồ.
            !values.TryGetValue(AutoEnabledKey, out var auto) || auto.Trim().ToLowerInvariant() is "true" or "1",
            Number(MinimumKey, 100_000),
            (int)Number(MaximumPerDayKey, 2),
            Number(AutoDailyLimitKey, 3_000_000));

        // Chỉ lấy chữ số để "3.000.000" và "3000000" cho cùng kết quả.
        long Number(string key, long fallback) =>
            values.TryGetValue(key, out var raw)
            && long.TryParse(new string(raw.Where(char.IsAsciiDigit).ToArray()), out var value)
                ? value
                : fallback;
    }
}
