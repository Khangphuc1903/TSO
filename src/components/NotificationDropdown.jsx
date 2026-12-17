import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, Bell, Check, CheckCheck, Sparkles } from "lucide-react";
import { getUser } from "../auth";
import { getNotifications, markAllNotificationsRead, markNotificationRead } from "../api/study";
import {
  formatRelativeTime,
  getNotificationMeta,
  getNotificationTarget,
} from "../utils/notificationRoute";
import { Spinner } from "./ui/Spinner";

export default function NotificationDropdown({ unreadCount = 0, onBeforeOpen }) {
  const navigate = useNavigate();
  const location = useLocation();
  const containerRef = useRef(null);

  const [open, setOpen] = useState(false);
  const [filter, setFilter] = useState("all");
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [markingAll, setMarkingAll] = useState(false);
  const [, setTick] = useState(0);

  const fetchItems = useCallback(async (showSpinner = false) => {
    if (showSpinner) setLoading(true);
    try {
      const data = await getNotifications();
      setItems(Array.isArray(data?.items) ? data.items : []);
    } catch {
      /* ignore transient fetch errors in dropdown */
    } finally {
      if (showSpinner) setLoading(false);
    }
  }, []);

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onNotificationReceived = (e) => {
      const incoming = e.detail;
      if (!incoming) return;
      setItems((prev) => {
        const filtered = prev.filter((item) => item.notificationId !== incoming.notificationId);
        return [incoming, ...filtered].slice(0, 50);
      });
    };
    window.addEventListener("notification-received", onNotificationReceived);
    return () => window.removeEventListener("notification-received", onNotificationReceived);
  }, []);

  useEffect(() => {
    if (!open) return;
    fetchItems(items.length === 0);

    const onInboxUpdated = () => fetchItems(false);
    const tickTimer = setInterval(() => setTick((t) => t + 1), 30000);
    window.addEventListener("inbox-updated", onInboxUpdated);

    const onMouseDown = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearInterval(tickTimer);
      window.removeEventListener("inbox-updated", onInboxUpdated);
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, fetchItems, items.length]);

  const localUnread = useMemo(() => items.filter((n) => !n.isRead).length, [items]);
  const displayUnread = open && items.length > 0 ? localUnread : unreadCount;

  const visibleItems = useMemo(() => {
    const filtered = filter === "unread" ? items.filter((n) => !n.isRead) : items;
    return filtered.slice(0, 12);
  }, [items, filter]);

  const handleToggle = () => {
    if (!open) onBeforeOpen?.();
    setOpen((prev) => !prev);
  };

  const handleMarkAll = async () => {
    if (displayUnread === 0 || markingAll) return;
    setMarkingAll(true);
    try {
      await markAllNotificationsRead();
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      window.dispatchEvent(new Event("inbox-updated"));
    } finally {
      setMarkingAll(false);
    }
  };

  const handleMarkOne = async (e, id) => {
    e.stopPropagation();
    setItems((prev) => prev.map((n) => (n.notificationId === id ? { ...n, isRead: true } : n)));
    await markNotificationRead(id);
    window.dispatchEvent(new Event("inbox-updated"));
  };

  const handleItemClick = async (n) => {
    if (!n.isRead) {
      setItems((prev) =>
        prev.map((item) => (item.notificationId === n.notificationId ? { ...item, isRead: true } : item))
      );
      await markNotificationRead(n.notificationId);
      window.dispatchEvent(new Event("inbox-updated"));
    }
    setOpen(false);
    const target = getNotificationTarget(n, getUser()?.role);
    navigate(target || "/notifications");
  };

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={handleToggle}
        aria-label="Thông báo"
        aria-expanded={open}
        className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors cursor-pointer ${
          open
            ? "bg-white/20 text-[#5EEAD4]"
            : "text-white/80 hover:bg-white/10 hover:text-white"
        }`}
      >
        <Bell size={20} />
        {unreadCount > 0 && (
          <span className="absolute -right-0.5 -top-0.5 flex h-4 min-w-4 items-center justify-center">
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-red-500 opacity-80" />
            <span className="relative flex h-4 min-w-4 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white ring-2 ring-[#0F294A]">
              {unreadCount > 9 ? "9+" : unreadCount}
            </span>
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-16 sm:top-full sm:mt-2.5 sm:w-[400px] rounded-2xl bg-white shadow-2xl border border-slate-200/90 overflow-hidden z-50">
          {/* Header */}
          <div className="bg-hero px-4 py-3.5 text-white flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Sparkles size={15} className="text-brand-300" />
              <span className="font-bold text-sm tracking-tight">Thông báo</span>
              {displayUnread > 0 && (
                <span className="inline-flex items-center rounded-full bg-brand-300 text-brand-900 px-2 py-0.5 text-[11px] font-bold">
                  {displayUnread} mới
                </span>
              )}
            </div>
            {displayUnread > 0 && (
              <button
                type="button"
                disabled={markingAll}
                onClick={handleMarkAll}
                className="inline-flex items-center gap-1 text-xs font-medium text-teal-100 hover:text-white bg-white/10 hover:bg-white/20 px-2.5 py-1 rounded-lg transition-colors cursor-pointer disabled:opacity-50"
              >
                <CheckCheck size={13} />
                Đọc tất cả
              </button>
            )}
          </div>

          {/* Quick Filter */}
          <div className="flex items-center gap-1.5 px-3.5 py-2 border-b border-slate-100 bg-slate-50/70">
            {[
              { key: "all", label: "Tất cả" },
              { key: "unread", label: `Chưa đọc (${displayUnread})` },
            ].map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1 rounded-full text-xs font-semibold transition-colors cursor-pointer ${
                  filter === tab.key
                    ? "bg-brand-900 text-white"
                    : "text-slate-600 hover:bg-slate-200/70"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* List */}
          <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
            {loading ? (
              <div className="flex flex-col items-center justify-center gap-2 py-12 text-slate-400">
                <Spinner size="md" className="text-brand-500" />
                <p className="text-xs">Đang tải thông báo...</p>
              </div>
            ) : visibleItems.length === 0 ? (
              <div className="py-12 px-6 text-center">
                <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                  <Bell size={20} />
                </div>
                <p className="text-sm font-semibold text-slate-700">
                  {filter === "unread" ? "Không có thông báo chưa đọc" : "Chưa có thông báo nào"}
                </p>
                <p className="text-xs text-slate-400 mt-1">
                  {filter === "unread"
                    ? "Bạn đã xem hết tất cả thông báo mới."
                    : "Các cập nhật lịch học, thanh toán và SOS sẽ hiện tại đây."}
                </p>
              </div>
            ) : (
              visibleItems.map((n) => {
                const meta = getNotificationMeta(n);
                const Icon = meta.Icon;
                return (
                  <div
                    key={n.notificationId}
                    role="button"
                    tabIndex={0}
                    onClick={() => handleItemClick(n)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        handleItemClick(n);
                      }
                    }}
                    className={`group flex items-start gap-3 px-4 py-3 text-left transition-colors cursor-pointer ${
                      n.isRead
                        ? "bg-white hover:bg-slate-50"
                        : "bg-brand-50/45 hover:bg-brand-50/80"
                    }`}
                  >
                    <div
                      className={`relative mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ring-1 ${
                        n.isRead ? "bg-slate-50 text-slate-500 ring-slate-200/70" : meta.iconBg
                      }`}
                    >
                      <Icon size={17} />
                      {!n.isRead && (
                        <span className="absolute -top-0.5 -right-0.5 h-2.5 w-2.5 rounded-full bg-brand-500 ring-2 ring-white" />
                      )}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5 mb-0.5">
                        <span
                          className={`inline-flex items-center rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                            n.isRead ? "bg-slate-100 text-slate-500" : meta.pill
                          }`}
                        >
                          {meta.label}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {formatRelativeTime(n.createdAt)}
                        </span>
                      </div>
                      <p
                        className={`text-[13px] leading-snug line-clamp-1 ${
                          n.isRead ? "font-medium text-slate-700" : "font-semibold text-slate-900"
                        }`}
                      >
                        {n.title}
                      </p>
                      {n.content && (
                        <p className="text-xs text-slate-500 mt-0.5 line-clamp-2 leading-relaxed">
                          {n.content}
                        </p>
                      )}
                    </div>

                    {!n.isRead && (
                      <button
                        type="button"
                        title="Đánh dấu đã đọc"
                        aria-label="Đánh dấu đã đọc"
                        onClick={(e) => handleMarkOne(e, n.notificationId)}
                        className="shrink-0 mt-1 flex h-7 w-7 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-400 hover:border-brand-300 hover:bg-brand-50 hover:text-brand-600 transition-colors cursor-pointer"
                      >
                        <Check size={13} />
                      </button>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Footer */}
          <Link
            to="/notifications"
            onClick={() => setOpen(false)}
            className="flex items-center justify-center gap-1.5 border-t border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50 hover:text-brand-800 transition-colors"
          >
            <span>Xem tất cả thông báo</span>
            <ArrowRight size={13} />
          </Link>
        </div>
      )}
    </div>
  );
}
