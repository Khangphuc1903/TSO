import { getUser, isLoggedIn } from "./auth";
import { getTutorIdentity, getTutorTestCommon, getTutorTestHistory, getTutorWorkspace } from "./api/study";

let cache = null;
let inflight = null;

export function invalidateTutorGate() {
  cache = null;
  inflight = null;
  window.dispatchEvent(new Event("tutor-gate"));
}

export function loadTutorGate(force = false) {
  const role = (getUser()?.role || "").toLowerCase();
  if (!isLoggedIn() || role !== "tutor") return Promise.resolve(null);
  if (cache && !force) return Promise.resolve(cache);
  if (inflight && !force) return inflight;

  inflight = Promise.all([
    getTutorIdentity().catch(() => null),
    getTutorTestCommon().catch(() => []),
    getTutorTestHistory().catch(() => []),
    getTutorWorkspace().catch(() => null),
  ])
    .then(([identity, common, history, ws]) => {
      const identityCompleted = Boolean(identity?.identityCompleted);
      const requiredCommon = (common || []).filter(
        (item) => (item.testType || "").toLowerCase() !== "ielts"
      );
      const pedagogyPassed =
        requiredCommon.length > 0 &&
        requiredCommon.every((item) => item.status === "Đạt");
      const registeredSubjects = Array.isArray(ws?.subjects) ? ws.subjects : [];
      const professionalPassed =
        registeredSubjects.length > 0 &&
        registeredSubjects.every((s) => Boolean(s.isVerified));
      cache = {
        ready: identityCompleted && pedagogyPassed && professionalPassed,
        identityCompleted,
        pedagogyPassed,
        professionalPassed,
      };
      inflight = null;
      return cache;
    })
    .catch(() => {
      inflight = null;
      cache = {
        ready: false,
        identityCompleted: false,
        pedagogyPassed: false,
        professionalPassed: false,
      };
      return cache;
    });

  return inflight;
}

const BASIC_PATHS = ["/profile", "/notifications"];
const SETUP_PATHS = ["/tutor-identity", "/tutor-tests"];
const AUTH_PATHS = ["/login", "/register", "/verify-email", "/forgot-password", "/reset-password"];
const READY_EXTRA_PATHS = [
  "/tutor",
  "/tutor/dashboard",
  "/wallet",
  "/messages",
  "/bookings",
  "/learning-reports",
  "/study-groups/bids",
  "/sos",
  "/payments",
  "/faq",
  "/about",
  "/contact",
  "/help",
];

export function isAuthPath(pathname) {
  const path = (pathname || "/").split("?")[0];
  return path === "/onboarding" || AUTH_PATHS.includes(path);
}

export function tutorFallbackPath(gate) {
  if (!gate) return "/tutor-identity";
  if (gate.ready) return "/tutor/dashboard";
  return gate.identityCompleted ? "/tutor-tests" : "/tutor-identity";
}

export function tutorPathAllowed(pathname, ready) {
  const path = (pathname || "/").split("?")[0];
  if (isAuthPath(path)) return true;
  if (SETUP_PATHS.includes(path)) return true;
  if (BASIC_PATHS.includes(path)) return true;
  if (!ready) return false;
  if (path === "/sos" || path.startsWith("/sos/")) return true;
  if (path === "/study-groups" || path.startsWith("/study-groups/")) return true;
  if (READY_EXTRA_PATHS.includes(path)) return true;
  if (/^\/study-groups\/\d+$/.test(path)) return true;
  const ownId = String(getUser()?.userId || "");
  if (ownId && path === `/tutors/${ownId}`) return true;
  return false;
}
