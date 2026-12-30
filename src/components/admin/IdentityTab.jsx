import { useCallback, useEffect, useState } from "react";
import { Check, Clock3, ImageOff, IdCard, ScanFace, Search, ShieldCheck, TriangleAlert, X, ZoomIn } from "lucide-react";
import { adminApi } from "../../api/admin";
import { formatDateTimeVN } from "../../utils/format";
import Badge from "../ui/Badge";
import Pagination, { paginateItems } from "../ui/Pagination";
import Skeleton from "../ui/Skeleton";
import AdminLightboxModal from "./AdminLightboxModal";
import { AdminButton, AdminEmpty, CardsSkeleton, CopyButton, EmailText, InitialsAvatar, LoadError, SegmentedControl } from "./AdminUi";
import { compareNames, faceLevel, faceScorePercent, formatPercent, groupDigits } from "./adminHelpers";
import { DEFAULT_IDENTITY_REJECT_REASON, IDENTITY_REJECT_REASONS } from "./adminLabels";

const PAGE_SIZE = 5;

const STATUS_META = {
  pending: { label: "Chờ duyệt", tone: "warning" },
  approved: { label: "Đã duyệt", tone: "success" },
  verified: { label: "Đã duyệt", tone: "success" },
  rejected: { label: "Đã từ chối", tone: "danger" },
  expired: { label: "Hết 24 giờ, ảnh đã xóa", tone: "neutral" },
};

const statusOf = (doc) => (doc.status || "").toLowerCase();
const isApproved = (doc) => ["approved", "verified"].includes(statusOf(doc));

/** Cùng điều kiện với bộ lọc filter=pending|low|verified của backend. */
const FILTERS = {
  pending: (doc) => statusOf(doc) === "pending",
  low: (doc) => doc.lowConfidence,
  verified: isApproved,
  "": () => true,
};

const LEVELS = {
  high: { label: "Khớp tốt", bar: "bg-emerald-600", text: "text-emerald-700", note: "Từ 85% trở lên, hệ thống thường tự duyệt." },
  medium: { label: "Cần đối chiếu kỹ", bar: "bg-amber-500", text: "text-amber-800", note: "Dưới ngưỡng tự duyệt 85%. Hãy so selfie với ảnh trên thẻ." },
  low: { label: "Rủi ro cao", bar: "bg-rose-600", text: "text-rose-700", note: "Khuôn mặt khác nhiều so với ảnh trên thẻ, hoặc ảnh quá mờ để so." },
  unknown: { label: "Chưa có điểm", bar: "bg-slate-400", text: "text-slate-700", note: "AI chưa chấm hồ sơ này, cần so khuôn mặt bằng mắt." },
};

const FRAMES = [
  { side: "front", has: "hasFront", title: "CCCD mặt trước" },
  { side: "back", has: "hasBack", title: "CCCD mặt sau" },
  // Thẻ nằm ngang, selfie nằm dọc: selfie đứng bên phải và cao bằng hai mặt thẻ cộng lại.
  { side: "selfie", has: "hasSelfie", title: "Ảnh selfie", place: "@lg:col-start-2 @lg:row-span-2 @lg:row-start-1" },
];

/** Thời gian còn lại trước khi hệ thống tự xóa ảnh CCCD. */
function holdText(expiresAt) {
  if (!expiresAt) return "Ảnh được giữ tối đa 24 giờ";
  const text = String(expiresAt);
  const end = new Date(/([zZ]|[+-]\d{2}:?\d{2})$/.test(text) ? text : `${text}Z`).getTime();
  const minutes = Math.floor((end - Date.now()) / 60000);
  if (!Number.isFinite(minutes) || minutes <= 0) return "Ảnh sắp bị xóa";
  const hours = Math.floor(minutes / 60);
  return `Ảnh tự xóa sau ${hours > 0 ? `${hours} giờ ` : ""}${minutes % 60} phút`;
}

