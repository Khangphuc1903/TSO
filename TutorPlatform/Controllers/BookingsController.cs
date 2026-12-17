using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using TutorPlatform.DTOs;
using TutorPlatform.Services;

namespace TutorPlatform.Controllers;

[ApiController]
[Route("api/bookings")]
public class BookingsController : ControllerBase
{
    private readonly BookingService _bookingService;

    public BookingsController(BookingService bookingService)
    {
        _bookingService = bookingService;
    }

    [Authorize(Roles = "Student,Parent")]
    [HttpPost]
    public async Task<IActionResult> Create([FromBody] CreateBookingDto dto, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized(new { message = "Không xác định được người dùng đăng nhập." });

        try
        {
            var result = await _bookingService.CreateFromSlotAsync(userId, dto, cancellationToken);
            return result.Success
                ? StatusCode(result.StatusCode, new { message = result.Message, booking = result.Data })
                : StatusCode(result.StatusCode, new { message = result.Message });
        }
        catch (Exception)
        {
            return StatusCode(StatusCodes.Status503ServiceUnavailable, new
            {
                message = "Không thể đặt lịch hiện tại. Vui lòng thử lại sau."
            });
        }
    }

    [Authorize]
    [HttpGet("mine")]
    public async Task<IActionResult> Mine(CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var role = User.IsInRole("Tutor")
            ? "Tutor"
            : User.FindFirstValue(ClaimTypes.Role) ?? "Student";
        var items = await _bookingService.ListMineAsync(userId, role, cancellationToken);
        try
        {
            await _bookingService.EnsureTodayRemindersAsync(userId, cancellationToken);
        }
        catch
        {
            /* nhắc lịch lỗi không được làm trống danh sách buổi học */
        }
        return Ok(items);
    }

    [Authorize(Roles = "Tutor")]
    [HttpPost("{id:int}/reject")]
    public async Task<IActionResult> Reject(int id, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RejectAsync(userId, id, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/absence-request")]
    public async Task<IActionResult> RequestAbsence(int id, [FromBody] AbsenceRequestDto dto, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RequestAbsenceAsync(userId, id, dto, cancellationToken);
        return result.Success
            ? StatusCode(result.StatusCode, new { message = result.Message, requestId = result.Data })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent")]
    [HttpPost("{id:int}/absence/{requestId:int}/approve")]
    public async Task<IActionResult> ApproveAbsence(int id, int requestId, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RespondAbsenceAsync(userId, id, requestId, true, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent")]
    [HttpPost("{id:int}/absence/{requestId:int}/reject")]
    public async Task<IActionResult> RejectAbsence(int id, int requestId, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RespondAbsenceAsync(userId, id, requestId, false, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/absence/{requestId:int}/cancel")]
    public async Task<IActionResult> CancelAbsence(int id, int requestId, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.CancelAbsenceAsync(userId, id, requestId, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/reschedule-requests")]
    public async Task<IActionResult> RequestScheduleChange(
        int id, [FromBody] ScheduleChangeRequestDto dto, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RequestScheduleChangeAsync(userId, id, dto, cancellationToken);
        return result.Success
            ? StatusCode(result.StatusCode, new { message = result.Message, requestId = result.Data })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/reschedule-requests/{requestId:int}/accept")]
    public async Task<IActionResult> AcceptScheduleChange(int id, int requestId, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RespondScheduleChangeAsync(userId, id, requestId, true, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/reschedule-requests/{requestId:int}/reject")]
    public async Task<IActionResult> RejectScheduleChange(int id, int requestId, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.RespondScheduleChangeAsync(userId, id, requestId, false, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/reschedule-requests/{requestId:int}/cancel")]
    public async Task<IActionResult> CancelScheduleChange(int id, int requestId, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.CancelScheduleChangeAsync(userId, id, requestId, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Tutor")]
    [HttpPost("{id:int}/confirm")]
    public async Task<IActionResult> Confirm(int id, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.ConfirmAsync(userId, id, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Tutor")]
    [HttpPost("confirm-batch")]
    public async Task<IActionResult> ConfirmBatch([FromBody] ConfirmBatchBookingsRequest request, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.ConfirmBatchAsync(userId, request?.BookingIds ?? new List<int>(), cancellationToken);
        return StatusCode(result.StatusCode, new { message = result.Message, confirmedCount = result.ConfirmedCount });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/complete")]
    public async Task<IActionResult> Complete(int id, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.CompleteAsync(userId, id, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Tutor")]
    [HttpPost("{id:int}/lesson-report")]
    public async Task<IActionResult> LessonReport(int id, [FromBody] LessonReportDto dto, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.SaveLessonReportAsync(userId, id, dto, cancellationToken);
        return result.Success
            ? Ok(new { message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpGet("learning-reports")]
    public async Task<IActionResult> LearningReports(CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var role = User.IsInRole("Tutor")
            ? "Tutor"
            : User.IsInRole("Parent")
                ? "Parent"
                : "Student";
        var result = await _bookingService.GetLearningReportsAsync(userId, role, cancellationToken);
        return Ok(result);
    }

    [Authorize(Roles = "Student,Parent,Tutor")]
    [HttpPost("{id:int}/meet-link")]
    public async Task<IActionResult> EnsureMeetLink(int id, CancellationToken cancellationToken)
    {
        var userIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (!int.TryParse(userIdValue, out var userId))
            return Unauthorized();
        var result = await _bookingService.EnsureMeetLinkAsync(userId, id, cancellationToken);
        return result.Success
            ? Ok(new { meetingUrl = result.MeetingUrl, message = result.Message })
            : StatusCode(result.StatusCode, new { message = result.Message });
    }
}

public class ConfirmBatchBookingsRequest
{
    public List<int> BookingIds { get; set; } = new();
}
