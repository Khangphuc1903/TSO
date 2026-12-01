import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CalendarClock,
  Sparkles,
  Calendar as CalendarIcon,
  List as ListIcon,
  ChevronDown,
  ChevronUp,
  Clock,
  Filter,
  MessageCircle,
  Flag,
} from "lucide-react";
import BookingLessonCard from "../components/BookingLessonCard";
import CancelRefundModal from "../components/CancelRefundModal";
import MonthlyBookingsCalendar from "../components/MonthlyBookingsCalendar";
import WeeklyScheduleManager from "../components/WeeklyScheduleManager";
import ReportModal from "../components/ReportModal";
import { getUser, isLoggedIn } from "../auth";
import {
  completeBooking,
  confirmBooking,
  getMyBookings,
  getTutorWorkspace,
  openConversation,
  rejectBooking,
  saveLessonReport,
  createTutorReview,
} from "../api/study";
import { useCart } from "../context/CartContext";
import EmptyState from "../components/ui/EmptyState";
import { Spinner } from "../components/ui/Spinner";
import ConfirmModal from "../components/ui/ConfirmModal";
import {
  ATTENDANCE_OPTIONS,
  PERFORMANCE_OPTIONS,
  getAttendanceMeta,
  getPerformanceMeta,
} from "../utils/learningReportLabels";

