import { useState } from "react";
import { formatDateTimeVN, formatDateVN, formatVnd } from "../utils/format";
import Pagination, { paginateItems } from "./ui/Pagination";

const PAGE_SIZE = 6;

/** Các kỳ học 1 tháng bị giữ tiền vì gia sư tự hủy buổi giữa kỳ. onRelease(bookingId, reason) mở khóa một kỳ. */
export default function FrozenCycleList({ cycles, busy, onRelease }) {
  const [page, setPage] = useState(1);
  const [reasons, setReasons] = useState({});

  if (cycles.length === 0) {
    return <div className="rounded-2xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Không có kỳ học nào đang bị đóng băng.</div>;
  }

  return (
    <>
      {paginateItems(cycles, page, PAGE_SIZE).items.map((c) => {
        const reason = reasons[c.bookingId] || "";
        return (
          <article key={c.bookingId} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-bold text-slate-900">
                  {c.tutorName} · {c.subjectName}
                </p>
                <p className="mt-1 text-slate-600">
                  Học viên {c.studentName} · {c.cycleLabel}
                </p>
                <p className="mt-1 text-slate-600">
                  Đã dạy {c.completedSessions}/{c.totalEffectiveSessions} buổi, gia sư hủy {c.tutorCancelledSessions} buổi
                </p>
              </div>
              <div className="text-right">
                <p className="text-xs text-slate-500">Đang đóng băng (80%)</p>
                <p className="font-extrabold text-red-700">{formatVnd(c.lockedOrUnlockedNetAmount)}</p>
              </div>
            </div>
            <ul className="mt-3 space-y-1 rounded-xl bg-slate-50 p-3 text-xs text-slate-700">
              {c.tutorCancellations.map((b) => (
                <li key={b.bookingId}>
                  Buổi #{b.bookingId} ngày {formatDateVN(b.scheduledDate)}, hủy lúc {formatDateTimeVN(b.cancelledAt) || "—"}. Lý do:{" "}
                  {b.reason || "không ghi"}
                </li>
              ))}
            </ul>
            <form
              className="mt-3 flex flex-wrap items-center gap-2"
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
                className="h-9 min-w-[240px] flex-1 rounded-lg border border-slate-300 px-3 text-xs"
              />
              <button
                type="submit"
                disabled={busy || !reason.trim()}
                className="h-9 rounded-lg bg-brand-600 px-4 text-xs font-semibold text-white hover:bg-brand-700 disabled:opacity-50"
              >
                Mở khóa kỳ học
              </button>
            </form>
          </article>
        );
      })}
      <Pagination page={page} totalItems={cycles.length} pageSize={PAGE_SIZE} onPageChange={setPage} itemLabel="kỳ học" />
    </>
  );
}
