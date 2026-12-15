import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  BookOpen,
  CalendarCheck,
  Check,
  CheckCheck,
  MessageCircle,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  Wallet,
  Zap,
} from "lucide-react";
import { getUser, isLoggedIn } from "../auth";
import { createAppHub } from "../api/hub";
import { getNotifications, markAllNotificationsRead, markNotificationRead } from "../api/study";
import { getNotificationTarget } from "../utils/notificationRoute";
import StarfieldCanvas from "../components/StarfieldCanvas";
import { useToast } from "../components/ui/ToastContext";
import Button from "../components/ui/Button";
import EmptyState from "../components/ui/EmptyState";
import { Spinner } from "../components/ui/Spinner";

const FILTER_TABS = [
  { key: "all", label: "Tất cả" },
  { key: "unread", label: "Chưa đọc" },
  { key: "booking", label: "Lịch học" },
  { key: "payment", label: "Thanh toán" },
  { key: "sos", label: "SOS" },
  { key: "group", label: "Nhóm học" },
  { key: "other", label: "Tin nhắn & Khác" },
];

function getNotificationMeta(n) {
  const type = n?.type || "";
  const entity = n?.relatedEntityType || "";

  if (type === "LessonReport") {
    return {
      category: "booking",
      label: "Báo cáo học tập",
      Icon: BookOpen,
      iconBg: "bg-teal-50 text-teal-600 ring-teal-100",
      pill: "bg-teal-50 text-teal-700",
    };
  }
  if (
    type === "TutorPayout" ||
    type === "RefundConfirmed" ||
    type === "SosRefundConfirmed" ||
    type === "BookingApprovedForPayment" ||
    type === "PaymentSuccess" ||
    type.includes("Payout") ||
    type.includes("Refund") ||
    type.includes("Payment")
  ) {
    return {
      category: "payment",
      label: "Thanh toán",
      Icon: Wallet,
      iconBg: "bg-emerald-50 text-emerald-600 ring-emerald-100",
      pill: "bg-emerald-50 text-emerald-700",
    };
  }
  if (entity === "SosSession" || entity === "SosRequest" || type.includes("Sos")) {
    return {
      category: "sos",
      label: "SOS Cứu viện",
      Icon: Zap,
      iconBg: "bg-rose-50 text-rose-600 ring-rose-100",
      pill: "bg-rose-50 text-rose-700",
    };
  }
  if (entity === "Booking" || type.includes("Booking") || type === "LessonReminder") {
    return {
      category: "booking",
      label: "Lịch học",
      Icon: CalendarCheck,
      iconBg: "bg-brand-50 text-brand-600 ring-brand-100",
      pill: "bg-brand-50 text-brand-700",
    };
  }
  if (entity === "StudyGroup" || type.includes("Group") || type.includes("Mentor")) {
    return {
      category: "group",
      label: "Nhóm học",
      Icon: Users,
      iconBg: "bg-indigo-50 text-indigo-600 ring-indigo-100",
      pill: "bg-indigo-50 text-indigo-700",
    };
  }
  if (entity === "Conversation" || type.includes("Message")) {
    return {
      category: "other",
      label: "Tin nhắn",
      Icon: MessageCircle,
      iconBg: "bg-sky-50 text-sky-600 ring-sky-100",
      pill: "bg-sky-50 text-sky-700",
    };
  }
  if (type === "NewReview" || entity === "Review") {
    return {
      category: "other",
      label: "Đánh giá",
      Icon: Star,
      iconBg: "bg-amber-50 text-amber-600 ring-amber-100",
      pill: "bg-amber-50 text-amber-700",
    };
  }
  if (entity === "IdentityDocument" || type.includes("Identity")) {
    return {
      category: "other",
      label: "Xác minh",
      Icon: ShieldCheck,
      iconBg: "bg-violet-50 text-violet-600 ring-violet-100",
      pill: "bg-violet-50 text-violet-700",
    };
  }
  if (entity === "Report" || type.includes("Report")) {
    return {
      category: "other",
      label: "Báo cáo",
      Icon: AlertTriangle,
      iconBg: "bg-orange-50 text-orange-600 ring-orange-100",
      pill: "bg-orange-50 text-orange-700",
    };
  }
  return {
    category: "other",
    label: "Hệ thống",
    Icon: Bell,
    iconBg: "bg-slate-100 text-slate-600 ring-slate-200",
    pill: "bg-slate-100 text-slate-700",
  };
}