const DAYS = ["", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

const FILTERS = [
  { id: "all", label: "Tất cả" },
  { id: "today", label: "Hôm nay" },
  { id: "pending", label: "Chờ xác nhận" },
  { id: "confirmed", label: "Đã xác nhận" },
  { id: "completed", label: "Hoàn thành" },
];

export default function MyBookings() {
  const navigate = useNavigate();
  const { refreshCart } = useCart();
  const user = getUser();
  const isTutor = (user?.role || "").toLowerCase() === "tutor";
  const isParent = (user?.role || "").toLowerCase() === "parent";
  const [items, setItems] = useState([]);
  const [slots, setSlots] = useState([]);
  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [cancelBookingId, setCancelBookingId] = useState(null);
  const [loading, setLoading] = useState(true);
  // Popup chỉnh trạng thái ca dạy khi bấm vào lịch
  const [popupBooking, setPopupBooking] = useState(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [popupContent, setPopupContent] = useState(null);
  // Confirm modal từ chối ca dạy (thay thế window.confirm trong popup)
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejectBookingId, setRejectBookingId] = useState(null);

  // Báo cáo học viên vi phạm
  const [reportStudentOpen, setReportStudentOpen] = useState(false);

  // Đánh giá review (cho tutor xem review của học sinh)
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewSent, setReviewSent] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");

  // Báo cáo buổi học cho phụ huynh (LessonReportPanel)
  const [reportAttendance, setReportAttendance] = useState("Present");
  const [reportPerformance, setReportPerformance] = useState("Good");
  const [reportContent, setReportContent] = useState("");
  const [reportHomework, setReportHomework] = useState("");
  const [reportSaving, setReportSaving] = useState(false);
  const [reportError, setReportError] = useState("");

  // Chế độ xem: "calendar" (Cuốn lịch tháng) hoặc "list" (Danh sách)
  const [viewMode, setViewMode] = useState("calendar");
  const [selectedDate, setSelectedDate] = useState(null);
  const [showSlots, setShowSlots] = useState(true);

  // Chuẩn hóa khung giờ cố định: luôn hiển thị theo Thứ trong tuần + Giờ học (không hiển thị ngày)
  const fixedSlots = useMemo(() => {
    return slots
      .map((slot) => {
        let dow = slot.dayOfWeek;
        // Nếu slot cũ trong database có specificDate mà thiếu dayOfWeek thì chuyển thành Thứ tương ứng
        if ((dow == null || dow < 1 || dow > 7) && slot.specificDate) {
          const parts = slot.specificDate.split("-");
          if (parts.length === 3) {
            const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            const jsDay = d.getDay();
            dow = jsDay === 0 ? 7 : jsDay;
          }
        }
        const safeDow = dow >= 1 && dow <= 7 ? dow : 1;
        return {
          ...slot,
          resolvedDayOfWeek: safeDow,
          dayLabel: DAYS[safeDow] || `Thứ ${safeDow}`,
        };
      })
      .sort((a, b) => {
        if (a.resolvedDayOfWeek !== b.resolvedDayOfWeek) {
          return a.resolvedDayOfWeek - b.resolvedDayOfWeek;
        }
        return (a.startTime || "").localeCompare(b.startTime || "");
      });
  }, [slots]);

  const load = () =>
    getMyBookings()
      .then(setItems)
      .finally(() => setLoading(false));

  useEffect(() => {
    if (!isLoggedIn()) navigate("/login");
    else {
      load().catch(() => setError("Không tải được lịch học."));
      if (isTutor) {
        getTutorWorkspace()
          .then((ws) => setSlots(Array.isArray(ws?.slots) ? ws.slots : []))
          .catch(() => setSlots([]));
      }
    }
  }, [navigate, isTutor]);

  const filteredByStatus = useMemo(() => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    if (filter === "today") {
      return items.filter((b) => b.isToday || (b.scheduledDate || "").startsWith(todayKey));
    }
    if (filter === "pending") return items.filter((b) => b.status === "Pending" || b.status === "AwaitingTutor");
    if (filter === "confirmed") return items.filter((b) => b.status === "Confirmed");
    if (filter === "completed") return items.filter((b) => b.status === "Completed");
    return items;
  }, [items, filter]);

  const visible = useMemo(() => {
    if (selectedDate) {
      return filteredByStatus.filter((b) => (b.scheduledDate || "").startsWith(selectedDate));
    }
    return filteredByStatus;
  }, [filteredByStatus, selectedDate]);

  const popupTeaching = popupBooking
    ? Number(popupBooking.tutorId) === Number(user?.userId)
    : false;

  const handleConfirmRejectBooking = async () => {
    setRejectConfirmOpen(false);
    try {
      const res = await rejectBooking(rejectBookingId);
      setInfo(res.message);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Lỗi khi từ chối buổi học.");
    }
  };

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden pt-12 pb-8 px-6">
        <div
          className="absolute inset-0 -z-10"
          style={{
            background: "radial-gradient(60% 50% at 50% 0%, rgba(59,91,219,0.12), transparent)",
          }}
        />
        <div className="max-w-5xl mx-auto">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 bg-brand-50 px-3 py-1.5 rounded-full w-fit">
              <Sparkles size={14} />
              Lịch học được xác thực trên TSG
            </span>

            {/* Nút chuyển đổi chế độ xem: Cuốn lịch tháng / Danh sách */}
            <div className="inline-flex items-center bg-white p-1 rounded-2xl border border-slate-200/80 shadow-xs self-start sm:self-auto">
              <button
                type="button"
                onClick={() => {
                  setViewMode("calendar");
                  setSelectedDate(null);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  viewMode === "calendar"
                    ? "bg-brand-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <CalendarIcon size={14} />
                Cuốn lịch tháng
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("list");
                  setSelectedDate(null);
                }}
                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all ${
                  viewMode === "list"
                    ? "bg-brand-600 text-white shadow-xs"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-50"
                }`}
              >
                <ListIcon size={14} />
                Dạng danh sách
              </button>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900">
            Lịch <span className="text-brand-600">{isTutor ? "dạy" : isParent ? "của con" : "học"}</span>
          </h1>
          <p className="text-slate-500 mt-2 max-w-xl">
            {isTutor
              ? "Theo dõi toàn bộ ca dạy trên cuốn lịch theo tháng, xác nhận đơn và hoàn thành buổi học."
              : isParent
                ? "Đặt lịch, thanh toán và theo dõi buổi học của con trên cuốn lịch tháng trực quan."
                : "Theo dõi các buổi đã đặt với gia sư, đơn chờ xác nhận và lịch học theo tháng."}
          </p>
        </div>
      </section>

      <main className="max-w-5xl mx-auto px-6 pb-16">
        {/* Lịch dạy cố định hàng tuần (Thứ 2 đến Chủ nhật) */}
        {isTutor && (
          <WeeklyScheduleManager
            slots={slots}
            canEdit={true}
            onChanged={async () => {
              try {
                const ws = await getTutorWorkspace();
                setSlots(Array.isArray(ws?.slots) ? ws.slots : []);
              } catch {
                // ignore
              }
            }}
          />
        )}

        {/* Thanh lọc trạng thái (khi xem dạng danh sách hoặc muốn lọc nhanh) */}
        <div className="bg-white rounded-2xl shadow-xs border border-slate-200/80 p-2 mb-6">
          <div className="flex items-center justify-between gap-3 overflow-x-auto">
            <div className="flex items-center gap-1">
              <span className="text-xs font-bold text-slate-500 px-3 flex items-center gap-1 shrink-0">
                <Filter size={13} />
                Lọc:
              </span>
              {FILTERS.map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setFilter(f.id);
                    setSelectedDate(null);
                  }}
                  className={`px-3.5 py-1.5 text-xs font-bold rounded-xl transition-all whitespace-nowrap ${
                    filter === f.id && !selectedDate
                      ? "bg-brand-600 text-white shadow-xs"
                      : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {selectedDate && (
              <div className="flex items-center gap-2 pr-2 shrink-0">
                <span className="text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-lg">
                  Đang lọc ngày: {selectedDate}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="text-xs text-slate-500 hover:text-red-600 font-bold"
                >
                  ✕ Hủy
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
            {error}
          </div>
        )}
        {info && (
          <div className="mb-4 text-sm text-verified-600 bg-verified-50 border border-emerald-100 rounded-lg px-3 py-2">
            {info}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center gap-3 py-16 text-slate-400">
            <Spinner size="lg" className="text-brand-500" />
            <p className="text-sm">Đang tải lịch học...</p>
          </div>
        ) : (
          <>
            {/* 1. HIỂN THỊ CUỐN LỊCH THÁNG (KHI VIEWMODE = CALENDAR) */}
            {viewMode === "calendar" && (
              <MonthlyBookingsCalendar
                items={filteredByStatus}
                selectedDate={selectedDate}
                onSelectDate={(d) => setSelectedDate(d)}
                onSelectBooking={(b) => {
                  setPopupBooking(b);
                  setReviewSent(Boolean(b.hasReview));
                  setReviewRating(b.reviewRating || 5);
                  setReviewComment(b.reviewComment || "");
                  setReviewError("");
                  setReportAttendance(b.lessonAttendanceStatus || "Present");
                  setReportPerformance(b.lessonPerformanceLevel || "Good");
                  setReportContent(b.lessonReport || "");
                  setReportHomework(b.lessonHomework || "");
                  setReportError("");
                  setPopupOpen(true);
                  // Xác định nội dung popup tùy theo trạng thái
                  const teaching = Number(b.tutorId) === Number(user?.userId);
                  if (teaching && (b.status === "Pending" || b.status === "AwaitingTutor")) {
                    setPopupContent((
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await confirmBooking(b.bookingId);
                              setInfo(res.message);
                              await load();
                              setPopupOpen(false);
                            } catch (err) {
                              setError(err.response?.data?.message || "Lỗi khi xác nhận buổi học.");
                            }
                          }}
                          className="w-full h-10 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium transition-colors shadow-sm"
                        >
                          Xác nhận ca dạy
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setRejectBookingId(b.bookingId);
                            setRejectConfirmOpen(true);
                            setPopupOpen(false);
                          }}
                          className="w-full h-10 rounded-lg border border-red-200 text-red-600 text-sm font-medium hover:bg-red-50 transition-colors"
                        >
                          Từ chối ca dạy
                        </button>
                      </>
                    ));
                  } else if (teaching && b.status === "Confirmed") {
                    setPopupContent((
                      <>
                        <button
                          type="button"
                          onClick={async () => {
                            try {
                              const res = await completeBooking(b.bookingId);
                              setInfo(res.message);
                              await load();
                              setPopupOpen(false);
                            } catch (err) {
                              setError(err.response?.data?.message || "Không xác nhận hoàn thành được.");
                            }
                          }}
                          className="w-full h-10 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium transition-colors shadow-sm"
                        >
                          Xác nhận đã dạy xong
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setCancelBookingId(b.bookingId);
                            setPopupOpen(false);
                          }}
                          className="w-full h-10 rounded-lg border border-slate-200 text-slate-600 text-sm font-medium hover:bg-red-50/50 hover:border-red-200 hover:text-red-600 transition-colors"
                        >
                          Hủy buổi học
                        </button>
                      </>
                    ));
                  } else {
                    setPopupContent(
                      <p className="text-xs text-slate-500 text-center">Không thể thay đổi trạng thái cho ca dạy này.</p>
                    );
                  }
                }}
                isTutor={isTutor}
                userId={user?.userId}
              />
            )}
            {popupOpen && popupBooking && (
              <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm" onClick={(e) => {
                if (e.target === e.currentTarget) setPopupOpen(false);
              }}>
                <div className="bg-white rounded-2xl shadow-xl p-6 w-full max-w-md mx-4">
                  <div className="flex items-start justify-between mb-4">
                    <div>
                      <h3 className="text-lg font-bold text-slate-900">Chi tiết ca dạy</h3>
                      <p className="text-sm text-slate-500 mt-1">{popupBooking.subjectName || "Học kèm"}</p>
                      <p className="text-xs text-slate-400">{popupBooking.scheduledDate} · {popupBooking.startTime} – {popupBooking.endTime}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPopupOpen(false)}
                      className="text-slate-400 hover:text-slate-600 transition-colors"
                    >
                      ✕
                    </button>
                  </div>
                  <div className="space-y-3">
                    <p className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Trạng thái hiện tại</p>
                    <span className={`text-xs font-medium px-3 py-1.5 rounded-lg border ${
                      popupBooking.status === "Confirmed" ? "bg-verified-50 text-verified-600 border-verified-200" :
                      popupBooking.status === "Completed" ? "bg-brand-50 text-brand-700 border-brand-200" :
                      popupBooking.status === "Pending" || popupBooking.status === "AwaitingTutor" ? "bg-amber-50 text-amber-700 border-amber-200" :
                      "bg-slate-100 text-slate-600 border-slate-200"
                    }`}>
                      {popupBooking.status === "Confirmed" ? "Đã xác nhận" :
                       popupBooking.status === "Completed" ? "Hoàn thành" :
                       popupBooking.status === "Pending" || popupBooking.status === "AwaitingTutor" ? "Chờ xác nhận" :
                       popupBooking.status}
                    </span>
                  </div>
                  {popupContent}

                  {/* Nút hành động bổ sung */}
                  <div className="mt-6 space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold text-slate-500 uppercase tracking-wider">Hành động</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          const other = popupTeaching ? popupBooking.studentId : popupBooking.tutorId;
                          const id = await openConversation(other, popupBooking.bookingId);
                          setPopupOpen(false);
                          navigate(`/messages?c=${id}`);
                        }}
                        className="w-full h-10 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:text-brand-600 hover:border-brand-200 transition-colors flex items-center justify-center gap-2"
                      >
                        <MessageCircle size={14} /> Nhắn tin
                      </button>
                      {popupTeaching && (
                        <button
                          type="button"
                          onClick={() => {
                            setReportStudentOpen(true);
                            setPopupOpen(false);
                          }}
                          className="w-full h-10 rounded-lg border border-slate-200 text-sm font-medium text-slate-500 hover:text-red-600 hover:border-red-200 transition-colors flex items-center justify-center gap-2"
                        >
                          <Flag size={14} /> Báo cáo học viên
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Đánh giá review (chỉ khi đã hoàn thành) */}
                  {popupBooking.status === "Completed" && (
                    <div className="mt-6">
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">Đánh giá buổi học</h4>
                      {reviewSent ? (
                        <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-4">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-semibold text-amber-800">Đánh giá của bạn</p>
                            {popupBooking.hasReview && (
                              <button
                                type="button"
                                onClick={() => setReviewSent(false)}
                                className="text-[11px] font-semibold text-red-600 hover:text-red-700 flex items-center gap-1 hover:underline"
                              >
                                <Flag size={11} /> Báo cáo đánh giá sai sự thật
                              </button>
                            )}
                          </div>
                          <p className="text-amber-500">{ "★".repeat(popupBooking.reviewRating || reviewRating) }{ "☆".repeat(Math.max(0, 5 - (popupBooking.reviewRating || reviewRating))) }</p>
                          {(popupBooking.reviewComment || reviewComment) && <p className="mt-1 text-sm text-slate-700">{popupBooking.reviewComment || reviewComment}</p>}
                        </div>
                      ) : isTutor ? (
                        <p className="mt-4 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                          Học sinh chưa đánh giá buổi học này.
                        </p>
                      ) : (
                        <form
                          className="mt-4 rounded-xl border border-amber-200 bg-amber-50/60 p-4"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setReviewBusy(true);
                            setReviewError("");
                            try {
                              await createTutorReview(popupBooking.tutorId, { bookingId: popupBooking.bookingId, rating: reviewRating, comment: reviewComment });
                              setReviewSent(true);
                              await load();
                            } catch (err) {
                              setReviewError(err.response?.data?.message || "Không gửi được đánh giá.");
                            } finally {
                              setReviewBusy(false);
                            }
                          }}
                        >
                          <p className="text-sm font-semibold text-slate-900">Đánh giá gia sư</p>
                          <p className="mt-1 text-xs text-slate-500">Buổi đã hoàn thành. Chọn số sao và viết nhận xét.</p>
                          <div className="mt-2 flex gap-1">
                            {[1, 2, 3, 4, 5].map((star) => (
                              <button key={star} type="button" onClick={() => setReviewRating(star)} className={`text-2xl leading-none ${star <= reviewRating ? "text-amber-500" : "text-slate-300"}`}>★</button>
                            ))}
                          </div>
                          <textarea value={reviewComment} onChange={(e) => setReviewComment(e.target.value)} rows={3} placeholder="Gia sư giải bài có rõ không? Bạn đã học được gì?" className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
                          {reviewError && <p className="mt-1 text-xs text-red-600">{reviewError}</p>}
                          <button type="submit" disabled={reviewBusy} className="mt-2 h-9 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white disabled:opacity-60">
                            {reviewBusy ? "Đang gửi" : "Gửi đánh giá"}
                          </button>
                        </form>
                      )}
                    </div>
                  )}

                  {/* Báo cáo học viên vi phạm modal */}
                  <ReportModal
                    isOpen={reportStudentOpen}
                    onClose={() => setReportStudentOpen(false)}
                    targetType="Student"
                    targetId={popupBooking.studentId}
                    targetName={`Học viên ${popupBooking.studentName || `#${popupBooking.studentId}`}`}
                    subInfo={`Buổi học môn ${popupBooking.subjectName} (${popupBooking.scheduledDate})`}
                  />

                  {/* Báo cáo học tập & điểm danh cho phụ huynh */}
                  {(popupBooking.status === "Completed" || popupBooking.status === "Confirmed") &&
                    popupBooking.learnerIsParent && (
                    <div className="mt-6">
                      <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mb-3">
                        Báo cáo học tập &amp; điểm danh
                      </h4>
                      {isTutor ? (
                        <form
                          className="mt-2 rounded-xl border border-slate-200 p-4 space-y-3"
                          onSubmit={async (e) => {
                            e.preventDefault();
                            setReportSaving(true);
                            setReportError("");
                            try {
                              await saveLessonReport(popupBooking.bookingId, {
                                attendanceStatus: reportAttendance,
                                performanceLevel: reportPerformance,
                                content: reportContent,
                                homework: reportHomework,
                              });
                              setInfo("Đã lưu báo cáo học tập & điểm danh cho phụ huynh.");
                              await load();
                              setPopupOpen(false);
                            } catch (err) {
                              setReportError(err.response?.data?.message || "Không gửi được báo cáo.");
                            } finally {
                              setReportSaving(false);
                            }
                          }}
                        >
                          <div className="grid grid-cols-2 gap-2.5">
                            <div>
                              <label className="block text-[11px] font-semibold text-slate-500 mb-1">Điểm danh</label>
                              <select
                                value={reportAttendance}
                                onChange={(e) => setReportAttendance(e.target.value)}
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
                                value={reportPerformance}
                                onChange={(e) => setReportPerformance(e.target.value)}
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
                            value={reportContent}
                            onChange={(e) => setReportContent(e.target.value)}
                            placeholder="Hôm nay con đã học gì, mức độ tiếp thu thế nào..."
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                          />
                          <input
                            value={reportHomework}
                            onChange={(e) => setReportHomework(e.target.value)}
                            placeholder="Bài về nhà (không bắt buộc)"
                            className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                          />
                          {reportError && <p className="text-xs text-red-600">{reportError}</p>}
                          <button
                            type="submit"
                            disabled={reportSaving}
                            className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium disabled:opacity-60"
                          >
                            {reportSaving ? "Đang lưu..." : popupBooking.lessonReport ? "Cập nhật báo cáo" : "Gửi cho phụ huynh"}
                          </button>
                        </form>
                      ) : popupBooking.lessonReport ? (
                        <div className="rounded-xl border border-brand-100 bg-brand-50/60 p-4">
                          <div className="flex flex-wrap items-center gap-1.5 mb-2">
                            <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getAttendanceMeta(popupBooking.lessonAttendanceStatus).badgeClass}`}>
                              {getAttendanceMeta(popupBooking.lessonAttendanceStatus).label}
                            </span>
                            <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${getPerformanceMeta(popupBooking.lessonPerformanceLevel).badgeClass}`}>
                              {getPerformanceMeta(popupBooking.lessonPerformanceLevel).label}
                            </span>
                          </div>
                          <p className="text-sm text-slate-700 whitespace-pre-wrap">{popupBooking.lessonReport}</p>
                          {popupBooking.lessonHomework && (
                            <p className="mt-2 text-sm text-slate-600">
                              <span className="font-medium">Bài về nhà: </span>
                              {popupBooking.lessonHomework}
                            </p>
                          )}
                          {popupBooking.lessonReportAt && (
                            <p className="mt-2 text-[11px] text-slate-400">Gửi lúc {popupBooking.lessonReportAt}</p>
                          )}
                        </div>
                      ) : (
                        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-500">
                          Gia sư chưa gửi báo cáo học tập &amp; điểm danh cho buổi này.
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}









            {(viewMode === "list" || selectedDate) && (
              <div className="mt-6">
                <div className="flex items-center justify-between mb-4">
                  <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <CalendarClock size={18} className="text-brand-600" />
                    {selectedDate
                      ? `Chi tiết ${isTutor ? "ca dạy" : "buổi học"} ngày ${selectedDate} (${visible.length} buổi)`
                      : `${isTutor ? "Danh sách ca dạy" : "Danh sách buổi học"} (${visible.length})`}
                  </h3>
                  {selectedDate && (
                    <button
                      type="button"
                      onClick={() => setSelectedDate(null)}
                      className="text-xs font-bold text-brand-600 hover:text-brand-800"
                    >
                      Xem tất cả các ca trong danh sách
                    </button>
                  )}
                </div>

                {visible.length === 0 ? (
                  <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center shadow-xs">
                    <EmptyState
                      icon={<CalendarClock size={28} className="text-slate-400" />}
                      title={
                        selectedDate
                          ? `Không có ca dạy nào trong ngày ${selectedDate}`
                          : "Chưa có buổi học nào"
                      }
                      description={
                        selectedDate
                          ? "Bấm vào ngày khác trên cuốn lịch tháng hoặc chọn 'Xem tất cả'."
                          : isTutor
                            ? "Khi học viên đặt lịch, đơn sẽ hiện tại đây."
                            : "Khi bạn đặt lịch, buổi học sẽ hiện tại đây."
                      }
                    />
                  </div>
                ) : (
                  <div className="grid gap-4">
                    {visible.map((b) => {
                      const teaching = Number(b.tutorId) === Number(user?.userId);
                      return (
                        <BookingLessonCard
                          key={b.bookingId}
                          booking={b}
                          counterpartName={teaching ? b.studentName : b.tutorName}
                          canWriteReport={teaching}
                          onSaveReport={async (payload) => {
                            const res = await saveLessonReport(b.bookingId, payload);
                            setInfo(res.message);
                            await load();
                          }}
                          onReviewed={load}
                          onChat={async () => {
                            const other = teaching ? b.studentId : b.tutorId;
                            const id = await openConversation(other, b.bookingId);
                            navigate(`/messages?c=${id}`);
                          }}
                        />
                      );
                    })}
                  </div>
                )}
              </div>
            )}

        {cancelBookingId && (
          <CancelRefundModal
            bookingId={cancelBookingId}
            onClose={() => setCancelBookingId(null)}
            onSuccess={(msg) => {
              setInfo(msg);
              load();
              refreshCart();
            }}
          />
        )}

        <p className="text-xs text-slate-400 mt-6">
          Đến ngày học, hệ thống tự gửi thông báo nhắc cho học viên và gia sư.
        </p>

        {/* Confirm modal từ chối ca dạy */}
        <ConfirmModal
          isOpen={rejectConfirmOpen}
          onClose={() => setRejectConfirmOpen(false)}
          title="Xác nhận từ chối ca dạy"
          message="Bạn có chắc muốn từ chối buổi học này? Hệ thống sẽ tự động hoàn tiền nếu đã thanh toán."
          confirmLabel="Từ chối"
          cancelLabel="Hủy"
          onConfirm={handleConfirmRejectBooking}
          confirmVariant="destructive"
        />
      </>
    )}
      </main>
    </div>
  );
}
