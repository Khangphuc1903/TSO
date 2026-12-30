import { ReceiptText } from "lucide-react";
import { formatVnd } from "../../utils/format";
import Badge from "../ui/Badge";
import Pagination, { paginateItems } from "../ui/Pagination";
import { AdminEmpty } from "./AdminUi";
import { PaidProof } from "./PayoutProof";
import { BOOKING_STATUS } from "./adminLabels";

const PAGE_SIZE = 6;

/** Thu nhập của gia sư theo từng buổi, chỉ để đối chiếu; tiền ra ngoài luôn đi qua lệnh rút ví. */
export default function PayoutIncome({ rows, page, onPage }) {
  const paged = paginateItems(rows, page, PAGE_SIZE);
  return (
    <div className="space-y-4">
      <p className="max-w-4xl text-[13px] leading-5 text-slate-700">
        Danh sách để đối chiếu. Phần 80% của gia sư tự vào ví khi dạy xong trọn kỳ 1 tháng, ca SOS vào ví ngay khi kết thúc. Chỉ chuyển tiền ở mục <strong>Rút ví gia sư</strong> để không trả hai lần.
      </p>
      {rows.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty icon={ReceiptText} title="Chưa có khoản thu nhập nào" description="Buổi học và ca SOS đã thanh toán sẽ hiện ở đây." />
        </div>
      )}
      {paged.items.map((row) => {
        const sos = row.kind === "sos";
        const facts = [
          ["Học viên trả", row.amount],
          ["Đã hoàn", row.refunded],
          ["Web giữ 20%", row.platformFee],
          ["Gia sư nhận", row.tutorShare],
        ];
        return (
          <article key={sos ? `sos-${row.sessionId}` : `booking-${row.paymentId}`} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={sos ? "danger" : "brand"}>{sos ? `Cứu viện SOS #${row.sessionId}` : `Buổi học #${row.bookingId}`}</Badge>
              <h3 className="text-[15px] font-bold text-slate-900">{row.subjectName || "Môn học"}</h3>
              <span className="text-[13px] text-slate-600 @2xl:ml-auto">{BOOKING_STATUS[row.bookingStatus] || row.bookingStatus || "—"}</span>
            </div>
            <p className="mt-1 text-[13px] text-slate-700">{row.studentName} thanh toán cho {row.tutorName}</p>
            <dl className="mt-3 grid grid-cols-2 gap-3 @2xl:grid-cols-4">
              {facts.map(([label, value], i) => (
                <div key={label}>
                  <dt className="text-xs text-slate-600">{label}</dt>
                  <dd className={`mt-0.5 font-bold tabular-nums ${i === facts.length - 1 ? "text-brand-700" : "text-slate-900"}`}>{formatVnd(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 border-t border-slate-100 pt-3">
              {row.tutorPaidAt ? (
                <PaidProof at={row.tutorPaidAt} proofUrl={row.payoutProofUrl} label="Đã chuyển thẳng cho gia sư" />
              ) : (
                <p className="text-[13px] text-slate-600">Chi trả qua ví gia sư</p>
              )}
            </div>
          </article>
        );
      })}
      <Pagination page={paged.page} totalItems={rows.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="khoản thu nhập" />
    </div>
  );
}
