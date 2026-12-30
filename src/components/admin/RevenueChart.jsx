import { useId, useState } from "react";
import { TrendingDown, TrendingUp } from "lucide-react";
import { formatVnd } from "../../utils/format";
import { DataCell, DataRow, DataTable } from "./DataTable";
import { compactVnd, growthOf, niceTicks } from "./adminHelpers";
import { useElementWidth } from "./useElementWidth";

const HEIGHT = 300;
const PAD = { top: 14, right: 4, bottom: 40, left: 46 };
const TOOLTIP_WIDTH = 236;
const SERIES = [
  { key: "revenue", label: "Doanh số", color: "#2563A8" },
  { key: "platformFee", label: "Hoa hồng 20%", color: "#0D9488" },
];

/** Cột vuông ở đáy, bo 4px ở đỉnh. */
function barPath(x, y, width, height) {
  const r = Math.min(4, width / 2, height);
  return `M${x},${y + height}V${y + r}Q${x},${y} ${x + r},${y}H${x + width - r}Q${x + width},${y} ${x + width},${y + r}V${y + height}Z`;
}

function Growth({ value }) {
  if (value.trend === "none") return <span className="text-slate-600">{value.label}</span>;
  const up = value.trend === "up";
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span className={`inline-flex items-center gap-1 font-semibold ${up ? "text-emerald-700" : "text-red-700"}`}>
      <Icon size={13} aria-hidden="true" />
      {value.label}
    </span>
  );
}

