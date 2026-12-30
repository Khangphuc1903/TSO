import { RotateCcw, Siren } from "lucide-react";
import { formatDateTimeVN, formatVnd } from "../../utils/format";
import Badge from "../ui/Badge";
import Pagination, { paginateItems } from "../ui/Pagination";
import { AdminEmpty, CopyButton } from "./AdminUi";
import { PaidProof, ProofUploader } from "./PayoutProof";
import QrPreview from "./QrPreview";
import { recipientQr } from "./adminHelpers";

const PAGE_SIZE = 6;

/** Đưa khoản chờ chuyển lên đầu, trong mỗi nhóm giữ thứ tự mới nhất trước của máy chủ. */
const waitingFirst = (rows, confirmedAt) => [...rows].sort((a, b) => Number(Boolean(a[confirmedAt])) - Number(Boolean(b[confirmedAt])));

function RefundCard({ row, itemKey, tag, title, people, reason, facts, confirmedAt, qrLabel, proofs, busyKey, onConfirm }) {
  const hasAccount = Boolean(row.studentBankName && row.studentAccountNumber);
  const qr = recipientQr({
    bankCode: row.studentBankCode,
    accountNumber: row.studentAccountNumber,
    accountName: row.studentAccountName,
    qrCodeUrl: row.studentQrCodeUrl,
    amount: row.refundAmount,
    label: qrLabel,
  });
  return (
    <article className={`rounded-2xl border bg-white shadow-card ${confirmedAt ? "border-slate-200" : "border-amber-300"}`}>
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {tag}
            <h3 className="text-[15px] font-bold text-slate-900">{title}</h3>
          </div>
          <p className="mt-1 text-[13px] text-slate-700">{people}</p>
          {reason && <p className="mt-1 break-words text-[13px] text-slate-600">Lý do: {reason}</p>}
        </div>
        <Badge tone={confirmedAt ? "success" : "warning"} dot className="whitespace-nowrap">{confirmedAt ? "Đã hoàn tiền" : "Chờ chuyển"}</Badge>
      </header>
      <div className="grid gap-5 p-5 @3xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,20rem)]">
        <div>
          <p className="text-xs font-medium text-slate-600">Số tiền hoàn</p>
          <p className="mt-0.5 text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{formatVnd(row.refundAmount)}</p>
          <dl className="mt-3 space-y-1.5 text-[13px]">
            {facts.map(([label, value]) => (
              <div key={label} className="flex gap-2">
                <dt className="text-slate-600">{label}</dt>
                <dd className="font-semibold text-slate-900 tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </div>
        {!confirmedAt && (
          <QrPreview
            src={qr}
            title={`VietQR ${title}`}
            note={`${formatVnd(row.refundAmount)} · ${row.studentBankName || ""} ${row.studentAccountNumber || ""} · ${row.studentAccountName || ""}`}
            missingText="Học viên chưa lưu QR"
          />
        )}
        <div className={confirmedAt ? "@3xl:col-span-2" : ""}>
          <p className="text-xs font-medium text-slate-600">Tài khoản học viên</p>
          {hasAccount ? (
            <>
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 tabular-nums">
                {row.studentAccountNumber}
                <CopyButton value={row.studentAccountNumber} label="số tài khoản" />
              </p>
              <p className="mt-0.5 break-words text-[13px] text-slate-700">{row.studentBankName} · {row.studentAccountName}</p>
            </>
          ) : (
            <p className="mt-1 text-[13px] leading-5 text-amber-800">Học viên chưa lưu số tài khoản. Hãy nhắn học viên bổ sung trước khi chuyển.</p>
          )}
          <div className="mt-4">
            {confirmedAt ? (
              <PaidProof at={confirmedAt} proofUrl={row.refundProofUrl} />
            ) : (
              <ProofUploader itemKey={itemKey} amount={row.refundAmount} proofs={proofs} busyKey={busyKey} onConfirm={(key, url) => onConfirm(key, row, url)} />
            )}
          </div>
        </div>
      </div>
    </article>
  );
}

export function BookingRefunds({ rows, page, onPage, proofs, busyKey, onConfirm }) {
  const paged = paginateItems(waitingFirst(rows, "adminConfirmedAt"), page, PAGE_SIZE);
  return (
    <div className="space-y-4">
      <p className="max-w-4xl text-[13px] leading-5 text-slate-700">
        Gia sư hủy: hoàn 100%. Học viên hủy trước 24 giờ: hoàn 100%, từ 12 đến 24 giờ: hoàn 50%, trong vòng 12 giờ: hoàn 20%.
      </p>
      {rows.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty icon={RotateCcw} title="Chưa có yêu cầu hoàn tiền hủy buổi" description="Khi một buổi đã thanh toán bị hủy, khoản cần hoàn sẽ hiện ở đây." />
        </div>
      )}
      {paged.items.map((row) => {
        const byTutor = row.cancelledByRole === "Tutor";
        return (
          <RefundCard
            key={row.refundId}
            row={row}
            itemKey={`refund-${row.refundId}`}
            tag={<Badge tone={byTutor ? "warning" : "neutral"}>{byTutor ? "Gia sư hủy / từ chối" : "Học viên / Phụ huynh hủy"}</Badge>}
            title={`Buổi học #${row.bookingId} · ${row.subjectName || "Môn học"}`}
            people={`Học viên ${row.studentName} · Gia sư ${row.tutorName}`}
            reason={row.reason}
            facts={[
              ["Học viên đã trả", formatVnd(row.paidAmount)],
              ["Tỉ lệ hoàn", `${row.refundPercent}%`],
            ]}
            confirmedAt={row.adminConfirmedAt}
            qrLabel={`HOAN ${row.bookingId}`}
            proofs={proofs}
            busyKey={busyKey}
            onConfirm={onConfirm}
          />
        );
      })}
      <Pagination page={paged.page} totalItems={rows.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="khoản hoàn tiền" />
    </div>
  );
}

export function SosRefunds({ rows, page, onPage, proofs, busyKey, onConfirm }) {
  const paged = paginateItems(waitingFirst(rows, "refundConfirmedAt"), page, PAGE_SIZE);
  return (
    <div className="space-y-4">
      <p className="max-w-4xl text-[13px] leading-5 text-slate-700">
        Hoàn 100% phí SOS khi quá 30 phút không có gia sư nhận cứu viện, hoặc học viên chủ động hủy trước khi có gia sư nhận.
      </p>
      {rows.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty icon={Siren} title="Chưa có yêu cầu hoàn tiền SOS" description="Ca cứu viện đã trả phí mà không có gia sư nhận sẽ hiện ở đây." />
        </div>
      )}
      {paged.items.map((row) => (
        <RefundCard
          key={row.requestId}
          row={row}
          itemKey={`sos-req-${row.requestId}`}
          tag={<Badge tone="danger">{row.cancelType}</Badge>}
          title={`Yêu cầu SOS #${row.requestId} · ${row.subjectName || "Môn học"}`}
          people={`Học viên ${row.studentName}`}
          facts={[
            ["Tỉ lệ hoàn", "100% phí SOS"],
            ...(row.createdAt ? [["Gửi lúc", formatDateTimeVN(row.createdAt)]] : []),
          ]}
          confirmedAt={row.refundConfirmedAt}
          qrLabel={`HOAN SOS ${row.requestId}`}
          proofs={proofs}
          busyKey={busyKey}
          onConfirm={onConfirm}
        />
      ))}
      <Pagination page={paged.page} totalItems={rows.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="khoản hoàn SOS" />
    </div>
  );
}
