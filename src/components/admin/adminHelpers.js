import { API_ORIGIN } from "../../api/axiosClient";
import { VIETNAMESE_BANKS } from "../BankAccountManager";

export function apiError(error, fallback) {
  return error?.response?.data?.message || fallback;
}

export function mediaUrl(path) {
  if (!path) return "";
  return path.startsWith("http") ? path : `${API_ORIGIN}${path}`;
}

/** QR VietQR đã điền sẵn số tiền và nội dung; thiếu thông tin ngân hàng thì dùng ảnh QR người nhận tự tải lên. */
export function recipientQr({ bankCode, accountNumber, accountName, qrCodeUrl, amount, label }) {
  const bank = VIETNAMESE_BANKS.find((item) => item.code === bankCode);
  const rounded = Math.round(Number(amount) || 0);
  if (bank && accountNumber && rounded > 0) {
    const info = encodeURIComponent((label || "TSG").slice(0, 25));
    const name = encodeURIComponent(accountName || "");
    return `https://img.vietqr.io/image/${bank.bin}-${accountNumber}-compact2.png?amount=${rounded}&addInfo=${info}&accountName=${name}`;
  }
  return mediaUrl(qrCodeUrl);
}

/** 500000 -> "500k", 2500000 -> "2,5tr", 1000000000 -> "1 tỷ". */
export function compactVnd(value) {
  const n = Number(value) || 0;
  const short = (x) => x.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  if (Math.abs(n) >= 1e9) return `${short(n / 1e9)} tỷ`;
  if (Math.abs(n) >= 1e6) return `${short(n / 1e6)}tr`;
  if (Math.abs(n) >= 1e3) return `${short(n / 1e3)}k`;
  return short(n);
}

export function percentOf(part, total) {
  const whole = Number(total) || 0;
  if (whole <= 0) return null;
  return ((Number(part) || 0) / whole) * 100;
}

export function formatPercent(value, digits = 1) {
  return `${Number(value).toLocaleString("vi-VN", { maximumFractionDigits: digits })}%`;
}

/** Mức tăng so với tháng trước; tháng trước bằng 0 thì không chia được nên chỉ ghi "Mới phát sinh". */
export function growthOf(current, previous) {
  const now = Number(current) || 0;
  if (previous === undefined || previous === null) return { trend: "none", label: "Chưa có kỳ trước" };
  const before = Number(previous) || 0;
  if (before === 0) return now > 0 ? { trend: "up", label: "Mới phát sinh" } : { trend: "none", label: "Chưa có doanh số" };
  const rate = ((now - before) / before) * 100;
  if (Math.abs(rate) < 0.05) return { trend: "none", label: "Không đổi" };
  return { trend: rate > 0 ? "up" : "down", label: `${rate > 0 ? "+" : "−"}${formatPercent(Math.abs(rate))}` };
}

/** Các mốc chẵn cho trục tung, mốc cuối luôn lớn hơn hoặc bằng `max`. */
export function niceTicks(max, count = 4) {
  if (!(max > 0)) return [0];
  const rough = max / count;
  const base = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * base).find((s) => s >= rough);
  const ticks = [];
  for (let i = 0; ticks.length === 0 || ticks[ticks.length - 1] < max; i += 1) ticks.push(i * step);
  return ticks;
}

function cleanName(name) {
  return String(name || "").normalize("NFC").trim().replace(/\s+/g, " ").toLocaleLowerCase("vi");
}

function withoutAccents(name) {
  return cleanName(name).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d");
}

/** "match", "accent" (chỉ khác dấu), "mismatch" hoặc "unknown" khi thiếu một bên. */
export function compareNames(registered, scanned) {
  const a = cleanName(registered);
  const b = cleanName(scanned);
  if (!a || !b) return "unknown";
  if (a === b) return "match";
  return withoutAccents(a) === withoutAccents(b) ? "accent" : "mismatch";
}

/** Backend đã quy điểm về thang 0–100 trước khi lưu: 0.8 nghĩa là 0,8%, không được nhân 100 thêm lần nữa. */
export function faceScorePercent(score) {
  if (score === null || score === undefined || score === "") return null;
  const n = Number(score);
  return Number.isFinite(n) ? n : null;
}

