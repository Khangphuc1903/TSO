using System.Data;
using System.Text.Json.Serialization;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;
using Npgsql;
using TutorPlatform.Datas;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class CreateWithdrawalRequestDto
{
    public decimal Amount { get; set; }
    public string? Note { get; set; }
}

public class RejectWithdrawalDto
{
    public string? Reason { get; set; }
}

public class ReleaseFrozenCycleDto
{
    /// <summary>Một buổi bất kỳ trong kỳ cần mở (BookingId trong danh sách kỳ bị đóng băng).</summary>
    public int BookingId { get; set; }
    public string? Reason { get; set; }
}

public class WalletLedgerItemDto
{
    public string Kind { get; set; } = string.Empty; // BookingCompleted, BookingEscrow, SosCompleted, DirectPayout, Withdrawal
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public decimal GrossAmount { get; set; }
    public decimal PlatformFee { get; set; }
    public decimal NetAmount { get; set; }
    public string Direction { get; set; } = "In"; // In, Hold, Out
    /// <summary>Unlocked, MonthlyEscrow, FrozenDropout, Escrow, Paid hoặc trạng thái lệnh rút.</summary>
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    /// <summary>Lúc học viên thanh toán (UTC); null với yêu cầu rút tiền.</summary>
    public DateTime? PaidAt { get; set; }
    public string? ProofUrl { get; set; }
}

/// <summary>Tiến độ một kỳ học 1 tháng của một học viên.</summary>
public class MonthlyCycleDto
{
    /// <summary>Buổi đại diện cho kỳ, dùng khi Admin mở khóa kỳ bị đóng băng.</summary>
    public int BookingId { get; set; }
    public string SubjectName { get; set; } = string.Empty;
    public string StudentName { get; set; } = string.Empty;
    /// <summary>Ví dụ: "Tháng 1 (05/01/2027 – 28/01/2027)", tính từ buổi đầu tới buổi cuối của kỳ.</summary>
    public string CycleLabel { get; set; } = string.Empty;
    public int CompletedSessions { get; set; }
    public int TotalEffectiveSessions { get; set; }
    /// <summary>Số buổi gia sư tự hủy đang chờ Admin đối soát.</summary>
    public int TutorCancelledSessions { get; set; }
    /// <summary>80% học phí của kỳ: đang giữ ký quỹ, hoặc đã vào ví nếu CycleStatus là Unlocked.</summary>
    public decimal LockedOrUnlockedNetAmount { get; set; }
    /// <summary>InProgress, Unlocked hoặc FrozenByTutorCancel.</summary>
    public string CycleStatus { get; set; } = string.Empty;
}

public class FrozenCycleDto : MonthlyCycleDto
{
    public int TutorId { get; set; }
    public string TutorName { get; set; } = string.Empty;
    public List<TutorCancellationDto> TutorCancellations { get; set; } = new();
}

public class TutorCancellationDto
{
    public int BookingId { get; set; }
    public DateOnly ScheduledDate { get; set; }
    public DateTime? CancelledAt { get; set; }
    public string? Reason { get; set; }
}

public class TutorWithdrawalDto
{
    public int WithdrawalId { get; set; }
    public int TutorId { get; set; }
    public string? TutorName { get; set; }
    public string? TutorEmail { get; set; }
    public decimal Amount { get; set; }
    public string BankCode { get; set; } = string.Empty;
    public string BankName { get; set; } = string.Empty;
    public string AccountNumber { get; set; } = string.Empty;
    public string AccountHolderName { get; set; } = string.Empty;
    public string? QrCodeUrl { get; set; }
    /// <summary>Pending (chờ Admin), Disbursing (đang chuyển), Approved (tiền đã tới), Rejected (đã hoàn ví).</summary>
    public string Status { get; set; } = "Pending";
    /// <summary>1 Đang xác nhận, 2 Xét duyệt, 3 Đang chuyển Napas 247, 4 Rút tiền thành công.</summary>
    public int ProgressStep { get; set; }
    public string? DisbursementMode { get; set; }
    public string? PayOsTransactionState { get; set; }
    public string? BankReferenceId { get; set; }
    public string? VerifiedAccountName { get; set; }
    /// <summary>Lý do hệ thống chưa chuyển được. Chỉ trả về cho Admin.</summary>
    public string? DisbursementError { get; set; }
    public DateTime? SubmittedToBankAt { get; set; }
    public string? Note { get; set; }
    public string? ProofUrl { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public DateTime CreatedAt { get; set; }

    public static TutorWithdrawalDto ForTutor(TutorWithdrawalRequest w) => new()
    {
        WithdrawalId = w.WithdrawalId,
        TutorId = w.TutorId,
        Amount = w.Amount,
        BankCode = w.BankCode,
        BankName = w.BankName,
        AccountNumber = w.AccountNumber,
        AccountHolderName = w.AccountHolderName,
        QrCodeUrl = w.QrCodeUrl,
        Status = w.Status,
        ProgressStep = w.ProgressStep,
        DisbursementMode = w.DisbursementMode,
        PayOsTransactionState = w.PayOsTransactionState,
        BankReferenceId = w.BankReferenceId,
        VerifiedAccountName = w.VerifiedAccountName,
        SubmittedToBankAt = Utc(w.SubmittedToBankAt),
        Note = w.Note,
        ProofUrl = w.ProofUrl,
        ProcessedAt = Utc(w.ProcessedAt),
        CreatedAt = DateTime.SpecifyKind(w.CreatedAt, DateTimeKind.Utc)
    };

    public static TutorWithdrawalDto ForAdmin(TutorWithdrawalRequest w)
    {
        var dto = ForTutor(w);
        dto.TutorName = w.Tutor?.FullName;
        dto.TutorEmail = w.Tutor?.Email;
        dto.DisbursementError = w.DisbursementError;
        return dto;
    }

    private static DateTime? Utc(DateTime? value) =>
        value.HasValue ? DateTime.SpecifyKind(value.Value, DateTimeKind.Utc) : null;
}

public class TutorWalletSummaryDto
{
    public decimal AvailableBalance { get; set; }
    public decimal EscrowBalance { get; set; }
    /// <summary>Tiền của các lệnh rút đang chờ duyệt hoặc đang chuyển, đã trừ khỏi số dư khả dụng.</summary>
    public decimal PendingWithdrawalAmount { get; set; }
    public decimal TotalWithdrawn { get; set; }
    public decimal TotalEarned { get; set; }
    public decimal TotalPlatformFee { get; set; }
    public decimal MinimumWithdrawal { get; set; }
    public int MaximumWithdrawalsPerDay { get; set; }
    public int WithdrawalsToday { get; set; }
    public bool AutoDisbursementEnabled { get; set; }
    public decimal AutoDisbursementDailyLimit { get; set; }
    public object? LinkedBank { get; set; }
    public List<MonthlyCycleDto> MonthlyCycles { get; set; } = new();
    public List<TutorWithdrawalDto> Withdrawals { get; set; } = new();
    public List<WalletLedgerItemDto> Ledger { get; set; } = new();

