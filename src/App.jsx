import { Suspense, lazy, useEffect, useState } from "react";
import { BrowserRouter, Navigate, Route, Routes, useLocation } from "react-router-dom";
import Home from "./pages/Home";
import Navbar from "./components/Navbar";
import { CartProvider } from "./context/CartContext";
import { ToastProvider } from "./components/ui/Toast";
import { getUser, homeForRole, isLoggedIn } from "./auth";
import { isAuthPath, loadTutorGate, tutorFallbackPath, tutorPathAllowed } from "./tutorGate";

import Login from "./pages/Login";
import Register from "./pages/Register";

const Profile = lazy(() => import("./pages/Profile"));
const TutorDesk = lazy(() => import("./pages/TutorDesk"));
const MyBookings = lazy(() => import("./pages/MyBookings"));
const SosRescue = lazy(() => import("./pages/SosRescue"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Messages = lazy(() => import("./pages/Messages"));
const VerifyEmail = lazy(() => import("./pages/VerifyEmail"));
const ForgotPassword = lazy(() => import("./pages/ForgotPassword"));
const ResetPassword = lazy(() => import("./pages/ResetPassword"));
const FindTutors = lazy(() => import("./pages/FindTutors"));
const TutorProfile = lazy(() => import("./pages/TutorProfile"));
const TutorTests = lazy(() => import("./pages/TutorTests"));
const TutorIdentity = lazy(() => import("./pages/TutorIdentity"));
const AdminDashboard = lazy(() => import("./pages/AdminDashboard"));
const About = lazy(() => import("./pages/About"));
const Contact = lazy(() => import("./pages/Contact"));
const Faq = lazy(() => import("./pages/Faq"));
const Reviews = lazy(() => import("./pages/Reviews"));
const StudyGroups = lazy(() => import("./pages/StudyGroups"));
const CreateStudyGroup = lazy(() => import("./pages/CreateStudyGroup"));
const StudyGroupDetail = lazy(() => import("./pages/StudyGroupDetail"));
const MyStudyGroups = lazy(() => import("./pages/MyStudyGroups"));
const Onboarding = lazy(() => import("./pages/Onboarding"));
const Checkout = lazy(() => import("./pages/Checkout"));
const PaymentResult = lazy(() => import("./pages/PaymentResult"));
const Cart = lazy(() => import("./pages/Cart"));
const Wishlist = lazy(() => import("./pages/Wishlist"));
const PaymentHistory = lazy(() => import("./pages/PaymentHistory"));
const AiDiagnosis = lazy(() => import("./pages/AiDiagnosis"));
const SosSession = lazy(() => import("./pages/SosSession"));
const TutorDashboard = lazy(() => import("./pages/TutorDashboard"));
const StudentDashboard = lazy(() => import("./pages/StudentDashboard"));
const TutorWallet = lazy(() => import("./pages/TutorWallet"));
const LearningReports = lazy(() => import("./pages/LearningReports"));

function RoleRoute({ role, children }) {
  const user = getUser();
  if (!isLoggedIn()) return <Navigate to="/login" replace />;
  if ((user?.role || "").toLowerCase() !== role.toLowerCase()) {
    return <Navigate to={homeForRole(user?.role)} replace />;
  }
  return children;
}

function LearnerRoute({ children }) {
  const user = getUser();
  if (!isLoggedIn()) return <Navigate to="/login" replace />;
  const role = (user?.role || "").toLowerCase();
  if (role === "admin" || role === "tutor") {
    return <Navigate to={homeForRole(user?.role)} replace />;
  }
  return children;
}

function OnboardingGate({ children }) {
  const loc = useLocation();
  const pending =
    isLoggedIn() &&
    ((getUser()?.role || "").toLowerCase() === "pending" ||
      sessionStorage.getItem("needsOnboarding") === "1" ||
      localStorage.getItem("needsOnboarding") === "1");
  const allowed = ["/onboarding", "/login", "/register", "/verify-email", "/forgot-password", "/reset-password"];
  if (pending && !allowed.includes(loc.pathname)) {
    return <Navigate to="/onboarding" replace />;
  }
  return children;
}

function TutorAreaGate({ children }) {
  const loc = useLocation();
  const isTutor = isLoggedIn() && (getUser()?.role || "").toLowerCase() === "tutor";
  const [gate, setGate] = useState(null);

  useEffect(() => {
    if (!isTutor) {
      setGate(null);
      return;
    }
    let stop = false;
    const pull = () =>
      loadTutorGate(true).then((next) => {
        if (!stop) setGate(next);
      });
    pull();
    window.addEventListener("tutor-gate", pull);
    return () => {
      stop = true;
      window.removeEventListener("tutor-gate", pull);
    };
  }, [isTutor]);

  if (!isTutor) return children;
  if (isAuthPath(loc.pathname)) return children;
  if (!gate) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-surface text-sm text-slate-500">
        Đang kiểm tra trạng thái gia sư...
      </div>
    );
  }
  if (!tutorPathAllowed(loc.pathname, gate.ready)) {
    return <Navigate to={tutorFallbackPath(gate)} replace />;
  }
  return children;
}

