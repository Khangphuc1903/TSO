import { useEffect, useState, useMemo } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  ArrowLeft,
  Award,
  BadgeCheck,
  CalendarClock,
  Calendar,
  AlertCircle,
  GraduationCap,
  MapPin,
  MessageCircle,
  Phone,
  Wallet,
  ShoppingCart,
  CheckCircle2,
  ShieldCheck,
  Flag,
  ChevronLeft,
  ChevronRight,
  Clock,
} from "lucide-react";
import ReportModal from "../components/ReportModal";
import StarRating from "../components/StarRating";
import { avatarUrl, getUser, isLoggedIn, loginPath } from "../auth";
import { getSubjects, getTutorDetail } from "../api/tutorSearch";
import { createTutorReview, getEligibleReviewBookings, getTutorReviews, replyToReview } from "../api/reviews";
import { createBooking } from "../api/bookings";
import { openConversation } from "../api/study";
import { createReport } from "../api/admin";
import { wishlistApi } from "../api/wishlist";
import WishlistButton from "../components/WishlistButton";
import { useCart } from "../context/CartContext";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref, formatVnd, slotHours } from "../utils/format";
import StarfieldCanvas from "../components/StarfieldCanvas";

const DAY_LABELS = {
  0: "Chủ nhật",
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
  7: "Chủ nhật",
};

function formatDay(slot) {
  if (slot.specificDate) {
    const parts = String(slot.specificDate).split("-");
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return new Date(slot.specificDate).toLocaleDateString("vi-VN");
  }
  if (slot.dayOfWeek == null) return "Lịch linh hoạt";
  return `${DAY_LABELS[slot.dayOfWeek] || `Thứ ${slot.dayOfWeek}`}${slot.isRecurring ? " (hàng tuần)" : ""}`;
}

