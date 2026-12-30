import { useState } from "react";
import { LockOpen, Snowflake } from "lucide-react";
import { formatDateTimeVN, formatDateVN, formatVnd } from "../utils/format";
import { AdminButton } from "./admin/AdminUi";
import Pagination, { paginateItems } from "./ui/Pagination";

const PAGE_SIZE = 6;

/** Các kỳ học 1 tháng bị giữ tiền vì gia sư tự hủy buổi giữa kỳ. onRelease(bookingId, reason) mở khóa một kỳ. */
export default function FrozenCycleList({ cycles, busy, onRelease }) {
  const [page, setPage] = useState(1);
  const [reasons, setReasons] = useState({});

  return (
    <>
      {paginateItems(cycles, page, PAGE_SIZE).items.map((c) => {
        const reason = reasons[c.bookingId] || "";
        const taught = c.totalEffectiveSessions > 0 ? (c.completedSessions / c.totalEffectiveSessions) * 100 : 0;
        return (
          <article key={c.bookingId} className="rounded-2xl border border-sky-200 bg-white shadow-card">
            <div className="grid gap-5 p-5 @3xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
              <div className="flex gap-3.5">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-sky-50 text-sky-700">
                  <Snowflake size={19} aria-hidden="true" />
                </span>
                <div className="min-w-0 flex-1">
                  <h3 className="text-[15px] font-bold text-slate-900">
                    {c.tutorName} · {c.subjectName}
                  </h3>
                  <p className="mt-0.5 text-[13px] text-slate-700">
                    Học viên {c.studentName} · {c.cycleLabel}
                  </p>
                  <p className="mt-3 text-xs font-medium text-slate-600">Đang đóng băng (80% của gia sư)</p>
                  <p className="text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{formatVnd(c.lockedOrUnlockedNetAmount)}</p>
                  <div aria-hidden="true" className="mt-3 h-1.5 max-w-64 overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-sky-600" style={{ width: `${taught}%` }} />
                  </div>
                  <p className="mt-1.5 text-[13px] text-slate-700">
                    Đã dạy {c.completedSessions}/{c.totalEffectiveSessions} buổi, gia sư hủy {c.tutorCancelledSessions} buổi
                  </p>
                </div>
              </div>
              <div>
                <h4 className="text-xs font-semibold text-slate-700">Các buổi gia sư đã hủy</h4>
                <ul className="mt-2 space-y-2">
                  {c.tutorCancellations.map((b) => (
                    <li key={b.bookingId} className="rounded-xl bg-slate-50 px-3.5 py-2.5 text-[13px] leading-5 text-slate-700">
                      <span className="font-semibold text-slate-900">Buổi #{b.bookingId} ngày {formatDateVN(b.scheduledDate)}</span>, hủy lúc{" "}
                      {formatDateTimeVN(b.cancelledAt) || "—"}
                      <span className="block break-words">Lý do: {b.reason || "không ghi"}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <form
              className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                onRelease(c.bookingId, reason.trim());
              }}
            >
              <input
                type="text"
                required
                maxLength={300}
                value={reason}
                onChange={(e) => setReasons((prev) => ({ ...prev, [c.bookingId]: e.target.value }))}
                aria-label="Lý do mở khóa kỳ học"
                placeholder="Lý do bất khả kháng đã xác minh"
                className="input h-10 min-w-0 flex-[1_1_16rem] placeholder:text-slate-500"
              />
              <AdminButton type="submit" size="sm" disabled={busy || !reason.trim()} icon={<LockOpen size={15} aria-hidden="true" />}>
                Mở khóa kỳ học
              </AdminButton>
            </form>
          </article>
        );
      })}
      <Pagination page={page} totalItems={cycles.length} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="kỳ học" />
    </>
  );
}
