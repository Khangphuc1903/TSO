import { useCallback, useEffect, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import {
  Download,
  Eraser,
  Hand,
  Highlighter,
  ImageOff,
  ImagePlus,
  Maximize2,
  MoveUpRight,
  Pencil,
  Square,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import ConfirmModal from "./ui/ConfirmModal";
import {
  BOARD_HEIGHT,
  BOARD_WIDTH,
  MAX_POINTS,
  drawBackground,
  drawOp,
  emptyBoard,
  fontSizeOf,
  mergeOps,
  normalizeOp,
  splitState,
} from "../utils/whiteboard";

const COLORS = [
  { value: "#ef4444", label: "Đỏ" },
  { value: "#2563eb", label: "Xanh dương" },
  { value: "#111827", label: "Đen" },
];
const SIZES = [2, 4, 8];
const TOOLS = [
  { id: "pen", label: "Bút vẽ", icon: Pencil },
  { id: "highlight", label: "Bút highlight", icon: Highlighter },
  { id: "eraser", label: "Tẩy", icon: Eraser },
  { id: "rect", label: "Khung chữ nhật", icon: Square },
  { id: "arrow", label: "Mũi tên", icon: MoveUpRight },
  { id: "text", label: "Thêm chữ", icon: Type },
  { id: "pan", label: "Kéo di chuyển bảng (hoặc giữ Space)", icon: Hand },
];
const FREEHAND = new Set(["pen", "highlight", "eraser"]);
const MIN_DISTANCE = 0.0015;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3;
const ZOOM_STEP = 0.25;
const VIEWPORT_PAD = 16;

const round = (n) => Math.round(Math.min(1, Math.max(0, n)) * 10000) / 10000;
const clampZoom = (z) => Math.round(Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z)) * 100) / 100;
const actionOf = (kind) => (FREEHAND.has(kind) ? "stroke" : kind);
const isTypingTarget = (el) =>
  el instanceof HTMLElement &&
  (el.tagName === "INPUT" || el.tagName === "TEXTAREA" || el.tagName === "SELECT" || el.isContentEditable);

/**
 * Bảng trắng dùng chung của phòng SOS.
 * `onAction(type, payload)` gửi thao tác cho bên kia; thao tác nhận về đi vào qua `ref.receive(type, payload)`.
 */