function localTodayStr() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, "0");
  const dd = String(now.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function isWithinMinAdvanceHours(dateStr, startTimeStr, minHours = 13) {
  if (!dateStr || !startTimeStr) return false;
  const start = new Date(`${dateStr}T${startTimeStr}:00`);
  if (Number.isNaN(start.getTime())) return false;
  return start.getTime() - Date.now() < minHours * 60 * 60 * 1000;
}

function formatDateKey(date) {
  const yyyy = date.getFullYear();
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

function addMonthsKeepDay(date, months) {
  return new Date(date.getFullYear(), date.getMonth() + months, 1);
}

function BookingAvailabilityCalendar({
  slots = [],
  busySlots = [],
  rangeStart = "",
  rangeEnd = "",
  selectedDate = "",
  onSelectDate,
  selectable = true,
}) {
  const [weekStart, setWeekStart] = useState(() => {
    const base = rangeStart ? new Date(`${rangeStart}T12:00:00`) : new Date();
    if (Number.isNaN(base.getTime())) return new Date();
    const mondayOffset = (base.getDay() + 6) % 7;
    base.setDate(base.getDate() - mondayOffset);
    base.setHours(12, 0, 0, 0);
    return base;
  });

  const todayKey = formatDateKey(new Date());
  const weekdays = ["Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7", "Chủ nhật"];

  useEffect(() => {
    if (!selectedDate) return;
    const d = new Date(`${selectedDate}T12:00:00`);
    if (Number.isNaN(d.getTime())) return;
    const offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    d.setHours(12, 0, 0, 0);
    setWeekStart(d);
  }, [selectedDate]);

  useEffect(() => {
    if (!rangeStart) return;
    const d = new Date(`${rangeStart}T12:00:00`);
    if (Number.isNaN(d.getTime())) return;
    const offset = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - offset);
    d.setHours(12, 0, 0, 0);
    setWeekStart(d);
  }, [rangeStart]);

  const slotsByDate = useMemo(() => {
    const map = {};
    for (const slot of slots) {
      if (slot.specificDate) {
        const dateKey = String(slot.specificDate).slice(0, 10);
        if (dateKey >= todayKey && (!rangeStart || dateKey >= rangeStart) && (!rangeEnd || dateKey <= rangeEnd) && !slot.isBooked) {
          const conflict = busySlots.some((busy) =>
            busy.scheduledDate === dateKey &&
            busy.startTime < slot.endTime &&
            busy.endTime > slot.startTime &&
            (busy.learningType !== "Group" || busy.sessionStatus === "Full")
          );
          if (!conflict) {
            if (!map[dateKey]) map[dateKey] = [];
            map[dateKey].push(slot);
          }
        }
      } else if (slot.isRecurring && slot.dayOfWeek != null) {
        const recurringEnd = rangeEnd || formatDateKey(addMonthsKeepDay(new Date(), 12));
        const recurringStart = rangeStart || todayKey;
        let d = new Date(`${recurringStart}T12:00:00`);
        const end = new Date(`${recurringEnd}T12:00:00`);
        for (; d <= end; d.setDate(d.getDate() + 1)) {
          const dateKey = formatDateKey(d);
          if (dateKey < todayKey) continue;
          const isoDay = d.getDay() === 0 ? 7 : d.getDay();
          if (isoDay !== Number(slot.dayOfWeek)) continue;
          if ((slot.bookedDates || []).includes(dateKey)) continue;
          const conflict = busySlots.some((busy) =>
            busy.scheduledDate === dateKey &&
            busy.startTime < slot.endTime &&
            busy.endTime > slot.startTime &&
            (busy.learningType !== "Group" || busy.sessionStatus === "Full")
          );
          if (!conflict) {
            if (!map[dateKey]) map[dateKey] = [];
            map[dateKey].push(slot);
          }
        }
      }
    }
    return map;
  }, [slots, busySlots, rangeStart, rangeEnd, todayKey]);

  const cells = useMemo(() => {
    return weekdays.map((label, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      const dateKey = formatDateKey(date);
      return { label, date, dateKey };
    });
  }, [weekStart]);

  const weekEnd = cells[cells.length - 1]?.dateKey || "";
  const minKey = rangeStart || todayKey;
  const maxKey = rangeEnd || "";

  const changeWeek = (delta) => {
    setWeekStart((current) => {
      const next = new Date(current);
      next.setDate(current.getDate() + delta * 7);
      const nextEnd = new Date(next);
      nextEnd.setDate(nextEnd.getDate() + 6);
      if (rangeStart && formatDateKey(nextEnd) < rangeStart) return current;
      if (rangeEnd && formatDateKey(next) > rangeEnd) return current;
      return next;
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100 bg-slate-50/70">
        <button type="button" onClick={() => changeWeek(-1)} className="p-1.5 rounded-lg hover:bg-white text-slate-600" aria-label="Tuần trước">
          <ChevronLeft size={17} />
        </button>
        <span className="text-xs sm:text-sm font-bold text-slate-800">
          {cells[0]?.date.toLocaleDateString("vi-VN")} - {cells[6]?.date.toLocaleDateString("vi-VN")}
        </span>
        <button type="button" onClick={() => changeWeek(1)} className="p-1.5 rounded-lg hover:bg-white text-slate-600" aria-label="Tuần sau">
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="grid grid-cols-7">
        {cells.map((cell) => {
          const daySlots = slotsByDate[cell.dateKey] || [];
          const isToday = cell.dateKey === todayKey;
          const isSelected = selectedDate === cell.dateKey;
          const inRange = cell.dateKey >= minKey && (!maxKey || cell.dateKey <= maxKey);
          const available = daySlots.length > 0 && inRange;
          const canSelect = selectable && available;
          return (
            <button
              key={cell.dateKey}
              type="button"
              disabled={!canSelect}
              onClick={() => canSelect && onSelectDate?.(cell.dateKey)}
              className={`min-h-[92px] border-r border-b border-slate-100 px-1 py-2 text-[10px] sm:text-xs transition ${
                canSelect ? "hover:bg-brand-50 cursor-pointer" : "cursor-not-allowed bg-slate-50/60"
              } ${isToday ? "ring-1 ring-inset ring-brand-300" : ""} ${
                isSelected ? "bg-brand-600 text-white ring-2 ring-inset ring-brand-300" : available ? "bg-emerald-50/50 text-slate-800" : "text-slate-400"
              }`}
            >
              <span className="block font-bold">{cell.label}</span>
              <span className="block mt-0.5">{cell.date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}</span>
              {daySlots.length > 0 ? (
                <span className="mt-1.5 block space-y-0.5">
                  {daySlots.slice(0, 2).map((slot) => {
                    const session = busySlots.find((busy) =>
                      busy.scheduledDate === cell.dateKey &&
                      busy.startTime < slot.endTime &&
                      busy.endTime > slot.startTime
                    );
                    const label = session?.learningType === "Group"
                      ? `${session.currentStudents}/${session.maxCapacity}`
                      : "1-1";
                    return (
                      <span key={slot.slotId} className={`block rounded px-0.5 ${isSelected ? "bg-white/15" : "text-emerald-700"}`}>
                        {slot.startTime}-{slot.endTime} · {label}
                      </span>
                    );
                  })}
                  {daySlots.length > 2 && <span className="block">+{daySlots.length - 2}</span>}
                </span>
              ) : (
                <span className="mt-2 block text-[9px]">Không có</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function getUpcomingDatesForSlot(slot, count = 4) {
  if (!slot || !slot.isRecurring || slot.dayOfWeek == null) return [];
  const targetDay = slot.dayOfWeek === 7 ? 0 : Number(slot.dayOfWeek);
  const bookedSet = new Set(Array.isArray(slot.bookedDates) ? slot.bookedDates : []);
  const results = [];
  const today = new Date();
  const currentDay = today.getDay();
  let diff = targetDay - currentDay;
  if (diff < 0) {
    diff += 7;
  } else if (diff === 0) {
    if (slot.startTime) {
      const [h, m] = slot.startTime.split(":").map(Number);
      const slotTime = new Date();
      slotTime.setHours(h || 0, m || 0, 0, 0);
      if (today >= slotTime) {
        diff = 7;
      }
    }
  }

  for (let i = 0; i < count; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() + diff + i * 7);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const dd = String(d.getDate()).padStart(2, "0");
    const dateStr = `${yyyy}-${mm}-${dd}`;
    results.push({
      dateStr,
      displayStr: `${dd}/${mm}/${yyyy}`,
      dayLabel: DAY_LABELS[targetDay] || `Thứ ${targetDay}`,
      isBooked: bookedSet.has(dateStr),
    });
  }
  return results;
}

export function checkDateMatchesSlot(slot, dateString) {
  if (!slot || !dateString) return { valid: true };
  if (!slot.isRecurring || slot.dayOfWeek == null) return { valid: true };
  const targetDay = slot.dayOfWeek === 7 ? 0 : Number(slot.dayOfWeek);
  const parts = dateString.split("-");
  if (parts.length !== 3) return { valid: true };
  const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
  const actualDay = d.getDay();
  const isMatch = actualDay === targetDay;
  return {
    valid: isMatch,
    actualDayLabel: DAY_LABELS[actualDay] || `Thứ ${actualDay}`,
    expectedDayLabel: DAY_LABELS[targetDay] || `Thứ ${targetDay}`,
  };
}

export default function TutorProfile() {
  const { tutorId } = useParams();
  const navigate = useNavigate();
  const user = getUser();
  const isStudent = (user?.role || "").toLowerCase() === "student";
  const isParent = (user?.role || "").toLowerCase() === "parent";
  const isOwnProfile = Number(user?.userId) === Number(tutorId);
  const canBook = (isStudent || isParent || (user?.role || "").toLowerCase() === "tutor") && !isOwnProfile;

  const [tutor, setTutor] = useState(null);
  const [summary, setSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const [formError, setFormError] = useState("");
  const [formOk, setFormOk] = useState("");
  const [savedWishlist, setSavedWishlist] = useState(false);
  const [flagOpen, setFlagOpen] = useState(false);
  const [flagReason, setFlagReason] = useState("Harassment");
  const [flagNote, setFlagNote] = useState("");
  const [flagMsg, setFlagMsg] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ bookingId: "", rating: 5, comment: "" });
  const [eligibleBookings, setEligibleBookings] = useState([]);
  const [replyDrafts, setReplyDrafts] = useState({});
  const [replyBusy, setReplyBusy] = useState(null);

  const { refreshCart } = useCart();
  const [bookingError, setBookingError] = useState("");
  const [bookingOk, setBookingOk] = useState("");
  const [bookingSubjectId, setBookingSubjectId] = useState("");
  const [allSubjects, setAllSubjects] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [scheduledDate, setScheduledDate] = useState("");
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingPrice, setBookingPrice] = useState("");
  const [bookingMode, setBookingMode] = useState("preset"); // "preset" | "custom"
  const [customStart, setCustomStart] = useState("18:00");
  const [customEnd, setCustomEnd] = useState("20:00");
  const [customBookingNotice, setCustomBookingNotice] = useState(null);
  const [addedToCartModal, setAddedToCartModal] = useState(false);
  const [lastAddedBooking, setLastAddedBooking] = useState(null);
  const [paymentType, setPaymentType] = useState("Online");
  const [isRecurringPackage, setIsRecurringPackage] = useState(false);
  const [recurringPattern, setRecurringPattern] = useState("246");
  const [recurringMonths, setRecurringMonths] = useState(1);
  const [recurringStart, setRecurringStart] = useState("18:00");
  const [recurringEnd, setRecurringEnd] = useState("20:00");
  const [customFrom, setCustomFrom] = useState("");
  const [customTo, setCustomTo] = useState("");
  const [learningType, setLearningType] = useState("Private");
  const [reportModal, setReportModal] = useState({ open: false, type: "Review", id: null, name: "", subInfo: "" });

  const loadAll = async () => {
    const [detail, reviews, sysSubjects] = await Promise.all([
      getTutorDetail(tutorId),
      getTutorReviews(tutorId),
      getSubjects().catch(() => []),
    ]);
    setTutor(detail);
    setSummary(reviews);
    setAllSubjects(sysSubjects || []);

    const role = (getUser()?.role || "").toLowerCase();
    if (isLoggedIn() && (role === "student" || role === "parent" || role === "tutor") && !isOwnProfile) {
      try {
        const eligible = await getEligibleReviewBookings(tutorId);
        setEligibleBookings(Array.isArray(eligible) ? eligible : []);
        if (eligible?.length && !form.bookingId) {
          setForm((p) => ({ ...p, bookingId: String(eligible[0].bookingId) }));
        }
      } catch {
        setEligibleBookings([]);
      }
    } else {
      setEligibleBookings([]);
    }

    const available = detail.subjectDetails?.length > 0 ? detail.subjectDetails : (sysSubjects || []);
    if (!bookingSubjectId && available.length > 0) {
      setBookingSubjectId(String(available[0].subjectId));
    }
  };

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      setLoading(true);
      setError("");
      try {
        await loadAll();
      } catch (err) {
        if (!cancelled) {
          setError(err.response?.data?.message || "Không tải được hồ sơ gia sư.");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    load();
    if (isLoggedIn() && !isOwnProfile) {
      wishlistApi
        .ids()
        .then((ids) => {
          if (!cancelled) setSavedWishlist((ids || []).map(Number).includes(Number(tutorId)));
        })
        .catch(() => {});
    } else {
      setSavedWishlist(false);
    }
    return () => {
      cancelled = true;
    };
  }, [tutorId]);

  const computeCustomHours = (startStr, endStr) => {
    if (!startStr || !endStr) return 0;
    const [sh, sm] = String(startStr).split(":").map(Number);
    const [eh, em] = String(endStr).split(":").map(Number);
    const mins = eh * 60 + (em || 0) - (sh * 60 + (sm || 0));
    return mins > 0 ? mins / 60 : 0;
  };

  useEffect(() => {
    if (!tutor) return;
    const rate = Number(tutor.hourlyRate ?? tutor.hourlyRateMin ?? tutor.hourlyRateMax ?? 0);
    if (bookingMode === "custom") {
      const h = computeCustomHours(customStart, customEnd);
      setBookingPrice(h > 0 ? String(Math.round(h * rate)) : "0");
      return;
    }
    if (isRecurringPackage) {
      const h = computeCustomHours(recurringStart, recurringEnd);
      setBookingPrice(h > 0 ? String(Math.round(h * rate)) : "0");
      return;
    }
    if (!selectedSlot) return;
    const hours = slotHours(selectedSlot);
    setBookingPrice(String(Math.round(hours * rate)));
  }, [selectedSlot, tutor, bookingMode, customStart, customEnd, isRecurringPackage, recurringStart, recurringEnd]);

  const handleReview = async (e) => {
    e.preventDefault();
    setFormError("");
    setFormOk("");
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }
    setSubmitting(true);
    try {
      const data = await createTutorReview(tutorId, {
        bookingId: form.bookingId ? Number(form.bookingId) : undefined,
        rating: Number(form.rating),
        comment: form.comment.trim() || null,
      });
      setSummary(data);
      setFormOk("Gửi đánh giá thành công.");
      setForm((prev) => ({ ...prev, comment: "" }));
      const eligible = await getEligibleReviewBookings(tutorId).catch(() => []);
      setEligibleBookings(Array.isArray(eligible) ? eligible : []);
      setForm((prev) => ({
        ...prev,
        bookingId: eligible?.[0] ? String(eligible[0].bookingId) : "",
      }));
    } catch (err) {
      setFormError(err.response?.data?.message || "Không gửi được đánh giá.");
    } finally {
      setSubmitting(false);
    }
  };

  const dateValidation = useMemo(
    () => checkDateMatchesSlot(selectedSlot, scheduledDate),
    [selectedSlot, scheduledDate]
  );

  const upcomingDates = useMemo(
    () => (selectedSlot ? getUpcomingDatesForSlot(selectedSlot, 4) : []),
    [selectedSlot]
  );

  const firstOpenDateStr = useMemo(
    () => upcomingDates.find((u) => !u.isBooked)?.dateStr || "",
    [upcomingDates]
  );

  const selectedDateIsBooked = useMemo(() => {
    if (!selectedSlot?.isRecurring || !scheduledDate) return false;
    return Array.isArray(selectedSlot.bookedDates) && selectedSlot.bookedDates.includes(scheduledDate);
  }, [selectedSlot, scheduledDate]);

  const presetTooClose = useMemo(() => {
    if (bookingMode !== "preset" || !selectedSlot) return false;
    const effectiveDate = selectedSlot.specificDate
      ? String(selectedSlot.specificDate).slice(0, 10)
      : scheduledDate;
    return isWithinMinAdvanceHours(effectiveDate, selectedSlot.startTime, 13);
  }, [bookingMode, selectedSlot, scheduledDate]);

  const customTimeCheck = useMemo(() => {
    if (bookingMode !== "custom") return { valid: true, message: "", overlap: null, matchesPreset: false };
    if (!scheduledDate) return { valid: false, message: "Vui lòng chọn ngày học.", overlap: null, matchesPreset: false };
    const todayStr = localTodayStr();
    if (scheduledDate < todayStr) {
      return { valid: false, message: "Không thể chọn ngày trong quá khứ.", overlap: null, matchesPreset: false };
    }
    if (customFrom && scheduledDate < customFrom) {
      return { valid: false, message: "Ngày học phải nằm trong khoảng Từ ngày - Đến ngày.", overlap: null, matchesPreset: false };
    }
    if (customTo && scheduledDate > customTo) {
      return { valid: false, message: "Ngày học phải nằm trong khoảng Từ ngày - Đến ngày.", overlap: null, matchesPreset: false };
    }
    if (!customStart || !customEnd || customEnd <= customStart) {
      return { valid: false, message: "Giờ kết thúc phải sau giờ bắt đầu.", overlap: null, matchesPreset: false };
    }
    const h = computeCustomHours(customStart, customEnd);
    if (h < 0.5 || h > 8) {
      return { valid: false, message: "Thời lượng mỗi buổi từ 30 phút đến 8 giờ.", overlap: null, matchesPreset: false };
    }
    if (scheduledDate === todayStr) {
      const now = new Date();
      const nowTimeStr = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      if (customStart <= nowTimeStr) {
        return { valid: false, message: "Giờ bắt đầu hôm nay đã qua.", overlap: null, matchesPreset: false };
      }
    }
    if (isWithinMinAdvanceHours(scheduledDate, customStart, 13)) {
      return {
        valid: false,
        message: "Không thể đặt lịch trong vòng 13 giờ trước khi buổi học bắt đầu.",
        overlap: null,
        matchesPreset: false,
      };
    }
    const busyList = Array.isArray(tutor?.busySlots) ? tutor.busySlots : [];
    const overlap = busyList.find(
      (b) =>
        b.scheduledDate === scheduledDate &&
        b.startTime < customEnd &&
        b.endTime > customStart &&
        (learningType === "Private" || b.learningType !== "Group" || b.sessionStatus === "Full")
    );
    const parts = scheduledDate.split("-");
    const pickedDate = parts.length === 3 ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])) : null;
    const isoDay = pickedDate ? (pickedDate.getDay() === 0 ? 7 : pickedDate.getDay()) : null;
    const presetList = Array.isArray(tutor?.availableSlots) ? tutor.availableSlots : [];
    const matchesPreset = presetList.some((s) => {
      const sameTime = s.startTime === customStart && s.endTime === customEnd;
      if (!sameTime) return false;
      if (s.specificDate) return String(s.specificDate).startsWith(scheduledDate);
      return s.isRecurring && Number(s.dayOfWeek) === isoDay;
    });
    return { valid: !overlap, message: "", overlap: overlap || null, matchesPreset };
  }, [bookingMode, scheduledDate, customStart, customEnd, customFrom, customTo, tutor, learningType]);

  const customRangeOptions = useMemo(() => {
    if (!tutor || !customFrom || !customTo || customTo < customFrom) return [];
    const todayKey = localTodayStr();
    const busyList = Array.isArray(tutor.busySlots) ? tutor.busySlots : [];
    const slots = Array.isArray(tutor.availableSlots) ? tutor.availableSlots : [];
    const output = [];
    for (const slot of slots) {
      if (slot.specificDate) {
        const dateKey = String(slot.specificDate).slice(0, 10);
        if (dateKey >= todayKey && dateKey >= customFrom && dateKey <= customTo && !slot.isBooked) {
          const conflict = busyList.some((b) =>
            b.scheduledDate === dateKey &&
            b.startTime < slot.endTime &&
            b.endTime > slot.startTime &&
            (learningType === "Private" || b.learningType !== "Group" || b.sessionStatus === "Full")
          );
          if (!conflict) output.push({ dateKey, ...slot });
        }
      } else if (slot.isRecurring && slot.dayOfWeek != null) {
        const start = new Date(`${customFrom}T12:00:00`);
        const end = new Date(`${customTo}T12:00:00`);
        for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 1)) {
          const dateKey = formatDateKey(d);
          if (dateKey < todayKey) continue;
          const isoDay = d.getDay() === 0 ? 7 : d.getDay();
          if (isoDay !== Number(slot.dayOfWeek)) continue;
          const booked = Array.isArray(slot.bookedDates) && slot.bookedDates.includes(dateKey);
          const conflict = busyList.some((b) =>
            b.scheduledDate === dateKey &&
            b.startTime < slot.endTime &&
            b.endTime > slot.startTime &&
            (learningType === "Private" || b.learningType !== "Group" || b.sessionStatus === "Full")
          );
          if (!booked && !conflict) output.push({ dateKey, ...slot });
        }
      }
    }
    return output;
  }, [tutor, customFrom, customTo, learningType]);

  const customRangeSlotsByDate = useMemo(() => {
    const map = {};
    for (const slot of customRangeOptions) {
      if (!map[slot.dateKey]) map[slot.dateKey] = [];
      map[slot.dateKey].push(slot);
    }
    return map;
  }, [customRangeOptions]);

  const customRecurringPreview = useMemo(() => {
    if (bookingMode !== "custom" || !scheduledDate || !customFrom || !customTo || !customStart || !customEnd || customEnd <= customStart) {
      return { available: [], conflicts: [] };
    }
    const start = new Date(`${scheduledDate}T12:00:00`);
    const end = new Date(`${customTo}T12:00:00`);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || start > end) {
      return { available: [], conflicts: [] };
    }
    const isoDay = start.getDay() === 0 ? 7 : start.getDay();
    const busyList = Array.isArray(tutor?.busySlots) ? tutor.busySlots : [];
    const availableSlots = customRangeSlotsByDate;
    const available = [];
    const conflicts = [];
    for (let d = new Date(start); d <= end; d.setDate(d.getDate() + 7)) {
      const dateKey = formatDateKey(d);
      if ((d.getDay() === 0 ? 7 : d.getDay()) !== isoDay) continue;
      if (dateKey < localTodayStr()) continue;
      if (isWithinMinAdvanceHours(dateKey, customStart, 13)) {
        conflicts.push({ dateKey, reason: "Không đủ 13 giờ trước buổi học" });
        continue;
      }
      const hasExactSlot = (availableSlots[dateKey] || []).some((slot) =>
        slot.startTime === customStart && slot.endTime === customEnd
      );
      const conflict = busyList.find((busy) =>
        busy.scheduledDate === dateKey &&
        busy.startTime < customEnd &&
        busy.endTime > customStart &&
        (learningType === "Private" || busy.learningType !== "Group" || busy.sessionStatus === "Full")
      );
      if (conflict) {
        conflicts.push({ dateKey, reason: `${conflict.startTime}-${conflict.endTime}` });
      } else if (!hasExactSlot) {
        conflicts.push({ dateKey, reason: "Khung giờ không còn khả dụng" });
      } else {
        available.push(dateKey);
      }
    }
    return { available, conflicts };
  }, [bookingMode, scheduledDate, customFrom, customTo, customStart, customEnd, tutor, customRangeSlotsByDate, learningType]);

  const recurringOverview = useMemo(() => {
    if (!isRecurringPackage) return [];
    const patternDays = recurringPattern === "246"
      ? new Set([1, 3, 5])
      : recurringPattern === "357"
        ? new Set([2, 4, 6])
        : new Set();
    if (patternDays.size === 0) return [];
    const start = scheduledDate ? new Date(`${scheduledDate}T12:00:00`) : new Date();
    if (Number.isNaN(start.getTime())) return [];
    const end = new Date(start);
    end.setMonth(end.getMonth() + Number(recurringMonths));
    const dates = [];
    for (let d = new Date(start); d < end; d.setDate(d.getDate() + 1)) {
      const isoDay = d.getDay() === 0 ? 7 : d.getDay();
      if (patternDays.has(isoDay)) dates.push(formatDateKey(d));
    }
    return dates;
  }, [isRecurringPackage, recurringPattern, recurringMonths, scheduledDate]);

  const handleSelectSlot = (slot) => {
    setBookingMode("preset");
    setCustomBookingNotice(null);
    setSelectedSlot(slot);
    setBookingError("");
    setBookingOk("");
    if (slot.specificDate) {
      const parts = String(slot.specificDate).split("-");
      if (parts.length === 3) {
        setScheduledDate(`${parts[0]}-${parts[1]}-${parts[2].slice(0, 2)}`);
      } else {
        const d = new Date(slot.specificDate);
        const yyyy = d.getFullYear();
        const mm = String(d.getMonth() + 1).padStart(2, "0");
        const dd = String(d.getDate()).padStart(2, "0");
        setScheduledDate(`${yyyy}-${mm}-${dd}`);
      }
    } else if (slot.isRecurring && slot.dayOfWeek != null) {
      const list = getUpcomingDatesForSlot(slot, 6);
      const firstOpen = list.find((item) => !item.isBooked) || list[0];
      setScheduledDate(firstOpen ? firstOpen.dateStr : "");
    }
  };

  const handleBook = async (e, isDirectCheckout = true) => {
    if (e && e.preventDefault) e.preventDefault();
    setBookingError("");
    setBookingOk("");
    setCustomBookingNotice(null);
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }

    if (bookingMode === "custom") {
      if (!customTimeCheck.valid) {
        setBookingError(
          customTimeCheck.overlap
            ? `Đã trùng lịch với gia sư (${customTimeCheck.overlap.startTime}–${customTimeCheck.overlap.endTime} ngày ${scheduledDate}). Vui lòng chọn giờ khác.`
            : customTimeCheck.message || "Vui lòng kiểm tra lại ngày và giờ học."
        );
        return;
      }
      setBookingLoading(true);
      try {
        const res = await createBooking({
          tutorId: Number(tutorId),
          slotId: null,
          subjectId: Number(bookingSubjectId),
          scheduledDate,
          startTime: customStart,
          endTime: customEnd,
          price: bookingPrice === "" ? undefined : Number(bookingPrice),
          paymentType,
          isRecurringPackage: true,
          recurringEndDate: customTo,
          learningType,
        });
        await refreshCart();
        setCustomBookingNotice({
          message:
            res.message ||
            "Đã đặt lịch theo yêu cầu — cần đợi gia sư xác nhận. Đơn đã được thêm vào giỏ hàng ở trạng thái chờ.",
          bookingId: res.booking?.bookingId,
        });
        const detail = await getTutorDetail(tutorId);
        setTutor(detail);
      } catch (err) {
        if (err.response?.status === 401) {
          setBookingError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đặt lịch.");
          return;
        }
        setBookingError(err.response?.data?.message || "Không gửi được yêu cầu đặt lịch.");
      } finally {
        setBookingLoading(false);
      }
      return;
    }

    if (!selectedSlot) {
      setBookingError("Hãy chọn một khung giờ trống.");
      return;
    }
    if (isRecurringPackage && (recurringEnd <= recurringStart)) {
      setBookingError("Giờ kết thúc lịch định kỳ phải sau giờ bắt đầu.");
      return;
    }
    if (isRecurringPackage) {
      const patternDays = recurringPattern === "246" ? new Set([1, 3, 5]) : new Set([2, 4, 6]);
      const slotDay = selectedSlot.dayOfWeek == null ? null : Number(selectedSlot.dayOfWeek);
      if (slotDay == null || !patternDays.has(slotDay)) {
        setBookingError("Khung giờ đã chọn không thuộc thứ trong lịch định kỳ. Vui lòng chọn khung giờ tương ứng.");
        return;
      }
      const conflict = (tutor?.busySlots || []).some((b) =>
        b.startTime < recurringEnd &&
        b.endTime > recurringStart &&
        (learningType === "Private" || b.learningType !== "Group" || b.sessionStatus === "Full")
      );
      if (conflict) {
        setBookingError("Khung giờ định kỳ có xung đột với lịch của gia sư. Vui lòng đổi thứ hoặc giờ.");
        return;
      }
    }
    setBookingLoading(true);
    try {
      const payload = {
        tutorId: Number(tutorId),
        slotId: selectedSlot.slotId,
        subjectId: Number(bookingSubjectId),
        price: bookingPrice === "" ? undefined : Number(bookingPrice),
        paymentType,
        isRecurringPackage,
        recurringWeekPattern: isRecurringPackage ? recurringPattern : undefined,
        recurringMonths: isRecurringPackage ? recurringMonths : 1,
        startTime: isRecurringPackage ? recurringStart : undefined,
        endTime: isRecurringPackage ? recurringEnd : undefined,
        learningType,
      };
      if (selectedSlot.isRecurring && !selectedSlot.specificDate) {
        if (!scheduledDate) {
          setBookingError("Khung giờ hàng tuần cần chọn ngày học.");
          setBookingLoading(false);
          return;
        }
        if (!dateValidation.valid) {
          setBookingError(
            `Ngày đã chọn (${dateValidation.actualDayLabel}) không khớp với lịch (${dateValidation.expectedDayLabel}) của khung giờ này. Vui lòng chọn một ngày ${dateValidation.expectedDayLabel}.`
          );
          setBookingLoading(false);
          return;
        }
        if (selectedDateIsBooked) {
          setBookingError("Khung giờ ngày này đã có người đặt. Vui lòng chọn ngày khác.");
          setBookingLoading(false);
          return;
        }
        payload.scheduledDate = scheduledDate;
      }
      const res = await createBooking(payload);
      await refreshCart();

      if (isDirectCheckout) {
        setBookingOk(`${res.message || "Đặt lịch thành công!"} Đang chuyển đến trang thanh toán...`);
        setForm((p) => ({ ...p, bookingId: String(res.booking?.bookingId || p.bookingId) }));
        if (res.booking?.bookingId) {
          setTimeout(() => {
            navigate(`/checkout/${res.booking.bookingId}`);
          }, 600);
        }
      } else {
        const foundSubject = (tutor?.subjectDetails || []).find((s) => String(s.subjectId) === String(bookingSubjectId));
        setLastAddedBooking({
          ...res.booking,
          tutorName: tutor?.name,
          subjectName: foundSubject?.subjectName || "Môn học",
        });
        setAddedToCartModal(true);
      }

      const detail = await getTutorDetail(tutorId);
      setTutor(detail);
      setSelectedSlot(null);
    } catch (err) {
      if (err.response?.status === 401) {
        setBookingError("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại để tiếp tục đặt lịch.");
        return;
      }
      const serverMsg =
        err.response?.data?.message ||
        err.response?.data?.title ||
        (err.response?.data?.errors ? Object.values(err.response.data.errors).flat().join(", ") : null) ||
        (err.message === "Network Error"
          ? "Không thể kết nối đến máy chủ. Vui lòng kiểm tra lại dịch vụ backend."
          : null) ||
        err.message ||
        "Không đặt được lịch. Vui lòng thử lại sau.";
      setBookingError(serverMsg);
    } finally {
      setBookingLoading(false);
    }
  };

  const average = Number(summary?.averageRating ?? tutor?.rating ?? 0);
  const total = summary?.totalReviews ?? tutor?.reviews ?? 0;
  const reviews = Array.isArray(summary?.reviews) ? summary.reviews : [];
  const slots = Array.isArray(tutor?.availableSlots) ? tutor.availableSlots : [];
  const certificates = Array.isArray(tutor?.certificates) ? tutor.certificates : [];
  const locationText = [tutor?.address, tutor?.district, tutor?.city].filter(Boolean).join(", ");
  const hours =
    bookingMode === "custom"
      ? computeCustomHours(customStart, customEnd)
      : isRecurringPackage
        ? computeCustomHours(recurringStart, recurringEnd)
        : selectedSlot
          ? slotHours(selectedSlot)
          : 0;
  const hourlyRate = Number(tutor?.hourlyRate ?? tutor?.hourlyRateMin ?? tutor?.hourlyRateMax ?? tutor?.price ?? 0);
  const sessionPrice = Math.round(hours * hourlyRate);
  const priceText = formatVnd(hourlyRate);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80 pb-16">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={75} shootingStars />
        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 pt-6 pb-16">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/tutors"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-200 hover:text-white transition-colors"
            >
              <ArrowLeft size={16} />
              Quay lại danh sách gia sư
            </Link>
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 bg-white/10 border border-white/15 backdrop-blur-sm px-3 py-1 rounded-full">
              <ShieldCheck size={13} />
              Hồ sơ gia sư TSGTutor
            </span>
          </div>
        </div>
      </section>

      <main className="relative z-20 max-w-[1440px] mx-auto px-4 sm:px-8 -mt-10">
        {error && (
          <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3 shadow-xs">
            {error}
          </div>
        )}

        {loading || !tutor ? (
          <div className="bg-white rounded-2xl border border-slate-200/80 p-8 shadow-sm text-slate-500">
            Đang tải hồ sơ gia sư...
          </div>
        ) : (
          <>
            <div className="bg-white rounded-2xl border border-slate-200/80 shadow-sm p-6 sm:p-7 mb-6">
              <div className="flex flex-col sm:flex-row items-start gap-5">
                <img
                  src={tutor.photoUrl || avatarUrl(tutor.name)}
                  alt={tutor.name}
                  className="h-24 w-24 rounded-full object-cover ring-4 ring-brand-50"
                />
                <div className="flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-2xl font-bold text-slate-900">{tutor.name}</h1>
                    {tutor.tier && (
                      <span className="inline-flex items-center gap-1 text-xs font-medium bg-verified-50 text-verified-600 px-2 py-1 rounded-full">
                        <BadgeCheck size={12} />
                        {tutor.tier === "Verified" ? "Đã xác thực" : tutor.tier}
                      </span>
                    )}
                  </div>
                  <p className="text-sm text-slate-500 mt-1">
                    {[tutor.university, tutor.degree].filter(Boolean).join(" • ") || "Hồ sơ gia sư"}
                  </p>
                  <div className="flex items-center gap-3 mt-3">
                    <StarRating value={average} readOnly />
                    <span className="text-sm font-semibold text-slate-800">{average.toFixed(2)}</span>
                    <span className="text-sm text-slate-400">{total} đánh giá</span>
                    {!isOwnProfile && (
                      <div className="ml-auto flex items-center gap-3">
                      <WishlistButton tutorId={Number(tutorId)} saved={savedWishlist} onChange={setSavedWishlist} />
                      <button
                        type="button"
                        onClick={async () => {
                          if (!isLoggedIn()) {
                            return navigate(loginPath(`${window.location.pathname}${window.location.search}`));
                          }
                          try {
                            const id = await openConversation(Number(tutorId));
                            if (!id) return;
                            navigate(`/messages?c=${id}`);
                          } catch {
                            /* phiên vẫn còn; không đẩy về trang đăng nhập */
                          }
                        }}
                        className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:underline"
                      >
                        <MessageCircle size={16} /> Nhắn tin
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!isLoggedIn()) return navigate("/login");
                          setReportModal({
                            open: true,
                            type: "Tutor",
                            id: tutorId,
                            name: tutor.name,
                            subInfo: locationText,
                          });
                        }}
                        className="inline-flex items-center gap-1 text-sm font-medium text-red-600 hover:text-red-700 hover:underline"
                      >
                        <Flag size={14} />
                        Báo cáo
                      </button>
                      </div>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2 mt-4">
                    {(tutor.tags || []).map((tag) => (
                      <span key={tag} className="text-xs bg-brand-50 text-brand-700 px-2 py-1 rounded-md">
                        {tag}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-6">
                <InfoChip icon={<Award size={16} />} label="Kinh nghiệm" value={`${tutor.yearsOfExperience || 0} năm`} />
                <InfoChip icon={<Wallet size={16} />} label="Học phí" value={`${priceText} / giờ`} />
                <InfoChip icon={<GraduationCap size={16} />} label="Hình thức" value={tutor.teachingMode === "Both" ? "Online & Offline" : tutor.teachingMode || "—"} />
                <InfoChip icon={<MapPin size={16} />} label="Khu vực" value={locationText || "—"} />
              </div>
            </div>

            <div className="grid lg:grid-cols-[1fr_390px] gap-6 items-start">
              <div className="space-y-6">
                <section className="bg-white rounded-2xl border border-slate-100 p-6">
                  <h2 className="font-semibold text-slate-900 mb-3">Giới thiệu</h2>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {tutor.bio || "Gia sư chưa cập nhật phần giới thiệu."}
                  </p>
                  {isLoggedIn() && tutor.phoneNumber && (
                    <p className="flex items-center gap-2 text-sm text-slate-500 mt-4">
                      <Phone size={14} /> {tutor.phoneNumber}
                    </p>
                  )}
                </section>

                <section className="bg-white rounded-2xl border border-slate-100 p-6">
                  <div className="flex items-center gap-2 mb-4">
                    <CalendarClock size={18} className="text-brand-600" />
                    <h2 className="font-semibold text-slate-900">Lịch trống</h2>
                  </div>

                  {slots.length === 0 ? (
                    <p className="text-sm text-slate-500">Gia sư chưa mở khung giờ trống.</p>
                  ) : (
                    <div className="grid md:grid-cols-[minmax(280px,1fr)_220px] gap-4">
                      <BookingAvailabilityCalendar
                        slots={slots}
                        busySlots={tutor?.busySlots || []}
                        selectedDate={scheduledDate}
                        onSelectDate={(dateKey) => setScheduledDate(dateKey)}
                      />
                      <div className="space-y-2">
                        <p className="text-xs font-semibold text-slate-600">
                          {scheduledDate ? `Khung giờ ngày ${scheduledDate.split("-").reverse().join("/")}` : "Chọn một ngày còn trống"}
                        </p>
                        {(() => {
                          if (!scheduledDate) return <p className="text-xs text-slate-400">Ngày có lịch trống được đánh dấu xanh.</p>;
                          const dateSlots = slots.filter((slot) => {
                            if (slot.specificDate) return String(slot.specificDate).slice(0, 10) === scheduledDate;
                            if (slot.isRecurring && slot.dayOfWeek != null) {
                              const d = new Date(`${scheduledDate}T12:00:00`);
                              const isoDay = d.getDay() === 0 ? 7 : d.getDay();
                              return Number(slot.dayOfWeek) === isoDay && !(slot.bookedDates || []).includes(scheduledDate);
                            }
                            return false;
                          }).filter((slot) => !(tutor?.busySlots || []).some((b) =>
                            b.scheduledDate === scheduledDate &&
                            b.startTime < slot.endTime &&
                            b.endTime > slot.startTime &&
                            (learningType === "Private" || b.learningType !== "Group" || b.sessionStatus === "Full")
                          ));
                          if (dateSlots.length === 0) return <p className="text-xs text-slate-400">Không còn khung giờ khả dụng.</p>;
                          return dateSlots.map((slot) => (
                            <button
                              key={slot.slotId}
                              type="button"
                              onClick={() => handleSelectSlot(slot)}
                              className={`w-full text-left rounded-xl border px-3 py-2.5 transition ${
                                selectedSlot?.slotId === slot.slotId
                                  ? "border-brand-600 bg-brand-50 shadow-sm"
                                  : "border-slate-200 hover:border-brand-300"
                              }`}
                            >
                              <span className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                                <Clock size={14} className="text-brand-600" />
                                {slot.startTime} – {slot.endTime}
                              </span>
                              <span className="block text-[11px] text-slate-500 mt-1">
                                {slotHours(slot)} giờ • {formatVnd(Math.round(slotHours(slot) * (tutor?.hourlyRate ?? tutor?.hourlyRateMin ?? 0)))}
                              </span>
                            </button>
                          ));
                        })()}
                      </div>
                    </div>
                  )}
                </section>

                <section className="bg-white rounded-2xl border border-slate-100 p-6">
                  <h2 className="font-semibold text-slate-900 mb-4">Đánh giá từ học viên</h2>
                  {reviews.length === 0 ? (
                    <p className="text-slate-500 text-sm">Chưa có đánh giá nào.</p>
                  ) : (
                    <ul className="space-y-4">
                      {reviews.map((item) => (
                        <li key={item.reviewId} className="border-b border-slate-100 last:border-0 pb-4 last:pb-0">
                          <div className="flex items-center justify-between gap-3">
                            <p className="font-medium text-slate-900">{item.reviewerName}</p>
                            <div className="flex items-center gap-3">
                              <span className="text-xs text-slate-400">
                                {item.createdAt ? new Date(item.createdAt).toLocaleDateString("vi-VN") : ""}
                              </span>
                              {isOwnProfile && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReportModal({
                                      open: true,
                                      type: "Review",
                                      id: item.reviewId,
                                      name: `Đánh giá của ${item.reviewerName}`,
                                      subInfo: item.comment || `Đánh giá ${item.rating} sao`,
                                    });
                                  }}
                                  className="text-[11px] text-slate-400 hover:text-red-600 font-semibold flex items-center gap-1 transition-colors hover:underline"
                                  title="Báo cáo đánh giá này sai sự thật cho Admin"
                                >
                                  <Flag size={11} />
                                  Báo cáo sai sự thật
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="mt-1">
                            <StarRating value={item.rating} readOnly size={16} />
                          </div>
                          {item.comment && <p className="text-sm text-slate-600 mt-2">{item.comment}</p>}
                          {item.tutorReply && (
                            <p className="text-sm text-slate-500 mt-2 bg-slate-50 rounded-lg px-3 py-2">
                              <span className="font-medium text-slate-700">Gia sư trả lời: </span>
                              {item.tutorReply}
                            </p>
                          )}
                          {isOwnProfile && (
                            <form
                              className="mt-2 flex gap-2"
                              onSubmit={async (e) => {
                                e.preventDefault();
                                const reply = (replyDrafts[item.reviewId] || "").trim();
                                if (!reply) return;
                                setReplyBusy(item.reviewId);
                                try {
                                  const data = await replyToReview(item.reviewId, reply);
                                  setSummary(data);
                                  setReplyDrafts((prev) => ({ ...prev, [item.reviewId]: "" }));
                                } catch (err) {
                                  setFormError(err.response?.data?.message || "Không gửi được phản hồi.");
                                } finally {
                                  setReplyBusy(null);
                                }
                              }}
                            >
                              <input
                                className="flex-1 h-9 border rounded-lg px-2 text-sm"
                                placeholder="Trả lời đánh giá..."
                                value={replyDrafts[item.reviewId] || ""}
                                onChange={(e) =>
                                  setReplyDrafts((prev) => ({ ...prev, [item.reviewId]: e.target.value }))
                                }
                              />
                              <button
                                disabled={replyBusy === item.reviewId}
                                className="h-9 px-3 rounded-lg bg-slate-900 text-white text-xs disabled:opacity-50"
                              >
                                Gửi
                              </button>
                            </form>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </div>

              <aside className="space-y-6">
                <div className="bg-white rounded-2xl border border-slate-100 p-6">
                  <h2 className="font-semibold text-slate-900 mb-1">Đặt lịch học</h2>
                  <p className="text-xs text-slate-500 mb-3">
                    Chọn khung giờ có sẵn (tự nhận ngay) hoặc đặt lịch theo yêu cầu (Other).
                  </p>

                  {!isLoggedIn() ? (
                    <Link to="/login" className="block text-center bg-brand-600 hover:bg-brand-700 text-white rounded-lg py-2.5 text-sm font-medium transition-colors">
                      Đăng nhập để đặt lịch
                    </Link>
                  ) : isOwnProfile ? (
                    <p className="text-sm text-slate-500">Đây là hồ sơ của bạn. Không thể tự đặt lịch.</p>
                  ) : !canBook ? (
                    <p className="text-sm text-slate-500">Chỉ học viên hoặc phụ huynh mới đặt được lịch.</p>
                  ) : (
                    <form onSubmit={handleBook} className="space-y-3">
                      <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-slate-100">
                        <button
                          type="button"
                          onClick={() => {
                            setBookingMode("preset");
                            setBookingError("");
                            setCustomBookingNotice(null);
                          }}
                          className={`py-2 px-2 rounded-lg text-xs font-semibold transition ${
                            bookingMode === "preset"
                              ? "bg-white text-brand-700 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Theo lịch rảnh
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBookingMode("custom");
                            setBookingError("");
                            setBookingOk("");
                            if (!scheduledDate) setScheduledDate(localTodayStr());
                          }}
                          className={`py-2 px-2 rounded-lg text-xs font-semibold transition ${
                            bookingMode === "custom"
                              ? "bg-white text-brand-700 shadow-xs"
                              : "text-slate-600 hover:text-slate-900"
                          }`}
                        >
                          Đặt theo yêu cầu (Other)
                        </button>
                      </div>

                      {bookingError && (
                        <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-3">
                          <span className="flex-1">{bookingError}</span>
                          {bookingError.includes("hết hạn") && (
                            <Link
                              to={`/login?redirect=${encodeURIComponent(window.location.pathname)}`}
                              className="px-2.5 py-1 bg-red-600 hover:bg-red-700 text-white text-xs font-semibold rounded-lg shrink-0 transition"
                            >
                              Đăng nhập lại
                            </Link>
                          )}
                        </div>
                      )}
                      {bookingOk && (
                        <div className="text-sm text-verified-600 bg-verified-50 rounded-lg px-3 py-2">{bookingOk}</div>
                      )}
                      {customBookingNotice && (
                        <div className="rounded-xl border border-amber-200 bg-amber-50/90 p-3 text-xs text-amber-900 space-y-2">
                          <p className="font-semibold">{customBookingNotice.message}</p>
                          <p className="text-amber-700">
                            Đơn đang nằm trong Giỏ hàng ở trạng thái <strong>Chờ gia sư xác nhận</strong> (chưa thể thanh toán). Khi gia sư đồng ý, bạn sẽ nhận thông báo để thanh toán.
                          </p>
                          <div className="flex flex-wrap gap-2 pt-1">
                            <Link
                              to="/cart"
                              className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-semibold transition"
                            >
                              Mở giỏ hàng
                            </Link>
                            <Link
                              to="/bookings"
                              className="px-3 py-1.5 rounded-lg border border-amber-300 bg-white hover:bg-amber-50 text-amber-900 font-semibold transition"
                            >
                              Xem lịch học
                            </Link>
                          </div>
                        </div>
                      )}

                      <label className="block text-sm text-slate-600">
                        Môn học
                        <select
                          required
                          value={bookingSubjectId}
                          onChange={(e) => setBookingSubjectId(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                        >
                          {((tutor.subjectDetails?.length > 0 ? tutor.subjectDetails : allSubjects) || []).map((s) => (
                            <option key={s.subjectId} value={s.subjectId}>
                              {s.subjectName}
                            </option>
                          ))}
                        </select>
                      </label>

                      <div>
                        <p className="text-sm text-slate-600 mb-1.5">Hình thức học</p>
                        <div className="grid grid-cols-2 gap-2">
                          <button
                            type="button"
                            onClick={() => { setLearningType("Group"); setBookingError(""); }}
                            className={`rounded-xl border px-3 py-2.5 text-left transition ${
                              learningType === "Group"
                                ? "border-brand-600 bg-brand-50 text-brand-800"
                                : "border-slate-200 text-slate-700 hover:border-brand-300"
                            }`}
                          >
                            <span className="block text-xs font-bold">Học theo lớp</span>
                            <span className="block mt-0.5 text-[10px] text-slate-500">Tối đa 5 học viên</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => { setLearningType("Private"); setBookingError(""); }}
                            className={`rounded-xl border px-3 py-2.5 text-left transition ${
                              learningType === "Private"
                                ? "border-brand-600 bg-brand-50 text-brand-800"
                                : "border-slate-200 text-slate-700 hover:border-brand-300"
                            }`}
                          >
                            <span className="block text-xs font-bold">Kèm 1-1</span>
                            <span className="block mt-0.5 text-[10px] text-slate-500">Học riêng gia sư</span>
                          </button>
                        </div>
                      </div>

                      {bookingMode === "preset" && (
                        <div className="space-y-2">
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <label className="block text-sm text-slate-600">
                            Lịch định kỳ
                            <select
                              value={isRecurringPackage ? recurringPattern : "single"}
                              onChange={(e) => {
                                if (e.target.value === "single") {
                                  setIsRecurringPackage(false);
                                } else {
                                  setIsRecurringPackage(true);
                                  setRecurringPattern(e.target.value);
                                }
                                setBookingError("");
                              }}
                              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                            >
                              <option value="single">Một buổi</option>
                              <option value="246">Thứ 2 - 4 - 6</option>
                              <option value="357">Thứ 3 - 5 - 7</option>
                            </select>
                          </label>
                          {isRecurringPackage && (
                            <label className="block text-sm text-slate-600">
                              Thời hạn
                              <select
                                value={recurringMonths}
                                onChange={(e) => setRecurringMonths(Number(e.target.value))}
                                className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                              >
                                {Array.from({ length: 12 }, (_, i) => i + 1).map((months) => (
                                  <option key={months} value={months}>{months === 1 ? "1 tháng" : `${months} tháng`}</option>
                                ))}
                              </select>
                            </label>
                          )}
                          </div>
                          {isRecurringPackage && (
                            <div className="space-y-2 rounded-xl border border-brand-100 bg-brand-50/30 p-3">
                              <div className="grid grid-cols-2 gap-2">
                                <label className="block text-xs font-medium text-slate-700">
                                  Giờ bắt đầu
                                  <input type="time" value={recurringStart} onChange={(e) => setRecurringStart(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
                                </label>
                                <label className="block text-xs font-medium text-slate-700">
                                  Giờ kết thúc
                                  <input type="time" value={recurringEnd} onChange={(e) => setRecurringEnd(e.target.value)} className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" />
                                </label>
                              </div>
                              {recurringEnd <= recurringStart ? (
                                <p className="text-xs text-red-600">Giờ kết thúc phải sau giờ bắt đầu.</p>
                              ) : (
                                <div className="text-xs text-slate-700">
                                  <p className="font-semibold text-slate-900 mb-1">
                                    {recurringPattern === "246" ? "Thứ 2, 4, 6" : "Thứ 3, 5, 7"} • {recurringStart}–{recurringEnd}
                                  </p>
                                  <p>Thời hạn: {recurringMonths} tháng • Dự kiến {recurringOverview.length} buổi</p>
                                  {recurringOverview.length > 0 && (
                                    <p className="mt-1 text-[11px] text-slate-500">
                                      Các buổi: {recurringOverview.slice(0, 8).map((d) => d.split("-").reverse().join("/")).join(", ")}
                                      {recurringOverview.length > 8 ? "..." : ""}
                                    </p>
                                  )}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {bookingMode === "custom" ? (
                        <div className="space-y-3 rounded-xl border border-brand-100 bg-brand-50/30 p-3">
                          <div className="grid grid-cols-2 gap-2.5">
                            <label className="block text-xs font-medium text-slate-700">
                              Từ ngày
                              <input
                                type="date"
                                min={localTodayStr()}
                                value={customFrom}
                                onChange={(e) => {
                                  const next = e.target.value;
                                  setCustomFrom(next);
                                  if (customTo && customTo < next) setCustomTo(next);
                                  setScheduledDate("");
                                  setBookingError("");
                                  setCustomBookingNotice(null);
                                }}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                              />
                            </label>
                            <label className="block text-xs font-medium text-slate-700">
                              Đến ngày
                              <input
                                type="date"
                                min={customFrom || localTodayStr()}
                                value={customTo}
                                onChange={(e) => {
                                  setCustomTo(e.target.value);
                                  setScheduledDate("");
                                  setBookingError("");
                                  setCustomBookingNotice(null);
                                }}
                                className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40"
                              />
                            </label>
                          </div>
                          {customFrom && customTo && (
                            <div className="space-y-2">
                              <BookingAvailabilityCalendar
                                slots={tutor?.availableSlots || []}
                                busySlots={tutor?.busySlots || []}
                                rangeStart={customFrom}
                                rangeEnd={customTo}
                                selectedDate={scheduledDate}
                                onSelectDate={(dateKey) => {
                                  setScheduledDate(dateKey);
                                  const first = (customRangeSlotsByDate[dateKey] || [])[0];
                                  if (first) {
                                    setCustomStart(first.startTime);
                                    setCustomEnd(first.endTime);
                                  }
                                  setBookingError("");
                                  setCustomBookingNotice(null);
                                }}
                              />
                              {scheduledDate ? (
                                <div className="space-y-1.5">
                                  <p className="text-xs font-semibold text-slate-700">
                                    Khung giờ ngày {scheduledDate.split("-").reverse().join("/")}
                                  </p>
                                  {(customRangeSlotsByDate[scheduledDate] || []).length === 0 ? (
                                    <p className="text-xs text-slate-400">Không còn khung giờ khả dụng.</p>
                                  ) : (
                                    (customRangeSlotsByDate[scheduledDate] || []).map((slot) => (
                                      <button
                                        key={`${slot.slotId}-${scheduledDate}`}
                                        type="button"
                                        onClick={() => {
                                          setCustomStart(slot.startTime);
                                          setCustomEnd(slot.endTime);
                                          setBookingError("");
                                        }}
                                        className={`w-full flex items-center justify-between rounded-lg border px-3 py-2 text-xs ${
                                          customStart === slot.startTime && customEnd === slot.endTime
                                            ? "border-brand-600 bg-brand-50 text-brand-800 font-bold"
                                            : "border-slate-200 bg-white text-slate-700 hover:border-brand-300"
                                        }`}
                                      >
                                        <span>{slot.startTime} – {slot.endTime}</span>
                                        <span>{slotHours(slot)} giờ</span>
                                      </button>
                                    ))
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs text-slate-500">Chọn một ngày có lịch trống trong khoảng đã chọn.</p>
                              )}
                            </div>
                          )}
                          {scheduledDate && customStart && customEnd && (
                            <div className="rounded-lg border border-slate-200 bg-white p-2.5 text-[11px]">
                              <p className="font-semibold text-slate-800">Các buổi học dự kiến hàng tuần</p>
                              {customRecurringPreview.available.length > 0 ? (
                                <p className="mt-1 text-emerald-700">
                                  {customRecurringPreview.available.map((dateKey) => dateKey.split("-").reverse().join("/")).join(", ")}
                                </p>
                              ) : (
                                <p className="mt-1 text-slate-500">Chưa có buổi khả dụng trong khoảng đã chọn.</p>
                              )}
                              {customRecurringPreview.conflicts.length > 0 && (
                                <p className="mt-1.5 text-red-700">
                                  Xung đột: {customRecurringPreview.conflicts.map((item) => `${item.dateKey.split("-").reverse().join("/")} (${item.reason})`).join("; ")}
                                </p>
                              )}
                            </div>
                          )}
                          {customTimeCheck.overlap && (
                            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800">
                              <strong>Đã trùng lịch với gia sư</strong> ({customTimeCheck.overlap.startTime}–{customTimeCheck.overlap.endTime} ngày {scheduledDate}). Vui lòng chọn giờ khác.
                            </div>
                          )}
                          <p className="text-[11px] text-slate-600 leading-relaxed">
                            Lịch theo yêu cầu cần đợi gia sư xác nhận. Sau khi gia sư đồng ý, bạn cần thanh toán trong vòng 12 giờ (không thể đặt trong vòng 13 giờ trước buổi học).
                          </p>
                        </div>
                      ) : selectedSlot?.isRecurring && !selectedSlot?.specificDate && (
                        <div className="space-y-2">
                          <label className="block text-sm text-slate-600 font-medium">
                            Ngày học
                            <input
                              type="date"
                              min={localTodayStr()}
                              value={scheduledDate}
                              onChange={(e) => {
                                setScheduledDate(e.target.value);
                                setBookingError("");
                              }}
                              className={`mt-1 w-full rounded-lg border px-3 py-2.5 text-sm focus:outline-none focus:ring-2 ${
                                !dateValidation.valid || selectedDateIsBooked
                                  ? "border-amber-400 bg-amber-50/40 focus:ring-amber-400/40 text-amber-950 font-medium"
                                  : "border-slate-200 focus:ring-brand-500/40 focus:border-brand-500"
                              }`}
                            />
                          </label>

                          {/* Gợi ý các ngày khớp thứ trong 4 tuần tới */}
                          {upcomingDates.length > 0 && (
                            <div>
                              <p className="text-[11px] text-slate-500 mb-1.5 font-medium flex items-center gap-1">
                                <Calendar size={13} className="text-brand-600" />
                                <span>Gợi ý các ngày {upcomingDates[0].dayLabel} gần nhất:</span>
                              </p>
                              <div className="flex flex-wrap gap-1.5">
                                {upcomingDates.map((item) => (
                                  <button
                                    key={item.dateStr}
                                    type="button"
                                    disabled={item.isBooked}
                                    onClick={() => {
                                      setScheduledDate(item.dateStr);
                                      setBookingError("");
                                    }}
                                    className={`px-2.5 py-1 text-xs rounded-lg border transition font-medium ${
                                      item.isBooked
                                        ? "bg-slate-100 text-slate-400 border-slate-200 line-through cursor-not-allowed"
                                        : scheduledDate === item.dateStr
                                        ? "bg-brand-600 text-white border-brand-600 shadow-sm"
                                        : "bg-slate-50 text-slate-700 border-slate-200 hover:border-brand-400 hover:bg-white"
                                    }`}
                                  >
                                    {item.displayStr}
                                    {item.isBooked ? (
                                      <span className="ml-1 text-[10px]">(Đã đặt)</span>
                                    ) : (
                                      item.dateStr === firstOpenDateStr && (
                                        <span className="ml-1 text-[10px] opacity-80">(Gần nhất)</span>
                                      )
                                    )}
                                  </button>
                                ))}
                              </div>
                            </div>
                          )}

                          {/* Cảnh báo ngày không khớp thứ hoặc đã có người đặt */}
                          {selectedDateIsBooked && (
                            <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
                              <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-semibold text-red-900">Ngày này đã có người đặt!</p>
                                <p className="mt-0.5 text-red-700 leading-relaxed">
                                  Vui lòng chọn một ngày trống khác ở trên.
                                </p>
                              </div>
                            </div>
                          )}

                          {!dateValidation.valid && scheduledDate && (
                            <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
                              <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                              <div>
                                <p className="font-semibold text-amber-900">
                                  Ngày bạn chọn ({dateValidation.actualDayLabel}) không khớp thứ của khung giờ!
                                </p>
                                <p className="mt-0.5 text-amber-700 leading-relaxed">
                                  Khung giờ này là vào <strong>{dateValidation.expectedDayLabel}</strong>. Vui lòng bấm chọn một ngày {dateValidation.expectedDayLabel} ở trên.
                                </p>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      <p className="text-xs text-slate-500">
                        {bookingMode === "custom"
                          ? hours > 0
                            ? `Yêu cầu lịch: ${scheduledDate || "Chưa chọn ngày"} • ${customStart}–${customEnd} (${hours} giờ)`
                            : "Chọn ngày và khung giờ hợp lệ."
                          : isRecurringPackage
                            ? `Lịch định kỳ: ${recurringPattern === "246" ? "Thứ 2, 4, 6" : "Thứ 3, 5, 7"} • ${recurringStart}–${recurringEnd} (${hours} giờ) • ${recurringMonths} tháng`
                          : selectedSlot
                            ? `Đã chọn: ${formatDay(selectedSlot)} • ${selectedSlot.startTime}–${selectedSlot.endTime} (${hours} giờ)`
                            : "Chưa chọn khung giờ bên trái."}
                        {bookingMode === "preset" || bookingMode === "custom"
                            ? ` • ${learningType === "Group" ? "Học theo lớp" : "Kèm 1-1"}`
                            : ""}
                      </p>

                      {((bookingMode === "custom" && hours > 0) || (bookingMode === "preset" && selectedSlot)) && (
                        <div className="text-sm text-slate-600">
                          <p className="font-medium text-slate-700">Học phí buổi này</p>
                          <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 font-semibold">
                            {formatVnd(sessionPrice)}
                          </p>
                          <span className="text-xs text-slate-400 mt-1 block">
                            {formatVnd(hourlyRate)}/giờ × {hours} giờ
                          </span>
                        </div>
                      )}

                      <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/60 p-3 text-xs text-emerald-950 flex items-start gap-2.5">
                        <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-slate-900">
                            {bookingMode === "custom"
                              ? "Thanh toán sau khi gia sư xác nhận"
                              : "Tự động xác nhận ngay khi thanh toán"}
                          </p>
                          <p className="text-slate-600 mt-0.5 text-[11px] leading-relaxed">
                            {bookingMode === "custom"
                              ? "Đơn theo yêu cầu sẽ vào giỏ hàng ở trạng thái chờ duyệt. Khi gia sư đồng ý, bạn cần thanh toán qua PayOS trong vòng 12 giờ, nếu không lịch sẽ tự động hủy."
                              : "Lịch gia sư mở sẵn không cần chờ duyệt thêm — vui lòng thanh toán qua PayOS trong vòng 12 giờ sau khi đặt, nếu không lịch sẽ tự động hủy."}
                          </p>
                        </div>
                      </div>

                      {presetTooClose && (
                        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium">
                          Không thể đặt lịch trong vòng 13 giờ trước khi buổi học bắt đầu.
                        </p>
                      )}

                      {bookingMode === "custom" ? (
                        <div className="pt-2">
                          <button
                            type="submit"
                            disabled={bookingLoading || !customTimeCheck.valid}
                            className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl py-3 px-4 transition shadow-sm flex items-center justify-center gap-2"
                          >
                            {bookingLoading ? "Đang gửi yêu cầu..." : "Đặt lịch theo yêu cầu (Other)"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={(e) => handleBook(e, true)}
                            disabled={bookingLoading || slots.length === 0 || !dateValidation.valid || selectedDateIsBooked || presetTooClose}
                            className="flex-1 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl py-3 px-3 transition shadow-sm flex items-center justify-center gap-1.5"
                          >
                            {bookingLoading ? (
                              "Đang xử lý..."
                            ) : (
                              <>
                                <Wallet size={16} />
                                Thanh toán ngay
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleBook(e, false)}
                            disabled={bookingLoading || slots.length === 0 || !dateValidation.valid || selectedDateIsBooked || presetTooClose}
                            className="flex-1 border border-brand-200 text-brand-700 bg-brand-50/60 hover:bg-brand-100 disabled:opacity-50 disabled:cursor-not-allowed text-sm font-semibold rounded-xl py-3 px-3 transition flex items-center justify-center gap-1.5"
                          >
                            <ShoppingCart size={16} />
                            Thêm vào giỏ
                          </button>
                        </div>
                      )}
                    </form>
                  )}
                </div>

                <div className="bg-white rounded-2xl border border-slate-100 p-6">
                  <h2 className="font-semibold text-slate-900 mb-1">Viết đánh giá</h2>
                  <p className="text-xs text-slate-500 mb-4">
                    Chỉ buổi cả học viên và gia sư đã xác nhận học xong mới đánh giá được.
                  </p>

                  {!isLoggedIn() ? (
                    <Link to="/login" className="block text-center border border-slate-200 rounded-lg py-2.5 text-sm font-medium">
                      Đăng nhập để đánh giá
                    </Link>
                  ) : isOwnProfile ? (
                    <p className="text-sm text-slate-500">Không tự đánh giá hồ sơ của mình.</p>
                  ) : eligibleBookings.length === 0 ? (
                    <p className="text-sm text-slate-500">
                      Chưa có buổi nào cả hai bên xác nhận đã học xong, hoặc bạn đã đánh giá hết.
                    </p>
                  ) : (
                    <form onSubmit={handleReview} className="space-y-3">
                      {formError && (
                        <div className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{formError}</div>
                      )}
                      {formOk && (
                        <div className="text-sm text-verified-600 bg-verified-50 rounded-lg px-3 py-2">{formOk}</div>
                      )}
                      <label className="block text-sm text-slate-600">
                        Buổi học
                        <select
                          required
                          value={form.bookingId}
                          onChange={(e) => setForm((p) => ({ ...p, bookingId: e.target.value }))}
                          className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                        >
                          {eligibleBookings.map((b) => (
                            <option key={b.bookingId} value={b.bookingId}>
                              {b.subjectName} • {b.scheduledDate} {b.startTime}–{b.endTime}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div>
                        <p className="text-sm text-slate-600 mb-1">Số sao</p>
                        <StarRating value={form.rating} onChange={(rating) => setForm((p) => ({ ...p, rating }))} />
                      </div>
                      <textarea
                        rows={3}
                        maxLength={1000}
                        value={form.comment}
                        onChange={(e) => setForm((p) => ({ ...p, comment: e.target.value }))}
                        placeholder="Nhận xét buổi học"
                        className="w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                      />
                      <button
                        type="submit"
                        disabled={submitting}
                        className="w-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-sm font-medium rounded-lg py-2.5"
                      >
                        {submitting ? "Đang gửi..." : "Gửi đánh giá"}
                      </button>
                    </form>
                  )}
                </div>
              </aside>
            </div>

            <section className="bg-white rounded-2xl border border-slate-100 p-6 mt-6">
              <h2 className="font-semibold text-slate-900 mb-1">Chứng chỉ gia sư</h2>
              <p className="text-xs text-slate-500 mb-4">
                Học sinh và phụ huynh có thể xem tệp chứng chỉ để đánh giá năng lực trước khi đặt lịch.
              </p>
              {certificates.length === 0 ? (
                <p className="text-sm text-slate-500">Gia sư chưa tải chứng chỉ.</p>
              ) : (
                <ul className="grid sm:grid-cols-2 gap-4">
                  {certificates.map((cert) => {
                    const href = fileHref(cert.fileUrl, API_ORIGIN);
                    const isImage = /\.(png|jpe?g|webp)$/i.test(cert.fileUrl || "");
                    return (
                      <li key={cert.certificateId} className="border border-slate-100 rounded-xl overflow-hidden">
                        {isImage && href && (
                          <a href={href} target="_blank" rel="noreferrer">
                            <img src={href} alt={cert.certificateName} className="h-40 w-full object-cover bg-slate-50" />
                          </a>
                        )}
                        <div className="px-4 py-3">
                          <p className="font-medium text-slate-900">{cert.certificateName}</p>
                          <p className="text-xs text-slate-500 mt-1">
                            {[cert.issuedBy, cert.issuedDate].filter(Boolean).join(" • ")}
                          </p>
                          {href && (
                            <a href={href} target="_blank" rel="noreferrer" className="text-xs font-medium text-brand-600 hover:underline mt-2 inline-block">
                              Xem chứng chỉ
                            </a>
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </>
        )}

        {addedToCartModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm">
            <div className="bg-white rounded-3xl max-w-md w-full p-6 sm:p-7 shadow-2xl border border-slate-100 text-center animate-in zoom-in-95 duration-150">
              <div className="w-16 h-16 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-4 shadow-inner">
                <CheckCircle2 size={36} />
              </div>
              <h3 className="text-xl font-extrabold text-slate-900 mb-1">
                Đã thêm vào giỏ hàng!
              </h3>
              <p className="text-slate-500 text-xs mb-5">
                Buổi học #{lastAddedBooking?.bookingId} đã được thêm vào danh sách chờ thanh toán của bạn.
              </p>

              <div className="bg-slate-50 rounded-2xl p-4 text-xs text-left space-y-2 mb-6 border border-slate-100">
                <div className="flex justify-between">
                  <span className="text-slate-500">Môn học:</span>
                  <span className="font-semibold text-slate-900">{lastAddedBooking?.subjectName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Gia sư phụ trách:</span>
                  <span className="font-semibold text-slate-900">{tutor?.name}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-500">Ngày học:</span>
                  <span className="font-medium text-slate-700">{lastAddedBooking?.scheduledDate} ({lastAddedBooking?.startTime} - {lastAddedBooking?.endTime})</span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-500">Học phí:</span>
                  <span className="font-bold text-brand-600">
                    {Number(lastAddedBooking?.price || bookingPrice || 0).toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() => navigate("/cart")}
                  className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 px-4 rounded-xl text-sm transition shadow-sm flex items-center justify-center gap-2"
                >
                  <ShoppingCart size={16} />
                  Vào giỏ hàng thanh toán
                </button>
                <button
                  type="button"
                  onClick={() => setAddedToCartModal(false)}
                  className="w-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold py-2.5 px-4 rounded-xl text-sm transition"
                >
                  Tiếp tục chọn thêm buổi khác
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Modal báo cáo vi phạm có bằng chứng & lý do */}
        <ReportModal
          isOpen={reportModal.open}
          onClose={() => setReportModal((p) => ({ ...p, open: false }))}
          targetType={reportModal.type}
          targetId={reportModal.id}
          targetName={reportModal.name}
          subInfo={reportModal.subInfo}
          onSuccess={() => {
            // refresh data if needed
          }}
        />
      </main>
    </div>
  );
}

function InfoChip({ icon, label, value }) {
  return (
    <div className="rounded-xl bg-surface px-3 py-3">
      <p className="flex items-center gap-1.5 text-xs text-slate-500">
        {icon}
        {label}
      </p>
      <p className="text-sm font-medium text-slate-900 mt-1 truncate">{value}</p>
    </div>
  );
}
