import { HubConnectionBuilder, HubConnectionState, LogLevel } from "@microsoft/signalr";
import { API_ORIGIN } from "./axiosClient";

export function createAppHub() {
  return new HubConnectionBuilder()
    .withUrl(`${API_ORIGIN}/hubs/app`, {
      accessTokenFactory: () => sessionStorage.getItem("token") || localStorage.getItem("token") || "",
    })
    .withAutomaticReconnect([0, 2000, 5000, 10000, 20000, 30000])
    .configureLogging(LogLevel.Warning)
    .build();
}

export function startHubWithRetry(hub, isCancelled, onConnected) {
  let retryTimer = null;
  let attempt = 0;

  const tryStart = async () => {
    if (isCancelled() || hub.state !== HubConnectionState.Disconnected) return;
    try {
      await hub.start();
      attempt = 0;
      if (!isCancelled()) onConnected?.();
    } catch {
      if (isCancelled()) return;
      attempt += 1;
      const delay = Math.min(2000 * attempt, 15000);
      clearTimeout(retryTimer);
      retryTimer = setTimeout(tryStart, delay);
    }
  };

  const onTokenRefreshed = () => {
    if (!isCancelled() && hub.state === HubConnectionState.Disconnected) {
      attempt = 0;
      clearTimeout(retryTimer);
      tryStart();
    }
  };

  window.addEventListener("token-refreshed", onTokenRefreshed);
  hub.onclose(() => {
    if (!isCancelled()) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(tryStart, 3000);
    }
  });

  tryStart();

  return () => {
    clearTimeout(retryTimer);
    window.removeEventListener("token-refreshed", onTokenRefreshed);
  };
}