export function faceLevel(percent) {
  if (percent === null) return "unknown";
  if (percent >= 85) return "high";
  return percent >= 60 ? "medium" : "low";
}

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|jfif)$/;
const FILE_EXT = /\.(pdf|docx?|xlsx?|zip|rar|mp4)$/;

/** Bằng chứng có thể là ảnh, tệp, liên kết ngoài hoặc chỉ là chữ người báo cáo gõ vào. */
export function readEvidence(evidence) {
  const raw = String(evidence || "").trim();
  if (!raw) return null;
  const isRelative = raw.startsWith("/");
  if (!isRelative && !/^https?:\/\//i.test(raw)) return { kind: "text", text: raw };
  const url = isRelative ? `${API_ORIGIN}${raw}` : raw;
  const path = raw.split(/[?#]/)[0].toLowerCase();
  const name = raw.split(/[?#]/)[0].split("/").pop() || raw;
  if (IMAGE_EXT.test(path) || path.includes("/image/upload/")) return { kind: "image", url, name };
  return { kind: FILE_EXT.test(path) ? "file" : "link", url, name };
}

/** Cùng cách xếp nhóm với CategorizeDifficulty của backend, vì dữ liệu cũ ghi "Vận dụng", "Nâng cao", "Sư phạm"... */
export function difficultyLevel(value) {
  const d = String(value || "").trim().toLowerCase();
  if (["dễ", "easy", "nhận biết", "thông hiểu"].some((word) => d.includes(word))) return "Easy";
  if (["khó", "hard", "nâng cao", "sư phạm", "tình huống", "bảo vệ", "quy tắc an toàn"].some((word) => d.includes(word))) return "Hard";
  return "Medium";
}

export function initialsOf(name) {
  const words = String(name || "").trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "?";
  const letters = words.length === 1 ? words[0].slice(0, 1) : words[0][0] + words[words.length - 1][0];
  return letters.toLocaleUpperCase("vi");
}

const AVATAR_TONES = [
  "bg-teal-100 text-teal-800",
  "bg-sky-100 text-sky-800",
  "bg-violet-100 text-violet-800",
  "bg-amber-100 text-amber-800",
  "bg-rose-100 text-rose-800",
  "bg-emerald-100 text-emerald-800",
  "bg-indigo-100 text-indigo-800",
  "bg-orange-100 text-orange-800",
];

export function avatarTone(name) {
  let hash = 0;
  for (const char of String(name || "")) hash = (hash * 31 + char.codePointAt(0)) % 9973;
  return AVATAR_TONES[hash % AVATAR_TONES.length];
}

/** "001203004567" -> "001 203 004 567" cho dễ đối chiếu với ảnh. */
export function groupDigits(value) {
  return String(value || "").replace(/(\d{3})(?=\d)/g, "$1 ");
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Trang mở qua http://<IP mạng LAN> không có navigator.clipboard.
    const area = document.createElement("textarea");
    area.value = text;
    area.setAttribute("readonly", "");
    area.style.position = "fixed";
    area.style.opacity = "0";
    document.body.appendChild(area);
    area.select();
    const copied = document.execCommand("copy");
    area.remove();
    return copied;
  }
}

const listOf = (value) => (Array.isArray(value) ? value : []);

/** Backend bản cũ trả về một mảng thanh toán thay vì ba danh sách; vẫn đọc được để Admin không bị chặn. */
export function normalizePayouts(data) {
  if (!Array.isArray(data)) {
    return {
      tutorPayouts: listOf(data?.tutorPayouts),
      bookingRefunds: listOf(data?.bookingRefunds),
      sosRefunds: listOf(data?.sosRefunds),
      legacyMode: false,
    };
  }
  return {
    tutorPayouts: data
      .filter((row) => !["Cancelled", "Rejected"].includes(row.bookingStatus) && Number(row.tutorShare) > 0)
      .map((row) => ({ ...row, kind: "booking", id: row.paymentId })),
    bookingRefunds: data.flatMap((row) =>
      (row.refunds || []).map((refund) => ({
        ...refund,
        paymentId: row.paymentId,
        bookingId: row.bookingId,
        subjectName: row.subjectName,
        studentName: row.studentName,
        tutorName: row.tutorName,
        paidAmount: row.amount,
        refundAmount: refund.amount,
        cancelledByRole: row.bookingStatus === "Rejected" ? "Tutor" : "Student",
      })),
    ),
    sosRefunds: [],
    legacyMode: true,
  };
}
