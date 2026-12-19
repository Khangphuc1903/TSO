import { Calendar, CheckCircle2, Clock, CreditCard, Flag, MapPin, MessageCircle, ShieldCheck, Video, Wallet } from "lucide-react";
import { useState } from "react";
import { createTutorReview } from "../api/study";
import ReportModal from "./ReportModal";
import {
  ATTENDANCE_OPTIONS,
  PERFORMANCE_OPTIONS,
  getAttendanceMeta,
  getPerformanceMeta,
} from "../utils/learningReportLabels";

const STATUS = {
  AwaitingTutor: {
    label: "Chờ gia sư xác nhận",
    className: "bg-amber-50 text-amber-800 border border-amber-200",
    bar: "bg-amber-400",
  },
  Pending: {
    label: "Chờ xác nhận",
    className: "bg-amber-50 text-amber-800 border border-amber-200",
    bar: "bg-amber-400",
  },
  Confirmed: {
    label: "Đã xác nhận",
    className: "bg-emerald-50 text-emerald-700 border border-emerald-200",
    bar: "bg-emerald-500",
  },
  Rejected: {
    label: "Từ chối",
    className: "bg-rose-50 text-rose-700 border border-rose-200",
    bar: "bg-rose-400",
  },
  Cancelled: {
    label: "Đã hủy",
    className: "bg-slate-100 text-slate-600 border border-slate-200",
    bar: "bg-slate-300",
  },
  Excused: {
    label: "Đã duyệt nghỉ",
    className: "bg-violet-50 text-violet-700 border border-violet-200",
    bar: "bg-violet-400",
  },
  Completed: {
    label: "Hoàn thành",
    className: "bg-sky-50 text-sky-700 border border-sky-200",
    bar: "bg-sky-500",
  },
};