    /// <summary>Tiền đã mở khóa trừ mọi lệnh rút; âm khi đã rút trước một khoản mà nay bị khóa hoặc hoàn lại.</summary>
    [JsonIgnore]
    public decimal BalanceAfterWithdrawals { get; set; }
    [JsonIgnore]
    public decimal WithdrawnTodayAmount { get; set; }
}

public class WalletService
{
    private const int UnlockedCyclesShown = 30;
    /// <summary>
    /// Ở mức Serializable, DB có thể hủy giao dịch của cả những gia sư khác nhau rút cùng lúc (nhất là PostgreSQL),
    /// nên chạy lại vài lần trước khi báo bận.
    /// </summary>
    private const int ReserveAttempts = 8;

    private readonly TutorPlatformDbContext _db;
    private readonly NotificationService _notifications;
    private readonly WithdrawalPayoutService? _payouts;

    /// <param name="payouts">Null thì không tự chuyển tiền được, mọi lệnh rút chờ Admin chuyển tay.</param>
    public WalletService(TutorPlatformDbContext db, NotificationService notifications, WithdrawalPayoutService? payouts = null)
    {
        _db = db;
        _notifications = notifications;
        _payouts = payouts;
    }

    public async Task<TutorWalletSummaryDto> GetTutorWalletAsync(int tutorId, CancellationToken ct = default)
    {
        // Lấy cả buổi chưa thanh toán và đã hủy, vì chúng quyết định kỳ tháng đã dạy xong hay chưa.
        var bookings = await EscrowBookings()
            .AsNoTracking()
            .Include(b => b.Subject)
            .Include(b => b.Student)
            .Where(b => b.TutorId == tutorId)
            .ToListAsync(ct);

        var sosSessions = await _db.SosSessions
            .AsNoTracking()
            .Include(s => s.Request).ThenInclude(r => r.Subject)
            .Include(s => s.Student)
            .Where(s => s.TutorId == tutorId && s.Request.PaymentStatus == "Paid")
            .OrderByDescending(s => s.EndedAt ?? s.StartedAt)
            .ToListAsync(ct);

        var withdrawals = await _db.TutorWithdrawalRequests
            .AsNoTracking()
            .Where(w => w.TutorId == tutorId)
            .OrderByDescending(w => w.CreatedAt)
            .ToListAsync(ct);

        var linkedBank = await FindBankAsync(tutorId, ct);
        var rules = await WithdrawalRules.LoadAsync(_db, ct);

        decimal unlockedTutorRevenue = 0m;
        decimal escrowBalance = 0m;
        decimal directPaidOut = 0m;
        decimal totalPlatformFee = 0m;
        var ledger = new List<WalletLedgerItemDto>();
        var cycles = MonthlyEscrow.Group(bookings);

        foreach (var cycle in cycles)
        foreach (var booking in cycle.Bookings)
        foreach (var p in booking.Payments)
        {
            var (net, tutorShare, platformFee) = MonthlyEscrow.Split(p);
            if (net <= 0) continue;
            totalPlatformFee += platformFee;

            var subjectName = booking.Subject?.SubjectName ?? "Buổi học";
            var studentName = booking.Student?.FullName ?? "Học viên";
            var item = new WalletLedgerItemDto
            {
                GrossAmount = net,
                PlatformFee = platformFee,
                NetAmount = tutorShare,
                PaidAt = p.PaidAt
            };

            if (p.TutorPaidAt != null)
            {
                directPaidOut += tutorShare;
                item.Kind = "DirectPayout";
                item.Title = $"Chi trả trực tiếp buổi #{booking.BookingId} ({subjectName})";
                item.Description = $"Học viên {studentName} · Admin đã chuyển khoản trực tiếp (80% học phí).";
                item.Direction = "Out";
                item.Status = "Paid";
                item.CreatedAt = p.TutorPaidAt.Value;
                item.ProofUrl = p.PayoutProofUrl;
            }
            else if (booking.Status == "Completed" && cycle.IsCompleted)
            {
                unlockedTutorRevenue += tutorShare;
                item.Kind = "BookingCompleted";
                item.Title = $"Hoàn thành buổi #{booking.BookingId} ({subjectName})";
                item.Description = $"Học viên {studentName} · Kỳ tháng đã dạy đủ {cycle.CompletedSessions}/{cycle.TotalEffectiveSessions} buổi, 80% học phí đã vào ví khả dụng.";
                item.Direction = "In";
                item.Status = "Unlocked";
                item.CreatedAt = booking.CompletedAt ?? p.PaidAt ?? p.CreatedAt;
            }
            else if (MonthlyEscrow.HoldsMoney(booking))
            {
                escrowBalance += tutorShare;
                item.Kind = "BookingEscrow";
                item.Title = booking.Status == "Completed"
                    ? $"Đã dạy buổi #{booking.BookingId} ({subjectName})"
                    : $"Ký quỹ buổi #{booking.BookingId} ({subjectName})";
                item.Direction = "Hold";
                item.CreatedAt = p.PaidAt ?? p.CreatedAt;
                (item.Status, item.Description) = cycle.Status switch
                {
                    EscrowCycle.FrozenByTutorCancel => ("FrozenDropout",
                        $"Học viên {studentName} · Kỳ tháng bị đóng băng vì gia sư hủy buổi giữa kỳ — Chờ Admin đối soát"),
                    EscrowCycle.InProgress => ("MonthlyEscrow",
                        $"Học viên {studentName} · Đã dạy {cycle.CompletedSessions}/{cycle.TotalEffectiveSessions} buổi của kỳ tháng — Mở khóa toàn bộ khi hoàn tất đủ kỳ 1 tháng"),
                    // Kỳ đã mở khóa nhưng buổi này nghỉ phép mà học phí chưa hoàn cho học viên.
                    _ => ("Escrow", $"Học viên {studentName} · Buổi nghỉ phép, học phí đang chờ đối soát")
                };
            }
            else
            {
                continue; // Buổi đã hủy: phần học phí không hoàn không thuộc về gia sư.
            }
            ledger.Add(item);
        }

        var nowUtc = DateTime.UtcNow;
        foreach (var s in sosSessions)
        {
            var (_, tutorShare, platformFee) = MonthlyEscrow.Split(s.FeeAmount);
            totalPlatformFee += platformFee;

            var subjectName = s.Request?.Subject?.SubjectName ?? "SOS";
            var studentName = s.Student?.FullName ?? "Học viên";
            // Chỉ TutorPaidAt chứng minh admin đã chuyển tiền. Dữ liệu cũ ghi PayoutStatus = "Paid"
            // ngay khi gia sư nhận ca, nên không dùng cột đó để tính tiền.
            var isPaidDirectly = s.TutorPaidAt != null;
            var isDone = s.EndedAt != null || s.EndsAt <= nowUtc;

            if (isPaidDirectly)
            {
                directPaidOut += tutorShare;
                ledger.Add(new WalletLedgerItemDto
                {
                    Kind = "DirectPayout",
                    Title = $"Chi trả SOS #{s.SessionId} ({subjectName})",
                    Description = $"Học viên {studentName} · Đã chuyển khoản trực tiếp.",
                    GrossAmount = s.FeeAmount,
                    PlatformFee = platformFee,
                    NetAmount = tutorShare,
                    Direction = "Out",
                    Status = "Paid",
                    CreatedAt = s.TutorPaidAt ?? s.EndedAt ?? s.StartedAt,
                    PaidAt = s.Request?.PaidAt,
                    ProofUrl = s.PayoutProofUrl
                });
            }
            else if (isDone)
            {
                unlockedTutorRevenue += tutorShare;
                ledger.Add(new WalletLedgerItemDto
                {
                    Kind = "SosCompleted",
                    Title = $"Hoàn thành SOS #{s.SessionId} ({subjectName})",
                    Description = $"Học viên {studentName} · Cộng 80% thù lao vào ví khả dụng.",
                    GrossAmount = s.FeeAmount,
                    PlatformFee = platformFee,
                    NetAmount = tutorShare,
                    Direction = "In",
                    Status = "Unlocked",
                    CreatedAt = s.EndedAt ?? s.EndsAt ?? s.StartedAt,
                    PaidAt = s.Request?.PaidAt
                });
            }
            else
            {
                escrowBalance += tutorShare;
                ledger.Add(new WalletLedgerItemDto
                {
                    Kind = "BookingEscrow",
                    Title = $"Ký quỹ SOS #{s.SessionId} ({subjectName})",
                    Description = $"Học viên {studentName} đã thanh toán · Phiên SOS đang diễn ra.",
                    GrossAmount = s.FeeAmount,
                    PlatformFee = platformFee,
                    NetAmount = tutorShare,
                    Direction = "Hold",
                    Status = "Escrow",
                    CreatedAt = s.StartedAt,
                    PaidAt = s.Request?.PaidAt
                });
            }
        }

        var pendingWithdrawals = withdrawals.Where(w => w.Status is "Pending" or "Disbursing").Sum(w => w.Amount);
        var approvedWithdrawals = withdrawals.Where(w => w.Status == "Approved").Sum(w => w.Amount);
        var balance = unlockedTutorRevenue - pendingWithdrawals - approvedWithdrawals;

        var todayVn = MonthlyEscrow.VnDate(nowUtc);
        var today = withdrawals.Where(w => w.Status != "Rejected" && MonthlyEscrow.VnDate(w.CreatedAt) == todayVn).ToList();

        foreach (var w in withdrawals)
        {
            ledger.Add(new WalletLedgerItemDto
            {
                Kind = "Withdrawal",
                Title = $"Yêu cầu rút tiền #{w.WithdrawalId} về {w.BankCode}",
                Description = w.Status switch
                {
                    "Approved" => $"Đã chuyển về {w.AccountNumber} ({w.VerifiedAccountName ?? w.AccountHolderName})."
                        + (w.BankReferenceId == null ? "" : $" Mã giao dịch: {w.BankReferenceId}."),
                    "Rejected" => $"Bị từ chối ({w.Note ?? "Đã hoàn trả lại số dư khả dụng"}).",
                    "Disbursing" => $"Đang chuyển Napas 247 về {w.AccountNumber} ({w.AccountHolderName}).",
                    _ => $"Đang chờ Admin duyệt chuyển về {w.AccountNumber} ({w.AccountHolderName})."
                },
                GrossAmount = w.Amount,
                PlatformFee = 0,
                NetAmount = w.Amount,
                Direction = w.Status == "Rejected" ? "In" : "Out",
                Status = w.Status,
                CreatedAt = w.ProcessedAt ?? w.CreatedAt,
                ProofUrl = w.ProofUrl
            });
        }

        return new TutorWalletSummaryDto
        {
            AvailableBalance = Math.Max(0m, balance),
            BalanceAfterWithdrawals = balance,
            EscrowBalance = escrowBalance,
            PendingWithdrawalAmount = pendingWithdrawals,
            TotalWithdrawn = approvedWithdrawals + directPaidOut,
            TotalEarned = unlockedTutorRevenue + directPaidOut,
            TotalPlatformFee = totalPlatformFee,
            MinimumWithdrawal = rules.Minimum,
            MaximumWithdrawalsPerDay = rules.MaximumPerDay,
            WithdrawalsToday = today.Count,
            WithdrawnTodayAmount = today.Sum(w => w.Amount),
            AutoDisbursementEnabled = rules.AutoEnabled,
            AutoDisbursementDailyLimit = rules.AutoDailyLimit,
            LinkedBank = linkedBank == null ? null : new
            {
                linkedBank.Id,
                linkedBank.BankCode,
                linkedBank.BankName,
                linkedBank.AccountNumber,
                linkedBank.AccountHolderName,
                linkedBank.QrCodeUrl
            },
            MonthlyCycles = ListCycles(cycles),
            Withdrawals = withdrawals.Select(TutorWithdrawalDto.ForTutor).ToList(),
            Ledger = ledger.OrderByDescending(l => l.CreatedAt).Take(60).ToList()
        };
    }

