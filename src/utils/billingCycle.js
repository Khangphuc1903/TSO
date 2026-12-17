function addMonthsStr(dateStr, months) {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setMonth(d.getMonth() + months);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function addDaysStr(dateStr, days) {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return "";
  d.setDate(d.getDate() + days);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function fmtVn(dateStr) {
  if (!dateStr) return "";
  const [y, m, d] = dateStr.split("-");
  return y && m && d ? `${d}/${m}/${y}` : dateStr;
}

/**
 * Nhóm các buổi học theo từng chu kỳ 1 tháng tính từ ngày học đầu tiên của khóa học
 * (ví dụ học từ 25/12 -> 24/01 là 1 tháng, 25/01 -> 24/02 là tháng tiếp theo).
 */
export function groupBookingsByBillingCycle(bookings = []) {
  const sorted = [...bookings]
    .filter((b) => b?.scheduledDate)
    .sort((a, b) => String(a.scheduledDate).localeCompare(String(b.scheduledDate)));

  const byCourse = new Map();
  for (const b of sorted) {
    const courseKey = `${b.tutorId ?? b.tutorName ?? "t"}_${b.subjectId ?? b.subjectName ?? "s"}`;
    if (!byCourse.has(courseKey)) byCourse.set(courseKey, []);
    byCourse.get(courseKey).push(b);
  }

  const groups = [];
  for (const [courseKey, list] of byCourse.entries()) {
    const anchor = String(list[0].scheduledDate).slice(0, 10);
    const cycleMap = new Map();
    for (const b of list) {
      const dateStr = String(b.scheduledDate).slice(0, 10);
      let idx = 0;
      while (idx < 24 && dateStr >= addMonthsStr(anchor, idx + 1)) {
        idx += 1;
      }
      if (!cycleMap.has(idx)) {
        const cycleStart = addMonthsStr(anchor, idx);
        const cycleEndExclusive = addMonthsStr(anchor, idx + 1);
        const cycleEnd = addDaysStr(cycleEndExclusive, -1);
        const subjectLabel = b.subjectName ? ` (${b.subjectName})` : "";
        cycleMap.set(idx, {
          ym: `${courseKey}_${idx}`,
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
