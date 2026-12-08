using System.Reflection;
using TutorPlatform.Services;
using Xunit;

namespace TutorPlatform.Tests;

public class RecurringBookingTests
{
    [Theory]
    [InlineData("2026-01-05", "246", 1, 14)]
    [InlineData("2024-02-05", "357", 1, 12)]
    [InlineData("2026-12-31", "246", 1, 13)]
    public void GenerateRecurringDates_ShouldMatchPatternAndMonthBoundary(
        string startText,
        string pattern,
        int months,
        int expectedCount)
    {
        var start = DateOnly.Parse(startText);
        var patternDays = pattern == "246"
            ? new HashSet<byte> { 1, 3, 5 }
            : new HashSet<byte> { 2, 4, 6 };

        var method = typeof(BookingService).GetMethod(
            "GenerateRecurringDates",
            BindingFlags.NonPublic | BindingFlags.Static);
        Assert.NotNull(method);

        var result = Assert.IsType<List<DateOnly>>(method!.Invoke(null, new object[] { start, months, patternDays }));
        Assert.Equal(expectedCount, result.Count);
        Assert.All(result, date =>
        {
            var iso = date.DayOfWeek == DayOfWeek.Sunday ? (byte)7 : (byte)date.DayOfWeek;
            Assert.Contains(iso, patternDays);
            Assert.True(date < start.AddMonths(months));
        });
    }

    [Fact]
    public void GenerateRecurringDates_ShouldHandleLeapFebruary()
    {
        var method = typeof(BookingService).GetMethod(
            "GenerateRecurringDates",
            BindingFlags.NonPublic | BindingFlags.Static);
        Assert.NotNull(method);

        var start = new DateOnly(2024, 2, 1);
        var patternDays = new HashSet<byte> { 1, 3, 5 };
        var result = Assert.IsType<List<DateOnly>>(method!.Invoke(null, new object[] { start, 1, patternDays }));

        Assert.DoesNotContain(new DateOnly(2024, 3, 1), result);
        Assert.Equal(12, result.Count);
    }
}
