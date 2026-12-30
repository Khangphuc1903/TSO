import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, ExternalLink, ImageOff, RotateCcw, RotateCw, X, ZoomIn, ZoomOut } from "lucide-react";
import { useDialog } from "./useDialog";

const MIN_ZOOM = 1;
const MAX_ZOOM = 6;
const START = { zoom: 1, angle: 0, x: 0, y: 0 };

const clampZoom = (zoom) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(zoom * 100) / 100));

function ToolButton({ label, onClick, disabled = false, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-xl text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-brand-300 disabled:cursor-not-allowed disabled:opacity-40"
    >
      {children}
    </button>
  );
}

/**
 * Xem ảnh lớn: phóng to, thu nhỏ, xoay, kéo để di chuyển.
 * `images` là mảng { src, title, note?, external? }; `index` là ảnh mở đầu tiên.
 * `external: true` thêm nút mở ảnh gốc ở tab mới (ảnh CCCD là blob tạm nên không có nút này).
 */
export default function AdminLightboxModal({ images, index = 0, onClose }) {
  const [current, setCurrent] = useState(index);
  const [view, setView] = useState(START);
  const [failed, setFailed] = useState({});
  const [dragging, setDragging] = useState(false);
  const stageRef = useRef(null);
  const dragFrom = useRef(null);
  const panelRef = useDialog(true, onClose);

  const image = images[current];
  const isBroken = Boolean(failed[image.src]);

  const zoomBy = (delta) =>
    setView((prev) => {
      const zoom = clampZoom(prev.zoom + delta);
      return zoom === MIN_ZOOM ? { ...prev, zoom, x: 0, y: 0 } : { ...prev, zoom };
    });
  const rotate = (delta) => setView((prev) => ({ ...prev, angle: prev.angle + delta }));
  const show = (next) => {
    setCurrent((next + images.length) % images.length);
    setView(START);
  };

  // onWheel của React gắn ở chế độ passive nên không chặn được trình duyệt tự phóng to trang.
  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return undefined;
    const onWheel = (e) => {
      e.preventDefault();
      setView((prev) => {
        const zoom = clampZoom(prev.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
        return zoom === MIN_ZOOM ? { ...prev, zoom, x: 0, y: 0 } : { ...prev, zoom };
      });
    };
    stage.addEventListener("wheel", onWheel, { passive: false });
    return () => stage.removeEventListener("wheel", onWheel);
  }, []);

  const onKeyDown = (e) => {
    const actions = {
      "+": () => zoomBy(0.5),
      "=": () => zoomBy(0.5),
      "-": () => zoomBy(-0.5),
      0: () => setView(START),
      r: () => rotate(90),
      R: () => rotate(90),
      ArrowLeft: () => images.length > 1 && show(current - 1),
      ArrowRight: () => images.length > 1 && show(current + 1),
    };
    if (e.ctrlKey || e.metaKey || !actions[e.key]) return;
    e.preventDefault();
    actions[e.key]();
  };

  const startDrag = (e) => {
    if (view.zoom === MIN_ZOOM || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    dragFrom.current = { px: e.clientX, py: e.clientY, x: view.x, y: view.y };
    setDragging(true);
  };
  const moveDrag = (e) => {
    const from = dragFrom.current;
    if (!from) return;
    const x = from.x + e.clientX - from.px;
    const y = from.y + e.clientY - from.py;
    setView((prev) => ({ ...prev, x, y }));
  };
  const endDrag = () => {
    dragFrom.current = null;
    setDragging(false);
  };

  return createPortal(
    <div
      ref={panelRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-label={`Xem ảnh: ${image.title}`}
      onKeyDown={onKeyDown}
      className="fixed inset-0 z-[95] flex flex-col bg-slate-950/95 text-white outline-none animate-fade-in"
    >
      <div className="flex items-start justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold">{image.title}</p>
          {image.note && <p className="mt-0.5 truncate text-xs text-white/75">{image.note}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          {image.external && (
            <a
              href={image.src}
              target="_blank"
              rel="noreferrer"
              className="inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold text-white transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-brand-300"
            >
              <ExternalLink size={15} aria-hidden="true" />
              <span className="hidden sm:inline">Mở ảnh gốc</span>
              <span className="sr-only sm:hidden">Mở ảnh gốc</span>
            </a>
          )}
          <ToolButton label="Đóng (Esc)" onClick={onClose}>
            <X size={20} />
          </ToolButton>
        </div>
      </div>

      <div
        ref={stageRef}
        onPointerDown={startDrag}
        onPointerMove={moveDrag}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onDoubleClick={() => (view.zoom > MIN_ZOOM ? setView((prev) => ({ ...START, angle: prev.angle })) : zoomBy(1.5))}
        className={`relative flex min-h-0 flex-1 touch-none select-none items-center justify-center overflow-hidden ${
          view.zoom > MIN_ZOOM ? (dragging ? "cursor-grabbing" : "cursor-grab") : "cursor-zoom-in"
        }`}
      >
        {isBroken ? (
          <div className="flex flex-col items-center gap-2 text-sm text-white/80">
            <ImageOff size={28} aria-hidden="true" />
            Không tải được ảnh này.
          </div>
        ) : (
          <img
            key={image.src}
            src={image.src}
            alt={image.title}
            draggable={false}
            onError={() => setFailed((prev) => ({ ...prev, [image.src]: true }))}
            className={`max-h-full max-w-full object-contain ${dragging ? "" : "transition-transform duration-150"}`}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom}) rotate(${view.angle}deg)` }}
          />
        )}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1 px-4 py-3">
        {images.length > 1 && (
          <ToolButton label="Ảnh trước (←)" onClick={() => show(current - 1)}>
            <ChevronLeft size={20} />
          </ToolButton>
        )}
        <ToolButton label="Thu nhỏ (−)" onClick={() => zoomBy(-0.5)} disabled={view.zoom <= MIN_ZOOM}>
          <ZoomOut size={18} />
        </ToolButton>
        <button
          type="button"
          onClick={() => setView(START)}
          title="Về kích thước ban đầu (0)"
          className="h-10 min-w-16 cursor-pointer rounded-xl px-2 text-xs font-semibold tabular-nums transition hover:bg-white/15 focus-visible:outline-2 focus-visible:outline-brand-300"
        >
          {Math.round(view.zoom * 100)}%
        </button>
        <ToolButton label="Phóng to (+)" onClick={() => zoomBy(0.5)} disabled={view.zoom >= MAX_ZOOM}>
          <ZoomIn size={18} />
        </ToolButton>
        <ToolButton label="Xoay trái" onClick={() => rotate(-90)}>
          <RotateCcw size={18} />
        </ToolButton>
        <ToolButton label="Xoay phải (R)" onClick={() => rotate(90)}>
          <RotateCw size={18} />
        </ToolButton>
        {images.length > 1 && (
          <>
            <ToolButton label="Ảnh sau (→)" onClick={() => show(current + 1)}>
              <ChevronRight size={20} />
            </ToolButton>
            <span className="ml-1 text-xs text-white/75 tabular-nums">
              {current + 1}/{images.length}
            </span>
          </>
        )}
      </div>
    </div>,
    document.body,
  );
}
