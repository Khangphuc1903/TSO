import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { ChevronRight, Menu, PanelLeftClose, PanelLeftOpen, RefreshCw, X } from "lucide-react";
import { ADMIN_NAV_GROUPS, ADMIN_TABS, adminTabPath, resolveAdminTab } from "./adminNav";
import { useDialog } from "./useDialog";

const COLLAPSE_KEY = "admin-sidebar-collapsed";

const LIVE_STATUS = {
  live: { label: "Live", title: "SignalR đã kết nối, dữ liệu tự cập nhật", dot: "bg-emerald-600", ping: true, look: "border-emerald-200 bg-emerald-50 text-emerald-800" },
  connecting: { label: "Đang kết nối", title: "Đang mở kết nối SignalR", dot: "bg-amber-500", ping: false, look: "border-amber-200 bg-amber-50 text-amber-800" },
  reconnecting: { label: "Đang nối lại", title: "Mất kết nối SignalR, đang tự nối lại. Bấm Làm mới dữ liệu để xem số liệu mới nhất", dot: "bg-red-600", ping: false, look: "border-red-200 bg-red-50 text-red-800" },
};

const BADGE_TONES = {
  warning: "bg-amber-400 text-brand-900",
  danger: "bg-rose-600 text-white",
};

function NavBadge({ badge, compact = false }) {
  if (!badge) return null;
  // Ở sidebar thu gọn, huy hiệu chỉ chạm góc trên bên phải để biểu tượng vẫn nhìn ra.
  const position = compact ? "absolute -top-2.5 left-3 min-w-[18px] px-1 leading-[18px] ring-2 ring-brand-900" : "ml-auto min-w-5 px-1.5 leading-5";
  return (
    <span className={`${position} rounded-full text-center text-[11px] font-bold tabular-nums ${BADGE_TONES[badge.tone]}`}>
      {badge.count > 99 ? "99+" : badge.count}
      <span className="sr-only"> {badge.label}</span>
    </span>
  );
}

function NavGroups({ activeId, badges, collapsed = false, onNavigate }) {
  return ADMIN_NAV_GROUPS.map((group, groupIndex) => (
    <div key={group.title} className={groupIndex > 0 ? "mt-5" : ""}>
      <p className={collapsed ? "sr-only" : "px-3 pb-1.5 text-xs font-semibold text-white/60"}>{group.title}</p>
      {collapsed && groupIndex > 0 && <hr aria-hidden="true" className="mx-3 mb-4 border-white/10" />}
      <ul className="space-y-0.5">
        {group.items.map(({ id, label, icon: Icon }) => {
          const active = id === activeId;
          return (
            <li key={id}>
              <Link
                to={adminTabPath(id)}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                title={collapsed ? label : undefined}
                className={`relative flex h-10 items-center gap-3 rounded-xl text-[13.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-300 ${
                  collapsed ? "justify-center" : "px-3"
                } ${active ? "bg-white/12 font-semibold text-white" : "text-white/75 hover:bg-white/8 hover:text-white"}`}
              >
                {active && <span aria-hidden="true" className="absolute inset-y-2 left-0 w-1 rounded-full bg-brand-400" />}
                <span className="relative shrink-0">
                  <Icon size={18} aria-hidden="true" className={active ? "text-brand-300" : ""} />
                  {collapsed && <NavBadge badge={badges[id]} compact />}
                </span>
                <span className={collapsed ? "sr-only" : "truncate"}>{label}</span>
                {!collapsed && <NavBadge badge={badges[id]} />}
              </Link>
            </li>
          );
        })}
      </ul>
    </div>
  ));
}

