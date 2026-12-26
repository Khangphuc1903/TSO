import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Camera, CheckCircle2, IdCard, Loader2, Sparkles, X } from "lucide-react";
import TutorSetupSteps from "../components/TutorSetupSteps";
import LocationFields from "../components/LocationFields";
import { getUser, isLoggedIn } from "../auth";
import { applyEkycResult, getEkycConfig, getTutorIdentity, getTutorWorkspace, submitManualIdentity } from "../api/study";
import { invalidateTutorGate, loadTutorGate } from "../tutorGate";
import { formatDateTimeVN } from "../utils/format";

function genderLabel(value) {
  if (value === "Male" || value === "Nam") return "Nam";
  if (value === "Female" || value === "Nữ") return "Nữ";
  return value || "—";
}

function apiMessage(err, fallback) {
  const d = err?.response?.data;
  if (typeof d === "string" && d.trim()) return d;
  return d?.message || d?.Message || fallback;
}

const AI_OVERLOAD =
  "AI quá tải. Hãy chụp ảnh căn cước và ảnh mặt để admin duyệt. Ảnh chỉ giữ tối đa 24 giờ và bị xóa ngay khi admin duyệt.";

function rawToken(value) {
  const text = String(value || "").trim();
  return text.toLowerCase().startsWith("bearer ") ? text.slice(7).trim() : text;
}

function facePercent(status) {
  const n = Number(status?.faceMatchPercent ?? status?.faceMatchScore);
  if (!Number.isFinite(n)) return null;
  return n <= 1 ? Math.round(n * 1000) / 10 : Math.round(n * 10) / 10;
}

