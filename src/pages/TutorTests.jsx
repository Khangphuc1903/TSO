import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  BookOpen,
  CheckCircle2,
  ClipboardList,
  Clock,
  Loader2,
  Play,
  RotateCcw,
  ShieldCheck,
  Sparkles,
  XCircle,
} from "lucide-react";
import TutorSetupSteps from "../components/TutorSetupSteps";
import { getUser, isLoggedIn } from "../auth";
import {
  commitTeachingSubjects,
  getTutorTestCatalog,
  getTutorTestCommon,
  getTutorTestHistory,
  getTutorTestQuestions,
  getTutorWorkspace,
  heartbeatTutorTest,
  registerTutorTest,
  submitTutorTest,
} from "../api/study";
import { API_ORIGIN } from "../api/axiosClient";
import { getSubjects } from "../api/tutorSearch";
import { invalidateTutorGate, loadTutorGate } from "../tutorGate";

const OPTION_LABELS = ["A", "B", "C", "D"];

function fullscreenNode() {
  return document.fullscreenElement || document.webkitFullscreenElement || null;
}

function requestExamFullscreen(node) {
  const enter = node?.requestFullscreen || node?.webkitRequestFullscreen;
  if (!enter) return Promise.reject(new Error("Trình duyệt không hỗ trợ toàn màn hình."));
  return enter.call(node);
}

function exitExamFullscreen() {
  const exit = document.exitFullscreen || document.webkitExitFullscreen;
  if (fullscreenNode() && exit) exit.call(document).catch(() => {});
}

function levelLabel(value) {
  const map = {
    Primary: "Tiểu học",
    Secondary: "THCS",
    High: "THPT",
    HighSchool: "THPT",
    THCS: "THCS",
    THPT: "THPT",
    "Tiểu học": "Tiểu học",
  };
  return map[value] || value || "Khác";
}

function bandOfLevel(educationLevel) {
  const v = (educationLevel || "").toLowerCase();
  if (v.includes("tieu") || v.includes("tiểu") || v === "primary" || v.includes("cap 1")) return "Tiểu học";
  if (v.includes("thcs") || v === "secondary") return "THCS";
  if (v.includes("thpt") || v.includes("high")) return "THPT";
  return educationLevel || "THCS";
}

function subjectKey(name) {
  const folded = foldVi(name);
  if (folded === "van" || folded === "ngu van") return "ngu van";
  return folded;
}

const SUBJECT_ORDER = ["toan", "tieng viet", "ngu van", "tieng anh", "ielts", "vat ly", "hoa hoc", "sinh hoc"];
const PRIMARY_KEYS = ["toan", "tieng viet"];

function foldVi(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

function mergeSubjects(list) {
  const map = new Map();
  for (const subj of list || []) {
    const key = subjectKey(subj.subjectName);
    const prev = map.get(key);
    const name = key === "ngu van" ? "Ngữ Văn" : subj.subjectName;
    const row = { ...subj, subjectName: name, grades: [...(subj.grades || [])] };
    if (!prev) {
      map.set(key, row);
      continue;
    }
    const prevIsVan = foldVi(prev.subjectName) === "van";
    const nextIsLiterature = key === "ngu van" && foldVi(subj.subjectName) === "ngu van";
    if (nextIsLiterature || prevIsVan) {
      map.set(key, { ...prev, ...row, grades: [...(prev.grades || []), ...(subj.grades || [])] });
      continue;
    }
    if ((subj.questionCount || 0) > (prev.questionCount || 0)) {
      prev.subjectId = subj.subjectId;
      prev.questionCount = subj.questionCount;
    }
  }
  return [...map.values()].sort((a, b) => {
    const ia = SUBJECT_ORDER.indexOf(subjectKey(a.subjectName));
    const ib = SUBJECT_ORDER.indexOf(subjectKey(b.subjectName));
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
  });
}

const EXAM_RUN_KEY = "tutor-exam-run";

function formatClock(totalSeconds) {
  const s = Math.max(0, totalSeconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h} giờ ${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function examPayload(session, answers, reason) {
  return {
    runId: session?.runId || 0,
    testType: session?.testType || "Professional",
    subjectId: session?.subjectId || 0,
    gradeLevel: session?.gradeLevel,
    startedAt: session?.startedAt,
    reason,
    answers: (session?.questions || []).map((question) => ({
      questionId: question.questionId,
      selectedOption: answers?.[question.questionId] || null,
    })),
  };
}

function postExamKeepalive(payload) {
  const token = sessionStorage.getItem("token") || localStorage.getItem("token");
  fetch(`${API_ORIGIN}/api/tutor/me/tests/submit`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(payload),
    keepalive: true,
  }).catch(() => {});
}

function retryLeft(iso) {
  if (!iso) return 0;
  return Math.max(0, Math.ceil((new Date(iso).getTime() - Date.now()) / 1000));
}

function StatusBadge({ status }) {
  if (status === "Đạt") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 text-emerald-700 px-2.5 py-1 text-[11px] font-semibold">
        <CheckCircle2 size={13} /> Đạt
      </span>
    );
  }
  if (status === "Không đạt") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-red-50 text-red-600 px-2.5 py-1 text-[11px] font-semibold">
        <XCircle size={13} /> Không đạt
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 text-slate-500 px-2.5 py-1 text-[11px] font-semibold">
      <ClipboardList size={13} /> Chưa làm
    </span>
  );
}

