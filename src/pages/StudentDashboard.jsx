import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  GraduationCap,
  Search,
  ShoppingCart,
  Siren,
  Sparkles,
  TrendingUp,
  Users,
  Video,
  Wallet,
} from "lucide-react";
import { getUser } from "../auth";
import { getLearningReports, getMyBookings } from "../api/study";
import { getMyPayments } from "../api/payment";
import { getMyStudyDesk } from "../api/studyGroups";
import { getMyDiagnoses } from "../api/ai";
import { formatVnd } from "../utils/format";
import { getAttendanceMeta, getPerformanceMeta } from "../utils/learningReportLabels";
import EmptyState from "../components/ui/EmptyState";
import { Spinner } from "../components/ui/Spinner";
import StarfieldCanvas from "../components/StarfieldCanvas";

const UPCOMING_STATUSES = new Set(["Pending", "AwaitingTutor", "Confirmed"]);

function localDateTime(date, time) {
  if (!date) return null;
  const parsed = new Date(`${date}T${time || "00:00"}:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function dateLabel(date, time) {
  const parsed = localDateTime(date, time);
  if (!parsed) return [date, time].filter(Boolean).join(" ");
  return `${parsed.toLocaleDateString("vi-VN", {
    weekday: "short",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  })} · ${time || ""}`;
}

function bookingStatusBadge(status) {
  switch (status) {
    case "Confirmed":
      return { label: "Đã xác nhận", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" };
    case "Pending":
      return { label: "Chờ thanh toán", cls: "bg-amber-50 text-amber-700 border-amber-200" };
    case "AwaitingTutor":
      return { label: "Chờ gia sư duyệt", cls: "bg-sky-50 text-sky-700 border-sky-200" };
    case "Completed":
      return { label: "Hoàn thành", cls: "bg-brand-50 text-brand-700 border-brand-200" };
    default:
      return { label: status || "Khác", cls: "bg-slate-100 text-slate-600 border-slate-200" };
  }
}

export default function StudentDashboard() {
  const user = getUser();
  const isParent = (user?.role || "").toLowerCase() === "parent";

  const [bookings, setBookings] = useState([]);
  const [reports, setReports] = useState(null);
  const [payments, setPayments] = useState([]);
  const [studyDesk, setStudyDesk] = useState(null);
  const [diagnoses, setDiagnoses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      getMyBookings(),
      getLearningReports(),
      getMyPayments(),
      getMyStudyDesk(),
      getMyDiagnoses(),
    ]).then(([bRes, rRes, pRes, gRes, dRes]) => {
      if (!active) return;
      setBookings(bRes.status === "fulfilled" && Array.isArray(bRes.value) ? bRes.value : []);
      setReports(rRes.status === "fulfilled" ? rRes.value : null);
      setPayments(pRes.status === "fulfilled" && Array.isArray(pRes.value) ? pRes.value : []);
      setStudyDesk(gRes.status === "fulfilled" ? gRes.value : null);
      setDiagnoses(dRes.status === "fulfilled" && Array.isArray(dRes.value) ? dRes.value : []);
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const stats = useMemo(() => {
    const upcoming = bookings
      .filter((b) => {
        const dt = localDateTime(b.scheduledDate, b.startTime);
        return dt && dt.getTime() >= now && UPCOMING_STATUSES.has(b.status);
      })
      .sort((a, b) => localDateTime(a.scheduledDate, a.startTime) - localDateTime(b.scheduledDate, b.startTime));

    const completed = bookings.filter((b) => b.status === "Completed");
    const unpaid = bookings.filter((b) => b.status === "Pending");
    const unpaidAmount = unpaid.reduce((sum, b) => sum + Number(b.price || 0), 0);

    const pendingRequests = bookings.filter(
      (b) => b.absenceRequestStatus === "Pending" || b.scheduleChangeStatus === "Pending"
    );

    const paidTotal = payments
      .filter((p) => p.status === "Success")
      .reduce((sum, p) => sum + Number(p.amount || 0), 0);

    const activeTutors = new Set(
      bookings
        .filter((b) => b.status === "Confirmed" || b.status === "Completed")
        .map((b) => b.tutorId)
    ).size;

    const months = [];
    const cur = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(cur.getFullYear(), cur.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = `${String(d.getMonth() + 1).padStart(2, "0")}/${String(d.getFullYear()).slice(2)}`;
      const count = bookings.filter(
        (b) => (b.status === "Completed" || b.status === "Confirmed") && String(b.scheduledDate || "").startsWith(key)
      ).length;
      months.push({ label, count });
    }

    const totalAttendance =
      Number(reports?.presentCount || 0) + Number(reports?.lateCount || 0) + Number(reports?.absentCount || 0);
    const attendanceRate =
      totalAttendance > 0
        ? Math.round(((Number(reports?.presentCount || 0) + Number(reports?.lateCount || 0)) / totalAttendance) * 100)
        : 100;

    return {
      upcoming,
      completedCount: completed.length,
      totalRegistered: bookings.filter((b) => b.status !== "Cancelled" && b.status !== "Rejected").length,
      unpaid,
      unpaidAmount,
      pendingRequests,
      paidTotal,
      activeTutors,
      months,
      attendanceRate,
    };
  }, [bookings, payments, reports, now]);

  const groupsList = useMemo(() => {
    if (!studyDesk) return [];
    const raw = Array.isArray(studyDesk)
      ? studyDesk
      : Array.isArray(studyDesk.items)
        ? studyDesk.items
        : [
            ...(Array.isArray(studyDesk.createdGroups) ? studyDesk.createdGroups : []),
            ...(Array.isArray(studyDesk.joinedGroups) ? studyDesk.joinedGroups : []),
          ];
    const map = new Map();
    raw.forEach((g) => {
      if (g?.groupId) map.set(g.groupId, g);
    });
    return [...map.values()];
  }, [studyDesk]);

  const reportItems = useMemo(
    () => (Array.isArray(reports?.items) ? reports.items : []),
    [reports]
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80 pb-16">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={75} shootingStars />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 pb-18 pt-9 sm:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-teal-200 backdrop-blur-sm">
                <GraduationCap size={14} />
                {isParent ? "Không gian phụ huynh" : "Không gian học tập học viên"}
              </span>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Dashboard <span className="text-brand-300">{isParent ? "phụ huynh" : "học tập"}</span>
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
                Theo dõi lịch học lặp hàng tuần, tiến độ hoàn thành gói tháng, báo cáo chuyên cần và các đơn chờ thanh toán.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/tutors"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20"
              >
                <Search size={16} />
                Tìm &amp; So sánh Gia sư
              </Link>
              <Link
                to="/bookings"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-amber-200"
              >
                Lịch học &amp; Đổi lịch
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-20 mx-auto -mt-10 max-w-[1440px] space-y-6 px-4 sm:px-8">
        {/* 4 THẺ CHỈ SỐ HỌC TẬP CHÍNH */}
        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500">Buổi học sắp tới</p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                  {loading ? <Spinner size="sm" /> : stats.upcoming.length}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Đang theo học {stats.activeTutors} gia sư
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                <CalendarClock size={20} />
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500">Tiến độ &amp; Chuyên cần</p>
                <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">
                  {loading ? <Spinner size="sm" /> : `${stats.completedCount} / ${stats.totalRegistered}`}
                </p>
                <p className="mt-1 text-xs text-emerald-600 font-medium">
                  Chuyên cần: {stats.attendanceRate}% · Đã báo cáo: {reports?.reportedCount ?? 0} buổi
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <CheckCircle2 size={20} />
              </span>
            </div>
          </div>

          <Link
            to="/cart"
            className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm transition hover:border-amber-300 hover:shadow-md block"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-amber-700">Chờ thanh toán</p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  {loading ? <Spinner size="sm" /> : `${stats.unpaid.length} buổi (${formatVnd(stats.unpaidAmount)})`}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Bấm để mở Giỏ hàng thanh toán VietQR
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                <ShoppingCart size={20} />
              </span>
            </div>
          </Link>

          <Link
            to="/payments"
            className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm transition hover:border-brand-200 hover:shadow-md block"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-slate-500">Tổng học phí đã thanh toán</p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  {loading ? <Spinner size="sm" /> : formatVnd(stats.paidTotal)}
                </p>
                <p className="mt-1 text-xs text-slate-400">
                  Yêu cầu đổi lịch/nghỉ chờ duyệt: {stats.pendingRequests.length}
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                <Wallet size={20} />
              </span>
            </div>
          </Link>
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          {/* CỘT TRÁI (8 CỘT) */}
          <div className="space-y-6 lg:col-span-8">
            {/* LỊCH HỌC SẮP TỚI */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <CalendarClock size={19} className="text-brand-600" />
                  Lịch học sắp tới
                </h2>
                <Link to="/bookings" className="text-sm font-semibold text-brand-600 hover:underline">
                  Quản lý lịch / Báo nghỉ / Đổi lịch
                </Link>
              </div>

              {loading ? (
                <div className="flex justify-center py-10"><Spinner size="lg" className="text-brand-600" /></div>
              ) : stats.upcoming.length === 0 ? (
                <EmptyState
                  icon={<Clock3 size={25} />}
                  title="Chưa có buổi học sắp tới"
                  description="Tìm gia sư phù hợp và đăng ký gói học theo tháng để bắt đầu."
                  action={{ label: "Tìm gia sư ngay", to: "/tutors" }}
                  className="py-8"
                />
              ) : (
                (() => {
                  const now = new Date();
                  const currentMonthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
                  const pendingBookings = stats.upcoming.filter((b) => b.status === "Pending");
                  const nonPendingBookings = stats.upcoming.filter((b) => b.status !== "Pending");

                  const monthlyGroupsMap = new Map();
                  for (const b of pendingBookings) {
                    const monthKey = String(b.scheduledDate || "").slice(0, 7) || currentMonthKey;
                    const groupKey = `${monthKey}_${b.tutorId || b.tutorName}_${b.subjectName || ""}`;
                    if (!monthlyGroupsMap.has(groupKey)) {
                      const [y, m] = monthKey.split("-");
                      monthlyGroupsMap.set(groupKey, {
                        groupKey,
                        monthKey,
                        monthLabel: m && y ? `Tháng ${m}/${y}` : "Tháng này",
                        isCurrentMonth: monthKey === currentMonthKey,
                        subjectName: b.subjectName || "Môn học",
                        tutorName: b.tutorName || "Gia sư",
                        bookings: [],
                        totalPrice: 0,
                      });
                    }
                    const grp = monthlyGroupsMap.get(groupKey);
                    grp.bookings.push(b);
                    grp.totalPrice += Number(b.price || 0);
                  }
                  const monthlyGroups = Array.from(monthlyGroupsMap.values()).sort((a, b) =>
                    a.monthKey.localeCompare(b.monthKey)
                  );
                  const currentMonthPending = pendingBookings.filter(
                    (b) => String(b.scheduledDate || "").slice(0, 7) === currentMonthKey
                  );
                  const currentMonthTotal = currentMonthPending.reduce(
                    (s, b) => s + Number(b.price || 0),
                    0
                  );
                  const currentMonthIds = currentMonthPending.map((b) => b.bookingId);

                  return (
                    <div className="space-y-4">
                      {currentMonthPending.length > 0 && (
                        <div className="rounded-2xl border border-amber-200 bg-amber-50/80 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div className="flex items-start gap-3">
                            <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
                              <Wallet size={18} />
                            </span>
                            <div>
                              <p className="text-sm font-bold text-amber-950">
                                Nhắc thanh toán học phí đầu tháng ({`${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`})
                              </p>
                              <p className="text-xs text-amber-800 mt-0.5">
                                Bạn có <strong>{currentMonthPending.length} buổi</strong> chờ thanh toán trong tháng này · Tổng{" "}
                                <strong>{formatVnd(currentMonthTotal)}</strong>.
                              </p>
                            </div>
                          </div>
                          <Link
                            to={
                              currentMonthIds.length > 1
                                ? `/checkout/${currentMonthIds[0]}?ids=${currentMonthIds.join(",")}`
                                : `/checkout/${currentMonthIds[0]}`
                            }
                            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-600 hover:bg-amber-700 px-4 py-2 text-xs font-bold text-white shrink-0 transition"
                          >
                            Thanh toán tháng {String(now.getMonth() + 1).padStart(2, "0")}/{now.getFullYear()}
                          </Link>
                        </div>
                      )}

                      {monthlyGroups.length > 0 && (
                        <div className="space-y-2.5">
                          <p className="text-xs font-bold uppercase tracking-wider text-slate-400">
                            Học phí chờ thanh toán theo tháng
                          </p>
                          <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200/80 bg-slate-50/40 px-4">
                            {monthlyGroups.map((g) => {
                              const ids = g.bookings.map((x) => x.bookingId);
                              const checkoutTo =
                                ids.length > 1 ? `/checkout/${ids[0]}?ids=${ids.join(",")}` : `/checkout/${ids[0]}`;
                              return (
                                <li
                                  key={g.groupKey}
                                  className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                                >
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="px-2.5 py-0.5 rounded-full bg-brand-900 text-white text-[11px] font-bold">
                                        {g.monthLabel}
                                      </span>
                                      <p className="font-semibold text-slate-900 text-sm">
                                        {g.subjectName} · {g.tutorName}
                                      </p>
                                      <span className="px-2.5 py-0.5 rounded-full border text-[11px] font-semibold bg-amber-50 text-amber-700 border-amber-200">
                                        {g.bookings.length} buổi chờ thanh toán
                                      </span>
                                    </div>
                                    <p className="mt-1 text-xs text-slate-500">
                                      Tổng học phí {g.monthLabel.toLowerCase()}:{" "}
                                      <strong className="text-slate-900">{formatVnd(g.totalPrice)}</strong>
                                    </p>
                                  </div>
                                  <Link
                                    to={checkoutTo}
                                    className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 px-3.5 py-2 text-xs font-semibold text-white shrink-0 transition"
                                  >
                                    Thanh toán {g.monthLabel}
                                  </Link>
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      )}

                      {nonPendingBookings.length > 0 && (
                        <ul className="divide-y divide-slate-100">
                          {nonPendingBookings.slice(0, 6).map((b) => {
                            const isAbsence =
                              b.absenceRequestStatus === "Pending" ||
                              b.absenceRequestStatus === "Approved" ||
                              b.status === "Excused";
                            const badge = isAbsence
                              ? {
                                  label: b.status === "Excused" || b.absenceRequestStatus === "Approved" ? "Đã nghỉ" : "Đã xin nghỉ",
                                  cls: "bg-slate-100 text-slate-600 border-slate-200",
                                }
                              : bookingStatusBadge(b.status);
                            return (
                              <li
                                key={b.bookingId}
                                className={`py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-opacity ${
                                  isAbsence ? "opacity-55 saturate-50" : ""
                                }`}
                              >
                                <div>
                                  <div className="flex flex-wrap items-center gap-2">
                                    <p className="font-semibold text-slate-900">
                                      {b.subjectName || "Môn học"} · {b.tutorName || "Gia sư"}
                                    </p>
                                    <span className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold ${badge.cls}`}>
                                      {badge.label}
                                    </span>
                                  </div>
                                  <p className="mt-1 text-sm text-slate-500">
                                    {dateLabel(b.scheduledDate, b.startTime)}
                                    {b.endTime ? `–${b.endTime}` : ""} · {b.teachingMode}
                                  </p>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                  {b.meetingUrl && b.status === "Confirmed" && (
                                    <a
                                      href={b.meetingUrl}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 px-3 py-2 text-xs font-semibold text-white"
                                    >
                                      <Video size={14} /> Vào Meet
                                    </a>
                                  )}
                                </div>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  );
                })()
              )}
            </section>

            {/* BIỂU ĐỒ TẦN SUẤT HỌC 6 THÁNG */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <TrendingUp size={19} className="text-brand-600" />
                  Tần suất buổi học 6 tháng gần nhất
                </h2>
                <Link to="/learning-reports" className="text-xs font-semibold text-brand-600 hover:underline">
                  Xem báo cáo chi tiết →
                </Link>
              </div>
              {(() => {
                const maxCount = Math.max(1, ...stats.months.map((m) => m.count));
                return (
                  <div className="mt-4 grid grid-cols-6 gap-3 items-end h-36 pt-4">
                    {stats.months.map((m) => (
                      <div key={m.label} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-xs font-semibold text-slate-600">{m.count}</span>
                        <div className="w-full max-w-[44px] flex-1 flex items-end">
                          <div
                            className="w-full rounded-t-lg bg-brand-600/90 transition-all"
                            style={{ height: `${Math.max(m.count > 0 ? 12 : 4, (m.count / maxCount) * 100)}%` }}
                            title={`Tháng ${m.label}: ${m.count} buổi`}
                          />
                        </div>
                        <span className="text-[11px] text-slate-500">{m.label}</span>
                      </div>
                    ))}
                  </div>
                  );
                })()}
            </section>

            {/* BÁO CÁO HỌC TẬP & ĐIỂM DANH GẦN ĐÂY */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
                <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
                  <ClipboardCheck size={19} className="text-emerald-600" />
                  Báo cáo học tập &amp; Điểm danh gần đây
                </h2>
                <Link to="/learning-reports" className="text-sm font-semibold text-brand-600 hover:underline">
                  Mở bảng đầy đủ ({reportItems.length}) →
                </Link>
              </div>
              {loading ? (
                <div className="flex justify-center py-8"><Spinner size="md" className="text-brand-600" /></div>
              ) : reportItems.length === 0 ? (
                <EmptyState
                  icon={<ClipboardCheck size={24} />}
                  title="Chưa có buổi học đã xác nhận để báo cáo"
                  description="Sau khi thanh toán và hoàn tất hoặc xác nhận buổi học với gia sư, điểm danh và nhận xét từng buổi sẽ hiện tại đây."
                  action={{ label: "Xem lịch học", to: "/bookings" }}
                  className="py-6"
                />
              ) : (
                <ul className="divide-y divide-slate-100">
                  {reportItems.slice(0, 4).map((row) => {
                    const att = getAttendanceMeta(row.attendanceStatus);
                    const perf = getPerformanceMeta(row.performanceLevel);
                    return (
                      <li key={row.bookingId} className="py-3.5 space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="font-semibold text-slate-900 text-sm">
                            {row.subjectName} · {row.tutorName}
                            <span className="ml-2 text-xs font-normal text-slate-500">
                              {row.scheduledDate} ({row.startTime}–{row.endTime})
                            </span>
                          </p>
                          <div className="flex items-center gap-1.5">
                            <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${att.badgeClass}`}>
                              {row.hasReport ? att.label : "Chưa điểm danh"}
                            </span>
                            {row.hasReport && (
                              <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${perf.badgeClass}`}>
                                {perf.label}
                              </span>
                            )}
                          </div>
                        </div>
                        {row.content ? (
                          <p className="text-xs text-slate-600 line-clamp-2">{row.content}</p>
                        ) : (
                          <p className="text-xs text-slate-400 italic">Gia sư chưa cập nhật nhận xét buổi học này.</p>
                        )}
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          </div>

          {/* CỘT PHẢI (4 CỘT) */}
          <div className="space-y-6 lg:col-span-4">
            {/* LỐI TẮT CHỨC NĂNG */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs space-y-2.5">
              <h2 className="text-base font-bold text-slate-900 mb-2">Công cụ học tập</h2>
              <Link
                to="/tutors"
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="inline-flex items-center gap-2"><Search size={16} className="text-brand-600" /> Tìm &amp; So sánh CV Gia sư</span>
                <ArrowRight size={15} className="text-slate-400" />
              </Link>
              <Link
                to="/ai-diagnosis"
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="inline-flex items-center gap-2"><Sparkles size={16} className="text-amber-500" /> Chẩn đoán bài tập AI ({diagnoses.length})</span>
                <ArrowRight size={15} className="text-slate-400" />
              </Link>
              <Link
                to="/sos"
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="inline-flex items-center gap-2"><Siren size={16} className="text-rose-500" /> Cứu viện bài tập SOS 15p</span>
                <ArrowRight size={15} className="text-slate-400" />
              </Link>
              <Link
                to="/learning-reports"
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="inline-flex items-center gap-2"><ClipboardCheck size={16} className="text-emerald-600" /> Báo cáo học tập &amp; Điểm danh</span>
                <ArrowRight size={15} className="text-slate-400" />
              </Link>
              <Link
                to="/study-groups/mine"
                className="flex items-center justify-between rounded-xl border border-slate-100 bg-slate-50 px-3.5 py-2.5 text-sm font-medium text-slate-800 hover:border-brand-200 hover:bg-brand-50/40"
              >
                <span className="inline-flex items-center gap-2"><Users size={16} className="text-brand-600" /> Nhóm học của tôi ({groupsList.length})</span>
                <ArrowRight size={15} className="text-slate-400" />
              </Link>
            </section>

            {/* NHÓM HỌC ĐANG THAM GIA */}
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs">
              <div className="flex items-center justify-between mb-3">
                <h2 className="text-base font-bold text-slate-900 flex items-center gap-2">
                  <BookOpen size={17} className="text-brand-600" />
                  Nhóm học của tôi ({groupsList.length})
                </h2>
                <div className="flex items-center gap-2.5 text-xs font-semibold">
                  {groupsList.length > 0 && (
                    <Link to="/study-groups/mine" className="text-brand-600 hover:underline">
                      Vào bảng tin
                    </Link>
                  )}
                  <Link to="/study-groups" className="text-slate-500 hover:text-brand-600 hover:underline">
                    Khám phá
                  </Link>
                </div>
              </div>
              {groupsList.length === 0 ? (
                <p className="text-xs text-slate-500 py-3">
                  Bạn chưa tham gia nhóm học nào.
                </p>
              ) : (
                <ul className="space-y-2.5">
                  {groupsList.slice(0, 4).map((g) => (
                    <li key={g.groupId}>
                      <Link
                        to={`/study-groups/${g.groupId}`}
                        className="block rounded-xl border border-slate-100 bg-slate-50/70 p-3 hover:border-brand-200 transition"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 truncate">{g.title}</p>
                          <span className="shrink-0 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700">
                            {g.isOwner ? "Nhóm trưởng" : "Đã tham gia"}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 mt-0.5 truncate">
                          {g.subjectName} · {g.memberCount}/{g.maxMembers} thành viên
                          {g.mentorName ? ` · GS: ${g.mentorName}` : ""}
                        </p>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