    public async Task<(bool Success, int StatusCode, string Message, TutorWithdrawalDto? Data)> CreateWithdrawalRequestAsync(
        int tutorId,
        CreateWithdrawalRequestDto dto,
        CancellationToken ct = default)
    {
        var rules = await WithdrawalRules.LoadAsync(_db, ct);
        var amount = Math.Round(dto.Amount, 0, MidpointRounding.AwayFromZero);
        if (amount < rules.Minimum)
            return (false, StatusCodes.Status400BadRequest, $"Số tiền rút tối thiểu là {rules.Minimum:N0} ₫.", null);

        var bank = await FindBankAsync(tutorId, ct);
        if (bank == null)
            return (false, StatusCodes.Status400BadRequest, "Bạn chưa liên kết tài khoản ngân hàng nhận tiền. Vui lòng cập nhật tài khoản ngân hàng trước khi rút.", null);

        TutorWithdrawalRequest? req;
        string? refusal;
        bool withinAutoLimit;
        for (var attempt = 1; ; attempt++)
        {
            try
            {
                (req, refusal, withinAutoLimit) = await ReserveAsync(tutorId, amount, dto.Note, bank, rules, ct);
                break;
            }
            catch (Exception ex) when (IsTransactionConflict(ex))
            {
                if (attempt == ReserveAttempts)
                {
                    return (false, StatusCodes.Status409Conflict,
                        "Hệ thống đang xử lý nhiều lệnh rút cùng lúc. Vui lòng thử lại sau ít giây.", null);
                }
                // Cả giao dịch đã bị hủy và chưa gọi payOS nên chạy lại từ đầu là an toàn.
                _db.ChangeTracker.Clear();
                await Task.Delay(Random.Shared.Next(20, 80) * attempt, ct);
            }
        }
        if (req == null)
            return (false, StatusCodes.Status400BadRequest, refusal!, null);

        // Từ đây lệnh rút đã được ghi nhận: không dùng ct nữa để việc đóng trình duyệt không làm dở dang.
        if (req.Status == "Disbursing")
        {
            await _payouts!.PushProgressAsync(req);
            await _payouts.SubmitAsync(req);
            var sent = TutorWithdrawalDto.ForTutor(req);
            return req.Status switch
            {
                "Disbursing" => (true, StatusCodes.Status201Created,
                    $"Đang chuyển {amount:N0} ₫ về {bank.BankCode} ({bank.AccountNumber}). Trang này sẽ báo khi tiền vào tài khoản.", sent),
                "Rejected" => (false, StatusCodes.Status400BadRequest,
                    $"{req.Note}. {amount:N0} ₫ đã hoàn về ví, hãy sửa lại tài khoản nhận tiền rồi rút lại.", sent),
                _ => (true, StatusCodes.Status201Created,
                    $"Đã ghi nhận lệnh rút {amount:N0} ₫ nhưng chưa tự chuyển được. Admin sẽ kiểm tra và chuyển lại.", sent)
            };
        }

        if (_payouts != null)
            await _payouts.PushProgressAsync(req);
        var why = rules.AutoEnabled && !withinAutoLimit
            ? $"Tổng tiền rút hôm nay vượt {rules.AutoDailyLimit:N0} ₫ nên cần Admin duyệt. Duyệt xong hệ thống chuyển ngay."
            : "Admin sẽ duyệt và chuyển khoản.";
        await _notifications.NotifyAsync(
            tutorId,
            "WithdrawalRequested",
            "Đã gửi yêu cầu rút tiền",
            $"Yêu cầu rút {amount:N0} ₫ về {bank.BankCode} ({bank.AccountNumber}) đang chờ Admin duyệt.",
            "Withdrawal",
            req.WithdrawalId);
        await _notifications.NotifyAdminsAsync(
            "WithdrawalNeedsAdmin",
            "Có lệnh rút tiền chờ duyệt",
            $"Gia sư #{tutorId} rút {amount:N0} ₫ về {bank.BankCode} ({bank.AccountNumber})."
                + (req.DisbursementError == null ? "" : $" {req.DisbursementError}"),
            "Withdrawal",
            req.WithdrawalId);

        return (true, StatusCodes.Status201Created, $"Đã gửi yêu cầu rút {amount:N0} ₫. {why}", TutorWithdrawalDto.ForTutor(req));
    }

