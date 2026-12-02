import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Bell,
  CalendarClock,
  ClipboardCheck,
  CreditCard,
  Camera,
  Eye,
  EyeOff,
  Lock,
  Mail,
  MapPin,
  Phone,
  ShieldCheck,
  Sparkles,
  User,
  UserRound,
} from "lucide-react";
import BookingLessonCard from "../components/BookingLessonCard";
import { avatarUrl, getUser, isLoggedIn, updateStoredUser } from "../auth";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref } from "../utils/format";
import {
  changePassword,
  completeBooking,
  confirmBooking,
  getMyBookings,
  getMyProfile,
  getNotifications,
  openConversation,
  rejectBooking,
  saveLessonReport,
  updateMyProfile,
  uploadMyAvatar,
} from "../api/study";
import LocationFields from "../components/LocationFields";
import BankAccountManager from "../components/BankAccountManager";
import { loadTutorGate } from "../tutorGate";
import { normalizeLocation, phoneError, regionError } from "../data/locations";
import StarfieldCanvas from "../components/StarfieldCanvas";

const TABS = [
  { id: "info", label: "Thông tin", icon: UserRound },
  { id: "bank", label: "Tài khoản nhận tiền", icon: CreditCard },
  { id: "password", label: "Mật khẩu", icon: Lock },
  { id: "today", label: "Hôm nay", icon: CalendarClock },
  { id: "pending", label: "Chờ xác nhận", icon: ShieldCheck },
  { id: "history", label: "Lịch sử", icon: Bell },
];

const inputClass =
  "w-full rounded-lg border border-slate-200 pl-10 pr-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500";

