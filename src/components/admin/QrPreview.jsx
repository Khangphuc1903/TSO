import { useState } from "react";
import { QrCode, ZoomIn } from "lucide-react";
import AdminLightboxModal from "./AdminLightboxModal";
import { SafeImage } from "./AdminUi";

/** Mã VietQR thu nhỏ; bấm để mở lớn cho dễ quét bằng app ngân hàng. */
export default function QrPreview({ src, title, note, missingText }) {
  const [open, setOpen] = useState(false);
  if (!src) {
    return (
      <div className="flex h-28 w-28 shrink-0 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-2 text-center text-[11px] leading-4 text-slate-600">
        <QrCode size={20} aria-hidden="true" className="text-slate-500" />
        {missingText}
      </div>
    );
  }
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Mở QR lớn: ${title}`}
        className="group flex w-28 shrink-0 cursor-zoom-in flex-col items-center gap-1 rounded-xl border border-slate-200 bg-white p-1.5 transition hover:border-brand-400 focus-ring"
      >
        <SafeImage src={src} alt="" className="h-24 w-24 object-contain" missingText="Không tải được QR" missingIcon={QrCode} missingClassName="h-24 w-24" />
        <span className="inline-flex items-center gap-1 text-[11px] font-semibold leading-4 text-brand-700 group-hover:underline">
          <ZoomIn size={12} aria-hidden="true" /> Mở QR lớn
        </span>
      </button>
      {open && <AdminLightboxModal images={[{ src, title, note, external: true }]} onClose={() => setOpen(false)} />}
    </>
  );
}