const FRAME_SIZE = "min-h-44 w-full flex-1 @7xl:min-h-56";

function EkycFrame({ documentId, side, title, place = "", available, onReady, onZoom }) {
  const [src, setSrc] = useState("");
  const [failed, setFailed] = useState(false);

  // Mỗi khung gắn với đúng một hồ sơ và một mặt (key ở nơi gọi), nên không cần xóa ảnh cũ khi đổi hồ sơ.
  useEffect(() => {
    if (!available) return undefined;
    let url = "";
    let alive = true;
    adminApi
      .identityImage(documentId, side)
      .then((blob) => {
        if (!alive) return;
        url = URL.createObjectURL(blob);
        setSrc(url);
        onReady(side, url);
      })
      .catch(() => {
        if (alive) setFailed(true);
      });
    return () => {
      alive = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [available, documentId, side, onReady]);

  return (
    <figure className={`flex min-w-0 flex-col ${place}`}>
      <figcaption className="mb-1.5 text-xs font-semibold text-slate-700">{title}</figcaption>
      {src ? (
        <button
          type="button"
          onClick={() => onZoom(side)}
          aria-label={`Phóng to ${title}`}
          className={`group relative cursor-zoom-in overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus-ring ${FRAME_SIZE}`}
        >
          <img src={src} alt={title} className="absolute inset-0 h-full w-full object-contain transition duration-200 group-hover:scale-[1.03]" />
          <span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-lg bg-brand-900/85 text-white transition group-hover:bg-brand-700">
            <ZoomIn size={16} aria-hidden="true" />
          </span>
        </button>
      ) : available && !failed ? (
        <Skeleton className={FRAME_SIZE} />
      ) : (
        <div className={`flex flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-3 text-center text-xs text-slate-600 ${FRAME_SIZE}`}>
          <ImageOff size={20} aria-hidden="true" className="text-slate-500" />
          {failed ? "Không tải được ảnh" : side === "back" ? "Hồ sơ này không kèm mặt sau" : "Không có ảnh"}
        </div>
      )}
    </figure>
  );
}

function ConfidenceMeter({ score }) {
  const percent = faceScorePercent(score);
  const level = LEVELS[faceLevel(percent)];
  const width = Math.min(100, Math.max(0, percent ?? 0));
  return (
    <div className="rounded-xl border border-slate-200 p-4">
      <div className="flex items-end justify-between gap-3">
        <p className="flex items-center gap-1.5 text-xs font-semibold text-slate-700">
          <ScanFace size={15} aria-hidden="true" className="text-brand-700" />
          Điểm khớp khuôn mặt (AI)
        </p>
        <p className={`text-2xl font-bold leading-none tabular-nums ${level.text}`}>{percent === null ? "—" : formatPercent(percent)}</p>
      </div>
      <div
        role="meter"
        aria-label="Điểm khớp khuôn mặt"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(width)}
        aria-valuetext={percent === null ? "Chưa có điểm" : `${formatPercent(percent)}, ${level.label}`}
        className="relative mt-3 h-2.5 rounded-full bg-slate-200"
      >
        <div className={`h-full rounded-full ${level.bar}`} style={{ width: `${width}%` }} />
        {[60, 85].map((mark) => (
          <span key={mark} aria-hidden="true" className="absolute -inset-y-0.5 w-0.5 bg-white" style={{ left: `${mark}%` }} />
        ))}
      </div>
      <div aria-hidden="true" className="relative mt-1 h-4 text-[11px] text-slate-600 tabular-nums">
        <span className="absolute -translate-x-1/2" style={{ left: "60%" }}>60</span>
        <span className="absolute -translate-x-1/2" style={{ left: "85%" }}>85</span>
      </div>
      <p className="mt-1 text-xs leading-5 text-slate-700">
        <strong className={level.text}>{level.label}.</strong>{" "}
        {percent === 0 ? "Điểm 0% là khi AI không so được, hoặc gia sư nộp ảnh để duyệt tay." : level.note}
      </p>
    </div>
  );
}

const NAME_CHECK = {
  match: { icon: Check, look: "text-emerald-700", text: "Hai tên trùng khớp" },
  accent: { icon: TriangleAlert, look: "text-amber-800", text: "Chỉ khác dấu, nên so lại với ảnh thẻ" },
  mismatch: { icon: TriangleAlert, look: "text-amber-800", text: "Hai tên không khớp" },
  unknown: { icon: Search, look: "text-slate-700", text: "Thiếu tên để đối chiếu" },
};

function NameCompare({ doc }) {
  const result = compareNames(doc.tutorName, doc.ocrName);
  const check = NAME_CHECK[result];
  const Icon = check.icon;
  const differs = result === "accent" || result === "mismatch";
  const nameLook = differs ? "rounded bg-amber-200 px-1 text-slate-900" : "text-slate-900";
  const digits = String(doc.ocrIdNumber || "");
  const oddLength = digits && ![9, 12].includes(digits.replace(/\D/g, "").length);

  return (
    <div className={`overflow-hidden rounded-xl border ${differs ? "border-amber-300" : "border-slate-200"}`}>
      <dl className="grid grid-cols-2 divide-x divide-slate-200">
        <div className="p-4">
          <dt className="text-xs font-semibold text-slate-600">Gia sư đăng ký</dt>
          <dd className="mt-1.5 break-words text-sm font-bold leading-5"><span className={`box-decoration-clone ${nameLook}`}>{doc.tutorName}</span></dd>
          <dd className="mt-1 text-xs text-slate-600"><EmailText value={doc.tutorEmail || ""} /></dd>
        </div>
        <div className="p-4">
          <dt className="text-xs font-semibold text-slate-600">OCR đọc từ CCCD</dt>
          <dd className="mt-1.5 break-words text-sm font-bold leading-5"><span className={`box-decoration-clone ${nameLook}`}>{doc.ocrName || "Không đọc được tên"}</span></dd>
          <dd className="mt-1 flex flex-wrap items-center gap-1.5 text-[13px] font-semibold text-slate-900 tabular-nums">
            {digits ? groupDigits(digits) : <span className="text-xs font-normal text-slate-600">Không đọc được số</span>}
            {digits && <CopyButton value={digits} label="số CCCD" />}
          </dd>
          {oddLength && <dd className="mt-1 text-xs font-medium text-amber-800">Số CCCD phải có 9 hoặc 12 chữ số</dd>}
        </div>
      </dl>
      <div className={`border-t px-4 py-2.5 text-xs leading-5 ${differs ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-slate-50"}`}>
        <p className={`flex items-center gap-1.5 font-semibold ${check.look}`}>
          <Icon size={14} aria-hidden="true" className="shrink-0" />
          {check.text}
        </p>
        {result === "match" && statusOf(doc) === "pending" && (
          <p className="mt-0.5 text-slate-600">Hệ thống tự chép tên OCR vào hồ sơ lúc nộp, nên vẫn cần nhìn tên in trên ảnh thẻ.</p>
        )}
      </div>
    </div>
  );
}

function RejectPanel({ busy, loading, onCancel, onConfirm }) {
  const [reason, setReason] = useState("");
  const final = reason.trim() || DEFAULT_IDENTITY_REJECT_REASON;
  return (
    <form
      className="rounded-xl border border-red-200 bg-red-50/60 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        onConfirm(final);
      }}
    >
      <p className="text-[13px] font-semibold text-slate-900">Lý do gửi cho gia sư</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {IDENTITY_REJECT_REASONS.map((item) => {
          const active = reason === item;
          return (
            <button
              key={item}
              type="button"
              aria-pressed={active}
              onClick={() => setReason(active ? "" : item)}
              className={`cursor-pointer rounded-full border px-3 py-1.5 text-xs font-semibold transition focus-ring ${
                active ? "border-red-700 bg-red-700 text-white" : "border-slate-300 bg-white text-slate-700 hover:border-red-300 hover:text-red-700"
              }`}
            >
              {item}
            </button>
          );
        })}
      </div>
      <input
        type="text"
        value={reason}
        maxLength={250}
        onChange={(e) => setReason(e.target.value)}
        aria-label="Lý do từ chối"
        placeholder="Hoặc ghi lý do khác"
        className="input mt-3 h-10 placeholder:text-slate-500"
      />
      <p className="mt-2 text-xs leading-5 text-slate-700">Gia sư sẽ nhận: “Admin chưa duyệt CCCD: {final}. Vui lòng chụp lại rõ nét.”</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <AdminButton type="submit" tone="danger" size="sm" disabled={busy} loading={loading} icon={<X size={15} aria-hidden="true" />}>
          Xác nhận từ chối
        </AdminButton>
        <AdminButton tone="neutral" size="sm" disabled={busy} onClick={onCancel}>
          Quay lại
        </AdminButton>
      </div>
    </form>
  );
}

