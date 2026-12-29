import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowRight, Calendar, CheckCircle2, Mic, MicOff, PhoneCall, PhoneOff, Siren, Sparkles, Volume2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { ChatComposer, ChatMessageBody } from "../components/ChatMedia";
import { getUser, isLoggedIn } from "../auth";
import { createAppHub } from "../api/hub";
import {
  endSosSession,
  getSosMessages,
  getSosSession,
  reviewSosSession,
  sendSosAttachment,
  sendSosMessage,
} from "../api/sos";
import { createPaymentIntent } from "../api/payment";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref, formatVnd, formatTimeVN } from "../utils/format";
import MathText from "../components/MathText";
import SosWhiteboard from "../components/SosWhiteboard";
import PaneResizer from "../components/PaneResizer";

const RTC_CONFIG = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
    { urls: "stun:stun2.l.google.com:19302" },
  ],
  iceCandidatePoolSize: 4,
};

const TABS = [
  { id: "info", label: "Đề bài" },
  { id: "board", label: "Bảng trắng" },
  { id: "chat", label: "Chat" },
];

const LAYOUT_KEY = "sosLayout";
const MIN_INFO = 220;
const MIN_CHAT = 260;
const MIN_BOARD = 420;
const MIN_BOARD_HEIGHT = 360;
const MIN_CHAT_HEIGHT = 360;

function readLayout() {
  try {
    const saved = JSON.parse(localStorage.getItem(LAYOUT_KEY)) || {};
    const size = (v) => (Number.isFinite(v) ? v : null);
    return {
      info: size(saved.info),
      chat: size(saved.chat),
      boardHeight: size(saved.boardHeight),
      chatHeight: size(saved.chatHeight),
    };
  } catch {
    return { info: null, chat: null, boardHeight: null, chatHeight: null };
  }
}

function mergeMessages(prev, incoming) {
  const byId = new Map(prev.map((m) => [Number(m.sosMessageId), m]));
  incoming.forEach((m) => byId.set(Number(m.sosMessageId), m));
  return [...byId.values()].sort((a, b) => a.sosMessageId - b.sosMessageId);
}

