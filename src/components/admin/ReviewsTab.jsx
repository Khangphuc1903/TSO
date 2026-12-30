import { useState } from "react";
import { CornerDownRight, EyeOff, Flag, RotateCcw, Star, Trash2 } from "lucide-react";
import { formatDateVN } from "../../utils/format";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import Pagination, { paginateItems } from "../ui/Pagination";
import Skeleton from "../ui/Skeleton";
import { AdminButton, AdminEmpty, EmailText, InitialsAvatar, LoadError, RowsSkeleton, SearchField, SegmentedControl } from "./AdminUi";
import EvidenceView from "./EvidenceView";
import { DELETE_REVIEW_REASONS, REPORT_REASONS } from "./adminLabels";

const PAGE_SIZE = 10;
/** Backend trả tối đa 200 đánh giá mới nhất cho mỗi bộ lọc. */
const SERVER_LIMIT = 200;

function Stars({ value }) {
  return (
    <span role="img" aria-label={`${value} trên 5 sao`} className="inline-flex items-center gap-0.5">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} size={15} aria-hidden="true" className={n <= value ? "fill-star text-star" : "fill-slate-200 text-slate-300"} />
      ))}
    </span>
  );
}

function Stat({ label, value, tone }) {
  return (
    <div className="bg-white p-4">
      <dt className="text-xs font-medium text-slate-600">{label}</dt>
      <dd className={`mt-1 text-2xl font-bold tabular-nums ${tone}`}>{value ?? <Skeleton className="h-8 w-12" />}</dd>
    </div>
  );
}

function DeleteReviewModal({ review, busy, onClose, onConfirm }) {
  const [reason, setReason] = useState(DELETE_REVIEW_REASONS[0].value);
  return (
    <Modal
      open
      onClose={onClose}
      title="Xóa đánh giá khỏi hồ sơ gia sư"
      description="Đánh giá sẽ bị ẩn và điểm trung bình của gia sư được tính lại. Bạn có thể khôi phục sau."
      footer={
        <>
          <AdminButton tone="neutral" onClick={onClose} disabled={busy}>Hủy</AdminButton>
          <AdminButton tone="danger" loading={busy} onClick={() => onConfirm(review, reason)} icon={<Trash2 size={15} aria-hidden="true" />}>
            Xác nhận xóa đánh giá
          </AdminButton>
        </>
      }
    >
      <div className="rounded-xl bg-slate-50 p-4 text-[13px] leading-5 text-slate-700">
        <p>
          <strong className="text-slate-900">{review.studentName}</strong> đánh giá gia sư <strong className="text-slate-900">{review.tutorName}</strong>
        </p>
        <div className="mt-2"><Stars value={review.rating} /></div>
        <p className="mt-1.5 break-words text-slate-800">{review.comment ? `“${review.comment}”` : "Không có nhận xét văn bản"}</p>
      </div>
      <label className="mt-4 block text-[13px] font-semibold text-slate-900">
        Lý do xóa
        <select value={reason} onChange={(e) => setReason(e.target.value)} className="input mt-1.5 font-medium">
          {DELETE_REVIEW_REASONS.map((item) => (
            <option key={item.value} value={item.value}>{item.label}</option>
          ))}
        </select>
      </label>
    </Modal>
  );
}

function Complaint({ review }) {
  if (!(review.reportCount > 0)) return <span className="text-xs text-slate-600">Không có</span>;
  return (
    <div className="max-w-44">
      <Badge tone="danger" className="whitespace-nowrap">
        <Flag size={11} aria-hidden="true" /> {review.reportCount} khiếu nại
      </Badge>
      {review.latestReportReason && (
        <p className="mt-1 text-xs font-medium text-slate-700">{REPORT_REASONS[review.latestReportReason] || review.latestReportReason}</p>
      )}
      <EvidenceView evidence={review.latestReportEvidence} title={`Bằng chứng khiếu nại đánh giá #${review.reviewId}`} compact />
    </div>
  );
}

