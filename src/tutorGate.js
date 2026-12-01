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
      const pedagogyPassed = (common || []).some((item) => item.status === "Đạt");
      const registeredSubjects = Array.isArray(ws?.subjects) ? ws.subjects : [];
      const professionalPassed =
        registeredSubjects.length > 0
          ? registeredSubjects.every((s) => Boolean(s.isVerified))
          : (history || []).some(
              (item) => item.isPassed && (item.testType === "Professional" || item.subjectId)
            );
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

const BASIC_PATHS = ["/profile", "/tutor", "/tutor/dashboard", "/notifications", "/messages"];
const SETUP_PATHS = ["/tutor-identity", "/tutor-tests"];

export function tutorPathAllowed(pathname, ready) {
  const path = (pathname || "/").split("?")[0];
  if (path === "/onboarding") return true;
  if (!ready && SETUP_PATHS.includes(path)) return true;
  if (BASIC_PATHS.includes(path)) return true;
  if (path === "/sos" || path.startsWith("/sos/")) return true;
  if (!ready) return false;
  if (path === "/study-groups" || path.startsWith("/study-groups/")) return true;
  if (["/bookings", "/learning-reports", "/study-groups/bids", "/sos", "/payments", "/faq", "/about", "/contact", "/help"].includes(path)) {
    return true;
  }
  if (/^\/study-groups\/\d+$/.test(path)) return true;
  const ownId = String(getUser()?.userId || "");
  if (ownId && path === `/tutors/${ownId}`) return true;
  return path.startsWith("/sos/");
}
