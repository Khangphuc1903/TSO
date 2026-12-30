import { BadgePercent, CalendarDays, CreditCard, HandCoins, ReceiptText } from "lucide-react";
import { formatVnd } from "../../utils/format";
import Pagination, { paginateItems } from "../ui/Pagination";
import Skeleton from "../ui/Skeleton";
import { AdminEmpty, CopyButton, InitialsAvatar, LoadError, Panel, RowsSkeleton } from "./AdminUi";
import { DataCell, DataRow, DataTable } from "./DataTable";
import { formatPercent, percentOf } from "./adminHelpers";

const PAGE_SIZE = 10;

function Kpi({ icon: Icon, look, label, value, detail }) {
  return (
    <article className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
      <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${look}`}>
        <Icon size={19} aria-hidden="true" />
      </span>
      <h2 className="mt-4 text-[13px] font-medium text-slate-600">{label}</h2>
      <p className="mt-1 text-[26px] font-bold leading-8 tracking-tight text-slate-900 tabular-nums">{value}</p>
      <p className="mt-1.5 text-xs leading-5 text-slate-600">{detail}</p>
    </article>
  );
}

/** Mỗi đồng học viên trả đi về đâu: gia sư, web hay hoàn lại. */
function SplitBar({ revenue }) {
  const parts = [
    { label: "Gia sư nhận", value: revenue.tutorShare, look: "bg-brand-700" },
    { label: "Web nhận", value: revenue.platformFee, look: "bg-[#2563A8]" },
    { label: "Đã hoàn học viên", value: revenue.refunded, look: "bg-amber-500" },
  ].map((part) => ({ ...part, percent: percentOf(part.value, revenue.gross) ?? 0 }));
  return (
    <Panel title="Doanh số được chia như thế nào" description="Trừ tiền hoàn trước, phần còn lại chia 80% cho gia sư và 20% cho web.">
      <div className="px-5 pb-5">
        <div aria-hidden="true" className="flex h-4 gap-0.5 overflow-hidden rounded-full bg-slate-100">
          {parts.map((part) => part.percent > 0 && <span key={part.label} className={part.look} style={{ width: `${part.percent}%` }} />)}
        </div>
        <dl className="mt-4 grid gap-3 @lg:grid-cols-3">
          {parts.map((part) => (
            <div key={part.label}>
              <dt className="flex items-center gap-1.5 text-xs text-slate-600">
                <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-[3px] ${part.look}`} />
                {part.label} · {formatPercent(part.percent)}
              </dt>
              <dd className="mt-0.5 text-[15px] font-bold text-slate-900 tabular-nums">{formatVnd(part.value)}</dd>
            </div>
          ))}
        </dl>
      </div>
    </Panel>
  );
}

function BankAccount({ row }) {
  if (!row.bankName || !row.accountNumber) return <span className="text-xs text-amber-800">Chưa lưu số tài khoản</span>;
  return (
    <div className="flex items-center gap-2 text-xs text-slate-700">
      <div className="min-w-0">
        <p className="font-semibold text-slate-900">{row.accountNumber}</p>
        <p className="max-w-56 truncate" title={`${row.bankName} · ${row.accountName}`}>{row.bankName} · {row.accountName}</p>
      </div>
      <CopyButton value={row.accountNumber} label="số tài khoản" />
    </div>
  );
}

const TUTOR_HEADS = [
  { label: "Gia sư", left: true },
  { label: "Doanh số" },
  { label: "Đã hoàn" },
  { label: "Web nhận" },
  { label: "Gia sư nhận" },
  { label: "Tài khoản ngân hàng", left: true },
];

