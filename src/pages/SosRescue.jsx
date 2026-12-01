import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { CheckCircle2, Clock, ExternalLink, QrCode, Radio, RefreshCw, ShieldCheck, Siren, Sparkles, X, Zap } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { getUser, isLoggedIn, loginPath } from "../auth";
import { getSubjects } from "../api/tutorSearch";
import { createAppHub } from "../api/hub";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref, formatVnd } from "../utils/format";
import {
  cancelSosRequest,
  checkSosRequestPayment,
  claimSosRequest,
  createSosRequest,
  getMySosRequests,
  getMySosSessions,
  getOpenSosRequests,
  getSosConfig,
} from "../api/sos";
import MathText from "../components/MathText";

function parseServerTime(value) {
  if (!value) return null;
  const text = String(value);
  const hasZone = /(?:[zZ]|[+-]\d{2}:\d{2})$/.test(text);
  const date = new Date(hasZone ? text : `${text}Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function isSessionActive(s) {
  if (!s || s.endedAt) return false;
  const end = parseServerTime(s.endsAt);
  return !end || end.getTime() > Date.now();
}

function statusLabel(r) {
  const status = r?.status;
  const pay = r?.paymentStatus;
  if (status === "AwaitingPayment") return "Chờ thanh toán để phát tín hiệu";
  if (status === "Open") return pay === "Paid" ? "Đã thanh toán · Đang chờ gia sư" : "Đang chờ gia sư";
  if (status === "Claimed") return "Gia sư đã nhận";
  if (status === "Expired") return pay === "Refunded" ? "Hết hạn · Đã hoàn phí 100%" : "Hết hạn";
  if (status === "Cancelled") return pay === "Refunded" ? "Đã hủy · Đã hoàn phí 100%" : "Đã hủy";
  return status;
}

export default function SosRescue() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const user = getUser();
  const isTutor = (user?.role || "").toLowerCase() === "tutor";
  const isLearner = ["student", "parent"].includes((user?.role || "").toLowerCase());

  const [config, setConfig] = useState({ feeAmount: 25000, durationMinutes: 15 });
  const [subjects, setSubjects] = useState([]);
  const [mine, setMine] = useState([]);
  const [open, setOpen] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [saving, setSaving] = useState(false);
  const [claimingId, setClaimingId] = useState(null);
  const [form, setForm] = useState({ subjectId: "", questionNote: "", image: null });
  const [payingRequest, setPayingRequest] = useState(null);
  const [checkingPay, setCheckingPay] = useState(false);
  const [payNotice, setPayNotice] = useState("");
  const [busyCancelId, setBusyCancelId] = useState(null);

  const preview = useMemo(() => (form.image ? URL.createObjectURL(form.image) : ""), [form.image]);
  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const hubRef = useRef(null);
  const fileRef = useRef(null);
  const payingRef = useRef(null);

  useEffect(() => {
    payingRef.current = payingRequest;
  }, [payingRequest]);

  const loadStudent = useCallback(async () => {
    const [data, ses] = await Promise.all([
      getMySosRequests(),
      getMySosSessions().catch(() => []),
    ]);
    const list = Array.isArray(data) ? data : [];
    setMine(list);
    setSessions(Array.isArray(ses) ? ses : []);
    return list;
  }, []);

  const loadTutor = useCallback(async () => {
    const [list, ses] = await Promise.all([
      getOpenSosRequests(),
      getMySosSessions().catch(() => []),
    ]);
    setOpen(Array.isArray(list) ? list : []);
    setSessions(Array.isArray(ses) ? ses : []);
    window.dispatchEvent(new Event("sos-updated"));
  }, []);

  const handlePaidSuccess = useCallback(
    async (updated) => {
      setPayingRequest(null);
      setPayNotice("");
      setError("");
      if (updated?.status === "Claimed" && updated?.sessionId) {
        navigate(`/sos/session/${updated.sessionId}`);
        return;
      }
      setInfo("Thanh toán thành công! Tín hiệu SOS đã được phát tới gia sư đúng môn. Đang chờ gia sư nhận ca.");
      await loadStudent().catch(() => {});
    },
    [loadStudent, navigate]
  );

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate(loginPath("/sos"));
      return;
    }
    getSosConfig().then(setConfig).catch(() => {});
    getSubjects().then(setSubjects).catch(() => setSubjects([]));
    if (isLearner) loadStudent().catch(() => setError("Không tải được yêu cầu SOS."));
    if (isTutor) loadTutor().catch(() => setError("Chỉ gia sư đã xác thực và đang hoạt động mới nhận được SOS."));

    const hub = createAppHub();
    hubRef.current = hub;
    const refreshTutor = () => {
      if (isTutor) loadTutor().catch(() => {});
    };
    hub.on("SosRequestCreated", refreshTutor);
    hub.on("SosRequestClaimedByOther", refreshTutor);
    hub.on("SosRequestExpired", (payload) => {
      refreshTutor();
      if (isLearner) {
        if (payingRef.current && Number(payload?.requestId) === Number(payingRef.current.requestId)) {
          setPayingRequest(null);
        }
        loadStudent().catch(() => {});
      }
    });
    hub.on("SosPaymentSucceeded", (payload) => {
      if (!isLearner) return;
      if (!payingRef.current || Number(payingRef.current.requestId) === Number(payload?.requestId)) {
        handlePaidSuccess(payload);
      } else {
        loadStudent().catch(() => {});
      }
    });
    hub.on("SosRequestClaimed", (payload) => {
      if (payload?.sessionId) navigate(`/sos/session/${payload.sessionId}`);
    });
    hub.on("SosSessionStarted", (payload) => {
      if (payload?.sessionId) navigate(`/sos/session/${payload.sessionId}`);
    });
    hub.start().catch(() => {});
    return () => {
      hub.stop();
    };
  }, [navigate, isLearner, isTutor, loadStudent, loadTutor, handlePaidSuccess]);

  useEffect(() => {
    if (!isLoggedIn() || !isLearner) return;
    const reqIdParam = Number(searchParams.get("requestId") || 0);
    if (reqIdParam <= 0) return;

    checkSosRequestPayment(reqIdParam)
      .then((res) => {
        if (res?.paymentStatus === "Paid" || res?.status === "Open" || res?.status === "Claimed") {
          handlePaidSuccess(res);
        } else if (res?.status === "AwaitingPayment") {
          setPayingRequest(res);
        }
        setSearchParams({}, { replace: true });
      })
      .catch(() => {});
  }, [isLearner, searchParams, setSearchParams, handlePaidSuccess]);

  useEffect(() => {
    if (!payingRequest?.requestId || !isLearner) return;
    const timer = setInterval(async () => {
      try {
        const res = await checkSosRequestPayment(payingRequest.requestId);
        if (res?.paymentStatus === "Paid" || res?.status === "Open" || res?.status === "Claimed") {
          await handlePaidSuccess(res);
        } else if (res?.status === "Expired" || res?.status === "Cancelled") {
          setPayingRequest(null);
          setError("Yêu cầu SOS này đã hết hạn hoặc bị hủy.");
          await loadStudent().catch(() => {});
        }
      } catch {
        /* ignore */
      }
    }, 3000);
    return () => clearInterval(timer);
  }, [payingRequest?.requestId, isLearner, handlePaidSuccess, loadStudent]);

  const onCreate = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    setPayNotice("");
    if (!form.subjectId || !form.image) {
      setError("Chọn môn và chụp/tải ảnh bài tập.");
      return;
    }
    setSaving(true);
    try {
      const created = await createSosRequest({
        subjectId: Number(form.subjectId),
        questionNote: form.questionNote,
        image: form.image,
      });
      setForm({ subjectId: form.subjectId, questionNote: "", image: null });
      if (fileRef.current) fileRef.current.value = "";
      await loadStudent();

      if (created?.status === "AwaitingPayment") {
        setPayingRequest(created);
        setInfo("Vui lòng hoàn tất thanh toán phí SOS để hệ thống phát tín hiệu tới gia sư.");
      } else {
        setInfo("Đã phát SOS tới gia sư đúng môn này. Gia sư môn khác không nhận tín hiệu.");
      }
    } catch (err) {
      setError(err.response?.data?.message || "Không gửi được SOS.");
    } finally {
      setSaving(false);
    }
  };

  const onCheckPayment = async () => {
    if (!payingRequest?.requestId || checkingPay) return;
    setCheckingPay(true);
    setPayNotice("");
    try {
      const res = await checkSosRequestPayment(payingRequest.requestId);
      if (res?.paymentStatus === "Paid" || res?.status === "Open" || res?.status === "Claimed") {
        await handlePaidSuccess(res);
      } else {
        setPayNotice("Hệ thống chưa ghi nhận giao dịch thành công. Nếu bạn vừa chuyển khoản, hãy chờ 3–5 giây và thử lại.");
      }
    } catch (err) {
      setPayNotice(err.response?.data?.message || "Không kiểm tra được trạng thái thanh toán.");
    } finally {
      setCheckingPay(false);
    }
  };

  const onCancelRequest = async (requestId) => {
    if (!requestId || busyCancelId) return;
    setBusyCancelId(requestId);
    setError("");
    try {
      const res = await cancelSosRequest(requestId);
      if (payingRequest?.requestId === requestId) {
        setPayingRequest(null);
      }
      setInfo(
        res?.paymentStatus === "Refunded"
          ? "Đã hủy yêu cầu SOS và ghi nhận hoàn phí 100%."
          : "Đã hủy yêu cầu SOS."
      );
      await loadStudent();
    } catch (err) {
      setError(err.response?.data?.message || "Không thể hủy yêu cầu SOS.");
    } finally {
      setBusyCancelId(null);
    }
  };

  const onClaim = async (requestId) => {
    if (claimingId) return;
    setClaimingId(requestId);
    setError("");
    try {
      const res = await claimSosRequest(requestId);
      if (res?.sessionId) navigate(`/sos/session/${res.sessionId}`);
      else await loadTutor();
    } catch (err) {
      setError(err.response?.data?.message || err.response?.data?.title || "Không nhận được đơn. Hãy thử lại.");
      loadTutor().catch(() => {});
    } finally {
      setClaimingId(null);
    }
  };

  const activeSessions = useMemo(() => sessions.filter(isSessionActive), [sessions]);
  const qrValue = payingRequest?.qrCode || payingRequest?.paymentUrl || "";

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden bg-gradient-to-br from-[#4C0519] via-[#0F294A] to-[#0D5C63] px-6 pb-14 pt-10 text-white">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-rose-400/20 blur-3xl" />
        <div className="relative z-10 mx-auto max-w-5xl">
          <span className="inline-flex items-center gap-1.5 text-xs font-semibold bg-white/10 px-3 py-1.5 rounded-full mb-4">
            <Siren size={14} />
            Hỗ trợ tức thì 15 phút
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold">Cứu viện bài tập 15 phút</h1>
          <p className="text-white/75 mt-3 max-w-2xl text-sm leading-relaxed">
            11 giờ đêm kẹt một câu? Chụp ảnh bài, bấm SOS. Chỉ gia sư đang dạy đúng môn đó nhận thông báo.
            Hết 15 phút, học sinh đánh giá gia sư.
          </p>
          <div className="flex flex-wrap gap-4 mt-6 text-sm">
            <span className="inline-flex items-center gap-1.5 bg-white/10 rounded-full px-3 py-1.5">
              <Zap size={14} /> Phí {formatVnd(config.feeAmount)}
            </span>
            <span className="inline-flex items-center gap-1.5 bg-white/10 rounded-full px-3 py-1.5">
              <Clock size={14} /> {config.durationMinutes} phút
            </span>
            <span className="inline-flex items-center gap-1.5 bg-white/10 rounded-full px-3 py-1.5">
              <Radio size={14} /> Kết nối trực tiếp
            </span>
          </div>
        </div>
      </section>

      <main className="max-w-5xl mx-auto px-6 mt-8 pb-16 space-y-6">
        {error && (
          <div className="rounded-xl bg-red-50 border border-red-100 text-red-700 text-sm px-4 py-3">{error}</div>
        )}
        {info && (
          <div className="rounded-xl bg-verified-50 border border-verified-100 text-verified-700 text-sm px-4 py-3">
            {info}
          </div>
        )}

        {activeSessions.length > 0 && (
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50/90 p-4 shadow-sm space-y-2">
            <p className="text-xs font-bold uppercase tracking-wide text-emerald-700 flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
              Phiên SOS đang diễn ra (chưa kết thúc)
            </p>
            <div className="space-y-2">
              {activeSessions.map((s) => (
                <div
                  key={s.sessionId}
                  className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-white border border-emerald-100 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-slate-900">
                      {s.subjectName || "SOS"} · Với {isTutor ? s.studentName || "Học sinh" : s.tutorName || "Gia sư"}
                    </p>
                    <p className="text-xs text-slate-500">
                      {s.questionNote || "Đang trong thời gian 15 phút cứu viện"}
                    </p>
                  </div>
                  <Link
                    to={`/sos/session/${s.sessionId}`}
                    className="inline-flex items-center justify-center h-9 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs"
                  >
                    Quay lại phòng SOS ngay →
                  </Link>
                </div>
              ))}
            </div>
          </div>
        )}

        {isLearner && (
          <div className="grid lg:grid-cols-[1.1fr_0.9fr] gap-6">
            <form onSubmit={onCreate} className="bg-white rounded-2xl shadow-lg border border-slate-100 p-6 space-y-4">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <Sparkles size={16} className="text-rose-500" /> Gửi SOS
              </h2>
              <label className="block text-sm">
                <span className="text-slate-600">Môn học</span>
                <select
                  required
                  value={form.subjectId}
                  onChange={(e) => setForm((f) => ({ ...f, subjectId: e.target.value }))}
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                >
                  <option value="">Chọn môn</option>
                  {subjects.map((s) => (
                    <option key={s.subjectId || s.id} value={s.subjectId || s.id}>
                      {s.subjectName || s.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="block text-sm">
                <span className="text-slate-600">Ảnh đề bài</span>
                <input
                  ref={fileRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  required={!form.image}
                  onChange={(e) => setForm((f) => ({ ...f, image: e.target.files?.[0] || null }))}
                  className="sr-only"
                />
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="mt-1 flex w-full items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 text-left text-sm text-slate-700 hover:border-rose-200 hover:bg-rose-50"
                >
                  <span className="font-medium text-slate-900">Chọn ảnh</span>
                  <span className="truncate text-slate-500">{form.image?.name || "Chưa chọn tệp"}</span>
                </button>
              </div>
              {preview && <img src={preview} alt="" className="max-h-48 rounded-xl object-cover" />}
              <label className="block text-sm">
                <span className="text-slate-600">Ghi chú (không bắt buộc)</span>
                <textarea
                  rows={3}
                  value={form.questionNote}
                  onChange={(e) => setForm((f) => ({ ...f, questionNote: e.target.value }))}
                  placeholder="Mình kẹt bước này... Mô tả thêm yêu cầu hoặc câu hỏi của bạn."
                  className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm"
                />
                {form.questionNote && (
                  <div className="mt-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                    <p className="mb-1 text-xs font-medium text-slate-500">Xem trước công thức</p>
                    <MathText text={form.questionNote} className="text-sm text-slate-800" />
                  </div>
                )}
              </label>
              <button
                type="submit"
                disabled={saving}
                className="w-full h-11 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold disabled:opacity-50"
              >
                {saving ? "Đang phát tín hiệu..." : `SOS Cứu viện · ${formatVnd(config.feeAmount)}`}
              </button>
            </form>

            <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-6">
              <h2 className="font-semibold text-slate-900 mb-4">Yêu cầu của bạn</h2>
              <div className="space-y-3">
                {mine.length === 0 && <p className="text-sm text-slate-500">Chưa có SOS nào.</p>}
                {mine.map((r) => {
                  const isPaid = r.paymentStatus === "Paid" || Number(r.feeAmount) <= 0;
                  return (
                    <div key={r.requestId} className="rounded-xl border border-slate-100 p-3 flex gap-3">
                      <img
                        src={fileHref(r.imageUrl, API_ORIGIN)}
                        alt=""
                        className="h-16 w-16 rounded-lg object-cover bg-slate-100 shrink-0"
                      />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-sm font-medium text-slate-900">{r.subjectName}</p>
                        <p className="text-xs text-slate-500">{statusLabel(r)} · {formatVnd(r.feeAmount)}</p>
                        <div className="flex flex-wrap items-center gap-2 pt-0.5">
                          {r.status === "AwaitingPayment" && (
                            <button
                              type="button"
                              onClick={() => {
                                setPayNotice("");
                                setPayingRequest(r);
                              }}
                              className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                            >
                              <QrCode size={12} /> Thanh toán ngay
                            </button>
                          )}
                          {(r.status === "AwaitingPayment" || r.status === "Open") && (
                            <button
                              type="button"
                              disabled={busyCancelId === r.requestId}
                              onClick={() => onCancelRequest(r.requestId)}
                              className="inline-flex items-center rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                            >
                              {busyCancelId === r.requestId
                                ? "Đang hủy..."
                                : r.status === "Open"
                                  ? "Hủy & Hoàn phí"
                                  : "Hủy"}
                            </button>
                          )}
                          {r.sessionId && isPaid && (
                            <Link
                              to={`/sos/session/${r.sessionId}`}
                              className="inline-flex items-center rounded-lg bg-brand-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-brand-700"
                            >
                              Vào phòng 15 phút
                            </Link>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {isTutor && (
          <div className="space-y-6">
            <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-6 flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-semibold text-slate-900">Luôn sẵn sàng cứu viện</h2>
                <p className="text-sm text-slate-500 mt-1">
                  Không cần bật thêm. Chỉ SOS đúng môn bạn đang dạy mới hiện ở đây.
                </p>
              </div>
              <span className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white">
                <span className="h-2 w-2 rounded-full bg-white" />
                Đang nhận SOS
              </span>
            </div>

            <div className="bg-white rounded-2xl shadow-lg border border-slate-100 p-6">
              <h2 className="font-semibold text-slate-900 mb-4">Đơn đang chờ</h2>
              {open.length === 0 && <p className="text-sm text-slate-500">Chưa có đơn SOS nào đang mở.</p>}
              <div className="grid sm:grid-cols-2 gap-4">
                {open.map((r) => (
                  <article key={r.requestId} className="rounded-xl border border-slate-100 overflow-hidden">
                    <img src={fileHref(r.imageUrl, API_ORIGIN)} alt="" className="h-40 w-full object-cover bg-slate-100" />
                    <div className="p-3">
                      <p className="font-medium text-slate-900">{r.subjectName}</p>
                      <p className="text-xs text-slate-500 mt-0.5">{r.questionNote || "Không có ghi chú"}</p>
                      <p className="text-sm font-semibold text-rose-600 mt-2">{formatVnd(r.feeAmount)}</p>
                      <button
                        type="button"
                        onClick={() => onClaim(r.requestId)}
                        disabled={claimingId === r.requestId}
                        className="mt-3 w-full h-10 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium disabled:opacity-60"
                      >
                        {claimingId === r.requestId ? "Đang nhận..." : "Nhận đơn đầu tiên"}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            </div>
          </div>
        )}

        {!isLearner && !isTutor && (
          <div className="bg-white rounded-2xl p-8 text-center text-slate-500">Tài khoản này không dùng SOS.</div>
        )}
      </main>

      {payingRequest && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-100 space-y-4">
            <button
              type="button"
              onClick={() => setPayingRequest(null)}
              className="absolute right-4 top-4 rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Đóng"
            >
              <X size={18} />
            </button>

            <div className="space-y-1 pr-6">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-semibold text-rose-700">
                <ShieldCheck size={13} /> Thanh toán ký quỹ SOS · PayOS
              </span>
              <h3 className="text-lg font-bold text-slate-900">
                Quét VietQR để phát tín hiệu SOS
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                Sau khi thanh toán xong, tín hiệu SOS sẽ gửi ngay tới các gia sư môn{" "}
                <strong className="text-slate-700">{payingRequest.subjectName}</strong>. Nếu sau 10 phút không có gia sư nhận, hệ thống hoàn trả 100%.
              </p>
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-center space-y-3">
              {payingRequest.qrImageUrl ? (
                <img
                  src={payingRequest.qrImageUrl}
                  alt="Mã VietQR SOS"
                  className="mx-auto w-52 rounded-xl bg-white p-2 shadow-xs"
                />
              ) : qrValue ? (
                <div className="inline-block rounded-xl bg-white p-3 shadow-xs">
                  <QRCodeSVG value={qrValue} size={196} level="M" includeMargin />
                </div>
              ) : (
                <p className="text-sm text-slate-500 py-8">Đang tạo mã VietQR...</p>
              )}

              <div>
                <p className="text-xl font-black text-rose-600">{formatVnd(payingRequest.feeAmount)}</p>
                {payingRequest.paymentOrderCode && (
                  <p className="text-xs text-slate-500 mt-0.5 font-mono">
                    Mã giao dịch: #{payingRequest.paymentOrderCode}
                  </p>
                )}
              </div>
            </div>

            {payNotice && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                {payNotice}
              </div>
            )}

            <div className="space-y-2">
              <button
                type="button"
                onClick={onCheckPayment}
                disabled={checkingPay}
                className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60"
              >
                {checkingPay ? <RefreshCw size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                {checkingPay ? "Đang kiểm tra ngân hàng..." : "Tôi đã chuyển khoản — Kiểm tra ngay"}
              </button>

              {payingRequest.paymentUrl && (
                <a
                  href={payingRequest.paymentUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="w-full h-10 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                >
                  <ExternalLink size={14} /> Mở trang PayOS (Thẻ / App ngân hàng)
                </a>
              )}

              <button
                type="button"
                disabled={busyCancelId === payingRequest.requestId}
                onClick={() => onCancelRequest(payingRequest.requestId)}
                className="w-full h-9 rounded-xl text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
              >
                Hủy yêu cầu SOS này
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
