import { useEffect, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { MessageCircle, Search, Sparkles, Users } from "lucide-react";
import { ChatComposer, ChatMessageBody } from "../components/ChatMedia";
import GroupChatPane from "../components/GroupChatPane";
import { avatarUrl, getUser, isLoggedIn, loginPath } from "../auth";
import { createAppHub } from "../api/hub";
import { getConversations, getMessages, sendMessage, sendMessageAttachment } from "../api/study";
import { getMyStudyGroupChats } from "../api/studyGroups";
import StarfieldCanvas from "../components/StarfieldCanvas";

export default function Messages() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") === "groups" ? "groups" : "direct";
  const activeId = Number(searchParams.get("c") || 0);
  const groupId = Number(searchParams.get("g") || 0);
  const me = getUser();
  const myId = Number(me?.userId || 0);
  const myEmail = (me?.email || "").toLowerCase();

  const [convos, setConvos] = useState([]);
  const [groups, setGroups] = useState([]);
  const [messages, setMessages] = useState([]);
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const [sendError, setSendError] = useState("");
  const [hubReady, setHubReady] = useState(false);
  const bottomRef = useRef(null);
  const hubRef = useRef(null);

  const loadConvos = async () => {
    const data = await getConversations();
    setConvos(data || []);
  };

  const loadGroups = async () => {
    const data = await getMyStudyGroupChats();
    setGroups(Array.isArray(data) ? data : data.items || []);
  };

  const loadMessages = async (id) => {
    const data = await getMessages(id);
    const list = Array.isArray(data) ? data : [];
    const seen = new Set();
    setMessages(list.filter((m) => {
      const idn = Number(m.messageId);
      if (!idn || seen.has(idn)) return false;
      seen.add(idn);
      return true;
    }));
  };

  const appendMessage = (msg) => {
    if (!msg?.messageId) return;
    setMessages((prev) => (prev.some((m) => Number(m.messageId) === Number(msg.messageId)) ? prev : [...prev, msg]));
  };

  useEffect(() => {
    if (!isLoggedIn()) {
      setError("Đăng nhập để nhắn tin với gia sư hoặc nhóm học.");
      return;
    }
    loadConvos().catch(() => setError("Không tải được tin nhắn."));
    loadGroups().catch(() => {});

    const hub = createAppHub();
    hubRef.current = hub;
    hub.on("ReceiveMessage", (msg) => {
      if (msg?.groupId && !msg?.conversationId) return;
      const cid = Number(msg?.conversationId);
      if (!cid) return;
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "groups") return;
      const openId = Number(params.get("c") || 0);
      if (cid === openId) appendMessage(msg);
      loadConvos();
    });
    hub.on("ReceiveGroupMessage", (msg) => {
      if (!msg?.groupId) return;
      loadGroups();
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "groups") return;
      if (!params.get("c")) {
        setSearchParams({ tab: "groups", g: String(msg.groupId) });
      }
    });
    hub.start()
      .then(async () => {
        setHubReady(true);
        try {
          const data = await getMyStudyGroupChats();
          const list = Array.isArray(data) ? data : data.items || [];
          for (const g of list) {
            if (g?.groupId) await hub.invoke("JoinGroupChat", Number(g.groupId));
          }
        } catch {
          /* ignore */
        }
      })
      .catch(() => {});
    return () => {
      hub.off("ReceiveMessage");
      hub.off("ReceiveGroupMessage");
      hub.stop();
      hubRef.current = null;
      setHubReady(false);
    };
  }, []);

  useEffect(() => {
    if (tab !== "direct" || !activeId) return;
    loadMessages(activeId).catch(() => setSendError("Không tải được tin nhắn cuộc trò chuyện này."));
  }, [activeId, tab]);

  useEffect(() => {
    if (!hubReady || tab !== "direct" || !activeId) return;
    hubRef.current?.invoke("JoinConversation", activeId).catch(() => {});
  }, [hubReady, activeId, tab]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleSend = async ({ content, file }) => {
    if (!activeId) return;
    setSendError("");
    try {
      const msg = file
        ? await sendMessageAttachment(activeId, { content, file })
        : await sendMessage(activeId, content);
      appendMessage(msg);
      loadConvos();
    } catch (err) {
      setSendError(err.response?.data?.message || "Không gửi được tin nhắn. Bạn vẫn đang đăng nhập, thử gửi lại.");
      throw err;
    }
  };

  const active = convos.find((c) => c.conversationId === activeId);
  const activeGroup = groups.find((g) => g.groupId === groupId);
  const filteredConvos = convos.filter((c) => {
    const q = query.trim().toLowerCase();
    if (!q) return true;
    return (
      (c.otherUserName || "").toLowerCase().includes(q) ||
      (c.otherUserEmail || "").toLowerCase().includes(q)
    );
  });
  const filteredGroups = groups.filter((g) =>
    (g.title || "").toLowerCase().includes(query.trim().toLowerCase())
  );

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden pt-7 pb-10 px-6 text-white">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-75" starCount={70} shootingStars={false} />
        <div className="relative z-10 max-w-6xl mx-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-teal-100 bg-white/10 border border-white/15 px-3 py-1 rounded-full mb-2.5">
            <Sparkles size={13} className="text-brand-300" />
            Chat 1-1 và chat nhóm realtime
          </span>
          <h1 className="text-2xl sm:text-3xl font-bold text-white">Tin nhắn</h1>
        </div>
      </section>

      <main className="relative z-10 max-w-6xl mx-auto px-6 -mt-5 pb-8">
        {!isLoggedIn() ? (
          <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-12 text-center">
            <MessageCircle className="mx-auto text-brand-600 mb-3" />
            <p className="text-slate-500">
              {error || "Đăng nhập để nhắn tin với gia sư hoặc nhóm học."}{" "}
              <Link to={loginPath("/messages")} className="text-brand-600 font-medium hover:underline">
                Đăng nhập
              </Link>
            </p>
          </div>
        ) : error ? (
          <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-12 text-center">
            <MessageCircle className="mx-auto text-brand-600 mb-3" />
            <p className="text-slate-600">{error}</p>
            <p className="text-sm text-slate-400 mt-2">Phiên đăng nhập vẫn còn. Không cần đăng nhập lại.</p>
            <button
              type="button"
              onClick={() => {
                setError("");
                loadConvos().catch(() => setError("Không tải được tin nhắn."));
                loadGroups().catch(() => {});
              }}
              className="mt-4 inline-flex items-center rounded-lg bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700"
            >
              Thử lại
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-[300px_1fr] gap-4 h-[calc(100vh-12rem)]">
            <aside className="bg-white rounded-2xl shadow-lg border border-slate-100 overflow-hidden flex flex-col">
              <div className="p-4 border-b border-slate-100">
                <div className="flex mb-3">
                  <button
                    type="button"
                    onClick={() => setSearchParams({})}
                    className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                      tab === "direct"
                        ? "border-brand-600 text-brand-600"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    <MessageCircle size={14} /> Cá nhân
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchParams({ tab: "groups" })}
                    className={`flex-1 flex items-center justify-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 transition-colors ${
                      tab === "groups"
                        ? "border-brand-600 text-brand-600"
                        : "border-transparent text-slate-500 hover:text-slate-700"
                    }`}
                  >
                    <Users size={14} /> Nhóm học
                  </button>
                </div>
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={tab === "groups" ? "Tìm nhóm..." : "Tìm theo tên..."}
                    className="w-full rounded-lg border border-slate-200 pl-9 pr-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                  />
                </div>
              </div>
              <div className="overflow-y-auto flex-1">
                {tab === "direct" && (
                  <>
                    {filteredConvos.length === 0 && (
                      <p className="p-4 text-sm text-slate-500">
                        Chưa có cuộc trò chuyện. Vào hồ sơ gia sư hoặc thành viên nhóm rồi bấm Nhắn tin.
                      </p>
                    )}
                    {filteredConvos.map((c) => (
                      <button
                        key={c.conversationId}
                        type="button"
                        onClick={() => setSearchParams({ c: String(c.conversationId) })}
                        className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                          c.conversationId === activeId ? "bg-brand-50" : "hover:bg-slate-50"
                        }`}
                      >
                        <img
                          src={c.otherAvatarUrl || avatarUrl(c.otherUserName)}
                          alt=""
                          className="h-11 w-11 rounded-full object-cover ring-2 ring-slate-100"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900 truncate">{c.otherUserName}</p>
                            {c.unreadCount > 0 && (
                              <span className="text-[10px] font-semibold bg-brand-600 text-white rounded-full min-w-5 h-5 px-1.5 grid place-items-center">
                                {c.unreadCount}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-400 truncate">{c.otherUserEmail}</p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {c.lastMessage || "Chưa có tin nhắn"}
                          </p>
                        </div>
                      </button>
                    ))}
                  </>
                )}
                {tab === "groups" && (
                  <>
                    {filteredGroups.length === 0 && (
                      <p className="p-4 text-sm text-slate-500">
                        Chưa có nhóm.{" "}
                        <Link to="/study-groups" className="text-brand-600 hover:underline">
                          Tìm nhóm học
                        </Link>
                      </p>
                    )}
                    {filteredGroups.map((g) => (
                      <button
                        key={g.groupId}
                        type="button"
                        onClick={() => setSearchParams({ tab: "groups", g: String(g.groupId) })}
                        className={`w-full flex items-center gap-3 px-4 py-3 text-left transition-colors ${
                          g.groupId === groupId ? "bg-brand-50" : "hover:bg-slate-50"
                        }`}
                      >
                        <span className="h-11 w-11 rounded-full bg-brand-50 text-brand-600 grid place-items-center flex-shrink-0">
                          <Users size={18} />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-slate-900 truncate">{g.title}</p>
                          <p className="text-xs text-slate-500 truncate mt-0.5">
                            {g.lastMessage || `${g.subjectName} • ${g.memberCount} thành viên`}
                          </p>
                        </div>
                      </button>
                    ))}
                  </>
                )}
              </div>
            </aside>

            {tab === "groups" ? (
              groupId ? (
                <GroupChatPane
                  groupId={groupId}
                  title={activeGroup?.title}
                  members={[]}
                  onLeftGroup={(leftId) => {
                    setGroups((prev) => prev.filter((g) => Number(g.groupId) !== Number(leftId)));
                    setSearchParams({ tab: "groups" });
                  }}
                  className="h-full min-h-0"
                />
              ) : (
                <section className="bg-white rounded-2xl shadow-lg border border-slate-100 flex flex-col overflow-hidden">
                  <div className="flex-1 grid place-items-center text-center px-6">
                    <div>
                      <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 mb-3">
                        <Users size={26} />
                      </span>
                      <p className="font-medium text-slate-900">Chọn một nhóm học</p>
                      <p className="text-sm text-slate-500 mt-1">Chat realtime với các bạn đã tham gia cùng nhóm.</p>
                    </div>
                  </div>
                </section>
              )
            ) : (
              <section className="bg-white rounded-2xl shadow-lg border border-slate-100 flex flex-col overflow-hidden">
                {!activeId ? (
                  <div className="flex-1 grid place-items-center text-center px-6">
                    <div>
                      <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600 mb-3">
                        <MessageCircle size={26} />
                      </span>
                      <p className="font-medium text-slate-900">Chọn một cuộc trò chuyện</p>
                      <p className="text-sm text-slate-500 mt-1">Nhắn tin với gia sư hoặc học viên đã kết nối với bạn.</p>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-3">
                      <img
                        src={active?.otherAvatarUrl || avatarUrl(active?.otherUserName)}
                        alt=""
                        className="h-10 w-10 rounded-full object-cover ring-2 ring-brand-50"
                      />
                      <div>
                        <p className="font-semibold text-slate-900">{active?.otherUserName || "Chat"}</p>
                        <p className="text-xs text-slate-500">
                          {active?.otherUserEmail || "Đã kết nối qua TSG"}
                          {myEmail ? ` · bạn: ${myEmail}` : ""}
                        </p>
                      </div>
                    </div>
                    <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-surface/60">
                      {messages.map((m) => {
                        const mine = myId > 0 && Number(m.senderId) === myId;
                        return (
                          <div key={m.messageId} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                            <div
                              className={`max-w-[75%] rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                                mine
                                  ? "bg-brand-600 text-white rounded-br-md"
                                  : "bg-white text-slate-800 border border-slate-100 rounded-bl-md"
                              }`}
                            >
                              {!mine && (
                                <p className="text-[11px] font-medium text-brand-600 mb-0.5">
                                  {m.senderName}
                                  {m.senderEmail ? ` · ${m.senderEmail}` : ""}
                                </p>
                              )}
                              <ChatMessageBody m={m} mine={mine} />
                              {m.sentAt && (
                                <p className={`text-[10px] mt-1 ${mine ? "text-white/70" : "text-slate-400"}`}>
                                  {new Date(m.sentAt).toLocaleTimeString("vi-VN", {
                                    hour: "2-digit",
                                    minute: "2-digit",
                                  })}
                                </p>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      <div ref={bottomRef} />
                    </div>
                    <div>
                      {sendError && (
                        <div className="mx-3 mt-3 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
                          {sendError}
                        </div>
                      )}
                      <ChatComposer onSend={handleSend} placeholder="Nhắn tin, gửi ảnh hoặc file..." />
                    </div>
                  </>
                )}
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}
