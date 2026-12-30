import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { getUser, isLoggedIn } from "../auth";
import { adminApi } from "../api/admin";
import { getSubjects } from "../api/tutorSearch";
import AdminLayoutShell from "../components/admin/AdminLayoutShell";
import IdentityTab from "../components/admin/IdentityTab";
import OverviewTab from "../components/admin/OverviewTab";
import PayoutsTab from "../components/admin/PayoutsTab";
import QuestionsTab from "../components/admin/QuestionsTab";
import ReportsTab from "../components/admin/ReportsTab";
import RevenueTab from "../components/admin/RevenueTab";
import ReviewsTab from "../components/admin/ReviewsTab";
import SettingsTab from "../components/admin/SettingsTab";
import UsersTab from "../components/admin/UsersTab";
import { apiError, normalizePayouts } from "../components/admin/adminHelpers";
import { ANSWER_KEYS, EMPTY_QUESTION, isUrgentReason } from "../components/admin/adminLabels";
import { resolveAdminTab } from "../components/admin/adminNav";
import { mergeSettings, settingChanged } from "../components/admin/settingsCatalog";
import { useAdminRealtime } from "../components/admin/useAdminRealtime";
import { useAdminResource } from "../components/admin/useAdminResource";
import { useToast } from "../components/ui/ToastContext";
import { WITHDRAWAL_EVENT, upsertWithdrawal } from "../utils/withdrawal";

const POLL_MS = 60_000;
const NO_REVIEW_FILTER = { q: "", search: "", status: "all", rating: "all", tutor: "all", onlyReported: false };

const listOf = (value) => (Array.isArray(value) ? value : []);
const countOf = (rows, test) => (rows ? rows.filter(test).length : null);

