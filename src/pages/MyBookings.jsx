import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  CalendarClock,
  Sparkles,
  Calendar as CalendarIcon,
  List as ListIcon,
  CheckCircle2,
  CreditCard,
  Filter,
  MapPin,
  MessageCircle,
  Flag,
  Receipt,
  ShieldCheck,
  Video,
  Wallet,
  X,
  ArrowRightLeft,
} from "lucide-react";
import BookingLessonCard from "../components/BookingLessonCard";
import CancelRefundModal from "../components/CancelRefundModal";
import MonthlyBookingsCalendar from "../components/MonthlyBookingsCalendar";
import WeeklyScheduleManager from "../components/WeeklyScheduleManager";
import StarfieldCanvas from "../components/StarfieldCanvas";
import ReportModal from "../components/ReportModal";
import { cancelMonthBookings } from "../api/payment";
import { createBookingMeetLink } from "../api/bookings";
import { groupBookingsByBillingCycle } from "../utils/billingCycle";
import { getUser, isLoggedIn } from "../auth";
import {
  completeBooking,
  confirmBooking,
  confirmBookingsBatch,
  getMyBookings,
  getTutorWorkspace,
  openConversation,
  rejectBooking,
  saveLessonReport,
  createTutorReview,
  requestBookingAbsence,
  approveBookingAbsence,
  rejectBookingAbsence,
  cancelBookingAbsence,
  requestBookingScheduleChange,
  acceptBookingScheduleChange,
  rejectBookingScheduleChange,
  cancelBookingScheduleChange,
} from "../api/study";
import { useCart } from "../context/CartContext";
import EmptyState from "../components/ui/EmptyState";
import { Spinner } from "../components/ui/Spinner";
import ConfirmModal from "../components/ui/ConfirmModal";
import Modal from "../components/ui/Modal";
import { Field, Input } from "../components/ui/Field";
import {
  ATTENDANCE_OPTIONS,
  PERFORMANCE_OPTIONS,
  getAttendanceMeta,
  getPerformanceMeta,
} from "../utils/learningReportLabels";

const FILTERS = [
  { id: "all", label: "Tất cả" },
  { id: "today", label: "Hôm nay" },
  { id: "pending", label: "Chờ xác nhận" },
  { id: "confirmed", label: "Đã xác nhận" },
  { id: "completed", label: "Hoàn thành" },
];