/**
 * `base` là danh sách chưa lọc theo số sao: từ đó đếm được số đánh giá của từng mức sao.
 * `rated` là danh sách khi đã chọn một mức sao, vì máy chủ chỉ trả tối đa 200 dòng mỗi lần.
 */
export default function ReviewsTab({ base, rated, tutors, filters, onFilters, onSearch, page, onPage, busyKey, onDelete, onRestore }) {
  const [deleting, setDeleting] = useState(null);
  const source = filters.rating === "all" ? base : rated;
  const rows = source.data || [];
  const paged = paginateItems(rows, page, PAGE_SIZE);
  const busy = Boolean(busyKey);
  const starCount = (star) => base.data?.filter((r) => r.rating === star).length;
  const tally = (test) => source.data?.filter(test).length;
  const filtered = filters.search || filters.q || filters.status !== "all" || filters.rating !== "all" || filters.tutor !== "all" || filters.onlyReported;

  const confirmDelete = async (review, reason) => {
    if (await onDelete(review, reason)) setDeleting(null);
  };

  return (
    <div className="space-y-5">
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-slate-200 bg-slate-200 shadow-card @3xl:grid-cols-4">
        <Stat label="Tổng đánh giá" value={tally(() => true)} tone="text-slate-900" />
        <Stat label="Đang hiển thị" value={tally((r) => !r.isHidden)} tone="text-emerald-700" />
        <Stat label="Đã xóa / ẩn" value={tally((r) => r.isHidden)} tone="text-red-700" />
        <Stat label="Có khiếu nại từ gia sư" value={tally((r) => r.reportCount > 0)} tone="text-amber-700" />
      </dl>

      <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
        <form
          className="flex flex-wrap items-center gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            onSearch(filters.q);
          }}
        >
          <SearchField
            value={filters.q}
            onChange={(q) => (q ? onFilters({ q }) : onSearch(""))}
            placeholder="Tìm nội dung, tên gia sư, học viên"
            className="w-full @2xl:w-auto @2xl:min-w-64 @2xl:flex-1"
          />
          <select value={filters.tutor} onChange={(e) => onFilters({ tutor: e.target.value })} aria-label="Lọc theo gia sư" className="input h-10 w-full py-0 font-medium @lg:w-auto @lg:max-w-56">
            <option value="all">Tất cả gia sư</option>
            {tutors.map((tutor) => (
              <option key={tutor.id} value={tutor.id}>{tutor.name}</option>
            ))}
          </select>
          <select value={filters.status} onChange={(e) => onFilters({ status: e.target.value })} aria-label="Lọc theo trạng thái" className="input h-10 w-full py-0 font-medium @lg:w-auto">
            <option value="all">Mọi trạng thái</option>
            <option value="visible">Đang hiển thị</option>
            <option value="hidden">Đã ẩn / Đã xóa</option>
          </select>
          <AdminButton type="submit">Tìm</AdminButton>
          {filtered && (
            <AdminButton tone="neutral" onClick={() => onFilters({ q: "", search: "", status: "all", rating: "all", tutor: "all", onlyReported: false })}>
              Đặt lại
            </AdminButton>
          )}
        </form>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SegmentedControl
            label="Lọc theo số sao"
            value={filters.rating}
            onChange={(rating) => onFilters({ rating })}
            options={[
              { value: "all", label: "Mọi mức sao" },
              ...[5, 4, 3, 2, 1].map((star) => ({ value: String(star), label: `${star} ★`, count: starCount(star) })),
            ]}
          />
          <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] font-medium text-slate-700">
            <input type="checkbox" checked={filters.onlyReported} onChange={(e) => onFilters({ onlyReported: e.target.checked })} className="h-4 w-4 accent-brand-700" />
            Chỉ xem đánh giá bị gia sư khiếu nại
          </label>
        </div>
      </div>

      {source.error && <LoadError message={source.error} onRetry={source.reload} stale={Boolean(source.data)} />}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card" aria-label="Danh sách đánh giá">
        {source.loading ? (
          <RowsSkeleton rows={6} />
        ) : rows.length === 0 ? (
          !source.error && <AdminEmpty icon={Star} title="Không có đánh giá nào phù hợp" description="Thử bỏ bớt bộ lọc hoặc tìm bằng từ khóa khác." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {paged.items.map((review) => (
              <li
                key={review.reviewId}
                className={`relative grid gap-x-6 gap-y-3 px-5 py-4 @4xl:grid-cols-[13rem_minmax(0,1fr)_11rem_7.5rem] ${
                  review.reportCount > 0 ? "bg-amber-50/70" : "hover:bg-slate-50/70"
                }`}
              >
                {review.reportCount > 0 && <span aria-hidden="true" className="absolute inset-y-0 left-0 w-1 bg-amber-500" />}
                <div className="min-w-0">
                  <button
                    type="button"
                    onClick={() => onFilters({ tutor: String(review.tutorId) })}
                    title="Chỉ xem đánh giá của gia sư này"
                    className="group flex max-w-full cursor-pointer items-center gap-2.5 rounded-lg text-left focus-ring"
                  >
                    <InitialsAvatar name={review.tutorName} size="sm" />
                    <span className="min-w-0">
                      <span className="block truncate text-[13px] font-semibold text-slate-900 group-hover:text-brand-700 group-hover:underline">{review.tutorName}</span>
                      <span className="block truncate text-xs text-slate-600">{review.tutorEmail}</span>
                    </span>
                  </button>
                </div>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <Stars value={review.rating} />
                    <span className="text-xs text-slate-600 tabular-nums">#{review.reviewId} · {formatDateVN(review.createdAt)}</span>
                    <Badge tone={review.isHidden ? "danger" : "success"} dot>{review.isHidden ? "Đã ẩn" : "Hiển thị"}</Badge>
                  </div>
                  <p className={`mt-1.5 break-words text-[13px] leading-5 ${review.isHidden ? "text-slate-600" : "text-slate-800"}`}>
                    {review.comment || "Không có nhận xét văn bản"}
                  </p>
                  <p className="mt-1 text-xs text-slate-600">
                    Học viên {review.studentName}
                    {review.studentEmail && <> · <EmailText value={review.studentEmail} /></>}
                  </p>
                  {review.tutorReply && (
                    <p className="mt-2 flex gap-1.5 rounded-lg bg-brand-50 px-2.5 py-2 text-xs leading-5 text-brand-800">
                      <CornerDownRight size={13} aria-hidden="true" className="mt-1 shrink-0" />
                      <span className="min-w-0 break-words"><strong>Gia sư trả lời:</strong> {review.tutorReply}</span>
                    </p>
                  )}
                </div>

                <div className={review.reportCount > 0 ? "" : "hidden @4xl:block"}><Complaint review={review} /></div>

                <div className="@4xl:text-right">
                  {review.isHidden ? (
                    <AdminButton
                      tone="neutral"
                      size="sm"
                      disabled={busy}
                      loading={busyKey === `review-restore-${review.reviewId}`}
                      onClick={() => onRestore(review)}
                      icon={<RotateCcw size={14} aria-hidden="true" />}
                    >
                      Khôi phục
                    </AdminButton>
                  ) : (
                    <AdminButton tone="dangerOutline" size="sm" disabled={busy} onClick={() => setDeleting(review)} icon={<EyeOff size={14} aria-hidden="true" />}>
                      Xóa / ẩn
                    </AdminButton>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {rows.length >= SERVER_LIMIT && (
        <p className="text-xs text-slate-600">Chỉ hiện {SERVER_LIMIT} đánh giá mới nhất của bộ lọc này. Chọn gia sư hoặc số sao để xem phần còn lại.</p>
      )}
      <Pagination page={paged.page} totalItems={rows.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="đánh giá" />

      {deleting && <DeleteReviewModal review={deleting} busy={busy} onClose={() => setDeleting(null)} onConfirm={confirmDelete} />}
    </div>
  );
}