function parseServerTime(value) {
  if (!value) return null;
  const text = String(value);
  const hasZone = /(?:[zZ]|[+-]\d{2}:\d{2})$/.test(text);
  const date = new Date(hasZone ? text : `${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function remainLabel(endsAt) {
  const end = parseServerTime(endsAt);
  const ms = (end?.getTime() || 0) - Date.now();
  if (!end || ms <= 0) return "00:00";
  const s = Math.floor(ms / 1000);
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export default function SosSession() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const me = getUser();
  const myId = Number(me?.userId || 0);
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [error, setError] = useState("");
  const [now, setNow] = useState(() => Date.now());
  const [callState, setCallState] = useState("idle");
  const [callStatus, setCallStatus] = useState("");
  const [muted, setMuted] = useState(false);
  const [audioBlocked, setAudioBlocked] = useState(false);
  const [incoming, setIncoming] = useState(null);
  const [stars, setStars] = useState(5);
  const [comment, setComment] = useState("");
  const [reviewing, setReviewing] = useState(false);
  const [reviewSubmitted, setReviewSubmitted] = useState(false);
  const [payment, setPayment] = useState(null);
  // Chỉ dùng dưới 1024px; màn hình rộng hiện cả 3 cột.
  const [tab, setTab] = useState("info");
  const [unread, setUnread] = useState(false);

  // Kích cỡ do người dùng kéo (px); null là mặc định.
  const [layout, setLayout] = useState(readLayout);
  const infoPaneRef = useRef(null);
  const boardPaneRef = useRef(null);
  const boardBoxRef = useRef(null);
  const chatPaneRef = useRef(null);

  const autoEndedRef = useRef(false);
  const chatListRef = useRef(null);
  const boardRef = useRef(null);
  const tabRef = useRef("info");
  const hubRef = useRef(null);
  const hubJoinedRef = useRef(false);
  const joinPromiseRef = useRef(null);
  const pcRef = useRef(null);
  const localStreamRef = useRef(null);
  const remoteStreamRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const iceQueueRef = useRef([]);
  const endedRef = useRef(false);
  const paidRef = useRef(false);

  const endsAtMs = parseServerTime(session?.endsAt)?.getTime() || 0;
  const ended = Boolean(session?.endedAt) || (endsAtMs > 0 && endsAtMs <= now);

  useEffect(() => {
    endedRef.current = ended;
    paidRef.current = Boolean(session?.paid);
  }, [ended, session?.paid]);

  const load = useCallback(async () => {
    const data = await getSosSession(sessionId);
    setSession(data);
    try {
      const msgs = await getSosMessages(sessionId);
      setMessages((prev) => mergeMessages(prev, Array.isArray(msgs) ? msgs : []));
    } catch {
      setError("Không tải được tin nhắn của phiên SOS.");
    }
    return data;
  }, [sessionId]);

  const openTab = useCallback((id) => {
    tabRef.current = id;
    setTab(id);
    if (id === "chat") setUnread(false);
  }, []);

  const sendBoardAction = useCallback(
    (type, payload) => {
      if (!hubRef.current || !hubJoinedRef.current) return;
      // Lỗi mạng tạm thời được bù khi kết nối lại, vì hai bên đồng bộ toàn bộ bảng.
      hubRef.current
        .invoke("SosWhiteboardAction", Number(sessionId), type, JSON.stringify(payload))
        .catch(() => {});
    },
    [sessionId]
  );

  const cleanupMedia = useCallback(() => {
    if (pcRef.current) {
      try {
        pcRef.current.getSenders().forEach((s) => s.track?.stop());
        pcRef.current.getReceivers().forEach((r) => r.track?.stop());
        pcRef.current.close();
      } catch {
        /* ignore */
      }
      pcRef.current = null;
    }
    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
    }
    if (remoteStreamRef.current) {
      remoteStreamRef.current.getTracks().forEach((t) => t.stop());
      remoteStreamRef.current = null;
    }
    if (remoteAudioRef.current) {
      const old = remoteAudioRef.current.srcObject;
      if (old && typeof old.getTracks === "function") {
        old.getTracks().forEach((t) => t.stop());
      }
      remoteAudioRef.current.pause();
      remoteAudioRef.current.srcObject = null;
    }
    iceQueueRef.current = [];
    setCallState("idle");
    setCallStatus("");
    setIncoming(null);
    setMuted(false);
    setAudioBlocked(false);
  }, []);

  const hangup = useCallback(
    async (notify = true) => {
      cleanupMedia();
      if (notify && hubRef.current) {
        try {
          await hubRef.current.invoke("SosCallSignal", Number(sessionId), "hangup", "{}");
        } catch {
          /* ignore */
        }
      }
    },
    [cleanupMedia, sessionId]
  );

  const waitForHubJoined = useCallback(async () => {
    const hub = hubRef.current;
    if (!hub) throw new Error("Kết nối realtime chưa sẵn sàng.");
    if (hubJoinedRef.current && hub.state === "Connected") return;
    if (joinPromiseRef.current) {
      await joinPromiseRef.current;
      return;
    }
    if (hub.state !== "Connected") {
      await hub.start();
    }
    await hub.invoke("JoinSosSession", Number(sessionId));
    hubJoinedRef.current = true;
  }, [sessionId]);

  const flushIceQueue = useCallback(async (pc) => {
    if (!pc?.remoteDescription?.type || iceQueueRef.current.length === 0) return;
    const queued = iceQueueRef.current.splice(0, iceQueueRef.current.length);
    for (const candidate of queued) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        /* ignore stale ICE candidate */
      }
    }
  }, []);

  const ensurePc = useCallback(async () => {
    if (pcRef.current && pcRef.current.connectionState !== "closed" && pcRef.current.connectionState !== "failed") {
      return pcRef.current;
    }
    cleanupMedia();
    const pc = new RTCPeerConnection(RTC_CONFIG);

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        const serialized = JSON.stringify(e.candidate.toJSON ? e.candidate.toJSON() : e.candidate);
        hubRef.current
          ?.invoke("SosCallSignal", Number(sessionId), "ice", serialized)
          .catch(() => {});
      }
    };

    pc.ontrack = (e) => {
      const remoteStream = e.streams?.[0] || new MediaStream([e.track]);
      remoteStreamRef.current = remoteStream;
      const audioEl = remoteAudioRef.current;
      if (audioEl) {
        audioEl.srcObject = remoteStream;
        audioEl.muted = false;
        audioEl.volume = 1;
        const p = audioEl.play();
        if (p && typeof p.then === "function") {
          p.then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
        }
      }
    };

    const syncConnectionLabel = () => {
      const ice = pc.iceConnectionState;
      const conn = pc.connectionState;
      if (conn === "connected" || ice === "connected" || ice === "completed") {
        setCallState("live");
        setCallStatus("Đang đàm thoại trực tiếp");
      } else if (conn === "connecting" || ice === "checking") {
        setCallStatus("Đang thiết lập âm thanh...");
      } else if (conn === "failed" || ice === "failed") {
        setError("Kết nối thoại gặp sự cố mạng (NAT/Firewall). Hãy tắt và thử gọi lại.");
        cleanupMedia();
      } else if (conn === "disconnected") {
        setCallStatus("Mất tín hiệu tạm thời, đang thử kết nối lại...");
        setTimeout(() => {
          if (pcRef.current === pc && (pc.iceConnectionState === "disconnected" || pc.connectionState === "disconnected")) {
            setError("Cuộc gọi bị gián đoạn kết nối. Bấm 'Gọi audio SOS' để kết nối lại.");
            cleanupMedia();
          }
        }, 8000);
      }
    };

    pc.oniceconnectionstatechange = syncConnectionLabel;
    pc.onconnectionstatechange = syncConnectionLabel;

    const stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
      video: false,
    });
    localStreamRef.current = stream;
    stream.getAudioTracks().forEach((t) => {
      t.enabled = true;
      pc.addTrack(t, stream);
    });
    pcRef.current = pc;
    return pc;
  }, [cleanupMedia, sessionId]);

  const startCall = async () => {
    setError("");
    if (endedRef.current) {
      setError("Phiên SOS đã kết thúc, không thể gọi.");
      return;
    }
    if (!paidRef.current) {
      setError("Học viên cần hoàn tất thanh toán phí SOS trước khi gọi điện.");
      return;
    }
    try {
      await waitForHubJoined();
      const pc = await ensurePc();
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      await pc.setLocalDescription(offer);
      await hubRef.current.invoke("SosCallSignal", Number(sessionId), "offer", JSON.stringify(offer));
      setCallState("calling");
      setCallStatus("Đang đổ chuông chờ bên kia...");
    } catch (err) {
      cleanupMedia();
      setError(
        err?.message?.includes("Permission") || err?.name === "NotAllowedError" || err?.name === "NotFoundError"
          ? "Không mở được micro. Vui lòng cấp quyền Microphone trên trình duyệt rồi thử lại."
          : err?.message || "Không khởi tạo được cuộc gọi audio."
      );
    }
  };

  const answerCall = async (offer) => {
    setError("");
    if (endedRef.current || !paidRef.current) {
      cleanupMedia();
      return;
    }
    try {
      await waitForHubJoined();
      const pc = await ensurePc();
      const desc = JSON.parse(offer);
      await pc.setRemoteDescription(new RTCSessionDescription(desc));
      await flushIceQueue(pc);
      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      await hubRef.current.invoke("SosCallSignal", Number(sessionId), "answer", JSON.stringify(answer));
      setCallState("live");
      setCallStatus("Đang kết nối âm thanh...");
      setIncoming(null);
      if (remoteAudioRef.current) {
        remoteAudioRef.current.muted = false;
        remoteAudioRef.current.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
      }
    } catch (err) {
      cleanupMedia();
      setError(err?.message || "Không trả lời được cuộc gọi. Hãy kiểm tra quyền micro.");
    }
  };

  const unlockSpeaker = () => {
    const audioEl = remoteAudioRef.current;
    if (!audioEl) return;
    audioEl.muted = false;
    audioEl.volume = 1;
    audioEl.play().then(() => setAudioBlocked(false)).catch(() => {});
  };

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }
    load().catch(() => setError("Không tải được phiên SOS."));
    const hub = createAppHub();
    hubRef.current = hub;
    hubJoinedRef.current = false;

    hub.on("SosMessageReceived", (msg) => {
      if (Number(msg?.sessionId) !== Number(sessionId)) return;
      setMessages((prev) => mergeMessages(prev, [msg]));
      if (Number(msg.senderId) !== myId && tabRef.current !== "chat") setUnread(true);
    });

    hub.on("SosWhiteboardAction", (msg) => {
      if (Number(msg?.sessionId) !== Number(sessionId)) return;
      try {
        boardRef.current?.receive(msg.actionType, JSON.parse(msg.payloadJson));
      } catch {
        /* bỏ qua gói tin hỏng */
      }
    });

    const closeForEveryone = () => {
      endedRef.current = true;
      autoEndedRef.current = true;
      cleanupMedia();
      setSession((current) =>
        current
          ? {
              ...current,
              endedAt: current.endedAt || new Date().toISOString(),
              endsAt: current.endedAt || new Date().toISOString(),
            }
          : current
      );
    };

    hub.on("SosSessionEnded", (payload) => {
      if (payload?.sessionId && Number(payload.sessionId) !== Number(sessionId)) return;
      closeForEveryone();
      load().catch(() => {});
    });

    hub.on("SosCallSignal", async (payload) => {
      if (Number(payload?.sessionId) !== Number(sessionId)) return;

      if (payload.type === "hangup") {
        cleanupMedia();
        return;
      }
      if (payload.type === "session-ended") {
        closeForEveryone();
        load().catch(() => {});
        return;
      }

      if (endedRef.current || !paidRef.current) return;

      if (payload.type === "offer") {
        if (pcRef.current) {
          cleanupMedia();
        }
        setIncoming(payload.payload);
        setCallState("incoming");
        setCallStatus("Có cuộc gọi đến...");
        openTab("info");
      } else if (payload.type === "answer" && pcRef.current) {
        try {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(JSON.parse(payload.payload)));
          await flushIceQueue(pcRef.current);
          setCallState("live");
          setCallStatus("Đang thiết lập âm thanh...");
          if (remoteAudioRef.current) {
            remoteAudioRef.current.muted = false;
            remoteAudioRef.current.play().then(() => setAudioBlocked(false)).catch(() => setAudioBlocked(true));
          }
        } catch {
          /* ignore */
        }
      } else if (payload.type === "ice") {
        try {
          const candidate = JSON.parse(payload.payload);
          if (pcRef.current && pcRef.current.remoteDescription?.type) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate));
          } else {
            iceQueueRef.current.push(candidate);
          }
        } catch {
          /* ignore */
        }
      }
    });

    const joinRooms = async () => {
      await hub.invoke("JoinSosSession", Number(sessionId));
      hubJoinedRef.current = true;
      boardRef.current?.sync();
    };

    hub.onreconnected(() => {
      hubJoinedRef.current = false;
      joinPromiseRef.current = joinRooms()
        .then(() => load())
        .catch(() => {})
        .finally(() => {
          joinPromiseRef.current = null;
        });
    });

    joinPromiseRef.current = hub
      .start()
      .then(joinRooms)
      .catch(() => {})
      .finally(() => {
        joinPromiseRef.current = null;
      });

    return () => {
      hubJoinedRef.current = false;
      if (pcRef.current && hub.state === "Connected") {
        hub.invoke("SosCallSignal", Number(sessionId), "hangup", "{}").catch(() => {});
      }
      cleanupMedia();
      hub.stop();
    };
  }, [sessionId, myId, navigate, load, openTab, cleanupMedia, flushIceQueue]);

  useEffect(() => {
    if (ended) return;
    const tick = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(tick);
  }, [ended]);

  useEffect(() => {
    // Chỉ cuộn khung chat, không cuộn cả trang khi đang vẽ.
    const list = chatListRef.current;
    if (list) list.scrollTop = list.scrollHeight;
  }, [messages, tab]);

  useEffect(() => {
    if (!session?.endsAt || session.endedAt) return;
    const end = parseServerTime(session.endsAt);
    if (end && end.getTime() <= Date.now() && !autoEndedRef.current) {
      autoEndedRef.current = true;
      endedRef.current = true;
      if (hubRef.current && hubJoinedRef.current) {
        hubRef.current.invoke("SosCallSignal", Number(sessionId), "hangup", "{}").catch(() => {});
        hubRef.current.invoke("SosCallSignal", Number(sessionId), "session-ended", "{}").catch(() => {});
      }
      cleanupMedia();
      setSession((current) =>
        current
          ? {
              ...current,
              endedAt: current.endedAt || new Date().toISOString(),
              endsAt: current.endedAt || current.endsAt,
            }
          : current
      );
      endSosSession(sessionId).then(setSession).catch(() => {});
    }
  }, [now, session?.endsAt, session?.endedAt, sessionId, cleanupMedia]);

  const onSend = async ({ content, file }) => {
    if (ended) return;
    try {
      const msg = file
        ? await sendSosAttachment(sessionId, { content, file })
        : await sendSosMessage(sessionId, content);
      setMessages((prev) => mergeMessages(prev, [msg]));
    } catch (err) {
      setError(err.response?.data?.message || "Không gửi được tin.");
    }
  };

  const onReview = async (e) => {
    e.preventDefault();
    setReviewing(true);
    setError("");
    try {
      const data = await reviewSosSession(sessionId, { rating: stars, comment });
      setReviewSubmitted(true);
      setSession((current) => ({
        ...(current || {}),
        ...data,
        endedAt: data?.endedAt || current?.endedAt || new Date().toISOString(),
        canReview: false,
        myRating: data?.myRating || stars,
        studentName: data?.studentName || current?.studentName,
        tutorName: data?.tutorName || current?.tutorName,
        subjectName: data?.subjectName || current?.subjectName,
        imageUrl: data?.imageUrl || current?.imageUrl,
      }));
    } catch (err) {
      setError(err.response?.data?.message || "Không gửi được đánh giá.");
    } finally {
      setReviewing(false);
    }
  };

  const onEnd = async () => {
    autoEndedRef.current = true;
    endedRef.current = true;
    const endedIso = new Date().toISOString();
    setSession((current) =>
      current ? { ...current, endedAt: current.endedAt || endedIso, endsAt: endedIso } : current
    );
    if (hubRef.current && hubJoinedRef.current) {
      try {
        await hubRef.current.invoke("SosCallSignal", Number(sessionId), "hangup", "{}");
        await hubRef.current.invoke("SosCallSignal", Number(sessionId), "session-ended", "{}");
      } catch {
        /* bên kia vẫn nhận SosSessionEnded từ server */
      }
    }
    cleanupMedia();
    try {
      const data = await endSosSession(sessionId);
      setSession(data);
    } catch (err) {
      setError(err.response?.data?.message || "Không kết thúc phiên.");
    }
  };

  const toggleMute = () => {
    const next = !muted;
    localStreamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = !next;
    });
    setMuted(next);
  };

  const hasSession = Boolean(session);
  const isSessionPaid = Boolean(session?.paid);

  useEffect(() => {
    if (!hasSession || isSessionPaid) return;
    const timer = setInterval(() => {
      getSosSession(sessionId).then(setSession).catch(() => {});
    }, 4000);
    return () => clearInterval(timer);
  }, [hasSession, isSessionPaid, sessionId]);

  useEffect(() => {
    if (!ended || myId !== session?.studentId || session?.paid || !session?.bookingId) return;
    let cancelled = false;
    createPaymentIntent(session.bookingId)
      .then((data) => {
        if (!cancelled) setPayment(data);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [ended, myId, session?.studentId, session?.paid, session?.bookingId]);

  const resize = (key, value) => {
    const next = { ...layout, [key]: value };
    setLayout(next);
    localStorage.setItem(LAYOUT_KEY, JSON.stringify(next));
  };
  // Một cột chỉ rộng thêm tới khi bảng trắng còn đúng mức tối thiểu.
  const widthLimit = (paneRef) =>
    paneRef.current.offsetWidth + Math.max(0, boardPaneRef.current.offsetWidth - MIN_BOARD);
  const column = (value, min) => `minmax(${min}px, ${value == null ? "24%" : `${value}px`})`;
  const layoutStyle = {
    "--sos-cols": `${column(layout.info, MIN_INFO)} 16px minmax(${MIN_BOARD}px, 1fr) 16px ${column(layout.chat, MIN_CHAT)}`,
    "--sos-board-height": layout.boardHeight == null ? "calc(100dvh - 8rem)" : `${layout.boardHeight}px`,
    "--sos-board-height-sm": layout.boardHeight == null ? "calc(100dvh - 10rem)" : `${layout.boardHeight}px`,
    "--sos-chat-height": layout.chatHeight == null ? "calc(100dvh - 8rem)" : `${layout.chatHeight}px`,
  };

  const peerName = myId === session?.studentId ? session?.tutorName : session?.studentName;
  const timeLabel = ended ? "00:00" : session?.endsAt ? remainLabel(session.endsAt) : "--:--";
  const qrValue = payment?.qrCode || payment?.checkoutUrl || "";

  return (
    <div className="min-h-screen bg-surface">
      <main
        style={layoutStyle}
        className="max-w-[1600px] mx-auto px-4 sm:px-6 py-4 lg:py-6 grid grid-cols-1 lg:grid-cols-(--sos-cols) gap-4 lg:gap-x-0 items-start"
      >
        <div className="lg:hidden flex items-center gap-2">
          <div role="tablist" aria-label="Phòng SOS" className="flex flex-1 rounded-xl bg-slate-100 p-1">
            {TABS.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={tab === id}
                onClick={() => openTab(id)}
                className={`flex-1 h-10 rounded-lg text-sm font-semibold whitespace-nowrap ${
                  tab === id ? "bg-white text-brand-700 shadow-sm" : "text-slate-600"
                }`}
              >
                {label}
                {id === "chat" && unread && (
                  <span className="ml-1.5 inline-block h-2 w-2 rounded-full bg-rose-600" aria-label="có tin nhắn mới" />
                )}
              </button>
            ))}
          </div>
          <span className={`text-base font-bold tabular-nums ${ended ? "text-slate-400" : "text-rose-600"}`}>{timeLabel}</span>
        </div>
        {error && (
          <div role="alert" className="lg:col-span-full text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</div>
        )}
        <aside ref={infoPaneRef} className={`${tab === "info" ? "" : "hidden"} lg:block min-w-0 bg-white rounded-2xl border border-slate-100 shadow-lg p-4 space-y-3 h-fit`}>
          <div className="flex items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-rose-700 bg-rose-50 px-2.5 py-1 rounded-full">
              <Siren size={14} /> SOS {session?.durationMinutes || 15} phút
            </p>
            {ended && (
              <span className="inline-flex items-center rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-600">
                Đã kết thúc
              </span>
            )}
          </div>
          <h1 className="text-lg font-bold text-slate-900">{session?.subjectName || "Phiên cứu viện"}</h1>
          <p className="text-sm text-slate-500">Với {peerName || "đối phương"}</p>
          <p className={`text-3xl font-black tabular-nums ${ended ? "text-slate-400" : "text-rose-600"}`}>
            {timeLabel}
          </p>
          <p className="text-xs text-slate-500">
            Phí {formatVnd(session?.feeAmount)}
            {session?.paid ? " · đã thanh toán" : " · chưa thanh toán"}
          </p>
          {session?.imageUrl && (
            <a href={fileHref(session.imageUrl, API_ORIGIN)} target="_blank" rel="noreferrer">
              <img src={fileHref(session.imageUrl, API_ORIGIN)} alt="" className="rounded-xl max-h-40 w-full object-cover" />
            </a>
          )}
          {session?.questionNote && <MathText text={session.questionNote} className="text-sm text-slate-600" />}
          <audio ref={remoteAudioRef} autoPlay playsInline className="sr-only" />
          
{ended ? (
  <div className="space-y-3">
    <p className="text-sm text-verified-700 bg-verified-50 rounded-lg px-3 py-2">
      Phiên đã hoàn thành. Cuộc gọi và trò chuyện đã đóng.
    </p>
    {myId === session?.studentId && !session?.paid && (
      <div className="space-y-2 rounded-xl border border-slate-100 bg-slate-50 p-3 text-center">
        <p className="text-sm font-semibold text-slate-800">Quét VietQR để thanh toán phí SOS</p>
        {payment?.qrImageUrl ? (
          <img src={payment.qrImageUrl} alt="Mã VietQR" className="mx-auto w-44 rounded-lg bg-white" />
        ) : qrValue ? (
          <QRCodeSVG value={qrValue} size={176} level="M" includeMargin className="mx-auto rounded-lg bg-white" />
        ) : (
          <p className="text-xs text-slate-500">Đang tạo mã QR...</p>
        )}
        <p className="text-sm font-bold text-slate-900">{formatVnd(session?.feeAmount)}</p>
        {session?.bookingId && (
          <button
            type="button"
            onClick={() => navigate(`/checkout/${session.bookingId}`)}
            className="w-full h-10 rounded-lg bg-brand-600 text-white text-sm font-medium"
          >
            Mở trang thanh toán
          </button>
        )}
      </div>
    )}
    {myId === session?.tutorId && (
      <p className="text-sm text-slate-600">
        {session?.paid ? "Học viên đã thanh toán phí SOS." : "Đang chờ học viên thanh toán phí SOS."}
      </p>
    )}

    {session?.canReview && (
      <form onSubmit={onReview} className="space-y-2">
        <p className="text-sm font-semibold text-slate-800">
          Đánh giá gia sư
        </p>

        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setStars(n)}
              className={`text-2xl leading-none ${
                n <= stars ? "text-amber-500" : "text-slate-300"
              }`}
              aria-label={`${n} sao`}
            >
              ★
            </button>
          ))}
        </div>

        <textarea
          rows={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Buổi cứu viện này giúp gì cho bạn?"
          className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
        />

        <button
          type="submit"
          disabled={reviewing}
          className="w-full h-10 rounded-lg bg-brand-600 text-white text-sm font-medium disabled:opacity-60"
        >
          {reviewing ? "Đang gửi..." : "Gửi đánh giá"}
        </button>
      </form>
    )}

    {session?.myRating && (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 space-y-2">
        <p className="text-sm font-semibold text-emerald-800 flex items-center gap-1.5">
          <CheckCircle2 size={16} />
          {reviewSubmitted
            ? `Cảm ơn bạn! Đã gửi đánh giá ${session.myRating} sao.`
            : `Bạn đã đánh giá ${session.myRating} sao.`}
        </p>
        <div className="flex flex-col gap-1.5 pt-1">
          <Link
            to="/"
            className="w-full h-9 rounded-lg bg-white border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center justify-center hover:bg-emerald-100/50"
          >
            Về trang chủ
          </Link>
          <Link
            to="/bookings"
            className="w-full h-9 rounded-lg bg-white border border-slate-200 text-slate-700 text-xs font-semibold flex items-center justify-center hover:bg-slate-50"
          >
            Xem lịch sử học tập
          </Link>
        </div>
      </div>
    )}
  </div>
) : (
  <div className="space-y-2">
    {!session?.paid ? (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 space-y-2">
        <p className="text-xs font-semibold text-amber-800">
          Chưa hoàn tất thanh toán phí SOS
        </p>
        <p className="text-xs text-amber-700 leading-relaxed">
          Học viên cần thanh toán xong phí SOS mới có thể bắt đầu cuộc gọi thoại với gia sư.
        </p>
        {myId === session?.studentId && (
          <Link
            to="/sos"
            className="w-full h-9 rounded-lg bg-rose-600 text-white text-xs font-semibold flex items-center justify-center"
          >
            Quay lại thanh toán SOS
          </Link>
        )}
      </div>
    ) : (
      <>
        {callStatus && (
          <p className="text-xs font-medium text-brand-700 bg-brand-50 border border-brand-100 rounded-lg px-2.5 py-1.5">
            {callStatus}
          </p>
        )}

        {audioBlocked && (
          <button
            type="button"
            onClick={unlockSpeaker}
            className="w-full h-10 rounded-lg bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
          >
            <Volume2 size={15} /> Bật loa để nghe âm thanh
          </button>
        )}

        {callState === "incoming" && (
          <button
            type="button"
            onClick={() => answerCall(incoming)}
            className="w-full h-10 rounded-lg bg-verified-600 hover:bg-verified-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
          >
            <PhoneCall size={16} /> Trả lời gọi audio
          </button>
        )}

        {callState === "idle" && (
          <button
            type="button"
            onClick={startCall}
            className="w-full h-10 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium inline-flex items-center justify-center gap-2"
          >
            <PhoneCall size={16} /> Gọi audio SOS
          </button>
        )}

        {(callState === "live" || callState === "calling") && (
          <div className="flex gap-2">
            <button
              type="button"
              onClick={toggleMute}
              className="flex-1 h-10 rounded-lg border border-slate-200 text-sm inline-flex items-center justify-center gap-1"
            >
              {muted ? <MicOff size={16} /> : <Mic size={16} />}
              {muted ? "Bật mic" : "Tắt mic"}
            </button>

            <button
              type="button"
              onClick={() => hangup(true)}
              className="h-10 px-3 rounded-lg bg-rose-600 text-white"
              title="Tắt cuộc gọi"
            >
              <PhoneOff size={16} />
            </button>
          </div>
        )}
      </>
    )}

    <button
      type="button"
      onClick={onEnd}
      className="w-full h-10 rounded-lg border border-slate-200 hover:bg-slate-50 text-sm font-medium"
    >
      Kết thúc phiên
    </button>
  </div>
)}
          <Link to="/sos" className="block text-center text-sm text-brand-600 hover:text-brand-700 font-medium">
            Về SOS
          </Link>

          {ended && myId === session?.studentId && session?.tutorId && (
            <div className="relative overflow-hidden rounded-xl bg-gradient-to-br from-brand-900 via-brand-800 to-brand-700 p-4 text-white shadow-md">
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -right-6 -top-6 h-24 w-24 rounded-full bg-brand-400/20 blur-xl"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-8 -left-6 h-24 w-24 rounded-full bg-amber-300/15 blur-xl"
              />
              <div className="relative space-y-2.5">
                <span className="inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-semibold text-brand-100 backdrop-blur-xs">
                  <Sparkles size={12} className="text-amber-300" />
                  Gợi ý dành cho bạn
                </span>
                <div className="space-y-1">
                  <p className="text-sm font-bold leading-snug">
                    Bạn yêu thích gia sư {session.tutorName || "này"}?
                  </p>
                  <p className="text-xs leading-relaxed text-brand-100/90">
                    Đặt lịch học ngay để đồng hành lâu dài và bứt phá điểm số cùng gia sư này nhé!
                  </p>
                </div>
                <Link
                  to={`/tutors/${session.tutorId}`}
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-white px-3 text-sm font-bold text-brand-900 shadow-sm transition-colors hover:bg-brand-50"
                >
                  <Calendar size={15} className="text-brand-600" />
                  Đặt lịch ngay
                  <ArrowRight size={15} />
                </Link>
              </div>
            </div>
          )}
        </aside>

        <PaneResizer
          label="Đổi độ rộng cột đề bài"
          className="hidden lg:flex"
          getSize={() => infoPaneRef.current.offsetWidth}
          min={MIN_INFO}
          getMax={() => widthLimit(infoPaneRef)}
          onResize={(v) => resize("info", v)}
          onReset={() => resize("info", null)}
        />

        {/* Luôn giữ bảng trong DOM để không mất nét vẽ khi đổi tab. */}
        <div ref={boardPaneRef} className={`${tab === "board" ? "" : "hidden"} lg:block min-w-0`}>
          <div ref={boardBoxRef}>
            <SosWhiteboard
              ref={boardRef}
              userId={myId}
              imageUrl={fileHref(session?.imageUrl, API_ORIGIN)}
              disabled={ended || !session}
              onAction={sendBoardAction}
              className="h-(--sos-board-height-sm) min-h-[360px] lg:h-(--sos-board-height)"
            />
          </div>
          <PaneResizer
            label="Đổi chiều cao bảng trắng"
            className="flex"
            horizontal
            getSize={() => boardBoxRef.current.offsetHeight}
            min={MIN_BOARD_HEIGHT}
            getMax={() => 1400}
            onResize={(v) => resize("boardHeight", v)}
            onReset={() => resize("boardHeight", null)}
          />
        </div>

        <PaneResizer
          label="Đổi độ rộng khung chat"
          className="hidden lg:flex"
          reverse
          getSize={() => chatPaneRef.current.offsetWidth}
          min={MIN_CHAT}
          getMax={() => widthLimit(chatPaneRef)}
          onResize={(v) => resize("chat", v)}
          onReset={() => resize("chat", null)}
        />

        <div className={`${tab === "chat" ? "" : "hidden"} lg:block min-w-0`}>
          <section
            ref={chatPaneRef}
            aria-label="Chat SOS"
            className="flex min-w-0 bg-white rounded-2xl border border-slate-100 shadow-lg flex-col h-[calc(100dvh-10rem)] min-h-[360px] lg:h-(--sos-chat-height) overflow-hidden"
          >
            <div ref={chatListRef} className="flex-1 overflow-y-auto p-4 space-y-3 bg-surface/60">
              {messages.length === 0 && (
                <p className="text-center text-sm text-slate-500">
                  Chưa có tin nhắn. Tin nhắn ở đây chỉ thuộc phiên SOS này.
                </p>
              )}
              {messages.map((m) => {
                const mine = Number(m.senderId) === myId;
                return (
                  <div key={m.sosMessageId} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                    <div
                      className={`max-w-[85%] min-w-0 break-words rounded-2xl px-3.5 py-2 text-sm shadow-sm ${
                        mine ? "bg-brand-600 text-white rounded-br-md" : "bg-white text-slate-800 border border-slate-100 rounded-bl-md"
                      }`}
                    >
                      {!mine && <p className="text-[11px] font-medium text-brand-600 mb-0.5">{m.senderName}</p>}
                      <ChatMessageBody m={m} mine={mine} />
                      {m.sentAt && (
                        <p className={`text-[10px] mt-1 ${mine ? "text-white/70" : "text-slate-400"}`}>
                          {formatTimeVN(m.sentAt)}
                        </p>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <ChatComposer
              onSend={onSend}
              disabled={ended}
              mathMode
              placeholder={ended ? "Phiên đã hết" : "Nhắn, gửi ảnh hoặc file hướng dẫn..."}
            />
          </section>
          <PaneResizer
            label="Đổi chiều cao khung chat"
            className="hidden lg:flex"
            horizontal
            getSize={() => chatPaneRef.current.offsetHeight}
            min={MIN_CHAT_HEIGHT}
            getMax={() => 1400}
            onResize={(v) => resize("chatHeight", v)}
            onReset={() => resize("chatHeight", null)}
          />
        </div>
      </main>
    </div>
  );
}
