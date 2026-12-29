using System.Text.RegularExpressions;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;
using Npgsql;
using PayOS.Exceptions;
using PayOS.Models.V1.Payouts;
using PayOS.Models.V1.PayoutsAccount;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;
using TutorPlatform.Services;
using static TutorPlatform.Tests.TestSupport;

namespace TutorPlatform.Tests;

/// <summary>Ký quỹ học phí theo kỳ 1 tháng và rút ví qua payOS. Số đầu mỗi nhóm là số kịch bản nghiệm thu.</summary>
public class MonthlyEscrowAndPayOsPayoutTests
{
    // ---------- Ký quỹ theo kỳ 1 tháng ----------

    // 1 + 2. Đang học dở thì giữ toàn bộ; buổi cuối hoàn thành thì cả kỳ vào ví cùng lúc.
    [Theory]
    [InlineData("s1")] // đặt theo đợt
    [InlineData(null)] // buổi cũ hoặc đặt lẻ, gom theo cửa sổ 1 tháng
    public async Task Month_StaysLockedUntilLastLesson_ThenUnlocksTogether(string? seriesId)
    {
        using var db = CreateDb();
        AddBank(db);
        var month = AddMonth(db, -21, seriesId, "Completed", "Completed", "Completed", "Confirmed");
        var wallet = Wallet(db);

        var locked = await wallet.GetTutorWalletAsync(20);

        Assert.Equal(0m, locked.AvailableBalance);
        Assert.Equal(320000m, locked.EscrowBalance);
        Assert.All(locked.Ledger, item => Assert.Equal("MonthlyEscrow", item.Status));
        var cycle = Assert.Single(locked.MonthlyCycles);
        Assert.Equal(("InProgress", 3, 4, 320000m),
            (cycle.CycleStatus, cycle.CompletedSessions, cycle.TotalEffectiveSessions, cycle.LockedOrUnlockedNetAmount));
        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 100000m })).StatusCode);

        month[3].Status = "Completed";
        db.SaveChanges();
        var unlocked = await wallet.GetTutorWalletAsync(20);

        Assert.Equal(320000m, unlocked.AvailableBalance);
        Assert.Equal(0m, unlocked.EscrowBalance);
        Assert.All(unlocked.Ledger, item => Assert.Equal("Unlocked", item.Status));
        Assert.Equal("Unlocked", Assert.Single(unlocked.MonthlyCycles).CycleStatus);
    }

    // 3. Học viên tự hủy một buổi thì gia sư vẫn nhận đủ tiền các buổi đã dạy.
    [Fact]
    public async Task StudentCancelsOneLesson_TutorKeepsTaughtLessons()
    {
        using var db = CreateDb();
        var month = AddMonth(db, 3, "s1", "Confirmed", "Confirmed", "Confirmed", "Confirmed");
        Assert.True((await Payments(db).CancelAndRefundBookingAsync(month[3].BookingId, 10, "Bận")).Success);
        foreach (var lesson in month.Take(3))
            lesson.Status = "Completed";
        db.SaveChanges();

        var summary = await Wallet(db).GetTutorWalletAsync(20);

        Assert.Equal(240000m, summary.AvailableBalance);
        Assert.Equal(0m, summary.EscrowBalance);
        Assert.Equal("Unlocked", Assert.Single(summary.MonthlyCycles).CycleStatus);
    }

    // 4. Gia sư bỏ lớp giữa kỳ: tiền các buổi đã dạy bị đóng băng tới khi Admin đối soát.
    [Fact]
    public async Task TutorDropsOut_FreezesTaughtLessons_UntilAdminReleases()
    {
        using var db = CreateDb();
        var month = AddMonth(db, 3, "s1", "Completed", "Completed", "Confirmed", "Confirmed");
        var wallet = Wallet(db);

        var cancelled = await Payments(db).CancelAndRefundBookingAsync(month[2].BookingId, 20, "Nhập viện");
        month[3].Status = "Completed"; // dạy nốt buổi còn lại cũng không tự mở khóa
        db.SaveChanges();

        Assert.Contains("đóng băng", cancelled.Message);
        Assert.Contains(db.Notifications, n => n.UserId == 1 && n.Type == "EscrowCycleFrozen");
        var frozen = await wallet.GetTutorWalletAsync(20);
        Assert.Equal(0m, frozen.AvailableBalance);
        Assert.Equal(240000m, frozen.EscrowBalance);
        Assert.Equal("FrozenByTutorCancel", Assert.Single(frozen.MonthlyCycles).CycleStatus);
        Assert.All(frozen.Ledger, item => Assert.Equal("FrozenDropout", item.Status));

        var row = Assert.Single(await wallet.ListFrozenCyclesAsync());
        var reported = Assert.Single(row.TutorCancellations);
        Assert.Equal((month[2].BookingId, "Nhập viện"), (reported.BookingId, reported.Reason));
        Assert.Equal(400, (await wallet.ReleaseFrozenCycleAsync(1, row.BookingId, "  ")).StatusCode);
        Assert.True((await wallet.ReleaseFrozenCycleAsync(1, row.BookingId, "Có giấy ra viện")).Success);

        Assert.Equal(240000m, (await wallet.GetTutorWalletAsync(20)).AvailableBalance);
        Assert.Empty(await wallet.ListFrozenCyclesAsync());
        Assert.Contains("Có giấy ra viện", Assert.Single(db.AdminActionLogs, l => l.ActionType == "ReleaseFrozenCycle").Description);
    }

    [Fact]
    public async Task ReleasedCycle_StillWaitsForOpenLessons_AndFreezesAgainOnNewDropout()
    {
        using var db = CreateDb();
        var month = AddMonth(db, 3, "s1", "Completed", "Confirmed", "Confirmed", "Confirmed");
        var wallet = Wallet(db);
        await Payments(db).CancelAndRefundBookingAsync(month[1].BookingId, 20, "Ốm");
        Assert.True((await wallet.ReleaseFrozenCycleAsync(1, month[0].BookingId, "Có giấy khám")).Success);

        Assert.Equal("InProgress", Assert.Single((await wallet.GetTutorWalletAsync(20)).MonthlyCycles).CycleStatus);

        await Payments(db).CancelAndRefundBookingAsync(month[2].BookingId, 20, "Bận");
        Assert.Equal("FrozenByTutorCancel", Assert.Single((await wallet.GetTutorWalletAsync(20)).MonthlyCycles).CycleStatus);
        Assert.Equal(2, db.Notifications.Count(n => n.UserId == 1 && n.Type == "EscrowCycleFrozen"));
    }

    // Hủy lúc chưa có học phí thì chưa có gì để đóng băng; khi có tiền bị đóng băng thì Admin được báo đúng một lần.
    [Fact]
    public async Task AdminIsToldOnce_WhenMoneyIsFrozen_EvenIfFirstCancelHadNone()
    {
        using var db = CreateDb();
        var month = AddMonth(db, 3, "s1", "Pending", "Confirmed", "Confirmed", "Confirmed");
        foreach (var payment in db.Payments) payment.Status = "Pending";
        db.SaveChanges();
        await Payments(db).CancelAndRefundBookingAsync(month[0].BookingId, 20, "Bận");
        Assert.DoesNotContain(db.Notifications, n => n.Type == "EscrowCycleFrozen");

        foreach (var payment in db.Payments.Where(p => p.BookingId != month[0].BookingId)) payment.Status = "Success";
        db.SaveChanges();
        await Payments(db).CancelAndRefundBookingAsync(month[1].BookingId, 20, "Bận");
        await Payments(db).CancelAndRefundBookingAsync(month[2].BookingId, 20, "Bận");

        Assert.Single(db.Notifications, n => n.UserId == 1 && n.Type == "EscrowCycleFrozen");
    }

    // Gia sư duyệt cho học viên nghỉ cũng ghi CancelledBy là gia sư, nhưng đó không phải bỏ lớp.
    [Fact]
    public async Task AbsenceApprovedByTutor_DoesNotFreezeTheMonth()
    {
        using var db = CreateDb();
        var month = AddMonth(db, 3, "s1", "Completed", "Completed", "Completed", "Confirmed");
        var bookings = Bookings(db);
        var request = await bookings.RequestAbsenceAsync(10, month[3].BookingId, new AbsenceRequestDto { Reason = "Ốm" }, default);
        Assert.True((await bookings.RespondAbsenceAsync(20, month[3].BookingId, request.Data!.Value, true, default)).Success);

        Assert.Equal(20, month[3].CancelledBy);
        Assert.Equal(240000m, (await Wallet(db).GetTutorWalletAsync(20)).AvailableBalance);
    }

    [Fact]
    public async Task NextMonth_DoesNotHoldFinishedMonth()
    {
        using var db = CreateDb();
        AddMonth(db, -35, "s1", "Completed", "Completed");
        foreach (var lesson in AddMonth(db, 2, "s1", "Confirmed", "Confirmed"))
            lesson.BillingCycleIndex = 1;
        db.SaveChanges();

        var summary = await Wallet(db).GetTutorWalletAsync(20);

        Assert.Equal((160000m, 160000m), (summary.AvailableBalance, summary.EscrowBalance));
    }

    [Fact]
    public async Task RecurringBookings_MadeTheSameDay_ShareOneSeriesAndMonthIndex()
    {
        using var db = CreateDb();
        // Trang đặt lịch gửi mỗi thứ trong tuần một request.
        foreach (var (slotId, day) in new[] { (1, 3), (2, 5) })
        {
            var date = DateOnly.FromDateTime(NoonVn(day));
            AddSlot(db, slotId, date);
            var result = await Bookings(db).CreateFromSlotAsync(10, new CreateBookingDto
            {
                TutorId = 20, SlotId = slotId, SubjectId = 1, ScheduledDate = date, LearningType = "Group",
                IsRecurringPackage = true, RecurringMonths = 2
            });
            Assert.True(result.Success, result.Message);
        }

        var lessons = db.Bookings.ToList();
        Assert.Equal(32, Assert.Single(lessons.Select(b => b.SeriesId).Distinct())!.Length);
        var todayVn = DateOnly.FromDateTime(NoonVn(0));
        var dates = lessons.Select(b => b.ScheduledDate).ToList();
        Assert.All(lessons, b => Assert.Equal(BillingCycle.IndexOf(b.ScheduledDate, todayVn, dates), b.BillingCycleIndex));
        Assert.Equal(new[] { 0, 1 }, lessons.Select(b => b.BillingCycleIndex).Distinct().Order());
    }

    [Fact]
    public async Task NewSingleLesson_DoesNotLockMoneyAlreadyUnlocked()
    {
        using var db = CreateDb();
        AddMonth(db, -10, null, "Completed", "Completed");
        var date = DateOnly.FromDateTime(NoonVn(3));
        AddSlot(db, 1, date);

        var result = await Bookings(db).CreateFromSlotAsync(10, new CreateBookingDto
        {
            TutorId = 20, SlotId = 1, SubjectId = 1, ScheduledDate = date, LearningType = "Group"
        });

        Assert.True(result.Success, result.Message);
        Assert.Equal(160000m, (await Wallet(db).GetTutorWalletAsync(20)).AvailableBalance);
    }

    [Fact]
    public async Task Reschedule_KeepsLessonInItsOriginalMonth()
    {
        using var db = CreateDb();
        AddMonth(db, -10, null, "Completed", "Completed");
        var next = AddMonth(db, 28, null, "Confirmed")[0];
        var wallet = Wallet(db);
        Assert.Equal(160000m, (await wallet.GetTutorWalletAsync(20)).AvailableBalance);

        // Kéo buổi của tháng sau về giữa tháng đã dạy xong.
        var bookings = Bookings(db);
        var request = await bookings.RequestScheduleChangeAsync(20, next.BookingId, new ScheduleChangeRequestDto
        {
            NewDate = DateOnly.FromDateTime(NoonVn(2)), NewStartTime = next.StartTime, NewEndTime = next.EndTime
        }, default);
        Assert.True((await bookings.RespondScheduleChangeAsync(10, next.BookingId, request.Data!.Value, true, default)).Success);

        var summary = await wallet.GetTutorWalletAsync(20);
        Assert.Equal((160000m, 80000m), (summary.AvailableBalance, summary.EscrowBalance));
    }

    // ---------- Quy tắc rút tiền ----------

    // 5. Dưới mức tối thiểu hoặc vượt số dư đều bị chặn, kể cả khi tiền đang nằm trong lệnh đang chuyển.
    [Fact]
    public async Task Withdraw_BelowMinimumOrAboveBalance_IsRefused()
    {
        using var db = CreateDb();
        SeedBalance(db, 400000);
        var gateway = new FakeGateway();
        var wallet = Wallet(db, Payouts(db, gateway));

        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 99999m })).StatusCode);
        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 400001m })).StatusCode);

        Assert.Equal("Disbursing", (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 250000m })).Data!.Status);
        Assert.Equal(150000m, (await wallet.GetTutorWalletAsync(20)).AvailableBalance);
        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 150001m })).StatusCode);
        Assert.Single(gateway.Created);
    }

    // 6. Rút số lẻ tự do.
    [Theory]
    [InlineData(100000)]
    [InlineData(165000)]
    [InlineData(1420000)]
    [InlineData(1234567)]
    public async Task Withdraw_AnyWholeAmountFromMinimum_IsAccepted(int amount)
    {
        using var db = CreateDb();
        SeedBalance(db, 1500000);
        var gateway = new FakeGateway();

        var result = await Wallet(db, Payouts(db, gateway)).CreateWithdrawalRequestAsync(20, new() { Amount = amount });

        Assert.Equal((201, (decimal)amount), (result.StatusCode, result.Data!.Amount));
        Assert.Equal(amount, Assert.Single(gateway.Created).Amount);
    }

    // 7. Tối đa 2 lần mỗi ngày theo giờ Việt Nam; lệnh bị từ chối không mất lượt.
    [Fact]
    public async Task Withdraw_ThirdTimeInVietnamDay_IsRefused_UnlessOneWasRejected()
    {
        using var db = CreateDb();
        SeedBalance(db, 1000000);
        var lateLastNightUtc = DateTime.UtcNow.AddHours(7).Date.AddMinutes(-1).AddHours(-7);
        db.TutorWithdrawalRequests.Add(new TutorWithdrawalRequest
        {
            TutorId = 20, Amount = 100000m, BankCode = "MB", BankName = "MB", AccountNumber = "1",
            AccountHolderName = "GS", Status = "Approved", CreatedAt = lateLastNightUtc
        });
        db.SaveChanges();
        var wallet = Wallet(db);

        Assert.True((await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 100000m })).Success);
        var second = await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 100000m });
        Assert.True(second.Success);
        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 100000m })).StatusCode);

        await wallet.RejectWithdrawalAsync(1, second.Data!.WithdrawalId, "Sai tên");
        Assert.True((await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 100000m })).Success);
    }

    [Fact]
    public async Task Withdraw_FollowsLimitsSetByAdmin()
    {
        using var db = CreateDb();
        SeedBalance(db, 1000000);
        db.PlatformSettings.AddRange(
            new PlatformSetting { SettingKey = "AutoDisbursementEnabled", SettingValue = "false" },
            new PlatformSetting { SettingKey = "MinimumWithdrawalAmount", SettingValue = "200.000" },
            new PlatformSetting { SettingKey = "MaximumWithdrawalsPerDay", SettingValue = "1" });
        db.SaveChanges();
        var gateway = new FakeGateway();
        var wallet = Wallet(db, Payouts(db, gateway));

        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 199999m })).StatusCode);
        Assert.Equal("Pending", (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 200000m })).Data!.Status);
        Assert.Equal(400, (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 200000m })).StatusCode);
        Assert.Empty(gateway.Created);
    }

    // Nhiều gia sư rút cùng lúc thì DB hủy bớt giao dịch (deadlock, 40001). Hệ thống phải tự chạy lại, không bắt gia sư bấm lại.
    [Theory]
    [InlineData(2, 201, 1)]
    [InlineData(int.MaxValue, 409, 0)]
    public async Task Withdraw_DatabaseConflict_IsRetriedBeforeCallingPayOs(int conflicts, int expectedStatus, int expectedOrders)
    {
        using var db = CreateDb();
        SeedBalance(db, 500000);
        using var busy = new TutorPlatformDbContext(
            new DbContextOptionsBuilder<TutorPlatformDbContext>((DbContextOptions<TutorPlatformDbContext>)db.GetService<IDbContextOptions>())
                .AddInterceptors(new ConflictingSaves(conflicts)).Options);
        var gateway = new FakeGateway();

        var result = await Wallet(busy, Payouts(busy, gateway)).CreateWithdrawalRequestAsync(20, new() { Amount = 300000m });

        Assert.Equal(expectedStatus, result.StatusCode);
        Assert.Equal(expectedOrders, gateway.Created.Count);
        Assert.Equal(expectedOrders, await db.TutorWithdrawalRequests.CountAsync());
    }

    // ---------- Chuyển tiền qua payOS ----------

    // 8. Trong hạn mức thì tự chuyển, nhưng chỉ báo thành công khi ngân hàng báo tiền đã tới, và chỉ báo một lần.
    [Fact]
    public async Task WithinDailyLimit_IsSentAutomatically_AndReportedOnceWhenSucceeded()
    {
        using var db = CreateDb();
        SeedBalance(db, 3000000);
        var gateway = new FakeGateway();
        var hub = new FakeHub();
        var payouts = Payouts(db, gateway, hub);
        var wallet = Wallet(db, payouts);

        var sent = await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 3000000m });

        var w = db.TutorWithdrawalRequests.Single();
        Assert.Equal((201, "Disbursing", 3), (sent.StatusCode, w.Status, w.ProgressStep));
        var order = Assert.Single(gateway.Created);
        Assert.Equal((3000000L, "970422", "0909123456"), (order.Amount, order.ToBin, order.ToAccountNumber));

        gateway.Transfer = new() { State = PayoutTransactionState.Processing };
        await RunWorkerAsync(payouts);
        Assert.Equal("Disbursing", w.Status);
        Assert.Empty(db.Notifications);

        gateway.Transfer = new() { State = PayoutTransactionState.Succeeded, Reference = "FT2612", ToAccountName = "NGUYEN GIA SU" };
        await RunWorkerAsync(payouts);
        await RunWorkerAsync(payouts);
        await wallet.SyncWithdrawalAsync(20, w.WithdrawalId);

        Assert.Equal(("Approved", 4, "FT2612", "NGUYEN GIA SU"), (w.Status, w.ProgressStep, w.BankReferenceId, w.VerifiedAccountName));
        Assert.NotNull(w.ProcessedAt);
        Assert.Equal("WithdrawalApproved", Assert.Single(db.Notifications).Type);
        Assert.Equal(new[] { 1, 3, 3, 4 }, StepsSeenByTutor(hub));
        Assert.Single(gateway.Created);
        Assert.Equal(3000000m, (await wallet.GetTutorWalletAsync(20)).TotalWithdrawn);
    }

    // 9. Vượt 3 triệu (một lệnh hoặc cộng dồn trong ngày) thì chờ Admin; Admin duyệt là chuyển ngay.
    [Theory]
    [InlineData(0, 3000001)]
    [InlineData(2000000, 1500000)]
    public async Task OverDailyLimit_WaitsForAdmin_ThenIsSentOnApproval(int sentEarlierToday, int amount)
    {
        using var db = CreateDb();
        SeedBalance(db, 4000000);
        var gateway = new FakeGateway();
        var hub = new FakeHub();
        var payouts = Payouts(db, gateway, hub);
        var wallet = Wallet(db, payouts);
        if (sentEarlierToday > 0)
            Assert.Equal("Disbursing", (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = sentEarlierToday })).Data!.Status);
        gateway.Created.Clear();

        var request = (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = amount })).Data!;

        Assert.Equal(("Pending", 2), (request.Status, request.ProgressStep));
        Assert.Empty(gateway.Created);
        Assert.Contains(db.Notifications, n => n.UserId == 1 && n.Type == "WithdrawalNeedsAdmin");

        db.ChangeTracker.Clear(); // Admin duyệt ở một request khác
        Assert.True((await wallet.ApproveAutoWithdrawalAsync(1, request.WithdrawalId)).Success);
        await wallet.ApproveAutoWithdrawalAsync(1, request.WithdrawalId); // bấm hai lần không chuyển hai lần
        var w = db.TutorWithdrawalRequests.Single(x => x.WithdrawalId == request.WithdrawalId);
        Assert.Equal(("Disbursing", 3), (w.Status, w.ProgressStep));
        Assert.Equal(amount, Assert.Single(gateway.Created).Amount);

        gateway.Transfer = new() { State = PayoutTransactionState.Succeeded, Reference = "FT1" };
        await RunWorkerAsync(payouts);
        Assert.Equal(("Approved", 4, 1), (w.Status, w.ProgressStep, w.ProcessedByAdminId));

        var seenByAdmin = hub.SentToUsers.Where(e => e is { UserId: "1", Method: "WithdrawalProgressUpdated" })
            .Select(e => (TutorWithdrawalDto)e.Payload!).ToList();
        Assert.Equal(new[] { 3, 4 }, seenByAdmin.Select(x => x.ProgressStep));
        Assert.All(seenByAdmin, x => Assert.Equal(("Gia sư", "gs@test"), (x.TutorName, x.TutorEmail)));
    }

    [Theory]
    [InlineData("Tài khoản người nhận không tồn tại", "Rejected", true)]
    [InlineData("Tài khoản người nhận không tồn tại", "Rejected", false)]
    [InlineData("Beneficiary account not found", "Rejected", false)]
    [InlineData("Số dư tài khoản chi hộ không đủ", "Pending", true)]
    [InlineData("Số dư tài khoản chi hộ không đủ", "Pending", false)]
    [InlineData("Ngân hàng nhận đang bảo trì", "Pending", false)]
    public async Task FailedPayout_WrongAccountRefundsWallet_OtherErrorsGoToAdmin(string error, string expected, bool refusedAtOnce)
    {
        using var db = CreateDb();
        SeedBalance(db, 500000);
        var gateway = new FakeGateway { CreateError = refusedAtOnce ? new ApiException(200, "20", error) : null };
        var payouts = Payouts(db, gateway);
        var wallet = Wallet(db, payouts);

        await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 300000m });
        gateway.Transfer = new() { State = PayoutTransactionState.Failed, ErrorMessage = error };
        await RunWorkerAsync(payouts);

        var w = db.TutorWithdrawalRequests.Single();
        Assert.Equal(expected, w.Status);
        Assert.Contains(error, w.DisbursementError);
        var summary = await wallet.GetTutorWalletAsync(20);
        Assert.Null(Assert.Single(summary.Withdrawals).DisbursementError); // lỗi kỹ thuật chỉ Admin thấy
        var notification = Assert.Single(db.Notifications);

        if (expected == "Rejected")
        {
            Assert.Equal((500000m, 0), (summary.AvailableBalance, summary.WithdrawalsToday));
            Assert.Equal((20, "WithdrawalRejected"), (notification.UserId, notification.Type));
            return;
        }

        Assert.Equal((200000m, 1), (summary.AvailableBalance, summary.WithdrawalsToday));
        Assert.Equal((1, "WithdrawalNeedsAdmin"), (notification.UserId, notification.Type));
        gateway.CreateError = null;
        Assert.True((await wallet.ApproveAutoWithdrawalAsync(1, w.WithdrawalId)).Success);
        Assert.Equal("Disbursing", w.Status);
    }

    /// <summary>payOS không nói lý do thì Admin vẫn phải biết cần kiểm tra gì, không phải đọc lỗi tiếng Anh của SDK.</summary>
    [Fact]
    public void PayOsErrorWithoutReason_TellsAdminWhatToCheck()
    {
        Assert.Contains("IP máy chủ", WithdrawalPayoutService.DescribeError(new ForbiddenException(null!, null!, null!)));
        Assert.Equal("payOS trả lỗi HTTP 429", WithdrawalPayoutService.DescribeError(new TooManyRequestsException(null!, null!, null!)));
        Assert.Equal("payOS không phản hồi", WithdrawalPayoutService.DescribeError(new ConnectionTimeoutException("Request timed out")));
        Assert.Equal("payOS không phản hồi", WithdrawalPayoutService.DescribeError(
            new ConnectionException("Connection error occurred", new HttpRequestException())));
    }

    [Fact]
    public async Task NoReplyFromPayOs_IsReconciled_NotSentAgain()
    {
        using var db = CreateDb();
        SeedBalance(db, 500000);
        var gateway = new FakeGateway { CreateError = new ConnectionTimeoutException(), ReceivedDespiteError = true };
        var payouts = Payouts(db, gateway);

        await Wallet(db, payouts).CreateWithdrawalRequestAsync(20, new() { Amount = 300000m });
        await RunWorkerAsync(payouts); // còn trong thời gian chờ phản hồi

        var w = db.TutorWithdrawalRequests.Single();
        Assert.Equal("Disbursing", w.Status);
        Assert.Null(w.PayOsPayoutId);

        SentAgo(db, w, TimeSpan.FromMinutes(1));
        gateway.Transfer = new() { State = PayoutTransactionState.Succeeded, Reference = "FT9" };
        await RunWorkerAsync(payouts); // tìm thấy lệnh chi theo mã tham chiếu
        await RunWorkerAsync(payouts);

        Assert.Equal(("Approved", "FT9"), (w.Status, w.BankReferenceId));
        Assert.Single(gateway.Created);
    }

    [Fact]
    public async Task UnknownPayout_ReturnedToAdmin_IsCheckedBeforeAnyOtherAction()
    {
        using var db = CreateDb();
        SeedBalance(db, 500000);
        var gateway = new FakeGateway { CreateError = new ConnectionTimeoutException() };
        var payouts = Payouts(db, gateway);
        var wallet = Wallet(db, payouts);
        await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 300000m });
        var w = db.TutorWithdrawalRequests.Single();
        SentAgo(db, w, TimeSpan.FromMinutes(3));
        await RunWorkerAsync(payouts);
        Assert.Equal(("Pending", 2), (w.Status, w.ProgressStep));

        // Hóa ra payOS đã nhận lệnh: chuyển tay hay từ chối đều phải bị chặn, hệ thống nối tiếp lệnh cũ.
        gateway.Created.Add(new PayoutRequest { ReferenceId = w.IdempotencyKey! });
        var manual = await wallet.ApproveWithdrawalAsync(1, w.WithdrawalId, "/proof.png");

        Assert.Equal((409, "Disbursing"), (manual.StatusCode, w.Status));
        Assert.Equal(400, (await wallet.RejectWithdrawalAsync(1, w.WithdrawalId, "x")).StatusCode);
        Assert.Single(gateway.Created);
    }

    [Fact]
    public async Task WorkerAndTutorSyncTogether_NotifyOnce()
    {
        using var db = CreateDb();
        SeedBalance(db, 500000);
        var gateway = new FakeGateway();
        var payouts = Payouts(db, gateway);
        await Wallet(db, payouts).CreateWithdrawalRequestAsync(20, new() { Amount = 300000m });
        var w = db.TutorWithdrawalRequests.Single();
        gateway.Transfer = new() { State = PayoutTransactionState.Succeeded, Reference = "FT5" };

        // Tiến trình thứ hai chạy trọn vẹn trong lúc tiến trình thứ nhất đang chờ payOS trả lời.
        using var other = new TutorPlatformDbContext((DbContextOptions<TutorPlatformDbContext>)db.GetService<IDbContextOptions>());
        gateway.BeforeGet = async () =>
        {
            gateway.BeforeGet = null;
            await Payouts(other, gateway).SyncAsync(w.WithdrawalId);
        };
        await payouts.SyncAsync(w.WithdrawalId);

        Assert.Equal("Approved", w.Status);
        Assert.Single(await db.Notifications.AsNoTracking().Where(n => n.Type == "WithdrawalApproved").ToListAsync());
    }

    [Fact]
    public async Task WithoutPayOsKeys_AdminTransfersByHand()
    {
        using var db = CreateDb();
        SeedBalance(db, 500000);
        var wallet = Wallet(db, Payouts(db, new PayOSPayoutGateway("", "", "")));

        var request = (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 300000m })).Data!;

        Assert.Equal("Pending", request.Status);
        Assert.Equal(400, (await wallet.ApproveAutoWithdrawalAsync(1, request.WithdrawalId)).StatusCode);
        Assert.True((await wallet.ApproveWithdrawalAsync(1, request.WithdrawalId, "/proof.png")).Success);
        var w = db.TutorWithdrawalRequests.Single();
        Assert.Equal(("Approved", 4, "Manual"), (w.Status, w.ProgressStep, w.DisbursementMode));
    }

    [Theory]
    [InlineData(1, PayoutTransactionState.Received)]
    [InlineData(3, PayoutTransactionState.Processing)]
    [InlineData(6, PayoutTransactionState.Succeeded)]
    public async Task SandboxDelay_ReachesSucceededAfterFiveSeconds(int secondsAgo, PayoutTransactionState expected)
    {
        var id = $"sandbox-{DateTimeOffset.UtcNow.AddSeconds(-secondsAgo).ToUnixTimeMilliseconds()}-ref";

        var payout = await new SandboxDelayPayoutGateway().GetAsync(id);

        Assert.Equal(expected, Assert.Single(payout.Transactions).State);
    }

    [Fact]
    public void NapasBins_MatchBankListOnTheWebsite()
    {
        var page = File.ReadAllText(RepoFile("src/components/BankAccountManager.jsx"));
        var banks = Regex.Matches(page, "code: \"(\\w+)\", bin: \"(\\d{6})\"").ToDictionary(m => m.Groups[1].Value, m => m.Groups[2].Value);

        Assert.Equal(20, banks.Count);
        Assert.Equal(banks.Keys.Order(), NapasBins.Codes.Order());
        Assert.All(banks, bank => Assert.Equal(bank.Value, NapasBins.Find(bank.Key)));
    }

    // ---------- Lịch sử thanh toán ----------

    // 10. Lệnh rút hiện trong lịch sử của gia sư và đổi trạng thái theo tiến trình chuyển tiền.
    [Fact]
    public async Task PaymentHistory_ShowsWithdrawalProgress()
    {
        using var db = CreateDb();
        SeedBalance(db, 4000000);
        var gateway = new FakeGateway();
        var payouts = Payouts(db, gateway);
        var wallet = Wallet(db, payouts);
        async Task<UserPaymentHistoryDto> RowAsync() =>
            Assert.Single(await Payments(db).GetMyPaymentsAsync(20), x => x.Kind == "Withdrawal");

        var request = (await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 3500000m })).Data!;
        var waiting = await RowAsync();
        Assert.Equal(("Pending", 3500000m, "0909123456"), (waiting.Status, waiting.Amount, waiting.Withdrawal!.AccountNumber));

        await wallet.ApproveAutoWithdrawalAsync(1, request.WithdrawalId);
        Assert.Equal("Disbursing", (await RowAsync()).Status);

        gateway.Transfer = new() { State = PayoutTransactionState.Succeeded, Reference = "FT777" };
        await RunWorkerAsync(payouts);
        var done = await RowAsync();
        Assert.Equal(("Approved", "FT777"), (done.Status, done.TransactionCode));
        Assert.Equal((DateTimeKind.Utc, DateTimeKind.Utc), (done.CreatedAt.Kind, done.ProcessedAt!.Value.Kind));

        Assert.DoesNotContain(await Payments(db).GetMyPaymentsAsync(10), x => x.Kind == "Withdrawal");
    }

    [Fact]
    public async Task PaymentHistory_ShowsBookingAndSosRefundsToTheStudent()
    {
        using var db = CreateDb();
        AddBooking(db, 100, "Confirmed", NoonVn(3), "Success");
        await Payments(db).CancelAndRefundBookingAsync(100, 10, "Bận");
        db.SosRequests.Add(new SosRequest
        {
            RequestId = 5, StudentId = 10, SubjectId = 1, ImageUrl = "x", FeeAmount = 50000m, Status = "Expired",
            PaymentStatus = "Refunded", RefundConfirmedAt = DateTime.UtcNow
        });
        db.SaveChanges();

        var history = await Payments(db).GetMyPaymentsAsync(10);

        Assert.Equal(new[] { "BookingRefund", "Payment", "SosRefund" }, history.Select(x => x.Kind).Order());
        Assert.Equal(("Pending", 100000m), history.Where(x => x.Kind == "BookingRefund").Select(x => (x.Status, x.Amount)).Single());
        Assert.Equal(("Processed", 50000m), history.Where(x => x.Kind == "SosRefund").Select(x => (x.Status, x.Amount)).Single());
        Assert.DoesNotContain(await Payments(db).GetMyPaymentsAsync(20), x => x.Kind != "Payment");
    }

    // ---------- 11. File SQL ----------

    private const string PostgresScript = "1_supabase_postgres_payout_migration.sql";
    private const string MsSqlScript = "2_mssql_local_payout_migration.sql";

    [Theory]
    [InlineData("Bookings", "SeriesId BillingCycleIndex EscrowDisputeFrozen EscrowAdminReleased")]
    [InlineData("Payments", "TutorPaidAt PayoutProofUrl")]
    [InlineData("Refunds", "RefundProofUrl AdminConfirmedAt")]
    [InlineData("SosRequests", "RefundProofUrl RefundConfirmedAt")]
    [InlineData("SosSessions", "TutorPaidAt PayoutProofUrl")]
    [InlineData("TutorWithdrawalRequests", "DisbursementMode ProgressStep PayOsPayoutId PayOsTransactionState BankReferenceId VerifiedAccountName IdempotencyKey DisbursementError SubmittedToBankAt")]
    public void SqlScripts_AddEveryNewColumn(string table, string columns)
    {
        var expected = columns.Split(' ').Order();
        Assert.Equal(expected, PostgresColumns(table).Order());
        Assert.Equal(expected, MsSqlColumns(table).Order());
    }

    [Fact]
    public void SqlScripts_CreateWithdrawalTableWithEveryMappedColumn()
    {
        using var db = CreateDb();
        var mapped = db.Model.FindEntityType(typeof(TutorWithdrawalRequest))!.GetProperties().Select(p => p.Name).Order().ToList();

        var postgres = Between(ReadScript(PostgresScript), "CREATE TABLE IF NOT EXISTS \"TutorWithdrawalRequests\" (", ");");
        Assert.Equal(mapped, Regex.Matches(postgres, "^ +\"(\\w+)\" ", RegexOptions.Multiline).Select(m => m.Groups[1].Value)
            .Concat(PostgresColumns("TutorWithdrawalRequests")).Order());

        var mssql = Between(ReadScript(MsSqlScript), "CREATE TABLE dbo.TutorWithdrawalRequests (", ");");
        Assert.Equal(mapped, Regex.Matches(mssql, "^ +(?!CONSTRAINT)(\\w+) ", RegexOptions.Multiline).Select(m => m.Groups[1].Value)
            .Concat(MsSqlColumns("TutorWithdrawalRequests")).Order());
    }

    [Fact]
    public void SqlScripts_CanRunAgain_AndNeverRemoveData()
    {
        var postgres = ReadScript(PostgresScript);
        var mssql = ReadScript(MsSqlScript);

        Assert.All(new[] { postgres, mssql }, sql => Assert.DoesNotMatch(@"(?im)^\s*(DROP|DELETE|TRUNCATE|MERGE)\b", sql));
        Assert.DoesNotMatch("ADD COLUMN (?!IF NOT EXISTS)|CREATE TABLE (?!IF NOT EXISTS)|INDEX (?!IF NOT EXISTS)", Regex.Replace(postgres, "--.*", ""));
        Assert.Contains("ON CONFLICT (\"SettingKey\") DO NOTHING", postgres);

        var added = Regex.Matches(mssql, @"ALTER TABLE dbo\.(\w+) ADD (\w+)").Count;
        var guarded = Regex.Matches(mssql, @"IF COL_LENGTH\(N'dbo\.(\w+)', N'(\w+)'\) IS NULL\s+ALTER TABLE dbo\.\1 ADD \2 ").Count;
        Assert.Equal(added, guarded);
        Assert.DoesNotMatch(@"(?m)^\s*GO\s*$", mssql); // backend chạy cả file trong một lệnh
    }

    [Fact]
    public void SqlScripts_SeedTheSameSettings_AndGuardIdempotencyKey()
    {
        var postgres = ReadScript(PostgresScript);
        var mssql = ReadScript(MsSqlScript);
        var expected = new[]
        {
            "AutoDisbursementDailyLimit=3000000", "AutoDisbursementEnabled=true",
            "MaximumWithdrawalsPerDay=2", "MinimumWithdrawalAmount=100000"
        };

        Assert.Equal(expected, Regex.Matches(postgres, @"\('(\w+)', '(\w+)',").Select(m => $"{m.Groups[1].Value}={m.Groups[2].Value}").Order());
        Assert.Equal(expected, Regex.Matches(mssql, @"\(N'(\w+)', N'(\w+)',").Select(m => $"{m.Groups[1].Value}={m.Groups[2].Value}").Order());
        Assert.Matches("CREATE UNIQUE INDEX IF NOT EXISTS \"\\w+\"\\s+ON \"TutorWithdrawalRequests\" \\(\"IdempotencyKey\"\\) WHERE \"IdempotencyKey\" IS NOT NULL", postgres);
        Assert.Matches(@"CREATE UNIQUE INDEX \w+\s+ON dbo\.TutorWithdrawalRequests \(IdempotencyKey\) WHERE IdempotencyKey IS NOT NULL", mssql);
    }

    // ---------- Dữ liệu và đối tượng giả ----------

    /// <summary>Các buổi cách nhau 1 tuần, mỗi buổi học viên đã trả 100.000 ₫ (gia sư 80.000 ₫).</summary>
    private static List<Booking> AddMonth(TutorPlatformDbContext db, int firstDay, string? seriesId, params string[] statuses)
    {
        var firstId = 100 + db.Bookings.Count();
        var createdAt = DateTime.UtcNow.AddDays(Math.Min(firstDay, 0) - 1);
        var lessons = statuses.Select((status, i) =>
        {
            var lesson = AddBooking(db, firstId + i, status, NoonVn(firstDay + 7 * i), "Success", createdAt);
            lesson.SeriesId = seriesId;
            return lesson;
        }).ToList();
        db.SaveChanges();
        return lessons;
    }

    /// <summary>Gia sư 20 có tài khoản ngân hàng và đúng số dư khả dụng này, từ một kỳ đã dạy xong.</summary>
    private static void SeedBalance(TutorPlatformDbContext db, decimal available)
    {
        AddBank(db);
        var lesson = AddMonth(db, -10, "paid", "Completed")[0];
        db.Payments.Single(p => p.BookingId == lesson.BookingId).Amount = available / 0.8m;
        db.SaveChanges();
    }

    private static void AddSlot(TutorPlatformDbContext db, int slotId, DateOnly date)
    {
        db.AvailabilitySlots.Add(new AvailabilitySlot
        {
            SlotId = slotId, TutorId = 20, IsRecurring = true, StartTime = new TimeOnly(12, 0), EndTime = new TimeOnly(13, 0),
            DayOfWeek = date.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)date.DayOfWeek
        });
        db.SaveChanges();
    }

    private static void SentAgo(TutorPlatformDbContext db, TutorWithdrawalRequest w, TimeSpan ago)
    {
        w.SubmittedToBankAt = DateTime.UtcNow - ago;
        db.SaveChanges();
    }

    private static async Task RunWorkerAsync(WithdrawalPayoutService payouts)
    {
        await using var services = new ServiceCollection().AddSingleton(payouts).BuildServiceProvider();
        await new PayoutStatusSyncService(services.GetRequiredService<IServiceScopeFactory>(), NullLogger<PayoutStatusSyncService>.Instance)
            .SyncOnceAsync();
    }

    private static IEnumerable<int> StepsSeenByTutor(FakeHub hub) => hub.SentToUsers
        .Where(e => e is { UserId: "20", Method: "WithdrawalProgressUpdated" })
        .Select(e => ((TutorWithdrawalDto)e.Payload!).ProgressStep);

    private static IEnumerable<string> PostgresColumns(string table) =>
        Regex.Matches(ReadScript(PostgresScript), $"ALTER TABLE \"{table}\"([^;]*);")
            .SelectMany(m => Regex.Matches(m.Groups[1].Value, "ADD COLUMN IF NOT EXISTS \"(\\w+)\""))
            .Select(m => m.Groups[1].Value);

    private static IEnumerable<string> MsSqlColumns(string table) =>
        Regex.Matches(ReadScript(MsSqlScript), $@"ALTER TABLE dbo\.{table} ADD (\w+)").Select(m => m.Groups[1].Value);

    private static string Between(string text, string start, string end)
    {
        var from = text.IndexOf(start, StringComparison.Ordinal) + start.Length;
        return text[from..text.IndexOf(end, from, StringComparison.Ordinal)];
    }

    private static string ReadScript(string name) => File.ReadAllText(RepoFile($"TutorPlatform/Database/{name}"));

    private static string RepoFile(string relativePath)
    {
        for (var dir = new DirectoryInfo(AppContext.BaseDirectory); dir != null; dir = dir.Parent)
        {
            var path = Path.Combine(dir.FullName, relativePath);
            if (File.Exists(path)) return path;
        }
        throw new FileNotFoundException(relativePath);
    }

    /// <summary>DB báo xung đột giao dịch ở những lần lưu đầu tiên.</summary>
    private sealed class ConflictingSaves(int times) : SaveChangesInterceptor
    {
        private int _left = times;

        public override ValueTask<InterceptionResult<int>> SavingChangesAsync(
            DbContextEventData eventData, InterceptionResult<int> result, CancellationToken cancellationToken = default) =>
            _left-- > 0
                ? throw new DbUpdateException("conflict", new PostgresException("could not serialize access", "ERROR", "ERROR", "40001"))
                : base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private sealed class FakeGateway : IPayoutGateway
    {
        public bool IsReady => true;
        public List<PayoutRequest> Created { get; } = new();
        /// <summary>Lỗi trả về khi gửi lệnh chi. ReceivedDespiteError: payOS vẫn nhận lệnh dù phía mình báo lỗi.</summary>
        public Exception? CreateError { get; set; }
        public bool ReceivedDespiteError { get; init; }
        public PayoutTransaction Transfer { get; set; } = new() { State = PayoutTransactionState.Received };
        public Func<Task>? BeforeGet { get; set; }

        public Task<Payout> CreateAsync(PayoutRequest request, string idempotencyKey, CancellationToken ct = default)
        {
            Assert.Equal(request.ReferenceId, idempotencyKey);
            if (CreateError == null || ReceivedDespiteError)
                Created.Add(request);
            return CreateError == null ? Task.FromResult(Build(idempotencyKey)) : Task.FromException<Payout>(CreateError);
        }

        public async Task<Payout> GetAsync(string payoutId, CancellationToken ct = default)
        {
            if (BeforeGet != null) await BeforeGet();
            return Build(payoutId["payout-".Length..]);
        }

        public Task<Payout?> FindByReferenceAsync(string referenceId, CancellationToken ct = default) =>
            Task.FromResult(Created.Any(c => c.ReferenceId == referenceId) ? Build(referenceId) : null);

        public Task<PayoutAccountInfo> GetBalanceAsync(CancellationToken ct = default) => throw new NotSupportedException();

        private Payout Build(string referenceId) => new()
        {
            Id = $"payout-{referenceId}", ReferenceId = referenceId, ApprovalState = PayoutApprovalState.Processing, Transactions = [Transfer]
        };
    }
}
