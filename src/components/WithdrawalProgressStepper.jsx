import { Check, Loader2, X } from "lucide-react";

const STEPS = ["Đang xác nhận", "Xét duyệt", "Đang chuyển Napas 247", "Rút tiền thành công"];

function hint(w) {
  switch (w.status) {
    case "Approved":
      return "Tiền đã vào tài khoản ngân hàng.";
    case "Rejected":
      return "Tiền đã hoàn về ví và lệnh này không tính vào số lần rút trong ngày.";
    case "Disbursing":
      return w.progressStep >= 3
        ? "Ngân hàng đang xử lý. Chỉ khi tiền vào tài khoản mới báo thành công."
        : "Đang gửi lệnh chuyển tiền.";
    default:
      return "Đang chờ Admin duyệt, duyệt xong tiền được chuyển ngay.";
  }
}

/** Thanh theo dõi 4 bước của một lệnh rút tiền. */
export default function WithdrawalProgressStepper({ withdrawal }) {
  const { status } = withdrawal;
  const done = status === "Approved";
  const failed = status === "Rejected";
  const current = done ? STEPS.length : Math.min(Math.max(1, withdrawal.progressStep || 1), STEPS.length - 1);

  return (
    <div className="pt-1">
      <ol className="grid grid-cols-4 gap-1">
        {STEPS.map((label, index) => {
          const step = index + 1;
          const isDone = done || step < current;
          const isCurrent = !done && step === current;
          const circle = isDone
            ? "bg-emerald-600 text-white"
            : isCurrent && failed
              ? "bg-red-600 text-white"
              : isCurrent
                ? "bg-brand-600 text-white"
                : "bg-slate-200 text-slate-500";
          return (
            <li key={label} aria-current={isCurrent ? "step" : undefined} className="relative flex flex-col items-center text-center">
              {index > 0 && (
                <span
                  aria-hidden="true"
                  className={`absolute right-1/2 top-3.5 h-0.5 w-full ${step <= current ? "bg-emerald-600" : "bg-slate-200"}`}
                />
              )}
              <span className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${circle}`}>
                {isDone ? (
                  <Check size={14} />
                ) : isCurrent && failed ? (
                  <X size={14} />
                ) : isCurrent && status === "Disbursing" ? (
                  <Loader2 size={14} className="animate-spin" />
                ) : (
                  step
                )}
              </span>
              <span className={`mt-1.5 px-0.5 text-[11px] leading-tight ${isDone || isCurrent ? "font-semibold text-slate-800" : "text-slate-500"}`}>
                {isCurrent && failed ? (step === 2 ? "Bị từ chối" : "Không chuyển được") : label}
              </span>
            </li>
          );
        })}
      </ol>
      <p aria-live="polite" className="mt-2 text-xs text-slate-600">{hint(withdrawal)}</p>
    </div>
  );
}
