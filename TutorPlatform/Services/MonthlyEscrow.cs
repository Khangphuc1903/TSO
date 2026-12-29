using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

/// <summary>
/// Một kỳ học 1 tháng của một học viên với gia sư. Tiền của mọi buổi trong kỳ được giữ ký quỹ
/// và chỉ mở khóa cùng lúc, khi kỳ đã dạy xong.
/// </summary>
public sealed class EscrowCycle
{
    public const string InProgress = "InProgress";
    public const string Unlocked = "Unlocked";
    public const string FrozenByTutorCancel = "FrozenByTutorCancel";

    public EscrowCycle(int index, IReadOnlyList<Booking> bookings)
    {
        Index = index;
        Bookings = bookings;
        CompletedSessions = bookings.Count(b => b.Status == "Completed");
        OpenSessions = bookings.Count(IsOpen);
        TutorCancellations = bookings.Where(IsUnsettledTutorCancel).ToList();
    }

    /// <summary>Tháng thứ mấy của đợt đặt lịch (0 = tháng đầu).</summary>
    public int Index { get; }
    public IReadOnlyList<Booking> Bookings { get; }
    public int CompletedSessions { get; }
    /// <summary>Buổi chưa dạy xong: chờ gia sư, chờ thanh toán hoặc đã xác nhận.</summary>
    public int OpenSessions { get; }
    /// <summary>Số buổi phải dạy trong kỳ, không tính buổi đã hủy, bị từ chối hoặc nghỉ phép.</summary>
    public int TotalEffectiveSessions => CompletedSessions + OpenSessions;
    /// <summary>Buổi gia sư tự ý hủy mà Admin chưa đối soát.</summary>
    public IReadOnlyList<Booking> TutorCancellations { get; }

    public bool IsFrozen => TutorCancellations.Count > 0;
    public bool IsCompleted => CompletedSessions > 0 && OpenSessions == 0 && !IsFrozen;
    public string Status => IsFrozen ? FrozenByTutorCancel : IsCompleted ? Unlocked : InProgress;

    public static bool IsOpen(Booking b) => b.Status is "Pending" or "AwaitingTutor" or "Confirmed";

    /// <summary>
    /// Chỉ buổi "Cancelled" do chính gia sư hủy mới làm đóng băng kỳ. Buổi nghỉ phép (Excused) và đơn bị từ chối
    /// (Rejected) cũng ghi CancelledBy là gia sư khi gia sư bấm duyệt hoặc từ chối, nhưng đó không phải bỏ dạy.
    /// </summary>
    private static bool IsUnsettledTutorCancel(Booking b) =>
        !b.EscrowAdminReleased
        && (b.EscrowDisputeFrozen || (b.Status == "Cancelled" && b.CancelledBy == b.TutorId));
}

/// <summary>Quy tắc ký quỹ theo kỳ 1 tháng, dùng chung cho ví gia sư, đặt lịch, hủy lịch và trang Admin.</summary>
public static class MonthlyEscrow
{
    private const decimal TutorShareRate = 0.80m;

    /// <summary>
    /// Gom các buổi học thành kỳ 1 tháng. Buổi thuộc đợt đặt theo tháng dùng SeriesId và BillingCycleIndex đã gắn
    /// lúc đặt. Buổi cũ hoặc đặt lẻ gom theo học viên, gia sư, môn trong từng cửa sổ 1 tháng (xem BillingCycle).
    /// Phải đưa vào đủ mọi buổi, kể cả chưa thanh toán và đã hủy, thì trạng thái kỳ mới đúng.
    /// </summary>
    public static List<EscrowCycle> Group(IEnumerable<Booking> bookings)
    {
        var cycles = new List<EscrowCycle>();
        foreach (var course in bookings.Where(b => !IsSos(b)).GroupBy(b => (b.StudentId, b.TutorId, b.SubjectId)))
        {
            cycles.AddRange(course
                .Where(b => !string.IsNullOrEmpty(b.SeriesId))
                .GroupBy(b => (b.SeriesId, b.BillingCycleIndex))
                .Select(g => new EscrowCycle(g.Key.BillingCycleIndex, g.ToList())));

            var loose = course.Where(b => string.IsNullOrEmpty(b.SeriesId)).ToList();
            if (loose.Count == 0) continue;

            var firstBookingDateVn = loose.Min(b => VnDate(b.CreatedAt));
            var dates = loose.Select(b => b.ScheduledDate).Distinct().ToList();
            cycles.AddRange(loose
                .GroupBy(b => BillingCycle.IndexOf(b.ScheduledDate, firstBookingDateVn, dates))
                .Select(g => new EscrowCycle(g.Key, g.ToList())));
        }
        return cycles;
    }