function MobileDrawer({ activeId, badges, onClose }) {
  const panelRef = useDialog(true, onClose);
  const closeOnDesktop = useEffectEvent(() => onClose());

  // Xoay ngang máy tính bảng khi menu đang mở: sidebar hiện ra nên đóng menu, nếu không trang vẫn bị khóa cuộn.
  useEffect(() => {
    const desktop = window.matchMedia("(min-width: 1024px)");
    const onChange = () => desktop.matches && closeOnDesktop();
    desktop.addEventListener("change", onChange);
    return () => desktop.removeEventListener("change", onChange);
  }, []);

  return createPortal(
    <div className="fixed inset-0 z-[80] lg:hidden">
      <div aria-hidden="true" onClick={onClose} className="absolute inset-0 bg-slate-950/50 animate-fade-in" />
      <div
        ref={panelRef}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label="Menu quản trị"
        className="absolute inset-y-0 left-0 flex w-[300px] max-w-[86vw] flex-col bg-brand-900 text-white shadow-pop outline-none animate-fade-in"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-white/10 pl-5 pr-3">
          <p className="text-sm font-bold">Quản trị hệ thống</p>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng menu quản trị"
            className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-white/80 hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-brand-300"
          >
            <X size={20} />
          </button>
        </div>
        <nav aria-label="Phân hệ quản trị" className="relative flex-1 overflow-y-auto px-3 py-4">
          <NavGroups activeId={activeId} badges={badges} onNavigate={onClose} />
        </nav>
      </div>
    </div>,
    document.body,
  );
}

