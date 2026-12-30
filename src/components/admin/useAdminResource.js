import { useCallback, useEffect, useRef, useState } from "react";
import { apiError } from "./adminHelpers";

const EMPTY = { key: null, data: null, error: "" };

/**
 * Một nguồn dữ liệu của trang Admin.
 * - Tải khi `active` bật lên hoặc `key` đổi, và mỗi lần gọi `reload()`.
 * - Tải lại cùng `key` thì dữ liệu đang hiện được giữ nguyên, kể cả khi lần tải lại bị lỗi.
 * - Kết quả của lần gọi cũ về trễ bị bỏ, nên bộ lọc đổi nhanh không hiện nhầm dữ liệu.
 */
export function useAdminResource(key, load, active = true) {
  const [state, setState] = useState(EMPTY);
  const lastRequest = useRef(0);
  const loader = useRef(load);

  useEffect(() => {
    loader.current = load;
  });

  const request = useCallback(async (requestKey) => {
    lastRequest.current += 1;
    const ticket = lastRequest.current;
    try {
      const data = await loader.current();
      if (ticket === lastRequest.current) setState({ key: requestKey, data, error: "" });
      return true;
    } catch (e) {
      if (ticket === lastRequest.current) {
        setState((prev) => ({
          key: requestKey,
          data: prev.key === requestKey ? prev.data : null,
          error: apiError(e, "Không tải được dữ liệu admin."),
        }));
      }
      return false;
    }
  }, []);

  useEffect(() => {
    if (active) request(key);
  }, [active, key, request]);

  const reload = useCallback(() => request(key), [key, request]);

  const mutate = useCallback((change) => {
    setState((prev) => (prev.data === null ? prev : { ...prev, data: change(prev.data) }));
  }, []);

  const settled = state.key === key;
  return {
    data: settled ? state.data : null,
    /** Dữ liệu gần nhất, kể cả của bộ lọc trước, để lọc tạm trong lúc chờ kết quả mới. */
    latest: state.data,
    error: settled ? state.error : "",
    loading: !settled,
    reload,
    mutate,
  };
}