export default function SosWhiteboard({ ref, userId, imageUrl, disabled, onAction, className = "h-[520px]" }) {
  const [tool, setTool] = useState("pen");
  const [color, setColor] = useState(COLORS[0].value);
  const [size, setSize] = useState(SIZES[1]);
  const [zoom, setZoom] = useState(1);
  const [spacePan, setSpacePan] = useState(false);
  const [panning, setPanning] = useState(false);
  const [draft, setDraft] = useState(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const [message, setMessage] = useState("");
  // Bản tóm tắt để vẽ lại nút bấm; dữ liệu nét vẽ nằm trong boardRef.
  const [summary, setSummary] = useState({ total: 0, mine: 0, bg: false });

  const viewportRef = useRef(null);
  const stageRef = useRef(null);
  const bgCanvas = useRef(null);
  const inkCanvas = useRef(null);
  const cacheRef = useRef(null);
  const boardRef = useRef(emptyBoard());
  const imageRef = useRef(null);
  const activeRef = useRef(null);
  const panRef = useRef(null);
  const frameRef = useRef(0);
  const draftRef = useRef(null);
  const zoomRef = useRef(1);
  const zoomAnchorRef = useRef(null);

  const paintInk = useCallback(() => {
    const ctx = inkCanvas.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    if (cacheRef.current) ctx.drawImage(cacheRef.current, 0, 0);
    if (activeRef.current) drawOp(ctx, activeRef.current.op);
  }, []);

  const paintBackground = useCallback(() => {
    const ctx = bgCanvas.current?.getContext("2d");
    if (ctx) drawBackground(ctx, boardRef.current.bg ? imageRef.current : null);
  }, []);

  const refresh = useCallback(() => {
    if (!cacheRef.current) {
      cacheRef.current = document.createElement("canvas");
      cacheRef.current.width = BOARD_WIDTH;
      cacheRef.current.height = BOARD_HEIGHT;
    }
    const ctx = cacheRef.current.getContext("2d");
    ctx.clearRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
    const board = boardRef.current;
    board.ops.forEach((op) => drawOp(ctx, op));
    paintInk();
    setSummary({
      total: board.ops.length,
      mine: board.ops.filter((op) => op.by === userId).length,
      bg: board.bg,
    });
  }, [paintInk, userId]);

  useEffect(() => {
    paintBackground();
    refresh();
    return () => cancelAnimationFrame(frameRef.current);
  }, [paintBackground, refresh]);

  useEffect(() => {
    imageRef.current = null;
    if (!imageUrl) return undefined;
    let cancelled = false;
    const image = new Image();
    // Cần CORS thì canvas mới xuất được PNG. Tham số "wb" tránh dùng lại bản ảnh đã cache không kèm CORS.
    image.crossOrigin = "anonymous";
    image.onload = () => {
      if (cancelled) return;
      imageRef.current = image;
      paintBackground();
    };
    image.onerror = () => {
      if (!cancelled) setMessage("Không tải được ảnh đề bài vào bảng.");
    };
    image.src = `${imageUrl}${imageUrl.includes("?") ? "&" : "?"}wb=1`;
    return () => {
      cancelled = true;
    };
  }, [imageUrl, paintBackground]);

  const applyBackground = useCallback(
    (on, version) => {
      const board = boardRef.current;
      if (version <= board.bgVersion) return;
      board.bgVersion = version;
      board.bg = on;
      paintBackground();
      setSummary((s) => ({ ...s, bg: on }));
    },
    [paintBackground]
  );

  const applyClear = useCallback((epoch) => {
    const board = boardRef.current;
    if (!Number.isInteger(epoch) || epoch <= board.epoch) return;
    board.epoch = epoch;
    board.ops = board.ops.filter((op) => op.epoch >= epoch);
    board.removed.clear();
    refresh();
  }, [refresh]);

  const sendState = useCallback(() => {
    splitState(boardRef.current).forEach((part) => onAction("sync-state", part));
  }, [onAction]);

  useImperativeHandle(
    ref,
    () => ({
      /** Gọi mỗi khi vào phòng hoặc kết nối lại: xin nét vẽ của bên kia và gửi phần mình đang có. */
      sync() {
        onAction("sync-request", {});
        const board = boardRef.current;
        if (board.ops.length || board.epoch || board.bgVersion) sendState();
      },
      receive(type, payload) {
        const board = boardRef.current;
        if (type === "sync-request") {
          sendState();
        } else if (type === "sync-state") {
          applyClear(payload?.epoch);
          if (Array.isArray(payload?.removed)) payload.removed.forEach((id) => board.removed.add(String(id)));
          board.ops = board.ops.filter((op) => !board.removed.has(op.id));
          mergeOps(board, Array.isArray(payload?.ops) ? payload.ops.map(normalizeOp) : []);
          if (Number.isInteger(payload?.bgVersion)) applyBackground(Boolean(payload.bg), payload.bgVersion);
          refresh();
        } else if (type === "undo") {
          const id = String(payload?.id || "");
          board.removed.add(id);
          board.ops = board.ops.filter((op) => op.id !== id);
          refresh();
        } else if (type === "clear") {
          applyClear(payload?.epoch);
        } else if (type === "set-bg") {
          if (Number.isInteger(payload?.version)) applyBackground(Boolean(payload.on), payload.version);
        } else {
          mergeOps(board, [normalizeOp(payload)]);
          refresh();
        }
      },
    }),
    [applyBackground, applyClear, onAction, refresh, sendState]
  );

  const newOp = (kind, data) => ({ kind, color, size, ...data });

  const commit = (draftOp) => {
    const board = boardRef.current;
    const op = {
      ...draftOp,
      id: `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`,
      by: userId,
      n: board.ops.reduce((max, item) => Math.max(max, item.n), 0) + 1,
      epoch: board.epoch,
    };
    mergeOps(board, [op]);
    onAction(actionOf(op.kind), op);
    refresh();
  };

  const pointOf = (event) => {
    const box = inkCanvas.current.getBoundingClientRect();
    return [round((event.clientX - box.left) / box.width), round((event.clientY - box.top) / box.height)];
  };

  const schedulePaint = () => {
    cancelAnimationFrame(frameRef.current);
    frameRef.current = requestAnimationFrame(paintInk);
  };

  const zoomTo = useCallback((nextZoom, clientPoint = null) => {
    const target = clampZoom(nextZoom);
    if (target === zoomRef.current) return;
    const vp = viewportRef.current;
    const stage = stageRef.current;
    if (vp && stage) {
      const vpRect = vp.getBoundingClientRect();
      const stageRect = stage.getBoundingClientRect();
      const vx = clientPoint ? clientPoint.x - vpRect.left : vpRect.width / 2;
      const vy = clientPoint ? clientPoint.y - vpRect.top : vpRect.height / 2;
      if (stageRect.width > 0 && stageRect.height > 0) {
        zoomAnchorRef.current = {
          u: (vpRect.left + vx - stageRect.left) / stageRect.width,
          v: (vpRect.top + vy - stageRect.top) / stageRect.height,
          vx,
          vy,
        };
      }
    }
    setZoom(target);
  }, []);

  const zoomIn = () => zoomTo(Math.floor((zoomRef.current + 0.05) / ZOOM_STEP + 1) * ZOOM_STEP);
  const zoomOut = () => zoomTo(Math.ceil((zoomRef.current - 0.05) / ZOOM_STEP - 1) * ZOOM_STEP);
  const fitToViewport = () => {
    const vp = viewportRef.current;
    if (!vp) return;
    const availW = Math.max(120, vp.clientWidth - VIEWPORT_PAD * 2);
    const availH = Math.max(90, vp.clientHeight - VIEWPORT_PAD * 2);
    zoomAnchorRef.current = null;
    setZoom(clampZoom(Math.min(availW / BOARD_WIDTH, availH / BOARD_HEIGHT)));
  };

  useLayoutEffect(() => {
    zoomRef.current = zoom;
    const anchor = zoomAnchorRef.current;
    zoomAnchorRef.current = null;
    const vp = viewportRef.current;
    const stage = stageRef.current;
    if (!anchor || !vp || !stage) return;
    const vpRect = vp.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const curX = stageRect.left + anchor.u * stageRect.width;
    const curY = stageRect.top + anchor.v * stageRect.height;
    vp.scrollLeft += curX - (vpRect.left + anchor.vx);
    vp.scrollTop += curY - (vpRect.top + anchor.vy);
  }, [zoom]);

  useEffect(() => {
    const vp = viewportRef.current;
    if (!vp) return undefined;
    const onWheel = (event) => {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      const factor = event.deltaY < 0 ? 1.12 : 1 / 1.12;
      zoomTo(zoomRef.current * factor, { x: event.clientX, y: event.clientY });
    };
    vp.addEventListener("wheel", onWheel, { passive: false });
    return () => vp.removeEventListener("wheel", onWheel);
  }, [zoomTo]);

  const hoveringViewportRef = useRef(false);

  useEffect(() => {
    const onKeyDown = (event) => {
      if (event.code !== "Space" || event.repeat || !hoveringViewportRef.current) return;
      if (isTypingTarget(event.target) || event.target?.tagName === "BUTTON" || event.target?.tagName === "A") return;
      event.preventDefault();
      setSpacePan(true);
    };
    const onKeyUp = (event) => {
      if (event.code === "Space") setSpacePan(false);
    };
    const onBlur = () => setSpacePan(false);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, []);

  const startPan = (event) => {
    const vp = viewportRef.current;
    if (!vp) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    panRef.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: vp.scrollLeft,
      top: vp.scrollTop,
    };
    setPanning(true);
  };

  const onPointerDown = (event) => {
    if (!event.isPrimary) return;
    if (event.button === 1 || (event.button === 0 && (tool === "pan" || spacePan))) {
      startPan(event);
      return;
    }
    if (disabled || event.button !== 0) return;
    if (tool === "text") {
      // Giữ focus cho ô nhập sắp hiện ra.
      event.preventDefault();
      commitDraft();
      const [x, y] = pointOf(event);
      draftRef.current = { x, y, text: "" };
      setDraft(draftRef.current);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = pointOf(event);
    activeRef.current = {
      pointerId: event.pointerId,
      op: newOp(tool, { pts: FREEHAND.has(tool) ? [...point] : [...point, ...point] }),
    };
    schedulePaint();
  };

  const onPointerMove = (event) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      const vp = viewportRef.current;
      if (vp) {
        vp.scrollLeft = pan.left - (event.clientX - pan.x);
        vp.scrollTop = pan.top - (event.clientY - pan.y);
      }
      return;
    }
    const active = activeRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    const [x, y] = pointOf(event);
    const { op } = active;
    if (!FREEHAND.has(op.kind)) {
      op.pts = [op.pts[0], op.pts[1], x, y];
    } else {
      const count = op.pts.length;
      if (Math.hypot(x - op.pts[count - 2], y - op.pts[count - 1]) < MIN_DISTANCE) return;
      op.pts.push(x, y);
      if (op.pts.length >= MAX_POINTS * 2) {
        // Nét quá dài: chốt đoạn này rồi vẽ tiếp từ đúng điểm cuối.
        activeRef.current = null;
        commit(op);
        activeRef.current = { pointerId: event.pointerId, op: newOp(op.kind, { pts: [x, y] }) };
      }
    }
    schedulePaint();
  };

  const onPointerEnd = (event) => {
    const pan = panRef.current;
    if (pan && pan.pointerId === event.pointerId) {
      panRef.current = null;
      setPanning(false);
      return;
    }
    const active = activeRef.current;
    if (!active || active.pointerId !== event.pointerId) return;
    activeRef.current = null;
    const { op } = active;
    const [x1, y1, x2, y2] = op.pts;
    const tooSmall = !FREEHAND.has(op.kind) && Math.hypot(x2 - x1, y2 - y1) < 0.008;
    if (tooSmall || disabled) schedulePaint();
    else commit(op);
  };

  const commitDraft = () => {
    const current = draftRef.current;
    draftRef.current = null;
    setDraft(null);
    const text = current?.text.trim();
    if (text && !disabled) commit(newOp("text", { pts: [current.x, current.y], text }));
  };

  const undo = () => {
    const board = boardRef.current;
    const last = board.ops.findLast((op) => op.by === userId);
    if (!last) return;
    board.removed.add(last.id);
    board.ops = board.ops.filter((op) => op !== last);
    onAction("undo", { id: last.id });
    refresh();
  };

  const clear = () => {
    setConfirmClear(false);
    const epoch = boardRef.current.epoch + 1;
    applyClear(epoch);
    onAction("clear", { epoch });
  };

  const toggleBackground = () => {
    if (!summary.bg && !imageRef.current) {
      setMessage("Ảnh đề bài chưa tải xong, hãy thử lại sau giây lát.");
      return;
    }
    setMessage("");
    const version = boardRef.current.bgVersion + 1;
    applyBackground(!summary.bg, version);
    onAction("set-bg", { on: boardRef.current.bg, version });
  };

  const download = () => {
    const output = document.createElement("canvas");
    output.width = BOARD_WIDTH;
    output.height = BOARD_HEIGHT;
    const ctx = output.getContext("2d");
    ctx.drawImage(bgCanvas.current, 0, 0);
    ctx.drawImage(inkCanvas.current, 0, 0);
    output.toBlob((blob) => {
      if (!blob) {
        setMessage("Không xuất được ảnh PNG.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `bang-trang-sos-${Date.now()}.png`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, "image/png");
  };

  const buttonClass = (active) =>
    `grid h-9 w-9 shrink-0 place-items-center rounded-lg transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
      active ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100"
    }`;
  const divider = <span className="mx-1 h-6 w-px bg-slate-200" aria-hidden="true" />;

  const panActive = tool === "pan" || spacePan;
  const canvasInteractionClass = panning
    ? "touch-none cursor-grabbing"
    : panActive
      ? "touch-none cursor-grab"
      : disabled
        ? "cursor-not-allowed"
        : `touch-none ${tool === "text" ? "cursor-text" : "cursor-crosshair"}`;
  const stageWidth = Math.round(BOARD_WIDTH * zoom);
  const stageHeight = Math.round(BOARD_HEIGHT * zoom);
  const zoomPercent = Math.round(zoom * 100);

  return (
    <section
      aria-label="Bảng trắng SOS"
      className={`flex flex-col overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-lg ${className}`}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-1 border-b border-slate-100 p-2">
        {TOOLS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            title={label}
            aria-label={label}
            aria-pressed={tool === id}
            disabled={disabled && id !== "pan"}
            onClick={() => setTool(id)}
            className={buttonClass(tool === id)}
          >
            <Icon size={18} />
          </button>
        ))}
        {divider}
        {COLORS.map((c) => (
          <button
            key={c.value}
            type="button"
            title={`Màu ${c.label.toLowerCase()}`}
            aria-label={`Màu ${c.label.toLowerCase()}`}
            aria-pressed={color === c.value}
            disabled={disabled}
            onClick={() => setColor(c.value)}
            className={`grid h-9 w-9 place-items-center rounded-lg disabled:opacity-40 ${
              color === c.value ? "bg-slate-100 ring-2 ring-brand-500" : "hover:bg-slate-100"
            }`}
          >
            <span className="h-5 w-5 rounded-full" style={{ backgroundColor: c.value }} />
          </button>
        ))}
        {divider}
        {SIZES.map((s) => (
          <button
            key={s}
            type="button"
            title={`Độ dày ${s}px`}
            aria-label={`Độ dày ${s}px`}
            aria-pressed={size === s}
            disabled={disabled}
            onClick={() => setSize(s)}
            className={buttonClass(size === s)}
          >
            <span className="w-5 rounded-full bg-current" style={{ height: s }} />
          </button>
        ))}
        {divider}
        <button
          type="button"
          title="Hoàn tác nét của bạn"
          aria-label="Hoàn tác nét của bạn"
          disabled={disabled || summary.mine === 0}
          onClick={undo}
          className={buttonClass(false)}
        >
          <Undo2 size={18} />
        </button>
        <button
          type="button"
          title="Xóa hết nét vẽ"
          aria-label="Xóa hết nét vẽ"
          disabled={disabled || summary.total === 0}
          onClick={() => setConfirmClear(true)}
          className={buttonClass(false)}
        >
          <Trash2 size={18} />
        </button>
        <button
          type="button"
          title="Tải ảnh PNG"
          aria-label="Tải ảnh PNG"
          onClick={download}
          className={buttonClass(false)}
        >
          <Download size={18} />
        </button>
        {divider}
        <div className="inline-flex items-center gap-0.5" role="group" aria-label="Thu phóng bảng trắng">
          <button
            type="button"
            title="Thu nhỏ (Ctrl + cuộn xuống)"
            aria-label="Thu nhỏ"
            disabled={zoom <= MIN_ZOOM}
            onClick={zoomOut}
            className={buttonClass(false)}
          >
            <ZoomOut size={18} />
          </button>
          <button
            type="button"
            title="Đặt lại 100%"
            aria-label={`Mức thu phóng ${zoomPercent}%, bấm để đặt lại 100%`}
            onClick={() => zoomTo(1)}
            className="h-9 min-w-[3.25rem] rounded-lg px-1.5 text-xs font-semibold tabular-nums text-slate-700 transition-colors hover:bg-slate-100"
          >
            {zoomPercent}%
          </button>
          <button
            type="button"
            title="Phóng to (Ctrl + cuộn lên)"
            aria-label="Phóng to"
            disabled={zoom >= MAX_ZOOM}
            onClick={zoomIn}
            className={buttonClass(false)}
          >
            <ZoomIn size={18} />
          </button>
          <button
            type="button"
            title="Vừa khung nhìn"
            aria-label="Vừa khung nhìn"
            onClick={fitToViewport}
            className={buttonClass(false)}
          >
            <Maximize2 size={16} />
          </button>
        </div>
        {imageUrl && (
          <button
            type="button"
            disabled={disabled}
            onClick={toggleBackground}
            className="ml-auto inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            {summary.bg ? <ImageOff size={16} /> : <ImagePlus size={16} />}
            {summary.bg ? "Bỏ ảnh đề bài" : "Nạp ảnh đề bài"}
          </button>
        )}
      </div>

      {message && <p role="status" className="shrink-0 bg-amber-50 px-3 py-2 text-xs text-amber-800">{message}</p>}

      <div className="relative flex-1 min-h-0">
        <div
          ref={viewportRef}
          onPointerEnter={() => {
            hoveringViewportRef.current = true;
          }}
          onPointerLeave={() => {
            hoveringViewportRef.current = false;
          }}
          className="wb-scroll h-full w-full overflow-auto bg-slate-100/80"
        >
          <div className="grid h-max w-max min-h-full min-w-full place-items-center p-4">
            <div
              ref={stageRef}
              className="relative shrink-0 bg-white shadow-sm ring-1 ring-slate-200"
              style={{
                width: `${stageWidth}px`,
                height: `${stageHeight}px`,
                containerType: "inline-size",
              }}
            >
              <canvas ref={bgCanvas} width={BOARD_WIDTH} height={BOARD_HEIGHT} className="absolute inset-0 h-full w-full" />
              <canvas
                ref={inkCanvas}
                width={BOARD_WIDTH}
                height={BOARD_HEIGHT}
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerEnd}
                onPointerCancel={onPointerEnd}
                className={`absolute inset-0 h-full w-full ${canvasInteractionClass}`}
              />
              {draft && !disabled && (
                <input
                  autoFocus
                  aria-label="Nội dung chữ trên bảng"
                  value={draft.text}
                  maxLength={200}
                  onChange={(e) => {
                    draftRef.current = { ...draftRef.current, text: e.target.value };
                    setDraft(draftRef.current);
                  }}
                  onBlur={commitDraft}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && !e.nativeEvent.isComposing) commitDraft();
                    if (e.key === "Escape") {
                      draftRef.current = null;
                      setDraft(null);
                    }
                  }}
                  className="absolute min-w-24 border border-dashed border-brand-500 bg-white/80 px-0.5 font-semibold leading-tight outline-none"
                  style={{
                    left: `${draft.x * 100}%`,
                    top: `${draft.y * 100}%`,
                    maxWidth: `${(1 - draft.x) * 100}%`,
                    color,
                    fontSize: `${(fontSizeOf(size) / BOARD_WIDTH) * 100}cqw`,
                  }}
                />
              )}
            </div>
          </div>
        </div>
        {disabled && (
          <p className="pointer-events-none absolute left-1/2 top-3 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-slate-900/75 px-3 py-1 text-xs font-medium text-white">
            Phiên đã kết thúc, bảng đã khóa
          </p>
        )}
      </div>

      <ConfirmModal
        isOpen={confirmClear && !disabled}
        onClose={() => setConfirmClear(false)}
        onConfirm={clear}
        title="Xóa hết nét vẽ?"
        message="Nét vẽ của cả hai bên sẽ bị xóa và không khôi phục được. Ảnh đề bài vẫn giữ nguyên."
        confirmLabel="Xóa hết"
      />
    </section>
  );
}