function MonthTooltip({ month, growth, partial, style }) {
  const counts = [
    ["Gia sư", month.tutors],
    ["Học viên", month.students],
    ["Phụ huynh", month.parents],
    ["Booking", month.bookings],
  ];
  return (
    <div
      aria-hidden="true"
      style={{ width: TOOLTIP_WIDTH, ...style }}
      className="pointer-events-none absolute top-1 z-10 rounded-xl border border-slate-200 bg-white p-3.5 text-xs shadow-pop transition-[left] duration-150"
    >
      <p className="font-bold text-slate-900">
        Tháng {month.label}
        {partial && <span className="font-medium text-slate-600"> · tính đến hôm nay</span>}
      </p>
      <dl className="mt-2.5 space-y-1.5">
        {SERIES.map((series) => (
          <div key={series.key} className="flex items-center justify-between gap-3">
            <dt className="flex items-center gap-1.5 text-slate-600">
              <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: series.color }} />
              {series.label}
            </dt>
            <dd className="text-[13px] font-bold text-slate-900 tabular-nums">{formatVnd(month[series.key])}</dd>
          </div>
        ))}
        <div className="flex items-center justify-between gap-3">
          <dt className="text-slate-600">Tăng trưởng</dt>
          <dd><Growth value={growth} /></dd>
        </div>
      </dl>
      <p className="mt-2.5 border-t border-slate-100 pt-2.5 font-semibold text-slate-900">Mới trong tháng</p>
      <dl className="mt-1 grid grid-cols-2 gap-x-5 gap-y-1">
        {counts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-2">
            <dt className="text-slate-600">{label}</dt>
            <dd className="font-semibold text-slate-900 tabular-nums">{value ?? 0}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

const COUNT_COLUMNS = [
  ["tutors", "Gia sư mới"],
  ["students", "Học viên mới"],
  ["parents", "Phụ huynh mới"],
  ["total", "Tổng user mới"],
  ["bookings", "Booking mới"],
  ["completedBookings", "Buổi hoàn thành"],
];
const TABLE_HEADS = [{ label: "Tháng", left: true }, ...["Doanh số", "Hoa hồng 20%", "Tăng trưởng", ...COUNT_COLUMNS.map(([, label]) => label)].map((label) => ({ label }))];

function MonthTable({ months, lastIndex }) {
  const rows = months.map((month, i) => ({ month, growth: growthOf(month.revenue, months[i - 1]?.revenue), partial: i === lastIndex })).reverse();
  return (
    <DataTable caption="Doanh số, hoa hồng và số đăng ký mới trong 12 tháng gần nhất" heads={TABLE_HEADS}>
      {rows.map(({ month, growth, partial }) => (
        <DataRow key={month.label}>
          <DataCell as="th" scope="row" wide className="font-semibold text-slate-900 @4xl:whitespace-nowrap">
            {month.label}
            {partial && <span className="ml-1.5 text-xs font-normal text-slate-600 @4xl:ml-0 @4xl:block">chưa hết tháng</span>}
          </DataCell>
          <DataCell label="Doanh số" className="font-semibold text-slate-900">{formatVnd(month.revenue)}</DataCell>
          <DataCell label="Hoa hồng 20%" className="text-slate-700">{formatVnd(month.platformFee)}</DataCell>
          <DataCell label="Tăng trưởng"><Growth value={growth} /></DataCell>
          {COUNT_COLUMNS.map(([key, label]) => (
            <DataCell key={key} label={label} className="text-slate-700">{month[key] ?? 0}</DataCell>
          ))}
        </DataRow>
      ))}
    </DataTable>
  );
}

/**
 * Biểu đồ cột đôi doanh số và hoa hồng của 12 tháng gần nhất.
 * Rê chuột, chạm hoặc dùng phím mũi tên để xem chi tiết từng tháng; `mode="table"` hiện cùng số liệu dạng bảng.
 * Backend trả tháng cũ trước, phần tử cuối luôn là tháng hiện tại nên được vẽ nhạt hơn vì chưa đủ ngày.
 */
export default function RevenueChart({ months, mode = "chart" }) {
  const [wrapRef, width] = useElementWidth();
  const [active, setActive] = useState(null);
  const hintId = useId();
  const lastIndex = months.length - 1;

  if (mode === "table") return <MonthTable months={months} lastIndex={lastIndex} />;

  const ticks = niceTicks(Math.max(0, ...months.map((m) => Number(m.revenue) || 0)));
  const top = ticks[ticks.length - 1] || 1;
  const plotWidth = Math.max(0, width - PAD.left - PAD.right);
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const baseline = PAD.top + plotHeight;
  const groupWidth = plotWidth / Math.max(1, months.length);
  const barWidth = Math.min(24, Math.max(4, (groupWidth * 0.68 - 2) / 2));
  const yOf = (value) => baseline - (value / top) * plotHeight;
  const centerOf = (index) => PAD.left + groupWidth * (index + 0.5);
  // Màn hình hẹp thì cách một tháng mới ghi nhãn; năm ghi dưới tháng đầu tiên hiện nhãn của năm đó.
  const labelEvery = groupWidth < 24 ? 2 : 1;
  const isLabelled = (index) => (lastIndex - index) % labelEvery === 0;
  const yearOf = (index) => months[index]?.label.split("/")[1];

  const month = active === null ? null : months[active];
  const growth = month && growthOf(month.revenue, months[active - 1]?.revenue);
  const onLeftHalf = active !== null && centerOf(active) < width / 2;
  const tooltipLeft = active === null
    ? 0
    : Math.min(
        Math.max(0, onLeftHalf ? centerOf(active) + groupWidth / 2 + 6 : centerOf(active) - groupWidth / 2 - 6 - TOOLTIP_WIDTH),
        Math.max(0, width - TOOLTIP_WIDTH),
      );

  const onKeyDown = (e) => {
    const from = active ?? lastIndex;
    const next = {
      ArrowLeft: Math.max(0, from - 1),
      ArrowRight: Math.min(lastIndex, from + 1),
      Home: 0,
      End: lastIndex,
    }[e.key];
    if (next === undefined) {
      if (e.key === "Escape") setActive(null);
      return;
    }
    e.preventDefault();
    setActive(next);
  };

  return (
    <div className="px-5 pb-5">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs text-slate-700">
        {SERIES.map((series) => (
          <span key={series.key} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: series.color }} />
            {series.label}
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-2.5 w-2.5 rounded-[3px] border border-[#2563A8] bg-[#2563A8]/25" />
          Tháng này, chưa đủ ngày
        </span>
      </div>

      <div
        ref={wrapRef}
        role="group"
        tabIndex={0}
        aria-label="Biểu đồ doanh số và hoa hồng 12 tháng gần nhất"
        aria-describedby={hintId}
        onKeyDown={onKeyDown}
        onFocus={(e) => e.currentTarget.matches(":focus-visible") && setActive((prev) => prev ?? lastIndex)}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
        className="relative mt-3 rounded-lg focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-brand-600"
        style={{ height: HEIGHT }}
      >
        {width > 0 && (
          <svg width={width} height={HEIGHT} aria-hidden="true" className="block">
            {ticks.map((tick) => (
              <g key={tick}>
                <line x1={PAD.left} x2={width - PAD.right} y1={yOf(tick)} y2={yOf(tick)} stroke={tick === 0 ? "#94A3B8" : "#E2E8F0"} />
                <text x={PAD.left - 8} y={yOf(tick)} dy="0.32em" textAnchor="end" className="fill-slate-600 text-[11px] tabular-nums">
                  {compactVnd(tick)}
                </text>
              </g>
            ))}
            {months.map((m, i) => {
              const center = centerOf(i);
              const showYear = isLabelled(i) && yearOf(i) !== yearOf(i - labelEvery);
              return (
                <g key={m.label}>
                  {active === i && (
                    <rect x={center - groupWidth / 2} y={PAD.top} width={groupWidth} height={plotHeight} rx="6" fill="#F1F5F9" />
                  )}
                  {SERIES.map((series, s) => {
                    const value = Number(m[series.key]) || 0;
                    if (value <= 0) return null;
                    const height = Math.max(2, baseline - yOf(value));
                    const x = center + (s === 0 ? -barWidth - 1 : 1);
                    const partial = i === lastIndex;
                    return (
                      <path
                        key={series.key}
                        d={barPath(x, baseline - height, barWidth, height)}
                        fill={series.color}
                        fillOpacity={partial ? 0.25 : 1}
                        stroke={partial ? series.color : "none"}
                      />
                    );
                  })}
                  {isLabelled(i) && (
                    <text x={center} y={baseline + 17} textAnchor="middle" className={`text-[11px] ${active === i ? "fill-slate-900 font-bold" : "fill-slate-600"}`}>
                      T{Number(m.label.split("/")[0])}
                    </text>
                  )}
                  {showYear && (
                    <text x={center} y={baseline + 32} textAnchor="middle" className="fill-slate-600 text-[11px]">
                      {yearOf(i)}
                    </text>
                  )}
                  <rect
                    x={center - groupWidth / 2}
                    y={0}
                    width={groupWidth}
                    height={HEIGHT}
                    fill="transparent"
                    onPointerEnter={() => setActive(i)}
                    onPointerDown={() => setActive(i)}
                  />
                </g>
              );
            })}
          </svg>
        )}
        {month && <MonthTooltip month={month} growth={growth} partial={active === lastIndex} style={{ left: tooltipLeft }} />}
        <p aria-live="polite" className="sr-only">
          {month &&
            `Tháng ${month.label}: doanh số ${formatVnd(month.revenue)}, hoa hồng ${formatVnd(month.platformFee)}, tăng trưởng ${growth.label}, ${month.tutors} gia sư mới, ${month.students} học viên mới, ${month.bookings} booking mới.`}
        </p>
      </div>
      <p id={hintId} className="sr-only">Dùng phím mũi tên trái và phải để xem từng tháng.</p>
    </div>
  );
}
