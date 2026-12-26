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
  AlertTriangle,
} from "lucide-react";
import ReportModal from "../components/ReportModal";
import { Modal } from "../components/ui/Modal";
import StarRating from "../components/StarRating";
import { avatarUrl, getUser, isLoggedIn, loginPath } from "../auth";
import { getSubjects, getTutorDetail } from "../api/tutorSearch";
import { createTutorReview, getEligibleReviewBookings, getTutorReviews, replyToReview } from "../api/reviews";
import { createBooking } from "../api/bookings";
import { getMyBookings, openConversation } from "../api/study";
import { createReport } from "../api/admin";
import { wishlistApi } from "../api/wishlist";
import WishlistButton from "../components/WishlistButton";
import { useCart } from "../context/CartContext";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref, formatVnd, slotHours } from "../utils/format";
import { addDaysStr, addMonthsStr } from "../utils/billingCycle";
import StarfieldCanvas from "../components/StarfieldCanvas";

const ISO_DAY_LABELS = {
  1: "Thứ 2",
  2: "Thứ 3",
  3: "Thứ 4",
  4: "Thứ 5",
  5: "Thứ 6",
  6: "Thứ 7",
  7: "Chủ nhật",
};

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
  selectedSessionKeys = [],
  onSelectDate,
  onSelectSlot,
  selectable = true,
  bookingType = "GROUP",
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

  const cells = useMemo(() => {
    return weekdays.map((label, index) => {
      const date = new Date(weekStart);
      date.setDate(weekStart.getDate() + index);
      const dateKey = formatDateKey(date);
      return { label, date, dateKey };
    });
  }, [weekStart]);

  const minKey = rangeStart || todayKey;
  const maxKey = rangeEnd || "";

  const slotsByDate = useMemo(() => {
    const map = {};
    for (const cell of cells) {
      const dateKey = cell.dateKey;
      if (dateKey < minKey || (maxKey && dateKey > maxKey)) {
        continue;
      }
      const isoDay = cell.date.getDay() === 0 ? 7 : cell.date.getDay();
      const dayItems = [];

      for (const slot of slots) {
        let matches = false;
        if (slot.specificDate) {
          matches = String(slot.specificDate).slice(0, 10) === dateKey;
        } else if (slot.isRecurring && slot.dayOfWeek != null) {
          const normDay = Number(slot.dayOfWeek) === 0 ? 7 : Number(slot.dayOfWeek);
          matches = normDay === isoDay;
        }
        if (!matches) continue;

        const session = busySlots.find((busy) =>
          busy.scheduledDate === dateKey &&
          busy.startTime < slot.endTime &&
          busy.endTime > slot.startTime
        );

        let isAvailable = true;
        let statusLabel = "";

        if (bookingType === "PRIVATE") {
          if (session || (!slot.isRecurring && slot.isBooked)) {
            isAvailable = false;
            statusLabel =
              session?.learningType === "Group"
                ? `Lớp ${session.currentStudents ?? 0}/${session.maxCapacity ?? 5}`
                : "Đã đặt";
          } else {
            statusLabel = "Trống";
          }
        } else {
          // Học theo lớp không hiển thị ca đã bị đặt riêng 1-1
          if (session?.learningType === "Private") {
            continue;
          }
          if (
            session?.sessionStatus === "Full" ||
            (session?.learningType === "Group" && (session.currentStudents ?? 0) >= (session.maxCapacity ?? 5))
          ) {
            isAvailable = false;
            statusLabel = "Đã đầy";
          } else if (!slot.isRecurring && slot.isBooked && !session) {
            continue;
          } else {
            const current = session?.learningType === "Group" ? (session.currentStudents ?? 0) : 0;
            const max = session?.learningType === "Group" ? (session.maxCapacity ?? 5) : (slot.maxCapacity ?? 5);
            statusLabel = `${current}/${max}`;
          }
        }

        if (dateKey < minKey || (maxKey && dateKey > maxKey) || isWithinMinAdvanceHours(dateKey, slot.startTime, 13)) {
          isAvailable = false;
        }

        dayItems.push({ slot, session, isAvailable, statusLabel });
      }

      if (dayItems.length > 0) {
        map[dateKey] = dayItems;
      }
    }
    return map;
  }, [cells, slots, busySlots, minKey, maxKey, bookingType]);

  const canPrevWeek = useMemo(() => {
    const prevEnd = new Date(weekStart);
    prevEnd.setDate(prevEnd.getDate() - 1);
    return formatDateKey(prevEnd) >= minKey;
  }, [weekStart, minKey]);

  const canNextWeek = useMemo(() => {
    if (!maxKey) return true;
    const nextStart = new Date(weekStart);
    nextStart.setDate(nextStart.getDate() + 7);
    return formatDateKey(nextStart) <= maxKey;
  }, [weekStart, maxKey]);

  const changeWeek = (delta) => {
    setWeekStart((current) => {
      const next = new Date(current);
      next.setDate(current.getDate() + delta * 7);
      const nextEnd = new Date(next);
      nextEnd.setDate(nextEnd.getDate() + 6);
      const floorKey = rangeStart || todayKey;
      if (formatDateKey(nextEnd) < floorKey) return current;
      if (rangeEnd && formatDateKey(next) > rangeEnd) return current;
      return next;
    });
  };

  return (
    <div className="rounded-xl border border-slate-200 overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100 bg-slate-50/70">
        <button
          type="button"
          onClick={() => changeWeek(-1)}
          disabled={!canPrevWeek}
          className="p-1.5 rounded-lg hover:bg-white text-slate-600 disabled:opacity-35 disabled:cursor-not-allowed"
          aria-label="Tuần trước"
        >
          <ChevronLeft size={17} />
        </button>
        <span className="text-xs sm:text-sm font-bold text-slate-800">
          {cells[0]?.date.toLocaleDateString("vi-VN")} - {cells[6]?.date.toLocaleDateString("vi-VN")}
        </span>
        <button
          type="button"
          onClick={() => changeWeek(1)}
          disabled={!canNextWeek}
          className="p-1.5 rounded-lg hover:bg-white text-slate-600 disabled:opacity-35 disabled:cursor-not-allowed"
          aria-label="Tuần sau"
        >
          <ChevronRight size={17} />
        </button>
      </div>
      <div className="grid grid-cols-7">
        {cells.map((cell) => {
          const dayItems = slotsByDate[cell.dateKey] || [];
          const isToday = cell.dateKey === todayKey;
          const isSelected = selectedDate === cell.dateKey;
          const inRange = cell.dateKey >= minKey && (!maxKey || cell.dateKey <= maxKey);
          const hasAnySlot = dayItems.length > 0 && inRange;
          const hasAvailable = dayItems.some((item) => item.isAvailable) && inRange;
          const hasPickedSession = dayItems.some(({ slot }) => selectedSessionKeys.includes(`${slot.slotId}_${cell.dateKey}`));
          const canSelect = selectable && hasAnySlot;
          return (
            <div
              key={cell.dateKey}
              className={`min-h-[120px] border-r border-b border-slate-100 p-1.5 flex flex-col gap-1.5 transition ${
                isToday ? "ring-1 ring-inset ring-brand-300" : ""
              } ${
                !inRange
                  ? "bg-slate-100/60 opacity-45"
                  : isSelected
                  ? "bg-brand-50/70 ring-2 ring-inset ring-brand-500"
                  : hasPickedSession
                    ? "bg-brand-50/40"
                    : hasAvailable
                      ? "bg-emerald-50/40"
                      : "bg-slate-50/60"
              }`}
            >
              <button
                type="button"
                disabled={!canSelect}
                onClick={() => canSelect && onSelectDate?.(cell.dateKey)}
                className={`w-full rounded-lg px-1 py-1 text-center transition ${
                  canSelect ? "hover:bg-white/80 cursor-pointer" : "cursor-not-allowed opacity-60"
                }`}
              >
                <span className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-800">
                  <span className={`h-1.5 w-1.5 rounded-full ${hasAvailable ? "bg-emerald-500" : "bg-slate-300"}`} />
                  {cell.label}
                </span>
                <span className="block text-[10px] text-slate-500 mt-0.5">
                  {cell.date.toLocaleDateString("vi-VN", { day: "2-digit", month: "2-digit" })}
                  {hasAnySlot && (
                    <span className="ml-1 inline-block rounded bg-emerald-100 text-emerald-700 px-1 font-semibold">
                      {dayItems.length} ca
                    </span>
                  )}
                </span>
              </button>

              {dayItems.length > 0 ? (
                <div className="space-y-1 flex-1">
                  {dayItems.map(({ slot, isAvailable, statusLabel }) => {
                    const sKey = `${slot.slotId}_${cell.dateKey}`;
                    const isSlotPicked = selectedSessionKeys.includes(sKey);
                    const slotDisabled = !selectable || !isAvailable;
                    return (
                      <button
                        key={sKey}
                        type="button"
                        disabled={slotDisabled}
                        onClick={() => {
                          if (slotDisabled) return;
                          if (onSelectSlot) {
                            onSelectSlot(slot, cell.dateKey);
                          } else {
                            onSelectDate?.(cell.dateKey);
                          }
                        }}
                        className={`w-full rounded-lg border px-1.5 py-1 text-left text-[10px] transition ${
                          slotDisabled
                            ? "border-slate-200 bg-white/60 text-slate-400 cursor-not-allowed line-through"
                            : isSlotPicked
                              ? "border-brand-600 bg-brand-600 text-white shadow-xs cursor-pointer"
                              : "border-emerald-200 bg-white text-slate-800 hover:border-brand-500 hover:bg-brand-50/40 cursor-pointer"
                        }`}
                      >
                        <span className="block font-bold leading-tight">
                          {slot.startTime} - {slot.endTime}
                        </span>
                        <span className={`block text-[9px] mt-0.5 ${isSlotPicked ? "text-white/90" : "text-emerald-700"}`}>
                          {isSlotPicked ? "✓ Đã chọn" : statusLabel || "Trống"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="flex-1 flex items-center justify-center">
                  <span className="text-[10px] text-slate-400">Không có</span>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// ===== Đặt lịch theo yêu cầu (Kèm 1-1): học viên tự chọn ngày + ca 2 giờ gia sư đang rảnh =====
const CUSTOM_DAY_START_MIN = 6 * 60;
const CUSTOM_DAY_END_MIN = 22 * 60;
const CUSTOM_SHIFT_MIN = 120;

function timeToMinutes(value) {
  const [h, m] = String(value || "0:0").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}

function minutesToTime(total) {
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

// Trả về các ca 2 giờ rảnh trong ngày: khung 06:00–22:00 trừ lịch dạy gia sư đã mở và các buổi đã có người đặt.
function computeFreeShifts(dateStr, slots = [], busySlots = []) {
  const day = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(day.getTime())) return [];
  const isoDay = day.getDay() === 0 ? 7 : day.getDay();

  const blocked = [];
  for (const s of slots) {
    let hit = false;
    if (s.specificDate) {
      hit = String(s.specificDate).slice(0, 10) === dateStr;
    } else if (s.isRecurring && s.dayOfWeek != null) {
      hit = (Number(s.dayOfWeek) === 0 ? 7 : Number(s.dayOfWeek)) === isoDay;
    }
    if (hit) blocked.push([timeToMinutes(s.startTime), timeToMinutes(s.endTime)]);
  }
  for (const b of busySlots) {
    if (b.scheduledDate === dateStr) blocked.push([timeToMinutes(b.startTime), timeToMinutes(b.endTime)]);
  }
  blocked.sort((a, b) => a[0] - b[0]);

  const merged = [];
  for (const interval of blocked) {
    const last = merged[merged.length - 1];
    if (last && interval[0] <= last[1]) last[1] = Math.max(last[1], interval[1]);
    else merged.push([...interval]);
  }

  const shifts = [];
  const emit = (from, to) => {
    for (let start = from; start + CUSTOM_SHIFT_MIN <= to; start += CUSTOM_SHIFT_MIN) {
      shifts.push({ startTime: minutesToTime(start), endTime: minutesToTime(start + CUSTOM_SHIFT_MIN) });
    }
  };
  let cursor = CUSTOM_DAY_START_MIN;
  for (const [from, to] of merged) {
    if (from > cursor) emit(cursor, Math.min(from, CUSTOM_DAY_END_MIN));
    cursor = Math.max(cursor, to);
  }
  if (cursor < CUSTOM_DAY_END_MIN) emit(cursor, CUSTOM_DAY_END_MIN);

  return shifts.filter((shift) => !isWithinMinAdvanceHours(dateStr, shift.startTime, 13));
}

function makeCustomSlot(shift) {
  return {
    slotId: `custom-${shift.startTime}`,
    startTime: shift.startTime,
    endTime: shift.endTime,
    isRecurring: false,
    isBooked: false,
    specificDate: null,
    isCustom: true,
  };
}

function CustomRequestPicker({ slots = [], busySlots = [], selectedKeys = [], onToggle, hourlyRate = 0 }) {
  const days = useMemo(() => {
    const list = [];
    const base = new Date();
    base.setHours(12, 0, 0, 0);
    for (let i = 0; i < 28; i++) {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const dateKey = formatDateKey(d);
      const iso = d.getDay() === 0 ? 7 : d.getDay();
      list.push({
        dateKey,
        weekday: ISO_DAY_LABELS[iso],
        label: `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`,
        shifts: computeFreeShifts(dateKey, slots, busySlots),
      });
    }
    return list;
  }, [slots, busySlots]);

  const [weekIdx, setWeekIdx] = useState(0);
  const weekDays = days.slice(weekIdx * 7, weekIdx * 7 + 7);

  return (
    <div className="space-y-3 min-w-0">
      <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900 leading-relaxed">
        <strong>Đặt lịch theo yêu cầu (06:00 – 22:00):</strong> bạn tự chọn ngày và các ca <strong>2 giờ</strong> gia sư đang rảnh
        (không trùng lịch gia sư đã set và không trùng buổi học sinh khác đã đặt). Gia sư sẽ xác nhận trước khi bạn thanh toán.
      </div>

      <div className="rounded-2xl border border-slate-200 overflow-hidden bg-white">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100 bg-slate-50/70">
          <button
            type="button"
            disabled={weekIdx === 0}
            onClick={() => setWeekIdx((w) => Math.max(0, w - 1))}
            className="p-1.5 rounded-lg hover:bg-white text-slate-600 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Tuần trước"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-xs sm:text-sm font-bold text-slate-800">
            {weekDays[0]?.label} – {weekDays[weekDays.length - 1]?.label}
          </span>
          <button
            type="button"
            disabled={weekIdx >= 3}
            onClick={() => setWeekIdx((w) => Math.min(3, w + 1))}
            className="p-1.5 rounded-lg hover:bg-white text-slate-600 disabled:opacity-35 cursor-pointer disabled:cursor-not-allowed"
            aria-label="Tuần sau"
          >
            <ChevronRight size={16} />
          </button>
        </div>

        <div className="overflow-x-auto">
          <div className="grid grid-cols-7 gap-1.5 p-2.5 min-w-[660px]">
            {weekDays.map((d) => {
              const hasShift = d.shifts.length > 0;
              return (
                <div
                  key={d.dateKey}
                  className={`rounded-xl border p-1.5 flex flex-col gap-1.5 min-w-0 ${
                    hasShift ? "border-slate-200 bg-slate-50/50" : "border-slate-100 bg-slate-50/30"
                  }`}
                >
                  <div className="text-center pb-1 border-b border-slate-100">
                    <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-800">
                      {hasShift && <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />}
                      <span>{d.weekday}</span>
                    </div>
                    <div className="flex items-center justify-center gap-1 mt-0.5">
                      <span className="text-[11px] text-slate-500">{d.label}</span>
                      {hasShift && (
                        <span className="text-[10px] font-semibold px-1 rounded bg-emerald-100 text-emerald-700">
                          {d.shifts.length} ca
                        </span>
                      )}
                    </div>
                  </div>

                  {!hasShift ? (
                    <div className="py-6 text-center text-[11px] text-slate-400">Không có</div>
                  ) : (
                    <div className="space-y-1.5">
                      {d.shifts.map((shift) => {
                        const picked = selectedKeys.includes(`custom-${shift.startTime}_${d.dateKey}`);
                        return (
                          <button
                            key={shift.startTime}
                            type="button"
                            onClick={() => onToggle?.(makeCustomSlot(shift), d.dateKey)}
                            className={`w-full rounded-lg border px-1.5 py-1.5 text-left transition cursor-pointer ${
                              picked
                                ? "border-brand-600 bg-brand-600 text-white shadow-xs"
                                : "border-emerald-200 bg-white hover:border-brand-400 hover:bg-brand-50/40"
                            }`}
                          >
                            <span className="block text-[11px] font-bold leading-tight">
                              {shift.startTime} - {shift.endTime}
                            </span>
                            <span className={`block text-[10px] mt-0.5 ${picked ? "text-white/90" : "text-emerald-700"}`}>
                              {picked ? "✓ Đã chọn" : formatVnd(hourlyRate)}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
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
  const [replyErrors, setReplyErrors] = useState({});

  const { refreshCart } = useCart();
  const [bookingError, setBookingError] = useState("");
  const [bookingOk, setBookingOk] = useState("");
  const [bookingSubjectId, setBookingSubjectId] = useState("");
  const [allSubjects, setAllSubjects] = useState([]);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [scheduledDate, setScheduledDate] = useState("");
  const [selectedSessions, setSelectedSessions] = useState([]); // [{ key, slot, scheduledDate }]
  const [bookingLoading, setBookingLoading] = useState(false);
  const [bookingPrice, setBookingPrice] = useState("");
  const [bookingType, setBookingType] = useState("GROUP"); // "GROUP" | "PRIVATE"
  const [sessionsPerWeek, setSessionsPerWeek] = useState(0); // 0 = tùy chọn, 1..7 buổi/tuần
  const [recurringPattern, setRecurringPattern] = useState("single"); // "single" | "weekly" | "246" | "357" | "67"
  const [recurringMonths, setRecurringMonths] = useState(1);
  const [recurringPaymentPlan, setRecurringPaymentPlan] = useState("FullPackage"); // "FullPackage" | "FirstMonth"
  const [addedToCartModal, setAddedToCartModal] = useState(false);
  const [lastAddedBooking, setLastAddedBooking] = useState(null);
  const [paymentType, setPaymentType] = useState("Online");
  const [reportModal, setReportModal] = useState({ open: false, type: "Review", id: null, name: "", subInfo: "" });
  const [myBookings, setMyBookings] = useState([]);
  const [conflictModal, setConflictModal] = useState(null);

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
      getMyBookings()
        .then((res) => {
          if (cancelled) return;
          const list = Array.isArray(res) ? res : res?.items || [];
          const active = list.filter(
            (b) => !["Cancelled", "Rejected", "Expired"].includes(b.status)
          );
          setMyBookings(active);
        })
        .catch(() => {});
    } else {
      setSavedWishlist(false);
      setMyBookings([]);
    }
    return () => {
      cancelled = true;
    };
  }, [tutorId]);


  useEffect(() => {
    if (!tutor) return;
    const rate = Number(tutor.hourlyRate ?? tutor.hourlyRateMin ?? tutor.hourlyRateMax ?? 0);
    if (!selectedSlot) {
      setBookingPrice("");
      return;
    }
    const hours = slotHours(selectedSlot);
    if (!hours) {
      setBookingPrice("");
      return;
    }
    setBookingPrice(String(Math.round(rate)));
  }, [selectedSlot, tutor]);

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
    if (recurringPattern !== "single" && recurringPattern !== "weekly") {
      if (!selectedSlot) return false;
      const effectiveDate = selectedSlot.specificDate
        ? String(selectedSlot.specificDate).slice(0, 10)
        : scheduledDate;
      return isWithinMinAdvanceHours(effectiveDate, selectedSlot.startTime, 13);
    }
    if (selectedSessions.length > 0) {
      return selectedSessions.some((item) =>
        isWithinMinAdvanceHours(item.scheduledDate, item.slot?.startTime, 13)
      );
    }
    if (!selectedSlot) return false;
    const effectiveDate = selectedSlot.specificDate
      ? String(selectedSlot.specificDate).slice(0, 10)
      : scheduledDate;
    return isWithinMinAdvanceHours(effectiveDate, selectedSlot.startTime, 13);
  }, [recurringPattern, selectedSessions, selectedSlot, scheduledDate]);


  const selectedSlotStatus = useMemo(() => {
    if (!selectedSlot || !scheduledDate) return null;
    const session = (tutor?.busySlots || []).find((b) =>
      b.scheduledDate === scheduledDate &&
      b.startTime < selectedSlot.endTime &&
      b.endTime > selectedSlot.startTime
    );
    const isGroupSession = session?.learningType === "Group";
    const isPrivateSession = session?.learningType === "Private";
    const currentStudents = isGroupSession ? (session.currentStudents ?? 0) : 0;
    const maxCapacity = isGroupSession ? (session.maxCapacity ?? 5) : (selectedSlot.maxCapacity ?? 5);
    const isFull = isGroupSession && (session.sessionStatus === "Full" || currentStudents >= maxCapacity);

    let blocked = false;
    let reason = "";
    if (bookingType === "PRIVATE") {
      if (session || (!selectedSlot.isRecurring && selectedSlot.isBooked)) {
        blocked = true;
        reason = isGroupSession
          ? `Khung giờ đã có lớp (${currentStudents}/${maxCapacity} học viên).`
          : "Khung giờ này đã có người đặt.";
      }
    } else {
      if (isPrivateSession) {
        blocked = true;
        reason = "Khung giờ này đã được đăng ký học kèm 1-1.";
      } else if (isFull) {
        blocked = true;
        reason = "Lớp học này đã đủ học viên (Đã đầy).";
      } else if (!selectedSlot.isRecurring && selectedSlot.isBooked && !session) {
        blocked = true;
        reason = "Khung giờ này đã được đặt.";
      }
    }

    return { session, isGroupSession, isPrivateSession, currentStudents, maxCapacity, isFull, blocked, reason };
  }, [selectedSlot, scheduledDate, tutor?.busySlots, bookingType]);

  const isRecurringPackage = recurringPattern !== "single";
  const isFixedPattern = recurringPattern === "246" || recurringPattern === "357" || recurringPattern === "67";

  const recurringPatternDays = useMemo(() => {
    if (recurringPattern === "246") return new Set([1, 3, 5]);
    if (recurringPattern === "357") return new Set([2, 4, 6]);
    if (recurringPattern === "67") return new Set([6, 7]);
    return new Set();
  }, [recurringPattern]);

  const recurringPatternValid = useMemo(() => {
    if (!isFixedPattern || !selectedSlot) return true;
    if (!selectedSlot.isRecurring || selectedSlot.dayOfWeek == null) return false;
    const normDay = Number(selectedSlot.dayOfWeek) === 0 ? 7 : Number(selectedSlot.dayOfWeek);
    return recurringPatternDays.has(normDay);
  }, [isFixedPattern, selectedSlot, recurringPatternDays]);

  const slots = Array.isArray(tutor?.availableSlots) ? tutor.availableSlots : [];

  const fixedPatternMissingDays = useMemo(() => {
    if (!isFixedPattern || !selectedSlot || !recurringPatternValid) return [];
    const daysOpen = new Set(
      slots
        .filter((s) => s.isRecurring && s.startTime === selectedSlot.startTime && s.endTime === selectedSlot.endTime)
        .map((s) => (Number(s.dayOfWeek) === 0 ? 7 : Number(s.dayOfWeek)))
    );
    return Array.from(recurringPatternDays)
      .filter((d) => !daysOpen.has(d))
      .sort((a, b) => a - b)
      .map((d) => ISO_DAY_LABELS[d] || `Thứ ${d}`);
  }, [isFixedPattern, selectedSlot, recurringPatternValid, slots, recurringPatternDays]);

  const recurringOccurrences = useMemo(() => {
    if (!isRecurringPackage) return [];
    const todayStr = formatDateKey(new Date());
    const weekAheadStr = addDaysStr(todayStr, 7);
    if (recurringPattern === "weekly") {
      const occs = [];
      for (const item of selectedSessions) {
        if (!item.slot?.isRecurring && !item.slot?.isCustom) continue;
        const startStr = String(item.scheduledDate || "").slice(0, 10);
        const start = new Date(`${startStr}T12:00:00`);
        if (Number.isNaN(start.getTime())) continue;
        const anchorStr = startStr >= todayStr && startStr <= weekAheadStr ? todayStr : startStr;
        const endStr = addMonthsStr(anchorStr, recurringMonths);
        const hrs = slotHours(item.slot);
        for (const d = new Date(start); formatDateKey(d) < endStr; d.setDate(d.getDate() + 7)) {
          const dateStr = formatDateKey(d);
          occs.push({ key: `${item.slot.slotId}_${dateStr}`, dateStr, hours: hrs, slot: item.slot });
        }
      }
      return occs.sort((a, b) => a.dateStr.localeCompare(b.dateStr));
    }
    if (!scheduledDate || !selectedSlot?.isRecurring || recurringPatternDays.size === 0) return [];
    const startStr = String(scheduledDate).slice(0, 10);
    const start = new Date(`${startStr}T12:00:00`);
    if (Number.isNaN(start.getTime())) return [];
    const anchorStr = startStr >= todayStr && startStr <= weekAheadStr ? todayStr : startStr;
    const endStr = addMonthsStr(anchorStr, recurringMonths);
    const hrs = slotHours(selectedSlot);
    const occs = [];
    for (const d = new Date(start); formatDateKey(d) < endStr; d.setDate(d.getDate() + 1)) {
      const isoDay = d.getDay() === 0 ? 7 : d.getDay();
      if (recurringPatternDays.has(isoDay)) {
        const dateStr = formatDateKey(d);
        occs.push({ key: `${selectedSlot.slotId}_${dateStr}`, dateStr, hours: hrs, slot: selectedSlot });
      }
    }
    return occs;
  }, [isRecurringPackage, recurringPattern, selectedSessions, scheduledDate, selectedSlot, recurringMonths, recurringPatternDays]);

  const recurringOverview = useMemo(
    () => Array.from(new Set(recurringOccurrences.map((o) => o.dateStr))).sort(),
    [recurringOccurrences]
  );

  const findStudentScheduleConflict = (slot, dateStr) => {
    if (!slot || !dateStr) return null;
    const hit = myBookings.find(
      (b) =>
        b.scheduledDate === dateStr &&
        b.startTime < slot.endTime &&
        b.endTime > slot.startTime
    );
    if (!hit) return null;
    const selectedSubj =
      ((tutor?.subjectDetails?.length > 0 ? tutor.subjectDetails : allSubjects) || []).find(
        (s) => String(s.subjectId) === String(bookingSubjectId)
      )?.subjectName || "Môn đang chọn";
    return {
      selectedSubject: selectedSubj,
      conflictSubject: hit.subjectName || "Môn học khác",
      conflictTutor: hit.tutorName || "",
      date: dateStr,
      startTime: hit.startTime,
      endTime: hit.endTime,
      slotStart: slot.startTime,
      slotEnd: slot.endTime,
      status: hit.status,
    };
  };

  const handleSelectSlot = (slot, explicitDate = "") => {
    setBookingError("");
    setBookingOk("");
    let effectiveDate = explicitDate || scheduledDate;
    if (slot.specificDate) {
      const parts = String(slot.specificDate).split("-");
      if (parts.length === 3) {
        effectiveDate = `${parts[0]}-${parts[1]}-${parts[2].slice(0, 2)}`;
      } else {
        const d = new Date(slot.specificDate);
        effectiveDate = formatDateKey(d);
      }
      setScheduledDate(effectiveDate);
    } else if (slot.isRecurring && slot.dayOfWeek != null) {
      if (!effectiveDate || !checkDateMatchesSlot(slot, effectiveDate).valid) {
        const list = getUpcomingDatesForSlot(slot, 6);
        const firstOpen = list.find((item) => !item.isBooked) || list[0];
        effectiveDate = firstOpen ? firstOpen.dateStr : "";
      }
      setScheduledDate(effectiveDate);
    }

    if (!effectiveDate) return;
    if (isRecurringPackage && !slot.isRecurring && !slot.isCustom) {
      setBookingError("Khung giờ ngày lẻ chỉ đặt theo từng buổi, không áp dụng cho gói định kỳ. Hãy chọn khung giờ lặp hàng tuần hoặc đổi sang 'Chọn từng buổi'.");
      return;
    }

    const key = `${slot.slotId}_${effectiveDate}`;
    const exists = selectedSessions.some((item) => item.key === key);

    if (!exists) {
      const conflict = findStudentScheduleConflict(slot, effectiveDate);
      if (conflict) {
        setConflictModal(conflict);
        return;
      }
    }

    if (isFixedPattern) {
      setSelectedSlot(slot);
      setSelectedSessions([{ key, slot, scheduledDate: effectiveDate }]);
      return;
    }
    if (!exists && sessionsPerWeek > 0 && selectedSessions.length >= sessionsPerWeek) {
      setBookingError(`Bạn đã chọn đủ ${sessionsPerWeek} buổi/tuần. Hãy bỏ chọn 1 buổi nếu muốn đổi.`);
      return;
    }

    if (!exists && recurringPattern === "weekly") {
      const pickedDate = new Date(`${effectiveDate}T12:00:00`);
      const pickedIso = pickedDate.getDay() === 0 ? 7 : pickedDate.getDay();
      const duplicateWeekly = selectedSessions.some((item) => {
        const itemDate = new Date(`${item.scheduledDate}T12:00:00`);
        const itemIso = itemDate.getDay() === 0 ? 7 : itemDate.getDay();
        return itemIso === pickedIso && item.slot.startTime < slot.endTime && item.slot.endTime > slot.startTime;
      });
      if (duplicateWeekly) {
        setBookingError("Khi lặp hàng tuần, mỗi thứ + khung giờ chỉ cần chọn 1 buổi bắt đầu (hệ thống sẽ tự lặp cho các tuần tiếp theo).");
        return;
      }
    }

    const next = exists
      ? selectedSessions.filter((item) => item.key !== key)
      : [...selectedSessions, { key, slot, scheduledDate: effectiveDate }];
    const last = next[next.length - 1] || null;
    setSelectedSessions(next);
    setSelectedSlot(last ? last.slot : null);
    setScheduledDate(last ? last.scheduledDate : "");
  };

  const removeSelectedSession = (key) => {
    const next = selectedSessions.filter((item) => item.key !== key);
    const last = next[next.length - 1] || null;
    setSelectedSessions(next);
    setSelectedSlot(last ? last.slot : null);
    setScheduledDate(last ? last.scheduledDate : "");
  };

  const extractBookingResult = (res) => {
    const wrapper =
      res?.booking && (Array.isArray(res.booking.bookingIds) || res.booking.booking)
        ? res.booking
        : res;
    const firstBooking = wrapper?.booking?.bookingId
      ? wrapper.booking
      : wrapper?.bookingId
        ? wrapper
        : null;
    const ids = Array.isArray(wrapper?.bookingIds)
      ? wrapper.bookingIds.filter(Boolean)
      : firstBooking?.bookingId
        ? [firstBooking.bookingId]
        : [];
    return { wrapper, firstBooking, ids };
  };

  const handleBook = async (e, isDirectCheckout = true) => {
    if (e && e.preventDefault) e.preventDefault();
    setBookingError("");
    setBookingOk("");
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }

    const rate = Number(tutor?.hourlyRate ?? tutor?.hourlyRateMin ?? tutor?.hourlyRateMax ?? tutor?.price ?? 0);

    const checkSessionConflict = (slot, dateStr) => {
      if (isWithinMinAdvanceHours(dateStr, slot.startTime, 13)) {
        return `Buổi ${dateStr.split("-").reverse().join("/")} (${slot.startTime}) nằm trong vòng 13 giờ tới, không thể đặt.`;
      }
      const session = (tutor?.busySlots || []).find((b) =>
        b.scheduledDate === dateStr &&
        b.startTime < slot.endTime &&
        b.endTime > slot.startTime
      );
      if (bookingType === "PRIVATE" && (session || (!slot.isRecurring && slot.isBooked))) {
        return `Khung giờ ${dateStr.split("-").reverse().join("/")} (${slot.startTime}) đã có người đặt.`;
      }
      if (bookingType === "GROUP") {
        if (session?.learningType === "Private") {
          return `Khung giờ ${dateStr.split("-").reverse().join("/")} (${slot.startTime}) đã được đăng ký 1-1.`;
        }
        const currentStudents = session?.learningType === "Group" ? (session.currentStudents ?? 0) : 0;
        const maxCap = session?.learningType === "Group" ? (session.maxCapacity ?? 5) : (slot.maxCapacity ?? 5);
        if (session?.sessionStatus === "Full" || (session?.learningType === "Group" && currentStudents >= maxCap)) {
          return `Lớp ${dateStr.split("-").reverse().join("/")} (${slot.startTime}) đã đủ học viên.`;
        }
        if (!slot.isRecurring && slot.isBooked && !session) {
          return `Khung giờ ${dateStr.split("-").reverse().join("/")} (${slot.startTime}) đã được đặt.`;
        }
      }
      return "";
    };

    if (isRecurringPackage) {
      const packageTargets = recurringPattern === "weekly"
        ? (selectedSessions.length > 0
          ? selectedSessions
          : (selectedSlot && scheduledDate ? [{ key: `${selectedSlot.slotId}_${scheduledDate}`, slot: selectedSlot, scheduledDate }] : []))
        : (selectedSlot && scheduledDate ? [{ key: `${selectedSlot.slotId}_${scheduledDate}`, slot: selectedSlot, scheduledDate }] : []);

      if (packageTargets.length === 0) {
        setBookingError("Hãy chọn ít nhất một khung giờ trống phù hợp với lịch định kỳ.");
        return;
      }
      if (isFixedPattern && !recurringPatternValid) {
        setBookingError("Khung giờ đã chọn không thuộc thứ trong lịch định kỳ. Vui lòng chọn khung giờ tương ứng.");
        return;
      }
      if (isFixedPattern && fixedPatternMissingDays.length > 0) {
        setBookingError(`Gia sư chưa mở lịch lặp lại cùng khung giờ cho ${fixedPatternMissingDays.join(", ")}.`);
        return;
      }
      for (const item of packageTargets) {
        if (!item.slot?.isRecurring && !item.slot?.isCustom) {
          setBookingError("Gói học định kỳ yêu cầu khung giờ lặp lại theo thứ.");
          return;
        }
        const conflictMsg = checkSessionConflict(item.slot, item.scheduledDate);
        if (conflictMsg) {
          setBookingError(conflictMsg);
          return;
        }
      }

      setBookingLoading(true);
      const allBookingIds = [];
      const firstMonthBookingIds = [];
      let firstBookingObj = null;
      let totalRecurringCount = 0;
      let totalPackageAmount = 0;
      let lastEndDate = "";
      let lastResMsg = "";
      try {
        for (const item of packageTargets) {
          const payload = {
            tutorId: Number(tutorId),
            slotId: item.slot.isCustom ? null : item.slot.slotId,
            subjectId: Number(bookingSubjectId),
            scheduledDate: item.scheduledDate,
            startTime: item.slot.startTime,
            endTime: item.slot.endTime,
            price: Math.round(rate),
            paymentType,
            isRecurringPackage: true,
            recurringWeekPattern: recurringPattern,
            recurringMonths,
            recurringPaymentPlan: recurringMonths > 1 ? recurringPaymentPlan : "FullPackage",
            learningType: bookingType === "GROUP" ? "Group" : "Private",
          };
          const res = await createBooking(payload);
          lastResMsg = res.message || lastResMsg;
          const { wrapper, firstBooking, ids } = extractBookingResult(res);
          if (!firstBookingObj && firstBooking) firstBookingObj = firstBooking;
          allBookingIds.push(...ids);
          if (Array.isArray(wrapper?.firstMonthBookingIds)) {
            firstMonthBookingIds.push(...wrapper.firstMonthBookingIds);
          }
          totalRecurringCount += Number(wrapper?.recurringCount || ids.length || 0);
          totalPackageAmount += Number(wrapper?.totalPrice || firstBooking?.price || 0);
          if (wrapper?.endDate && (!lastEndDate || wrapper.endDate > lastEndDate)) {
            lastEndDate = wrapper.endDate;
          }
        }
        await refreshCart();

        if (isDirectCheckout) {
          const checkoutIds =
            recurringMonths > 1 && recurringPaymentPlan === "FirstMonth" && firstMonthBookingIds.length > 0
              ? firstMonthBookingIds
              : allBookingIds;
          if (checkoutIds.length > 0) {
            const idsQuery = checkoutIds.length > 1 ? `?ids=${checkoutIds.join(",")}` : "";
            navigate(`/checkout/${checkoutIds[0]}${idsQuery}`);
            return;
          }
          setBookingOk(`${lastResMsg || "Đặt lịch định kỳ thành công!"} Đang chuyển đến giỏ hàng để thanh toán...`);
          navigate("/cart");
          return;
        }

        const foundSubject = (tutor?.subjectDetails || []).find((s) => String(s.subjectId) === String(bookingSubjectId));
        setLastAddedBooking({
          ...(firstBookingObj || {}),
          count: allBookingIds.length,
          recurringCount: totalRecurringCount || allBookingIds.length,
          recurringMonths,
          totalPrice: totalPackageAmount || firstBookingObj?.price || 0,
          endDate: lastEndDate || firstBookingObj?.scheduledDate || "",
          tutorName: tutor?.name,
          subjectName: foundSubject?.subjectName || "Môn học",
        });
        setAddedToCartModal(true);

        const detail = await getTutorDetail(tutorId);
        setTutor(detail);
        setSelectedSlot(null);
        setSelectedSessions([]);
        setScheduledDate("");
      } catch (err) {
        if (allBookingIds.length > 0) {
          await refreshCart().catch(() => {});
        }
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
      return;
    }

    const targets = selectedSessions.length > 0
      ? selectedSessions
      : (selectedSlot && scheduledDate ? [{ key: `${selectedSlot.slotId}_${scheduledDate}`, slot: selectedSlot, scheduledDate }] : []);

    if (targets.length === 0) {
      setBookingError("Hãy chọn ít nhất một khung giờ trống.");
      return;
    }

    for (const item of targets) {
      const conflictMsg = checkSessionConflict(item.slot, item.scheduledDate);
      if (conflictMsg) {
        setBookingError(conflictMsg);
        return;
      }
    }

    setBookingLoading(true);
    const createdBookings = [];
    try {
      let totalAmount = 0;
      for (const item of targets) {
        const payload = {
          tutorId: Number(tutorId),
          slotId: item.slot.isCustom ? null : item.slot.slotId,
          subjectId: Number(bookingSubjectId),
          scheduledDate: item.scheduledDate,
          startTime: item.slot.startTime,
          endTime: item.slot.endTime,
          price: Math.round(rate),
          paymentType,
          isRecurringPackage: false,
          learningType: bookingType === "GROUP" ? "Group" : "Private",
        };
        const res = await createBooking(payload);
        const { firstBooking } = extractBookingResult(res);
        if (firstBooking) {
          createdBookings.push(firstBooking);
          totalAmount += Number(firstBooking.price || 0);
        }
      }

      await refreshCart();

      if (isDirectCheckout) {
        const createdIds = createdBookings.map((b) => b.bookingId).filter(Boolean);
        if (createdIds.length > 0) {
          const idsQuery = createdIds.length > 1 ? `?ids=${createdIds.join(",")}` : "";
          navigate(`/checkout/${createdIds[0]}${idsQuery}`);
          return;
        }
        navigate("/cart");
        return;
      }

      const foundSubject = (tutor?.subjectDetails || []).find((s) => String(s.subjectId) === String(bookingSubjectId));
      const firstBooking = createdBookings[0] || {};
      const lastBooking = createdBookings[createdBookings.length - 1] || {};
      setLastAddedBooking({
        ...firstBooking,
        count: createdBookings.length,
        recurringCount: createdBookings.length,
        totalPrice: totalAmount || firstBooking.price || 0,
        endDate: createdBookings.length > 1 ? lastBooking.scheduledDate : "",
        tutorName: tutor?.name,
        subjectName: foundSubject?.subjectName || "Môn học",
      });
      setAddedToCartModal(true);

      const detail = await getTutorDetail(tutorId);
      setTutor(detail);
      setSelectedSlot(null);
      setSelectedSessions([]);
      setScheduledDate("");
    } catch (err) {
      if (createdBookings.length > 0) {
        await refreshCart().catch(() => {});
      }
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
  const certificates = Array.isArray(tutor?.certificates) ? tutor.certificates : [];
  const locationText = [tutor?.district, tutor?.city].filter(Boolean).join(", ");
  const hourlyRate = Number(tutor?.hourlyRate ?? tutor?.hourlyRateMin ?? tutor?.hourlyRateMax ?? tutor?.price ?? 0);
  const totalHours = isRecurringPackage
    ? recurringOccurrences.reduce((sum, occ) => sum + occ.hours, 0)
    : selectedSessions.reduce((sum, item) => sum + slotHours(item.slot), 0);
  const hours = selectedSlot ? slotHours(selectedSlot) : 0;
  const sessionPrice = Math.round((isRecurringPackage ? (selectedSlot ? 1 : 0) : selectedSessions.length) * hourlyRate);
  const totalPackagePrice = isRecurringPackage
    ? Math.round(recurringOccurrences.length * hourlyRate)
    : Math.round(selectedSessions.length * hourlyRate);
  const firstMonthCutoff = useMemo(() => {
    const first = recurringOccurrences[0]?.dateStr;
    if (!first) return "";
    const todayStr = formatDateKey(new Date());
    const anchorStr = first >= todayStr && first <= addDaysStr(todayStr, 7) ? todayStr : first;
    return addMonthsStr(anchorStr, 1);
  }, [recurringOccurrences]);
  const firstMonthOccurrences = useMemo(
    () => (firstMonthCutoff ? recurringOccurrences.filter((o) => o.dateStr < firstMonthCutoff) : []),
    [recurringOccurrences, firstMonthCutoff]
  );
  const firstMonthPrice = Math.round(firstMonthOccurrences.length * hourlyRate);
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
                <div className="w-full min-w-0 flex-1">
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
                  <div className="flex flex-wrap items-center gap-3 mt-3">
                    <StarRating value={average} readOnly />
                    <span className="text-sm font-semibold text-slate-800">{average.toFixed(2)}</span>
                    <span className="text-sm text-slate-400">{total} đánh giá</span>
                    {!isOwnProfile && (
                      <div className="flex items-center gap-3 whitespace-nowrap sm:ml-auto">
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
                <InfoChip icon={<Wallet size={16} />} label="Học phí" value={`${priceText} / buổi`} />
                <InfoChip icon={<GraduationCap size={16} />} label="Hình thức" value={tutor.teachingMode === "Both" ? "Online & Offline" : tutor.teachingMode || "—"} />
                <InfoChip icon={<MapPin size={16} />} label="Khu vực" value={locationText || "—"} />
              </div>
            </div>

            <div className="grid lg:grid-cols-[1fr_390px] gap-6 items-start">
              <div className="space-y-6 min-w-0">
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
                    <h2 className="font-semibold text-slate-900">
                      {bookingType === "PRIVATE" ? "Lịch theo yêu cầu (Kèm 1-1)" : "Lịch trống"}
                    </h2>
                  </div>

                  {bookingType === "PRIVATE" ? (
                    <CustomRequestPicker
                      slots={slots}
                      busySlots={tutor?.busySlots || []}
                      selectedKeys={selectedSessions.map((s) => s.key)}
                      onToggle={handleSelectSlot}
                      hourlyRate={hourlyRate}
                    />
                  ) : slots.length === 0 ? (
                    <p className="text-sm text-slate-500">Gia sư chưa mở khung giờ trống.</p>
                  ) : (
                    <div className="grid md:grid-cols-[minmax(280px,1fr)_220px] gap-4">
                      <BookingAvailabilityCalendar
                        slots={slots}
                        busySlots={tutor?.busySlots || []}
                        rangeStart={formatDateKey(new Date())}
                        rangeEnd={(() => {
                          const end = new Date();
                          end.setMonth(end.getMonth() + 1);
                          end.setDate(end.getDate() - 1);
                          return formatDateKey(end);
                        })()}
                        selectedDate={scheduledDate}
                        selectedSessionKeys={selectedSessions.map((s) => s.key)}
                        onSelectDate={(dateKey) => {
                          setScheduledDate(dateKey);
                          if (isFixedPattern) {
                            setSelectedSlot(null);
                            setSelectedSessions([]);
                          }
                          setBookingError("");
                          setBookingOk("");
                        }}
                        onSelectSlot={handleSelectSlot}
                        bookingType={bookingType}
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
                              const normDay = Number(slot.dayOfWeek) === 0 ? 7 : Number(slot.dayOfWeek);
                              return normDay === isoDay;
                            }
                            return false;
                          }).filter((slot) => {
                            if (bookingType === "PRIVATE") {
                              return true;
                            }
                            const session = (tutor?.busySlots || []).find((b) =>
                              b.scheduledDate === scheduledDate &&
                              b.startTime < slot.endTime &&
                              b.endTime > slot.startTime
                            );
                            if (session?.learningType === "Private") return false;
                            if (!slot.isRecurring && slot.isBooked && !session) return false;
                            return true;
                          });
                          if (dateSlots.length === 0) {
                            return (
                              <p className="text-xs text-slate-400">
                                {bookingType === "PRIVATE"
                                  ? "Không còn khung giờ rảnh 1-1 trong ngày này."
                                  : "Không có khung giờ lớp học trong ngày này."}
                              </p>
                            );
                          }
                          return dateSlots.map((slot) => {
                            const session = (tutor?.busySlots || []).find((b) =>
                              b.scheduledDate === scheduledDate &&
                              b.startTime < slot.endTime &&
                              b.endTime > slot.startTime
                            );
                            const isGroupSession = session?.learningType === "Group";
                            const isPrivateSession = session?.learningType === "Private";
                            const currentStudents = isGroupSession ? (session.currentStudents ?? 0) : 0;
                            const maxCapacity = isGroupSession ? (session.maxCapacity ?? 5) : (slot.maxCapacity ?? 5);
                            const isFull = isGroupSession && (session.sessionStatus === "Full" || currentStudents >= maxCapacity);
                            const tooClose = isWithinMinAdvanceHours(scheduledDate, slot.startTime, 13);

                            let disabled = tooClose;
                            let statusText = "";
                            let badgeClass = "bg-emerald-100 text-emerald-700";

                            if (bookingType === "PRIVATE") {
                              if (session || (!slot.isRecurring && slot.isBooked)) {
                                disabled = true;
                                statusText = isGroupSession ? `Đã có lớp (${currentStudents}/${maxCapacity})` : "Đã đặt 1-1";
                                badgeClass = "bg-slate-200 text-slate-600";
                              } else if (tooClose) {
                                statusText = "Quá sát giờ";
                                badgeClass = "bg-amber-100 text-amber-700";
                              } else {
                                statusText = "Còn trống 1-1";
                              }
                            } else {
                              if (isPrivateSession) {
                                disabled = true;
                                statusText = "Đã đặt 1-1";
                                badgeClass = "bg-slate-200 text-slate-600";
                              } else if (isFull) {
                                disabled = true;
                                statusText = `Đã đầy (${currentStudents}/${maxCapacity})`;
                                badgeClass = "bg-rose-100 text-rose-700";
                              } else if (!slot.isRecurring && slot.isBooked && !session) {
                                disabled = true;
                                statusText = "Đã đặt";
                                badgeClass = "bg-slate-200 text-slate-600";
                              } else if (tooClose) {
                                statusText = `${currentStudents}/${maxCapacity} · Quá sát giờ`;
                                badgeClass = "bg-amber-100 text-amber-700";
                              } else {
                                statusText = `${currentStudents}/${maxCapacity} học viên`;
                              }
                            }

                            const sessionKey = `${slot.slotId}_${scheduledDate}`;
                            const isSlotSelected = isRecurringPackage
                              ? selectedSlot?.slotId === slot.slotId
                              : selectedSessions.some((item) => item.key === sessionKey);
                            return (
                              <button
                                key={slot.slotId}
                                type="button"
                                disabled={disabled}
                                onClick={() => !disabled && handleSelectSlot(slot)}
                                className={`w-full text-left rounded-xl border px-3 py-2.5 transition ${
                                  disabled
                                    ? "border-slate-200 bg-slate-50 text-slate-400 cursor-not-allowed opacity-75"
                                    : isSlotSelected
                                      ? "border-brand-600 bg-brand-50 shadow-sm"
                                      : "border-slate-200 hover:border-brand-300"
                                }`}
                              >
                                <span className="flex items-center justify-between gap-1.5">
                                  <span className="flex items-center gap-1.5 text-sm font-bold text-slate-800">
                                    <Clock size={14} className={disabled ? "text-slate-400" : "text-brand-600"} />
                                    {slot.startTime} – {slot.endTime}
                                  </span>
                                  {isSlotSelected && (
                                    <span className="text-[10px] font-bold text-brand-700 bg-brand-100 px-1.5 py-0.5 rounded">
                                      Đã chọn
                                    </span>
                                  )}
                                </span>
                                <span className="block text-[11px] text-slate-500 mt-1">
                                  {slotHours(slot)} giờ • {formatVnd(Math.round(hourlyRate))}/buổi
                                </span>
                                <span className={`inline-block mt-1.5 text-[10px] font-semibold px-2 py-0.5 rounded-full ${badgeClass}`}>
                                  {statusText}
                                </span>
                              </button>
                            );
                          });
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
                            <div className="mt-2">
                              <form
                                className="flex gap-2"
                                onSubmit={async (e) => {
                                  e.preventDefault();
                                  const reply = (replyDrafts[item.reviewId] || "").trim();
                                  if (!reply) return;
                                  setReplyBusy(item.reviewId);
                                  setReplyErrors((prev) => ({ ...prev, [item.reviewId]: "" }));
                                  try {
                                    const data = await replyToReview(item.reviewId, reply);
                                    setSummary(data);
                                    setReplyDrafts((prev) => ({ ...prev, [item.reviewId]: "" }));
                                  } catch (err) {
                                    setReplyErrors((prev) => ({
                                      ...prev,
                                      [item.reviewId]: err.response?.data?.message || "Không gửi được phản hồi.",
                                    }));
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
                                  className="h-9 px-3 rounded-lg bg-slate-900 text-white text-xs disabled:opacity-50 cursor-pointer"
                                >
                                  {replyBusy === item.reviewId ? "Đang gửi..." : "Gửi"}
                                </button>
                              </form>
                              {replyErrors[item.reviewId] && (
                                <p className="text-xs text-red-600 mt-1">{replyErrors[item.reviewId]}</p>
                              )}
                            </div>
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
                    Chọn hình thức học và khung giờ phù hợp từ lịch trống bên trái.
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
                    <form onSubmit={(e) => handleBook(e, true)} className="space-y-3">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setBookingType("GROUP");
                            setSelectedSlot(null);
                            setSelectedSessions([]);
                            setBookingError("");
                            setBookingOk("");
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            bookingType === "GROUP"
                              ? "border-brand-600 bg-brand-50 text-brand-800 shadow-xs"
                              : "border-slate-200 text-slate-700 hover:border-brand-300"
                          }`}
                        >
                          <span className="block text-xs font-bold">Học theo lớp</span>
                          <span className="block mt-0.5 text-[10px] text-slate-500">Lớp nhóm · Tối đa 5 học viên</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setBookingType("PRIVATE");
                            setRecurringPattern("single");
                            setRecurringMonths(1);
                            setSessionsPerWeek(0);
                            setScheduledDate("");
                            setSelectedSlot(null);
                            setSelectedSessions([]);
                            setBookingError("");
                            setBookingOk("");
                          }}
                          className={`rounded-xl border px-3 py-2.5 text-left transition ${
                            bookingType === "PRIVATE"
                              ? "border-brand-600 bg-brand-50 text-brand-800 shadow-xs"
                              : "border-slate-200 text-slate-700 hover:border-brand-300"
                          }`}
                        >
                          <span className="block text-xs font-bold">Kèm 1-1</span>
                          <span className="block mt-0.5 text-[10px] text-slate-500">Học riêng với gia sư</span>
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
                        <div className="flex items-center justify-between mb-1.5">
                          <span className="text-sm text-slate-600">Bạn muốn học 1 tuần bao nhiêu buổi?</span>
                          {sessionsPerWeek > 0 && !isFixedPattern && (
                            <span className={`text-[11px] font-semibold ${selectedSessions.length === sessionsPerWeek ? "text-emerald-600" : "text-brand-700"}`}>
                              {selectedSessions.length}/{sessionsPerWeek} buổi
                            </span>
                          )}
                        </div>
                        <div className="grid grid-cols-4 gap-1.5">
                          {[
                            { value: 0, label: "Tùy chọn" },
                            { value: 1, label: "1 buổi" },
                            { value: 2, label: "2 buổi" },
                            { value: 3, label: "3 buổi" },
                            { value: 4, label: "4 buổi" },
                            { value: 5, label: "5 buổi" },
                            { value: 6, label: "6 buổi" },
                            { value: 7, label: "7 buổi" },
                          ].map((opt) => (
                            <button
                              key={opt.value}
                              type="button"
                              onClick={() => {
                                setSessionsPerWeek(opt.value);
                                setBookingError("");
                                if (isFixedPattern) {
                                  setRecurringPattern("weekly");
                                }
                                if (opt.value > 0 && selectedSessions.length > opt.value) {
                                  const trimmed = selectedSessions.slice(0, opt.value);
                                  setSelectedSessions(trimmed);
                                  setSelectedSlot(trimmed[trimmed.length - 1]?.slot || null);
                                  setScheduledDate(trimmed[trimmed.length - 1]?.scheduledDate || "");
                                }
                              }}
                              className={`py-1.5 px-2 rounded-lg text-xs font-semibold border transition cursor-pointer ${
                                sessionsPerWeek === opt.value
                                  ? "border-brand-600 bg-brand-50 text-brand-800 shadow-2xs"
                                  : "border-slate-200 bg-white text-slate-600 hover:border-brand-300"
                              }`}
                            >
                              {opt.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <label className="block text-sm text-slate-600">
                          Lịch học
                          <select
                            value={recurringPattern}
                            onChange={(e) => {
                              const val = e.target.value;
                              setRecurringPattern(val);
                              setBookingError("");
                              if (val === "246" || val === "357") setSessionsPerWeek(3);
                              else if (val === "67") setSessionsPerWeek(2);
                              else if (val === "single") setSessionsPerWeek(0);
                              if ((val === "246" || val === "357" || val === "67") && selectedSessions.length > 1) {
                                const last = selectedSessions[selectedSessions.length - 1];
                                setSelectedSessions([last]);
                                setSelectedSlot(last.slot);
                                setScheduledDate(last.scheduledDate);
                              }
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                          >
                            <option value="single">Chọn từng buổi</option>
                            <option value="weekly">Lặp hàng tuần (nhiều ngày)</option>
                            {bookingType === "GROUP" && (
                              <>
                                <option value="246">Thứ 2 - 4 - 6</option>
                                <option value="357">Thứ 3 - 5 - 7</option>
                                <option value="67">Thứ 7 - Chủ nhật</option>
                              </>
                            )}
                          </select>
                        </label>
                        <label className="block text-sm text-slate-600">
                          Thời gian học
                          <select
                            value={isRecurringPackage ? recurringMonths : 0}
                            onChange={(e) => {
                              const months = Number(e.target.value);
                              setBookingError("");
                              if (months === 0) {
                                setRecurringPattern("single");
                                setRecurringMonths(1);
                                setSessionsPerWeek(0);
                              } else {
                                setRecurringMonths(months);
                                if (recurringPattern === "single") {
                                  setRecurringPattern("weekly");
                                }
                              }
                            }}
                            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                          >
                            <option value={0}>Theo buổi đã chọn (không lặp)</option>
                            {Array.from({ length: 12 }, (_, i) => i + 1).map((months) => (
                              <option key={months} value={months}>{months === 1 ? "1 tháng" : `${months} tháng`}</option>
                            ))}
                          </select>
                        </label>
                      </div>

                      {isFixedPattern && selectedSlot && !recurringPatternValid && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
                          <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Khung giờ đã chọn không thuộc lịch{" "}
                            <strong>
                              {recurringPattern === "246"
                                ? "Thứ 2 - 4 - 6"
                                : recurringPattern === "357"
                                  ? "Thứ 3 - 5 - 7"
                                  : "Thứ 7 - Chủ nhật"}
                            </strong>
                            . Vui lòng chọn khung giờ vào đúng các thứ tương ứng.
                          </span>
                        </div>
                      )}

                      {isFixedPattern && selectedSlot && recurringPatternValid && fixedPatternMissingDays.length > 0 && (
                        <div className="p-2.5 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-800 flex items-start gap-2">
                          <AlertCircle size={16} className="text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Gia sư chưa mở lịch lặp lại cùng khung giờ <strong>{selectedSlot.startTime}–{selectedSlot.endTime}</strong> vào{" "}
                            <strong>{fixedPatternMissingDays.join(", ")}</strong>. Hãy chọn khung giờ khác hoặc đổi sang <strong>Lặp hàng tuần (nhiều ngày)</strong>.
                          </span>
                        </div>
                      )}

                      {isRecurringPackage && recurringOccurrences.length > 0 && (recurringPattern === "weekly" ? selectedSessions.length > 0 : (selectedSlot && recurringPatternValid && fixedPatternMissingDays.length === 0)) && (
                        <div className="rounded-xl border border-brand-100 bg-brand-50/40 p-3 text-xs text-slate-700 space-y-1">
                          <p className="font-semibold text-slate-900">
                            {recurringPattern === "weekly"
                              ? `Lặp hàng tuần (${selectedSessions.length} ca/tuần)`
                              : recurringPattern === "246"
                                ? "Thứ 2 - 4 - 6"
                                : recurringPattern === "357"
                                  ? "Thứ 3 - 5 - 7"
                                  : "Thứ 7 - Chủ nhật"}
                            {recurringPattern !== "weekly" && selectedSlot ? ` • ${selectedSlot.startTime}–${selectedSlot.endTime}` : ""}
                          </p>
                          <p>
                            Thời hạn: {recurringMonths} tháng • Dự kiến <strong>{recurringOccurrences.length} buổi</strong>
                          </p>
                          <p className="text-[11px] text-slate-500">
                            Các buổi: {recurringOverview.slice(0, 6).map((d) => d.split("-").reverse().join("/")).join(", ")}
                            {recurringOverview.length > 6 ? "..." : ""}
                          </p>
                        </div>
                      )}

                      {(!isFixedPattern) && selectedSessions.length > 0 ? (
                        <div className="space-y-1.5">
                          <div className="flex items-center justify-between text-xs text-slate-600">
                            <span className="font-semibold">
                              Đã chọn {selectedSessions.length} buổi ({bookingType === "GROUP" ? "Học theo lớp" : "Kèm 1-1"})
                            </span>
                            {selectedSessions.length > 1 && (
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedSessions([]);
                                  setSelectedSlot(null);
                                }}
                                className="text-rose-600 hover:underline font-medium"
                              >
                                Xóa tất cả
                              </button>
                            )}
                          </div>
                          <div className="max-h-36 overflow-y-auto space-y-1.5 pr-1">
                            {selectedSessions.map((item) => (
                              <div
                                key={item.key}
                                className="flex items-center justify-between rounded-lg border border-brand-200 bg-brand-50/50 px-2.5 py-1.5 text-xs"
                              >
                                <span className="text-slate-800 font-medium">
                                  {item.scheduledDate.split("-").reverse().join("/")} • {item.slot.startTime}–{item.slot.endTime} ({slotHours(item.slot)}h)
                                </span>
                                <button
                                  type="button"
                                  onClick={() => removeSelectedSession(item.key)}
                                  className="text-slate-400 hover:text-rose-600 font-bold px-1"
                                  title="Bỏ chọn buổi này"
                                >
                                  ×
                                </button>
                              </div>
                            ))}
                          </div>
                        </div>
                      ) : !isRecurringPackage ? (
                        <p className="text-xs text-slate-500">
                          Chọn một hoặc nhiều {bookingType === "PRIVATE" ? "ca 2 giờ rảnh" : "khung giờ từ lịch trống"} bên trái để đặt lịch.
                        </p>
                      ) : !selectedSlot && (
                        <p className="text-xs text-slate-500">
                          Chọn một khung giờ từ lịch trống bên trái phù hợp với lịch định kỳ.
                        </p>
                      )}

                      {selectedSlot && selectedSlotStatus?.blocked && (
                        <div className="p-2.5 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 flex items-start gap-2">
                          <AlertCircle size={16} className="text-red-600 shrink-0 mt-0.5" />
                          <span>{selectedSlotStatus.reason}</span>
                        </div>
                      )}

                      {selectedSlot && bookingType === "GROUP" && selectedSlotStatus && !selectedSlotStatus.blocked && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-2 text-xs flex items-center justify-between">
                          <span className="text-slate-700 font-medium">Sĩ số lớp hiện tại</span>
                          <span className="font-bold text-emerald-700">
                            {selectedSlotStatus.currentStudents}/{selectedSlotStatus.maxCapacity} học viên · Còn chỗ
                          </span>
                        </div>
                      )}

                      {(isRecurringPackage ? recurringOccurrences.length > 0 : selectedSessions.length > 0) && (
                        <div className="space-y-2.5">
                          {isRecurringPackage && recurringMonths > 1 && (
                            <div className="space-y-1.5">
                              <p className="text-xs font-semibold text-slate-700">Hình thức thanh toán gói {recurringMonths} tháng</p>
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                <button
                                  type="button"
                                  onClick={() => setRecurringPaymentPlan("FullPackage")}
                                  className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                                    recurringPaymentPlan === "FullPackage"
                                      ? "border-brand-600 bg-brand-50 text-brand-900 ring-1 ring-brand-200"
                                      : "border-slate-200 bg-white text-slate-700 hover:border-brand-300"
                                  }`}
                                >
                                  <span className="block text-xs font-bold">Nộp luôn 1 lần</span>
                                  <span className="block text-[11px] text-slate-500 mt-0.5">
                                    Trọn gói {recurringOccurrences.length} buổi · {formatVnd(totalPackagePrice)}
                                  </span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRecurringPaymentPlan("FirstMonth")}
                                  className={`rounded-xl border px-3 py-2 text-left transition cursor-pointer ${
                                    recurringPaymentPlan === "FirstMonth"
                                      ? "border-brand-600 bg-brand-50 text-brand-900 ring-1 ring-brand-200"
                                      : "border-slate-200 bg-white text-slate-700 hover:border-brand-300"
                                  }`}
                                >
                                  <span className="block text-xs font-bold">Nộp 1 tháng đầu trước</span>
                                  <span className="block text-[11px] text-slate-500 mt-0.5">
                                    {firstMonthOccurrences.length} buổi tháng đầu · {formatVnd(firstMonthPrice)}
                                  </span>
                                </button>
                              </div>
                            </div>
                          )}
                          <div className="text-sm text-slate-600">
                            <p className="font-medium text-slate-700">
                              {isRecurringPackage
                                ? recurringMonths > 1 && recurringPaymentPlan === "FirstMonth"
                                  ? `Cần thanh toán tháng đầu (${firstMonthOccurrences.length}/${recurringOccurrences.length} buổi)`
                                  : `Tổng học phí gói (${recurringOccurrences.length} buổi)`
                                : selectedSessions.length > 1
                                  ? `Tổng học phí (${selectedSessions.length} buổi)`
                                  : bookingType === "GROUP"
                                    ? "Học phí theo lớp"
                                    : "Học phí kèm 1-1"}
                            </p>
                            <p className="mt-1 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-slate-900 font-semibold">
                              {formatVnd(
                                isRecurringPackage
                                  ? recurringMonths > 1 && recurringPaymentPlan === "FirstMonth"
                                    ? firstMonthPrice
                                    : totalPackagePrice
                                  : sessionPrice
                              )}
                            </p>
                            <span className="text-xs text-slate-400 mt-1 block">
                              {formatVnd(hourlyRate)}/buổi
                              {isRecurringPackage && recurringMonths > 1 && recurringPaymentPlan === "FirstMonth"
                                ? ` • Các tháng sau (${formatVnd(totalPackagePrice - firstMonthPrice)}) sẽ nhắc đóng theo từng tháng hoặc nộp hết`
                                : ""}
                            </span>
                          </div>
                        </div>
                      )}

                      {bookingType === "PRIVATE" ? (
                        <div className="rounded-2xl border border-amber-200/90 bg-amber-50/70 p-3 text-xs text-amber-950 flex items-start gap-2.5">
                          <Clock size={18} className="text-amber-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-slate-900">Cần gia sư xác nhận trước khi thanh toán</p>
                            <p className="text-slate-600 mt-0.5 text-[11px] leading-relaxed">
                              Với hình thức <strong>Kèm 1-1</strong>, bạn tự chọn ngày và ca 2 giờ gia sư đang rảnh rồi gửi yêu cầu. Sau khi gia sư xác nhận đồng ý, bạn có 12 giờ để thanh toán qua PayOS.
                            </p>
                          </div>
                        </div>
                      ) : (
                        <div className="rounded-2xl border border-emerald-200/90 bg-emerald-50/60 p-3 text-xs text-emerald-950 flex items-start gap-2.5">
                          <ShieldCheck size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                          <div>
                            <p className="font-bold text-slate-900">Tự động xác nhận ngay khi thanh toán</p>
                            <p className="text-slate-600 mt-0.5 text-[11px] leading-relaxed">
                              Lịch gia sư mở sẵn không cần chờ duyệt thêm — vui lòng thanh toán qua PayOS trong vòng 12 giờ sau khi đặt, nếu không lịch sẽ tự động hủy.
                            </p>
                          </div>
                        </div>
                      )}

                      {presetTooClose && (
                        <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2 font-medium">
                          Không thể đặt lịch trong vòng 13 giờ trước khi buổi học bắt đầu.
                        </p>
                      )}

                      {bookingType === "PRIVATE" ? (
                        <div className="pt-2">
                          <button
                            type="button"
                            onClick={(e) => handleBook(e, false)}
                            disabled={
                              bookingLoading ||
                              (isFixedPattern
                                ? !selectedSlot || !scheduledDate || !recurringPatternValid || fixedPatternMissingDays.length > 0 || selectedSlotStatus?.blocked || presetTooClose
                                : selectedSessions.length === 0 || presetTooClose)
                            }
                            className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white text-sm font-semibold rounded-xl py-3 px-4 transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                          >
                            <CalendarClock size={16} />
                            {bookingLoading ? "Đang gửi yêu cầu..." : "Gửi yêu cầu học kèm 1-1"}
                          </button>
                        </div>
                      ) : (
                        <div className="flex flex-col sm:flex-row gap-2.5 pt-2">
                          <button
                            type="button"
                            onClick={(e) => handleBook(e, true)}
                            disabled={
                              bookingLoading ||
                              slots.length === 0 ||
                              (isFixedPattern
                                ? !selectedSlot || !scheduledDate || !recurringPatternValid || fixedPatternMissingDays.length > 0 || selectedSlotStatus?.blocked || presetTooClose
                                : selectedSessions.length === 0 || presetTooClose)
                            }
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
                            disabled={
                              bookingLoading ||
                              slots.length === 0 ||
                              (isFixedPattern
                                ? !selectedSlot || !scheduledDate || !recurringPatternValid || fixedPatternMissingDays.length > 0 || selectedSlotStatus?.blocked || presetTooClose
                                : selectedSessions.length === 0 || presetTooClose)
                            }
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
                {lastAddedBooking?.status === "AwaitingTutor"
                  ? "Đã gửi yêu cầu học kèm 1-1!"
                  : "Đã thêm vào giỏ hàng!"}
              </h3>
              <p className="text-slate-500 text-xs mb-5">
                {lastAddedBooking?.status === "AwaitingTutor"
                  ? lastAddedBooking?.recurringCount > 1
                    ? `Đã gửi yêu cầu gói ${lastAddedBooking.recurringMonths || 1} tháng (${lastAddedBooking.recurringCount} buổi). Vui lòng đợi gia sư xác nhận trước khi thanh toán.`
                    : `Yêu cầu buổi học #${lastAddedBooking?.bookingId} đã được gửi tới gia sư. Sau khi gia sư xác nhận, bạn có 12 giờ để thanh toán.`
                  : lastAddedBooking?.recurringCount > 1
                    ? `Đã đăng ký gói ${lastAddedBooking.recurringMonths || 1} tháng (${lastAddedBooking.recurringCount} buổi học lặp hàng tuần) vào danh sách chờ thanh toán.`
                    : `Buổi học #${lastAddedBooking?.bookingId} đã được thêm vào danh sách chờ thanh toán của bạn.`}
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
                  <span className="text-slate-500">Ngày bắt đầu:</span>
                  <span className="font-medium text-slate-700">
                    {lastAddedBooking?.scheduledDate}
                    {lastAddedBooking?.endDate ? ` → ${lastAddedBooking.endDate}` : ""} ({lastAddedBooking?.startTime} - {lastAddedBooking?.endTime})
                  </span>
                </div>
                <div className="flex justify-between pt-1 border-t border-slate-200">
                  <span className="text-slate-500">
                    {lastAddedBooking?.recurringCount > 1
                      ? `Tổng học phí (${lastAddedBooking.recurringCount} buổi):`
                      : "Học phí:"}
                  </span>
                  <span className="font-bold text-brand-600">
                    {Number(lastAddedBooking?.totalPrice || lastAddedBooking?.price || bookingPrice || 0).toLocaleString("vi-VN")} ₫
                  </span>
                </div>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={() =>
                    navigate(lastAddedBooking?.status === "AwaitingTutor" ? "/bookings" : "/cart")
                  }
                  className="w-full bg-brand-600 hover:bg-brand-700 text-white font-bold py-3 px-4 rounded-xl text-sm transition shadow-sm flex items-center justify-center gap-2 cursor-pointer"
                >
                  {lastAddedBooking?.status === "AwaitingTutor" ? (
                    <>
                      <Calendar size={16} />
                      Xem lịch học của tôi
                    </>
                  ) : (
                    <>
                      <ShoppingCart size={16} />
                      Vào giỏ hàng thanh toán
                    </>
                  )}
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

        {/* Modal cảnh báo trùng lịch với môn học khác */}
        <Modal
          open={Boolean(conflictModal)}
          onClose={() => setConflictModal(null)}
          size="sm"
          title="Trùng lịch học"
          description="Khung giờ bạn vừa chọn bị trùng với một môn học khác trong lịch của bạn."
          footer={
            <>
              <button
                type="button"
                onClick={() => navigate("/bookings")}
                className="px-4 py-2 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition cursor-pointer"
              >
                Xem lịch học của tôi
              </button>
              <button
                type="button"
                onClick={() => setConflictModal(null)}
                className="px-4 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold transition cursor-pointer"
              >
                Chọn giờ khác
              </button>
            </>
          }
        >
          {conflictModal && (
            <div className="space-y-4">
              <div className="flex items-start gap-3 rounded-2xl bg-amber-50 border border-amber-200 p-3.5 text-amber-900">
                <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
                <p className="text-sm leading-relaxed">
                  Bạn không thể đăng ký{" "}
                  <strong className="font-semibold">{conflictModal.selectedSubject}</strong> vào{" "}
                  <strong>
                    {conflictModal.slotStart} - {conflictModal.slotEnd}
                  </strong>{" "}
                  ngày{" "}
                  <strong>{conflictModal.date.split("-").reverse().join("/")}</strong> vì đã có lịch{" "}
                  <strong className="font-semibold">{conflictModal.conflictSubject}</strong>.
                </p>
              </div>

              <div className="rounded-2xl bg-slate-50 border border-slate-200/80 p-4 text-xs space-y-2">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Môn học đã có lịch:</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {conflictModal.conflictSubject}
                  </span>
                </div>
                {conflictModal.conflictTutor && (
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Gia sư:</span>
                    <span className="font-medium text-slate-800 text-right">
                      {conflictModal.conflictTutor}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Thời gian trùng:</span>
                  <span className="font-semibold text-rose-600 text-right">
                    {conflictModal.startTime} - {conflictModal.endTime} ·{" "}
                    {conflictModal.date.split("-").reverse().join("/")}
                  </span>
                </div>
              </div>
            </div>
          )}
        </Modal>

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
