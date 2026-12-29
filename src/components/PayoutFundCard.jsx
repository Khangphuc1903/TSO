import { Landmark } from "lucide-react";
import { formatVnd } from "../utils/format";

/** Số dư quỹ chi hộ payOS so với tổng tiền các lệnh rút đang chờ Admin duyệt. */
export default function PayoutFundCard({ fund, waitingAmount }) {
  if (!fund) return null;
  const hasBalance = typeof fund.balance === "number";
  const shortage = hasBalance ? waitingAmount - fund.balance : 0;

  return (
    <div className="flex flex-wrap items-start justify-between gap-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Landmark size={18} />
        </span>
        <div>
          <p className="text-xs font-semibold text-slate-500">Số dư Quỹ Chi hộ PayOS</p>
          {hasBalance ? (
            <>
              <p className="text-2xl font-extrabold text-slate-900">{formatVnd(fund.balance)}</p>
              <p className="text-xs text-slate-600">{[fund.accountNumber, fund.accountName].filter(Boolean).join(" · ")}</p>
            </>
          ) : (
            <p className="mt-1 max-w-xl text-sm text-amber-800">{fund.message}</p>
          )}
          {fund.isSandbox && (
            <p className="mt-1 text-xs font-semibold text-amber-800">Đang chạy giả lập SandboxDelay, không có tiền thật nào được chuyển.</p>
          )}
        </div>
      </div>
      <div className="sm:text-right">
        <p className="text-xs font-semibold text-slate-500">Các lệnh đang chờ duyệt</p>
        <p className="text-lg font-bold text-slate-900">{formatVnd(waitingAmount)}</p>
        {shortage > 0 && <p className="text-xs font-semibold text-red-700">Quỹ thiếu {formatVnd(shortage)}, cần nạp thêm trước khi duyệt.</p>}
      </div>
    </div>
  );
}
