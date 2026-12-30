import { CircleAlert, Landmark } from "lucide-react";
import { formatVnd } from "../utils/format";

/** Số dư quỹ chi hộ payOS so với tổng tiền các lệnh rút đang chờ Admin duyệt. */
export default function PayoutFundCard({ fund, waitingAmount }) {
  if (!fund) return null;
  const hasBalance = typeof fund.balance === "number";
  const shortage = hasBalance ? waitingAmount - fund.balance : 0;
  const covered = hasBalance && waitingAmount > 0 ? Math.min(100, Math.max(0, (fund.balance / waitingAmount) * 100)) : 100;

  return (
    <section aria-label="Quỹ chi hộ payOS" className="relative overflow-hidden rounded-3xl bg-hero text-white shadow-card">
      <div className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5 p-5 sm:p-6">
        <div className="flex min-w-0 items-start gap-4">
          <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-white/10 text-brand-300">
            <Landmark size={22} aria-hidden="true" />
          </span>
          <div className="min-w-0">
            <h2 className="text-[13px] font-medium text-white/85">Số dư Quỹ Chi hộ PayOS</h2>
            {hasBalance ? (
              <>
                <p className="mt-0.5 text-3xl font-bold tracking-tight tabular-nums">{formatVnd(fund.balance)}</p>
                <p className="mt-1 break-words text-[13px] text-white/85">{[fund.accountNumber, fund.accountName].filter(Boolean).join(" · ")}</p>
              </>
            ) : (
              <p className="mt-1.5 max-w-xl text-sm leading-6 text-amber-200">{fund.message}</p>
            )}
          </div>
        </div>

        <div className="w-full sm:w-72">
          <p className="flex items-baseline justify-between gap-3 text-[13px] text-white/85">
            Đang chờ duyệt
            <strong className="text-lg font-bold text-white tabular-nums">{formatVnd(waitingAmount)}</strong>
          </p>
          {hasBalance && (
            <>
              <div aria-hidden="true" className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/20">
                <div className={`h-full rounded-full ${shortage > 0 ? "bg-amber-300" : "bg-brand-400"}`} style={{ width: `${covered}%` }} />
              </div>
              <p className={`mt-1.5 text-xs font-medium ${shortage > 0 ? "text-amber-200" : "text-white/85"}`}>
                {shortage > 0 ? `Quỹ thiếu ${formatVnd(shortage)}, cần nạp thêm trước khi duyệt.` : "Quỹ đủ chi cho mọi lệnh đang chờ."}
              </p>
            </>
          )}
        </div>
      </div>
      {fund.isSandbox && (
        <p className="flex items-center gap-2 bg-amber-300 px-5 py-2 text-[13px] font-semibold text-brand-900 sm:px-6">
          <CircleAlert size={15} aria-hidden="true" className="shrink-0" />
          Đang chạy giả lập SandboxDelay, không có tiền thật nào được chuyển.
        </p>
      )}
    </section>
  );
}
