import { useRef } from "react";

const KEY_STEP = 24;

/**
 * Thanh kéo đổi kích cỡ một khung. Kéo bằng chuột, dùng phím mũi tên, hoặc bấm đúp để về mặc định.
 * `reverse`: khung nằm sau thanh kéo, nên kéo về phía trước là to ra.
 */
export default function PaneResizer({
  label,
  className = "",
  horizontal = false,
  reverse = false,
  min,
  getMax,
  getSize,
  onResize,
  onReset,
}) {
  const dragRef = useRef(null);
  const direction = reverse ? -1 : 1;

  const apply = (size, max) => onResize(Math.round(Math.min(Math.max(size, min), Math.max(max, min))));

  const onPointerDown = (event) => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = {
      start: horizontal ? event.pageY : event.pageX,
      size: getSize(),
      max: getMax(),
    };
  };

  const onPointerMove = (event) => {
    const drag = dragRef.current;
    if (!drag) return;
    const delta = (horizontal ? event.pageY : event.pageX) - drag.start;
    if (delta !== 0) apply(drag.size + delta * direction, drag.max);
  };

  const stop = () => {
    dragRef.current = null;
  };

  const onKeyDown = (event) => {
    const step = {
      [horizontal ? "ArrowUp" : "ArrowLeft"]: -KEY_STEP,
      [horizontal ? "ArrowDown" : "ArrowRight"]: KEY_STEP,
    }[event.key];
    if (!step) return;
    event.preventDefault();
    apply(getSize() + step * direction, getMax());
  };

  return (
    <div
      role="separator"
      tabIndex={0}
      aria-label={label}
      aria-orientation={horizontal ? "horizontal" : "vertical"}
      title={`${label} (bấm đúp để về mặc định)`}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={stop}
      onPointerCancel={stop}
      onDoubleClick={onReset}
      onKeyDown={onKeyDown}
      className={`group touch-none select-none items-center justify-center outline-none ${
        horizontal ? "h-4 w-full cursor-row-resize" : "h-full min-h-40 w-4 cursor-col-resize"
      } ${className}`}
    >
      <span
        className={`rounded-full bg-slate-300 transition-colors group-hover:bg-brand-500 group-focus-visible:bg-brand-600 group-active:bg-brand-600 ${
          horizontal ? "h-1 w-12" : "sticky top-1/2 h-12 w-1"
        }`}
      />
    </div>
  );
}