    /// <summary>
    /// Kiểm tra số dư, số lần rút rồi ghi lệnh rút, tất cả trong một giao dịch khóa ví để hai lệnh gửi cùng lúc
    /// không cùng thấy một số dư. Request null kèm Refusal là lý do không cho rút.
    /// </summary>
    private async Task<(TutorWithdrawalRequest? Request, string? Refusal, bool WithinAutoLimit)> ReserveAsync(
        int tutorId, decimal amount, string? note, UserBankAccount bank, WithdrawalRules rules, CancellationToken ct)
    {
        await using var tx = (_db.Database.IsSqlServer() || _db.Database.IsNpgsql())
            ? await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct)
            : null;
        if (_db.Database.IsSqlServer())
        {
            // SQL Server khóa cả khoảng trống giữa hai gia sư liền kề trong bảng lệnh rút. Xếp hàng chung ở đây
            // thì các gia sư rút cùng lúc không deadlock lẫn nhau.
            await _db.Database.ExecuteSqlRawAsync(
                "EXEC sp_getapplock @Resource = N'TutorWithdrawal', @LockMode = N'Exclusive', @LockOwner = N'Transaction'", ct);
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"UPDATE dbo.TutorProfiles WITH (UPDLOCK, HOLDLOCK) SET UpdatedAt = UpdatedAt WHERE TutorId = {tutorId}",
                ct);
        }
        else if (_db.Database.IsNpgsql())
        {
            await _db.Database.ExecuteSqlInterpolatedAsync(
                $"SELECT \"TutorId\" FROM \"TutorProfiles\" WHERE \"TutorId\" = {tutorId} FOR UPDATE",
                ct);
        }

