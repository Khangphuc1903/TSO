import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  Flag,
  GraduationCap,
  Mail,
  Sparkles,
  Star,
  Users,
  Video,
  Wallet,
  TrendingUp,
} from "lucide-react";
import { avatarUrl, getUser } from "../auth";
import { getMyBookings, getMyProfile, getTutorInvites } from "../api/study";
import { getTutorReviews } from "../api/reviews";
import { getStudyGroup } from "../api/studyGroups";
import { walletApi } from "../api/wallet";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref, formatVnd, formatDateTimeVN } from "../utils/format";
import EmptyState from "../components/ui/EmptyState";
import { Spinner } from "../components/ui/Spinner";
import StarfieldCanvas from "../components/StarfieldCanvas";
import ReportModal from "../components/ReportModal";

const UPCOMING_STATUSES = new Set(["Pending", "AwaitingTutor", "Confirmed"]);
const PENDING_STATUSES = new Set(["Pending", "AwaitingTutor"]);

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

function bookingStatus(status) {
  return {
    Pending: "Chờ xác nhận",
    AwaitingTutor: "Chờ gia sư",
    Confirmed: "Đã xác nhận",
  }[status] || status || "Chưa cập nhật";
}

function groupStatus(status) {
  return {
    Open: "Đang hoạt động",
    Active: "Đang hoạt động",
    Completed: "Đã kết thúc",
    Closed: "Đã đóng",
  }[status] || status || "Chưa cập nhật";
}

function MetricCard({ icon: Icon, label, value, detail }) {
  return (
    <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-sm font-medium text-slate-500">{label}</p>
          <p className="mt-2 text-3xl font-bold tracking-tight text-slate-900">{value}</p>
          <p className="mt-1 text-xs text-slate-400">{detail}</p>
        </div>
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
          <Icon size={20} />
        </span>
      </div>
    </div>
  );
}

function SectionHeading({ icon: Icon, title, action }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
        <Icon size={19} className="text-brand-600" />
        {title}
      </h2>
      {action}
    </div>
  );
}

