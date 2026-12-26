using System.Data;
using Microsoft.EntityFrameworkCore;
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

public class WalletLedgerItemDto
{
    public string Kind { get; set; } = string.Empty; // BookingCompleted, BookingEscrow, SosCompleted, DirectPayout, Withdrawal
    public string Title { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public decimal GrossAmount { get; set; }
    public decimal PlatformFee { get; set; }
    public decimal NetAmount { get; set; }
    public string Direction { get; set; } = "In"; // In, Hold, Out
    public string Status { get; set; } = string.Empty;
    public DateTime CreatedAt { get; set; }
    /// <summary>Lúc học viên thanh toán (UTC); null với yêu cầu rút tiền.</summary>
    public DateTime? PaidAt { get; set; }
    public string? ProofUrl { get; set; }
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
    public string Status { get; set; } = "Pending";
    public string? Note { get; set; }
    public string? ProofUrl { get; set; }
    public DateTime? ProcessedAt { get; set; }
    public DateTime CreatedAt { get; set; }
}

public class TutorWalletSummaryDto
{
    public decimal AvailableBalance { get; set; }
    public decimal EscrowBalance { get; set; }
    public decimal PendingWithdrawalAmount { get; set; }
    public decimal TotalWithdrawn { get; set; }
    public decimal TotalEarned { get; set; }
    public decimal TotalPlatformFee { get; set; }
    public decimal MinimumWithdrawal { get; set; } = 50000m;
    public object? LinkedBank { get; set; }
    public List<TutorWithdrawalDto> Withdrawals { get; set; } = new();
    public List<WalletLedgerItemDto> Ledger { get; set; } = new();
}

public class WalletService
{
    private const decimal TutorShareRate = 0.80m;
    private const decimal MinimumWithdrawalAmount = 50000m;

    private readonly TutorPlatformDbContext _db;
    private readonly NotificationService _notifications;

    public WalletService(TutorPlatformDbContext db, NotificationService notifications)
    {
        _db = db;
        _notifications = notifications;
    }