function VerificationCard({ doc, busyKey, onReview }) {
  const [rejecting, setRejecting] = useState(false);
  const [urls, setUrls] = useState({});
  const [zoomed, setZoomed] = useState(null);
  const remember = useCallback((side, url) => setUrls((prev) => ({ ...prev, [side]: url })), []);
  const status = STATUS_META[statusOf(doc)] || { label: doc.status || "Không rõ", tone: "neutral" };
  const pending = statusOf(doc) === "pending";
  const busy = Boolean(busyKey);
  const images = FRAMES.filter((frame) => urls[frame.side]).map((frame) => ({
    side: frame.side,
    src: urls[frame.side],
    title: frame.title,
    note: `${doc.tutorName}${doc.ocrIdNumber ? ` · OCR: ${groupDigits(doc.ocrIdNumber)}` : ""}`,
  }));

  return (
    <article className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card">
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <InitialsAvatar name={doc.tutorName} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-[15px] font-bold text-slate-900">{doc.tutorName}</h2>
          <p className="text-xs text-slate-600">
            Nộp lúc {formatDateTimeVN(doc.submittedAt) || "—"} · Hồ sơ #{doc.documentId}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {pending && doc.imagesAvailable && (
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-800" title={doc.holdExpiresAt ? `Xóa lúc ${formatDateTimeVN(doc.holdExpiresAt)}` : undefined}>
              <Clock3 size={14} aria-hidden="true" />
              {holdText(doc.holdExpiresAt)}
            </span>
          )}
          <Badge tone={status.tone} dot>{status.label}</Badge>
        </div>
      </header>

      <div className="grid gap-5 p-5 @4xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div className="space-y-4">
          <ConfidenceMeter score={doc.faceScore} />
          <NameCompare doc={doc} />
          {doc.tests?.length > 0 && (
            <div>
              <h3 className="text-xs font-semibold text-slate-700">Bài test đã làm</h3>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {doc.tests.map((test, index) => (
                  <li key={index}>
                    <Badge tone={test.isPassed ? "success" : "neutral"}>
                      {[test.subjectName, test.gradeLevel].filter(Boolean).join(" ")} {formatPercent(test.scorePercent)}
                      {test.isPassed ? " · Đạt" : " · Chưa đạt"}
                    </Badge>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4">
          {doc.imagesAvailable ? (
            <>
              <div className="grid gap-3 @lg:grid-cols-[minmax(0,8fr)_minmax(0,5fr)]">
                {FRAMES.map((frame) => (
                  <EkycFrame
                    key={frame.side}
                    documentId={doc.documentId}
                    side={frame.side}
                    title={frame.title}
                    place={frame.place}
                    available={Boolean(doc[frame.has])}
                    onReady={remember}
                    onZoom={setZoomed}
                  />
                ))}
              </div>
              <p className="text-xs leading-5 text-slate-600">Bấm vào ảnh để phóng to, xoay và đọc từng chữ số. Duyệt hoặc từ chối xong, ảnh bị xóa ngay khỏi hệ thống.</p>
            </>
          ) : (
            <div className="flex flex-1 items-center gap-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-[13px] text-slate-700">
              <ImageOff size={20} aria-hidden="true" className="shrink-0 text-slate-500" />
              Ảnh CCCD đã bị xóa, không còn xem được.
            </div>
          )}

          {isApproved(doc) && doc.faceMatch && (
            <p className="flex items-center gap-2 text-[13px] font-medium text-emerald-800">
              <ShieldCheck size={16} aria-hidden="true" />
              AI chấm từ 85% nên hệ thống tự duyệt.
            </p>
          )}

          {pending && (
            <div className="mt-auto">
              {rejecting ? (
                <RejectPanel
                  busy={busy}
                  loading={busyKey === `identity-reject-${doc.documentId}`}
                  onCancel={() => setRejecting(false)}
                  onConfirm={(reason) => onReview(doc, false, reason)}
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  <AdminButton
                    tone="success"
                    disabled={busy}
                    loading={busyKey === `identity-approve-${doc.documentId}`}
                    onClick={() => onReview(doc, true)}
                    icon={<Check size={16} aria-hidden="true" />}
                  >
                    Duyệt hồ sơ
                  </AdminButton>
                  <AdminButton tone="dangerOutline" disabled={busy} onClick={() => setRejecting(true)} icon={<X size={16} aria-hidden="true" />}>
                    Từ chối
                  </AdminButton>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {zoomed && (
        <AdminLightboxModal
          images={images}
          index={Math.max(0, images.findIndex((image) => image.side === zoomed))}
          onClose={() => setZoomed(null)}
        />
      )}
    </article>
  );
}

const EMPTY_TEXT = {
  pending: { title: "Không có hồ sơ nào chờ duyệt", description: "Hồ sơ AI chấm dưới 85% hoặc gia sư nộp để duyệt tay sẽ hiện ở đây." },
  low: { title: "Không có hồ sơ AI chấm thấp", description: "Các hồ sơ đang chờ có điểm khuôn mặt dưới 85% sẽ hiện ở đây." },
  verified: { title: "Chưa có hồ sơ nào được duyệt" },
  "": { title: "Chưa có gia sư nào nộp CCCD" },
};

export default function IdentityTab({ identity, filter, onFilter, page, onPage, busyKey, onReview }) {
  const docs = identity.data || [];
  const count = (key) => (identity.data ? docs.filter(FILTERS[key]).length : undefined);
  const visible = docs.filter(FILTERS[filter]);
  const paged = paginateItems(visible, page, PAGE_SIZE);

  return (
    <div className="space-y-5">
      <SegmentedControl
        label="Lọc hồ sơ CCCD"
        value={filter}
        onChange={onFilter}
        options={[
          { value: "pending", label: "Chờ duyệt", count: count("pending"), alert: true },
          { value: "low", label: "AI tin cậy thấp < 85%", count: count("low"), alert: true },
          { value: "verified", label: "Đã duyệt", count: count("verified") },
          { value: "", label: "Tất cả", count: count("") },
        ]}
      />
      {identity.error && <LoadError message={identity.error} onRetry={identity.reload} stale={Boolean(identity.data)} />}
      {identity.loading && <CardsSkeleton count={3} className="h-72" />}
      {identity.data && visible.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty icon={IdCard} {...EMPTY_TEXT[filter]} />
        </div>
      )}
      {paged.items.map((doc) => (
        <VerificationCard key={doc.documentId} doc={doc} busyKey={busyKey} onReview={onReview} />
      ))}
      <Pagination page={paged.page} totalItems={visible.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="hồ sơ" />
    </div>
  );
}
