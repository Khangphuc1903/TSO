export function addMonthsStr(dateStr, months) {
  if (!dateStr) return "";
  const [y, m, d] = String(dateStr).slice(0, 10).split("-").map(Number);
  if (!y || !m || !d) return "";
  const totalMonths = y * 12 + (m - 1) + months;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = totalMonths % 12;
  const daysInTargetMonth = new Date(targetYear, targetMonth + 1, 0).getDate();
  const targetDay = Math.min(d, daysInTargetMonth);
  return `${targetYear}-${String(targetMonth + 1).padStart(2, "0")}-${String(targetDay).padStart(2, "0")}`;
}

export function addDaysStr(dateStr, days) {
  const d = new Date(`${String(dateStr).slice(0, 10)}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function toVnDateStr(value) {
  if (!value) return "";
  const raw = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  const normalized = /[zZ]|[+-]\d{2}:?\d{2}$/.test(raw) ? raw : `${raw}Z`;
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return "";
  const vn = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const y = vn.getUTCFullYear();
  const m = String(vn.getUTCMonth() + 1).padStart(2, "0");
  const day = String(vn.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtVn(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

/**
 * Nhóm các buổi học theo từng đợt đặt lịch và chu kỳ đúng 1 tháng tính từ ngày đặt
 * (ví dụ đặt ngày 19/12 -> 19/12–18/01 là 1 tháng, 19/01–18/02 là tháng tiếp theo;
 * không gộp chung với các đợt đặt cũ và không tách thanh toán ngang qua cuối tháng).
 */
export function groupBookingsByBillingCycle(bookings = []) {
  const sorted = [...bookings]
    .filter((b) => b?.scheduledDate)
    .sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate)));

  const byBatch = new Map();
  for (const b of sorted) {
    const courseKey = `${b.tutorId ?? b.tutorName ?? "t"}_${b.subjectId ?? b.subjectName ?? "s"}`;
    const bookingDate = toVnDateStr(b.createdAt);
    const batchKey = bookingDate ? `${courseKey}_${bookingDate}` : courseKey;
    if (!byBatch.has(batchKey)) byBatch.set(batchKey, []);
    byBatch.get(batchKey).push(b);
  }

  const groups = [];
  for (const [batchKey, list] of byBatch.entries()) {
    const firstScheduled = String(list[0].scheduledDate).slice(0, 10);
    const lastScheduled = String(list[list.length - 1].scheduledDate).slice(0, 10);
    const bookingDate = toVnDateStr(list[0].createdAt);

    // Tính đúng từ ngày đặt nếu buổi đầu nằm trong tuần đầu kể từ ngày đặt;
    // ngược lại (đặt trước xa hơn 7 ngày hoặc dữ liệu cũ) lấy ngày học đầu tiên của đợt đặt.
    const anchor =
      bookingDate && firstScheduled >= bookingDate && firstScheduled <= addDaysStr(bookingDate, 7)
        ? bookingDate
        : firstScheduled;

    // Nếu toàn bộ đợt đặt nằm gọn trong đúng 1 tháng, không bao giờ tách thành 2 kỳ thanh toán.
    const fitsSingleMonth =
      lastScheduled < addMonthsStr(anchor, 1) || lastScheduled < addMonthsStr(firstScheduled, 1);

    const cycleMap = new Map();
    for (const b of list) {
      const dateStr = String(b.scheduledDate).slice(0, 10);
      let idx = 0;
      if (!fitsSingleMonth) {
        while (idx < 24 && dateStr >= addMonthsStr(anchor, idx + 1)) {
          idx += 1;
        }
      }
      if (!cycleMap.has(idx)) {
        const cycleStart = addMonthsStr(anchor, idx);
        const cycleEndExclusive = addMonthsStr(anchor, idx + 1);
        const cycleEnd = addDaysStr(cycleEndExclusive, -1);
        const subjectLabel = b.subjectName ? ` (${b.subjectName})` : "";
        cycleMap.set(idx, {
          ym: `${batchKey}_${idx}`,
          cycleStart,
          label: `Tháng ${idx + 1}${subjectLabel}: ${fmtVn(cycleStart)} – ${fmtVn(cycleEnd)}`,
          shortLabel: `Tháng ${idx + 1} (${fmtVn(cycleStart).slice(0, 5)}–${fmtVn(cycleEnd).slice(0, 5)})`,
          items: [],
          payable: [],
          pendingPay: [],
          cancellable: [],
          total: 0,
          pendingAmount: 0,
        });
      }
      const g = cycleMap.get(idx);
      g.items.push(b);
      if (b.status !== "AwaitingTutor") g.payable.push(b);
      if (b.status === "Pending" && Number(b.price || 0) > 0) {
        g.pendingPay.push(b);
        g.pendingAmount += Number(b.price || 0);
      }
      if (
        b.status !== "Completed" &&
        b.status !== "Cancelled" &&
        b.status !== "Rejected" &&
        !String(b.location || "").startsWith("SOS:")
      ) {
        g.cancellable.push(b);
      }
      g.total += Number(b.price || 0);
    }
    groups.push(...cycleMap.values());
  }

  return groups.sort((a, b) => String(a.cycleStart).localeCompare(String(b.cycleStart)));
}