function ScrollToTop() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);
  return null;
}

function AppShell({ children }) {
  const loc = useLocation();
  const bare = ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password", "/onboarding"]
    .includes(loc.pathname);
  return (
    <>
      {!bare && <Navbar />}
      {children}
    </>
  );
}

function App() {
  return (
    <BrowserRouter>
      <ScrollToTop />
      <CartProvider>
        <ToastProvider>
          <OnboardingGate>
            <TutorAreaGate>
            <AppShell>
              <Suspense fallback={<div className="min-h-[60vh] grid place-items-center text-sm text-slate-500">Đang tải trang...</div>}>
              <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route path="/onboarding" element={<Onboarding />} />
            <Route path="/verify-email" element={<VerifyEmail />} />
            <Route path="/forgot-password" element={<ForgotPassword />} />
            <Route path="/reset-password" element={<ResetPassword />} />
            <Route path="/profile" element={<Profile />} />
            <Route path="/notifications" element={<Notifications />} />
            <Route path="/messages" element={<Messages />} />
            <Route path="/tutors" element={<FindTutors />} />
            <Route path="/tutors/:tutorId" element={<TutorProfile />} />
            <Route path="/tutor" element={<TutorDesk />} />
            <Route
              path="/tutor/dashboard"
              element={
                <RoleRoute role="Tutor">
                  <TutorDashboard />
                </RoleRoute>
              }
            />
            <Route
              path="/student/dashboard"
              element={
                <LearnerRoute>
                  <StudentDashboard />
                </LearnerRoute>
              }
            />
            <Route
              path="/wallet"
              element={
                <RoleRoute role="Tutor">
                  <TutorWallet />
                </RoleRoute>
              }
            />
            <Route path="/tutor-tests" element={<TutorTests />} />
            <Route path="/tutor-identity" element={<TutorIdentity />} />
            <Route
              path="/admin"
              element={
                <RoleRoute role="Admin">
                  <AdminDashboard />
                </RoleRoute>
              }
            />
            <Route path="/about" element={<About />} />
            <Route path="/contact" element={<Contact />} />
            <Route path="/faq" element={<Faq />} />
            <Route path="/help" element={<Faq />} />
            <Route path="/reviews" element={<Reviews />} />
            <Route path="/study-groups" element={<StudyGroups />} />
            <Route path="/study-groups/new" element={<CreateStudyGroup />} />
            <Route path="/study-groups/bids" element={<Navigate to="/study-groups" replace />} />
            <Route path="/study-groups/mine" element={<MyStudyGroups />} />
            <Route path="/study-groups/:groupId" element={<StudyGroupDetail />} />
            <Route path="/bookings" element={<MyBookings />} />
            <Route path="/learning-reports" element={<LearningReports />} />
            <Route path="/cart" element={<Cart />} />
            <Route path="/wishlist" element={<Wishlist />} />
            <Route path="/payments" element={<PaymentHistory />} />
            <Route path="/checkout/:bookingId" element={<Checkout />} />
            <Route path="/payment/result" element={<PaymentResult />} />
            <Route path="/sos" element={<SosRescue />} />
            <Route path="/ai-diagnosis" element={<AiDiagnosis />} />
            <Route path="/sos/session/:sessionId" element={<SosSession />} />
            <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
              </Suspense>
            </AppShell>
            </TutorAreaGate>
          </OnboardingGate>
        </ToastProvider>
      </CartProvider>
    </BrowserRouter>
  );
}

export default App;
