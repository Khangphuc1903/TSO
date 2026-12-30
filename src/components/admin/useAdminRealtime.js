import { useEffect, useEffectEvent, useState } from "react";
import { createAppHub, startHubWithRetry } from "../../api/hub";

/**
 * Giữ một kết nối SignalR trong suốt thời gian mở trang Admin.
 * Trả về "connecting", "live" hoặc "reconnecting" để thanh trên cùng hiện trạng thái.
 * `onConnected` chạy mỗi lần nối được, kể cả nối lại, để tải bù phần đã bỏ lỡ.
 */
export function useAdminRealtime({ enabled, eventName, onEvent, onConnected }) {
  const [status, setStatus] = useState("connecting");
  const handleEvent = useEffectEvent((payload) => onEvent(payload));
  const handleConnected = useEffectEvent(() => onConnected());

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    const hub = createAppHub();
    const receive = (payload) => handleEvent(payload);
    const connected = () => {
      if (cancelled) return;
      setStatus("live");
      handleConnected();
    };
    const lost = () => {
      if (!cancelled) setStatus("reconnecting");
    };

    hub.on(eventName, receive);
    hub.onreconnecting(lost);
    hub.onreconnected(connected);
    hub.onclose(lost);
    const stopRetry = startHubWithRetry(hub, () => cancelled, connected);

    return () => {
      cancelled = true;
      stopRetry();
      hub.off(eventName, receive);
      hub.stop().catch(() => {});
    };
  }, [enabled, eventName]);

  return status;
}