export default function Profile() {
  const navigate = useNavigate();
  const session = getUser();
  const isTutor = (session?.role || "").toLowerCase() === "tutor";
  const isAdmin = (session?.role || "").toLowerCase() === "admin";

  const [tab, setTab] = useState("info");
  const [tutorReady, setTutorReady] = useState(false);
  const [tutorGateLoaded, setTutorGateLoaded] = useState(false);
  const [profile, setProfile] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [reminders, setReminders] = useState([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [saving, setSaving] = useState(false);
  const [showPwd, setShowPwd] = useState({ current: false, next: false, confirm: false });
  const [form, setForm] = useState({
    fullName: "",
    phoneNumber: "",
    gender: "",
    dateOfBirth: "",
    address: "",
    city: "",
    district: "",
  });
  const [pwd, setPwd] = useState({ currentPassword: "", newPassword: "", confirm: "" });
  const [avatarBusy, setAvatarBusy] = useState(false);

  const load = async () => {
    const [p, b, n] = await Promise.all([
      getMyProfile(),
      getMyBookings().catch(() => []),
      getNotifications().catch(() => ({ items: [] })),
    ]);
    setProfile(p);
    const loc = normalizeLocation(p.city, p.district);
    setForm({
      fullName: p.fullName || "",
      phoneNumber: p.phoneNumber || "",
      gender: p.gender || "",
      dateOfBirth: p.dateOfBirth || "",
      address: p.address || "",
      city: loc.city,
      district: loc.district,
    });
    setBookings(Array.isArray(b) ? b : []);
    setReminders((n.items || []).filter((x) => x.type === "LessonReminder"));
    updateStoredUser({ avatarUrl: p?.avatarUrl || "", fullName: p?.fullName || "" });
  };

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }
    load().catch((err) => setError(err.response?.data?.message || "Không tải được hồ sơ. Hãy đăng nhập lại."));
    if (isTutor) {
      loadTutorGate(true).then((gate) => {
        setTutorReady(Boolean(gate?.ready));
        setTutorGateLoaded(true);
      });
    }
  }, [navigate, isTutor]);

  const today = useMemo(
    () => bookings.filter((b) => b.isToday && (b.status === "Confirmed" || b.status === "Pending" || b.status === "AwaitingTutor")),
    [bookings]
  );
  const pending = useMemo(() => bookings.filter((b) => b.status === "Pending" || b.status === "AwaitingTutor"), [bookings]);
  const visibleTabs = isAdmin
    ? TABS.filter((t) => t.id === "info" || t.id === "password")
    : isTutor && !tutorReady
      ? TABS.filter((t) => t.id === "info" || t.id === "bank" || t.id === "password")
      : TABS;

  const asTutorOn = (b) => Number(b.tutorId) === Number(session?.userId || profile?.userId);

  const chat = async (b) => {
    const other = asTutorOn(b) ? b.studentId : b.tutorId;
    const id = await openConversation(other, b.bookingId);
    navigate(`/messages?c=${id}`);
  };

  const tutorActions = (b) => {
    const teaching = asTutorOn(b);
    if (teaching && (b.status === "Pending" || b.status === "AwaitingTutor")) {
      const waitPay = b.status === "Pending" && b.paymentStatus !== "Success" && Number(b.price) > 0;
      return (
        <>
          {waitPay ? (
            <span className="text-xs text-amber-600">Chờ học viên thanh toán</span>
          ) : (
            <button
              type="button"
              className="h-9 px-4 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium transition-colors"
              onClick={async () => {
                try {
                  setError("");
                  const res = await confirmBooking(b.bookingId);
                  setInfo(res.message);
                  await load();
                } catch (err) {
                  setError(err.response?.data?.message || "Lỗi khi xác nhận lịch học.");
                }
              }}
            >
              {b.status === "AwaitingTutor" ? "Xác nhận lịch" : "Xác nhận"}
            </button>
          )}
          <button
            type="button"
            className="h-9 px-4 rounded-lg border border-red-200 text-red-600 text-sm font-medium hover:bg-red-50 transition-colors"
            onClick={async () => {
              const res = await rejectBooking(b.bookingId);
              setInfo(res.message);
              await load();
            }}
          >
            Từ chối
          </button>
        </>
      );
    }
    if (b.status === "Confirmed") {
      const mineDone = teaching ? b.tutorCompleted : b.studentCompleted;
      return mineDone ? (
        <span className="text-xs text-slate-500">{teaching ? "Đã dạy xong — chờ học viên" : "Đã học xong — chờ gia sư"}</span>
      ) : (
        <button
          type="button"
          className="h-9 px-4 rounded-lg bg-brand-600 text-white text-sm font-medium"
          onClick={async () => {
            const res = await completeBooking(b.bookingId);
            setInfo(res.message);
            await load();
          }}
        >
          {teaching ? "Đã dạy xong" : "Đã học xong"}
        </button>
      );
    }
    return null;
  };

  const saveInfo = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    const phoneMsg = phoneError(form.phoneNumber);
    if (phoneMsg) {
      setError(phoneMsg);
      return;
    }
    const areaMsg = regionError(form.city, form.district);
    if (areaMsg) {
      setError(areaMsg);
      return;
    }
    setSaving(true);
    try {
      const res = await updateMyProfile(form);
      setInfo(res.message);
      setProfile(res.profile);
      updateStoredUser({
        email: res.profile.email,
        role: res.profile.role,
        avatarUrl: res.profile.avatarUrl,
      });
    } catch (err) {
      setError(err.response?.data?.message || "Không lưu được thông tin.");
    } finally {
      setSaving(false);
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    if (pwd.newPassword !== pwd.confirm) {
      setError("Mật khẩu mới không khớp.");
      return;
    }
    try {
      const res = await changePassword({
        currentPassword: pwd.currentPassword,
        newPassword: pwd.newPassword,
      });
      setInfo(res.message);
      setPwd({ currentPassword: "", newPassword: "", confirm: "" });
    } catch (err) {
      setError(err.response?.data?.message || "Không đổi được mật khẩu.");
    }
  };

  const photo =
    fileHref(profile?.avatarUrl, API_ORIGIN) || avatarUrl(profile?.fullName || profile?.email || session?.email);

  const onAvatarChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError("");
    setInfo("");
    setAvatarBusy(true);
    try {
      const res = await uploadMyAvatar(file);
      setInfo(res.message || "Đã cập nhật ảnh đại diện.");
      if (res.profile) {
        setProfile(res.profile);
        updateStoredUser({ avatarUrl: res.profile.avatarUrl });
      }
    } catch (err) {
      setError(err.response?.data?.message || "Không tải được ảnh đại diện.");
    } finally {
      setAvatarBusy(false);
    }
  };
  const locationText = [profile?.district, profile?.city].filter(Boolean).join(", ") || "Chưa cập nhật khu vực";

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80 pb-16">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={75} shootingStars />
        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 pt-9 pb-18">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-6">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-300 bg-white/10 border border-white/15 backdrop-blur-sm px-3.5 py-1.5 rounded-full">
                <Sparkles size={14} />
                {isTutor ? "Hồ sơ gia sư" : "Tài khoản đã xác thực trên TSG"}
              </span>
              <h1 className="text-3xl sm:text-4xl font-bold text-white mt-3 tracking-tight">
                Trang <span className="text-brand-300">cá nhân</span>
              </h1>
              <p className="text-slate-200/90 mt-2 max-w-2xl text-sm sm:text-base leading-relaxed">
                {isTutor
                  ? tutorReady
                    ? "Hồ sơ cá nhân, tài khoản nhận tiền và lịch dạy."
                    : "Chỉ hồ sơ, tài khoản nhận tiền và mật khẩu. Lịch dạy mở sau khi xác thực CCCD và đạt bài test."
                  : "Quản lý hồ sơ, đổi mật khẩu, theo dõi lịch học và đơn chờ xác nhận trong một nơi."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              {isTutor ? (
                <>
                  {tutorGateLoaded && !tutorReady && (
                    <Link
                      to="/tutor-identity"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-sm transition-colors"
                    >
                      Xác thực CCCD
                    </Link>
                  )}
                  {tutorGateLoaded && !tutorReady && (
                    <Link
                      to="/tutor-tests"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-sm transition-colors"
                    >
                      Làm bài kiểm tra
                    </Link>
                  )}
                  <Link
                    to="/tutor"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-900 bg-amber-300 hover:bg-amber-200 transition-colors shadow-sm"
                  >
                    Mở bảng gia sư
                    <ArrowRight size={15} />
                  </Link>
                </>
              ) : (
                <>
                  <Link
                    to="/bookings"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-white bg-white/10 hover:bg-white/20 border border-white/20 backdrop-blur-sm transition-colors"
                  >
                    <CalendarClock size={16} />
                    Lịch học của tôi
                  </Link>
                  <Link
                    to="/tutors"
                    className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold text-slate-900 bg-amber-300 hover:bg-amber-200 transition-colors shadow-sm"
                  >
                    Tìm gia sư
                    <ArrowRight size={15} />
                  </Link>
                </>
              )}
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-20 max-w-[1440px] mx-auto px-4 sm:px-8 -mt-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <aside className="lg:col-span-4 space-y-6">
            <div className="bg-white rounded-2xl shadow-sm border border-slate-200/80 p-6">
              <div className="flex items-start gap-4">
                <div className="relative shrink-0">
                  <img src={photo} alt="" className="h-20 w-20 rounded-full object-cover ring-4 ring-brand-50" />
                  <label
                    title="Đổi ảnh đại diện"
                    aria-label="Đổi ảnh đại diện"
                    className="absolute bottom-0 right-0 h-8 w-8 rounded-full bg-brand-600 hover:bg-brand-700 text-white flex items-center justify-center cursor-pointer shadow-sm"
                  >
                    <Camera size={14} />
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" className="hidden" onChange={onAvatarChange} disabled={avatarBusy} />
                  </label>
                </div>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900 truncate">{profile?.fullName || "Hồ sơ của bạn"}</h2>
                    <span className="inline-flex items-center gap-1 text-xs font-medium bg-verified-50 text-verified-600 px-2 py-0.5 rounded-full">
                      <ShieldCheck size={12} />
                      {profile?.role || session?.role || "User"}
                    </span>
                  </div>
                  <p className="text-sm text-slate-500 mt-1 truncate">{profile?.email || session?.email}</p>
                  <p className="flex items-center gap-1.5 text-xs text-slate-500 mt-2">
                    <MapPin size={14} className="shrink-0 text-slate-400" />
                    <span className="truncate">{locationText}</span>
                  </p>
                </div>
              </div>

              {!isAdmin && (
                <div className="grid grid-cols-3 gap-2.5 mt-5 pt-5 border-t border-slate-100">
                  <StatChip label="Hôm nay" value={today.length} />
                  <StatChip label="Chờ duyệt" value={pending.length} />
                  <StatChip label={isTutor ? "Tổng ca" : "Tổng lịch"} value={bookings.length} />
                </div>
              )}
            </div>

            <div className="rounded-2xl bg-slate-900 p-5 sm:p-6 text-white shadow-sm space-y-3">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-amber-300">
                <Sparkles size={14} />
                Tiện ích tài khoản
              </div>
              <p className="text-sm text-slate-300 leading-relaxed">
                Theo dõi thông báo mới nhất, lịch học sắp tới và báo cáo tiến độ từng buổi học.
              </p>
              <div className="space-y-2 pt-1">
                <Link
                  to="/notifications"
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <Bell size={15} className="text-amber-300" />
                    Tất cả thông báo
                  </span>
                  <ArrowRight size={15} className="text-slate-400" />
                </Link>
                {(!isTutor || tutorReady) && (
                  <Link
                    to="/bookings"
                    className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
                  >
                    <span className="inline-flex items-center gap-2">
                      <CalendarClock size={15} className="text-brand-300" />
                      {isTutor ? "Lịch dạy" : "Trang lịch học"}
                    </span>
                    <ArrowRight size={15} className="text-slate-400" />
                  </Link>
                )}
                <Link
                  to="/learning-reports"
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5 text-sm font-medium text-white hover:bg-white/10 transition-colors"
                >
                  <span className="inline-flex items-center gap-2">
                    <ClipboardCheck size={15} className="text-emerald-300" />
                    Báo cáo học tập &amp; điểm danh
                  </span>
                  <ArrowRight size={15} className="text-slate-400" />
                </Link>
              </div>
            </div>
          </aside>

          <div className="lg:col-span-8 bg-white rounded-2xl shadow-sm border border-slate-200/80 overflow-hidden">
          <div className="flex overflow-x-auto border-b border-slate-100 px-2">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const count = t.id === "pending" ? pending.length : t.id === "today" ? today.length : null;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTab(t.id);
                    setError("");
                    setInfo("");
                  }}
                  className={`flex items-center gap-1.5 px-4 py-3 text-sm font-medium border-b-2 whitespace-nowrap transition-colors ${
                    tab === t.id
                      ? "border-brand-600 text-brand-600"
                      : "border-transparent text-slate-500 hover:text-slate-700"
                  }`}
                >
                  <Icon size={16} />
                  {t.label}
                  {count > 0 && (
                    <span className="text-[10px] bg-brand-50 text-brand-700 rounded-full px-1.5">{count}</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="p-6 sm:p-8">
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

            {tab === "info" && (
              <form onSubmit={saveInfo} className="grid sm:grid-cols-2 gap-4">
                <Field label="Họ tên" icon={<User size={18} />}>
                  <input
                    required
                    className={inputClass}
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    placeholder="Nguyễn Văn A"
                  />
                </Field>
                <Field label="Số điện thoại (10 số)" icon={<Phone size={18} />}>
                  <input
                    required
                    inputMode="numeric"
                    maxLength={10}
                    className={inputClass}
                    value={form.phoneNumber}
                    onChange={(e) => setForm({ ...form, phoneNumber: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                    placeholder="0912345678"
                  />
                </Field>
                <label className="block text-sm text-slate-600">
                  Giới tính
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  >
                    <option value="">Chọn giới tính</option>
                    <option value="Male">Nam</option>
                    <option value="Female">Nữ</option>
                    <option value="Other">Khác</option>
                  </select>
                </label>
                <label className="block text-sm text-slate-600">
                  Ngày sinh
                  <input
                    type="date"
                    className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                  />
                </label>
                <div className="sm:col-span-2 grid sm:grid-cols-2 gap-3">
                  <LocationFields
                    required
                    city={form.city}
                    district={form.district}
                    onChange={({ city, district }) => setForm((p) => ({ ...p, city, district }))}
                  />
                </div>
                <Field className="sm:col-span-2" label="Địa chỉ" icon={<Mail size={18} />}>
                  <input
                    className={inputClass}
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    placeholder="Số nhà, đường..."
                  />
                </Field>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-medium rounded-lg px-5 py-2.5 text-sm transition-colors"
                  >
                    {saving ? "Đang lưu..." : "Lưu thông tin"}
                    {!saving && <ArrowRight size={16} />}
                  </button>
                </div>
              </form>
            )}

            {tab === "password" && (
              <form onSubmit={savePassword} className="max-w-md space-y-4">
                <PasswordField
                  label="Mật khẩu hiện tại"
                  value={pwd.currentPassword}
                  show={showPwd.current}
                  onToggle={() => setShowPwd((s) => ({ ...s, current: !s.current }))}
                  onChange={(v) => setPwd({ ...pwd, currentPassword: v })}
                />
                <PasswordField
                  label="Mật khẩu mới"
                  value={pwd.newPassword}
                  show={showPwd.next}
                  onToggle={() => setShowPwd((s) => ({ ...s, next: !s.next }))}
                  onChange={(v) => setPwd({ ...pwd, newPassword: v })}
                />
                <PasswordField
                  label="Nhập lại mật khẩu mới"
                  value={pwd.confirm}
                  show={showPwd.confirm}
                  onToggle={() => setShowPwd((s) => ({ ...s, confirm: !s.confirm }))}
                  onChange={(v) => setPwd({ ...pwd, confirm: v })}
                />
                <button
                  type="submit"
                  className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white font-medium rounded-lg px-5 py-2.5 text-sm transition-colors"
                >
                  Đổi mật khẩu
                  <ArrowRight size={16} />
                </button>
              </form>
            )}

            {tab === "today" && (
              <div className="space-y-4">
                {reminders.length > 0 && (
                  <div className="rounded-2xl border border-brand-100 bg-brand-50/60 p-5">
                    <p className="text-xs font-semibold tracking-wide text-brand-600 mb-2">THÔNG BÁO TỚI NGÀY HỌC</p>
                    <ul className="space-y-2">
                      {reminders.map((n) => (
                        <li key={n.notificationId} className="text-sm text-slate-700">
                          <Link
                            to="/bookings"
                            className="block rounded-lg px-2 py-1 -mx-2 hover:bg-brand-100/60 transition-colors"
                          >
                            <span className="font-medium text-brand-700">{n.title}</span>
                            {n.content ? ` — ${n.content}` : ""}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {today.length === 0 ? (
                  <EmptyState text="Hôm nay bạn không có buổi học nào." />
                ) : (
                  <div className="grid gap-4">
                    {today.map((b) => (
                      <BookingLessonCard
                        key={b.bookingId}
                        booking={b}
                        counterpartName={asTutorOn(b) ? b.studentName : b.tutorName}
                        onReviewed={load}
                        onChat={() => chat(b)}
                        canWriteReport={asTutorOn(b)}
                        onSaveReport={async (payload) => {
                          const res = await saveLessonReport(b.bookingId, payload);
                          setInfo(res.message);
                          await load();
                        }}
                        actions={tutorActions(b)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "pending" && (
              <div>
                <p className="text-sm text-slate-500 mb-4">
                  {isTutor
                    ? "Đơn học viên đang chờ bạn xác nhận lịch."
                    : "Các buổi bạn đã đặt, đang chờ gia sư xác nhận."}
                </p>
                {pending.length === 0 ? (
                  <EmptyState text="Không có đơn chờ xác nhận." />
                ) : (
                  <div className="grid gap-4">
                    {pending.map((b) => (
                      <BookingLessonCard
                        key={b.bookingId}
                        booking={b}
                        counterpartName={asTutorOn(b) ? b.studentName : b.tutorName}
                        onReviewed={load}
                        onChat={() => chat(b)}
                        canWriteReport={asTutorOn(b)}
                        onSaveReport={async (payload) => {
                          const res = await saveLessonReport(b.bookingId, payload);
                          setInfo(res.message);
                          await load();
                        }}
                        actions={tutorActions(b)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "history" && (
              <div>
                {bookings.length === 0 ? (
                  <EmptyState text="Chưa có lịch sử đặt lịch." />
                ) : (
                  <div className="grid gap-4">
                    {bookings.map((b) => (
                      <BookingLessonCard
                        key={b.bookingId}
                        booking={b}
                        counterpartName={asTutorOn(b) ? b.studentName : b.tutorName}
                        onReviewed={load}
                        onChat={() => chat(b)}
                        canWriteReport={asTutorOn(b)}
                        onSaveReport={async (payload) => {
                          const res = await saveLessonReport(b.bookingId, payload);
                          setInfo(res.message);
                          await load();
                        }}
                        actions={tutorActions(b)}
                      />
                    ))}
                  </div>
                )}
              </div>
            )}

            {tab === "bank" && <BankAccountManager />}
          </div>
        </div>
        </div>
      </main>
    </div>
  );
}

function Field({ label, icon, children, className = "" }) {
  return (
    <label className={`block text-sm text-slate-600 ${className}`}>
      {label}
      <div className="relative mt-1">
        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>
        {children}
      </div>
    </label>
  );
}

function PasswordField({ label, value, show, onToggle, onChange }) {
  return (
    <label className="block text-sm text-slate-600">
      {label}
      <div className="relative mt-1">
        <Lock size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input
          type={show ? "text" : "password"}
          required
          minLength={6}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="••••••••"
          className="w-full rounded-lg border border-slate-200 pl-10 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/40 focus:border-brand-500"
        />
        <button
          type="button"
          onClick={onToggle}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
        >
          {show ? <EyeOff size={18} /> : <Eye size={18} />}
        </button>
      </div>
    </label>
  );
}

function StatChip({ label, value }) {
  return (
    <div className="rounded-xl bg-surface px-3 py-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="text-lg font-semibold text-slate-900 mt-0.5">{value}</p>
    </div>
  );
}

function EmptyState({ text }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 bg-surface px-6 py-12 text-center text-sm text-slate-500">
      {text}
    </div>
  );
}