    public async Task<TutorWalletSummaryDto> GetTutorWalletAsync(int tutorId, CancellationToken ct = default)
    {
        var bookingPayments = await _db.Payments
            .AsNoTracking()
            .Include(p => p.Booking).ThenInclude(b => b.Subject)
            .Include(p => p.Booking).ThenInclude(b => b.Student)
            .Include(p => p.Refunds)
            .Where(p => p.Booking.TutorId == tutorId
                && (p.Status == "Success" || p.Status == "Refunded" || p.Status == "PartiallyRefunded")
                && !(p.Booking.Location != null && p.Booking.Location.StartsWith("SOS:")))
            .OrderByDescending(p => p.PaidAt ?? p.CreatedAt)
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

        var linkedBank = await _db.UserBankAccounts
            .AsNoTracking()
            .Where(b => b.UserId == tutorId)
            .OrderByDescending(b => b.IsDefault)
            .ThenByDescending(b => b.Id)
            .FirstOrDefaultAsync(ct);

        decimal unlockedTutorRevenue = 0m;
        decimal escrowBalance = 0m;
        decimal directPaidOut = 0m;
        decimal totalPlatformFee = 0m;
        var ledger = new List<WalletLedgerItemDto>();

        foreach (var p in bookingPayments)
        {
            var refunded = Math.Clamp(p.Refunds.Sum(r => r.Amount), 0m, p.Amount);
            var net = Math.Max(0m, p.Amount - refunded);
            if (net <= 0) continue;

            var tutorShare = Math.Round(net * TutorShareRate, 0, MidpointRounding.AwayFromZero);
            var platformFee = net - tutorShare;
            totalPlatformFee += platformFee;

            var subjectName = p.Booking.Subject?.SubjectName ?? "Buổi học";
            var studentName = p.Booking.Student?.FullName ?? "Học viên";

            if (p.TutorPaidAt != null)
            {
                directPaidOut += tutorShare;
                ledger.Add(new WalletLedgerItemDto
                {
                    Kind = "DirectPayout",
                    Title = $"Chi trả trực tiếp buổi #{p.BookingId} ({subjectName})",
                    Description = $"Học viên {studentName} · Admin đã chuyển khoản trực tiếp (80% học phí).",
                    GrossAmount = net,
                    PlatformFee = platformFee,
                    NetAmount = tutorShare,
                    Direction = "Out",
                    Status = "Paid",
                    CreatedAt = p.TutorPaidAt.Value,
                    PaidAt = p.PaidAt,
                    ProofUrl = p.PayoutProofUrl
                });
            }
            else if (p.Booking.Status == "Completed")
            {
                unlockedTutorRevenue += tutorShare;
                ledger.Add(new WalletLedgerItemDto
                {
                    Kind = "BookingCompleted",
                    Title = $"Hoàn thành buổi #{p.BookingId} ({subjectName})",
                    Description = $"Học viên {studentName} · Đã mở khóa 80% từ TSG Escrow vào ví khả dụng.",
                    GrossAmount = net,
                    PlatformFee = platformFee,
                    NetAmount = tutorShare,
                    Direction = "In",
                    Status = "Unlocked",
                    CreatedAt = p.Booking.CompletedAt ?? p.PaidAt ?? p.CreatedAt,
                    PaidAt = p.PaidAt
                });
            }
            else if (p.Booking.Status is not ("Cancelled" or "Rejected"))
            {
                escrowBalance += tutorShare;
                ledger.Add(new WalletLedgerItemDto
                {
                    Kind = "BookingEscrow",
                    Title = $"Ký quỹ buổi #{p.BookingId} ({subjectName})",
                    Description = $"Học viên {studentName} đã thanh toán PayOS · Đang tạm giữ chờ hoàn thành buổi học.",
                    GrossAmount = net,
                    PlatformFee = platformFee,
                    NetAmount = tutorShare,
                    Direction = "Hold",
                    Status = "Escrow",
                    CreatedAt = p.PaidAt ?? p.CreatedAt,
                    PaidAt = p.PaidAt
                });
            }
        }

        var nowUtc = DateTime.UtcNow;
        foreach (var s in sosSessions)
        {
            var tutorShare = Math.Round(s.FeeAmount * TutorShareRate, 0, MidpointRounding.AwayFromZero);
            var platformFee = s.FeeAmount - tutorShare;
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

        var pendingWithdrawals = withdrawals.Where(w => w.Status == "Pending").Sum(w => w.Amount);
        var approvedWithdrawals = withdrawals.Where(w => w.Status == "Approved").Sum(w => w.Amount);
        var availableBalance = Math.Max(0m, unlockedTutorRevenue - pendingWithdrawals - approvedWithdrawals);

        foreach (var w in withdrawals)
        {
            ledger.Add(new WalletLedgerItemDto
            {
                Kind = "Withdrawal",
                Title = $"Yêu cầu rút tiền #{w.WithdrawalId} về {w.BankCode}",
                Description = w.Status switch
                {
                    "Approved" => $"Đã chuyển về {w.AccountNumber} ({w.AccountHolderName}).",
                    "Rejected" => $"Bị từ chối ({w.Note ?? "Đã hoàn trả lại số dư khả dụng"}).",
                    _ => $"Đang chờ Admin chuyển khoản về {w.AccountNumber} ({w.AccountHolderName})."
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
            AvailableBalance = availableBalance,
            EscrowBalance = escrowBalance,
            PendingWithdrawalAmount = pendingWithdrawals,
            TotalWithdrawn = approvedWithdrawals + directPaidOut,
            TotalEarned = unlockedTutorRevenue + directPaidOut,
            TotalPlatformFee = totalPlatformFee,
            MinimumWithdrawal = MinimumWithdrawalAmount,
            LinkedBank = linkedBank == null ? null : new
            {
                linkedBank.Id,
                linkedBank.BankCode,
                linkedBank.BankName,
                linkedBank.AccountNumber,
                linkedBank.AccountHolderName,
                linkedBank.QrCodeUrl
            },
            Withdrawals = withdrawals.Select(w => new TutorWithdrawalDto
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
                Note = w.Note,
                ProofUrl = w.ProofUrl,
                ProcessedAt = w.ProcessedAt,
                CreatedAt = w.CreatedAt
            }).ToList(),
            Ledger = ledger.OrderByDescending(l => l.CreatedAt).Take(60).ToList()
        };
    }

    public async Task<(bool Success, int StatusCode, string Message, TutorWithdrawalDto? Data)> CreateWithdrawalRequestAsync(
        int tutorId,
        CreateWithdrawalRequestDto dto,
        CancellationToken ct = default)
    {
        var amount = Math.Round(dto.Amount, 0, MidpointRounding.AwayFromZero);
        if (amount < MinimumWithdrawalAmount)
            return (false, StatusCodes.Status400BadRequest, $"Số tiền rút tối thiểu là {MinimumWithdrawalAmount:N0} ₫.", null);

        var bank = await _db.UserBankAccounts
            .AsNoTracking()
            .Where(b => b.UserId == tutorId)
            .OrderByDescending(b => b.IsDefault)
            .ThenByDescending(b => b.Id)
            .FirstOrDefaultAsync(ct);

        if (bank == null)
            return (false, StatusCodes.Status400BadRequest, "Bạn chưa liên kết tài khoản ngân hàng nhận tiền. Vui lòng cập nhật tài khoản ngân hàng trước khi rút.", null);

        await using var tx = (_db.Database.IsSqlServer() || _db.Database.IsNpgsql())
            ? await _db.Database.BeginTransactionAsync(IsolationLevel.Serializable, ct)
            : null;
        if (tx != null)
        {
            if (_db.Database.IsSqlServer())
            {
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
        }

        var wallet = await GetTutorWalletAsync(tutorId, ct);
        if (amount > wallet.AvailableBalance)
        {
            return (false, StatusCodes.Status400BadRequest,
                $"Số dư khả dụng hiện tại ({wallet.AvailableBalance:N0} ₫) không đủ để rút {amount:N0} ₫.", null);
        }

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
            Note = string.IsNullOrWhiteSpace(dto.Note) ? null : dto.Note.Trim(),
            CreatedAt = DateTime.UtcNow
        };
        _db.TutorWithdrawalRequests.Add(req);
        await _db.SaveChangesAsync(ct);
        if (tx != null)
            await tx.CommitAsync(ct);

        await _notifications.NotifyAsync(
            tutorId,
            "WithdrawalRequested",
            "Đã gửi yêu cầu rút tiền",
            $"Yêu cầu rút {amount:N0} ₫ về {bank.BankCode} ({bank.AccountNumber}) đang chờ Admin xử lý.",
            "Withdrawal",
            req.WithdrawalId,
            ct);

        return (true, StatusCodes.Status201Created, "Đã gửi yêu cầu rút tiền thành công. Admin sẽ xử lý chuyển khoản sớm nhất.", new TutorWithdrawalDto
        {
            WithdrawalId = req.WithdrawalId,
            TutorId = req.TutorId,
            Amount = req.Amount,
            BankCode = req.BankCode,
            BankName = req.BankName,
            AccountNumber = req.AccountNumber,
            AccountHolderName = req.AccountHolderName,
            QrCodeUrl = req.QrCodeUrl,
            Status = req.Status,
            Note = req.Note,
            CreatedAt = req.CreatedAt
        });
    }

    public async Task<List<TutorWithdrawalDto>> ListWithdrawalsForAdminAsync(CancellationToken ct = default)
    {
        return await _db.TutorWithdrawalRequests
            .AsNoTracking()
            .Include(w => w.Tutor)
            .OrderBy(w => w.Status == "Pending" ? 0 : 1)
            .ThenByDescending(w => w.CreatedAt)
            .Take(100)
            .Select(w => new TutorWithdrawalDto
            {
                WithdrawalId = w.WithdrawalId,
                TutorId = w.TutorId,
                TutorName = w.Tutor.FullName,
                TutorEmail = w.Tutor.Email,
                Amount = w.Amount,
                BankCode = w.BankCode,
                BankName = w.BankName,
                AccountNumber = w.AccountNumber,
                AccountHolderName = w.AccountHolderName,
                QrCodeUrl = w.QrCodeUrl,
                Status = w.Status,
                Note = w.Note,
                ProofUrl = w.ProofUrl,
                ProcessedAt = w.ProcessedAt,
                CreatedAt = w.CreatedAt
            })
            .ToListAsync(ct);
    }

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

        req.Status = "Approved";
        req.ProofUrl = proofUrl.Trim();
        req.ProcessedByAdminId = adminId > 0 ? adminId : null;
        req.ProcessedAt = DateTime.UtcNow;

        if (adminId > 0)
        {
            _db.AdminActionLogs.Add(new AdminActionLog
            {
                AdminId = adminId,
                ActionType = "ApproveTutorWithdrawal",
                TargetEntityType = "TutorWithdrawalRequest",
                TargetEntityId = req.WithdrawalId,
                Description = $"Đã duyệt chi trả lệnh rút tiền #{req.WithdrawalId} ({req.Amount:N0} ₫) cho gia sư #{req.TutorId}.",
                CreatedAt = DateTime.UtcNow
            });
        }

        await _db.SaveChangesAsync(ct);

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

        req.Status = "Rejected";
        req.Note = string.IsNullOrWhiteSpace(reason) ? "Yêu cầu chưa hợp lệ, số tiền đã hoàn về ví." : reason.Trim();
        req.ProcessedByAdminId = adminId > 0 ? adminId : null;
        req.ProcessedAt = DateTime.UtcNow;

        if (adminId > 0)
        {
            _db.AdminActionLogs.Add(new AdminActionLog
            {
                AdminId = adminId,
                ActionType = "RejectTutorWithdrawal",
                TargetEntityType = "TutorWithdrawalRequest",
                TargetEntityId = req.WithdrawalId,
                Description = $"Từ chối yêu cầu rút #{req.WithdrawalId}: {req.Note}",
                CreatedAt = DateTime.UtcNow
            });
        }

        await _db.SaveChangesAsync(ct);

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
}
