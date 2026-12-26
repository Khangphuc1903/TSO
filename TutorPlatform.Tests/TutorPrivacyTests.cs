using System.Text.Json;
using TutorPlatform.DTOs;
using TutorPlatform.Services;
using static TutorPlatform.Tests.TestSupport;

namespace TutorPlatform.Tests;

public class TutorPrivacyTests
{
    [Fact]
    public async Task PublicSearchAndDetail_DoNotContainContactData()
    {
        using var db = CreateDb();
        var service = new TutorSearchService(db);

        var json = JsonSerializer.Serialize(new object?[]
        {
            await service.SearchAsync(new TutorSearchRequest()),
            await service.GetDetailAsync(20)
        });

        Assert.Contains("\"TutorId\":20", json);
        Assert.DoesNotContain("0900000000", json);
        Assert.DoesNotContain("gs@test", json);
        Assert.DoesNotContain("Address", json);
    }

    [Theory]
    [InlineData(null, false, false)] // khách
    [InlineData(11, false, false)]   // học viên chưa học với gia sư
    [InlineData(10, false, true)]    // học viên có buổi đã xác nhận
    [InlineData(20, false, true)]    // chính gia sư
    [InlineData(1, true, true)]      // admin
    public async Task Phone_OnlyVisibleToPeopleWhoNeedIt(int? viewerId, bool isAdmin, bool visible)
    {
        using var db = CreateDb();
        AddBooking(db, 100, "Confirmed", NoonVn(3), "Success");

        var detail = await new TutorSearchService(db).GetDetailAsync(20, default, viewerId, isAdmin);

        Assert.Equal(visible ? "0900000000" : null, detail!.PhoneNumber);
    }

    [Theory]
    [InlineData("Pending")]
    [InlineData("AwaitingTutor")]
    [InlineData("Cancelled")]
    public async Task Phone_HiddenWhileBookingIsNotConfirmed(string status)
    {
        using var db = CreateDb();
        AddBooking(db, 100, status, NoonVn(3));

        Assert.Null((await new TutorSearchService(db).GetDetailAsync(20, default, 10))!.PhoneNumber);
    }
}
