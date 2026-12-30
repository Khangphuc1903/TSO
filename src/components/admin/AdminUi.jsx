import { useEffect, useRef, useState } from "react";
import { Check, CircleAlert, Copy, ImageOff, Inbox, Loader2, RefreshCw, Search, X } from "lucide-react";
import Button from "../ui/Button";
import Skeleton from "../ui/Skeleton";
import { avatarTone, copyText, initialsOf } from "./adminHelpers";

const BUTTON_TONES = {
  primary: ["primary", "bg-brand-700 hover:bg-brand-800"],
  success: ["primary", "bg-emerald-700 hover:bg-emerald-800"],
  danger: ["danger", ""],
  dangerOutline: ["white", "border border-red-200 text-red-700 hover:border-red-300 hover:bg-red-50"],
  warning: ["white", "border border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100"],
  neutral: ["white", "border border-slate-300 text-slate-700 hover:border-slate-400 hover:bg-slate-50"],
};

/** Nút của trang Admin: dùng lại Button chung, đổi màu nền đậm hơn để chữ trắng đạt tương phản WCAG AA. */
export function AdminButton({ tone = "primary", className = "", ...rest }) {
  const [variant, look] = BUTTON_TONES[tone] || BUTTON_TONES.primary;
  return <Button variant={variant} className={`${look} ${className}`} {...rest} />;
}

/** Ảnh kèm phần thay thế khi file không còn trên máy chủ, thay cho biểu tượng ảnh vỡ của trình duyệt. */
export function SafeImage({ src, alt, className, missingText, missingClassName, missingIcon: Icon = ImageOff }) {
  const [failedSrc, setFailedSrc] = useState("");
  if (failedSrc !== src) {
    return <img src={src} alt={alt} loading="lazy" onError={() => setFailedSrc(src)} className={className} />;
  }
  return (
    <span className={`flex flex-col items-center justify-center gap-1 text-center text-[11px] font-medium leading-3.5 text-slate-600 ${missingClassName}`}>
      <Icon size={18} aria-hidden="true" className="shrink-0 text-slate-500" />
      {missingText}
    </span>
  );
}