        var wallet = await GetTutorWalletAsync(tutorId, ct);
        if (amount > wallet.AvailableBalance)
            return (null, $"Số dư khả dụng hiện tại ({wallet.AvailableBalance:N0} ₫) không đủ để rút {amount:N0} ₫.", false);
        if (wallet.WithdrawalsToday >= rules.MaximumPerDay)
            return (null, $"Bạn đã rút {wallet.WithdrawalsToday} lần hôm nay. Mỗi ngày rút tối đa {rules.MaximumPerDay} lần, hãy quay lại vào ngày mai.", false);

        var req = new TutorWithdrawalRequest
        {
            TutorId = tutorId,
            Amount = amount,
            BankCode = bank.BankCode,
            BankName = bank.BankName,
            AccountNumber = bank.AccountNumber,
            AccountHolderName = bank.AccountHolderName,
            QrCodeUrl = bank.QrCodeUrl,
            Status = "Pending",
            ProgressStep = 2,
            Note = string.IsNullOrWhiteSpace(note) ? null : note.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        var withinAutoLimit = wallet.WithdrawnTodayAmount + amount <= rules.AutoDailyLimit;
        if (rules.AutoEnabled && withinAutoLimit)
        {
            req.DisbursementError = CannotSendReason(bank.BankCode);
            if (req.DisbursementError == null)
            {
                WithdrawalPayoutService.MarkSending(req, "Auto");
                req.ProgressStep = 1;
            }
        }

        // Lưu xong (kèm khóa chống chuyển hai lần) rồi mới gọi payOS.
        _db.TutorWithdrawalRequests.Add(req);
        await _db.SaveChangesAsync(ct);
        if (tx != null)
            await tx.CommitAsync(ct);
        return (req, null, withinAutoLimit);
    }

    /// <summary>Gia sư bấm kiểm tra lại: hỏi payOS ngay thay vì chờ worker.</summary>
    public async Task<(bool Success, int StatusCode, string Message, TutorWithdrawalDto? Data)> SyncWithdrawalAsync(
        int tutorId,
        int withdrawalId,
        CancellationToken ct = default)
    {
        var req = await _db.TutorWithdrawalRequests.FirstOrDefaultAsync(w => w.WithdrawalId == withdrawalId && w.TutorId == tutorId, ct);
        if (req == null)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy lệnh rút tiền.", null);

        if (req.Status == "Disbursing" && _payouts != null)
        {
            try
            {
                req = await _payouts.SyncAsync(withdrawalId, ct) ?? req;
            }
            catch (Exception ex) when (ex is not OperationCanceledException || !ct.IsCancellationRequested)
            {
                return (true, StatusCodes.Status200OK, "Chưa hỏi được ngân hàng, hệ thống sẽ tự kiểm tra lại sau vài giây.", TutorWithdrawalDto.ForTutor(req));
            }
        }

        return (true, StatusCodes.Status200OK, req.Status switch
        {
            "Approved" => $"{req.Amount:N0} ₫ đã vào tài khoản của bạn.",
            "Rejected" => "Lệnh rút không thành công, tiền đã hoàn về ví.",
            "Disbursing" => "Ngân hàng đang xử lý, chưa báo tiền tới.",
            _ => "Lệnh rút đang chờ Admin duyệt."
        }, TutorWithdrawalDto.ForTutor(req));
    }

