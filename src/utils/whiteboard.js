// Dữ liệu và cách vẽ của bảng trắng SOS. Tọa độ luôn chuẩn hóa về [0..1] theo khung 4:3 cố định,
// nên hai màn hình khác kích thước vẫn thấy nét ở cùng vị trí.

export const BOARD_WIDTH = 1600;
export const BOARD_HEIGHT = 1200;
export const MAX_POINTS = 800;

const MAX_OPS = 5000;
const MAX_TEXT = 200;
const STATE_PART_LENGTH = 12000;
const MIN_POINTS = { pen: 1, highlight: 1, eraser: 1, rect: 2, arrow: 2, text: 1 };
const FONT = { 2: 32, 4: 48, 8: 72 };

export const fontSizeOf = (size) => FONT[size] || FONT[4];

export function emptyBoard() {
  return { ops: [], removed: new Set(), epoch: 0, bg: false, bgVersion: 0 };
}

/** Dữ liệu từ bên kia không đáng tin: sai dạng thì trả null. */
export function normalizeOp(raw) {
  if (!raw || typeof raw !== "object" || !Object.hasOwn(MIN_POINTS, raw.kind)) return null;
  const { kind, pts } = raw;
  if (!Array.isArray(pts) || pts.length % 2 !== 0) return null;
  if (pts.length < MIN_POINTS[kind] * 2 || pts.length > (MAX_POINTS + 1) * 2) return null;
  if (!pts.every((v) => Number.isFinite(v) && v >= 0 && v <= 1)) return null;
  if (!/^#[0-9a-f]{6}$/i.test(raw.color) || ![2, 4, 8].includes(raw.size)) return null;
  if (!Number.isInteger(raw.n) || !Number.isInteger(raw.epoch) || !raw.id) return null;
  if (kind === "text" && (typeof raw.text !== "string" || !raw.text)) return null;
  return {
    id: String(raw.id).slice(0, 40),
    by: Number(raw.by),
    n: raw.n,
    epoch: raw.epoch,
    kind,
    color: raw.color,
    size: raw.size,
    pts,
    ...(kind === "text" ? { text: raw.text.slice(0, MAX_TEXT) } : {}),
  };
}

/** Thêm nét chưa có. Thứ tự theo số `n` (đồng hồ logic) để hai bên xếp lớp giống nhau. */
export function mergeOps(board, incoming) {
  const known = new Set(board.ops.map((op) => op.id));
  for (const op of incoming) {
    if (!op || known.has(op.id) || board.removed.has(op.id)) continue;
    // Bên kia đã xóa bảng ở phiên bản mới hơn mà mình chưa nhận được lệnh.
    if (op.epoch > board.epoch) {
      board.epoch = op.epoch;
      board.ops = board.ops.filter((x) => x.epoch >= op.epoch);
    }
    if (op.epoch < board.epoch) continue;
    known.add(op.id);
    board.ops.push(op);
  }
  board.ops.sort((a, b) => a.n - b.n || (a.id < b.id ? -1 : 1));
  if (board.ops.length > MAX_OPS) board.ops = board.ops.slice(-MAX_OPS);
}

/** Chia trạng thái bảng thành nhiều gói nhỏ để không vượt giới hạn tin nhắn SignalR. */
export function splitState(board) {
  const base = { epoch: board.epoch, bg: board.bg, bgVersion: board.bgVersion };
  const parts = [];
  let ops = [];
  let length = 0;
  for (const op of board.ops) {
    const size = JSON.stringify(op).length;
    if (ops.length && length + size > STATE_PART_LENGTH) {
      parts.push({ ...base, ops });
      ops = [];
      length = 0;
    }
    ops.push(op);
    length += size;
  }
  parts.push({ ...base, ops });
  const removed = [...board.removed];
  for (let i = 0; i < removed.length; i += 400) parts.push({ ...base, ops: [], removed: removed.slice(i, i + 400) });
  return parts;
}

export function drawBackground(ctx, image) {
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, BOARD_WIDTH, BOARD_HEIGHT);
  if (!image) return;
  const scale = Math.min(BOARD_WIDTH / image.naturalWidth, BOARD_HEIGHT / image.naturalHeight);
  const width = image.naturalWidth * scale;
  const height = image.naturalHeight * scale;
  ctx.drawImage(image, (BOARD_WIDTH - width) / 2, (BOARD_HEIGHT - height) / 2, width, height);
}

export function drawOp(ctx, op) {
  const x = (i) => op.pts[i * 2] * BOARD_WIDTH;
  const y = (i) => op.pts[i * 2 + 1] * BOARD_HEIGHT;
  const count = op.pts.length / 2;
  const base = op.size * 2;

  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = op.color;
  ctx.fillStyle = op.color;
  ctx.lineWidth = base;

  if (op.kind === "text") {
    const font = fontSizeOf(op.size);
    ctx.font = `600 ${font}px Inter, system-ui, sans-serif`;
    ctx.textBaseline = "top";
    ctx.fillText(op.text, x(0), y(0) + font * 0.12);
  } else if (op.kind === "rect") {
    ctx.strokeRect(Math.min(x(0), x(1)), Math.min(y(0), y(1)), Math.abs(x(1) - x(0)), Math.abs(y(1) - y(0)));
  } else if (op.kind === "arrow") {
    const angle = Math.atan2(y(1) - y(0), x(1) - x(0));
    const head = 18 + base * 2;
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    ctx.lineTo(x(1), y(1));
    for (const side of [-1, 1]) {
      ctx.moveTo(x(1), y(1));
      ctx.lineTo(x(1) - head * Math.cos(angle + side * 0.5), y(1) - head * Math.sin(angle + side * 0.5));
    }
    ctx.stroke();
  } else {
    if (op.kind === "highlight") {
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = base * 5;
    } else if (op.kind === "eraser") {
      ctx.globalCompositeOperation = "destination-out";
      ctx.lineWidth = base * 6;
    }
    ctx.beginPath();
    ctx.moveTo(x(0), y(0));
    if (count === 1) ctx.lineTo(x(0), y(0) + 0.01);
    for (let i = 1; i < count; i += 1) ctx.lineTo(x(i), y(i));
    ctx.stroke();
  }
  ctx.restore();
}