export default function TutorTests() {
  const navigate = useNavigate();
  const user = getUser();
  const isTutor = (user?.role || "").toLowerCase() === "tutor";

  const [catalog, setCatalog] = useState([]);
  const [allSubjects, setAllSubjects] = useState([]);
  const [common, setCommon] = useState([]);
  const [history, setHistory] = useState([]);
  const [passedCount, setPassedCount] = useState(0);
  const [allTestsPassed, setAllTestsPassed] = useState(false);
  const [identityCompleted, setIdentityCompleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [selectedLevels, setSelectedLevels] = useState([]);
  const [subjectId, setSubjectId] = useState(null);
  const [subjectsLocked, setSubjectsLocked] = useState(false);
  const [chosenSubjects, setChosenSubjects] = useState([]);
  const [pickedCombos, setPickedCombos] = useState([]);
  const [committing, setCommitting] = useState(false);
  const [session, setSession] = useState(null);
  const [answers, setAnswers] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState(null);
  const [welcome, setWelcome] = useState(false);
  const submittedRef = useRef(false);
  const readyBeforeRef = useRef(false);

  const load = async () => {
    const [cat, com, hist, ws, subjectRows] = await Promise.all([
      getTutorTestCatalog(),
      getTutorTestCommon().catch(() => []),
      getTutorTestHistory().catch(() => []),
      getTutorWorkspace().catch(() => null),
      getSubjects().catch(() => []),
    ]);
    setCatalog(cat);
    setAllSubjects(subjectRows);
    setCommon(com);
    setHistory(hist);
    setPassedCount(ws?.passedTestCount || hist.filter((h) => h.isPassed && (h.testType === "Professional" || h.subjectId)).length);
    const gate = await loadTutorGate(true).catch(() => null);
    setAllTestsPassed(Boolean(gate?.pedagogyPassed && gate?.professionalPassed));
    setIdentityCompleted(Boolean(ws?.identityCompleted));
    const locked = Boolean(ws?.subjectsLocked);
    setSubjectsLocked(locked);
    const chosen = [];
    const seen = new Set();
    for (const subject of ws?.subjects || []) {
      const key = `${subject.subjectId}:${subject.gradeLevel || ""}`;
      if (seen.has(key)) continue;
      seen.add(key);
      chosen.push(subject);
    }
    setChosenSubjects(chosen);
  };

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }
    if (!isTutor) {
      navigate("/profile");
      return;
    }
    const recover = async () => {
      const raw = localStorage.getItem(EXAM_RUN_KEY);
      if (!raw) return;
      let saved = null;
      try { saved = JSON.parse(raw); } catch { saved = null; }
      if (!saved?.runId) {
        localStorage.removeItem(EXAM_RUN_KEY);
        return;
      }
      try {
        const data = await submitTutorTest({
          ...saved,
          reason: saved.reason || "Mất kết nối hoặc mất nguồn. Hệ thống đã nộp bài đã lưu.",
        });
        localStorage.removeItem(EXAM_RUN_KEY);
        setResult({ ...data, autoSubmitted: true, disconnect: true });
      } catch {
        /* Giữ log cục bộ, server vẫn nộp khi hết giờ hoặc im lặng quá 20 giây. */
      }
    };
    recover()
      .then(() => load())
      .catch(() => setError("Không tải được bài kiểm tra. Kiểm tra backend đang chạy."))
      .finally(() => setLoading(false));
    loadTutorGate().then((gate) => {
      readyBeforeRef.current = Boolean(gate?.ready);
    });
  }, [navigate, isTutor]);

  const sharedSubjects = useMemo(() => {
    const fromCatalog = catalog.flatMap((level) => level.subjects || []);
    return mergeSubjects(allSubjects.length ? allSubjects : fromCatalog);
  }, [allSubjects, catalog]);
  const levels = useMemo(
    () => [{ educationLevel: "Tiểu học" }, { educationLevel: "THCS" }, { educationLevel: "THPT" }],
    []
  );
  const subjectsForLevel = (lv) => {
    if (lv === "Tiểu học") {
      return sharedSubjects.filter((subject) => PRIMARY_KEYS.includes(subjectKey(subject.subjectName)));
    }
    return sharedSubjects.filter((subject) => subjectKey(subject.subjectName) !== "tieng viet");
  };
  const toggleLevel = (lv) => {
    setSelectedLevels((prev) => {
      if (prev.includes(lv)) {
        setPickedCombos([]);
        return [];
      }
      setPickedCombos((combos) => combos.filter((c) => c.gradeLevel === lv));
      return [lv];
    });
  };
  const toggleCombo = (subject, gradeLevel) => {
    setPickedCombos((prev) => {
      const exists = prev.some((c) => c.subjectId === subject.subjectId && c.gradeLevel === gradeLevel);
      if (exists) {
        return prev.filter((c) => !(c.subjectId === subject.subjectId && c.gradeLevel === gradeLevel));
      }
      return [...prev, { subjectId: subject.subjectId, gradeLevel, subjectName: subject.subjectName }];
    });
  };
  const agreeSubjects = async () => {
    setError("");
    setCommitting(true);
    try {
      if (selectedLevels.length === 0) {
        setError("Chọn ít nhất một cấp học trước.");
        return;
      }
      if (pickedCombos.length === 0) {
        setError("Chọn ít nhất một môn học ở cấp đã chọn.");
        return;
      }
      await commitTeachingSubjects(
        null,
        null,
        pickedCombos.map((c) => ({ subjectId: c.subjectId, gradeLevel: c.gradeLevel }))
      );
      setPickedCombos([]);
      await load();
    } catch (err) {
      const status = err.response?.status;
      setError(
        err.response?.data?.message
        || (status === 404
          ? "Backend chưa có bước khóa môn. Khởi động lại Backend để cập nhật."
          : "Không khóa được môn dạy.")
      );
    } finally {
      setCommitting(false);
    }
  };

  const startExam = async ({ testType, subjectId: sid, gradeLevel, educationLevel }) => {
    setError("");
    setSubmitting(true);
    submittedRef.current = false;
    try {
      const band = gradeLevel || bandOfLevel(educationLevel || selectedLevels[0]);
      if (testType === "Professional" || !testType) {
        await registerTutorTest({ subjectId: sid, gradeLevel: band });
      }
      const data = await getTutorTestQuestions(sid || 0, band, testType || "Professional");
      setSession(data);
      setAnswers({});
      setResult(null);
      setSubjectId(sid || 0);
    } catch (err) {
      const status = err.response?.status;
      setError(
        (testType || "").toLowerCase() === "ielts" && status === 403
          ? "Bài test IELTS cần backend mới. Dừng debug và bấm F5 trong Visual Studio."
          : (err.response?.data?.message || "Không thể bắt đầu bài kiểm tra.")
      );
    } finally {
      setSubmitting(false);
    }
  };

  const submitExam = async ({ auto = false, reason } = {}) => {
    if (!session?.questions?.length || submittedRef.current) return;
    submittedRef.current = true;
    setError("");
    setSubmitting(true);
    exitExamFullscreen();
    const closeReason = reason === "leave"
      ? "Rời bài"
      : reason === "disconnect"
        ? "Mất kết nối hoặc mất nguồn. Hệ thống đã nộp bài đã lưu."
        : auto
          ? "Hết giờ làm bài"
          : "Nộp bài";
    try {
      const data = await submitTutorTest(examPayload(session, answers, closeReason));
      localStorage.removeItem(EXAM_RUN_KEY);
      setResult({
        ...data,
        autoSubmitted: auto,
        leftEarly: reason === "leave",
        disconnect: reason === "disconnect",
      });
      setSession(null);
      await load();
      invalidateTutorGate();
      const gate = await loadTutorGate(true);
      if (data?.isPassed && gate?.ready && !readyBeforeRef.current) {
        window.location.assign("/tutor/dashboard?welcome=1");
        return;
      }
      readyBeforeRef.current = Boolean(gate?.ready);
    } catch (err) {
      submittedRef.current = false;
      setError(err.response?.data?.message || "Không thể nộp bài kiểm tra.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden pt-12 pb-8 px-6">
        <div
          className="absolute inset-0 -z-10"
          style={{
            background: "radial-gradient(60% 50% at 50% 0%, rgba(59,91,219,0.12), transparent)",
          }}
        />
        <div className="max-w-5xl mx-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 bg-brand-50 px-3 py-1.5 rounded-full mb-4">
            <Sparkles size={14} />
            Điều kiện giảng dạy
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900">
            Bài kiểm tra <span className="text-brand-600">gia sư</span>
          </h1>
          <p className="text-slate-500 mt-2 max-w-2xl">
            Chọn cấp học (Tiểu học, THCS hoặc THPT) và các môn muốn dạy. Bạn có thể chọn nhiều cấp và nhiều môn — hệ thống sẽ tạo bài test riêng cho từng tổ hợp (Môn · Cấp) đã chọn.
          </p>
          <div className="mt-6">
            <TutorSetupSteps
              passedTestCount={passedCount}
              allTestsPassed={allTestsPassed}
              identityCompleted={identityCompleted}
              current="tests"
            />
          </div>
        </div>
      </section>

      {welcome && <OfficialWelcome onDone={() => setWelcome(false)} />}

      <main className="max-w-5xl mx-auto px-6 pb-16">
        {error && (
          <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">
            {error}
          </div>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-24 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={20} /> Đang tải...
          </div>
        ) : session ? (
          <TakingView
            questions={session}
            answers={answers}
            setAnswers={setAnswers}
            submitting={submitting}
            onSubmit={() => submitExam({ auto: false })}
            onTimeout={() => submitExam({ auto: true })}
            onLeave={() => submitExam({ auto: true, reason: "leave" })}
            onDisconnect={(payload) => {
              localStorage.setItem(EXAM_RUN_KEY, JSON.stringify(payload));
              postExamKeepalive(payload);
            }}
          />
        ) : result ? (
          <ResultView
            result={result}
            onList={() => setResult(null)}
            onRetry={() => {
              const wait = retryLeft(result.retryAvailableAt);
              if (wait > 0) {
                setError(`Thi lại sau ${formatClock(wait)}.`);
                return;
              }
              startExam({
                testType: result.testType,
                subjectId: result.subjectId,
                gradeLevel: result.gradeLevel,
                educationLevel: result.educationLevel,
              });
            }}
          />
        ) : (
          <WizardView
            subjectsLocked={subjectsLocked}
            chosenSubjects={chosenSubjects}
            levels={levels}
            selectedLevels={selectedLevels}
            toggleLevel={toggleLevel}
            subjectsForLevel={subjectsForLevel}
            pickedCombos={pickedCombos}
            toggleCombo={toggleCombo}
            committing={committing}
            onAgree={agreeSubjects}
            submitting={submitting}
            startExam={startExam}
            common={common}
            history={history}
          />
        )}
      </main>
    </div>
  );
}

function TakingView({ questions, answers, setAnswers, submitting, onSubmit, onTimeout, onLeave, onDisconnect }) {
  const list = questions.questions || [];
  const roomRef = useRef(null);
  const finishingRef = useRef(false);
  const warnedRef = useRef(false);
  const lastWarnAt = useRef(0);
  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;
  const onDisconnectRef = useRef(onDisconnect);
  onDisconnectRef.current = onDisconnect;
  const answersRef = useRef(answers);
  answersRef.current = answers;
  const [locked, setLocked] = useState(false);
  const [leaveAsk, setLeaveAsk] = useState(false);
  const [warnings, setWarnings] = useState(0);
  const [lockError, setLockError] = useState("");
  const [left, setLeft] = useState(() => {
    const ends = new Date(questions.endsAt).getTime();
    if (Number.isFinite(ends)) return Math.max(0, Math.floor((ends - Date.now()) / 1000));
    return (questions.durationMinutes || 25) * 60;
  });
  const timedOut = useRef(false);
  const timeoutRef = useRef(onTimeout);
  timeoutRef.current = onTimeout;

  useEffect(() => {
    if (submitting) finishingRef.current = true;
  }, [submitting]);

  useEffect(() => {
    if (!locked) return undefined;
    const departed = () => {
      if (finishingRef.current) return;
      const now = Date.now();
      if (warnedRef.current && now - lastWarnAt.current > 800) {
        finishingRef.current = true;
        setLeaveAsk(false);
        onLeaveRef.current();
        return;
      }
      if (!warnedRef.current) {
        warnedRef.current = true;
        lastWarnAt.current = now;
        setWarnings(1);
        setLeaveAsk(true);
      }
    };
    const onFullscreen = () => {
      if (!fullscreenNode()) departed();
    };
    const onVisible = () => {
      if (document.hidden) departed();
    };
    const onKey = (event) => {
      if (event.key !== "Escape" && event.key !== "F11") return;
      event.preventDefault();
      event.stopPropagation();
      departed();
    };
    const onUnload = (event) => {
      if (finishingRef.current) return;
      event.preventDefault();
      event.returnValue = "Nếu thoát, bài làm sẽ bị nộp ngay.";
    };
    const onPageHide = () => {
      if (finishingRef.current) return;
      const payload = examPayload(questions, answersRef.current, "Mất kết nối hoặc mất nguồn. Hệ thống đã nộp bài đã lưu.");
      onDisconnectRef.current?.(payload);
    };
    window.history.pushState({ examLock: true }, "", window.location.href);
    const onBack = () => {
      window.history.pushState({ examLock: true }, "", window.location.href);
      departed();
    };
    document.addEventListener("fullscreenchange", onFullscreen);
    document.addEventListener("webkitfullscreenchange", onFullscreen);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("beforeunload", onUnload);
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("popstate", onBack);
    return () => {
      document.removeEventListener("fullscreenchange", onFullscreen);
      document.removeEventListener("webkitfullscreenchange", onFullscreen);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("beforeunload", onUnload);
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("popstate", onBack);
    };
  }, [locked]);

  const enterLock = async () => {
    setLockError("");
    try {
      await requestExamFullscreen(roomRef.current);
      setLocked(true);
    } catch (err) {
      setLockError(err?.message || "Hãy cho phép toàn màn hình rồi bấm lại.");
    }
  };

  const stayInExam = async () => {
    lastWarnAt.current = Date.now();
    setLockError("");
    try {
      await requestExamFullscreen(roomRef.current);
      setLeaveAsk(false);
      setLocked(true);
    } catch {
      setLeaveAsk(true);
      setLockError("Chưa vào lại được toàn màn hình. Bài vẫn đang mở.");
    }
  };

  const quitExam = () => {
    finishingRef.current = true;
    setLeaveAsk(false);
    onLeave();
  };

  useEffect(() => {
    if (!locked || !questions.runId) return undefined;
    const send = () => {
      const payload = examPayload(questions, answersRef.current, "");
      localStorage.setItem(EXAM_RUN_KEY, JSON.stringify(payload));
      heartbeatTutorTest(payload).catch(() => {});
    };
    send();
    const id = setInterval(send, 8000);
    return () => clearInterval(id);
  }, [locked, questions]);

  useEffect(() => {
    const ends = new Date(questions.endsAt).getTime();
    const tick = () => {
      const remain = Number.isFinite(ends)
        ? Math.max(0, Math.floor((ends - Date.now()) / 1000))
        : 0;
      setLeft(remain);
      if (remain <= 0 && !timedOut.current) {
        timedOut.current = true;
        finishingRef.current = true;
        timeoutRef.current();
      }
    };
    tick();
    const id = setInterval(tick, 250);
    return () => clearInterval(id);
  }, [questions.endsAt]);

  const urgent = left <= 60;

  return (
    <div ref={roomRef} className={locked ? "fixed inset-0 z-[80] overflow-y-auto bg-[#F4F7FB] p-4 sm:p-8" : ""}>
    {!locked ? (
      <div className="mx-auto max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-lg">
        <div className="mb-4 flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
            <ShieldCheck size={18} />
          </span>
          <div>
            <p className="font-semibold text-slate-900">{questions.title || questions.subjectName}</p>
            <p className="text-xs text-slate-500">Còn {formatClock(left)} · bài bắt đầu khi vào toàn màn hình</p>
          </div>
        </div>
        <h2 className="text-lg font-bold text-slate-900">Quy trình làm bài</h2>
        <ul className="mt-3 space-y-2 text-sm leading-relaxed text-slate-600">
          <li>Bài test mở toàn màn hình trong suốt thời gian làm.</li>
          <li>Không chuyển tab, không bấm Esc hoặc F11 để thoát.</li>
          <li>Nếu thoát, hệ thống hỏi một câu: thoát thì bài làm bị nộp ngay, câu chưa chọn tính sai.</li>
          <li>Rời bài lần thứ hai thì bài được nộp luôn, không hỏi lại.</li>
        </ul>
        {lockError && <p className="mt-3 text-sm text-red-600">{lockError}</p>}
        <button
          type="button"
          onClick={enterLock}
          className="mt-5 inline-flex h-11 items-center gap-2 rounded-lg bg-brand-600 px-5 text-sm font-semibold text-white"
        >
          <Play size={16} /> Vào làm bài toàn màn hình
        </button>
      </div>
    ) : (
    <div className="bg-white rounded-2xl shadow-lg border border-slate-100 overflow-hidden">
      <div className="sticky top-0 z-10 bg-white/95 backdrop-blur border-b border-slate-100">
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
              <BookOpen size={18} />
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900 truncate">
                {questions.title || questions.subjectName}
                {questions.gradeLevel && questions.testType === "Professional" ? ` · ${questions.gradeLevel}` : ""}
              </p>
              <p className="text-xs text-slate-500">
                {list.length} câu · đạt từ {questions.passThreshold}% · nộp sớm vẫn chấm
                {warnings > 0 ? " · Đã rời bài 1 lần. Lần sau sẽ bị nộp ngay." : " · Đang khóa toàn màn hình"}
              </p>
            </div>
          </div>
          <div
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 font-mono text-lg font-bold tabular-nums ${
              urgent ? "bg-red-50 text-red-600" : "bg-slate-900 text-white"
            }`}
          >
            <Clock size={18} />
            {formatClock(left)}
          </div>
        </div>
        <div className="h-1 bg-slate-100">
          <div
            className={`h-full ${urgent ? "bg-red-500" : "bg-brand-600"}`}
            style={{
              width: `${Math.min(100, (left / ((questions.durationMinutes || 25) * 60)) * 100)}%`,
            }}
          />
        </div>
      </div>
      <div className="px-6 py-6 space-y-5">
        {list.map((q, index) => (
          <div key={q.questionId} className="rounded-xl border border-slate-100 bg-slate-50/60 p-5">
            <p className="text-sm font-medium text-slate-900 mb-4">
              <span className="text-brand-600 mr-2">Câu {index + 1}.</span>
              {q.content}
            </p>
            <div className="grid sm:grid-cols-2 gap-3">
              {[q.optionA, q.optionB, q.optionC, q.optionD].map((option, i) => {
                const letter = OPTION_LABELS[i];
                const selected = answers[q.questionId] === letter;
                return (
                  <button
                    key={letter}
                    type="button"
                    disabled={submitting}
                    onClick={() => setAnswers((prev) => ({ ...prev, [q.questionId]: letter }))}
                    className={`flex items-start gap-3 text-left rounded-lg border px-4 py-3 text-sm transition-colors ${
                      selected
                        ? "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-slate-200 bg-white text-slate-600 hover:border-brand-300"
                    }`}
                  >
                    <span
                      className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                        selected ? "bg-brand-600 text-white" : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {letter}
                    </span>
                    <span className="pt-0.5">{option}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ))}
        <div className="flex items-center justify-between pt-2 pb-4">
          <p className="text-sm text-slate-500">
            Đã trả lời {Object.keys(answers).length}/{list.length} câu
            {Object.keys(answers).length < list.length ? " · câu trống tính sai" : ""}
          </p>
          <button
            type="button"
            disabled={submitting}
            onClick={() => {
              finishingRef.current = true;
              onSubmit();
            }}
            className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-60 text-white font-medium rounded-lg px-6 py-2.5"
          >
            {submitting ? <Loader2 className="animate-spin" size={18} /> : <ArrowRight size={18} />}
            Nộp bài
          </button>
        </div>
      </div>
    </div>
    )}
    {leaveAsk && (
      <div className="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/60 px-4">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
          <h2 className="text-lg font-bold text-slate-900">Bạn đang thoát bài test</h2>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Nếu thoát, bài làm sẽ bị nộp ngay. Câu chưa chọn được tính là sai. Bạn có chắc muốn thoát không?
          </p>
          {lockError && <p className="mt-2 text-sm text-red-600">{lockError}</p>}
          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={stayInExam}
              className="h-10 rounded-lg bg-brand-600 px-4 text-sm font-semibold text-white"
            >
              Ở lại làm bài
            </button>
            <button
              type="button"
              onClick={quitExam}
              className="h-10 rounded-lg border border-red-200 px-4 text-sm font-semibold text-red-600"
            >
              Thoát và nộp bài
            </button>
          </div>
        </div>
      </div>
    )}
    </div>
  );
}

function OfficialWelcome({ onDone }) {
  const doneRef = useRef(onDone);
  doneRef.current = onDone;
  const [leaving, setLeaving] = useState(false);

  useEffect(() => {
    const fade = setTimeout(() => setLeaving(true), 9400);
    const done = setTimeout(() => doneRef.current(), 10000);
    return () => {
      clearTimeout(fade);
      clearTimeout(done);
    };
  }, []);

  return (
    <div
      className={`fixed inset-0 z-[120] flex items-center justify-center px-6 transition-opacity duration-500 ${
        leaving ? "opacity-0" : "opacity-100"
      }`}
    >
      <div className="absolute inset-0 bg-slate-900/40" />
      <div className="relative w-full max-w-md rounded-3xl bg-white px-8 py-10 text-center shadow-pop animate-scale-in">
        <span className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600">
          <CheckCircle2 size={28} />
        </span>
        <p className="text-xs font-semibold uppercase tracking-wide text-emerald-600">Xin chào gia sư</p>
        <h2 className="mt-2 text-2xl font-bold text-slate-900">Chúc mừng bạn đã trở thành gia sư chính thức</h2>
        <p className="mt-3 text-sm leading-relaxed text-slate-500">
          Hồ sơ đã đủ điều kiện. Bạn có thể nhận lớp, chào thầu và mở lịch dạy.
        </p>
      </div>
    </div>
  );
}

function ResultView({ result, onList, onRetry }) {
  const [wait, setWait] = useState(() => retryLeft(result.retryAvailableAt));
  useEffect(() => {
    if (result.isPassed) return undefined;
    const id = setInterval(() => setWait(retryLeft(result.retryAvailableAt)), 500);
    return () => clearInterval(id);
  }, [result]);

  return (
    <div className="bg-white rounded-2xl shadow-lg border border-slate-100 px-6 py-10 text-center">
      {result.isPassed ? (
        <CheckCircle2 size={48} className="mx-auto mb-3 text-emerald-600" />
      ) : (
        <XCircle size={48} className="mx-auto mb-3 text-red-500" />
      )}
      <h2 className="text-xl font-bold text-slate-900">
        {result.subjectName}
        {result.gradeLevel && result.testType === "Professional" ? ` · ${result.gradeLevel}` : ""}
      </h2>
      <p className={`text-sm font-semibold mt-1 ${result.isPassed ? "text-emerald-600" : "text-red-500"}`}>
        {result.disconnect
          ? "Mất kết nối hoặc mất nguồn — hệ thống đã nộp bài đã lưu. "
          : result.leftEarly
            ? "Bạn đã rời bài — hệ thống đã nộp bài. "
            : result.autoSubmitted
              ? "Hết giờ — đã tự nộp. "
              : ""}
        {result.isPassed ? "Đạt bài kiểm tra" : "Chưa đạt"}
      </p>
      <div className="mx-auto max-w-xs rounded-xl border border-slate-100 bg-slate-50 p-4 mt-5 mb-6">
        <p className="text-3xl font-bold text-slate-900">{result.scorePercent}%</p>
        <p className="text-xs text-slate-500 mt-1">
          Đúng {result.correctCount}/{result.totalQuestions} câu · ngưỡng {result.passThreshold}%
        </p>
      </div>
      {!result.isPassed && wait > 0 && (
        <p className="text-sm text-amber-700 bg-amber-50 border border-amber-100 rounded-lg px-3 py-2 mb-4 inline-block">
          Lần này chờ {Math.min(24, Math.max(1, result.attemptNumber || 1))} giờ · còn {formatClock(wait)}
        </p>
      )}
      <div className="flex flex-wrap items-center justify-center gap-3">
        <button type="button" onClick={onList} className="text-sm font-medium text-brand-600 hover:underline">
          ← Về danh sách bài
        </button>
        {result.isPassed ? (
          <Link
            to="/tutor"
            className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg px-5 py-2.5"
          >
            Tiếp tục hồ sơ dạy
          </Link>
        ) : (
          <button
            type="button"
            disabled={wait > 0}
            onClick={onRetry}
            className="inline-flex items-center gap-2 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg px-5 py-2.5"
          >
            <RotateCcw size={16} /> {wait > 0 ? `Thi lại (${formatClock(wait)})` : "Thi lại"}
          </button>
        )}
      </div>
    </div>
  );
}

function statusFromHistory(subject, history) {
  const band = subject.gradeLevel || bandOfLevel(subject.educationLevel);
  const rows = (history || []).filter((item) => {
    if (item.subjectId !== subject.subjectId) return false;
    if (!item.gradeLevel) return true;
    return item.gradeLevel === band || bandOfLevel(item.gradeLevel) === band;
  });
  const passed = rows.find((item) => item.isPassed);
  if (passed) {
    return {
      status: "Đạt",
      grade: { latestScorePercent: passed.scorePercent, retryAvailableAt: null },
    };
  }
  const failed = rows.find((item) => item.isPassed === false);
  if (failed) {
    return {
      status: "Không đạt",
      grade: { latestScorePercent: failed.scorePercent, retryAvailableAt: failed.retryAvailableAt },
    };
  }
  return { status: "Chưa làm", grade: null };
}

function WizardView({
  subjectsLocked,
  chosenSubjects,
  levels,
  selectedLevels,
  toggleLevel,
  subjectsForLevel,
  pickedCombos,
  toggleCombo,
  committing,
  onAgree,
  submitting,
  startExam,
  common,
  history,
}) {
  const [, setClock] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setClock((n) => n + 1), 1000);
    return () => clearInterval(id);
  }, []);

  const tests = subjectsLocked
    ? chosenSubjects.map((chosen) => ({
        ...chosen,
        educationLevel: chosen.gradeLevel || chosen.educationLevel,
      }))
    : [];
  const passedLockedCount = tests.filter((t) => statusFromHistory(t, history).status === "Đạt").length;

  return (
    <div className="space-y-6">
      {!subjectsLocked ? (
        <>
          <div className="bg-white rounded-2xl border border-slate-100 p-6">
            <h2 className="text-sm font-bold text-slate-800 mb-1">1. Chọn cấp học</h2>
            <p className="text-xs text-slate-500 mb-3">
              Chọn 1 cấp học: Tiểu học, THCS hoặc THPT. Tiểu học chỉ có Toán và Tiếng Việt.
            </p>
            <div className="flex flex-wrap gap-3">
              {levels.map((lv) => {
                const active = selectedLevels.includes(lv.educationLevel);
                return (
                  <button
                    key={lv.educationLevel}
                    type="button"
                    onClick={() => toggleLevel(lv.educationLevel)}
                    className={`rounded-xl border px-5 py-3 text-sm font-medium transition-colors ${
                      active
                        ? "border-brand-500 bg-brand-50 text-brand-700"
                        : "border-slate-200 text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {levelLabel(lv.educationLevel)}
                  </button>
                );
              })}
            </div>
          </div>
          {selectedLevels.length > 0 && (
            <div className="bg-white rounded-2xl border border-slate-100 p-6 space-y-5">
              <div>
                <h2 className="text-sm font-bold text-slate-800 mb-1">2. Chọn môn muốn dạy ở cấp đã chọn</h2>
                <p className="text-xs text-slate-500">
                  Có thể chọn nhiều môn trong cấp đang chọn. Mỗi môn tương ứng 1 bài test chuyên môn và bạn cần đạt tất cả để được duyệt giảng dạy.
                </p>
              </div>

              <div className="space-y-4">
                {selectedLevels.map((lv) => {
                  const list = subjectsForLevel(lv);
                  return (
                    <div key={lv} className="rounded-xl border border-slate-100 bg-slate-50/70 p-4 space-y-2.5">
                      <p className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                        Môn dạy ở {levelLabel(lv)}
                      </p>
                      {list.length === 0 ? (
                        <p className="text-sm text-slate-500">Cấp này chưa có môn có đề.</p>
                      ) : (
                        <div className="flex flex-wrap gap-2">
                          {list.map((subject) => {
                            const on = pickedCombos.some(
                              (c) => c.subjectId === subject.subjectId && c.gradeLevel === lv
                            );
                            return (
                              <button
                                key={`${lv}-${subject.subjectId}`}
                                type="button"
                                onClick={() => toggleCombo(subject, lv)}
                                className={`rounded-full border px-4 py-2 text-sm font-medium transition-colors ${
                                  on
                                    ? "border-brand-500 bg-brand-50 text-brand-700"
                                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                                }`}
                              >
                                {subject.subjectName}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {pickedCombos.length > 0 && (
                <div className="rounded-xl bg-brand-50/70 border border-brand-100 px-4 py-3 text-xs text-brand-800">
                  <span className="font-semibold">Đã chọn {pickedCombos.length} bài test: </span>
                  {pickedCombos.map((c) => `${c.subjectName} (${levelLabel(c.gradeLevel)})`).join(", ")}
                </div>
              )}

              <button
                type="button"
                disabled={committing || pickedCombos.length < 1}
                onClick={onAgree}
                className="h-10 px-5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium disabled:opacity-50"
              >
                {committing
                  ? "Đang lưu..."
                  : `Đồng ý và làm ${pickedCombos.length || 0} bài test`}
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100">
            <h2 className="text-sm font-bold text-slate-800">Bài test chuyên môn</h2>
            <p className="text-xs text-slate-500 mt-1">
              Tổ hợp đã chọn ({passedLockedCount}/{tests.length} bài đã đạt):{" "}
              {tests.map((s) => `${s.subjectName} (${levelLabel(s.educationLevel)})`).join(", ")}.
              {" "}Bạn cần đạt tất cả {tests.length} bài test chuyên môn để mở khóa giảng dạy.
            </p>
          </div>
          <div className="divide-y divide-slate-100">
            {tests.map((subj, idx) => {
              const info = statusFromHistory(subj, history);
              const wait = retryLeft(info.grade?.retryAvailableAt);
              const blocked = info.status === "Không đạt" && wait > 0;
              return (
                <div key={`${subj.subjectId}-${subj.gradeLevel || idx}`} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                  <div>
                    <p className="font-semibold text-slate-900">{subj.subjectName}</p>
                    <p className="text-xs text-slate-400">
                      {levelLabel(subj.educationLevel)} · 25 phút
                      {info.grade?.latestScorePercent != null ? ` · lần gần nhất ${info.grade.latestScorePercent}%` : ""}
                      {blocked ? ` · còn ${formatClock(wait)} mới được thi lại` : ""}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={info.status} />
                    <button
                      type="button"
                      disabled={submitting || blocked || info.status === "Đạt"}
                      onClick={() =>
                        startExam({
                          testType: "Professional",
                          subjectId: subj.subjectId,
                          gradeLevel: subj.gradeLevel || bandOfLevel(subj.educationLevel),
                          educationLevel: subj.educationLevel,
                        })
                      }
                      className="inline-flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg px-4 py-2"
                    >
                      <Play size={15} />
                      {info.status === "Đạt" ? "Đã đạt" : blocked ? `Thi lại ${formatClock(wait)}` : "Bắt đầu 25 phút"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(pickedCombos.some((c) => subjectKey(c.subjectName) === "ielts")
        || chosenSubjects.some((c) => subjectKey(c.subjectName) === "ielts")
        || common.some((item) => (item.testType || "").toLowerCase() === "ielts" && item.status && item.status !== "Chưa làm")) && (
      <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100">
          <h2 className="text-sm font-bold text-slate-800">Bài test IELTS</h2>
          <p className="text-xs text-slate-500">Bài riêng cho gia sư chọn dạy IELTS. 25 phút, đạt từ 70%.</p>
        </div>
        <div className="divide-y divide-slate-100">
          {(common.some((item) => (item.testType || "").toLowerCase() === "ielts")
            ? common.filter((item) => (item.testType || "").toLowerCase() === "ielts")
            : [{ testType: "IELTS", title: "Bài test IELTS", questionCount: 12, status: "Chưa làm" }]
          ).map((item) => {
            const wait = retryLeft(item.retryAvailableAt);
            const blocked = item.status === "Không đạt" && wait > 0;
            return (
              <div key={item.testType} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                <div>
                  <p className="font-semibold text-slate-900">{item.title || "Bài test IELTS"}</p>
                  <p className="text-xs text-slate-400">
                    {item.questionCount || 0} câu · 25 phút
                    {blocked ? ` · còn ${formatClock(wait)} mới được thi lại` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={item.status} />
                  <button
                    type="button"
                    disabled={submitting || blocked || item.status === "Đạt" || !item.questionCount}
                    onClick={() => startExam({ testType: "IELTS", subjectId: 0, gradeLevel: "IELTS" })}
                    className="inline-flex items-center gap-1.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg px-4 py-2"
                  >
                    <Play size={15} />
                    {item.status === "Đạt" ? "Đã đạt" : blocked ? `Thi lại ${formatClock(wait)}` : "Bắt đầu"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-100 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <ShieldCheck size={18} className="text-brand-600" />
          <div>
            <h2 className="text-sm font-bold text-slate-800">3. Bài an toàn và kỹ năng sư phạm</h2>
            <p className="text-xs text-slate-500">Làm sau bài chuyên môn. Mỗi bài 25 phút. Trượt lần đầu chờ 1 giờ, mỗi lần trượt thêm 1 giờ.</p>
          </div>
        </div>
        <div className="divide-y divide-slate-100">
          {(common.filter((item) => (item.testType || "").toLowerCase() !== "ielts").length
            ? common.filter((item) => (item.testType || "").toLowerCase() !== "ielts")
            : []
          ).map((item) => {
            const wait = retryLeft(item.retryAvailableAt);
            const blocked = item.status === "Không đạt" && wait > 0;
            return (
              <div key={item.testType} className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
                <div>
                  <p className="font-semibold text-slate-900">{item.title}</p>
                  <p className="text-xs text-slate-400">
                    {item.questionCount || 0} câu · 25 phút
                    {blocked ? ` · còn ${formatClock(wait)} mới được thi lại` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <StatusBadge status={item.status} />
                  <button
                    type="button"
                    disabled={submitting || blocked || !item.questionCount}
                    onClick={() => startExam({ testType: item.testType, subjectId: 0, gradeLevel: item.testType })}
                    className="inline-flex items-center gap-1.5 bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-sm font-medium rounded-lg px-4 py-2"
                  >
                    <Play size={15} />
                    {blocked ? `Thi lại ${formatClock(wait)}` : item.status === "Đạt" ? "Làm lại" : "Bắt đầu"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {history.length > 0 && (
        <div className="bg-white rounded-2xl border border-slate-100 p-6">
          <h2 className="text-sm font-bold text-slate-800 mb-3">Lịch sử làm bài</h2>
          <ul className="space-y-2">
            {history.slice(0, 10).map((h) => (
              <li key={h.attemptId} className="flex items-center justify-between text-sm">
                <span className="text-slate-700">
                  {h.subjectName}
                  {h.gradeLevel && h.testType !== "Safety" && h.testType !== "Pedagogy" ? ` · ${h.gradeLevel}` : ""}
                </span>
                <span className={h.isPassed ? "text-emerald-600 font-medium" : "text-red-500"}>
                  {h.scorePercent}% {h.isPassed ? "Đạt" : "Không đạt"}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
