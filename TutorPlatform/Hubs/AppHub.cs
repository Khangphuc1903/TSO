using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using System.Security.Claims;
using TutorPlatform.Services;
using TutorPlatform.Datas;
using Microsoft.EntityFrameworkCore;

namespace TutorPlatform.Hubs;

[Authorize]
public class AppHub : Hub
{
    private const int MaxWhiteboardPayloadLength = 32_000;

    private static readonly HashSet<string> WhiteboardActions = new(StringComparer.Ordinal)
    {
        "stroke", "rect", "arrow", "text", "set-bg", "undo", "clear", "sync-request", "sync-state"
    };

    private readonly TutorPlatformDbContext _db;

    public AppHub(TutorPlatformDbContext db) => _db = db;

    public override Task OnConnectedAsync()
    {
        if (int.TryParse(Context.User?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            SosPresence.Connected(userId, Context.ConnectionId);
        return base.OnConnectedAsync();
    }

    public override Task OnDisconnectedAsync(Exception? exception)
    {
        if (int.TryParse(Context.User?.FindFirstValue(ClaimTypes.NameIdentifier), out var userId))
            SosPresence.Disconnected(userId, Context.ConnectionId);
        return base.OnDisconnectedAsync(exception);
    }

    public async Task JoinConversation(int conversationId)
    {
        if (!int.TryParse(Context.UserIdentifier, out var userId))
            throw new HubException("Không xác định được người dùng.");
        var conversation = await _db.Conversations.AsNoTracking()
            .FirstOrDefaultAsync(c => c.ConversationId == conversationId);
        if (conversation is null || (conversation.User1Id != userId && conversation.User2Id != userId))
            throw new HubException("Bạn không có quyền tham gia cuộc trò chuyện này.");
        await Groups.AddToGroupAsync(Context.ConnectionId, $"conv-{conversationId}");
    }

    public async Task JoinSosSession(int sessionId)
    {
        if (!int.TryParse(Context.UserIdentifier, out var userId))
            throw new HubException("Không xác định được người dùng.");
        var allowed = await _db.SosSessions.AsNoTracking()
            .AnyAsync(s => s.SessionId == sessionId && (s.StudentId == userId || s.TutorId == userId));
        if (!allowed)
            throw new HubException("Bạn không có quyền tham gia phiên SOS này.");
        await Groups.AddToGroupAsync(Context.ConnectionId, $"sos-session-{sessionId}");
    }

    public async Task JoinGroupChat(int groupId)
    {
        await Groups.AddToGroupAsync(Context.ConnectionId, $"group-{groupId}");
    }

    public async Task SosCallSignal(int sessionId, string type, string payload)
    {
        if (!int.TryParse(Context.UserIdentifier, out var userId))
            throw new HubException("Không xác định được người dùng.");

        var session = await _db.SosSessions.AsNoTracking()
            .Include(s => s.Request)
            .FirstOrDefaultAsync(s => s.SessionId == sessionId && (s.StudentId == userId || s.TutorId == userId));
        if (session is null)
            throw new HubException("Bạn không có quyền gọi SOS này.");

        var isTerminateSignal = type is "hangup" or "session-ended";
        if (!isTerminateSignal)
        {
            var now = DateTime.UtcNow;
            var ended = session.EndedAt != null || (session.EndsAt != null && session.EndsAt <= now);
            if (ended)
                throw new HubException("Phiên SOS đã kết thúc, không thể gọi thoại.");

            var isPaid = session.Request.PaymentStatus == "Paid"
                || (session.BookingId != null && await _db.Payments.AnyAsync(
                    p => p.BookingId == session.BookingId && p.Status == "Success"));
            if (!isPaid)
                throw new HubException("Học viên cần hoàn tất thanh toán phí SOS trước khi gọi điện.");
        }

        await Clients.OthersInGroup($"sos-session-{sessionId}").SendAsync("SosCallSignal", new
        {
            sessionId,
            type,
            payload,
            fromUserId = userId
        });
    }

    /// <summary>Chuyển tiếp thao tác bảng trắng cho người còn lại trong phòng. Server không lưu nét vẽ.</summary>
    public async Task SosWhiteboardAction(int sessionId, string actionType, string payloadJson)
    {
        if (!int.TryParse(Context.UserIdentifier, out var userId))
            throw new HubException("Không xác định được người dùng.");
        if (!WhiteboardActions.Contains(actionType ?? ""))
            throw new HubException("Thao tác bảng trắng không hợp lệ.");
        if (payloadJson is null || payloadJson.Length > MaxWhiteboardPayloadLength)
            throw new HubException("Dữ liệu bảng trắng quá lớn.");

        var session = await _db.SosSessions.AsNoTracking()
            .FirstOrDefaultAsync(s => s.SessionId == sessionId && (s.StudentId == userId || s.TutorId == userId));
        if (session is null)
            throw new HubException("Bạn không có quyền tham gia phiên SOS này.");
        if (actionType != "sync-request" && session.HasEnded(DateTime.UtcNow))
            throw new HubException("Phiên SOS đã kết thúc, bảng trắng đã khóa.");

        await Clients.OthersInGroup($"sos-session-{sessionId}").SendAsync("SosWhiteboardAction", new
        {
            sessionId,
            actionType,
            payloadJson,
            fromUserId = userId
        });
    }
}