export default function TutorIdentity() {
  const navigate = useNavigate();
  const user = getUser();
  const isTutor = (user?.role || "").toLowerCase() === "tutor";
  const frameRef = useRef(null);
  const configRef = useRef(null);

  const [status, setStatus] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [sdkOpen, setSdkOpen] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [scanLeft, setScanLeft] = useState(30);
  const [waitingAi, setWaitingAi] = useState(false);
  const scanStarted = useRef(0);
  const formRef = useRef(null);
  const [manual, setManual] = useState({
    fullName: "",
    idNumber: "",
    dateOfBirth: "",
    gender: "Nam",
    city: "",
    district: "",
    front: null,
    selfie: null,
  });
  const [passedTestCount, setPassedTestCount] = useState(0);
  const [allTestsPassed, setAllTestsPassed] = useState(false);

  const load = async () => {
    const [data, ws, gate] = await Promise.all([
      getTutorIdentity(),
      getTutorWorkspace().catch(() => null),
      loadTutorGate(true).catch(() => null),
    ]);
    setPassedTestCount(ws?.passedTestCount || 0);
    setAllTestsPassed(Boolean(gate?.pedagogyPassed && gate?.professionalPassed));
    setStatus(data);
    setManual((current) => ({
      ...current,
      fullName: current.fullName || data?.fullName || user?.fullName || "",
      dateOfBirth: current.dateOfBirth || data?.dateOfBirth || "",
      gender: data?.gender === "Female" || data?.gender === "Nữ" ? "Nữ" : current.gender,
    }));
    return data;
  };

  useEffect(() => {
    if (!isLoggedIn() || !isTutor) {
      navigate("/login");
      return;
    }
    load()
      .catch((e) => setError(apiMessage(e, "Không tải được trạng thái CCCD.")))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    if (!sdkOpen || !scanning) return undefined;
    setScanLeft(30);
    const tick = window.setInterval(() => {
      setScanLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    const timeout = window.setTimeout(() => {
      openManual(
        "Máy quét VNPT quá 30 giây chưa hoàn tất. Hãy chụp hoặc tải ảnh CCCD và ảnh khuôn mặt bên dưới để gửi Admin duyệt."
      );
    }, 30000);
    return () => {
      window.clearInterval(tick);
      window.clearTimeout(timeout);
    };
  }, [sdkOpen, scanning]);

  useEffect(() => {
    function onMessage(event) {
      if (event.origin !== window.location.origin) return;
      const data = event.data || {};
      if (data.type === "VNPT_READY" && configRef.current && frameRef.current?.contentWindow) {
        frameRef.current.contentWindow.postMessage({ type: "VNPT_LAUNCH", config: configRef.current }, window.location.origin);
        return;
      }
      if (data.type === "VNPT_SCAN_START") {
        setScanning(true);
        return;
      }
      if (data.type === "VNPT_SCAN_IDLE") {
        setScanning(false);
        return;
      }
      if (data.type === "VNPT_TIMEOUT" || data.type === "VNPT_ERROR") {
        setScanning(false);
        openManual(data.message || AI_OVERLOAD);
        return;
      }
      if (data.type === "VNPT_RESULT") {
        setScanning(false);
        setSdkOpen(false);
        submitResult(data.result);
      }
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  const openManual = (message) => {
    setScanning(false);
    setSdkOpen(false);
    setWaitingAi(false);
    setError("");
    setInfo(message || AI_OVERLOAD);
    setManual((current) => ({
      ...current,
      fullName: current.fullName || status?.fullName || user?.fullName || "",
      dateOfBirth: current.dateOfBirth || status?.dateOfBirth || "",
    }));
    window.setTimeout(() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  };

  const submitManual = async (e) => {
    e.preventDefault();
    if (!manual.front) {
      setError("Hãy chọn hoặc chụp ảnh mặt trước CCCD.");
      return;
    }
    if (!manual.selfie) {
      setError("Hãy chọn hoặc chụp ảnh khuôn mặt đối chiếu.");
      return;
    }
    if (!manual.city || !manual.district) {
      setError("Hãy chọn tỉnh/thành và quận/huyện.");
      return;
    }
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const address = `${manual.district}, ${manual.city}`;
      const res = await submitManualIdentity({ ...manual, address });
      setStatus(res.data);
      setInfo(res.message || "Đã gửi ảnh căn cước và ảnh người. Admin sẽ đối chiếu.");
      invalidateTutorGate();
    } catch (err) {
      setError(apiMessage(err, "Không gửi được ảnh đối chiếu."));
    } finally {
      setBusy(false);
    }
  };

  const submitResult = async (result) => {
    setWaitingAi(false);
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const res = await applyEkycResult({ result });
      setStatus(res.data);
      setInfo(res.message || "VNPT đã trả kết quả.");
      invalidateTutorGate();
      setSdkOpen(false);
      const gate = await loadTutorGate(true);
      if (gate?.ready) {
        window.location.assign("/tutor/dashboard?welcome=1");
        return;
      }
    } catch (err) {
      setError(apiMessage(err, "Không lưu được kết quả VNPT."));
    } finally {
      setBusy(false);
    }
  };

  const openVnpt = async () => {
    setBusy(true);
    setError("");
    setInfo("");
    try {
      const cfg = await getEkycConfig();
      scanStarted.current = Date.now();
      if (!cfg.configured) {
        openManual(
          "Máy quét VNPT eKYC chưa được cấu hình trên máy chủ. Hãy chụp trực tiếp bằng camera hoặc tải ảnh CCCD & ảnh mặt bên dưới để admin duyệt."
        );
        return;
      }
      configRef.current = {
        BACKEND_URL: cfg.backendUrl,
        TOKEN_ID: cfg.tokenId,
        TOKEN_KEY: cfg.tokenKey,
        AUTHORIZION: rawToken(cfg.authorization),
        CHALLENGE_CODE: cfg.challengeCode,
        FLOW_TAKEN: "BOTH",
        CHECK_LIVENESS_CARD: true,
        CHECK_LIVENESS_FACE: true,
        COMPARE_FACE: true,
        DEFAULT_LANGUAGE: "vi",
      };
      setScanning(false);
      setSdkOpen(true);
    } catch {
      openManual(AI_OVERLOAD);
    } finally {
      setBusy(false);
    }
  };

  const identityDone = Boolean(status?.identityCompleted);
  const pendingAdminReview = !identityDone && status?.status === "Pending";
  const pct = facePercent(status);

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden pt-12 pb-8 px-6">
        <div className="absolute inset-0 -z-10" style={{ background: "radial-gradient(60% 50% at 50% 0%, rgba(59,91,219,0.12), transparent)" }} />
        <div className="max-w-5xl mx-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 bg-brand-50 px-3 py-1.5 rounded-full mb-4">
            <Sparkles size={14} /> VNPT eKYC
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900">
            Xác thực <span className="text-brand-600">căn cước</span>
          </h1>
          <p className="text-slate-500 mt-2 max-w-2xl">
            Điền thông tin căn cước, chụp ảnh thẻ và ảnh người. Admin đối chiếu hai ảnh trước khi duyệt.
          </p>
          <div className="mt-6">
            <TutorSetupSteps
              passedTestCount={passedTestCount}
              allTestsPassed={allTestsPassed}
              identityCompleted={identityDone}
              current="identity"
            />
          </div>
        </div>
      </section>

      <main className="max-w-5xl mx-auto px-6 pb-16 space-y-4">
        {info && !error && (
          <div className={`text-sm rounded-lg px-3 py-2 border ${info.includes("AI quá tải") ? "text-amber-900 bg-amber-50 border-amber-100" : "text-emerald-800 bg-emerald-50 border-emerald-100"}`}>{info}</div>
        )}
        {error && (
          <div className="text-sm text-red-800 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>
        )}

        {loading ? (
          <div className="flex justify-center py-24 text-slate-400">
            <Loader2 className="animate-spin mr-2" size={20} /> Đang tải...
          </div>
        ) : (
          <>
            <section className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
              <h2 className="font-semibold text-slate-900 flex items-center gap-2">
                <IdCard size={18} className="text-brand-600" /> Quét bằng VNPT eKYC
              </h2>
              <p className="text-sm text-slate-500">Ảnh căn cước đi qua máy chủ VNPT. Trang này không giữ ảnh để bạn xem lại.</p>
              {pendingAdminReview && (
                <p className="text-sm text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                  Đã gửi hồ sơ xác thực CCCD, đang chờ Admin duyệt.
                  {status?.holdExpiresAt
                    ? ` Ảnh đối chiếu được lưu tạm đến ${formatDateTimeVN(status.holdExpiresAt)} rồi tự động xóa.`
                    : ""}
                </p>
              )}
              {identityDone && (
                <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-100 rounded-lg px-3 py-2 inline-flex items-center gap-2">
                  <CheckCircle2 size={16} /> Đã xác thực{pct != null ? ` · khớp ${pct}%` : ""}. Ảnh CCCD không còn lưu.
                </p>
              )}
              {waitingAi && (
                <p className="text-sm text-slate-600 inline-flex items-center gap-2">
                  <Loader2 className="animate-spin" size={16} /> Đang xử lý xác thực AI...
                </p>
              )}
              {!identityDone && !pendingAdminReview && !waitingAi && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={openVnpt}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-brand-600 text-white text-sm font-medium disabled:opacity-60"
                >
                  {busy ? <Loader2 className="animate-spin" size={16} /> : <IdCard size={16} />}
                  Mở máy quét VNPT
                </button>
              )}
            </section>

            {identityDone ? (
              <div className="bg-white rounded-2xl border border-slate-100 p-6">
                <h2 className="font-semibold text-slate-900 mb-3">Thông tin đã duyệt</h2>
                <dl className="grid sm:grid-cols-2 gap-3 text-sm">
                  <div><dt className="text-xs text-slate-400">Họ tên</dt><dd className="font-medium">{status?.fullName || "—"}</dd></div>
                  <div><dt className="text-xs text-slate-400">Giới tính</dt><dd className="font-medium">{genderLabel(status?.gender)}</dd></div>
                  <div><dt className="text-xs text-slate-400">Ngày sinh</dt><dd className="font-medium">{status?.dateOfBirth || "—"}</dd></div>
                  <div><dt className="text-xs text-slate-400">Số CCCD</dt><dd className="font-medium">{status?.idNumber || "—"}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-xs text-slate-400">Địa chỉ</dt><dd className="font-medium">{status?.originLocation || status?.address || "—"}</dd></div>
                </dl>
              </div>
            ) : pendingAdminReview ? (
              <div className="bg-white rounded-2xl border border-amber-200 p-6 space-y-3">
                <h2 className="font-semibold text-slate-900">Đã gửi chờ Admin duyệt</h2>
                <p className="text-sm text-slate-600">
                  Hồ sơ CCCD và ảnh khuôn mặt của bạn đã được gửi thành công. Hệ thống đã khóa gửi lại trong lúc chờ Admin kiểm tra và duyệt.
                </p>
                <dl className="grid sm:grid-cols-2 gap-3 text-sm pt-2 border-t border-slate-100">
                  <div><dt className="text-xs text-slate-400">Họ tên</dt><dd className="font-medium">{status?.fullName || "—"}</dd></div>
                  <div><dt className="text-xs text-slate-400">Giới tính</dt><dd className="font-medium">{genderLabel(status?.gender)}</dd></div>
                  <div><dt className="text-xs text-slate-400">Ngày sinh</dt><dd className="font-medium">{status?.dateOfBirth || "—"}</dd></div>
                  <div><dt className="text-xs text-slate-400">Số CCCD</dt><dd className="font-medium">{status?.idNumber || "—"}</dd></div>
                  <div className="sm:col-span-2"><dt className="text-xs text-slate-400">Địa chỉ</dt><dd className="font-medium">{status?.originLocation || status?.address || "—"}</dd></div>
                </dl>
              </div>
            ) : (
              <form ref={formRef} onSubmit={submitManual} className="bg-white rounded-2xl border border-slate-100 p-6 space-y-4">
                <div>
                  <h2 className="font-semibold text-slate-900">Gửi ảnh để admin đối chiếu</h2>
                  <p className="text-sm text-slate-500 mt-1">Cần ảnh căn cước và ảnh người. Admin xem hai ảnh cạnh nhau rồi mới duyệt.</p>
                </div>
                <div className="grid sm:grid-cols-2 gap-4">
                  <PhotoPick
                    label="Ảnh căn cước"
                    hint="Chụp mặt trước thẻ, đủ số và ảnh trên thẻ."
                    file={manual.front}
                    capture="environment"
                    onFile={(file) => setManual((m) => ({ ...m, front: file }))}
                  />
                  <PhotoPick
                    label="Ảnh người"
                    hint="Chụp rõ mặt để đối chiếu với ảnh trên căn cước."
                    file={manual.selfie}
                    capture="user"
                    onFile={(file) => setManual((m) => ({ ...m, selfie: file }))}
                  />
                </div>
                <div className="grid sm:grid-cols-2 gap-3">
                  <label className="block text-sm">
                    Họ tên
                    <input required value={manual.fullName} onChange={(e) => setManual((m) => ({ ...m, fullName: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border px-3" />
                  </label>
                  <label className="block text-sm">
                    Số CCCD
                    <input required inputMode="numeric" value={manual.idNumber} onChange={(e) => setManual((m) => ({ ...m, idNumber: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border px-3" />
                  </label>
                  <label className="block text-sm">
                    Ngày sinh
                    <input required type="date" value={manual.dateOfBirth} onChange={(e) => setManual((m) => ({ ...m, dateOfBirth: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border px-3" />
                  </label>
                  <label className="block text-sm">
                    Giới tính
                    <select value={manual.gender} onChange={(e) => setManual((m) => ({ ...m, gender: e.target.value }))} className="mt-1 h-10 w-full rounded-lg border px-3">
                      <option>Nam</option>
                      <option>Nữ</option>
                    </select>
                  </label>
                </div>
                <div>
                  <span className="block text-sm mb-1">Địa chỉ (Tỉnh/Thành &amp; Quận/Huyện)</span>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <LocationFields
                      required
                      city={manual.city}
                      district={manual.district}
                      onChange={({ city, district }) => setManual((m) => ({ ...m, city, district }))}
                    />
                  </div>
                </div>
                <button disabled={busy} className="h-10 rounded-lg bg-brand-600 px-4 text-sm font-medium text-white disabled:opacity-60">
                  {busy ? "Đang gửi..." : "Gửi để admin đối chiếu"}
                </button>
              </form>
            )}

            <Link to="/tutor-tests" className="inline-flex text-sm font-medium text-brand-700">
              Tiếp theo: bài kiểm tra chuyên môn →
            </Link>
          </>
        )}
      </main>

      {sdkOpen && (
        <div className="fixed inset-0 z-50 flex flex-col bg-[#0F294A]">
          <div className="flex items-center justify-between gap-3 px-4 py-2 text-white">
            <p className="text-sm">
              {scanning ? (
                <>
                  Đang quét xác thực VNPT eKYC (tự chuyển sang gửi Admin duyệt sau{" "}
                  <span className="font-bold text-amber-300">{scanLeft}s</span> nếu chưa xong).
                </>
              ) : (
                "Máy quét VNPT eKYC"
              )}
            </p>
            <button
              type="button"
              onClick={() => openManual("Đã đóng máy quét VNPT. Hãy gửi ảnh CCCD và khuôn mặt bên dưới để Admin duyệt.")}
              className="inline-flex h-9 items-center gap-1 rounded-lg bg-white px-3 text-sm font-semibold text-slate-800 shrink-0"
            >
              <X size={16} /> Đóng
            </button>
          </div>
            <iframe
            ref={frameRef}
            title="VNPT eKYC"
            src="/vnpt-ekyc/host.html"
            className="min-h-0 w-full flex-1 border-0"
            onLoad={() => frameRef.current?.contentWindow?.postMessage({ type: "VNPT_PING" }, window.location.origin)}
          />
        </div>
      )}
    </div>
  );
}

function PhotoPick({ label, hint, file, capture, onFile }) {
  const [url, setUrl] = useState("");
  const [camOpen, setCamOpen] = useState(false);
  const [camError, setCamError] = useState("");
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  useEffect(() => {
    if (!file) {
      setUrl("");
      return undefined;
    }
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCamOpen(false);
  };

  useEffect(() => () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
    }
  }, []);

  const startCamera = async () => {
    setCamError("");
    if (!navigator.mediaDevices?.getUserMedia) {
      setCamError("Trình duyệt không hỗ trợ mở camera trực tiếp. Hãy chọn ảnh từ thiết bị.");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: capture === "environment" ? "environment" : "user" },
        audio: false,
      });
      streamRef.current = stream;
      setCamOpen(true);
      window.setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
      }, 30);
    } catch {
      setCamError("Không mở được camera. Hãy cấp quyền camera hoặc chọn ảnh từ thiết bị.");
    }
  };

  const snapPhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    canvas.getContext("2d").drawImage(video, 0, 0);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const captured = new File([blob], `${capture === "environment" ? "cccd" : "selfie"}_${Date.now()}.jpg`, {
          type: "image/jpeg",
        });
        onFile(captured);
        stopCamera();
      },
      "image/jpeg",
      0.92
    );
  };

  return (
    <div className="block text-sm">
      <span className="font-medium text-slate-800">{label}</span>
      <span className="mt-0.5 block text-xs text-slate-500">{hint}</span>
      <div className="mt-2 flex h-44 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50">
        {camOpen ? (
          <video ref={videoRef} autoPlay playsInline muted className="h-full w-full object-cover" />
        ) : url ? (
          <img src={url} alt="" className="h-full w-full object-contain" />
        ) : (
          <span className="px-3 text-center text-xs text-slate-400">Chưa có ảnh</span>
        )}
      </div>
      {camError && <p className="mt-1 text-xs text-red-600">{camError}</p>}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {camOpen ? (
          <>
            <button
              type="button"
              onClick={snapPhoto}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-brand-600 px-3 text-xs font-medium text-white"
            >
              <Camera size={14} /> Chụp ảnh
            </button>
            <button
              type="button"
              onClick={stopCamera}
              className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 px-3 text-xs text-slate-600"
            >
              Hủy
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={startCamera}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-brand-200 bg-brand-50 px-3 text-xs font-medium text-brand-700 hover:bg-brand-100"
          >
            <Camera size={14} /> Mở camera chụp
          </button>
        )}
        <input
          required={!file}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          capture={capture}
          className="block flex-1 min-w-[160px] text-xs"
          onChange={(e) => {
            stopCamera();
            onFile(e.target.files?.[0] || null);
          }}
        />
      </div>
    </div>
  );
}
