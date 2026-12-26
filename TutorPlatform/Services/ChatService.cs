using Microsoft.AspNetCore.SignalR;
using Microsoft.EntityFrameworkCore;
using TutorPlatform.Datas;
using TutorPlatform.DTOs;
using TutorPlatform.Hubs;
using TutorPlatform.Model;

namespace TutorPlatform.Services;

public class ChatService
{
    private readonly TutorPlatformDbContext _db;
    private readonly IHubContext<AppHub> _hub;
    private readonly CloudinaryStorageService _storage;
    private readonly NotificationService _notifications;

    public ChatService(
        TutorPlatformDbContext db,
        IHubContext<AppHub> hub,
        CloudinaryStorageService storage,
        NotificationService notifications)
    {
        _db = db;
        _hub = hub;
        _storage = storage;
        _notifications = notifications;
    }

    public async Task<Conversation> GetOrCreateAsync(int userId, int otherUserId, int? bookingId, CancellationToken cancellationToken)
    {
        if (userId == otherUserId)
            throw new InvalidOperationException("Không thể chat với chính mình.");

        var conv = await _db.Conversations.FirstOrDefaultAsync(c =>
            (c.User1Id == userId && c.User2Id == otherUserId) ||
            (c.User1Id == otherUserId && c.User2Id == userId), cancellationToken);

        if (conv == null)
        {
            conv = new Conversation
            {
                User1Id = Math.Min(userId, otherUserId),
                User2Id = Math.Max(userId, otherUserId),
                BookingId = bookingId,
                CreatedAt = DateTime.UtcNow
            };
            _db.Conversations.Add(conv);
            await _db.SaveChangesAsync(cancellationToken);
        }

        return conv;
    }

    public async Task<int> CountUnreadConversationsAsync(int userId, CancellationToken cancellationToken)
    {
        return await _db.Conversations
            .AsNoTracking()
            .Where(c => (c.User1Id == userId || c.User2Id == userId)
                && c.Messages.Any(m => m.SenderId != userId && !m.IsRead))
            .CountAsync(cancellationToken);
    }

    public async Task<List<ConversationDto>> ListAsync(int userId, CancellationToken cancellationToken)
    {
        var convs = await _db.Conversations
            .AsNoTracking()
            .Include(c => c.User1)
            .Include(c => c.User2)
            .Include(c => c.Messages)
            .Where(c => c.User1Id == userId || c.User2Id == userId)
            .OrderByDescending(c => c.LastMessageAt ?? c.CreatedAt)
            .ToListAsync(cancellationToken);

        return convs.Select(c =>
        {
            var other = c.User1Id == userId ? c.User2 : c.User1;
            var last = c.Messages.OrderByDescending(m => m.SentAt).FirstOrDefault();
            return new ConversationDto
            {
                ConversationId = c.ConversationId,
                OtherUserId = other.UserId,
                OtherUserName = other.FullName,
                OtherAvatarUrl = other.AvatarUrl,
                LastMessage = ChatAttachmentStore.PreviewText(last?.Content, last?.AttachmentType),
                LastMessageAt = c.LastMessageAt,
                UnreadCount = c.Messages.Count(m => m.SenderId != userId && !m.IsRead)
            };
        }).ToList();
    }

    public async Task<List<ChatMessageDto>> MessagesAsync(int userId, int conversationId, CancellationToken cancellationToken)
    {
        var conv = await RequireMember(userId, conversationId, cancellationToken);
        var items = await _db.Messages
            .AsNoTracking()
            .Include(m => m.Sender)
            .Where(m => m.ConversationId == conversationId)
            .OrderBy(m => m.SentAt)
            .ToListAsync(cancellationToken);

        var unread = await _db.Messages
            .Where(m => m.ConversationId == conversationId && m.SenderId != userId && !m.IsRead)
            .ToListAsync(cancellationToken);
        foreach (var m in unread) m.IsRead = true;
        await _db.SaveChangesAsync(cancellationToken);

        return items.Select(Map).ToList();
    }

    public async Task<ChatMessageDto> SendAsync(
        int userId,
        int conversationId,
        string? content,
        IFormFile? file,
        CancellationToken cancellationToken)
    {
        string? attachmentUrl = null;
        string? attachmentType = null;
        if (file is not null)
        {
            (attachmentUrl, attachmentType) = await ChatAttachmentStore.SaveAsync(
                _storage, file, "chat", cancellationToken);
        }

        if (string.IsNullOrWhiteSpace(content) && attachmentUrl is null)
            throw new InvalidOperationException("Nhập tin nhắn hoặc đính kèm ảnh/tệp.");

        var conv = await RequireMember(userId, conversationId, cancellationToken);
        var sender = await _db.Users.FindAsync(new object[] { userId }, cancellationToken);
        var msg = new Message
        {
            ConversationId = conversationId,
            SenderId = userId,
            Content = ChatAttachmentStore.FallbackContent(content, attachmentType),
            AttachmentUrl = attachmentUrl,
            AttachmentType = attachmentType,
            IsRead = false,
            SentAt = DateTime.UtcNow
        };
        _db.Messages.Add(msg);
        conv.LastMessageAt = msg.SentAt;
        await _db.SaveChangesAsync(cancellationToken);

        var dto = Map(msg, sender?.FullName ?? "User");

        await _hub.Clients.Group($"conv-{conversationId}").SendAsync("ReceiveMessage", dto, cancellationToken);
        var otherId = conv.User1Id == userId ? conv.User2Id : conv.User1Id;
        await _hub.Clients.User(otherId.ToString()).SendAsync("ReceiveMessage", dto, cancellationToken);

        try
        {
            var preview = ChatAttachmentStore.PreviewText(msg.Content, msg.AttachmentType);
            await _notifications.NotifyAsync(
                otherId,
                "NewMessage",
                $"Tin nhắn mới từ {sender?.FullName ?? "Người dùng"}",
                preview,
                "Conversation",
                conversationId,
                cancellationToken);
        }
        catch
        {
            /* Lỗi gửi thông báo không làm hỏng tin nhắn đã gửi */
        }

        return dto;
    }

    private async Task<Conversation> RequireMember(int userId, int conversationId, CancellationToken cancellationToken)
    {
        var conv = await _db.Conversations.FirstOrDefaultAsync(c => c.ConversationId == conversationId, cancellationToken)
            ?? throw new KeyNotFoundException("Không tìm thấy cuộc trò chuyện.");
        if (conv.User1Id != userId && conv.User2Id != userId)
            throw new UnauthorizedAccessException();
        return conv;
    }

    private static ChatMessageDto Map(Message m) => Map(m, m.Sender.FullName);

    private static ChatMessageDto Map(Message m, string senderName) => new()
    {
        MessageId = m.MessageId,
        ConversationId = m.ConversationId,
        SenderId = m.SenderId,
        SenderName = senderName,
        Content = m.Content,
        AttachmentUrl = m.AttachmentUrl,
        AttachmentType = m.AttachmentType,
        SentAt = m.SentAt
    };
}