    /// <summary>
    /// Buổi đặt lẻ mới có rơi vào kỳ đã mở khóa hoặc đang đóng băng không. Nếu có thì phải mở đợt mới:
    /// tiền đã mở khóa cho gia sư không được khóa lại chỉ vì học viên đặt thêm buổi.
    /// </summary>
    public static bool WouldJoinClosedCycle(IReadOnlyCollection<Booking> existing, Booking added)
    {
        var after = Group(existing.Append(added));
        if (after.Any(c => c.IsFrozen && c.Bookings.Contains(added)))
            return true;

        var stillUnlocked = UnlockedBookingIds(after);
        return UnlockedBookingIds(Group(existing)).Any(id => !stillUnlocked.Contains(id));
    }

    /// <summary>Kỳ học chứa buổi này, kèm thanh toán và hoàn tiền của mọi buổi trong kỳ. Null với ca SOS.</summary>
    public static async Task<EscrowCycle?> FindCycleAsync(TutorPlatformDbContext db, int bookingId, CancellationToken ct = default)
    {
        var target = await db.Bookings.AsNoTracking().FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);
        if (target == null || IsSos(target))
            return null;

        var course = await db.Bookings
            .Include(b => b.Payments).ThenInclude(p => p.Refunds)
            .Where(b => b.StudentId == target.StudentId && b.TutorId == target.TutorId && b.SubjectId == target.SubjectId)
            .ToListAsync(ct);
        return Group(course).FirstOrDefault(c => c.Bookings.Any(b => b.BookingId == bookingId));
    }

    public static bool IsSos(Booking b) => b.Location != null && b.Location.StartsWith("SOS:", StringComparison.Ordinal);

    public static DateOnly VnDate(DateTime utc) => DateOnly.FromDateTime(utc.AddHours(7));

    /// <summary>Học phí còn lại sau hoàn tiền, chia 80% cho gia sư và 20% phí nền tảng.</summary>
    public static (decimal Net, decimal TutorShare, decimal PlatformFee) Split(Payment payment)
    {
        if (payment.Status is not ("Success" or "Refunded" or "PartiallyRefunded"))
            return default;
        return Split(payment.Amount - payment.Refunds.Sum(r => r.Amount));
    }

    public static (decimal Net, decimal TutorShare, decimal PlatformFee) Split(decimal net)
    {
        if (net <= 0) return default;
        var share = Math.Round(net * TutorShareRate, 0, MidpointRounding.AwayFromZero);
        return (net, share, net - share);
    }

    /// <summary>80% học phí của kỳ: phần đã mở khóa nếu kỳ hoàn tất, ngược lại là phần đang giữ ký quỹ.</summary>
    public static decimal TutorShareOf(EscrowCycle cycle) =>
        cycle.IsCompleted ? ShareOf(cycle.Bookings.Where(b => b.Status == "Completed")) : HeldShareOf(cycle);

    /// <summary>80% học phí của kỳ còn giữ ký quỹ, chưa vào ví gia sư.</summary>
    public static decimal HeldShareOf(EscrowCycle cycle) =>
        ShareOf(cycle.Bookings.Where(b => HoldsMoney(b) && !(cycle.IsCompleted && b.Status == "Completed")));

    /// <summary>Buổi đã hủy hoặc bị từ chối không còn giữ tiền cho gia sư.</summary>
    public static bool HoldsMoney(Booking b) => b.Status is not ("Cancelled" or "Rejected");

    // Buổi Admin đã trả trực tiếp cho gia sư (TutorPaidAt) không còn nằm trong ký quỹ hay ví.
    private static decimal ShareOf(IEnumerable<Booking> bookings) => bookings
        .SelectMany(b => b.Payments)
        .Where(p => p.TutorPaidAt == null)
        .Sum(p => Split(p).TutorShare);

    private static HashSet<int> UnlockedBookingIds(IEnumerable<EscrowCycle> cycles) =>
        cycles.Where(c => c.IsCompleted)
            .SelectMany(c => c.Bookings)
            .Where(b => b.Status == "Completed")
            .Select(b => b.BookingId)
            .ToHashSet();
}