function localTodayStr() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function formatScheduleDate(date) {
  if (!date) return "—";
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? date : parsed.toLocaleDateString("vi-VN");
}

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

  useEffect(() => {
    if (!error) return undefined;
    const t = setTimeout(() => setError(""), 5000);
    return () => clearTimeout(t);
  }, [error]);

  useEffect(() => {
    if (!info) return undefined;
    const t = setTimeout(() => setInfo(""), 5000);
    return () => clearTimeout(t);
  }, [info]);
  const [cancelBookingId, setCancelBookingId] = useState(null);
  const [cancelMonthGroup, setCancelMonthGroup] = useState(null);
  const [cancellingMonth, setCancellingMonth] = useState(false);
  const [inlineBusyId, setInlineBusyId] = useState(null);
  const [approvingBatchKey, setApprovingBatchKey] = useState("");
  const [loading, setLoading] = useState(true);
  // Popup chi tiết ca dạy / buổi học
  const [popupBooking, setPopupBooking] = useState(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [scheduleChangeBooking, setScheduleChangeBooking] = useState(null);
  const [scheduleChangeForm, setScheduleChangeForm] = useState({
    newDate: "",
    newStartTime: "",
    newEndTime: "",
    reason: "",
  });
  const [scheduleChangeError, setScheduleChangeError] = useState("");
  const [scheduleChangeBusy, setScheduleChangeBusy] = useState(false);
  const [scheduleAction, setScheduleAction] = useState(null);
  const [scheduleActionBusy, setScheduleActionBusy] = useState(false);
  const [absenceBooking, setAbsenceBooking] = useState(null);
  const [absenceReason, setAbsenceReason] = useState("");
  const [absenceError, setAbsenceError] = useState("");
  const [absenceBusy, setAbsenceBusy] = useState(false);
  // Confirm modal từ chối ca dạy (thay thế window.confirm trong popup)
  const [rejectConfirmOpen, setRejectConfirmOpen] = useState(false);
  const [rejectBookingId, setRejectBookingId] = useState(null);

  // Báo cáo học viên / đánh giá vi phạm
  const [reportModal, setReportModal] = useState(null);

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

  const load = () =>
    getMyBookings()
      .then((rows) => {
        const nextItems = (Array.isArray(rows) ? rows : []).filter(
          (b) => b.status !== "Cancelled" && b.status !== "Rejected"
        );
        setItems(nextItems);
        setPopupBooking((current) =>
          current ? nextItems.find((b) => b.bookingId === current.bookingId) || current : current
        );
      })
      .finally(() => setLoading(false));

  useEffect(() => {
    const refreshSchedule = () => {
      getMyBookings()
        .then((rows) => {
          const nextItems = (Array.isArray(rows) ? rows : []).filter(
            (b) => b.status !== "Cancelled" && b.status !== "Rejected"
          );
          setItems(nextItems);
          setPopupBooking((current) =>
            current ? nextItems.find((b) => b.bookingId === current.bookingId) || current : current
          );
        })
        .catch(() => setError("Không thể cập nhật lịch học mới."));
    };
    window.addEventListener("bookings-updated", refreshSchedule);
    return () => window.removeEventListener("bookings-updated", refreshSchedule);
  }, []);

  useEffect(() => {
    if (!popupOpen || !popupBooking) return;
    if (
      popupBooking.status !== "Confirmed" ||
      popupBooking.meetingUrl ||
      popupBooking.meetingError ||
      String(popupBooking.location || "").startsWith("SOS:")
    ) {
      return;
    }
    let cancelled = false;
    createBookingMeetLink(popupBooking.bookingId)
      .then(() => {
        if (!cancelled) load().catch(() => {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [popupOpen, popupBooking?.bookingId, popupBooking?.status, popupBooking?.meetingUrl, popupBooking?.meetingError, popupBooking?.location]);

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

  const summary = useMemo(() => {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    let today = 0;
    let pending = 0;
    let confirmed = 0;
    let completed = 0;
    let totalAmount = 0;
    for (const b of items) {
      if (b.isToday || (b.scheduledDate || "").startsWith(todayKey)) today += 1;
      if (b.status === "Pending" || b.status === "AwaitingTutor") pending += 1;
      if (b.status === "Confirmed") confirmed += 1;
      if (b.status === "Completed") completed += 1;
      if (b.paymentStatus === "Success" || b.status === "Confirmed" || b.status === "Completed") {
        totalAmount += Number(b.price || 0);
      }
    }
    return {
      total: items.length,
      today,
      pending,
      confirmed,
      completed,
      totalAmount,
    };
  }, [items]);

  const allCycleGroups = useMemo(() => groupBookingsByBillingCycle(items), [items]);

  const monthGroups = useMemo(
    () => allCycleGroups.filter((g) => g.pendingPay.length > 0 || g.cancellable.length > 1),
    [allCycleGroups]
  );

  const cycleByBookingId = useMemo(() => {
    const map = new Map();
    for (const g of allCycleGroups) {
      for (const b of g.items) {
        map.set(b.bookingId, g);
      }
    }
    return map;
  }, [allCycleGroups]);

  const allPendingPay = useMemo(
    () => items.filter((b) => b.status === "Pending" && Number(b.price || 0) > 0),
    [items]
  );

  const allTutorAwaiting = useMemo(
    () => (isTutor ? items.filter((b) => b.status === "AwaitingTutor") : []),
    [items, isTutor]
  );

  const tutorAwaitingGroups = useMemo(() => {
    if (!isTutor || allTutorAwaiting.length === 0) return [];
    const byStudent = new Map();
    for (const b of allTutorAwaiting) {
      const sid = b.studentId ?? b.studentName ?? "s";
      if (!byStudent.has(sid)) byStudent.set(sid, []);
      byStudent.get(sid).push(b);
    }
    const groups = [];
    for (const [sid, list] of byStudent.entries()) {
      const cycles = groupBookingsByBillingCycle(list);
      for (const c of cycles) {
        groups.push({
          ...c,
          key: `${sid}_${c.ym}`,
          studentName: list[0]?.studentName || "Học viên",
        });
      }
    }
    return groups.sort((a, b) => String(a.cycleStart).localeCompare(String(b.cycleStart)));
  }, [isTutor, allTutorAwaiting]);

  const handleConfirmBatch = async (key, bookingIds) => {
    if (!bookingIds?.length || approvingBatchKey) return;
    setApprovingBatchKey(key);
    setError("");
    try {
      const res = await confirmBookingsBatch(bookingIds);
      setInfo(res.message || `Đã duyệt ${res.confirmedCount || bookingIds.length} buổi học.`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Không thể duyệt hàng loạt các buổi học.");
    } finally {
      setApprovingBatchKey("");
    }
  };

  const goCheckoutList = (list) => {
    if (!list || list.length === 0) return;
    if (list.length === 1) {
      navigate(`/checkout/${list[0].bookingId}`);
      return;
    }
    navigate(`/checkout/${list[0].bookingId}?ids=${list.map((b) => b.bookingId).join(",")}`);
  };

  const handleConfirmCancelMonth = async () => {
    if (!cancelMonthGroup) return;
    setCancellingMonth(true);
    setError("");
    try {
      const res = await cancelMonthBookings(
        cancelMonthGroup.cancellable.map((b) => b.bookingId),
        `Hủy lịch ${cancelMonthGroup.label}`
      );
      setInfo(res.message || `Đã hủy cả ${cancelMonthGroup.label}.`);
      setCancelMonthGroup(null);
      await load();
      refreshCart();
    } catch (err) {
      setError(err.response?.data?.message || "Không thể hủy lịch theo tháng.");
    } finally {
      setCancellingMonth(false);
    }
  };

  const filterCounts = useMemo(
    () => ({
      all: summary.total,
      today: summary.today,
      pending: summary.pending,
      confirmed: summary.confirmed,
      completed: summary.completed,
    }),
    [summary]
  );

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

  const openScheduleChange = (booking) => {
    setScheduleChangeBooking(booking);
    setScheduleChangeError("");
    setScheduleChangeForm({
      newDate: booking.scheduledDate || "",
      newStartTime: booking.startTime || "",
      newEndTime: booking.endTime || "",
      reason: "",
    });
  };

  const submitScheduleChange = async (e) => {
    e.preventDefault();
    if (!scheduleChangeBooking || scheduleChangeBusy) return;
    setScheduleChangeBusy(true);
    setScheduleChangeError("");
    try {
      const res = await requestBookingScheduleChange(scheduleChangeBooking.bookingId, scheduleChangeForm);
      setInfo(res.message);
      setScheduleChangeBooking(null);
      await load();
    } catch (err) {
      setScheduleChangeError(err.response?.data?.message || "Không gửi được yêu cầu đổi lịch.");
    } finally {
      setScheduleChangeBusy(false);
    }
  };

  const openAbsenceModal = (booking) => {
    setAbsenceBooking(booking);
    setAbsenceReason("");
    setAbsenceError("");
  };

  const submitAbsenceRequest = async (e) => {
    e.preventDefault();
    if (!absenceBooking || absenceBusy) return;
    const trimmed = absenceReason.trim();
    if (!trimmed) {
      setAbsenceError("Vui lòng nhập lý do xin nghỉ.");
      return;
    }
    setAbsenceBusy(true);
    setAbsenceError("");
    try {
      const res = await requestBookingAbsence(absenceBooking.bookingId, { reason: trimmed });
      setInfo(res.message);
      setAbsenceBooking(null);
      setAbsenceReason("");
      await load();
    } catch (err) {
      setAbsenceError(err.response?.data?.message || "Không gửi được yêu cầu xin nghỉ.");
    } finally {
      setAbsenceBusy(false);
    }
  };

  const handleScheduleAction = async () => {
    if (!scheduleAction || scheduleActionBusy) return;
    setScheduleActionBusy(true);
    setError("");
    try {
      let res;
      if (scheduleAction.type === "accept") {
        res = await acceptBookingScheduleChange(
          scheduleAction.booking.bookingId,
          scheduleAction.booking.scheduleChangeRequestId
        );
      } else if (scheduleAction.type === "reject") {
        res = await rejectBookingScheduleChange(
          scheduleAction.booking.bookingId,
          scheduleAction.booking.scheduleChangeRequestId
        );
      } else {
        res = await cancelBookingScheduleChange(
          scheduleAction.booking.bookingId,
          scheduleAction.booking.scheduleChangeRequestId
        );
      }
      setInfo(res.message);
      setScheduleAction(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Không xử lý được yêu cầu đổi lịch.");
      await load().catch(() => {});
    } finally {
      setScheduleActionBusy(false);
    }
  };

  const renderScheduleChange = (b, fullWidth) => {
    const requestId = b.scheduleChangeRequestId;
    const status = b.scheduleChangeStatus;
    const isPending = status === "Pending";
    const isRequester = Number(b.scheduleChangeRequesterId) === Number(user?.userId);
    const startAt = b.scheduledDate && b.startTime
      ? new Date(`${b.scheduledDate}T${b.startTime}:00`)
      : null;
    const isFuture = startAt && !Number.isNaN(startAt.getTime()) && startAt.getTime() > new Date().getTime();
    const canRequest = b.status === "Confirmed" &&
      !b.tutorCompleted &&
      !b.studentCompleted &&
      b.absenceRequestStatus !== "Pending" &&
      isFuture &&
      !isPending;
    const statusStyle = {
      Pending: "bg-amber-50 text-amber-700 border-amber-200",
      Accepted: "bg-emerald-50 text-emerald-700 border-emerald-200",
      Rejected: "bg-rose-50 text-rose-700 border-rose-200",
      Cancelled: "bg-slate-100 text-slate-600 border-slate-200",
    }[status] || "bg-slate-100 text-slate-600 border-slate-200";
    const statusLabel = {
      Pending: "Chờ xác nhận",
      Accepted: "Đã chấp nhận",
      Rejected: "Đã từ chối",
      Cancelled: "Đã hủy",
    }[status] || status;

    if (!requestId && !canRequest) return null;

    return (
      <div className={`w-full rounded-xl border border-sky-100 bg-sky-50/70 p-3 ${fullWidth ? "" : "basis-full"}`}>
        {requestId ? (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-bold text-slate-800">Yêu cầu đổi lịch</p>
              <span className={`rounded-full border px-2.5 py-1 text-[11px] font-semibold ${statusStyle}`}>
                {statusLabel}
              </span>
            </div>
            <p className="mt-1 text-xs text-slate-500">
              Người đề xuất: {b.scheduleChangeRequesterName || (isRequester ? "Bạn" : "Gia sư/Học viên")}
            </p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-lg border border-slate-200 bg-white p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">
                  {status === "Accepted" ? "Lịch trước khi đổi" : "Lịch hiện tại"}
                </p>
                <p className="mt-1 text-xs font-semibold text-slate-700">
                  {formatScheduleDate(b.scheduleChangeOldDate)} · {b.scheduleChangeOldStartTime}–{b.scheduleChangeOldEndTime}
                </p>
              </div>
              <div className="rounded-lg border border-sky-200 bg-white p-2.5">
                <p className="text-[10px] font-bold uppercase tracking-wide text-sky-700">Lịch đề xuất</p>
                <p className="mt-1 text-xs font-semibold text-slate-700">
                  {formatScheduleDate(b.scheduleChangeNewDate)} · {b.scheduleChangeNewStartTime}–{b.scheduleChangeNewEndTime}
                </p>
              </div>
            </div>
            <p className="mt-2 text-xs text-slate-600">
              Lý do: {b.scheduleChangeReason || "Không có"}
            </p>
            {isPending && (
              <div className="mt-3 flex flex-wrap gap-2">
                {isRequester ? (
                  <button
                    type="button"
                    onClick={() => setScheduleAction({ type: "cancel", booking: b })}
                    className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100"
                  >
                    Hủy yêu cầu
                  </button>
                ) : (
                  <>
                    <button
                      type="button"
                      onClick={() => setScheduleAction({ type: "accept", booking: b })}
                      className="h-9 rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700"
                    >
                      Chấp nhận
                    </button>
                    <button
                      type="button"
                      onClick={() => setScheduleAction({ type: "reject", booking: b })}
                      className="h-9 rounded-lg border border-rose-200 bg-white px-3 text-xs font-bold text-rose-600 hover:bg-rose-50"
                    >
                      Từ chối
                    </button>
                  </>
                )}
              </div>
            )}
          </>
        ) : null}
        {canRequest && (
          <button
            type="button"
            onClick={() => openScheduleChange(b)}
            className={`inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-sky-200 bg-white px-3 text-xs font-bold text-sky-700 transition hover:bg-sky-100 ${requestId ? "mt-3" : ""} ${fullWidth ? "w-full" : ""}`}
          >
            <ArrowRightLeft size={14} />
            {requestId ? "Đề xuất thay đổi khác" : "Đổi lịch học"}
          </button>
        )}
      </div>
    );
  };

  const renderBookingActions = (b, closePopupOnAct = false) => {
    const teaching = Number(b.tutorId) === Number(user?.userId);
    const fullWidth = closePopupOnAct;
    const unpaid =
      (b.paymentStatus === "Unpaid" || b.paymentStatus === "Pending") &&
      b.status !== "Cancelled" &&
      b.status !== "Rejected" &&
      Number(b.price) > 0;
    const waitPayForPending = b.status === "Pending" && b.paymentStatus !== "Success" && Number(b.price) > 0;
    const canTutorConfirm = teaching && (b.status === "AwaitingTutor" || (b.status === "Pending" && !waitPayForPending));
    const lessonEnd = b.scheduledDate && b.endTime ? new Date(`${b.scheduledDate}T${b.endTime}:00`) : null;
    const lessonFinished = !lessonEnd || Number.isNaN(lessonEnd.getTime()) || Date.now() >= lessonEnd.getTime();
    const canComplete =
      b.status === "Confirmed" &&
      lessonFinished &&
      ((teaching && !b.tutorCompleted) || (!teaching && !b.studentCompleted));
    const beforeScheduledDate = teaching && b.scheduledDate > localTodayStr();
    const canCancel =
      b.status === "Confirmed" ||
      (!teaching && (b.status === "Pending" || b.status === "AwaitingTutor"));

    const cycleGroup = cycleByBookingId.get(b.bookingId);
    const cyclePayList =
      cycleGroup &&
      cycleGroup.pendingPay.length > 0 &&
      cycleGroup.pendingPay.some((x) => x.bookingId === b.bookingId)
        ? cycleGroup.pendingPay
        : [b];
    const isMonthlyPay = cyclePayList.length > 1;
    const checkoutTo = isMonthlyPay
      ? `/checkout/${cyclePayList[0].bookingId}?ids=${cyclePayList.map((x) => x.bookingId).join(",")}`
      : `/checkout/${b.bookingId}`;

    return (
      <>
        {!teaching && unpaid && (
          <Link
            to={checkoutTo}
            onClick={() => closePopupOnAct && setPopupOpen(false)}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-amber-500 hover:bg-amber-600 text-white text-xs font-bold shadow-xs transition-colors ${fullWidth ? "w-full h-10 text-sm" : "h-9"}`}
          >
            <CreditCard size={14} />
            {isMonthlyPay
              ? fullWidth
                ? `Thanh toán cả tháng (${cyclePayList.length} buổi · ${cycleGroup.pendingAmount.toLocaleString("vi-VN")} ₫)`
                : `Thanh toán cả tháng (${cyclePayList.length} buổi)`
              : "Thanh toán ngay"}
          </Link>
        )}

        {teaching && waitPayForPending && (
          <span className={`inline-flex items-center justify-center px-3 rounded-xl bg-amber-50 text-amber-700 border border-amber-200 text-xs font-semibold ${fullWidth ? "w-full h-10" : "h-9"}`}>
            Đang chờ học viên thanh toán PayOS
          </span>
        )}

        {canTutorConfirm && (
          <>
            <button
              type="button"
              disabled={inlineBusyId === b.bookingId}
              onClick={async () => {
                if (inlineBusyId === b.bookingId) return;
                setInlineBusyId(b.bookingId);
                try {
                  const res = await confirmBooking(b.bookingId);
                  setInfo(res.message);
                  await load();
                  if (closePopupOnAct) setPopupOpen(false);
                } catch (err) {
                  setError(err.response?.data?.message || "Lỗi khi xác nhận buổi học.");
                } finally {
                  setInlineBusyId(null);
                }
              }}
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-55 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors cursor-pointer ${fullWidth ? "w-full h-10 text-sm" : "h-9"}`}
            >
              <CheckCircle2 size={14} />
              {inlineBusyId === b.bookingId ? "Đang xác nhận..." : "Xác nhận ca dạy"}
            </button>
            <button
              type="button"
              onClick={() => {
                setRejectBookingId(b.bookingId);
                setRejectConfirmOpen(true);
                if (closePopupOnAct) setPopupOpen(false);
              }}
              className={`inline-flex items-center justify-center px-3.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold transition-colors cursor-pointer ${fullWidth ? "w-full h-10 text-sm" : "h-9"}`}
            >
              Từ chối ca dạy
            </button>
          </>
        )}

        {b.meetingUrl && (b.status === "Confirmed" || b.status === "Completed") && (
          <div className={fullWidth ? "w-full space-y-1.5" : "inline-flex items-center"}>
            <a
              href={b.meetingUrl}
              target="_blank"
              rel="noreferrer"
              className={`inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold shadow-xs transition-colors ${fullWidth ? "w-full h-10 text-sm" : "h-9"}`}
            >
              <Video size={14} />
              Vào phòng Google Meet
            </a>
            {fullWidth && (
              <a
                href={b.meetingUrl}
                target="_blank"
                rel="noreferrer"
                className="block text-center text-xs text-sky-700 hover:underline break-all"
              >
                {b.meetingUrl}
              </a>
            )}
          </div>
        )}
        {!b.meetingUrl && b.status === "Confirmed" && !String(b.location || "").startsWith("SOS:") && fullWidth && !b.meetingError && (
          <div className="w-full rounded-xl border border-sky-100 bg-sky-50/70 px-3 py-2 text-xs text-sky-700 flex items-center justify-center gap-1.5">
            <Video size={14} />
            <span>Đang tự động khởi tạo link Google Meet...</span>
          </div>
        )}
        {!b.meetingUrl && b.meetingError && b.status === "Confirmed" && fullWidth && (
          <div className="w-full rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Chưa tạo được link Google Meet: {b.meetingError}
          </div>
        )}

        {canComplete && (
          <button
            type="button"
            disabled={beforeScheduledDate || inlineBusyId === b.bookingId}
            title={
              beforeScheduledDate
                ? `Chưa đến ngày dạy (${b.scheduledDate}), gia sư chưa thể xác nhận hoàn thành`
                : ""
            }
            onClick={async () => {
              if (beforeScheduledDate || inlineBusyId === b.bookingId) return;
              setInlineBusyId(b.bookingId);
              try {
                const res = await completeBooking(b.bookingId);
                setInfo(res.message);
                await load();
                if (closePopupOnAct) setPopupOpen(false);
              } catch (err) {
                setError(err.response?.data?.message || "Không xác nhận hoàn thành được.");
              } finally {
                setInlineBusyId(null);
              }
            }}
            className={`inline-flex items-center justify-center gap-1.5 px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed text-white text-xs font-bold shadow-xs transition-colors cursor-pointer ${fullWidth ? "w-full h-10 text-sm" : "h-9"}`}
          >
            <CheckCircle2 size={14} />
            {beforeScheduledDate
              ? "Chưa đến ngày dạy"
              : inlineBusyId === b.bookingId
              ? "Đang xác nhận..."
              : teaching
              ? "Xác nhận đã dạy xong"
              : "Xác nhận đã học xong"}
          </button>
        )}

        {b.status === "Excused" && (
          <span className={`inline-flex items-center justify-center px-3 rounded-xl bg-violet-50 text-violet-700 border border-violet-200 text-xs font-semibold ${fullWidth ? "w-full h-10" : "h-9"}`}>
            Đã duyệt nghỉ
          </span>
        )}

        {b.absenceRequestStatus === "Pending" && (
          Number(b.absenceRequesterId) === Number(user?.userId) ? (
            <button
              type="button"
              disabled={inlineBusyId === b.bookingId}
              onClick={async () => {
                if (inlineBusyId === b.bookingId) return;
                setInlineBusyId(b.bookingId);
                try {
                  const res = await cancelBookingAbsence(b.bookingId, b.absenceRequestId);
                  setInfo(res.message);
                  await load();
                } catch (err) {
                  setError(err.response?.data?.message || "Không hủy được yêu cầu xin nghỉ.");
                } finally {
                  setInlineBusyId(null);
                }
              }}
              className={`inline-flex items-center justify-center px-3.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed text-xs font-semibold transition-colors ${fullWidth ? "w-full h-10" : "h-9"}`}
            >
              {inlineBusyId === b.bookingId ? "Đang hủy..." : "Hủy yêu cầu nghỉ"}
            </button>
          ) : Number(b.tutorId) !== Number(user?.userId) ? (
            <>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await approveBookingAbsence(b.bookingId, b.absenceRequestId);
                    setInfo(res.message);
                    await load();
                  } catch (err) {
                    setError(err.response?.data?.message || "Không duyệt được yêu cầu xin nghỉ.");
                  }
                }}
                className={`inline-flex items-center justify-center px-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold transition-colors ${fullWidth ? "w-full h-10" : "h-9"}`}
              >
                Duyệt nghỉ
              </button>
              <button
                type="button"
                onClick={async () => {
                  try {
                    const res = await rejectBookingAbsence(b.bookingId, b.absenceRequestId);
                    setInfo(res.message);
                    await load();
                  } catch (err) {
                    setError(err.response?.data?.message || "Không từ chối được yêu cầu xin nghỉ.");
                  }
                }}
                className={`inline-flex items-center justify-center px-3.5 rounded-xl border border-rose-200 text-rose-600 hover:bg-rose-50 text-xs font-bold transition-colors ${fullWidth ? "w-full h-10" : "h-9"}`}
              >
                Từ chối nghỉ
              </button>
            </>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 border border-violet-200 px-2.5 py-1 text-[11px] font-semibold text-violet-700">
              Học viên đã gửi yêu cầu nghỉ
            </span>
          )
        )}

        {!b.absenceRequestStatus && b.scheduleChangeStatus !== "Pending" && b.status !== "Completed" && b.status !== "Cancelled" && b.status !== "Rejected" && b.status !== "Excused" && (
          <button
            type="button"
            onClick={() => {
              openAbsenceModal(b);
              if (closePopupOnAct) setPopupOpen(false);
            }}
            className={`inline-flex items-center justify-center px-3.5 rounded-xl border border-violet-200 text-violet-700 hover:bg-violet-50 text-xs font-semibold transition-colors ${fullWidth ? "w-full h-10" : "h-9"}`}
          >
            Xin nghỉ
          </button>
        )}

        {renderScheduleChange(b, fullWidth)}

        {canCancel && (
          <button
            type="button"
            onClick={() => {
              setCancelBookingId(b.bookingId);
              if (closePopupOnAct) setPopupOpen(false);
            }}
            className={`inline-flex items-center justify-center px-3.5 rounded-xl border border-slate-200 text-slate-600 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-xs font-semibold transition-colors cursor-pointer ${fullWidth ? "w-full h-10 text-sm" : "h-9"}`}
          >
            Hủy &amp; Hoàn tiền
          </button>
        )}
      </>
    );
  };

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
      {/* Banner đầu trang đồng bộ phong cách TSG */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-75" starCount={65} shootingStars={false} />
        <div className="relative z-10 max-w-6xl mx-auto px-6 pt-10 pb-20">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-100 bg-white/10 border border-white/20 backdrop-blur-md px-3 py-1.5 rounded-full">
                <Sparkles size={13} className="text-teal-300" />
                {isTutor ? "Lịch dạy & Ký quỹ PayOS" : "Lịch học được xác thực trên TSG"}
              </span>
              <Link
                to="/payments"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-white/90 hover:text-white bg-white/10 hover:bg-white/20 border border-white/15 backdrop-blur-md px-3 py-1.5 rounded-full transition-colors"
              >
                <Receipt size={13} className="text-emerald-300" />
                Lịch sử giao dịch
              </Link>
            </div>

            {/* Nút chuyển đổi chế độ xem: Cuốn lịch tháng / Danh sách */}
            <div className="inline-flex items-center bg-slate-950/40 backdrop-blur-md p-1 rounded-2xl border border-white/15 self-start md:self-auto">
              <button
                type="button"
                onClick={() => {
                  setViewMode("calendar");
                  setSelectedDate(null);
                }}
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "calendar"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-white/80 hover:text-white hover:bg-white/10"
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
                className={`flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  viewMode === "list"
                    ? "bg-white text-slate-900 shadow-sm"
                    : "text-white/80 hover:text-white hover:bg-white/10"
                }`}
              >
                <ListIcon size={14} />
                Dạng danh sách
              </button>
            </div>
          </div>

          <h1 className="text-3xl sm:text-4xl font-extrabold text-white tracking-tight">
            Lịch <span className="bg-gradient-to-r from-teal-200 to-emerald-200 bg-clip-text text-transparent">{isTutor ? "dạy" : isParent ? "của con" : "học"}</span> &amp; Giao dịch
          </h1>
          <p className="text-white/75 mt-2 max-w-2xl text-sm sm:text-base">
            {isTutor
              ? "Quản lý toàn bộ ca dạy theo tháng, duyệt đơn học viên, theo dõi tiền ký quỹ PayOS và báo cáo buổi học."
              : isParent
                ? "Theo dõi lịch học của con theo tháng, thanh toán ký quỹ PayOS và xem nhận xét từ gia sư."
                : "Theo dõi toàn bộ buổi học, thanh toán PayOS ký quỹ an toàn và trao đổi trực tiếp với gia sư."}
          </p>
        </div>
      </section>

      {/* 4 Thẻ thống kê nổi */}
      <div className="relative z-20 max-w-6xl mx-auto px-6 -mt-12 mb-7">
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-md shadow-slate-200/40 p-4 flex items-center gap-3.5">
            <span className="h-11 w-11 rounded-xl bg-brand-50 text-brand-600 grid place-items-center shrink-0">
              <CalendarClock size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Tổng buổi</p>
              <p className="text-xl font-extrabold text-slate-900">{summary.total}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-md shadow-slate-200/40 p-4 flex items-center gap-3.5">
            <span className="h-11 w-11 rounded-xl bg-amber-50 text-amber-600 grid place-items-center shrink-0">
              <CreditCard size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Chờ xử lý</p>
              <p className="text-xl font-extrabold text-amber-600">{summary.pending}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-md shadow-slate-200/40 p-4 flex items-center gap-3.5">
            <span className="h-11 w-11 rounded-xl bg-emerald-50 text-emerald-600 grid place-items-center shrink-0">
              <CheckCircle2 size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Đã xác nhận</p>
              <p className="text-xl font-extrabold text-emerald-600">{summary.confirmed}</p>
            </div>
          </div>
          <div className="bg-white rounded-2xl border border-slate-200/80 shadow-md shadow-slate-200/40 p-4 flex items-center gap-3.5">
            <span className="h-11 w-11 rounded-xl bg-sky-50 text-sky-600 grid place-items-center shrink-0">
              <Wallet size={20} />
            </span>
            <div className="min-w-0">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-400 truncate">
                {isTutor ? "Giá trị ca dạy" : "Học phí giao dịch"}
              </p>
              <p className="text-lg sm:text-xl font-extrabold text-slate-900 truncate">
                {summary.totalAmount.toLocaleString("vi-VN")} ₫
              </p>
            </div>
          </div>
        </div>
      </div>

      <main className="max-w-6xl mx-auto px-6 pb-16">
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

        {/* Duyệt nhanh yêu cầu Kèm 1-1 theo tháng / gói (dành cho Gia sư) */}
        {isTutor && tutorAwaitingGroups.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-amber-200/90 p-4 mb-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Duyệt yêu cầu Kèm 1-1 theo tháng / gói</h2>
                <p className="text-xs text-slate-500">
                  Có {allTutorAwaiting.length} buổi học viên đặt theo yêu cầu đang chờ bạn xác nhận. Bạn có thể duyệt nhanh cả tháng hoặc duyệt tất cả.
                </p>
              </div>
              {allTutorAwaiting.length > 1 && (
                <button
                  type="button"
                  disabled={Boolean(approvingBatchKey)}
                  onClick={() => handleConfirmBatch("ALL", allTutorAwaiting.map((b) => b.bookingId))}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-55 text-white text-xs font-bold transition cursor-pointer"
                >
                  <CheckCircle2 size={14} />
                  {approvingBatchKey === "ALL" ? "Đang duyệt..." : `Duyệt tất cả (${allTutorAwaiting.length} buổi)`}
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {tutorAwaitingGroups.map((g) => (
                <div key={g.key} className="rounded-xl border border-amber-100 bg-amber-50/40 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900 truncate">{g.studentName}</span>
                    <span className="text-[11px] font-semibold text-amber-700 shrink-0">{g.items.length} buổi</span>
                  </div>
                  <p className="text-[11px] text-slate-600">{g.label}</p>
                  <button
                    type="button"
                    disabled={Boolean(approvingBatchKey)}
                    onClick={() => handleConfirmBatch(g.key, g.items.map((b) => b.bookingId))}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 disabled:opacity-55 text-white text-[11px] font-bold transition cursor-pointer"
                  >
                    {approvingBatchKey === g.key ? "Đang duyệt..." : `Duyệt cả tháng (${g.items.length} buổi)`}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Quản lý học phí & hủy theo tháng */}
        {!isTutor && monthGroups.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-4 mb-5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Thanh toán & Hủy theo tháng</h2>
                <p className="text-xs text-slate-500">
                  Có thể nộp từng tháng tiếp theo, nộp hết toàn bộ, hoặc hủy trọn cả tháng (không cần hủy lẻ từng buổi).
                </p>
              </div>
              {allPendingPay.length > 1 && monthGroups.filter((g) => g.pendingPay.length > 0).length > 1 && (
                <button
                  type="button"
                  onClick={() => goCheckoutList(allPendingPay)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-xs font-bold transition cursor-pointer"
                >
                  <CreditCard size={14} />
                  Nộp hết các tháng còn lại ({allPendingPay.length} buổi)
                </button>
              )}
            </div>
            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
              {monthGroups.map((g) => (
                <div key={g.ym} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-slate-900">{g.label}</span>
                    <span className="text-[11px] font-semibold text-slate-500">{g.items.length} buổi</span>
                  </div>
                  {g.pendingPay.length > 0 && (
                    <p className="text-[11px] text-amber-700 font-medium">
                      Chờ nộp: {g.pendingPay.length} buổi · {g.pendingAmount.toLocaleString("vi-VN")} ₫
                    </p>
                  )}
                  <div className="flex flex-wrap gap-1.5">
                    {g.pendingPay.length > 0 && (
                      <button
                        type="button"
                        onClick={() => goCheckoutList(g.pendingPay)}
                        className="px-2.5 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-[11px] font-bold transition cursor-pointer"
                      >
                        Nộp {g.shortLabel || g.label}
                      </button>
                    )}
                    {g.cancellable.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setCancelMonthGroup(g)}
                        className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-[11px] font-bold transition cursor-pointer"
                      >
                        Hủy cả tháng ({g.cancellable.length})
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Thanh lọc trạng thái */}
        <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-2 mb-6">
          <div className="flex items-center justify-between gap-3 overflow-x-auto">
            <div className="flex items-center gap-1.5">
              <span className="text-xs font-bold text-slate-500 px-3 flex items-center gap-1.5 shrink-0">
                <Filter size={13} className="text-brand-600" />
                Lọc:
              </span>
              {FILTERS.map((f) => {
                const active = filter === f.id && !selectedDate;
                return (
                  <button
                    key={f.id}
                    type="button"
                    onClick={() => {
                      setFilter(f.id);
                      setSelectedDate(null);
                    }}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-bold rounded-xl transition-all whitespace-nowrap cursor-pointer ${
                      active
                        ? "bg-brand-600 text-white shadow-sm"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                    }`}
                  >
                    <span>{f.label}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${
                        active ? "bg-white/20 text-white" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {filterCounts[f.id] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>

            {selectedDate && (
              <div className="flex items-center gap-2 pr-2 shrink-0">
                <span className="text-xs font-semibold text-brand-700 bg-brand-50 border border-brand-200 px-2.5 py-1 rounded-lg">
                  Đang lọc ngày: {selectedDate}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedDate(null)}
                  className="text-xs text-slate-500 hover:text-red-600 font-bold cursor-pointer"
                >
                  ✕ Hủy
                </button>
              </div>
            )}
          </div>
        </div>

        {error && (
          <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span>{error}</span>
            <button type="button" onClick={() => setError("")} className="text-red-400 hover:text-red-600 shrink-0" aria-label="Đóng thông báo">
              <X size={15} />
            </button>
          </div>
        )}
        {info && (
          <div className="mb-4 text-sm text-verified-600 bg-verified-50 border border-emerald-100 rounded-lg px-3.5 py-2.5 flex items-center justify-between gap-3">
            <span>{info}</span>
            <button type="button" onClick={() => setInfo("")} className="text-emerald-500 hover:text-emerald-700 shrink-0" aria-label="Đóng thông báo">
              <X size={15} />
            </button>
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
                }}
                isTutor={isTutor}
                userId={user?.userId}
              />
            )}
            {popupOpen && popupBooking && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 backdrop-blur-sm p-4"
                onClick={(e) => {
                  if (e.target === e.currentTarget) setPopupOpen(false);
                }}
              >
                <div className="bg-white rounded-3xl shadow-2xl w-full max-w-lg overflow-hidden border border-slate-200/80 animate-scale-in">
                  {/* Modal Hero Header */}
                  <div className="bg-hero text-white px-6 py-5 flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-lg sm:text-xl font-extrabold text-white truncate">
                        {popupBooking.subjectName || "Học kèm 1-1"}
                      </h3>
                      <p className="text-xs text-teal-100 mt-1">
                        {popupTeaching ? "Học viên: " : "Gia sư: "}
                        <strong className="text-white">
                          {(popupTeaching ? popupBooking.studentName : popupBooking.tutorName) || "—"}
                        </strong>
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setPopupOpen(false)}
                      aria-label="Đóng"
                      className="h-8 w-8 rounded-full bg-white/10 hover:bg-white/20 text-white grid place-items-center transition-colors cursor-pointer shrink-0"
                    >
                      <X size={16} />
                    </button>
                  </div>

                  <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                    {/* Thông tin lịch & giao dịch ký quỹ */}
                    <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-bold text-slate-500 uppercase tracking-wider">
                          Trạng thái &amp; Giao dịch
                        </span>
                        <span
                          className={`text-xs font-bold px-3 py-1 rounded-full border ${
                            popupBooking.status === "Confirmed"
                              ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                              : popupBooking.status === "Completed"
                              ? "bg-sky-50 text-sky-700 border-sky-200"
                              : popupBooking.status === "Pending" || popupBooking.status === "AwaitingTutor"
                              ? "bg-amber-50 text-amber-800 border-amber-200"
                              : "bg-slate-100 text-slate-600 border-slate-200"
                          }`}
                        >
                          {popupBooking.status === "Confirmed"
                            ? "Đã xác nhận"
                            : popupBooking.status === "Completed"
                            ? "Hoàn thành"
                            : popupBooking.status === "Pending" || popupBooking.status === "AwaitingTutor"
                            ? "Chờ xác nhận"
                            : popupBooking.status}
                        </span>
                      </div>

                      <div className="grid grid-cols-2 gap-3 text-sm pt-2 border-t border-slate-200/70">
                        <div>
                          <p className="text-[11px] text-slate-400 font-semibold">Ngày học</p>
                          <p className="font-bold text-slate-800">{popupBooking.scheduledDate}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-slate-400 font-semibold">Khung giờ</p>
                          <p className="font-bold text-slate-800">{popupBooking.startTime} – {popupBooking.endTime}</p>
                        </div>
                        {popupBooking.price != null && (
                          <div>
                            <p className="text-[11px] text-slate-400 font-semibold">Học phí</p>
                            <p className="font-extrabold text-brand-700">
                              {Number(popupBooking.price).toLocaleString("vi-VN")} ₫
                            </p>
                          </div>
                        )}
                        <div>
                          <p className="text-[11px] text-slate-400 font-semibold">Thanh toán PayOS</p>
                          <p className="inline-flex items-center gap-1 font-bold text-xs mt-0.5 text-slate-700">
                            <ShieldCheck size={13} className={popupBooking.paymentStatus === "Success" ? "text-emerald-600" : "text-amber-600"} />
                            {popupBooking.paymentStatus === "Success"
                              ? "Đã thanh toán (Ký quỹ)"
                              : popupBooking.paymentStatus === "Refunded"
                              ? "Đã hoàn tiền 100%"
                              : "Chưa thanh toán"}
                          </p>
                        </div>
                      </div>

                      {popupBooking.location && (
                        <p className="flex items-center gap-1.5 text-xs text-slate-600 pt-2 border-t border-slate-200/70">
                          <MapPin size={14} className="text-brand-600 shrink-0" />
                          <span>{popupBooking.location}</span>
                        </p>
                      )}
                    </div>

                    {/* Hành động chính cho ca dạy/học */}
                    <div className="space-y-2.5">
                      {renderBookingActions(popupBooking, true)}
                    </div>

                    {/* Nhắn tin & Báo cáo */}
                    <div className="pt-2 border-t border-slate-100">
                      <div className={`grid gap-2.5 ${popupTeaching ? "grid-cols-2" : "grid-cols-1"}`}>
                        <button
                          type="button"
                          onClick={async () => {
                            const other = popupTeaching ? popupBooking.studentId : popupBooking.tutorId;
                            const id = await openConversation(other, popupBooking.bookingId);
                            setPopupOpen(false);
                            navigate(`/messages?c=${id}`);
                          }}
                          className="w-full h-10 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:text-brand-700 hover:border-brand-300 hover:bg-brand-50/50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
                        >
                          <MessageCircle size={15} /> Nhắn tin
                        </button>
                        {popupTeaching && (
                          <button
                            type="button"
                            onClick={() =>
                              setReportModal({
                                targetType: "Student",
                                targetId: popupBooking.studentId,
                                targetName: `Học viên ${popupBooking.studentName || `#${popupBooking.studentId}`}`,
                                subInfo: `Buổi học môn ${popupBooking.subjectName} (${popupBooking.scheduledDate})`,
                              })
                            }
                            className="w-full h-10 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:text-red-600 hover:border-red-200 hover:bg-red-50/50 transition-colors flex items-center justify-center gap-2 cursor-pointer"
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
                      {(popupBooking.hasReview || reviewSent) ? (
                        <div className="rounded-xl border border-amber-100 bg-amber-50/70 p-4">
                          <div className="flex items-center justify-between mb-2">
                            <p className="text-xs font-semibold text-amber-800">
                              {popupTeaching ? "Đánh giá của học viên" : "Đánh giá của bạn"}
                            </p>
                            {popupTeaching && popupBooking.hasReview && (
                              <button
                                type="button"
                                onClick={() =>
                                  setReportModal({
                                    targetType: "Review",
                                    targetId: popupBooking.reviewId || popupBooking.bookingId,
                                    targetName: `Đánh giá của ${popupBooking.studentName || "học viên"} (${popupBooking.subjectName})`,
                                    subInfo:
                                      popupBooking.reviewComment ||
                                      `${popupBooking.reviewRating || reviewRating} sao`,
                                  })
                                }
                                className="text-[11px] font-semibold text-red-600 hover:text-red-700 flex items-center gap-1 hover:underline cursor-pointer"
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

                  {/* Báo cáo học tập & điểm danh */}
                  {(popupBooking.status === "Completed" || popupBooking.status === "Confirmed") && (
                    <div className="pt-2 border-t border-slate-100">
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
                              setInfo("Đã lưu báo cáo học tập & điểm danh.");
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
                            {reportSaving ? "Đang lưu..." : popupBooking.lessonReport ? "Cập nhật báo cáo" : "Gửi báo cáo"}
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
                          actions={renderBookingActions(b, false)}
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

        <ReportModal
          isOpen={Boolean(reportModal)}
          onClose={() => setReportModal(null)}
          targetType={reportModal?.targetType || "Review"}
          targetId={reportModal?.targetId}
          targetName={reportModal?.targetName || ""}
          subInfo={reportModal?.subInfo || ""}
        />

        <p className="text-xs text-slate-400 mt-6">
          Đến ngày học, hệ thống tự gửi thông báo nhắc cho học viên và gia sư.
        </p>

        {/* Confirm modal hủy cả tháng */}
        <ConfirmModal
          isOpen={Boolean(cancelMonthGroup)}
          onClose={() => !cancellingMonth && setCancelMonthGroup(null)}
          title={cancelMonthGroup ? `Xác nhận hủy cả ${cancelMonthGroup.label}` : "Xác nhận hủy tháng"}
          message={
            cancelMonthGroup
              ? `Bạn có chắc muốn hủy toàn bộ ${cancelMonthGroup.cancellable.length} buổi học trong ${cancelMonthGroup.label}? Các buổi đã thanh toán sẽ được hoàn tiền theo chính sách.`
              : ""
          }
          confirmLabel={cancellingMonth ? "Đang hủy..." : "Hủy cả tháng"}
          cancelLabel="Quay lại"
          onConfirm={handleConfirmCancelMonth}
          confirmVariant="destructive"
        />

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

        <Modal
          open={Boolean(scheduleChangeBooking)}
          onClose={() => {
            if (!scheduleChangeBusy) setScheduleChangeBooking(null);
          }}
          title="Gửi yêu cầu đổi lịch"
          description="Lịch hiện tại chỉ thay đổi sau khi bên còn lại chấp nhận."
        >
          {scheduleChangeBooking && (
            <form id="schedule-change-form" className="space-y-4" onSubmit={submitScheduleChange}>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
                <p className="text-xs font-semibold text-slate-500">Lịch hiện tại</p>
                <p className="mt-1 text-sm font-bold text-slate-800">
                  {formatScheduleDate(scheduleChangeBooking.scheduledDate)} · {scheduleChangeBooking.startTime}–{scheduleChangeBooking.endTime}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  {scheduleChangeBooking.subjectName} · {isTutor ? scheduleChangeBooking.studentName : scheduleChangeBooking.tutorName}
                </p>
              </div>
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Ngày mới" required>
                  {({ id }) => (
                    <Input
                      id={id}
                      type="date"
                      min={localTodayStr()}
                      value={scheduleChangeForm.newDate}
                      onChange={(e) => setScheduleChangeForm((current) => ({ ...current, newDate: e.target.value }))}
                      required
                    />
                  )}
                </Field>
                <Field label="Giờ bắt đầu" required>
                  {({ id }) => (
                    <Input
                      id={id}
                      type="time"
                      value={scheduleChangeForm.newStartTime}
                      onChange={(e) => setScheduleChangeForm((current) => ({ ...current, newStartTime: e.target.value }))}
                      required
                    />
                  )}
                </Field>
                <Field label="Giờ kết thúc" required>
                  {({ id }) => (
                    <Input
                      id={id}
                      type="time"
                      min={scheduleChangeForm.newStartTime || undefined}
                      value={scheduleChangeForm.newEndTime}
                      onChange={(e) => setScheduleChangeForm((current) => ({ ...current, newEndTime: e.target.value }))}
                      required
                    />
                  )}
                </Field>
              </div>
              <p className="text-xs text-slate-500">Thời lượng buổi học phải giữ nguyên so với lịch hiện tại.</p>
              <Field label="Lý do đổi lịch" hint="Không bắt buộc">
                {({ id }) => (
                  <textarea
                    id={id}
                    rows={3}
                    value={scheduleChangeForm.reason}
                    onChange={(e) => setScheduleChangeForm((current) => ({ ...current, reason: e.target.value }))}
                    className="input resize-y"
                    placeholder="Chia sẻ lý do để bên còn lại dễ cân nhắc"
                  />
                )}
              </Field>
              {scheduleChangeError && (
                <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">
                  {scheduleChangeError}
                </p>
              )}
              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setScheduleChangeBooking(null)}
                  disabled={scheduleChangeBusy}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  form="schedule-change-form"
                  disabled={scheduleChangeBusy}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-bold text-white hover:bg-brand-700 disabled:opacity-50"
                >
                  {scheduleChangeBusy && <Spinner size="sm" />}
                  Gửi yêu cầu đổi lịch
                </button>
              </div>
            </form>
          )}
        </Modal>

        <ConfirmModal
          isOpen={Boolean(scheduleAction)}
          onClose={() => {
            if (!scheduleActionBusy) setScheduleAction(null);
          }}
          title={
            scheduleAction?.type === "accept"
              ? "Xác nhận đổi lịch"
              : scheduleAction?.type === "reject"
                ? "Từ chối yêu cầu đổi lịch"
                : "Hủy yêu cầu đổi lịch"
          }
          message={
            scheduleAction?.type === "accept"
              ? "Khi xác nhận, hệ thống sẽ kiểm tra lịch trống của cả hai bên và chỉ cập nhật nếu không có xung đột."
              : scheduleAction?.type === "reject"
                ? "Lịch học chính thức sẽ được giữ nguyên."
                : "Yêu cầu đang chờ sẽ bị hủy và lịch học chính thức không thay đổi."
          }
          confirmLabel={
            scheduleAction?.type === "accept"
              ? "Chấp nhận đổi lịch"
              : scheduleAction?.type === "reject"
                ? "Từ chối"
                : "Hủy yêu cầu"
          }
          cancelLabel="Quay lại"
          onConfirm={handleScheduleAction}
          confirmVariant={scheduleAction?.type === "accept" ? "default" : "destructive"}
        />

        <Modal
          open={Boolean(absenceBooking)}
          onClose={() => {
            if (!absenceBusy) setAbsenceBooking(null);
          }}
          title="Gửi yêu cầu xin nghỉ"
          description="Yêu cầu xin nghỉ sẽ được gửi đến bên còn lại để xem xét và xác nhận."
        >
          {absenceBooking && (
            <form id="absence-request-form" className="space-y-4" onSubmit={submitAbsenceRequest}>
              <div className="rounded-xl border border-violet-100 bg-violet-50/50 p-3.5">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-violet-600">
                  Thông tin buổi học
                </p>
                <p className="mt-1 text-sm font-bold text-slate-900">
                  {formatScheduleDate(absenceBooking.scheduledDate)} · {absenceBooking.startTime}–{absenceBooking.endTime}
                </p>
                <p className="mt-0.5 text-xs text-slate-600">
                  {absenceBooking.subjectName} · {isTutor ? absenceBooking.studentName : absenceBooking.tutorName}
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-semibold text-slate-600">Chọn nhanh lý do phổ biến</p>
                <div className="flex flex-wrap gap-1.5">
                  {[
                    "Bận việc gia đình đột xuất",
                    "Vấn đề sức khỏe / bị ốm",
                    "Trùng lịch thi / lịch học ở trường",
                    "Có công việc cá nhân quan trọng",
                  ].map((preset) => {
                    const active = absenceReason.trim() === preset;
                    return (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => {
                          setAbsenceReason(preset);
                          setAbsenceError("");
                        }}
                        className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                          active
                            ? "border-violet-600 bg-violet-600 text-white"
                            : "border-slate-200 bg-white text-slate-600 hover:border-violet-300 hover:bg-violet-50/60 hover:text-violet-700"
                        }`}
                      >
                        {preset}
                      </button>
                    );
                  })}
                </div>
              </div>

              <Field
                label="Lý do xin nghỉ"
                required
                hint={`${absenceReason.length}/300 ký tự`}
              >
                {({ id }) => (
                  <textarea
                    id={id}
                    rows={4}
                    maxLength={300}
                    value={absenceReason}
                    onChange={(e) => {
                      setAbsenceReason(e.target.value);
                      if (absenceError) setAbsenceError("");
                    }}
                    className="input resize-y"
                    placeholder="Nhập rõ lý do bạn không thể tham gia buổi học này..."
                    required
                  />
                )}
              </Field>

              {absenceError && (
                <p role="alert" className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-sm text-red-600">
                  {absenceError}
                </p>
              )}

              <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                <button
                  type="button"
                  onClick={() => setAbsenceBooking(null)}
                  disabled={absenceBusy}
                  className="h-10 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  form="absence-request-form"
                  disabled={absenceBusy}
                  className="inline-flex h-10 items-center justify-center gap-2 rounded-xl bg-violet-600 px-4 text-sm font-bold text-white hover:bg-violet-700 disabled:opacity-50"
                >
                  {absenceBusy && <Spinner size="sm" />}
                  Gửi yêu cầu xin nghỉ
                </button>
              </div>
            </form>
          )}
        </Modal>
      </>
    )}
      </main>
    </div>
  );
}