export default function BookingLessonCard({
  booking,
  counterpartName,
  onChat,
  actions,
  canWriteReport = false,
  onSaveReport,
  onReviewed,
}) {
  const [reportStudentOpen, setReportStudentOpen] = useState(false);
  let status = STATUS[booking.status] || {
    label: booking.status,
    className: "bg-slate-100 text-slate-600 border border-slate-200",
    bar: "bg-slate-300",
  };

  if (booking.status === "Pending") {
    if (booking.paymentStatus === "Success") {
      status = {
        label: "Chờ gia sư duyệt",
        className: "bg-amber-50 text-amber-800 border border-amber-200",
        bar: "bg-amber-400",
      };
    } else if (booking.isCustomRequest) {
      status = {
        label: "Gia sư đã duyệt · Chờ thanh toán",
        className: "bg-emerald-50 text-emerald-700 border border-emerald-200",
        bar: "bg-emerald-500",
      };
    } else {
      status = {
        label: "Lịch có sẵn · Chờ thanh toán",
        className: "bg-orange-50 text-orange-700 border border-orange-200",
        bar: "bg-orange-400",
      };
    }
  }

  const isAbsence =
    booking.absenceRequestStatus === "Pending" ||
    booking.absenceRequestStatus === "Approved" ||
    booking.status === "Excused";

  const paid = booking.paymentStatus === "Success";
  const unpaid = (booking.paymentStatus === "Unpaid" || booking.paymentStatus === "Pending") &&
    booking.status !== "Cancelled" &&
    booking.status !== "Rejected";
  const refunded = booking.paymentStatus === "Refunded" || booking.paymentStatus === "PartiallyRefunded";

  return (
    <article
      className={`relative rounded-2xl border shadow-xs transition-all overflow-hidden ${
        isAbsence
          ? "bg-slate-50/70 border-slate-200/70 opacity-60 saturate-50 hover:opacity-85"
          : "bg-white border-slate-200/80 hover:shadow-lg hover:border-brand-200/80"
      }`}
    >
      <div className={`absolute inset-y-0 left-0 w-1.5 ${isAbsence ? "bg-slate-300" : status.bar}`} />
      <div className="p-5 pl-6">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 mb-1">
              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-brand-50 text-brand-700 border border-brand-100 text-[11px] font-bold">
                {booking.teachingMode || "Buổi học"}
              </span>
              {booking.isCustomRequest && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200">
                  Theo yêu cầu
                </span>
              )}
              {booking.isToday && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-md bg-rose-50 text-rose-600 border border-rose-200">
                  Hôm nay
                </span>
              )}
            </div>
            <h3 className="font-bold text-base text-slate-900 truncate">{booking.subjectName || "Buổi học kèm"}</h3>
            <p className="text-sm text-slate-500 mt-0.5">
              {canWriteReport ? "Học viên: " : "Gia sư: "}
              <span className="font-medium text-slate-700">{counterpartName || "—"}</span>
            </p>
          </div>

          <div className="flex flex-col items-end gap-1.5 shrink-0">
            <span className={`text-xs font-semibold px-3 py-1 rounded-full whitespace-nowrap ${status.className}`}>
              {status.label}
            </span>
          </div>
        </div>

        <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5 text-sm text-slate-600 mb-4 rounded-xl bg-slate-50/80 border border-slate-100 p-3">
          <p className="flex items-center gap-2 font-medium text-slate-700">
            <Calendar size={15} className="text-brand-600 shrink-0" />
            <span>{booking.scheduledDate}</span>
          </p>
          <p className="flex items-center gap-2 font-medium text-slate-700">
            <Clock size={15} className="text-brand-600 shrink-0" />
            <span>{booking.startTime} – {booking.endTime}</span>
          </p>
          {booking.price != null && (
            <p className="flex items-center gap-2 font-bold text-slate-900">
              <Wallet size={15} className="text-brand-600 shrink-0" />
              <span>{Number(booking.price).toLocaleString("vi-VN")} ₫</span>
            </p>
          )}
          {booking.location && (
            <p className="flex items-center gap-2 sm:col-span-2 lg:col-span-3 text-xs text-slate-600 pt-1 border-t border-slate-200/60">
              <MapPin size={14} className="text-brand-600 shrink-0" />
              <span className="truncate">{booking.location}</span>
            </p>
          )}
          {booking.meetingUrl && (booking.status === "Confirmed" || booking.status === "Completed") && (
            <p className="flex items-center gap-2 sm:col-span-2 lg:col-span-3 text-xs pt-1 border-t border-slate-200/60">
              <Video size={14} className="text-sky-600 shrink-0" />
              <a
                href={booking.meetingUrl}
                target="_blank"
                rel="noreferrer"
                className="font-semibold text-sky-700 hover:text-sky-800 hover:underline truncate"
              >
                {booking.meetingUrl}
              </a>
            </p>
          )}
        </div>

        {/* Giao dịch & trạng thái xác nhận */}
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {paid && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
                <ShieldCheck size={13} />
                {booking.status === "Completed" ? "Đã thanh toán · Đã giải ngân" : "Đã thanh toán · Ký quỹ an toàn"}
              </span>
            )}
            {unpaid && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-700 border border-amber-200 font-semibold">
                <CreditCard size={13} />
                Chờ thanh toán PayOS
              </span>
            )}
            {refunded && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-700 border border-purple-200 font-semibold">
                <Wallet size={13} />
                {booking.paymentStatus === "Refunded" ? "Đã hoàn tiền 100%" : "Đã hoàn một phần"}
              </span>
            )}
          </div>

          {booking.status === "Confirmed" && (
            <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${booking.tutorCompleted ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-50 text-slate-500 border-slate-200"}`}>
                <CheckCircle2 size={12} /> Gia sư {booking.tutorCompleted ? "đã xong" : "chưa xong"}
              </span>
              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border ${booking.studentCompleted ? "bg-emerald-50 text-emerald-700 border-emerald-200" : "bg-slate-50 text-slate-500 border-slate-200"}`}>
                <CheckCircle2 size={12} /> Học viên {booking.studentCompleted ? "đã xong" : "chưa xong"}
              </span>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-slate-100">
          {onChat && (
            <button
              type="button"
              onClick={onChat}
              className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:text-brand-700 hover:border-brand-300 hover:bg-brand-50/60 transition-colors cursor-pointer"
            >
              <MessageCircle size={14} />
              Nhắn tin
            </button>
          )}
          {actions}
          {canWriteReport && (
            <button
              type="button"
              onClick={() => setReportStudentOpen(true)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 text-xs font-medium text-slate-500 hover:text-red-600 hover:border-red-200 hover:bg-red-50/50 transition-colors ml-auto cursor-pointer"
              title="Báo cáo học viên vi phạm (kèm lý do & bằng chứng)"
            >
              <Flag size={13} />
              Báo cáo học viên
            </button>
          )}
        </div>
        {booking.status === "Completed" && (
          <LessonReview booking={booking} isTutor={canWriteReport} onReviewed={onReviewed} />
        )}
        {(booking.status === "Completed" || booking.status === "Confirmed") && (
          <LessonReportPanel booking={booking} canWrite={canWriteReport} onSave={onSaveReport} />
        )}
      </div>

      {/* Modal Báo cáo học viên */}
      <ReportModal
        isOpen={reportStudentOpen}
        onClose={() => setReportStudentOpen(false)}
        targetType="Student"
        targetId={booking.studentId}
        targetName={`Học viên ${counterpartName || `#${booking.studentId}`}`}
        subInfo={`Buổi học môn ${booking.subjectName} (${booking.scheduledDate})`}
      />
    </article>
  );
}

function LessonReview({ booking, isTutor, onReviewed }) {
  const [rating, setRating] = useState(booking.reviewRating || 5);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);
  const [reportReviewOpen, setReportReviewOpen] = useState(false);

  if (booking.hasReview || sent) {
    const stars = booking.reviewRating || rating;
    return (
      <div className="mt-4 rounded-xl border border-amber-100 bg-amber-50/70 p-4">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-amber-800">Đánh giá buổi học</p>
          {isTutor && (
            <button
              type="button"
              onClick={() => setReportReviewOpen(true)}
              className="text-[11px] font-semibold text-red-600 hover:text-red-700 flex items-center gap-1 hover:underline"
              title="Báo cáo đánh giá sai sự thật cho Admin xóa"
            >
              <Flag size={11} />
              Báo cáo đánh giá sai sự thật
            </button>
          )}
        </div>
        <p className="mt-1 text-amber-500">{ "★".repeat(stars) }{ "☆".repeat(Math.max(0, 5 - stars)) }</p>
        {(booking.reviewComment || comment) && <p className="mt-1 text-sm text-slate-700">{booking.reviewComment || comment}</p>}

        {/* Modal Báo cáo đánh giá sai sự thật */}
        <ReportModal
          isOpen={reportReviewOpen}
          onClose={() => setReportReviewOpen(false)}
          targetType="Review"
          targetId={booking.reviewId || booking.bookingId}
          targetName={`Đánh giá của học viên (${booking.subjectName})`}
          subInfo={booking.reviewComment || comment || `${stars} sao`}
        />
      </div>
    );
  }

  if (isTutor) {
    return (
      <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
        Học sinh chưa đánh giá buổi học này.
      </p>
    );
  }

  return (
    <form
      className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError("");
        try {
          await createTutorReview(booking.tutorId, { bookingId: booking.bookingId, rating, comment });
          setSent(true);
          onReviewed?.();
        } catch (err) {
          setError(err.response?.data?.message || "Không gửi được đánh giá.");
        } finally {
          setBusy(false);
        }
      }}
    >
      <p className="text-sm font-semibold text-slate-900">Đánh giá gia sư</p>
      <p className="mt-1 text-xs text-slate-500">Buổi đã hoàn thành. Chọn số sao và viết nhận xét.</p>
      <div className="mt-2 flex gap-1">
        {[1, 2, 3, 4, 5].map((star) => (
          <button key={star} type="button" onClick={() => setRating(star)} className={`text-2xl leading-none ${star <= rating ? "text-amber-500" : "text-slate-300"}`}>★</button>
        ))}
      </div>
      <textarea value={comment} onChange={(e) => setComment(e.target.value)} rows={3} placeholder="Buổi học thế nào, gia sư giải bài có rõ không?" className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <button type="submit" disabled={busy} className="mt-2 h-9 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white disabled:opacity-60">
        {busy ? "Đang gửi" : "Gửi đánh giá"}
      </button>
    </form>
  );
}

function LessonReportPanel({ booking, canWrite, onSave }) {
  const [attendanceStatus, setAttendanceStatus] = useState(booking.lessonAttendanceStatus || "Present");
  const [performanceLevel, setPerformanceLevel] = useState(booking.lessonPerformanceLevel || "Good");
  const [content, setContent] = useState(booking.lessonReport || "");
  const [homework, setHomework] = useState(booking.lessonHomework || "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const attendanceMeta = getAttendanceMeta(booking.lessonAttendanceStatus);
  const performanceMeta = getPerformanceMeta(booking.lessonPerformanceLevel);

  if (!canWrite) {
    return (
      <div className="mt-4 rounded-xl border border-brand-100 bg-brand-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-brand-700">Báo cáo học tập & điểm danh từ gia sư</p>
          {booking.lessonReport && (
            <div className="flex flex-wrap items-center gap-1.5">
              <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${attendanceMeta.badgeClass}`}>
                {attendanceMeta.label}
              </span>
              <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${performanceMeta.badgeClass}`}>
                {performanceMeta.label}
              </span>
            </div>
          )}
        </div>
        {booking.lessonReport ? (
          <>
            <p className="mt-2 text-sm text-slate-700 whitespace-pre-wrap">{booking.lessonReport}</p>
            {booking.lessonHomework && (
              <p className="mt-2 text-sm text-slate-600">
                <span className="font-medium">Bài về nhà: </span>
                {booking.lessonHomework}
              </p>
            )}
            {booking.lessonReportAt && (
              <p className="mt-2 text-[11px] text-slate-400">Gửi lúc {booking.lessonReportAt}</p>
            )}
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-500">Gia sư chưa gửi báo cáo & điểm danh. Khi có nhận xét, nội dung buổi học và bài về nhà sẽ hiển thị tại đây.</p>
        )}
      </div>
    );
  }

  return (
    <form
      className="mt-4 rounded-xl border border-slate-200 p-4 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!onSave) return;
        setSaving(true);
        setError("");
        try {
          await onSave({ attendanceStatus, performanceLevel, content, homework });
        } catch (err) {
          setError(err.response?.data?.message || "Không gửi được báo cáo.");
        } finally {
          setSaving(false);
        }
      }}
    >
      <p className="text-xs font-semibold text-slate-700">Báo cáo học tập & điểm danh</p>
      <div className="grid sm:grid-cols-2 gap-2.5">
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Điểm danh</label>
          <select
            value={attendanceStatus}
            onChange={(e) => setAttendanceStatus(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
          >
            {ATTENDANCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className="block text-[11px] font-semibold text-slate-500 mb-1">Đánh giá buổi học</label>
          <select
            value={performanceLevel}
            onChange={(e) => setPerformanceLevel(e.target.value)}
            className="w-full h-9 rounded-lg border border-slate-200 bg-white px-2.5 text-sm"
          >
            {PERFORMANCE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>{opt.label}</option>
            ))}
          </select>
        </div>
      </div>
      <textarea
        required
        minLength={10}
        rows={3}
        value={content}
        onChange={(e) => setContent(e.target.value)}
        placeholder="Hôm nay con đã học gì, làm bài tập thế nào, điểm cần cải thiện..."
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
      />
      <input
        value={homework}
        onChange={(e) => setHomework(e.target.value)}
        placeholder="Bài về nhà (không bắt buộc)"
        className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
      />
      {error && <p className="text-xs text-red-600">{error}</p>}
      <button
        type="submit"
        disabled={saving}
        className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium disabled:opacity-60"
      >
        {saving ? "Đang lưu..." : booking.lessonReport ? "Cập nhật báo cáo" : "Gửi báo cáo"}
      </button>
    </form>
  );
}
