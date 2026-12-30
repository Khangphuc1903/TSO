import { useState } from "react";
import { ExternalLink, FileText, Images, ZoomIn } from "lucide-react";
import AdminLightboxModal from "./AdminLightboxModal";
import { SafeImage } from "./AdminUi";
import { readEvidence } from "./adminHelpers";

/** Bằng chứng của một báo cáo. `compact` dùng trong ô bảng: ảnh thu thành một nút. */
export default function EvidenceView({ evidence, title, compact = false }) {
  const [open, setOpen] = useState(false);
  const item = readEvidence(evidence);
  if (!item) return null;

  if (item.kind === "text") {
    return compact ? (
      <p className="mt-1 line-clamp-2 text-xs text-slate-600" title={item.text}>{item.text}</p>
    ) : (
      <p className="whitespace-pre-wrap break-words text-[13px] leading-5 text-slate-800">{item.text}</p>
    );
  }

  if (item.kind !== "image") {
    return (
      <a
        href={item.url}
        target="_blank"
        rel="noreferrer"
        className={`inline-flex max-w-full items-center gap-2 font-semibold text-brand-700 hover:underline focus-ring ${
          compact ? "mt-1 text-xs" : "rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-[13px]"
        }`}
      >
        {item.kind === "file" ? <FileText size={15} aria-hidden="true" className="shrink-0" /> : <ExternalLink size={15} aria-hidden="true" className="shrink-0" />}
        <span className="truncate">{compact ? "Xem bằng chứng" : item.kind === "file" ? item.name : "Mở liên kết bằng chứng"}</span>
      </a>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={compact ? `Xem bằng chứng: ${title}` : `Phóng to ${title}`}
        className={
          compact
            ? "mt-1 inline-flex cursor-pointer items-center gap-1.5 text-xs font-semibold text-brand-700 hover:underline focus-ring"
            : "group relative block w-fit max-w-full cursor-zoom-in overflow-hidden rounded-xl border border-slate-200 bg-slate-100 focus-ring"
        }
      >
        {compact ? (
          <>
            <Images size={14} aria-hidden="true" /> Xem bằng chứng
          </>
        ) : (
          <>
            <SafeImage src={item.url} alt={title} className="h-40 max-w-full object-contain" missingText="Ảnh không còn trên máy chủ" missingClassName="h-32 w-56 max-w-full px-4 pb-7" />
            <span className="absolute bottom-2 right-2 flex h-8 w-8 items-center justify-center rounded-lg bg-brand-900/85 text-white transition group-hover:bg-brand-700">
              <ZoomIn size={16} aria-hidden="true" />
            </span>
          </>
        )}
      </button>
      {open && <AdminLightboxModal images={[{ src: item.url, title, external: true }]} onClose={() => setOpen(false)} />}
    </>
  );
}
