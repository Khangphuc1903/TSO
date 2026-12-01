import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  CalendarClock,
  Clock3,
  GraduationCap,
  Mail,
  Users,
} from "lucide-react";
import { avatarUrl, getUser } from "../auth";
import { getMyBookings, getMyProfile, getTutorInvites } from "../api/study";
import { getStudyGroup } from "../api/studyGroups";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref } from "../utils/format";
import EmptyState from "../components/ui/EmptyState";
import { Spinner } from "../components/ui/Spinner";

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
  const [bookings, setBookings] = useState(null);
  const [invites, setInvites] = useState(null);
  const [groups, setGroups] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [errors, setErrors] = useState([]);
  const [now] = useState(() => Date.now());

  useEffect(() => {
    let active = true;
    const load = async () => {
      const failures = [];
      const [bookingResult, inviteResult, profileResult] = await Promise.allSettled([
        getMyBookings(),
        getTutorInvites(),
        getMyProfile(),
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

  const fullName = profile?.fullName || user?.fullName || "";
  const email = profile?.email || user?.email || "";
  const avatar = fileHref(profile?.avatarUrl || user?.avatarUrl, API_ORIGIN) ||
    (fullName || email ? avatarUrl(fullName || email) : "");

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden px-4 pb-8 pt-10 sm:px-6">
        <div
          className="absolute inset-0 -z-10"
          style={{
            background: "radial-gradient(60% 60% at 50% 0%, rgba(59,91,219,0.12), transparent)",
          }}
        />
        <div className="mx-auto max-w-7xl">
          <div className="flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-brand-50 px-3 py-1.5 text-xs font-medium text-brand-700">
                <GraduationCap size={14} />
                Không gian gia sư
              </span>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-slate-900">
                Dashboard gia sư
              </h1>
              <p className="mt-1 text-sm text-slate-500">
                Theo dõi lịch dạy, lớp học và yêu cầu mới của bạn.
              </p>
            </div>
            <Link
              to="/tutor"
              className="inline-flex h-10 items-center justify-center rounded-lg border border-slate-200 bg-white px-4 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
            >
              Quản lý hồ sơ dạy học
            </Link>
          </div>
        </div>
      </section>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pb-14 sm:px-6">
        {errors.length > 0 && (
          <div
            role="alert"
            className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800"
          >
            {errors.join(" ")} Một số thông tin có thể chưa hiển thị.
          </div>
        )}

        <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <MetricCard
            icon={BookOpen}
            label="Lớp học phụ trách"
            value={loading && invites === null ? <Spinner size="sm" /> : invites === null ? "—" : groups.length}
            detail="Nhóm đã nhận lời mời mentor"
          />
          <MetricCard
            icon={Users}
            label="Học viên"
            value={loading && studentCount === null ? <Spinner size="sm" /> : studentCount ?? "—"}
            detail="Học viên từ lịch dạy và nhóm đang phụ trách"
          />
          <MetricCard
            icon={CalendarClock}
            label="Lịch dạy sắp tới"
            value={loading && bookings === null ? <Spinner size="sm" /> : bookings === null ? "—" : upcoming.length}
            detail="Buổi học chưa diễn ra"
          />
          <MetricCard
            icon={Mail}
            label="Yêu cầu đang chờ"
            value={loading && requestCount === null ? <Spinner size="sm" /> : requestCount ?? "—"}
            detail="Yêu cầu lịch học và lời mời mentor"
          />
        </section>

        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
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
              {upcoming.slice(0, 6).map((booking) => (
                <li key={booking.bookingId} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="font-semibold text-slate-900">
                      {booking.subjectName || "Môn học chưa cập nhật"}
                      <span className="font-normal text-slate-500"> · {booking.studentName || "Học viên"}</span>
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {dateLabel(booking.scheduledDate, booking.startTime)}
                      {booking.endTime ? `–${booking.endTime}` : ""}
                    </p>
                  </div>
                  <span className="w-fit rounded-full bg-brand-50 px-3 py-1 text-xs font-semibold text-brand-700">
                    {bookingStatus(booking.status)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="grid gap-6 lg:grid-cols-2">
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeading icon={BookOpen} title="Lớp học của tôi" />
            {loading && invites === null ? (
              <div className="flex justify-center py-10"><Spinner size="lg" className="text-brand-600" /></div>
            ) : invites === null ? (
              <EmptyState
                icon={<BookOpen size={25} />}
                title="Không thể tải lớp học"
                description="Thử tải lại trang sau."
                className="py-9"
              />
            ) : groups.length === 0 ? (
              <EmptyState
                icon={<BookOpen size={25} />}
                title="Chưa có lớp học được phân công"
                description="Nhóm học sẽ xuất hiện sau khi bạn chấp nhận lời mời mentor."
                className="py-9"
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

          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
            <SectionHeading icon={Mail} title="Yêu cầu dạy học" />
            {loading && invites === null ? (
              <div className="flex justify-center py-10"><Spinner size="lg" className="text-brand-600" /></div>
            ) : invites === null || bookings === null ? (
              <EmptyState
                icon={<Mail size={25} />}
                title="Không thể tải yêu cầu"
                description="Thử tải lại trang sau."
                className="py-9"
              />
            ) : pendingRequests.length + pendingBookingRequests.length === 0 ? (
              <EmptyState
                icon={<Mail size={25} />}
                title="Không có yêu cầu đang chờ"
                description="Lời mời từ các nhóm học sẽ được hiển thị tại đây."
                className="py-9"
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

        <section className="rounded-2xl border border-slate-100 bg-white p-5 shadow-sm sm:p-6">
          <SectionHeading icon={GraduationCap} title="Thông tin cá nhân" />
          {loading && !profile ? (
            <div className="flex justify-center py-8"><Spinner size="lg" className="text-brand-600" /></div>
          ) : (
            <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
              {avatar ? (
                <img
                  src={avatar}
                  alt={fullName ? `Ảnh đại diện của ${fullName}` : "Ảnh đại diện"}
                  className="h-16 w-16 rounded-full object-cover ring-2 ring-brand-50"
                />
              ) : (
                <span className="flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 text-brand-600">
                  <GraduationCap size={28} />
                </span>
              )}
              <div className="min-w-0">
                <p className="truncate text-lg font-bold text-slate-900">{fullName || "Chưa cập nhật họ tên"}</p>
                <p className="truncate text-sm text-slate-500">{email || "Chưa cập nhật email"}</p>
                <span className="mt-2 inline-flex rounded-full bg-brand-50 px-2.5 py-1 text-xs font-semibold text-brand-700">
                  Gia sư
                </span>
              </div>
              <Link
                to="/profile"
                className="text-sm font-semibold text-brand-600 hover:underline sm:ml-auto"
              >
                Cập nhật hồ sơ
              </Link>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
