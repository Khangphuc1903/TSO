export function formatVnd(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "0 ₫";
  return `${Math.round(n).toLocaleString("vi-VN")} ₫`;
}

export function fileHref(path, origin) {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  const base = origin || "";
  return `${base}${path.startsWith("/") ? "" : "/"}${path}`;
}

export function slotHours(slot) {
  if (!slot?.startTime || !slot?.endTime) return 1;
  const [sh, sm] = String(slot.startTime).split(":").map(Number);
  const [eh, em] = String(slot.endTime).split(":").map(Number);
  const hours = (eh * 60 + (em || 0) - (sh * 60 + (sm || 0))) / 60;
  return hours > 0 ? hours : 1;
}

const VN_TIME_ZONE = "Asia/Ho_Chi_Minh";

function vnParts(value) {
  if (!value) return null;
  let input = value;
  if (typeof value === "string") {
    const text = value.trim();
    const hasTime = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(text);
    const hasZone = /([zZ]|[+-]\d{2}:?\d{2})$/.test(text);
    // Server lưu UTC; chuỗi thiếu múi giờ được hiểu là UTC.
    input = hasTime && !hasZone ? `${text.replace(" ", "T")}Z` : text;
  }
  const date = new Date(input);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: VN_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  return Object.fromEntries(parts.map((p) => [p.type, p.value]));
}

/** Thời điểm theo giờ Việt Nam, dạng "HH:mm dd/MM/yyyy". */
export function formatDateTimeVN(value) {
  const p = vnParts(value);
  return p ? `${p.hour}:${p.minute} ${p.day}/${p.month}/${p.year}` : "";
}

/** Giờ Việt Nam dạng "HH:mm", dùng cho tin nhắn. */
export function formatTimeVN(value) {
  const p = vnParts(value);
  return p ? `${p.hour}:${p.minute}` : "";
}

/** Ngày dạng "dd/MM/yyyy". Chuỗi chỉ có ngày (yyyy-MM-dd) giữ nguyên ngày, không đổi múi giờ. */
export function formatDateVN(value) {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(value ?? "").trim());
  if (dateOnly) return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  const p = vnParts(value);
  return p ? `${p.day}/${p.month}/${p.year}` : "";
}
