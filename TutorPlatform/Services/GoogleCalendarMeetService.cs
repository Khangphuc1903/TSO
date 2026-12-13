using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class GoogleCalendarMeetService
{
    private readonly IHttpClientFactory _httpFactory;
    private readonly IConfiguration _config;
    private readonly IServiceScopeFactory _scopeFactory;
    private readonly ILogger<GoogleCalendarMeetService> _logger;

    public GoogleCalendarMeetService(
        IHttpClientFactory httpFactory,
        IConfiguration config,
        IServiceScopeFactory scopeFactory,
        ILogger<GoogleCalendarMeetService> logger)
    {
        _httpFactory = httpFactory;
        _config = config;
        _scopeFactory = scopeFactory;
        _logger = logger;
    }

    public bool IsConfigured =>
        !string.IsNullOrWhiteSpace(_config["GoogleCalendar:ClientId"]) &&
        !string.IsNullOrWhiteSpace(_config["GoogleCalendar:ClientSecret"]) &&
        !string.IsNullOrWhiteSpace(_config["GoogleCalendar:RefreshToken"]);

    public async Task<(bool Ok, string? MeetingUrl, string? ErrorMessage)> EnsureBookingMeetingAsync(int bookingId, CancellationToken ct = default)
    {
        if (!IsConfigured)
            return (false, null, "Chưa cấu hình GoogleCalendar (ClientId/ClientSecret/RefreshToken).");

        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<TutorPlatformDbContext>();

            var booking = await db.Bookings
                .Include(b => b.Student)
                .Include(b => b.Tutor).ThenInclude(t => t.Tutor)
                .Include(b => b.Subject)
                .FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);

            if (booking == null)
                return (false, null, "Không tìm thấy buổi học.");

            if (!string.IsNullOrWhiteSpace(booking.MeetingUrl))
                return (true, booking.MeetingUrl, null);

            if (booking.Location != null && booking.Location.StartsWith("SOS:", StringComparison.Ordinal))
                return (false, null, "Phiên SOS sử dụng phòng gọi trực tiếp.");

            var (accessToken, tokenErr) = await GetAccessTokenAsync(ct);
            if (string.IsNullOrWhiteSpace(accessToken))
                return (false, null, tokenErr ?? "Không lấy được Access Token từ Google.");

            var client = _httpFactory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            // 1. Thử tạo phòng Meet với cấu hình OPEN qua Google Meet REST API v2
            var meetingUri = await TryCreateOpenMeetSpaceAsync(client, ct);

            // 2. Tạo sự kiện trên Google Calendar + mời Gia sư & Học viên + nhắc lịch tự động
            var calendarId = Uri.EscapeDataString(_config["GoogleCalendar:CalendarId"]?.Trim() is { Length: > 0 } cid ? cid : "primary");
            var startLocal = booking.ScheduledDate.ToDateTime(booking.StartTime);
            var endLocal = booking.ScheduledDate.ToDateTime(booking.EndTime);
            if (endLocal <= startLocal)
                endLocal = endLocal.AddDays(1);

            var subjectName = booking.Subject?.SubjectName ?? "Buổi học kèm";
            var tutorName = booking.Tutor?.Tutor?.FullName ?? "Gia sư";
            var studentName = booking.Student?.FullName ?? "Học viên";

            var attendees = new[] { booking.Tutor?.Tutor?.Email, booking.Student?.Email }
                .Where(e => !string.IsNullOrWhiteSpace(e))
                .Select(e => e!.Trim())
                .Distinct(StringComparer.OrdinalIgnoreCase)
                .Select(email => new { email })
                .ToArray();

            object eventBody = string.IsNullOrWhiteSpace(meetingUri)
                ? new
                {
                    summary = $"[TSGTutor] {subjectName} - {tutorName} & {studentName} (#{booking.BookingId})",
                    description = $"Buổi học trực tuyến trên nền tảng TSGTutor.\nMã buổi học: #{booking.BookingId}\nMôn học: {subjectName}\nGia sư: {tutorName}\nHọc viên: {studentName}",
                    start = new { dateTime = startLocal.ToString("yyyy-MM-ddTHH:mm:ss"), timeZone = "Asia/Ho_Chi_Minh" },
                    end = new { dateTime = endLocal.ToString("yyyy-MM-ddTHH:mm:ss"), timeZone = "Asia/Ho_Chi_Minh" },
                    attendees,
                    conferenceData = new
                    {
                        createRequest = new
                        {
                            requestId = $"tsg-{booking.BookingId}-{Guid.NewGuid():N}",
                            conferenceSolutionKey = new { type = "hangoutsMeet" }
                        }
                    },
                    reminders = new
                    {
                        useDefault = false,
                        overrides = new object[]
                        {
                            new { method = "email", minutes = 60 },
                            new { method = "popup", minutes = 30 },
                            new { method = "popup", minutes = 10 }
                        }
                    }
                }
                : new
                {
                    summary = $"[TSGTutor] {subjectName} - {tutorName} & {studentName} (#{booking.BookingId})",
                    location = meetingUri,
                    description = $"Phòng học Google Meet (Mở): {meetingUri}\nMã buổi học: #{booking.BookingId}\nMôn học: {subjectName}\nGia sư: {tutorName}\nHọc viên: {studentName}",
                    start = new { dateTime = startLocal.ToString("yyyy-MM-ddTHH:mm:ss"), timeZone = "Asia/Ho_Chi_Minh" },
                    end = new { dateTime = endLocal.ToString("yyyy-MM-ddTHH:mm:ss"), timeZone = "Asia/Ho_Chi_Minh" },
                    attendees,
                    reminders = new
                    {
                        useDefault = false,
                        overrides = new object[]
                        {
                            new { method = "email", minutes = 60 },
                            new { method = "popup", minutes = 30 },
                            new { method = "popup", minutes = 10 }
                        }
                    }
                };

            var url = $"https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events?sendUpdates=all"
                + (string.IsNullOrWhiteSpace(meetingUri) ? "&conferenceDataVersion=1" : "");

            using var content = new StringContent(JsonSerializer.Serialize(eventBody), Encoding.UTF8, "application/json");
            using var resp = await client.PostAsync(url, content, ct);
            var body = await resp.Content.ReadAsStringAsync(ct);

            if (!resp.IsSuccessStatusCode)
            {
                _logger.LogWarning("Google Calendar event creation failed ({Status}) for booking #{BookingId}: {Body}",
                    resp.StatusCode, booking.BookingId, body);
                if (!string.IsNullOrWhiteSpace(meetingUri))
                {
                    booking.MeetingUrl = meetingUri;
                    await db.SaveChangesAsync(ct);
                    return (true, meetingUri, null);
                }
                return (false, null, $"Google Calendar API lỗi {(int)resp.StatusCode}: {body}");
            }

            using var doc = JsonDocument.Parse(body);
            var eventId = doc.RootElement.TryGetProperty("id", out var idProp) ? idProp.GetString() : null;
            if (string.IsNullOrWhiteSpace(meetingUri) &&
                doc.RootElement.TryGetProperty("hangoutLink", out var linkProp))
            {
                meetingUri = linkProp.GetString();
            }

            if (!string.IsNullOrWhiteSpace(meetingUri) || !string.IsNullOrWhiteSpace(eventId))
            {
                booking.MeetingUrl = meetingUri;
                booking.GoogleEventId = eventId;
                await db.SaveChangesAsync(ct);
            }
            return (!string.IsNullOrWhiteSpace(meetingUri), meetingUri,
                string.IsNullOrWhiteSpace(meetingUri) ? "Google Calendar không trả về link Meet." : null);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không tạo được Google Meet/Calendar cho booking #{BookingId}", bookingId);
            return (false, null, ex.Message);
        }
    }

    public async Task DeleteEventAsync(string? googleEventId, CancellationToken ct = default)
    {
        if (!IsConfigured || string.IsNullOrWhiteSpace(googleEventId))
            return;

        try
        {
            var (accessToken, _) = await GetAccessTokenAsync(ct);
            if (string.IsNullOrWhiteSpace(accessToken))
                return;

            var calendarId = Uri.EscapeDataString(_config["GoogleCalendar:CalendarId"]?.Trim() is { Length: > 0 } cid ? cid : "primary");
            var client = _httpFactory.CreateClient();
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);

            var url = $"https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events/{Uri.EscapeDataString(googleEventId)}?sendUpdates=all";
            await client.DeleteAsync(url, ct);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không xóa được sự kiện Google Calendar {EventId}", googleEventId);
        }
    }

    public async Task<(bool Ok, string? ErrorMessage)> UpdateBookingEventAsync(
        int bookingId, string googleEventId, CancellationToken ct = default)
    {
        if (!IsConfigured)
            return (false, "Chưa cấu hình Google Calendar.");

        try
        {
            using var scope = _scopeFactory.CreateScope();
            var db = scope.ServiceProvider.GetRequiredService<TutorPlatformDbContext>();
            var booking = await db.Bookings.FirstOrDefaultAsync(b => b.BookingId == bookingId, ct);
            if (booking == null)
                return (false, "Không tìm thấy buổi học.");

            var (accessToken, tokenError) = await GetAccessTokenAsync(ct);
            if (string.IsNullOrWhiteSpace(accessToken))
                return (false, tokenError ?? "Không lấy được Access Token từ Google.");

            var calendarId = Uri.EscapeDataString(_config["GoogleCalendar:CalendarId"]?.Trim() is { Length: > 0 } cid ? cid : "primary");
            var eventUrl = $"https://www.googleapis.com/calendar/v3/calendars/{calendarId}/events/{Uri.EscapeDataString(googleEventId)}?sendUpdates=all";
            var eventBody = new
            {
                start = new
                {
                    dateTime = booking.ScheduledDate.ToDateTime(booking.StartTime).ToString("yyyy-MM-ddTHH:mm:ss"),
                    timeZone = "Asia/Ho_Chi_Minh"
                },
                end = new
                {
                    dateTime = booking.ScheduledDate.ToDateTime(booking.EndTime).ToString("yyyy-MM-ddTHH:mm:ss"),
                    timeZone = "Asia/Ho_Chi_Minh"
                }
            };
            using var request = new HttpRequestMessage(HttpMethod.Patch, eventUrl)
            {
                Content = new StringContent(JsonSerializer.Serialize(eventBody), Encoding.UTF8, "application/json")
            };
            request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            using var response = await _httpFactory.CreateClient().SendAsync(request, ct);
            var body = await response.Content.ReadAsStringAsync(ct);
            if (!response.IsSuccessStatusCode)
            {
                _logger.LogWarning(
                    "Google Calendar event update failed ({Status}) for booking #{BookingId}: {Body}",
                    response.StatusCode, bookingId, body);
                return (false, $"Google Calendar API lỗi {(int)response.StatusCode}.");
            }

            return (true, null);
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không cập nhật được sự kiện Google Calendar cho booking #{BookingId}", bookingId);
            return (false, "Không thể cập nhật lịch trên Google Calendar.");
        }
    }

    private async Task<string?> TryCreateOpenMeetSpaceAsync(HttpClient client, CancellationToken ct)
    {
        try
        {
            var payload = JsonSerializer.Serialize(new
            {
                config = new
                {
                    accessType = "OPEN",
                    entryPointAccess = "ALL"
                }
            });
            using var content = new StringContent(payload, Encoding.UTF8, "application/json");
            using var resp = await client.PostAsync("https://meet.googleapis.com/v2/spaces", content, ct);
            var body = await resp.Content.ReadAsStringAsync(ct);
            if (!resp.IsSuccessStatusCode)
            {
                _logger.LogWarning("Google Meet REST API spaces.create returned {Status}: {Body}", resp.StatusCode, body);
                return null;
            }
            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.TryGetProperty("meetingUri", out var uriProp) ? uriProp.GetString() : null;
        }
        catch (Exception ex)
        {
            _logger.LogWarning(ex, "Không gọi được Google Meet REST API v2/spaces");
            return null;
        }
    }

    private async Task<(string? Token, string? Error)> GetAccessTokenAsync(CancellationToken ct)
    {
        var client = _httpFactory.CreateClient();
        using var form = new FormUrlEncodedContent(new Dictionary<string, string>
        {
            ["client_id"] = _config["GoogleCalendar:ClientId"]!,
            ["client_secret"] = _config["GoogleCalendar:ClientSecret"]!,
            ["refresh_token"] = _config["GoogleCalendar:RefreshToken"]!,
            ["grant_type"] = "refresh_token",
        });

        using var resp = await client.PostAsync("https://oauth2.googleapis.com/token", form, ct);
        var body = await resp.Content.ReadAsStringAsync(ct);
        if (!resp.IsSuccessStatusCode)
        {
            _logger.LogWarning("Google OAuth refresh_token exchange failed ({Status}): {Body}", resp.StatusCode, body);
            return (null, $"Google OAuth lỗi {(int)resp.StatusCode}: {body}");
        }

        using var doc = JsonDocument.Parse(body);
        var tok = doc.RootElement.TryGetProperty("access_token", out var tokProp) ? tokProp.GetString() : null;
        return (tok, tok == null ? "Không nhận được access_token từ Google." : null);
    }
}