/** Nhóm nút lọc. Mỗi lựa chọn có thể kèm `count`; `alert` tô vàng con số khi lớn hơn 0. */
export function SegmentedControl({ label, options, value, onChange, className = "" }) {
  const groupRef = useRef(null);

  // Màn hình hẹp thì nhóm nút cuộn ngang; mở thẳng tới một mục ở cuối thì phải thấy mục đó đang được chọn.
  useEffect(() => {
    const group = groupRef.current;
    const active = group?.querySelector('[aria-pressed="true"]');
    if (!active) return;
    const hiddenLeft = active.offsetLeft < group.scrollLeft;
    const hiddenRight = active.offsetLeft + active.offsetWidth > group.scrollLeft + group.clientWidth;
    if (hiddenLeft || hiddenRight) group.scrollTo({ left: active.offsetLeft - (group.clientWidth - active.offsetWidth) / 2 });
  }, [value]);

  return (
    <div
      ref={groupRef}
      role="group"
      aria-label={label}
      className={`relative flex w-fit max-w-full gap-1 overflow-x-auto scroll-smooth motion-reduce:scroll-auto rounded-xl bg-slate-100 p-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${className}`}
    >
      {options.map((option) => {
        const active = option.value === value;
        const chip = option.alert && option.count > 0
          ? "bg-amber-400 text-brand-900"
          : active
            ? "bg-brand-50 text-brand-800"
            : "bg-white text-slate-600";
        return (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-2 whitespace-nowrap rounded-lg px-3 text-[13px] font-semibold transition focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-brand-600 ${
              active ? "bg-white text-brand-900 shadow-sm" : "text-slate-600 hover:text-slate-900"
            }`}
          >
            {option.label}
            {option.count !== undefined && option.count !== null && (
              <span className={`min-w-5 rounded-full px-1.5 text-center text-[11px] font-bold leading-5 tabular-nums ${chip}`}>
                {option.count}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}

const AVATAR_SIZES = { sm: "h-8 w-8 text-[11px]", md: "h-10 w-10 text-xs", lg: "h-12 w-12 text-sm" };

export function InitialsAvatar({ name, size = "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full font-bold ${AVATAR_SIZES[size]} ${avatarTone(name)}`}
    >
      {initialsOf(name)}
    </span>
  );
}

/** Email dài chỉ xuống dòng sau dấu @, không gãy giữa chữ. */
export function EmailText({ value }) {
  const at = String(value).indexOf("@") + 1;
  return (
    <span className="[overflow-wrap:anywhere]">
      {value.slice(0, at)}
      {at > 0 && <wbr />}
      {value.slice(at)}
    </span>
  );
}

export function ToggleSwitch({ checked, onChange, label, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer items-center rounded-full transition-colors focus-ring disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "bg-emerald-600" : "bg-slate-500"
      }`}
    >
      <span
        aria-hidden="true"
        className={`h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-[22px]" : "translate-x-0.5"}`}
      />
    </button>
  );
}

/** Nút chép một giá trị (mã Napas, số tài khoản...). `label` là tên của giá trị đó. */
export function CopyButton({ value, label }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);

  const copy = async () => {
    if (!(await copyText(String(value)))) return;
    setCopied(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1600);
  };

  return (
    <button
      type="button"
      onClick={copy}
      aria-label={copied ? `Đã chép ${label}` : `Chép ${label}`}
      title={copied ? "Đã chép" : `Chép ${label}`}
      className={`inline-flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-lg border transition focus-ring ${
        copied ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-brand-800"
      }`}
    >
      {copied ? <Check size={14} /> : <Copy size={13} />}
    </button>
  );
}

export function SearchField({ value, onChange, placeholder, busy = false, className = "", ...rest }) {
  return (
    <div className={`relative ${className}`}>
      <Search size={16} aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
      <input
        type="text"
        role="searchbox"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="input h-10 pl-9 pr-9 placeholder:text-slate-500"
        {...rest}
      />
      {busy ? (
        <Loader2 size={15} aria-hidden="true" className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-slate-500" />
      ) : (
        value && (
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label="Xóa từ khóa tìm kiếm"
            className="absolute right-1.5 top-1/2 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-ring"
          >
            <X size={14} />
          </button>
        )
      )}
    </div>
  );
}

/** Khung trắng có tiêu đề, dùng cho bảng và biểu đồ. */
export function Panel({ title, description, action, children, className = "" }) {
  return (
    <section className={`rounded-2xl border border-slate-200 bg-white shadow-card ${className}`}>
      {title && (
        <div className="flex flex-wrap items-start justify-between gap-3 px-5 pb-4 pt-5">
          <div className="min-w-0">
            <h2 className="text-base font-bold text-slate-900">{title}</h2>
            {description && <p className="mt-1 max-w-3xl text-[13px] leading-5 text-slate-600">{description}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

/** Trạng thái trống có hình minh họa. */
export function AdminEmpty({ icon: Icon = Inbox, title, description, action, className = "" }) {
  return (
    <div className={`flex flex-col items-center px-6 py-12 text-center ${className}`}>
      <div className="relative h-28 w-44" aria-hidden="true">
        <svg viewBox="0 0 176 112" className="h-full w-full">
          <ellipse cx="88" cy="101" rx="60" ry="7" className="fill-slate-100" />
          <rect x="24" y="30" width="56" height="60" rx="10" transform="rotate(-9 52 60)" className="fill-white stroke-slate-200" strokeWidth="1.5" />
          <rect x="96" y="30" width="56" height="60" rx="10" transform="rotate(9 124 60)" className="fill-white stroke-slate-200" strokeWidth="1.5" />
          <rect x="52" y="12" width="72" height="80" rx="14" className="fill-brand-50 stroke-brand-200" strokeWidth="1.5" />
          <rect x="66" y="70" width="44" height="5" rx="2.5" className="fill-brand-200" />
          <rect x="74" y="80" width="28" height="4" rx="2" className="fill-brand-100" />
          <circle cx="146" cy="18" r="4" className="fill-amber-300" />
          <circle cx="30" cy="20" r="3" className="fill-brand-300" />
          <path d="M160 40v8M156 44h8" className="stroke-slate-300" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <span className="absolute left-1/2 top-[22px] flex h-10 w-10 -translate-x-1/2 items-center justify-center rounded-xl bg-white text-brand-700 shadow-card">
          <Icon size={20} />
        </span>
      </div>
      <p className="mt-4 text-[15px] font-bold text-slate-900">{title}</p>
      {description && <p className="mt-1 max-w-md text-[13px] leading-5 text-slate-600">{description}</p>}
      {action && (
        <AdminButton tone="neutral" size="sm" className="mt-4" onClick={action.onClick}>
          {action.label}
        </AdminButton>
      )}
    </div>
  );
}

/** Lỗi tải dữ liệu. Có `stale` nghĩa là số liệu cũ vẫn đang hiện bên dưới. */
export function LoadError({ message, onRetry, stale = false }) {
  return (
    <div role="alert" className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-200 bg-red-50 px-4 py-3">
      <CircleAlert size={18} aria-hidden="true" className="shrink-0 text-red-700" />
      <p className="min-w-0 flex-1 text-sm text-red-800">
        <span className="font-semibold">{message}</span>{" "}
        {stale ? "Số liệu bên dưới là của lần tải trước." : "Kiểm tra kết nối tới máy chủ rồi thử lại."}
      </p>
      <AdminButton tone="dangerOutline" size="sm" onClick={onRetry} icon={<RefreshCw size={14} aria-hidden="true" />}>
        Thử lại
      </AdminButton>
    </div>
  );
}

/** Khung chờ cho danh sách dạng hàng. */
export function RowsSkeleton({ rows = 6 }) {
  return (
    <div role="status" aria-label="Đang tải dữ liệu" className="divide-y divide-slate-100">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex items-center gap-4 px-5 py-4">
          <Skeleton className="h-10 w-10 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2">
            <Skeleton className="h-3.5 w-2/5" />
            <Skeleton className="h-3 w-3/5" />
          </div>
          <Skeleton className="hidden h-6 w-24 rounded-full sm:block" />
          <Skeleton className="h-8 w-20" />
        </div>
      ))}
    </div>
  );
}

/** Khung chờ cho danh sách dạng thẻ. */
export function CardsSkeleton({ count = 3, className = "h-56" }) {
  return (
    <div role="status" aria-label="Đang tải dữ liệu" className="space-y-4">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className={`rounded-2xl border border-slate-200 bg-white p-5 ${className}`}>
          <div className="flex items-center gap-3">
            <Skeleton className="h-10 w-10 rounded-full" />
            <div className="flex-1 space-y-2">
              <Skeleton className="h-4 w-1/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          </div>
          <Skeleton className="mt-5 h-3 w-full" />
          <Skeleton className="mt-2.5 h-3 w-4/5" />
          <Skeleton className="mt-5 h-9 w-40" />
        </div>
      ))}
    </div>
  );
}
