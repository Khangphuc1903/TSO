import { useState } from "react";
import { ArrowRight, Flag, ShieldAlert, TriangleAlert } from "lucide-react";
import { formatDateTimeVN } from "../../utils/format";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import Pagination, { paginateItems } from "../ui/Pagination";
import { AdminButton, AdminEmpty, CardsSkeleton, EmailText, InitialsAvatar, LoadError, SegmentedControl } from "./AdminUi";
import EvidenceView from "./EvidenceView";
import { MAX_WARNINGS, REPORT_ENTITY_META, REPORT_REASONS, ROLE_META, isUrgentReason } from "./adminLabels";

const PAGE_SIZE = 6;

const isStudentReport = (r) => r.entityType === "Student" || r.reportedRole === "Student";
const isTutorReport = (r) => r.entityType === "Tutor" || r.reportedRole === "Tutor";

const FILTERS = {
  all: () => true,
  Review: (r) => r.entityType === "Review",
  Student: isStudentReport,
  Tutor: isTutorReport,
};

const isLastWarning = (r) => (r.reportedWarningCount ?? 0) + 1 >= MAX_WARNINGS && r.reportedRole !== "Admin";

function warnTarget(r) {
  if (r.entityType === "Review" || isStudentReport(r)) return "học viên";
  return r.reportedRole === "Tutor" ? "gia sư" : "người dùng";
}

function Person({ heading, name, email, children }) {
  return (
    <div className="flex min-w-0 gap-3 rounded-xl bg-slate-50 p-3.5">
      <InitialsAvatar name={name} />
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-600">{heading}</p>
        <p className="break-words text-sm font-bold text-slate-900">{name}</p>
        {email && <p className="text-xs text-slate-600"><EmailText value={email} /></p>}
        {children}
      </div>
    </div>
  );
}

function ReportCard({ report, busyKey, onWarn, onDismiss }) {
  const urgent = isUrgentReason(report.reason);
  const entity = REPORT_ENTITY_META[report.entityType] || { label: "Báo cáo người dùng", tone: "neutral" };
  const banned = report.reportedStatus === "Banned";
  const warned = report.reportedWarningCount ?? 0;
  const known = Boolean(report.reportedName || report.reportedEmail);
  const role = ROLE_META[report.reportedRole]?.label || report.reportedRole;
  const busy = Boolean(busyKey);

  return (
    <article className={`relative overflow-hidden rounded-2xl border bg-white shadow-card ${urgent ? "border-red-200" : "border-slate-200"}`}>
      {urgent && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-red-600" />}
      <header className="flex flex-wrap items-center gap-2 px-5 pt-4">
        {urgent && (
          <span className="inline-flex items-center gap-1 rounded-full bg-red-600 px-2.5 text-[11px] font-bold leading-6 text-white">
            <ShieldAlert size={13} aria-hidden="true" /> Ưu tiên cao
          </span>
        )}
        <Badge tone={entity.tone}>{entity.label}</Badge>
        <span className="text-xs font-medium text-slate-600 tabular-nums">#{report.reportId}</span>
        <time className="w-full text-xs text-slate-600 @md:ml-auto @md:w-auto">{formatDateTimeVN(report.createdAt)}</time>
      </header>

      <div className="space-y-4 px-5 py-4">
        <h2 className="text-[15px] font-bold text-slate-900">{REPORT_REASONS[report.reason] || report.reason}</h2>

        <div className="grid items-stretch gap-2 @2xl:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Person heading="Người gửi báo cáo" name={report.reporterName} email={report.reporterEmail} />
          <ArrowRight size={18} aria-hidden="true" className="hidden self-center text-slate-500 @2xl:block" />
          <Person
            heading={role ? `Bị báo cáo · ${role}` : "Bị báo cáo"}
            name={report.reportedName || `${entity.label} #${report.entityId}`}
            email={report.reportedEmail}
          >
            {known && (
              <div className="mt-2 flex flex-wrap items-center gap-1.5">
                <Badge tone={warned >= MAX_WARNINGS ? "danger" : warned > 0 ? "warning" : "neutral"}>
                  Đã cảnh cáo {warned}/{MAX_WARNINGS} lần
                </Badge>
                {banned && <Badge tone="danger" dot>Đã khóa tài khoản</Badge>}
              </div>
            )}
          </Person>
        </div>

        {report.contentSnippet && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3">
            <h3 className="text-xs font-semibold text-amber-900">
              {report.entityType === "Review" ? "Đánh giá đang bị khiếu nại" : "Nội dung đang bị khiếu nại"}
            </h3>
            <p className="mt-1 break-words text-[13px] italic leading-5 text-slate-800">{report.contentSnippet}</p>
          </div>
        )}

        {report.description && (
          <div>
            <h3 className="text-xs font-semibold text-slate-700">Mô tả của người báo cáo</h3>
            <p className="mt-1 whitespace-pre-wrap break-words text-[13px] leading-5 text-slate-800">{report.description}</p>
          </div>
        )}

        {report.evidence ? (
          <div>
            <h3 className="mb-1.5 text-xs font-semibold text-slate-700">Bằng chứng</h3>
            <EvidenceView evidence={report.evidence} title={`Bằng chứng báo cáo #${report.reportId}`} />
          </div>
        ) : (
          <p className="text-xs text-slate-600">Báo cáo này không kèm bằng chứng.</p>
        )}
      </div>

      <footer className="flex flex-wrap items-center gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3">
        <AdminButton
          tone="warning"
          size="sm"
          disabled={busy || banned}
          loading={busyKey === `report-warn-${report.reportId}`}
          title="Đủ 3 lần cảnh cáo, hệ thống tự khóa tài khoản"
          onClick={() => onWarn(report)}
          icon={<TriangleAlert size={15} aria-hidden="true" />}
          className="w-full @md:w-auto"
        >
          {banned ? "Tài khoản đã khóa" : `Cảnh cáo ${warnTarget(report)} (${warned + 1}/${MAX_WARNINGS})`}
        </AdminButton>
        <AdminButton
          tone="neutral"
          size="sm"
          disabled={busy}
          loading={busyKey === `report-dismiss-${report.reportId}`}
          onClick={() => onDismiss(report)}
          className="w-full @md:ml-auto @md:w-auto"
        >
          Bác bỏ báo cáo
        </AdminButton>
      </footer>
    </article>
  );
}