/** Bộ điều phối trang Quản trị: giữ state, gọi API và nhận SignalR; giao diện nằm ở components/admin. */
export default function AdminDashboard() {
  const navigate = useNavigate();
  const toast = useToast();
  const [searchParams] = useSearchParams();
  const me = getUser();
  const isAdmin = isLoggedIn() && (me?.role || "").toLowerCase() === "admin";
  const tab = resolveAdminTab(searchParams.get("tab")).id;
  const on = (id) => isAdmin && tab === id;

  // Bộ lọc, trang và bản nháp nằm ở đây để chuyển tab không làm mất việc đang làm dở.
  const [pages, setPages] = useState({});
  const [idFilter, setIdFilter] = useState("pending");
  const [userFilters, setUserFilters] = useState({ q: "", role: "all", status: "all" });
  const [userQuery, setUserQuery] = useState("");
  const [reportFilter, setReportFilter] = useState("all");
  const [reviewFilters, setReviewFilters] = useState(NO_REVIEW_FILTER);
  const [reviewTutors, setReviewTutors] = useState([]);
  const [questionFilters, setQuestionFilters] = useState({ q: "", type: "all", subject: "all", status: "all" });
  const [questionDraft, setQuestionDraft] = useState(EMPTY_QUESTION);
  const [editId, setEditId] = useState(null);
  const [settingsDraft, setSettingsDraft] = useState({});
  const [payoutView, setPayoutView] = useState("withdrawals");
  const [bookingView, setBookingView] = useState("refunds");
  const [proofUrls, setProofUrls] = useState({});
  const [uploadingKey, setUploadingKey] = useState("");
  const [busyKey, setBusyKey] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (!isAdmin) navigate("/login");
  }, [isAdmin, navigate]);

  // ---- Dữ liệu của từng tab ----
  const metrics = useAdminResource("metrics", adminApi.metrics, on("overview"));
  const identity = useAdminResource("identity", async () => listOf(await adminApi.identity("")), on("identity"));
  const users = useAdminResource(`users:${userQuery}`, async () => listOf(await adminApi.users(userQuery)), on("users"));
  // API tài khoản không trả số lần cảnh cáo, nên lấy từ các báo cáo; chỉ xử lý báo cáo mới làm số này tăng.
  const allReports = useAdminResource("all-reports", async () => listOf(await adminApi.reports()), on("users"));
  const questions = useAdminResource("questions", async () => listOf(await adminApi.questions()), on("questions"));
  const subjects = useAdminResource("subjects", getSubjects, on("questions"));
  const settings = useAdminResource("settings", async () => listOf(await adminApi.settings()), on("settings"));
  const revenue = useAdminResource("revenue", adminApi.revenue, on("revenue"));
  // payOS có thể trả lời chậm nên số dư quỹ được tải riêng, không giữ cả trang chờ.
  const fund = useAdminResource("fund", adminApi.payoutBalance, on("payouts"));

  const reviewParams = {
    search: reviewFilters.search.trim() || undefined,
    status: reviewFilters.status !== "all" ? reviewFilters.status : undefined,
    onlyReported: reviewFilters.onlyReported ? true : undefined,
    tutorId: reviewFilters.tutor !== "all" ? Number(reviewFilters.tutor) : undefined,
  };
  const reviewKey = JSON.stringify(reviewParams);
  const loadReviews = async (params) => {
    const rows = listOf(await adminApi.reviews(params));
    setReviewTutors((prev) => {
      const byId = new Map(prev.map((t) => [t.id, t]));
      for (const r of rows) byId.set(r.tutorId, { id: r.tutorId, name: r.tutorName || `Gia sư #${r.tutorId}` });
      return [...byId.values()].sort((a, b) => a.name.localeCompare(b.name, "vi"));
    });
    return rows;
  };
  const reviews = useAdminResource(`reviews:${reviewKey}`, () => loadReviews(reviewParams), on("reviews"));
  const ratedReviews = useAdminResource(
    `reviews:${reviewKey}:${reviewFilters.rating}`,
    () => loadReviews({ ...reviewParams, rating: Number(reviewFilters.rating) }),
    on("reviews") && reviewFilters.rating !== "all",
  );

  // Năm nguồn này nuôi huy hiệu trên sidebar nên luôn được tải, dù đang ở tab nào.
  const pendingIdentity = useAdminResource("pending-identity", async () => listOf(await adminApi.identity("pending")), isAdmin);
  const reports = useAdminResource("reports", async () => listOf(await adminApi.reports("Pending")), isAdmin);
  const withdrawals = useAdminResource("withdrawals", async () => listOf(await adminApi.withdrawals()), isAdmin);
  const frozen = useAdminResource("frozen", async () => listOf(await adminApi.frozenCycles()), isAdmin);
  const payouts = useAdminResource("payouts", async () => normalizePayouts(await adminApi.payouts()), isAdmin);

  const warnings = useMemo(
    () => (allReports.data ? new Map(allReports.data.filter((r) => r.reportedEmail).map((r) => [r.reportedEmail, r.reportedWarningCount ?? 0])) : null),
    [allReports.data],
  );

  const pendingWithdrawals = withdrawals.data?.filter((w) => w.status === "Pending");
  const waiting = {
    identity: pendingIdentity.data ? pendingIdentity.data.length : null,
    reports: reports.data ? reports.data.length : null,
    urgentReports: countOf(reports.data, (r) => isUrgentReason(r.reason)) ?? 0,
    withdrawals: pendingWithdrawals ? pendingWithdrawals.length : null,
    withdrawalAmount: (pendingWithdrawals || []).reduce((sum, w) => sum + Number(w.amount || 0), 0),
    frozen: frozen.data ? frozen.data.length : null,
    bookingRefunds: countOf(payouts.data?.bookingRefunds, (r) => !r.adminConfirmedAt),
    sosRefunds: countOf(payouts.data?.sosRefunds, (r) => !r.refundConfirmedAt),
  };
  const payoutTasks = (waiting.withdrawals ?? 0) + (waiting.frozen ?? 0) + (waiting.bookingRefunds ?? 0) + (waiting.sosRefunds ?? 0);

  const badges = {};
  if (waiting.identity > 0) badges.identity = { count: waiting.identity, tone: "warning", label: "hồ sơ chờ duyệt" };
  if (waiting.reports > 0) badges.reports = { count: waiting.reports, tone: "danger", label: "báo cáo chờ xử lý" };
  if (payoutTasks > 0) badges.payouts = { count: payoutTasks, tone: "warning", label: "khoản chờ xử lý" };

  // ---- Tải lại ----
  const all = async (...jobs) => (await Promise.all(jobs)).every(Boolean);
  const reloadIdentity = () => all(pendingIdentity.reload(), tab === "identity" ? identity.reload() : true);
  const reloadModeration = () => all(reports.reload(), reloadIdentity());
  const reloadPayouts = () => all(withdrawals.reload(), frozen.reload(), payouts.reload(), tab === "payouts" ? fund.reload() : true);
  const reloadReviews = () => all(reviews.reload(), reviewFilters.rating !== "all" ? ratedReviews.reload() : true);
  const reloadTab = {
    overview: () => metrics.reload(),
    users: () => all(users.reload(), allReports.reload()),
    reviews: reloadReviews,
    questions: () => all(questions.reload(), subjects.reload()),
    revenue: () => revenue.reload(),
    settings: () => settings.reload(),
  };

  const refreshAll = async () => {
    setRefreshing(true);
    const ok = await all(reloadQueues(), reloadTab[tab] ? reloadTab[tab]() : true);
    setRefreshing(false);
    if (ok) toast.success("Đã cập nhật số liệu mới nhất.");
    else toast.error("Chưa tải lại được toàn bộ dữ liệu. Kiểm tra kết nối rồi thử lại.");
  };

  const reloadQueues = () => all(reloadModeration(), reloadPayouts());
  const pollModeration = useEffectEvent(() => reloadModeration());
  const onPushedNotification = useEffectEvent(() => reloadQueues());

  useEffect(() => {
    if (!isAdmin) return undefined;
    let timer = 0;
    // Hồ sơ CCCD và báo cáo mới không được đẩy qua SignalR nên phải hỏi định kỳ; tab trình duyệt bị ẩn thì thôi.
    const poll = setInterval(() => {
      if (document.visibilityState === "visible") pollModeration();
    }, POLL_MS);
    const onNotification = () => {
      clearTimeout(timer);
      timer = setTimeout(() => onPushedNotification(), 500);
    };
    window.addEventListener("notification-received", onNotification);
    return () => {
      clearInterval(poll);
      clearTimeout(timer);
      window.removeEventListener("notification-received", onNotification);
    };
  }, [isAdmin]);

  // ---- SignalR ----
  const settleTimer = useRef(0);
  useEffect(() => () => clearTimeout(settleTimer.current), []);
  const connectedOnce = useRef(false);

  const liveStatus = useAdminRealtime({
    enabled: isAdmin,
    eventName: WITHDRAWAL_EVENT,
    onEvent: (withdrawal) => {
      withdrawals.mutate((prev) => upsertWithdrawal(prev, withdrawal));
      // Một lần tải danh sách đang chạy dở có thể về sau sự kiện này và ghi đè bước cũ, nên tải lại khi đã yên.
      clearTimeout(settleTimer.current);
      settleTimer.current = setTimeout(() => {
        withdrawals.reload();
        if (tab === "payouts" && withdrawal.status !== "Disbursing") fund.reload();
      }, 800);
    },
    onConnected: () => {
      // Lần nối đầu tiên dữ liệu vừa được tải xong; chỉ các lần nối lại mới cần tải bù.
      if (connectedOnce.current) reloadQueues();
      connectedOnce.current = true;
    },
  });

  // ---- Gõ tìm tài khoản: chờ ngừng gõ rồi mới hỏi máy chủ ----
  useEffect(() => {
    const timer = setTimeout(() => setUserQuery(userFilters.q.trim()), 300);
    return () => clearTimeout(timer);
  }, [userFilters.q]);

  // ---- Đổi tab thì về đầu trang ----
  const shownTab = useRef(tab);
  useEffect(() => {
    if (shownTab.current === tab) return;
    shownTab.current = tab;
    window.scrollTo(0, 0);
  }, [tab]);

  const hasUnsavedSettings = (settings.data || []).some((item) => settingChanged(item, settingsDraft[item.key]));
  useEffect(() => {
    if (!hasUnsavedSettings) return undefined;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedSettings]);

  // ---- Thao tác ----
  /**
   * Chạy một thao tác rồi tải lại dữ liệu liên quan. Trả về true khi thao tác thành công.
   * Lỗi tải lại được báo riêng, để một khoản tiền đã chuyển không bị hiểu nhầm là thất bại.
   */
  const run = async (key, action, reload, { reloadOnError = false } = {}) => {
    setBusyKey(key);
    let done = false;
    try {
      const res = await action();
      done = true;
      toast.success(res?.message || "Đã lưu.");
    } catch (e) {
      toast.error(apiError(e, "Thao tác thất bại."), { duration: 8000 });
    }
    if (done || reloadOnError) {
      const fresh = await reload();
      if (done && !fresh) toast.info("Thao tác đã xong nhưng chưa tải lại được danh sách. Bấm Làm mới dữ liệu.", { duration: 8000 });
    }
    setBusyKey("");
    return done;
  };

  const setPage = (key, page) => setPages((prev) => ({ ...prev, [key]: page }));
  /** Đổi bộ lọc thì quay về trang 1 của danh sách đó. */
  const filterWith = (setter, pageKey) => (patch) => {
    setter((prev) => ({ ...prev, ...patch }));
    setPage(pageKey, 1);
  };
  const changeReviewFilters = filterWith(setReviewFilters, "reviews");

  const reviewIdentity = (doc, approve, reason) =>
    run(
      `identity-${approve ? "approve" : "reject"}-${doc.documentId}`,
      () => adminApi.reviewIdentity(doc.documentId, approve ? { approve: true } : { approve: false, reason }),
      reloadIdentity,
    );

  const banUser = (user, ban, reason) => run(`ban-${user.userId}`, () => adminApi.ban(user.userId, ban, reason), users.reload);

  const warnReported = (report) =>
    run(
      `report-warn-${report.reportId}`,
      () =>
        adminApi.resolveReport(report.reportId, {
          action: "Warn",
          note: report.entityType === "Review" ? "Cảnh cáo học viên viết đánh giá sai lệch" : `Cảnh cáo vi phạm theo báo cáo #${report.reportId}`,
        }),
      reports.reload,
    );

  const dismissReport = (report) =>
    run(
      `report-dismiss-${report.reportId}`,
      () => adminApi.resolveReport(report.reportId, { action: "Dismiss", note: "Bác bỏ - Bằng chứng chưa đủ căn cứ vi phạm" }),
      reports.reload,
    );

  const deleteReview = (review, reason) => run(`review-delete-${review.reviewId}`, () => adminApi.deleteReview(review.reviewId, reason), reloadReviews);
  const restoreReview = (review) => run(`review-restore-${review.reviewId}`, () => adminApi.restoreReview(review.reviewId), reloadReviews);

  const editQuestion = (question) => {
    setEditId(question.questionId);
    setQuestionDraft({
      testType: question.testType === "Pedagogical" ? "Safety" : question.testType,
      subjectId: question.subjectId || "",
      gradeLevel: question.gradeLevel || "",
      content: question.content || "",
      ...Object.fromEntries(ANSWER_KEYS.map((key) => [`option${key}`, question[`option${key}`] || ""])),
      correctAnswer: String(question.correctAnswer || "A").trim().toUpperCase(),
      difficulty: question.difficulty || "Medium",
      isActive: question.isActive,
    });
  };
  const resetQuestion = () => {
    setEditId(null);
    setQuestionDraft(EMPTY_QUESTION);
  };
  const saveQuestion = async () => {
    const body = { ...questionDraft, subjectId: questionDraft.subjectId ? Number(questionDraft.subjectId) : null };
    const saved = await run(
      "question-save",
      () => (editId === null ? adminApi.createQuestion(body) : adminApi.updateQuestion(editId, body)),
      questions.reload,
    );
    if (saved) resetQuestion();
    return saved;
  };
  const toggleQuestion = (question) => run(`question-toggle-${question.questionId}`, () => adminApi.toggleQuestion(question.questionId), questions.reload);

  const saveSettings = async () => {
    const body = mergeSettings(settings.data, settingsDraft);
    if (await run("settings-save", () => adminApi.saveSettings(body), settings.reload)) setSettingsDraft({});
  };

  const uploadProof = async (key, file) => {
    setUploadingKey(key);
    try {
      const res = await adminApi.uploadPayoutProof(file);
      if (res?.url) {
        setProofUrls((prev) => ({ ...prev, [key]: res.url }));
        toast.success(res.message || "Đã tải ảnh minh chứng chuyển khoản.");
      }
    } catch (e) {
      toast.error(apiError(e, "Không tải được ảnh minh chứng chuyển khoản."));
    } finally {
      setUploadingKey("");
    }
  };

  const reloadWithdrawals = () => all(withdrawals.reload(), fund.reload());
  // payOS từ chối thì lệnh rút cũng đổi trạng thái và lý do lỗi, nên luôn tải lại.
  const autoPay = (w) =>
    run(`withdraw-auto-${w.withdrawalId}`, () => adminApi.approveAutoWithdrawal(w.withdrawalId), reloadWithdrawals, { reloadOnError: true });
  const approveWithdrawal = (key, w, proofUrl) => run(key, () => adminApi.approveWithdrawal(w.withdrawalId, proofUrl), reloadWithdrawals);
  const rejectWithdrawal = (w, reason) =>
    run(`withdraw-reject-${w.withdrawalId}`, () => adminApi.rejectWithdrawal(w.withdrawalId, reason), reloadWithdrawals);
  const releaseCycle = (bookingId, reason) => run(`cycle-${bookingId}`, () => adminApi.releaseFrozenCycle(bookingId, reason), frozen.reload);
  const confirmBookingRefund = (key, row, proofUrl) => run(key, () => adminApi.confirmBookingRefund(row.refundId, proofUrl), payouts.reload);
  const confirmSosRefund = (key, row, proofUrl) => run(key, () => adminApi.confirmSosRefund(row.requestId, proofUrl), payouts.reload);

  if (!isAdmin) return null;

  return (
    <AdminLayoutShell activeId={tab} badges={badges} liveStatus={liveStatus} refreshing={refreshing} onRefresh={refreshAll}>
      {tab === "overview" && (
        <OverviewTab
          adminName={me?.fullName || "Quản trị viên"}
          queue={waiting}
          metrics={metrics}
          onOpenPayouts={(view) => {
            setPayoutView(view);
            if (view === "booking") setBookingView("refunds");
          }}
        />
      )}

      {tab === "identity" && (
        <IdentityTab
          identity={identity}
          filter={idFilter}
          onFilter={(value) => {
            setIdFilter(value);
            setPage("identity", 1);
          }}
          page={pages.identity || 1}
          onPage={(page) => setPage("identity", page)}
          busyKey={busyKey}
          onReview={reviewIdentity}
        />
      )}

      {tab === "users" && (
        <UsersTab
          users={users}
          warnings={warnings}
          meId={me?.userId}
          filters={userFilters}
          onFilters={filterWith(setUserFilters, "users")}
          page={pages.users || 1}
          onPage={(page) => setPage("users", page)}
          busyKey={busyKey}
          onBan={banUser}
        />
      )}

      {tab === "reports" && (
        <ReportsTab
          reports={reports}
          filter={reportFilter}
          onFilter={(value) => {
            setReportFilter(value);
            setPage("reports", 1);
          }}
          page={pages.reports || 1}
          onPage={(page) => setPage("reports", page)}
          busyKey={busyKey}
          onWarn={warnReported}
          onDismiss={dismissReport}
        />
      )}

      {tab === "reviews" && (
        <ReviewsTab
          base={reviews}
          rated={ratedReviews}
          tutors={reviewTutors}
          filters={reviewFilters}
          onFilters={changeReviewFilters}
          onSearch={(q) => changeReviewFilters({ q, search: q })}
          page={pages.reviews || 1}
          onPage={(page) => setPage("reviews", page)}
          busyKey={busyKey}
          onDelete={deleteReview}
          onRestore={restoreReview}
        />
      )}

      {tab === "questions" && (
        <QuestionsTab
          questions={questions}
          subjects={subjects.data || []}
          filters={questionFilters}
          onFilters={filterWith(setQuestionFilters, "questions")}
          draft={questionDraft}
          onDraft={setQuestionDraft}
          editId={editId}
          onEdit={editQuestion}
          onCancelEdit={resetQuestion}
          onSave={saveQuestion}
          onToggle={toggleQuestion}
          page={pages.questions || 1}
          onPage={(page) => setPage("questions", page)}
          busyKey={busyKey}
        />
      )}

      {tab === "revenue" && <RevenueTab revenue={revenue} page={pages.revenueTutors || 1} onPage={(page) => setPage("revenueTutors", page)} />}

      {tab === "payouts" && (
        <PayoutsTab
          payouts={payouts}
          withdrawals={withdrawals}
          frozen={frozen}
          fund={fund}
          waiting={waiting}
          view={payoutView}
          onView={setPayoutView}
          bookingView={bookingView}
          onBookingView={setBookingView}
          pages={pages}
          onPage={setPage}
          proofs={{ urls: proofUrls, uploadingKey, onUpload: uploadProof }}
          busyKey={busyKey}
          onAutoPay={autoPay}
          onApproveWithdrawal={approveWithdrawal}
          onRejectWithdrawal={rejectWithdrawal}
          onReleaseCycle={releaseCycle}
          onConfirmBookingRefund={confirmBookingRefund}
          onConfirmSosRefund={confirmSosRefund}
        />
      )}

      {tab === "settings" && <SettingsTab settings={settings} draft={settingsDraft} onDraft={setSettingsDraft} busyKey={busyKey} onSave={saveSettings} />}
    </AdminLayoutShell>
  );
}
