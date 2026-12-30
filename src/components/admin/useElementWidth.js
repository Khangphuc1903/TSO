import { useEffect, useRef, useState } from "react";

/** Bề rộng thật của phần tử, để biểu đồ SVG vẽ đúng pixel ở mọi màn hình thay vì co giãn cả chữ. */
export function useElementWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const element = ref.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) => setWidth(Math.round(entry.contentRect.width)));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return [ref, width];
}