    public async Task<List<TutorWithdrawalDto>> ListWithdrawalsForAdminAsync(CancellationToken ct = default)
    {
        var list = await _db.TutorWithdrawalRequests
            .AsNoTracking()
            .Include(w => w.Tutor)
            .OrderBy(w => w.Status == "Pending" ? 0 : w.Status == "Disbursing" ? 1 : 2)
            .ThenByDescending(w => w.CreatedAt)
            .Take(100)
            .ToListAsync(ct);
        return list.Select(TutorWithdrawalDto.ForAdmin).ToList();
    }

    /// <summary>Admin duyệt xong hệ thống tự chuyển tiền qua payOS.</summary>
    public async Task<(bool Success, int StatusCode, string Message)> ApproveAutoWithdrawalAsync(
        int adminId,
        int withdrawalId,
        CancellationToken ct = default)
    {
        var req = await _db.TutorWithdrawalRequests.FirstOrDefaultAsync(w => w.WithdrawalId == withdrawalId, ct);
        switch (req?.Status)
        {
            case null:
                return (false, StatusCodes.Status404NotFound, "Không tìm thấy yêu cầu rút tiền.");
            case "Approved":
                return (true, StatusCodes.Status200OK, "Lệnh rút này đã chuyển xong trước đó.");
            case "Disbursing":
                return (true, StatusCodes.Status200OK, "Lệnh rút này đang được payOS chuyển.");
            case "Rejected":
                return (false, StatusCodes.Status400BadRequest, "Yêu cầu rút tiền này đã bị từ chối.");
        }

        var blocked = CannotSendReason(req.BankCode);
        if (blocked != null)
            return (false, StatusCodes.Status400BadRequest, blocked);

        var previous = await _payouts!.CheckPreviousAttemptAsync(req);
        if (previous != null)
            return (req.Status == "Disbursing", req.Status == "Disbursing" ? StatusCodes.Status200OK : StatusCodes.Status409Conflict, previous);

        var wallet = await GetTutorWalletAsync(req.TutorId, ct);
        if (wallet.BalanceAfterWithdrawals < 0)
        {
            return (false, StatusCodes.Status400BadRequest,
                $"Ví gia sư đang thiếu {-wallet.BalanceAfterWithdrawals:N0} ₫ so với các lệnh rút đã tạo, do học phí bị hoàn hoặc kỳ tháng chưa dạy xong. Hãy đối soát hoặc từ chối lệnh này.");
        }

        var keyUsedBefore = req.IdempotencyKey != null;
        WithdrawalPayoutService.MarkSending(req, "AdminApproved");
        req.ProcessedByAdminId = adminId > 0 ? adminId : null;
        LogAdminAction(adminId, "ApproveAutoTutorWithdrawal", "TutorWithdrawalRequest", req.WithdrawalId,
            $"Duyệt lệnh rút #{req.WithdrawalId} ({req.Amount:N0} ₫) của gia sư #{req.TutorId}, chuyển tự động qua payOS.");
        if (!await TrySaveAsync(ct))
            return (false, StatusCodes.Status409Conflict, AlreadyHandled);

        await _payouts.SubmitAsync(req, keyUsedBefore);
        return req.Status switch
        {
            "Disbursing" => (true, StatusCodes.Status200OK, $"Đã duyệt. payOS đang chuyển {req.Amount:N0} ₫ cho gia sư."),
            "Rejected" => (false, StatusCodes.Status400BadRequest, $"{req.Note}. Tiền đã hoàn về ví gia sư."),
            _ => (false, StatusCodes.Status400BadRequest, $"payOS chưa chuyển được: {req.DisbursementError}")
        };
    }

    /// <summary>Admin đã tự chuyển khoản tay và tải ảnh minh chứng.</summary>
    public async Task<(bool Success, int StatusCode, string Message)> ApproveWithdrawalAsync(
        int adminId,
        int withdrawalId,
        string? proofUrl,
        CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(proofUrl))
            return (false, StatusCodes.Status400BadRequest, "Vui lòng tải ảnh minh chứng chuyển khoản trước khi xác nhận duyệt rút tiền.");

        var req = await _db.TutorWithdrawalRequests.FirstOrDefaultAsync(w => w.WithdrawalId == withdrawalId, ct);
        if (req == null)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy yêu cầu rút tiền.");
        if (req.Status == "Approved")
            return (true, StatusCodes.Status200OK, "Yêu cầu rút tiền này đã được duyệt trước đó.");
        if (req.Status == "Rejected")
            return (false, StatusCodes.Status400BadRequest, "Yêu cầu rút tiền này đã bị từ chối.");
        if (req.Status == "Disbursing")
            return (false, StatusCodes.Status400BadRequest, "payOS đang tự chuyển lệnh này, không chuyển tay để tránh trả tiền hai lần.");
        if (_payouts != null && await _payouts.CheckPreviousAttemptAsync(req) is { } previous)
            return (false, StatusCodes.Status409Conflict, previous);

        req.Status = "Approved";
        req.ProgressStep = 4;
        req.DisbursementMode = "Manual";
        req.DisbursementError = null;
        req.ProofUrl = proofUrl.Trim();
        req.ProcessedByAdminId = adminId > 0 ? adminId : null;
        req.ProcessedAt = DateTime.UtcNow;
        LogAdminAction(adminId, "ApproveTutorWithdrawal", "TutorWithdrawalRequest", req.WithdrawalId,
            $"Đã duyệt chi trả lệnh rút tiền #{req.WithdrawalId} ({req.Amount:N0} ₫) cho gia sư #{req.TutorId}.");
        if (!await TrySaveAsync(ct))
            return (false, StatusCodes.Status409Conflict, AlreadyHandled);