export default function ReportsTab({ reports, filter, onFilter, page, onPage, busyKey, onWarn, onDismiss }) {
  const [banning, setBanning] = useState(null);
  const rows = reports.data || [];
  const count = (key) => (reports.data ? rows.filter(FILTERS[key]).length : undefined);
  // Sắp xếp ổn định: nhóm ưu tiên cao lên đầu, trong mỗi nhóm giữ thứ tự mới nhất trước của máy chủ.
  const visible = rows.filter(FILTERS[filter]).sort((a, b) => Number(isUrgentReason(b.reason)) - Number(isUrgentReason(a.reason)));
  const paged = paginateItems(visible, page, PAGE_SIZE);
  const busy = Boolean(busyKey);

  const confirmBan = async () => {
    if (await onWarn(banning)) setBanning(null);
  };

  return (
    <div className="space-y-5">
      <SegmentedControl
        label="Lọc báo cáo theo đối tượng"
        value={filter}
        onChange={onFilter}
        options={[
          { value: "all", label: "Tất cả", count: count("all") },
          { value: "Review", label: "Đánh giá", count: count("Review") },
          { value: "Student", label: "Học viên", count: count("Student") },
          { value: "Tutor", label: "Gia sư", count: count("Tutor") },
        ]}
      />
      {reports.error && <LoadError message={reports.error} onRetry={reports.reload} stale={Boolean(reports.data)} />}
      {reports.loading && <CardsSkeleton count={3} className="h-72" />}
      {reports.data && visible.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty
            icon={Flag}
            title={rows.length === 0 ? "Không có báo cáo nào đang chờ xử lý" : "Nhóm này không có báo cáo nào đang chờ"}
            description="Báo cáo mới của học viên và gia sư sẽ tự hiện ở đây."
          />
        </div>
      )}
      <div className="grid items-start gap-5 @7xl:grid-cols-2">
        {paged.items.map((report) => (
          <ReportCard
            key={report.reportId}
            report={report}
            busyKey={busyKey}
            onWarn={(r) => (isLastWarning(r) ? setBanning(r) : onWarn(r))}
            onDismiss={onDismiss}
          />
        ))}
      </div>
      <Pagination page={paged.page} totalItems={visible.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="báo cáo" />

      <Modal
        open={Boolean(banning)}
        onClose={() => setBanning(null)}
        size="sm"
        title="Lần cảnh cáo này sẽ khóa tài khoản"
        footer={
          <>
            <AdminButton tone="neutral" onClick={() => setBanning(null)} disabled={busy}>Hủy</AdminButton>
            <AdminButton tone="danger" onClick={confirmBan} loading={busy}>Cảnh cáo và khóa</AdminButton>
          </>
        }
      >
        {banning && (
          <p className="text-sm leading-6 text-slate-700">
            <strong className="text-slate-900">{banning.reportedName || "Người này"}</strong> đã có {banning.reportedWarningCount ?? 0} lần cảnh cáo.
            Thêm lần này là đủ {MAX_WARNINGS} lần, hệ thống sẽ tự khóa tài khoản và họ không đăng nhập được nữa.
          </p>
        )}
      </Modal>
    </div>
  );
}
