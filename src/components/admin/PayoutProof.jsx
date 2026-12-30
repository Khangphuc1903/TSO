import { useState } from "react";
import { CircleCheck, ImageUp, ZoomIn } from "lucide-react";
import { formatDateTimeVN } from "../../utils/format";
import AdminLightboxModal from "./AdminLightboxModal";
import { AdminButton, SafeImage } from "./AdminUi";
import { mediaUrl } from "./adminHelpers";

function ProofThumb({ url, title }) {
  const [open, setOpen] = useState(false);
  const src = mediaUrl(url);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Phóng to ${title}`}
        className="group relative h-16 w-16 shrink-0 cursor-zoom-in overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus-ring"
      >
        <SafeImage src={src} alt={title} className="h-full w-full object-cover" missingText="Mất ảnh" missingClassName="h-full w-full" />
        <span className="absolute inset-0 flex items-center justify-center bg-brand-900/0 text-white opacity-0 transition group-hover:bg-brand-900/50 group-hover:opacity-100 group-focus-visible:bg-brand-900/50 group-focus-visible:opacity-100">
          <ZoomIn size={18} aria-hidden="true" />
        </span>
      </button>
      {open && <AdminLightboxModal images={[{ src, title, external: true }]} onClose={() => setOpen(false)} />}
    </>
  );
}

/** Khoản đã chuyển: giờ chuyển và ảnh chứng từ nếu có. */
export function PaidProof({ at, proofUrl, label = "Đã chuyển" }) {
  return (
    <div className="flex items-center gap-3">
      {proofUrl && <ProofThumb url={proofUrl} title="Ảnh chứng từ chuyển khoản" />}
      <p className="flex items-center gap-1.5 text-[13px] font-semibold text-emerald-800">
        <CircleCheck size={16} aria-hidden="true" className="shrink-0" />
        {label} · {formatDateTimeVN(at)}
      </p>
    </div>
  );
}

/** Tải ảnh chứng từ rồi mới xác nhận được là đã chuyển khoản tay. */
export function ProofUploader({ itemKey, amount, proofs, busyKey, onConfirm }) {
  const url = proofs.urls[itemKey] || "";
  const uploading = proofs.uploadingKey === itemKey;
  const confirmKey = `confirm-${itemKey}`;
  const busy = Boolean(busyKey);
  const locked = uploading || busy;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {url && <ProofThumb url={url} title="Ảnh chứng từ vừa tải lên" />}
        <label
          className={`btn btn-sm border border-slate-300 bg-white text-slate-700 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-700 ${
            locked ? "cursor-not-allowed opacity-55" : "hover:border-slate-400 hover:bg-slate-50"
          }`}
        >
          <ImageUp size={15} aria-hidden="true" />
          {uploading ? "Đang tải ảnh..." : url ? "Đổi ảnh chứng từ" : "Tải ảnh chứng từ"}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            disabled={locked}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file) proofs.onUpload(itemKey, file);
            }}
          />
        </label>
        <AdminButton
          tone="success"
          size="sm"
          disabled={locked || !url || Number(amount) <= 0}
          loading={busyKey === confirmKey}
          onClick={() => onConfirm(confirmKey, url)}
        >
          Xác nhận đã chuyển
        </AdminButton>
      </div>
      <p className={`text-xs leading-5 ${url ? "text-emerald-800" : "text-slate-600"}`}>
        {url ? "Đã có ảnh chứng từ, bấm xác nhận để hoàn tất." : "Chuyển khoản xong, tải ảnh chứng từ lên rồi mới xác nhận được."}
      </p>
    </div>
  );
}