function TutorTable({ tutors, page, onPage }) {
  const paged = paginateItems(tutors, page, PAGE_SIZE);
  if (tutors.length === 0) {
    return <AdminEmpty icon={ReceiptText} title="Chưa có booking nào được thanh toán" description="Doanh số của từng gia sư sẽ hiện khi học viên trả học phí." />;
  }
  return (
    <>
      <DataTable caption="Doanh số theo gia sư" heads={TUTOR_HEADS}>
        {paged.items.map((row) => (
          <DataRow key={row.tutorId}>
            <DataCell wide>
              <div className="flex items-center gap-3">
                <InitialsAvatar name={row.tutorName} size="sm" />
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">{row.tutorName}</p>
                  <p className="text-xs text-slate-600">{row.bookings} buổi</p>
                </div>
              </div>
            </DataCell>
            <DataCell label="Doanh số" className="text-slate-800">{formatVnd(row.gross)}</DataCell>
            <DataCell label="Đã hoàn" className="text-slate-700">{formatVnd(row.refunded)}</DataCell>
            <DataCell label="Web nhận" className="text-slate-700">{formatVnd(row.platformFee)}</DataCell>
            <DataCell label="Gia sư nhận" className="font-bold text-brand-700">{formatVnd(row.tutorShare)}</DataCell>
            <DataCell wide><BankAccount row={row} /></DataCell>
          </DataRow>
        ))}
      </DataTable>
      <Pagination page={paged.page} totalItems={tutors.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="gia sư" className="!mt-0 px-5 pb-4" />
    </>
  );
}

const MONTH_HEADS = [
  { label: "Tháng", left: true },
  { label: "Buổi" },
  { label: "Doanh số" },
  { label: "Đã hoàn" },
  { label: "Thực thu" },
  { label: "Web nhận" },
  { label: "Gia sư nhận" },
];

function MonthTable({ months }) {
  return (
    <DataTable caption="Doanh số booking theo tháng" heads={MONTH_HEADS}>
      {months.map((row) => (
        <DataRow key={row.label}>
          <DataCell as="th" scope="row" wide className="font-semibold text-slate-900">{row.label}</DataCell>
          <DataCell label="Buổi" className="text-slate-700">{row.bookings}</DataCell>
          <DataCell label="Doanh số" className="text-slate-800">{formatVnd(row.gross)}</DataCell>
          <DataCell label="Đã hoàn" className="text-slate-700">{formatVnd(row.refunded)}</DataCell>
          <DataCell label="Thực thu" className="text-slate-800">{formatVnd(row.net)}</DataCell>
          <DataCell label="Web nhận" className="text-slate-700">{formatVnd(row.platformFee)}</DataCell>
          <DataCell label="Gia sư nhận" className="font-bold text-brand-700">{formatVnd(row.tutorShare)}</DataCell>
        </DataRow>
      ))}
    </DataTable>
  );
}

export default function RevenueTab({ revenue, page, onPage }) {
  const data = revenue.data;
  return (
    <div className="space-y-6">
      {revenue.error && <LoadError message={revenue.error} onRetry={revenue.reload} stale={Boolean(data)} />}
      {revenue.loading && (
        <>
          <div role="status" aria-label="Đang tải doanh số" className="grid gap-4 @2xl:grid-cols-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
                <Skeleton className="h-10 w-10" />
                <Skeleton className="mt-4 h-3.5 w-1/2" />
                <Skeleton className="mt-2.5 h-7 w-3/4" />
              </div>
            ))}
          </div>
          <Panel><RowsSkeleton rows={6} /></Panel>
        </>
      )}
      {data && (
        <>
          <div className="grid gap-4 @2xl:grid-cols-3">
            <Kpi
              icon={CreditCard}
              look="bg-sky-50 text-sky-700"
              label="Doanh số booking"
              value={formatVnd(data.gross)}
              detail={`${data.bookingCount || 0} buổi đã thanh toán`}
            />
            <Kpi
              icon={BadgePercent}
              look="bg-violet-50 text-violet-700"
              label="Web thực nhận · 20%"
              value={formatVnd(data.platformFee)}
              detail={`Sau khi trừ ${formatVnd(data.refunded)} hoàn tiền`}
            />
            <Kpi
              icon={HandCoins}
              look="bg-brand-50 text-brand-700"
              label="Gia sư thực nhận · 80%"
              value={formatVnd(data.tutorShare)}
              detail="Tổng phần của gia sư trên các buổi đã thanh toán"
            />
          </div>
          <SplitBar revenue={data} />
          <Panel title="Theo gia sư" description="Phần gia sư nhận là số còn lại sau khi trừ tiền hoàn và 20% của web." className="overflow-hidden">
            <TutorTable tutors={data.tutors || []} page={page} onPage={onPage} />
          </Panel>
          <Panel title="Theo tháng" description="Tháng mới nhất ở trên cùng." className="overflow-hidden">
            {data.months?.length > 0 ? <MonthTable months={data.months} /> : <AdminEmpty icon={CalendarDays} title="Chưa có tháng nào phát sinh doanh số" />}
          </Panel>
        </>
      )}
    </div>
  );
}
