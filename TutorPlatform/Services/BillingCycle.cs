namespace TutorPlatform.Services;

/// <summary>
/// Kỳ học phí 1 tháng của một đợt đặt lịch. Quy tắc phải khớp với src/utils/billingCycle.js ở frontend.
/// </summary>
public static class BillingCycle
{
    public const int FirstPaymentHours = 12;
    public const int LaterMonthPaymentLeadDays = 3;

    /// <summary>Kỳ thứ mấy (0 = tháng đầu) của ngày học trong đợt đặt lịch.</summary>
    public static int IndexOf(DateOnly date, DateOnly bookingDateVn, IReadOnlyCollection<DateOnly> batchDates)
    {
        var first = batchDates.Count == 0 ? date : batchDates.Min();
        var last = batchDates.Count == 0 ? date : batchDates.Max();
        var anchor = first >= bookingDateVn && first <= bookingDateVn.AddDays(7) ? bookingDateVn : first;
        if (last < anchor.AddMonths(1) || last < first.AddMonths(1))
            return 0;

        var index = 0;
        while (date >= anchor.AddMonths(index + 1))
            index++;
        return index;
    }

    /// <summary>
    /// Hạn thanh toán (UTC). Tháng đầu: 12 giờ. Tháng sau: 3 ngày trước buổi đầu của tháng đó,
    /// nhưng luôn chừa ít nhất 12 giờ. Không bao giờ muộn hơn giờ vào học.
    /// </summary>
    public static DateTime PaymentDeadlineUtc(
        DateTime nowUtc,
        DateTime lessonStartVn,
        int cycleIndex,
        DateTime cycleFirstLessonStartVn)
    {
        var deadline = nowUtc.AddHours(FirstPaymentHours);
        if (cycleIndex > 0)
        {
            var laterMonthDeadline = cycleFirstLessonStartVn.AddHours(-7).AddDays(-LaterMonthPaymentLeadDays);
            if (laterMonthDeadline > deadline)
                deadline = laterMonthDeadline;
        }

        var lessonStartUtc = lessonStartVn.AddHours(-7);
        if (deadline > lessonStartUtc)
            deadline = lessonStartUtc;
        return DateTime.SpecifyKind(deadline, DateTimeKind.Utc);
    }
}