function formatRelativeTime(iso) {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) {
    return `Hôm qua · ${date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
  }
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function groupNotificationsByDate(list) {
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - 86_400_000;

  const groups = {
    today: { key: "today", title: "Hôm nay", items: [] },
    yesterday: { key: "yesterday", title: "Hôm qua", items: [] },
    earlier: { key: "earlier", title: "Trước đó", items: [] },
  };

  for (const item of list) {
    const t = item.createdAt ? new Date(item.createdAt).getTime() : 0;
    if (t >= todayStart) groups.today.items.push(item);
    else if (t >= yesterdayStart) groups.yesterday.items.push(item);
    else groups.earlier.items.push(item);
  }

  return [groups.today, groups.yesterday, groups.earlier].filter((g) => g.items.length > 0);
}

export default function Notifications() {
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [markingAll, setMarkingAll] = useState(false);
  const [activeTab, setActiveTab] = useState("all");
  const [error, setError] = useState("");
  const { success } = useToast();

  const load = useCallback(async () => {
    try {
      const data = await getNotifications();
      setItems(data.items || []);
      setError("");
    } catch {
      setError("Đăng nhập để xem thông báo.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isLoggedIn()) {
      setError("Đăng nhập để xem thông báo.");
      setLoading(false);
      return;
    }
    load();

    const hub = createAppHub();
    const onNewNotification = () => load();
    hub.on("ReceiveNotification", onNewNotification);
    hub.start().catch(() => {});

    return () => {
      hub.off("ReceiveNotification", onNewNotification);
      hub.stop().catch(() => {});
    };
  }, [load]);

  const unreadCount = useMemo(() => items.filter((n) => !n.isRead).length, [items]);

  const tabCounts = useMemo(() => {
    const counts = { all: items.length, unread: 0, booking: 0, payment: 0, sos: 0, group: 0, other: 0 };
    for (const n of items) {
      if (!n.isRead) counts.unread += 1;
      const { category } = getNotificationMeta(n);
      counts[category] = (counts[category] || 0) + 1;
    }
    return counts;
  }, [items]);

  const filteredItems = useMemo(() => {
    if (activeTab === "all") return items;
    if (activeTab === "unread") return items.filter((n) => !n.isRead);
    return items.filter((n) => getNotificationMeta(n).category === activeTab);
  }, [items, activeTab]);

  const groupedSections = useMemo(() => groupNotificationsByDate(filteredItems), [filteredItems]);

  const handleMarkAllRead = async () => {
    if (unreadCount === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      success("Đã đánh dấu tất cả thông báo là đã đọc.");
    } finally {
      setMarkingAll(false);
    }
  };

  const handleMarkSingleRead = async (e, id) => {
    e.stopPropagation();
    setItems((prev) => prev.map((n) => (n.notificationId === id ? { ...n, isRead: true } : n)));
    await markNotificationRead(id);
  };

  const handleOpenNotification = async (n) => {
    if (!n.isRead) {
      setItems((prev) =>
        prev.map((item) => (item.notificationId === n.notificationId ? { ...item, isRead: true } : item))
      );
      await markNotificationRead(n.notificationId);
    }
    const target = getNotificationTarget(n, getUser()?.role);
    if (target) navigate(target);
  };

  const userRole = getUser()?.role;

  return (
    <div className="min-h-screen bg-surface">
      {/* Header Banner */}
      <section className="relative overflow-hidden text-white">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={75} shootingStars />

        <div className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 pt-9 pb-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-100 bg-white/10 border border-white/15 px-3 py-1 rounded-full backdrop-blur-xs">
                  <Sparkles size={13} className="text-brand-300" />
                  Trung tâm thông báo
                </span>
                {!loading && !error && unreadCount > 0 && (
                  <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-brand-900 bg-brand-300 px-2.5 py-1 rounded-full shadow-xs">
                    <span className="h-1.5 w-1.5 rounded-full bg-brand-900 animate-pulse" />
                    {unreadCount} chưa đọc
                  </span>
                )}
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Thông báo của bạn
              </h1>
              <p className="text-sm text-slate-200/85 mt-1">
                Theo dõi lịch học, thanh toán, SOS cứu viện và cập nhật từ nhóm học theo thời gian thực.
              </p>
            </div>

            {items.length > 0 && !loading && !error && (
              <Button
                variant="outline"
                size="sm"
                disabled={unreadCount === 0 || markingAll}
                onClick={handleMarkAllRead}
                className="self-start sm:self-auto shrink-0 gap-1.5 bg-white/10 border-white/25 text-white hover:bg-white/20 hover:text-white disabled:opacity-45"
              >
                <CheckCheck size={16} />
                {markingAll ? "Đang xử lý..." : "Đánh dấu tất cả đã đọc"}
              </Button>
            )}
          </div>
        </div>
      </section>

      {/* Filter Tabs */}
      {!loading && !error && items.length > 0 && (
        <div className="bg-white/90 backdrop-blur-sm border-b border-slate-200/70 sticky top-0 z-20">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3 flex items-center gap-2 overflow-x-auto no-scrollbar">
            {FILTER_TABS.map((tab) => {
              const count = tabCounts[tab.key] || 0;
              const active = activeTab === tab.key;
              if (tab.key !== "all" && tab.key !== "unread" && count === 0) return null;
              return (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-3.5 py-1.5 text-xs sm:text-sm font-medium transition-all cursor-pointer ${
                    active
                      ? "bg-brand-900 text-white shadow-xs"
                      : "bg-slate-100/80 text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`inline-flex items-center justify-center rounded-full px-1.5 min-w-5 h-5 text-[11px] font-semibold ${
                      active
                        ? "bg-white/20 text-white"
                        : tab.key === "unread" && count > 0
                          ? "bg-brand-100 text-brand-700"
                          : "bg-white text-slate-500"
                    }`}
                  >
                    {count}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 sm:px-6 py-8 pb-16">
        {loading && (
          <div className="flex flex-col items-center gap-3 py-20 text-slate-400">
            <Spinner size="lg" className="text-brand-500" />
            <p className="text-sm font-medium">Đang tải thông báo...</p>
          </div>
        )}

        {error && !loading && (
          <div className="bg-white border border-slate-200/80 rounded-3xl p-10 text-center shadow-card">
            <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
              <Bell size={26} />
            </div>
            <p className="text-base font-semibold text-slate-800">{error}</p>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              Vui lòng đăng nhập để xem lịch học và cập nhật mới nhất.
            </p>
            {error.includes("Đăng nhập") && (
              <Link
                to="/login"
                className="inline-flex items-center justify-center rounded-xl bg-brand-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 transition-colors"
              >
                Đăng nhập ngay
              </Link>
            )}
          </div>
        )}

        {!error && !loading && items.length === 0 && (
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-card">
            <EmptyState
              icon={<Bell size={28} />}
              title="Bạn chưa có thông báo mới"
              description="Khi có lịch học, thanh toán, tin nhắn hoặc cập nhật nhóm học, thông báo sẽ xuất hiện tại đây."
            />
          </div>
        )}

        {!error && !loading && items.length > 0 && filteredItems.length === 0 && (
          <div className="bg-white rounded-3xl border border-slate-200/80 shadow-card">
            <EmptyState
              icon={<CheckCheck size={28} />}
              title={activeTab === "unread" ? "Tuyệt vời! Không còn thông báo chưa đọc" : "Không có thông báo trong mục này"}
              description={
                activeTab === "unread"
                  ? "Bạn đã xem hết tất cả thông báo mới nhất."
                  : "Thử chuyển sang mục Tất cả để xem các thông báo khác."
              }
            />
          </div>
        )}

        {!error && !loading && groupedSections.length > 0 && (
          <div className="space-y-8">
            {groupedSections.map((section) => (
              <section key={section.key}>
                <div className="flex items-center gap-3 mb-3 px-1">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                    {section.title}
                  </h2>
                  <div className="h-px flex-1 bg-slate-200/70" />
                  <span className="text-xs font-medium text-slate-400">{section.items.length}</span>
                </div>

                <ul className="space-y-2.5">
                  {section.items.map((n) => {
                    const meta = getNotificationMeta(n);
                    const Icon = meta.Icon;
                    const target = getNotificationTarget(n, userRole);
                    const fullTime = n.createdAt ? new Date(n.createdAt).toLocaleString("vi-VN") : "";

                    return (
                      <li key={n.notificationId}>
                        <div
                          role="button"
                          tabIndex={0}
                          onClick={() => handleOpenNotification(n)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault();
                              handleOpenNotification(n);
                            }
                          }}
                          className={`group relative flex items-start gap-3.5 sm:gap-4 rounded-2xl border p-4 sm:px-5 sm:py-4 transition-all duration-200 cursor-pointer ${
                            n.isRead
                              ? "bg-white border-slate-200/75 hover:border-slate-300 hover:shadow-sm"
                              : "bg-white border-brand-200 border-l-4 border-l-brand-500 shadow-xs hover:shadow-md hover:-translate-y-0.5 bg-gradient-to-r from-brand-50/50 via-white to-white"
                          }`}
                        >
                          {/* Category Icon */}
                          <div
                            className={`relative mt-0.5 flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ring-1 ${
                              n.isRead ? "bg-slate-50 text-slate-500 ring-slate-200/70" : meta.iconBg
                            }`}
                          >
                            <Icon size={20} />
                            {!n.isRead && (
                              <span className="absolute -top-1 -right-1 flex h-3 w-3">
                                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-75" />
                                <span className="relative inline-flex rounded-full h-3 w-3 bg-brand-500 ring-2 ring-white" />
                              </span>
                            )}
                          </div>

                          {/* Content */}
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-center gap-2 mb-1">
                              <span
                                className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                                  n.isRead ? "bg-slate-100 text-slate-500" : meta.pill
                                }`}
                              >
                                {meta.label}
                              </span>
                              <span className="text-xs text-slate-400" title={fullTime}>
                                {formatRelativeTime(n.createdAt)}
                              </span>
                            </div>

                            <p
                              className={`text-sm sm:text-[15px] leading-snug ${
                                n.isRead ? "font-medium text-slate-700" : "font-semibold text-slate-900"
                              }`}
                            >
                              {n.title}
                            </p>

                            {n.content && (
                              <p className="text-sm text-slate-600 mt-1 leading-relaxed line-clamp-2">
                                {n.content}
                              </p>
                            )}

                            {target && (
                              <div className="mt-2 inline-flex items-center gap-1 text-xs font-semibold text-brand-600 opacity-0 group-hover:opacity-100 transition-opacity">
                                <span>Xem chi tiết</span>
                                <ArrowRight size={13} />
                              </div>
                            )}
                          </div>

                          {/* Quick Mark Read Button */}
                          {!n.isRead && (
                            <button
                              type="button"
                              title="Đánh dấu đã đọc"
                              aria-label="Đánh dấu đã đọc"
                              onClick={(e) => handleMarkSingleRead(e, n.notificationId)}
                              className="shrink-0 mt-1 flex h-8 w-8 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-600 transition-colors cursor-pointer"
                            >
                              <Check size={15} />
                            </button>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