export default function TutorDashboard() {
  const user = getUser();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [showWelcome, setShowWelcome] = useState(() => searchParams.get("welcome") === "1");
  const [bookings, setBookings] = useState(null);
  const [invites, setInvites] = useState(null);
  const [groups, setGroups] = useState([]);
  const [profile, setProfile] = useState(null);
  const [wallet, setWallet] = useState(null);
  const [reviewSummary, setReviewSummary] = useState(null);
  const [reportTargetReview, setReportTargetReview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState([]);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      const failures = [];
      const [bookingResult, inviteResult, profileResult, reviewResult, walletResult] = await Promise.allSettled([
        getMyBookings(),
        getTutorInvites(),
        getMyProfile(),
        user?.userId ? getTutorReviews(user.userId) : Promise.resolve(null),
        walletApi.getMyWallet(),
      ]);
      if (!active) return;

      if (bookingResult.status === "fulfilled" && Array.isArray(bookingResult.value)) {
        setBookings(bookingResult.value);
      } else {
        failures.push("Không tải được lịch dạy.");
      }

      if (inviteResult.status === "fulfilled" && Array.isArray(inviteResult.value)) {
        const tutorInvites = inviteResult.value;
        setInvites(tutorInvites);
        const accepted = tutorInvites.filter((item) => item.status === "Accepted");
        const detailResults = await Promise.allSettled(
          accepted.map(async (invite) => ({
            ...invite,
            detail: await getStudyGroup(invite.groupId),
          }))
        );
        if (!active) return;
        setGroups(
          detailResults.map((result, index) =>
            result.status === "fulfilled"
              ? result.value
              : { ...accepted[index], detail: null }
          )
        );
      } else {
        setInvites(null);
        failures.push("Không tải được yêu cầu dạy học.");
      }

      if (profileResult.status === "fulfilled") {
        setProfile(profileResult.value);
      } else {
        setProfile(null);
        failures.push("Không tải được thông tin cá nhân.");
      }

      if (reviewResult.status === "fulfilled" && reviewResult.value) {
        setReviewSummary(reviewResult.value);
      } else {
        setReviewSummary({ averageRating: null, totalReviews: 0, reviews: [] });
      }

      if (walletResult.status === "fulfilled" && walletResult.value) {
        setWallet(walletResult.value);
      } else {
        setWallet(null);
      }

      if (active) {
        setErrors(failures);
        setLoading(false);
      }
    };
    load();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!loading && window.location.hash === "#reviews") {
      const el = document.getElementById("reviews");
      if (el) {
        el.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    }
  }, [loading]);

  const upcoming = useMemo(() => {
    return (bookings || [])
      .filter((booking) => {
        const startsAt = localDateTime(booking.scheduledDate, booking.startTime);
        return (
          startsAt &&
          startsAt.getTime() >= now &&
          UPCOMING_STATUSES.has(booking.status)
        );
      })
      .sort((a, b) => {
        return (
          localDateTime(a.scheduledDate, a.startTime) -
          localDateTime(b.scheduledDate, b.startTime)
        );
      });
  }, [bookings, now]);

  const pendingRequests = useMemo(
    () => (invites || []).filter((invite) => PENDING_STATUSES.has(invite.status)),
    [invites]
  );
  const pendingBookingRequests = useMemo(
    () => (bookings || []).filter((booking) => PENDING_STATUSES.has(booking.status)),
    [bookings]
  );
  const requestCount =
    invites === null || bookings === null
      ? null
      : pendingRequests.length + pendingBookingRequests.length;

  const studentCount = useMemo(() => {
    if (bookings === null || invites === null) return null;
    const studentIds = new Set(
      bookings
        .filter((booking) => !["Cancelled", "Rejected"].includes(booking.status))
        .map((booking) => booking.studentId)
        .filter((id) => id != null)
        .map(String)
    );
    groups.forEach(({ detail }) => {
      (detail?.members || []).forEach((member) => {
        if (member.userId != null) studentIds.add(String(member.userId));
      });
    });
    return studentIds.size;
  }, [bookings, groups, invites]);

  const teachingStats = useMemo(() => {
    const list = bookings || [];
    const completed = list.filter((b) => b.status === "Completed").length;
    const cancelled = list.filter((b) => b.status === "Cancelled" || b.status === "Rejected").length;
    const rate = completed + cancelled > 0 ? Math.round((completed / (completed + cancelled)) * 100) : 100;

    const months = [];
    const cur = new Date();
    for (let i = 5; i >= 0; i--) {
      const d = new Date(cur.getFullYear(), cur.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const label = `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`;
      const monthCompleted = list.filter(
        (b) => b.status === "Completed" && String(b.scheduledDate || "").startsWith(key)
      );
      const netEarned = monthCompleted.reduce((sum, b) => sum + Math.round(Number(b.price || 0) * 0.8), 0);
      months.push({ label, count: monthCompleted.length, netEarned });
    }
    return { completed, cancelled, rate, months };
  }, [bookings]);

  const fullName = profile?.fullName || user?.fullName || "";
  const email = profile?.email || user?.email || "";
  const avatar = fileHref(profile?.avatarUrl || user?.avatarUrl, API_ORIGIN) ||
    (fullName || email ? avatarUrl(fullName || email) : "");

  const dismissWelcome = () => {
    setShowWelcome(false);
    if (searchParams.has("welcome")) {
      const next = new URLSearchParams(searchParams);
      next.delete("welcome");
      setSearchParams(next, { replace: true });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80 pb-16">
      {showWelcome && (
        <div className="fixed inset-0 z-[120] flex items-center justify-center px-6">
          <div className="fixed inset-0 bg-slate-900/45 backdrop-blur-xs" onClick={dismissWelcome} />
          <div className="relative w-full max-w-md rounded-3xl bg-white px-8 py-9 text-center shadow-2xl border border-emerald-100">
            <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
              <CheckCircle2 size={30} />
            </span>
            <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">
              Hoàn tất đăng ký gia sư
            </p>
            <h2 className="mt-2 text-2xl font-bold text-slate-900">
              Chúc mừng bạn đã đăng ký thành công!
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-slate-500">
              Hồ sơ CCCD và toàn bộ bài kiểm tra năng lực của bạn đã đạt. Hãy vào Bảng dạy để sắp xếp lịch rảnh và bắt đầu nhận học viên.
            </p>
            <div className="mt-6 flex flex-col sm:flex-row gap-2.5">
              <button
                type="button"
                onClick={() => {
                  dismissWelcome();
                  navigate("/tutor");
                }}
                className="flex-1 inline-flex items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-brand-700 transition-colors cursor-pointer"
              >
                <CalendarClock size={16} />
                Sắp xếp lịch dạy
              </button>
              <button
                type="button"
                onClick={dismissWelcome}
                className="flex-1 inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                Xem Dashboard
              </button>
            </div>
          </div>
        </div>
      )}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={75} shootingStars />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 pb-18 pt-9 sm:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur-sm">
                <GraduationCap size={14} />
                Không gian gia sư
              </span>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Dashboard <span className="text-brand-300">gia sư</span>
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
                Theo dõi lịch dạy, lớp học phụ trách, yêu cầu mới và cập nhật báo cáo buổi học nhanh chóng.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/wallet"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                <Wallet size={16} />
                Ví &amp; Rút tiền
              </Link>
              <Link
                to="/bookings"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                <CalendarClock size={16} />
                Lịch dạy
              </Link>
              <Link
                to="/tutor"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition-colors hover:bg-amber-200"
              >
                Quản lý hồ sơ dạy học
                <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-20 mx-auto -mt-10 max-w-[1440px] space-y-6 px-4 sm:px-8">
        {errors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            {errors.join(" ")} Một số thông tin có thể chưa hiển thị.
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Link
            to="/wallet"
            className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm transition hover:border-emerald-300 hover:shadow-md block"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-sm font-medium text-emerald-700">Ví khả dụng (80%)</p>
                <p className="mt-2 text-2xl font-bold tracking-tight text-slate-900">
                  {loading && wallet === null ? <Spinner size="sm" /> : formatVnd(wallet?.availableBalance || 0)}
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Đang ký quỹ: {formatVnd(wallet?.escrowBalance || 0)} · Bấm để rút tiền
                </p>
              </div>
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                <Wallet size={20} />
              </span>
            </div>
          </Link>
          <MetricCard
            icon={TrendingUp}
            label="Tổng thu nhập đã mở khóa"
            value={loading && wallet === null ? <Spinner size="sm" /> : formatVnd(wallet?.totalEarned || 0)}
            detail={`Đã rút về NH: ${formatVnd(wallet?.totalWithdrawn || 0)}`}
          />
          <MetricCard
            icon={CalendarClock}
            label="Lịch dạy sắp tới"
            value={loading && bookings === null ? <Spinner size="sm" /> : bookings === null ? "—" : upcoming.length}
            detail={`Đã hoàn thành ${teachingStats.completed} buổi (${teachingStats.rate}%)`}
          />
          <MetricCard
            icon={Mail}
            label="Học viên & Yêu cầu chờ"
            value={loading && requestCount === null ? <Spinner size="sm" /> : `${studentCount ?? 0} HV · ${requestCount ?? 0} chờ`}
            detail={`Nhóm mentor: ${groups.length} · Yêu cầu lịch/mời: ${requestCount ?? 0}`}
          />
        </section>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
          <div className="space-y-6 lg:col-span-8">
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <SectionHeading
                icon={TrendingUp}
                title="Thu nhập &amp; buổi dạy hoàn thành 6 tháng gần nhất"
                action={
                  <Link to="/wallet" className="text-sm font-semibold text-brand-600 hover:underline">
                    Mở Ví gia sư
                  </Link>
                }
              />
              {(() => {
                const maxEarned = Math.max(1, ...teachingStats.months.map((m) => m.netEarned));
                return (
                  <div className="mt-4 grid grid-cols-6 gap-3 items-end h-36 pt-4">
                    {teachingStats.months.map((m) => (
                      <div key={m.label} className="flex flex-col items-center gap-1 h-full justify-end">
                        <span className="text-[10px] font-semibold text-slate-600">
                          {m.netEarned > 0 ? `${Math.round(m.netEarned / 1000)}k` : "0"}
                        </span>
                        <div className="w-full max-w-[44px] flex-1 flex items-end">
                          <div
                            className="w-full rounded-t-lg bg-brand-600/90 transition-all"
                            style={{ height: `${Math.max(m.netEarned > 0 ? 12 : 4, (m.netEarned / maxEarned) * 100)}%` }}
                            title={`${m.label}: ${m.count} buổi · ${formatVnd(m.netEarned)}`}
                          />
                        </div>
                        <span className="text-[10px] text-slate-500">{m.label.slice(0, 2)}/{m.label.slice(5)}</span>
                      </div>
                    ))}
                  </div>
                );
              })()}
            </section>
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <SectionHeading
                icon={CalendarClock}
                title="Lịch dạy sắp tới"
                action={
                  <Link to="/bookings" className="text-sm font-semibold text-brand-600 hover:underline">
                    Xem lịch dạy
                  </Link>
                }
              />
              {loading && bookings === null ? (
                <div className="flex justify-center py-10"><Spinner size="lg" className="text-brand-600" /></div>
              ) : bookings === null ? (
                <EmptyState
                  icon={<Clock3 size={25} />}
                  title="Không thể tải lịch dạy"
                  description="Thử tải lại trang sau."
                  className="py-9"
                />
              ) : upcoming.length === 0 ? (
                <EmptyState
                  icon={<Clock3 size={25} />}
                  title="Chưa có buổi học sắp tới"
                  description="Các lịch học đã xác nhận hoặc đang chờ sẽ xuất hiện tại đây."
                  className="py-9"
                />
              ) : (
                <ul className="mt-4 divide-y divide-slate-100">
                  {upcoming.slice(0, 6).map((booking) => {
                    const isAbsence =
                      booking.absenceRequestStatus === "Pending" ||
                      booking.absenceRequestStatus === "Approved" ||
                      booking.status === "Excused";
                    return (
                      <li
                        key={booking.bookingId}
                        className={`flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between transition-opacity ${
                          isAbsence ? "opacity-55 saturate-50" : ""
                        }`}
                      >
                        <div>
                          <p className={`font-semibold ${isAbsence ? "text-slate-500 line-through" : "text-slate-900"}`}>
                            {booking.subjectName || "Môn học chưa cập nhật"}
                            <span className="font-normal text-slate-500"> · {booking.studentName || "Học viên"}</span>
                          </p>
                          <p className="mt-1 text-sm text-slate-500">
                            {dateLabel(booking.scheduledDate, booking.startTime)}
                            {booking.endTime ? `–${booking.endTime}` : ""}
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          {!isAbsence && booking.status === "Confirmed" && booking.meetingUrl && (
                            <a
                              href={booking.meetingUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1.5 rounded-full bg-sky-600 hover:bg-sky-700 px-3 py-1 text-xs font-bold text-white transition-colors"
                            >
                              <Video size={13} />
                              Vào Meet
                            </a>
                          )}
                          <span
                            className={`w-fit rounded-full px-3 py-1 text-xs font-semibold ${
                              isAbsence
                                ? "bg-slate-100 text-slate-600"
                                : "bg-brand-50 text-brand-700"
                            }`}
                          >
                            {isAbsence ? "Học viên xin nghỉ" : bookingStatus(booking.status)}
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            <section className="grid gap-6 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
                <SectionHeading
                  icon={BookOpen}
                  title="Lớp học của tôi"
                  action={
                    <Link to="/study-groups" className="text-xs font-semibold text-brand-600 hover:underline">
                      Khám phá nhóm
                    </Link>
                  }
                />
                {loading && invites === null ? (
                  <div className="flex justify-center py-10"><Spinner size="lg" className="text-brand-600" /></div>
                ) : invites === null ? (
                  <EmptyState
                    icon={<BookOpen size={25} />}
                    title="Không thể tải lớp học"
                    description="Thử tải lại trang sau."
                    className="py-8"
                  />
                ) : groups.length === 0 ? (
                  <EmptyState
                    icon={<BookOpen size={25} />}
                    title="Chưa có lớp học được phân công"
                    description="Nhóm học sẽ xuất hiện sau khi bạn chấp nhận lời mời mentor."
                    className="py-8"
                  />
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {groups.map((group) => (
                      <li key={group.groupId} className="flex items-start justify-between gap-3 py-4">
                        <div className="min-w-0">
                          <Link
                            to={`/study-groups/${group.groupId}`}
                            className="font-semibold text-slate-900 hover:text-brand-600"
                          >
                            {group.title}
                          </Link>
                          <p className="mt-1 text-sm text-slate-500">
                            {group.subjectName || "Môn học chưa cập nhật"}
                            {" · "}
                            {group.detail?.members
                              ? `${group.detail.members.length} học viên`
                              : "Chưa có dữ liệu học viên"}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-700">
                          {groupStatus(group.detail?.status)}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
                <SectionHeading icon={Mail} title="Yêu cầu dạy học" />
                {loading && invites === null ? (
                  <div className="flex justify-center py-10"><Spinner size="lg" className="text-brand-600" /></div>
                ) : invites === null || bookings === null ? (
                  <EmptyState
                    icon={<Mail size={25} />}
                    title="Không thể tải yêu cầu"
                    description="Thử tải lại trang sau."
                    className="py-8"
                  />
                ) : pendingRequests.length + pendingBookingRequests.length === 0 ? (
                  <EmptyState
                    icon={<Mail size={25} />}
                    title="Không có yêu cầu đang chờ"
                    description="Lời mời từ các nhóm học sẽ được hiển thị tại đây."
                    className="py-8"
                  />
                ) : (
                  <ul className="mt-4 divide-y divide-slate-100">
                    {pendingBookingRequests.map((booking) => (
                      <li key={`booking-${booking.bookingId}`} className="flex items-start justify-between gap-3 py-4">
                        <div className="min-w-0">
                          <Link
                            to="/bookings"
                            className="font-semibold text-slate-900 hover:text-brand-600"
                          >
                            {booking.subjectName || "Lịch học mới"}
                          </Link>
                          <p className="mt-1 text-sm text-slate-500">
                            {booking.studentName || "Học viên"}
                            {" · "}
                            {dateLabel(booking.scheduledDate, booking.startTime)}
                          </p>
                        </div>
                        <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                          {bookingStatus(booking.status)}
                        </span>
                      </li>
                    ))}
                    {pendingRequests.map((invite) => (
                      <li key={`${invite.groupId}-${invite.invitedAt}`} className="flex items-start justify-between gap-3 py-4">
                        <div className="min-w-0">
                          <Link
                            to={`/study-groups/${invite.groupId}`}
                            className="font-semibold text-slate-900 hover:text-brand-600"
                          >
                            {invite.title}
                          </Link>
                          <p className="mt-1 text-sm text-slate-500">
                            {invite.subjectName || "Môn học chưa cập nhật"}
                            {invite.invitedByName ? ` · Mời bởi ${invite.invitedByName}` : ""}
                          </p>
                          {invite.inviteMessage && (
                            <p className="mt-2 line-clamp-2 text-sm text-slate-600">{invite.inviteMessage}</p>
                          )}
                        </div>
                        <span className="shrink-0 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-700">
                          Chờ phản hồi
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>

            <section id="reviews" className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <SectionHeading
                icon={Star}
                title={`Đánh giá từ học viên (${reviewSummary?.totalReviews ?? 0})`}
                action={
                  reviewSummary?.averageRating != null ? (
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-bold text-amber-700 border border-amber-200">
                      <Star size={13} className="fill-amber-400 text-amber-500" />
                      {Number(reviewSummary.averageRating).toFixed(2)} / 5.0
                    </span>
                  ) : null
                }
              />
              {loading && reviewSummary === null ? (
                <div className="flex justify-center py-8"><Spinner size="lg" className="text-brand-600" /></div>
              ) : !reviewSummary?.reviews?.length ? (
                <EmptyState
                  icon={<Star size={25} />}
                  title="Chưa có đánh giá nào"
                  description="Đánh giá từ học viên và phụ huynh sau khi hoàn thành buổi học sẽ hiển thị đầy đủ tại đây."
                />
              ) : (
                <ul className="mt-4 max-h-[520px] space-y-3 overflow-y-auto pr-1">
                  {reviewSummary.reviews.map((review) => (
                    <li
                      key={review.reviewId}
                      className="rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 transition-colors hover:border-slate-300"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="font-semibold text-slate-900">{review.reviewerName || "Học viên"}</p>
                            {review.subjectName && (
                              <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-medium text-brand-700">
                                {review.subjectName}
                              </span>
                            )}
                            {review.scheduledDate && (
                              <span className="text-xs text-slate-400">
                                Buổi {review.scheduledDate}
                              </span>
                            )}
                          </div>
                          <div className="mt-1 flex items-center gap-2">
                            <span className="text-sm text-amber-500" aria-label={`${review.rating} sao`}>
                              {"★".repeat(review.rating)}{"☆".repeat(Math.max(0, 5 - review.rating))}
                            </span>
                            <span className="text-xs text-slate-400">
                              {review.createdAt ? formatDateTimeVN(review.createdAt) : ""}
                            </span>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setReportTargetReview(review)}
                          className="inline-flex items-center gap-1 rounded-lg border border-red-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-red-600 transition-colors hover:bg-red-50 cursor-pointer"
                          title="Báo cáo đánh giá sai sự thật cho Admin xử lý"
                        >
                          <Flag size={12} />
                          Báo cáo
                        </button>
                      </div>
                      {review.comment ? (
                        <p className="mt-2 text-sm leading-relaxed text-slate-700 whitespace-pre-wrap">{review.comment}</p>
                      ) : (
                        <p className="mt-2 text-xs italic text-slate-400">Học viên không để lại nhận xét chi tiết.</p>
                      )}
                      {review.tutorReply && (
                        <div className="mt-2.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-600">
                          <span className="font-semibold text-slate-800">Phản hồi của bạn: </span>
                          {review.tutorReply}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <aside className="space-y-6 lg:col-span-4">
            <section className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6">
              <SectionHeading icon={GraduationCap} title="Thông tin cá nhân" />
              {loading && !profile ? (
                <div className="flex justify-center py-8"><Spinner size="lg" className="text-brand-600" /></div>
              ) : (
                <div className="mt-4 space-y-4">
                  <div className="flex items-center gap-3.5">
                    {avatar ? (
                      <img
                        src={avatar}
                        alt={fullName ? `Ảnh đại diện của ${fullName}` : "Ảnh đại diện"}
                        className="h-14 w-14 shrink-0 rounded-full object-cover ring-2 ring-brand-50"
                      />
                    ) : (
                      <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                        <GraduationCap size={26} />
                      </span>
                    )}
                    <div className="min-w-0">
                      <p className="truncate text-base font-bold text-slate-900">{fullName || "Chưa cập nhật họ tên"}</p>
                      <p className="truncate text-xs text-slate-500">{email || "Chưa cập nhật email"}</p>
                      <span className="mt-1.5 inline-flex rounded-full bg-brand-50 px-2.5 py-0.5 text-[11px] font-semibold text-brand-700">
                        Gia sư
                      </span>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Link
                      to="/profile"
                      className="inline-flex flex-1 items-center justify-center rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 transition-colors hover:bg-slate-200"
                    >
                      Cập nhật hồ sơ
                    </Link>
                    <Link
                      to="/tutor"
                      className="inline-flex flex-1 items-center justify-center rounded-xl bg-brand-50 px-3 py-2 text-xs font-semibold text-brand-700 transition-colors hover:bg-brand-100"
                    >
                      Hồ sơ dạy học
                    </Link>
                  </div>
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm sm:p-6">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles size={14} />
                Lối tắt gia sư
              </div>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                Truy cập nhanh các công cụ nhận lớp mới, giải đáp SOS và điểm danh buổi học.
              </p>
              <div className="mt-4 space-y-2">
                <Link
                  to="/tutor/bid-board"
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
                >
                  <span>Bảng dạy / Nhận lớp mới</span>
                  <ArrowRight size={15} className="text-amber-300" />
                </Link>
                <Link
                  to="/learning-reports"
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-white transition-colors hover:bg-white/10"
                >
                  <span className="inline-flex items-center gap-2">
                    <ClipboardCheck size={15} className="text-brand-300" />
                    Báo cáo học tập &amp; điểm danh
                  </span>
                  <ArrowRight size={15} className="text-slate-400" />
                </Link>
              </div>
            </section>
          </aside>
        </div>
      </main>
      <ReportModal
        isOpen={Boolean(reportTargetReview)}
        onClose={() => setReportTargetReview(null)}
        targetType="Review"
        targetId={reportTargetReview?.reviewId}
        targetName={`Đánh giá của ${reportTargetReview?.reviewerName || "học viên"}`}
        subInfo={
          reportTargetReview
            ? `${reportTargetReview.rating}★${reportTargetReview.comment ? ` · ${reportTargetReview.comment}` : ""}`
            : ""
        }
      />
    </div>
  );
}