        if (_payouts != null)
            await _payouts.PushProgressAsync(req);
        await _notifications.NotifyAsync(
            req.TutorId,
            "WithdrawalApproved",
            "Đã chuyển khoản tiền rút ví",
            $"Yêu cầu rút {req.Amount:N0} ₫ về {req.BankCode} ({req.AccountNumber}) đã được duyệt và chuyển khoản.",
            "Withdrawal",
            req.WithdrawalId,
            ct);

        return (true, StatusCodes.Status200OK, $"Đã duyệt và xác nhận chuyển {req.Amount:N0} ₫ cho yêu cầu #{req.WithdrawalId}.");
    }

    public async Task<(bool Success, int StatusCode, string Message)> RejectWithdrawalAsync(
        int adminId,
        int withdrawalId,
        string? reason,
        CancellationToken ct = default)
    {
        var req = await _db.TutorWithdrawalRequests.FirstOrDefaultAsync(w => w.WithdrawalId == withdrawalId, ct);
        if (req == null)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy yêu cầu rút tiền.");
        if (req.Status != "Pending")
            return (false, StatusCodes.Status400BadRequest, "Chỉ có thể từ chối yêu cầu đang chờ duyệt.");
        if (_payouts != null && await _payouts.CheckPreviousAttemptAsync(req) is { } previous)
            return (false, StatusCodes.Status409Conflict, previous);

        req.Status = "Rejected";
        req.Note = string.IsNullOrWhiteSpace(reason) ? "Yêu cầu chưa hợp lệ, số tiền đã hoàn về ví." : reason.Trim();
        req.ProcessedByAdminId = adminId > 0 ? adminId : null;
        req.ProcessedAt = DateTime.UtcNow;
        LogAdminAction(adminId, "RejectTutorWithdrawal", "TutorWithdrawalRequest", req.WithdrawalId,
            $"Từ chối yêu cầu rút #{req.WithdrawalId}: {req.Note}");
        if (!await TrySaveAsync(ct))
            return (false, StatusCodes.Status409Conflict, AlreadyHandled);

        if (_payouts != null)
            await _payouts.PushProgressAsync(req);
        await _notifications.NotifyAsync(
            req.TutorId,
            "WithdrawalRejected",
            "Yêu cầu rút tiền bị từ chối",
            $"Yêu cầu rút {req.Amount:N0} ₫ bị từ chối ({req.Note}). Số dư đã được giữ lại trong ví khả dụng của bạn.",
            "Withdrawal",
            req.WithdrawalId,
            ct);

        return (true, StatusCodes.Status200OK, "Đã từ chối yêu cầu và hoàn lại số dư khả dụng cho gia sư.");
    }

    /// <summary>Các kỳ tháng còn giữ tiền mà bị đóng băng vì gia sư tự hủy buổi, chờ Admin đối soát.</summary>
    public async Task<List<FrozenCycleDto>> ListFrozenCyclesAsync(CancellationToken ct = default)
    {
        var tutorIds = await EscrowBookings()
            .Where(b => !b.EscrowAdminReleased
                && (b.EscrowDisputeFrozen || (b.Status == "Cancelled" && b.CancelledBy == b.TutorId)))
            .Select(b => b.TutorId)
            .Distinct()
            .ToListAsync(ct);
        if (tutorIds.Count == 0)
            return new List<FrozenCycleDto>();

        var bookings = await EscrowBookings()
            .AsNoTracking()
            .Include(b => b.Subject)
            .Include(b => b.Student)
            .Include(b => b.Tutor).ThenInclude(t => t.Tutor)
            .Where(b => tutorIds.Contains(b.TutorId))
            .ToListAsync(ct);

        return MonthlyEscrow.Group(bookings)
            .Where(c => c.IsFrozen && MonthlyEscrow.TutorShareOf(c) > 0)
            .OrderByDescending(c => c.TutorCancellations.Max(b => b.CancelledAt))
            .Select(c =>
            {
                var dto = FillCycle(new FrozenCycleDto(), c);
                dto.TutorId = c.Bookings[0].TutorId;
                dto.TutorName = c.Bookings[0].Tutor?.Tutor?.FullName ?? $"Gia sư #{dto.TutorId}";
                dto.TutorCancellations = c.TutorCancellations
                    .OrderBy(b => b.ScheduledDate)
                    .Select(b => new TutorCancellationDto
                    {
                        BookingId = b.BookingId,
                        ScheduledDate = b.ScheduledDate,
                        CancelledAt = b.CancelledAt.HasValue ? DateTime.SpecifyKind(b.CancelledAt.Value, DateTimeKind.Utc) : null,
                        Reason = b.CancellationReason
                    })
                    .ToList();
                return dto;
            })
            .ToList();
    }

    /// <summary>Admin xác minh gia sư hủy buổi vì lý do chính đáng: bỏ đóng băng, kỳ trở lại quy tắc mở khóa bình thường.</summary>
    public async Task<(bool Success, int StatusCode, string Message)> ReleaseFrozenCycleAsync(
        int adminId,
        int bookingId,
        string? reason,
        CancellationToken ct = default)
    {
        reason = reason?.Trim();
        if (string.IsNullOrEmpty(reason))
            return (false, StatusCodes.Status400BadRequest, "Vui lòng ghi lý do mở khóa để lưu vào nhật ký đối soát.");

        var cycle = await MonthlyEscrow.FindCycleAsync(_db, bookingId, ct);
        if (cycle == null)
            return (false, StatusCodes.Status404NotFound, "Không tìm thấy kỳ học.");
        if (!cycle.IsFrozen)
            return (false, StatusCodes.Status400BadRequest, "Kỳ học này không bị đóng băng.");

        // Chỉ đánh dấu các buổi đã đối soát. Nếu gia sư lại hủy thêm buổi khác thì kỳ bị đóng băng lần nữa.
        foreach (var cancelled in cycle.TutorCancellations)
        {
            cancelled.EscrowAdminReleased = true;
            cancelled.EscrowDisputeFrozen = false;
        }

        var released = new EscrowCycle(cycle.Index, cycle.Bookings);
        var amount = MonthlyEscrow.TutorShareOf(released);
        var tutorId = cycle.Bookings[0].TutorId;
        var ids = string.Join(", ", cycle.TutorCancellations.Select(b => $"#{b.BookingId}"));
        LogAdminAction(adminId, "ReleaseFrozenCycle", "Booking", bookingId,
            $"Mở kỳ tháng bị đóng băng của gia sư #{tutorId}, học viên #{cycle.Bookings[0].StudentId} ({amount:N0} ₫; buổi gia sư hủy: {ids}). Lý do: {reason}");
        await _db.SaveChangesAsync(ct);

        var result = released.IsCompleted
            ? $"{amount:N0} ₫ đã vào ví khả dụng."
            : $"Kỳ còn {released.OpenSessions} buổi chưa dạy, {amount:N0} ₫ sẽ vào ví khi dạy xong.";
        await _notifications.NotifyAsync(
            tutorId,
            "EscrowCycleReleased",
            "Kỳ học bị đóng băng đã được mở",
            $"Admin đã đối soát buổi bạn hủy ({ids}). {result}",
            "Booking",
            bookingId,
            ct);
        return (true, StatusCodes.Status200OK, $"Đã mở đóng băng kỳ học. {result}");
    }

    private const string AlreadyHandled = "Lệnh rút này vừa được xử lý ở nơi khác. Vui lòng tải lại danh sách.";

    /// <summary>Buổi học thường kèm thanh toán và hoàn tiền; ca SOS tính riêng.</summary>
    private IQueryable<Booking> EscrowBookings() => _db.Bookings
        .Include(b => b.Payments).ThenInclude(p => p.Refunds)
        .Where(b => b.Location == null || !b.Location.StartsWith("SOS:"));

    private Task<UserBankAccount?> FindBankAsync(int tutorId, CancellationToken ct) => _db.UserBankAccounts
        .AsNoTracking()
        .Where(b => b.UserId == tutorId)
        .OrderByDescending(b => b.IsDefault)
        .ThenByDescending(b => b.Id)
        .FirstOrDefaultAsync(ct);

    private string? CannotSendReason(string bankCode) => _payouts == null
        ? "Chưa bật kênh chi hộ payOS. Hãy chuyển khoản tay kèm ảnh minh chứng."
        : _payouts.CannotSendReason(bankCode);

    private static List<MonthlyCycleDto> ListCycles(IEnumerable<EscrowCycle> cycles)
    {
        var rows = cycles
            .Where(c => MonthlyEscrow.TutorShareOf(c) > 0)
            .OrderBy(c => c.IsFrozen ? 0 : c.IsCompleted ? 2 : 1)
            .ThenByDescending(c => c.Bookings.Max(b => b.ScheduledDate))
            .ToList();
        var unlockedToSkip = rows.Where(c => c.IsCompleted).Skip(UnlockedCyclesShown).ToHashSet();
        return rows.Where(c => !unlockedToSkip.Contains(c)).Select(c => FillCycle(new MonthlyCycleDto(), c)).ToList();
    }

    private static T FillCycle<T>(T dto, EscrowCycle cycle) where T : MonthlyCycleDto
    {
        var any = cycle.Bookings[0];
        var dates = cycle.Bookings
            .Where(b => b.Status == "Completed" || EscrowCycle.IsOpen(b))
            .Select(b => b.ScheduledDate)
            .DefaultIfEmpty(any.ScheduledDate)
            .ToList();
        dto.BookingId = cycle.Bookings.Min(b => b.BookingId);
        dto.SubjectName = any.Subject?.SubjectName ?? "Buổi học";
        dto.StudentName = any.Student?.FullName ?? "Học viên";
        dto.CycleLabel = $"Tháng {cycle.Index + 1} ({dates.Min():dd/MM/yyyy} – {dates.Max():dd/MM/yyyy})";
        dto.CompletedSessions = cycle.CompletedSessions;
        dto.TotalEffectiveSessions = cycle.TotalEffectiveSessions;
        dto.TutorCancelledSessions = cycle.TutorCancellations.Count;
        dto.LockedOrUnlockedNetAmount = MonthlyEscrow.TutorShareOf(cycle);
        dto.CycleStatus = cycle.Status;
        return dto;
    }

    private void LogAdminAction(int adminId, string type, string entity, int entityId, string description)
    {
        if (adminId <= 0) return;
        _db.AdminActionLogs.Add(new AdminActionLog
        {
            AdminId = adminId,
            ActionType = type,
            TargetEntityType = entity,
            TargetEntityId = entityId,
            Description = description.Length <= 500 ? description : description[..500],
            CreatedAt = DateTime.UtcNow
        });
    }

    /// <summary>False khi người khác hoặc worker vừa đổi trạng thái lệnh rút này; khi đó không thay đổi nào được ghi.</summary>
    private async Task<bool> TrySaveAsync(CancellationToken ct)
    {
        try
        {
            await _db.SaveChangesAsync(ct);
            return true;
        }
        catch (DbUpdateConcurrencyException)
        {
            _db.ChangeTracker.Clear();
            return false;
        }
    }

    /// <summary>DB hủy giao dịch vì chạy song song với giao dịch khác: SQL Server 1205, PostgreSQL 40001 hoặc 40P01.</summary>
    private static bool IsTransactionConflict(Exception ex)
    {
        for (var e = ex; e != null; e = e.InnerException)
        {
            if (e is SqlException { Number: 1205 } or PostgresException { SqlState: "40001" or "40P01" })
                return true;
        }
        return false;
    }
}