/** Thanh phân hệ cuộn ngang cho điện thoại và máy tính bảng; tự cuộn tới tab đang mở. */
function MobileTabStrip({ activeId, badges }) {
  const stripRef = useRef(null);
  const listRef = useRef(null);
  const activeRef = useRef(null);

  // Huy hiệu và font chữ tải xong sau làm thanh dài ra, nên canh lại mỗi khi bề rộng đổi.
  useEffect(() => {
    const center = () => {
      const strip = stripRef.current;
      const item = activeRef.current;
      if (strip && item) strip.scrollTo({ left: item.offsetLeft - (strip.clientWidth - item.offsetWidth) / 2 });
    };
    const observer = new ResizeObserver(center);
    observer.observe(listRef.current);
    return () => observer.disconnect();
  }, [activeId]);

  return (
    <nav
      ref={stripRef}
      aria-label="Chuyển nhanh phân hệ"
      className="relative overflow-x-auto scroll-smooth border-b border-slate-200 bg-white [scrollbar-width:none] motion-reduce:scroll-auto lg:hidden [&::-webkit-scrollbar]:hidden"
    >
      <ul ref={listRef} className="flex w-max gap-1.5 px-4 py-2.5 sm:px-6">
        {ADMIN_TABS.map(({ id, label, icon: Icon }) => {
          const active = id === activeId;
          return (
            <li key={id} ref={active ? activeRef : undefined}>
              <Link
                to={adminTabPath(id)}
                aria-current={active ? "page" : undefined}
                className={`flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-[13px] font-semibold transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 ${
                  active ? "bg-brand-900 text-white" : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                }`}
              >
                <Icon size={15} aria-hidden="true" />
                {label}
                <NavBadge badge={badges[id]} />
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * Khung của trang Quản trị: sidebar theo nhóm, thanh tiêu đề dính trên cùng, menu cho màn hình nhỏ.
 * `badges` là { [tabId]: { count, tone, label } } với các tab đang có việc chờ xử lý.
 */
export default function AdminLayoutShell({ activeId, badges, liveStatus, refreshing, onRefresh, children }) {
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSE_KEY) === "1");
  const [drawerOpen, setDrawerOpen] = useState(false);
  const current = resolveAdminTab(activeId);
  const live = LIVE_STATUS[liveStatus];

  const toggleCollapsed = () => {
    localStorage.setItem(COLLAPSE_KEY, collapsed ? "0" : "1");
    setCollapsed(!collapsed);
  };

  return (
    // --admin-top: chiều cao Navbar chung (4.5rem và 1px viền), các phần dính nằm ngay bên dưới nó.
    // brand-600 với chữ trắng chỉ đạt 3,74:1; đổi sang brand-700 (5,47:1) trong trang này để đạt WCAG AA.
    <div className="min-h-screen bg-surface [--admin-top:calc(4.5rem+1px)] [--color-brand-600:var(--color-brand-700)] lg:flex">
      <aside className={`hidden shrink-0 bg-brand-900 transition-[width] duration-200 lg:block ${collapsed ? "w-20" : "w-64"}`}>
        <div className="sticky top-[var(--admin-top)] flex h-[calc(100dvh-var(--admin-top))] flex-col">
          <nav id="admin-sidebar" aria-label="Phân hệ quản trị" className="relative flex-1 overflow-y-auto overflow-x-hidden px-3 py-5 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,.25)_transparent]">
            <NavGroups activeId={current.id} badges={badges} collapsed={collapsed} />
          </nav>
          <div className="border-t border-white/10 p-3">
            <button
              type="button"
              onClick={toggleCollapsed}
              aria-expanded={!collapsed}
              aria-controls="admin-sidebar"
              aria-label={collapsed ? "Mở rộng thanh bên" : "Thu gọn thanh bên"}
              title={collapsed ? "Mở rộng thanh bên" : undefined}
              className={`flex h-10 w-full cursor-pointer items-center gap-3 rounded-xl text-[13px] font-medium text-white/75 transition-colors hover:bg-white/8 hover:text-white focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-300 ${
                collapsed ? "justify-center" : "px-3"
              }`}
            >
              {collapsed ? <PanelLeftOpen size={18} /> : <PanelLeftClose size={18} />}
              {!collapsed && "Thu gọn"}
            </button>
          </div>
        </div>
      </aside>

      <main className="flex min-w-0 flex-1 flex-col">
        <div className="sticky top-[var(--admin-top)] z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Mở menu quản trị"
              className="-ml-1 flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-slate-200 text-slate-700 hover:bg-slate-50 focus-ring lg:hidden"
            >
              <Menu size={19} />
            </button>
            <div className="min-w-0 flex-1">
              <nav aria-label="Đường dẫn" className="hidden sm:block">
                <ol className="flex items-center gap-1 text-xs text-slate-600">
                  <li>
                    <Link to={adminTabPath("overview")} className="rounded hover:text-brand-700 hover:underline focus-ring">
                      Quản trị hệ thống
                    </Link>
                  </li>
                  <li className="flex items-center gap-1">
                    <ChevronRight size={12} aria-hidden="true" className="text-slate-400" />
                    {current.group}
                  </li>
                </ol>
              </nav>
              <h1 className="truncate text-lg font-bold leading-6 tracking-tight text-slate-900">{current.label}</h1>
            </div>

            <span
              role="status"
              title={live.title}
              className={`inline-flex h-8 shrink-0 items-center gap-2 rounded-full border px-2.5 text-xs font-semibold ${live.look}`}
            >
              <span aria-hidden="true" className="relative flex h-2 w-2">
                {live.ping && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-500 opacity-75" />}
                <span className={`relative inline-flex h-2 w-2 rounded-full ${live.dot}`} />
              </span>
              <span className="sr-only sm:not-sr-only">{live.label}</span>
            </span>
            <button
              type="button"
              onClick={onRefresh}
              disabled={refreshing}
              aria-label="Làm mới dữ liệu"
              className="inline-flex h-10 shrink-0 cursor-pointer items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-[13px] font-semibold text-slate-700 transition hover:border-slate-400 hover:bg-slate-50 focus-ring disabled:cursor-wait"
            >
              <RefreshCw size={16} aria-hidden="true" className={refreshing ? "animate-spin text-brand-700" : ""} />
              <span className="hidden md:inline">Làm mới dữ liệu</span>
            </button>
          </div>
        </div>

        <MobileTabStrip activeId={current.id} badges={badges} />

        <div className="@container mx-auto flex w-full max-w-[1520px] flex-1 flex-col px-4 py-6 sm:px-6">{children}</div>
      </main>

      {drawerOpen && <MobileDrawer activeId={current.id} badges={badges} onClose={() => setDrawerOpen(false)} />}
    </div>
  );
}
