import { useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import {
  GraduationCap,
  Heart,
  MessageCircle,
  LogOut,
  User,
  ShoppingCart,
  Wallet,
  Menu,
  Siren,
  X,
} from "lucide-react";
import NotificationDropdown from "./NotificationDropdown";
import {
  avatarUrl,
  getRefreshToken,
  getUser,
  isLoggedIn,
  logout,
  updateStoredUser,
} from "../auth";
import axiosClient, { API_ORIGIN } from "../api/axiosClient";
import { fileHref } from "../utils/format";
import { useCart } from "../context/CartContext";
import { getInboxBadges, getMyProfile } from "../api/study";
import { getOpenSosRequests } from "../api/sos";
import { createAppHub, startHubWithRetry } from "../api/hub";
import { invalidateTutorGate, loadTutorGate } from "../tutorGate";
import { useToast } from "./ui/ToastContext";

export default function Navbar() {
  const location = useLocation();
  const navigate = useNavigate();
  const { info: toastInfo } = useToast();
  const loggedIn = isLoggedIn();
  const user = getUser();
  const { cartCount } = useCart();
  const isTutor = (user?.role || "").toLowerCase() === "tutor";
  const isParent = (user?.role || "").toLowerCase() === "parent";
  const isAdmin = (user?.role || "").toLowerCase() === "admin";
  const isPending =
    (user?.role || "").toLowerCase() === "pending" ||
    sessionStorage.getItem("needsOnboarding") === "1" ||
    localStorage.getItem("needsOnboarding") === "1";
  const [menuOpen, setMenuOpen] = useState(false);

  const [notifUnread, setNotifUnread] = useState(0);
  const [chatUnreadPeople, setChatUnreadPeople] = useState(0);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [tutorReady, setTutorReady] = useState(false);
  const [tutorGateLoaded, setTutorGateLoaded] = useState(false);
  const [sosAlerts, setSosAlerts] = useState([]);
  const [profileInfo, setProfileInfo] = useState({
    fullName: user?.fullName || "",
    avatarUrl: user?.avatarUrl || "",
  });

  useEffect(() => {
    if (!loggedIn) {
      setProfileInfo({ fullName: "", avatarUrl: "" });
      return;
    }
    if (user?.fullName && user?.avatarUrl) {
      setProfileInfo({ fullName: user.fullName, avatarUrl: user.avatarUrl });
      return;
    }
    let cancelled = false;
    getMyProfile()
      .then((p) => {
        if (cancelled || !p) return;
        updateStoredUser({ fullName: p.fullName || "", avatarUrl: p.avatarUrl || "" });
        setProfileInfo({ fullName: p.fullName || "", avatarUrl: p.avatarUrl || "" });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [loggedIn, user?.userId]);

  useEffect(() => {
    if (!loggedIn || !isTutor) {
      setTutorReady(false);
      setTutorGateLoaded(false);
      return;
    }
    let cancelled = false;
    const pull = () =>
      loadTutorGate(true).then((gate) => {
        if (!cancelled) {
          setTutorReady(Boolean(gate?.ready));
          setTutorGateLoaded(true);
        }
      });
    pull();
    window.addEventListener("tutor-gate", pull);
    return () => {
      cancelled = true;
      window.removeEventListener("tutor-gate", pull);
    };
  }, [loggedIn, isTutor]);

  useEffect(() => {
    if (!loggedIn || !isTutor) {
      setSosAlerts([]);
      return;
    }
    let cancelled = false;
    const loadSos = async () => {
      try {
        const list = await getOpenSosRequests();
        if (!cancelled) setSosAlerts(Array.isArray(list) ? list : []);
      } catch {
        if (!cancelled) setSosAlerts([]);
      }
    };
    loadSos();
    const timer = setInterval(loadSos, 10000);
    window.addEventListener("sos-updated", loadSos);
    return () => {
      cancelled = true;
      clearInterval(timer);
      window.removeEventListener("sos-updated", loadSos);
    };
  }, [loggedIn, isTutor]);

  useEffect(() => {
    if (!loggedIn) {
      setNotifUnread(0);
      setChatUnreadPeople(0);
      return;
    }

    let cancelled = false;

    const loadBadges = async () => {
      try {
        const data = await getInboxBadges();
        if (cancelled) return;
        setNotifUnread(data.notifications);
        setChatUnreadPeople(data.conversations);
      } catch {
        /* ignore */
      }
    };

    loadBadges();

    const onInbox = () => loadBadges();
    window.addEventListener("inbox-updated", onInbox);

    const timer = setInterval(loadBadges, 15000);
    const hub = createAppHub();

    const pingSos = () => window.dispatchEvent(new Event("sos-updated"));
    const onNotification = (notification) => {
      setNotifUnread((prev) => prev + 1);
      loadBadges();
      window.dispatchEvent(new CustomEvent("notification-received", { detail: notification }));
      if (notification?.title) {
        toastInfo(notification.content ? `${notification.title}: ${notification.content}` : notification.title);
      }
      if (
        notification?.relatedEntityType === "Booking" ||
        notification?.type?.startsWith("Booking") ||
        notification?.type?.startsWith("Absence")
      ) {
        window.dispatchEvent(new Event("bookings-updated"));
      }
    };
    hub.on("ReceiveNotification", onNotification);
    hub.on("ReceiveMessage", loadBadges);
    hub.on("ReceiveGroupMessage", loadBadges);
    hub.on("SosRequestCreated", pingSos);
    hub.on("SosRequestClaimedByOther", pingSos);
    hub.on("SosRequestExpired", pingSos);
    hub.on("SosSessionEnded", pingSos);
    hub.onreconnected(() => {
      loadBadges();
      window.dispatchEvent(new Event("inbox-updated"));
    });
    const stopRetry = startHubWithRetry(
      hub,
      () => cancelled,
      () => {
        loadBadges();
        window.dispatchEvent(new Event("inbox-updated"));
      }
    );

    return () => {
      cancelled = true;
      stopRetry();
      window.removeEventListener("inbox-updated", onInbox);
      clearInterval(timer);
      hub.off("ReceiveNotification", onNotification);
      hub.off("ReceiveMessage", loadBadges);
      hub.off("ReceiveGroupMessage", loadBadges);
      hub.off("SosRequestCreated", pingSos);
      hub.off("SosRequestClaimedByOther", pingSos);
      hub.off("SosRequestExpired", pingSos);
      hub.off("SosSessionEnded", pingSos);
      hub.stop();
    };
  }, [loggedIn, user?.userId]);

  useEffect(() => {
    setMenuOpen(false);
    setMobileNavOpen(false);
  }, [location.pathname]);

  const navLinks = isPending
    ? [{ label: "Hoàn tất hồ sơ", to: "/onboarding" }]
    : isAdmin
      ? [
          { label: "Bảng điều khiển", to: "/admin" },
        ]
      : isTutor
        ? [
            ...(tutorGateLoaded && !tutorReady
              ? [
                  { label: "CCCD", to: "/tutor-identity" },
                  { label: "Bài test", to: "/tutor-tests" },
                  { label: "Hồ sơ", to: "/profile" },
                ]
              : []),
            ...(tutorReady
              ? [
                  { label: "Dashboard", to: "/tutor/dashboard" },
                  { label: "Hồ sơ", to: "/profile" },
                  { label: "Bảng dạy", to: "/tutor" },
                  { label: "SOS", to: "/sos" },
                  { label: "Nhóm", to: "/study-groups" },
                  { label: "Nhóm của tôi", to: "/study-groups/mine" },
                  { label: "Lịch dạy", to: "/bookings" },
                  { label: "Báo cáo học tập", to: "/learning-reports" },
                ]
              : []),
          ]
        : [
            ...(loggedIn ? [{ label: "Dashboard", to: "/student/dashboard" }] : []),
            { label: "Tìm gia sư", to: "/tutors" },
            { label: "Chẩn đoán", to: "/ai-diagnosis" },
            { label: "Nhóm", to: "/study-groups" },
            ...(loggedIn ? [{ label: "Nhóm của tôi", to: "/study-groups/mine" }] : []),
            { label: "SOS", to: "/sos" },
            ...(loggedIn ? [{ label: "Lịch học", to: "/bookings" }] : []),
            ...(loggedIn ? [{ label: "Báo cáo học tập", to: "/learning-reports" }] : []),
          ];

  const accountLinks = !loggedIn
    ? [
        { label: "Đăng nhập", to: "/login" },
        { label: "Đăng ký", to: "/register" },
      ]
    : [
        { label: "Trang cá nhân", to: "/profile" },
        ...(!isTutor && !isAdmin ? [{ label: "Yêu thích", to: "/wishlist" }] : []),
        ...(isTutor && tutorReady ? [{ label: "Ví tiền & Rút tiền", to: "/wallet" }] : []),
        ...(!isAdmin && (!isTutor || tutorReady) ? [{ label: "Lịch sử thanh toán", to: "/payments" }] : []),
      ].filter((link) => !navLinks.some((nav) => nav.to === link.to));

  const handleLogout = async () => {
    const refreshToken = getRefreshToken();
    try {
      await axiosClient.post("/Auth/logout", { refreshToken });
    } catch {
      /* still clear local session */
    }
    invalidateTutorGate();
    logout();
    setMenuOpen(false);
    setMobileNavOpen(false);
    navigate("/");
  };

  return (
    <header className="sticky top-0 z-50 border-b border-white/10 bg-[#0F294A]">
      <div className="mx-auto flex h-[4.5rem] max-w-7xl items-center gap-4 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center gap-2.5 rounded-xl focus-ring">
          <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#1E40AF] to-[#0D9488] text-white shadow-md">
            <GraduationCap size={18} />
          </span>
          <span className="leading-tight">
            <span className="block text-lg font-extrabold tracking-tight text-white">
              TSG<span className="text-[#5EEAD4]">Tutor</span>
            </span>
            <span className="hidden text-[10px] font-medium uppercase tracking-wider text-white/50 sm:block">
              Học thật • Tiến bộ thật
            </span>
          </span>
        </Link>

        <nav className="hidden min-w-0 flex-1 items-center justify-center gap-0.5 lg:flex">
          {navLinks.map((link) => {
            const isActive = location.pathname === link.to;
            return (
              <Link
                key={link.to}
                to={link.to}
                className={`shrink-0 whitespace-nowrap rounded-lg px-2.5 py-1.5 text-[13px] font-semibold transition ${
                  isActive
                    ? "bg-white/10 text-[#5EEAD4]"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex items-center gap-2">
        {loggedIn ? (
          <div className="flex items-center gap-2">
            <NotificationDropdown
              unreadCount={notifUnread}
              onBeforeOpen={() => setMenuOpen(false)}
            />

            <Link
              to="/messages"

              aria-label="Tin nhắn"
              className="relative flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"

            >
              <MessageCircle size={20} />
              {chatUnreadPeople > 0 && (
                <span className="absolute top-1.5 right-1.5 flex h-4 min-w-4 px-0.5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-white">
                  {chatUnreadPeople > 9 ? "9+" : chatUnreadPeople}
                </span>
              )}
            </Link>

            {!isTutor && !isAdmin && (
              <Link
                to="/wishlist"
                aria-label="Yêu thích"
                className="hidden h-9 w-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-rose-200 sm:flex"
              >
                <Heart size={20} />
              </Link>
            )}

            {!isTutor && !isAdmin && (
              <Link
                to="/cart"
                aria-label="Giỏ hàng"
                className="relative flex h-9 w-9 items-center justify-center rounded-full text-white/80 transition-colors hover:bg-white/10 hover:text-white"
              >
                <ShoppingCart size={20} />
                {cartCount > 0 && (
                  <span className="absolute top-1.5 right-1.5 flex h-4 w-4 items-center justify-center rounded-full bg-brand-600 text-[10px] font-bold text-white shadow-sm ring-2 ring-white">
                    {cartCount > 9 ? "9+" : cartCount}
                  </span>
                )}
              </Link>
            )}

            <div className="relative hidden sm:block">
              <button
                type="button"
                onClick={() => setMenuOpen((v) => !v)}
                className="ml-1 h-9 w-9 overflow-hidden rounded-full ring-2 ring-white/30 transition hover:ring-[#5EEAD4] focus-ring"
                aria-label="Menu tài khoản"
                aria-expanded={menuOpen}
              >
                <img src={fileHref(profileInfo.avatarUrl || user?.avatarUrl, API_ORIGIN) || avatarUrl(profileInfo.fullName || user?.fullName || user?.email)} alt="Avatar" className="h-full w-full object-cover" />
              </button>

              {menuOpen && (
                <div className="absolute right-0 mt-2 w-52 overflow-hidden rounded-2xl border border-slate-200 bg-white py-1 shadow-pop animate-scale-in">
                  <p className="px-3 py-2 text-xs font-semibold text-slate-700 truncate">{profileInfo.fullName || user?.fullName || user?.email}</p>
                  <Link
                    to="/profile"
                    onClick={() => setMenuOpen(false)}
                    className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                  >
                    <User size={16} />
                    Trang cá nhân
                  </Link>
                  {isTutor && tutorReady && (
                    <Link
                      to="/wallet"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Wallet size={16} />
                      Ví tiền &amp; Rút tiền
                    </Link>
                  )}
                  {!isAdmin && (!isTutor || tutorReady) && (
                    <Link
                      to="/payments"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Wallet size={16} />
                      Lịch sử thanh toán
                    </Link>
                  )}
                  {isAdmin && (
                    <Link
                      to="/admin"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      Dashboard admin
                    </Link>
                  )}
                  {!isTutor && !isAdmin && (
                    <Link
                      to="/wishlist"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <Heart size={16} />
                      Yêu thích
                    </Link>
                  )}
                  {!isTutor && !isAdmin && (
                    <Link
                      to="/cart"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center justify-between px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2">
                        <ShoppingCart size={16} />
                        Giỏ hàng
                      </div>
                      {cartCount > 0 && (
                        <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-600">
                          {cartCount}
                        </span>
                      )}
                    </Link>
                  )}
                  {isTutor && (
                    <Link
                      to="/tutor"
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50"
                    >
                      <GraduationCap size={16} />
                      Bảng làm việc
                    </Link>
                  )}
                  <button
                    type="button"
                    onClick={handleLogout}
                    className="flex w-full items-center gap-2 px-3 py-2 text-sm text-red-600 hover:bg-red-50"
                  >
                    <LogOut size={16} />
                    Đăng xuất
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="flex items-center gap-2 sm:gap-3">
            <Link
              to="/login"
              className="inline-flex whitespace-nowrap rounded-xl px-3 py-2 text-sm font-semibold text-white ring-1 ring-white/30 transition hover:bg-white/10 sm:text-white/85 sm:ring-0 focus-ring"
            >
              Đăng nhập
            </Link>
            <Link
              to="/register"
              className="hidden whitespace-nowrap rounded-xl bg-[#0D9488] px-4 py-2 text-sm font-semibold text-white shadow-md sm:inline-flex transition hover:bg-[#0F766E] focus-ring"
            >
              Đăng ký
            </Link>
          </div>
        )}
          <button
            type="button"
            onClick={() => setMobileNavOpen((v) => !v)}
            aria-label="Menu điều hướng"
            aria-expanded={mobileNavOpen}
            className="flex h-10 w-10 items-center justify-center rounded-xl text-white transition hover:bg-white/10 lg:hidden focus-ring"
          >
            {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
        {mobileNavOpen && (
          <nav className="absolute inset-x-0 top-full z-50 max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-white/10 bg-[#0F294A] px-4 pb-4 pt-2 shadow-pop animate-scale-in lg:hidden">
            {navLinks.map((link) => (
              <Link
                key={`m-${link.to}`}
                to={link.to}
                onClick={() => setMobileNavOpen(false)}
                className={`block rounded-xl px-3 py-2.5 text-sm font-semibold transition ${
                  location.pathname === link.to
                    ? "bg-white/10 text-[#5EEAD4]"
                    : "text-white/80 hover:bg-white/10 hover:text-white"
                }`}
              >
                {link.label}
              </Link>
            ))}
            {/* Dưới 640px các mục tài khoản nằm ở đây thay cho ảnh đại diện trên header */}
            <div className="mt-2 border-t border-white/10 pt-2 sm:hidden">
              {accountLinks.map((link) => (
                <Link
                  key={`a-${link.to}`}
                  to={link.to}
                  onClick={() => setMobileNavOpen(false)}
                  className="block rounded-xl px-3 py-2.5 text-sm font-semibold text-white/80 transition hover:bg-white/10 hover:text-white"
                >
                  {link.label}
                </Link>
              ))}
              {loggedIn && (
                <button
                  type="button"
                  onClick={handleLogout}
                  className="flex w-full items-center gap-2 rounded-xl px-3 py-2.5 text-left text-sm font-semibold text-rose-200 transition hover:bg-white/10"
                >
                  <LogOut size={16} />
                  Đăng xuất
                </button>
              )}
            </div>
          </nav>
        )}
      </div>
      {sosAlerts.length > 0 && (
        <Link to="/sos" className="sos-alert-bar flex items-center justify-center gap-2 px-4 py-2.5 text-sm font-bold text-white">
          <Siren size={16} className="shrink-0" />
          <span>
            SOS khẩn cấp · {sosAlerts.length} yêu cầu đang chờ
            {sosAlerts[0]?.subjectName ? ` · ${sosAlerts.map((r) => r.subjectName).filter(Boolean).slice(0, 2).join(", ")}` : ""}
            {" "}· Nhấp để nhận
          </span>
        </Link>
      )}
    </header>
  );
}
