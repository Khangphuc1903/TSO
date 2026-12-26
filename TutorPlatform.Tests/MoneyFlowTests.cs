using System.Reflection;
using Microsoft.AspNetCore.Mvc;
using PayOS.Models.Webhooks;
using TutorPlatform.Controllers;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Model;
using static TutorPlatform.Tests.TestSupport;

namespace TutorPlatform.Tests;

public class MoneyFlowTests
{
    [Theory]
    [InlineData("Production", "true")]
    [InlineData("Development", null)]
    [InlineData("Development", "false")]
    public async Task SimulateSuccess_OutsideExplicitDevMode_IsBlocked(string environment, string? flag)
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, "Pending", NoonVn(3), "Pending");

        var result = await Payments(db, environment, flag).SimulateSuccessAsync(100, 10);

        Assert.Equal(404, result.StatusCode);
        Assert.Equal("Pending", booking.Status);
        Assert.Equal("Pending", db.Payments.Single().Status);
    }

    [Fact]
    public async Task SimulateSuccess_InDevelopmentWithFlag_StillWorks()
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, "Pending", NoonVn(3), "Pending");

        Assert.True((await Payments(db, "Development", "true").SimulateSuccessAsync(100, 10)).Success);
        Assert.Equal("Confirmed", booking.Status);
    }

    [Fact]
    public async Task Webhook_PaidOnTime_ConfirmsBookingWithoutRefund()
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, "Pending", NoonVn(3), "Pending");

        Assert.True((await Payments(db).ProcessPayOsWebhookAsync(PaidWebhook(100))).Success);

        Assert.Equal("Confirmed", booking.Status);
        Assert.Equal("Success", db.Payments.Single().Status);
        Assert.Empty(db.Refunds);
        Assert.Equal(80000m, (await Wallet(db).GetTutorWalletAsync(20)).EscrowBalance);
    }

    [Theory]
    [InlineData("Cancelled")]
    [InlineData("Rejected")]
    [InlineData("Excused")]
    public async Task Webhook_AfterBookingClosed_RefundsOnceAndTellsStudentAndAdmin(string status)
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, status, NoonVn(3), "Cancelled");

        // PayOS có thể gửi cùng một webhook nhiều lần.
        for (var i = 0; i < 2; i++)
            Assert.True((await Payments(db).ProcessPayOsWebhookAsync(PaidWebhook(100))).Success);

        Assert.Equal(status, booking.Status);
        var refund = Assert.Single(db.Refunds);
        Assert.Equal(100000m, refund.Amount);
        Assert.Equal("Pending", refund.Status);
        Assert.Equal("Refunded", db.Payments.Single().Status);
        Assert.Contains(db.Notifications, n => n.UserId == 10 && n.Type == "PaymentRefundPending");
        Assert.Contains(db.Notifications, n => n.UserId == 1 && n.Type == "RefundPending");
        Assert.Equal(0m, (await Wallet(db).GetTutorWalletAsync(20)).EscrowBalance);
    }

    [Fact]
    public async Task Webhook_SecondPaymentForSameBooking_IsRefunded()
    {
        using var db = CreateDb();
        AddBooking(db, 100, "Confirmed", NoonVn(3), "Success");
        AddPayment(db, 200, 100, "Cancelled", "200");

        await Payments(db).ProcessPayOsWebhookAsync(PaidWebhook(200));

        Assert.Equal(200, Assert.Single(db.Refunds).PaymentId);
        Assert.Equal(80000m, (await Wallet(db).GetTutorWalletAsync(20)).EscrowBalance);
    }

    [Fact]
    public async Task Webhook_RepeatedAfterStudentWasRefunded_DoesNotRestorePayment()
    {
        using var db = CreateDb();
        AddBooking(db, 100, "Confirmed", NoonVn(3), "Success");
        Assert.True((await Payments(db).CancelAndRefundBookingAsync(100, 10, "bận")).Success);

        await Payments(db).ProcessPayOsWebhookAsync(PaidWebhook(100));

        Assert.Equal("Refunded", db.Payments.Single().Status);
        Assert.Single(db.Refunds);
    }

    [Theory]
    [InlineData("Expired")]
    [InlineData("Cancelled")]
    public async Task Webhook_SosPaidAfterRequestClosed_GoesToRefundQueue(string status)
    {
        using var db = CreateDb();
        db.SosRequests.Add(new SosRequest
        {
            RequestId = 1, StudentId = 10, SubjectId = 1, ImageUrl = "x", FeeAmount = 100000m,
            Status = status, PaymentStatus = "Cancelled", PaymentOrderCode = "300"
        });
        db.SaveChanges();

        await Payments(db).ProcessPayOsWebhookAsync(PaidWebhook(300));

        var request = db.SosRequests.Single();
        Assert.Equal(status, request.Status);
        Assert.Equal("Refunded", request.PaymentStatus);
        Assert.Null(request.RefundConfirmedAt);
        Assert.Contains(db.Notifications, n => n.UserId == 1 && n.Type == "SosRefundPending");
    }

    [Theory]
    [InlineData("Pending")]
    [InlineData("Paid")] // dữ liệu cũ: bị ghi "Paid" ngay khi gia sư nhận ca
    public async Task Wallet_FinishedSosSession_CanBeWithdrawnOnce(string payoutStatus)
    {
        using var db = CreateDb();
        AddFinishedSos(db, payoutStatus, null);
        AddBank(db);
        var wallet = Wallet(db);

        Assert.Equal(80000m, (await wallet.GetTutorWalletAsync(20)).AvailableBalance);
        Assert.True((await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 80000m })).Success);
        Assert.False((await wallet.CreateWithdrawalRequestAsync(20, new() { Amount = 80000m })).Success);
    }

    [Fact]
    public async Task Wallet_SosAlreadyTransferredByAdmin_IsNotPaidAgain()
    {
        using var db = CreateDb();
        AddFinishedSos(db, "Paid", DateTime.UtcNow);

        var summary = await Wallet(db).GetTutorWalletAsync(20);

        Assert.Equal(0m, summary.AvailableBalance);
        Assert.Equal(80000m, summary.TotalWithdrawn);
    }

    [Fact]
    public void Admin_HasNoPerLessonPayoutEndpoint()
    {
        // Ví và yêu cầu rút tiền là đường chi trả duy nhất cho gia sư.
        var routes = typeof(AdminController).GetMethods()
            .SelectMany(m => m.GetCustomAttributes<HttpPostAttribute>())
            .Select(a => a.Template)
            .ToList();

        Assert.DoesNotContain("payouts/{paymentId:int}/confirm", routes);
        Assert.DoesNotContain("payouts/sos-sessions/{sessionId:int}/confirm", routes);
        Assert.Contains("withdrawals/{withdrawalId:int}/approve", routes);
    }

    [Theory]
    [InlineData(10, 20)] // học viên xin nghỉ, gia sư duyệt
    [InlineData(20, 10)] // gia sư xin nghỉ, học viên duyệt
    public async Task ApprovedAbsence_OtherSideApproves_RefundsStudentInFull(int requester, int reviewer)
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, "Confirmed", NoonVn(3), "Success");
        var service = Bookings(db);
        var request = await service.RequestAbsenceAsync(requester, 100, new AbsenceRequestDto { Reason = "Bận việc" }, default);

        Assert.Equal(403, (await service.RespondAbsenceAsync(requester, 100, request.Data!.Value, true, default)).StatusCode);
        Assert.True((await service.RespondAbsenceAsync(reviewer, 100, request.Data.Value, true, default)).Success);

        Assert.Equal("Excused", booking.Status);
        Assert.Equal(100000m, Assert.Single(db.Refunds).Amount);
        Assert.Equal("Refunded", db.Payments.Single().Status);
        var wallet = await Wallet(db).GetTutorWalletAsync(20);
        Assert.Equal(0m, wallet.EscrowBalance);
        Assert.Equal(0m, wallet.AvailableBalance);
    }

    [Fact]
    public async Task RejectedAbsence_KeepsLessonAndMoney()
    {
        using var db = CreateDb();
        var booking = AddBooking(db, 100, "Confirmed", NoonVn(3), "Success");
        var service = Bookings(db);
        var request = await service.RequestAbsenceAsync(10, 100, new AbsenceRequestDto { Reason = "Bận việc" }, default);

        Assert.True((await service.RespondAbsenceAsync(20, 100, request.Data!.Value, false, default)).Success);

        Assert.Equal("Confirmed", booking.Status);
        Assert.Empty(db.Refunds);
    }

    [Fact]
    public async Task ApprovedAbsence_UnpaidLesson_CancelsPaymentLinkWithoutRefund()
    {
        using var db = CreateDb();
        AddBooking(db, 100, "Pending", NoonVn(3), "Pending");
        var service = Bookings(db);
        var request = await service.RequestAbsenceAsync(10, 100, new AbsenceRequestDto { Reason = "Bận việc" }, default);

        Assert.True((await service.RespondAbsenceAsync(20, 100, request.Data!.Value, true, default)).Success);

        Assert.Empty(db.Refunds);
        Assert.Equal("Cancelled", db.Payments.Single().Status);
    }

    private static Webhook PaidWebhook(long orderCode)
    {
        var data = new WebhookData
        {
            OrderCode = orderCode, Amount = 100000, Description = "TSG", AccountNumber = "1",
            Reference = "REF" + orderCode, TransactionDateTime = "2026-12-26 10:00:00", Currency = "VND",
            PaymentLinkId = "link", Code = "00", Description2 = "success"
        };
        return new Webhook
        {
            Code = "00", Description = "success", Success = true, Data = data,
            Signature = new PayOS.Crypto.CryptoProvider().CreateSignatureFromObject(data, ChecksumKey)!
        };
    }

    private static void AddFinishedSos(TutorPlatformDbContext db, string payoutStatus, DateTime? tutorPaidAt)
    {
        db.SosRequests.Add(new SosRequest
        {
            RequestId = 1, StudentId = 10, SubjectId = 1, ImageUrl = "x", FeeAmount = 100000m,
            Status = "Claimed", PaymentStatus = "Paid", ClaimedByTutorId = 20
        });
        db.SosSessions.Add(new SosSession
        {
            SessionId = 1, RequestId = 1, StudentId = 10, TutorId = 20, FeeAmount = 100000m, DurationMinutes = 15,
            StartedAt = DateTime.UtcNow.AddHours(-2), EndedAt = DateTime.UtcNow.AddHours(-1),
            PayoutStatus = payoutStatus, TutorPaidAt = tutorPaidAt
        });
        db.SaveChanges();
    }

    private static void AddBank(TutorPlatformDbContext db)
    {
        db.UserBankAccounts.Add(new UserBankAccount
        {
            Id = 1, UserId = 20, BankCode = "MB", BankName = "MB", AccountNumber = "1", AccountHolderName = "GS", IsDefault = true
        });
        db.SaveChanges();
    }
}
