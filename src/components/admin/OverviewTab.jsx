import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  BadgePercent,
  CalendarCheck,
  CircleCheck,
  CreditCard,
  Flag,
  GraduationCap,
  HandCoins,
  IdCard,
  LockKeyhole,
  Medal,
  RotateCcw,
  ShieldCheck,
  Siren,
  Snowflake,
  UserRound,
  Users,
  Wallet,
} from "lucide-react";
import { formatVnd } from "../../utils/format";
import StarfieldCanvas from "../StarfieldCanvas";
import Skeleton from "../ui/Skeleton";
import { AdminEmpty, InitialsAvatar, LoadError, Panel, RowsSkeleton, SegmentedControl } from "./AdminUi";
import { formatPercent, percentOf } from "./adminHelpers";
import { adminTabPath } from "./adminNav";
import RevenueChart from "./RevenueChart";

function greeting() {
  const hour = Number(new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Ho_Chi_Minh" }).format(new Date()));
  if (hour < 11) return "Chào buổi sáng";
  if (hour < 14) return "Chào buổi trưa";
  return hour < 18 ? "Chào buổi chiều" : "Chào buổi tối";
}

function summaryOf(queue, total) {
  if (total === null) return "Đang đếm các việc chờ xử lý...";
  if (total === 0) return "Mọi hàng đợi đều trống. Không có hồ sơ, báo cáo hay khoản tiền nào đang chờ bạn.";
  const first = queue.urgentReports > 0
    ? `Có ${queue.urgentReports} báo cáo ưu tiên cao, nên xem trước.`
    : queue.withdrawals > 0
      ? `${formatVnd(queue.withdrawalAmount)} đang chờ duyệt để về tài khoản gia sư.`
      : "Bấm vào từng ô để mở thẳng hàng đợi.";
  return `${total} việc đang chờ xử lý. ${first}`;
}

function CommandBanner({ adminName, queue, onOpenPayouts }) {
  const tiles = [
    { label: "CCCD chờ duyệt", value: queue.identity, icon: IdCard, tab: "identity" },
    { label: "Báo cáo vi phạm", value: queue.reports, icon: Flag, tab: "reports" },
    { label: "Lệnh rút chờ duyệt", value: queue.withdrawals, icon: Wallet, tab: "payouts", view: "withdrawals" },
    { label: "Kỳ học đóng băng", value: queue.frozen, icon: Snowflake, tab: "payouts", view: "frozenCycles" },
    { label: "Hoàn tiền hủy buổi", value: queue.bookingRefunds, icon: RotateCcw, tab: "payouts", view: "booking" },
    { label: "Hoàn tiền SOS", value: queue.sosRefunds, icon: Siren, tab: "payouts", view: "sosRefund" },
  ];
  const known = tiles.every((tile) => tile.value !== null);
  const total = known ? tiles.reduce((sum, tile) => sum + tile.value, 0) : null;

  return (
    <section className="relative isolate overflow-hidden rounded-3xl bg-hero text-white shadow-card">
      <StarfieldCanvas starCount={45} shootingStars={false} className="absolute inset-0 -z-10 h-full w-full opacity-70" />
      <div className="p-5 sm:p-7">
        <h2 className="text-2xl font-bold tracking-tight sm:text-[28px]">
          {greeting()}, {adminName}
        </h2>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-white/85">{summaryOf(queue, total)}</p>
        <ul className="mt-6 grid grid-cols-2 gap-2.5 @2xl:grid-cols-3 @5xl:grid-cols-6">
          {tiles.map(({ label, value, icon: Icon, tab, view }) => {
            const waiting = value > 0;
            return (
              <li key={label}>
                <Link
                  to={adminTabPath(tab)}
                  onClick={view ? () => onOpenPayouts(view) : undefined}
                  className={`group flex h-full flex-col rounded-2xl border p-3.5 transition focus-visible:outline-2 focus-visible:outline-brand-300 ${
                    waiting ? "border-amber-300/60 bg-amber-300/15 hover:bg-amber-300/25" : "border-white/15 bg-white/8 hover:bg-white/15"
                  }`}
                >
                  <span className="flex items-center justify-between">
                    <Icon size={17} aria-hidden="true" className={waiting ? "text-amber-300" : "text-brand-300"} />
                    <ArrowRight size={15} aria-hidden="true" className="text-white/60 transition group-hover:translate-x-0.5 group-hover:text-white" />
                  </span>
                  <span className="mt-3 text-2xl font-bold leading-none tabular-nums">{value ?? "—"}</span>
                  <span className="mt-1.5 text-xs leading-4 text-white/85">{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}

function FinanceCard({ icon: Icon, iconLook, title, value, share, shareLabel, bar, detail }) {
  return (
    <article className="flex flex-col rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${iconLook}`}>
          <Icon size={19} aria-hidden="true" />
        </span>
        <span className="rounded-full bg-slate-100 px-2.5 text-xs font-bold leading-6 text-slate-700 tabular-nums">{share}</span>
      </div>
      <h3 className="mt-4 text-[13px] font-medium text-slate-600">{title}</h3>
      <p className="mt-1 text-[26px] font-bold leading-8 tracking-tight text-slate-900 tabular-nums">{value}</p>
      <div aria-hidden="true" className="mt-3 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className={`h-full rounded-full ${bar.look}`} style={{ width: `${Math.min(100, Math.max(0, bar.percent || 0))}%` }} />
      </div>
      <p className="mt-2 text-xs font-medium text-slate-700">{shareLabel}</p>
      <p className="mt-1 text-xs leading-5 text-slate-600">{detail}</p>
    </article>
  );
}

function FinanceCards({ metrics }) {
  const gross = Number(metrics.totalGrossRevenue) || 0;
  const ofGross = (amount) => {
    const percent = percentOf(amount, gross);
    return percent === null ? "Chưa có khoản thu nào" : `Bằng ${formatPercent(percent)} tổng thu`;
  };
  return (
    <div className="grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-4">
      <FinanceCard
        icon={CreditCard}
        iconLook="bg-sky-50 text-sky-700"
        title="Tổng thu PayOS"
        value={formatVnd(gross)}
        share="100%"
        shareLabel="Học phí và phí SOS đã thanh toán"
        bar={{ percent: gross > 0 ? 100 : 0, look: "bg-[#2563A8]" }}
        detail="Đã trừ các khoản hoàn cho học viên."
      />
      <FinanceCard
        icon={BadgePercent}
        iconLook="bg-brand-50 text-brand-700"
        title="Hoa hồng sàn"
        value={formatVnd(metrics.platformFeeRevenue)}
        share="20%"
        shareLabel={ofGross(metrics.platformFeeRevenue)}
        bar={{ percent: percentOf(metrics.platformFeeRevenue, gross), look: "bg-brand-700" }}
        detail="Phần hệ thống thực nhận trên mỗi khoản thu."
      />
      <FinanceCard
        icon={LockKeyhole}
        iconLook="bg-amber-50 text-amber-700"
        title="Đang giữ ký quỹ tháng (Escrow)"
        value={formatVnd(metrics.escrowHeldAmount)}
        share="80%"
        shareLabel={ofGross(metrics.escrowHeldAmount)}
        bar={{ percent: percentOf(metrics.escrowHeldAmount, gross), look: "bg-amber-500" }}
        detail="Phần 80% của gia sư, giữ tới khi dạy xong trọn kỳ 1 tháng."
      />
      <FinanceCard
        icon={HandCoins}
        iconLook="bg-violet-50 text-violet-700"
        title="Lệnh rút ví chờ duyệt"
        value={formatVnd(metrics.pendingWithdrawalsAmount)}
        share={`${metrics.pendingWithdrawalsCount ?? 0} lệnh`}
        shareLabel={ofGross(metrics.pendingWithdrawalsAmount)}
        bar={{ percent: percentOf(metrics.pendingWithdrawalsAmount, gross), look: "bg-violet-600" }}
        detail={`Đã chi trả cho gia sư: ${formatVnd(metrics.totalWithdrawnAmount)}.`}
      />
    </div>
  );
}

function ScaleStrip({ metrics }) {
  const items = [
    { icon: Users, label: "Tài khoản", value: metrics.totalUsers, detail: `${metrics.totalParents ?? 0} phụ huynh` },
    { icon: GraduationCap, label: "Gia sư đang hoạt động", value: `${metrics.activeTutors ?? metrics.totalTutors}/${metrics.totalTutors}`, detail: "Đã xuất bản / Tổng gia sư" },
    { icon: UserRound, label: "Học viên", value: metrics.totalStudents, detail: "Tài khoản học viên" },
    { icon: CalendarCheck, label: "Buổi học hoàn thành", value: `${metrics.completedBookings ?? 0}/${metrics.bookings}`, detail: "Hoàn thành / Tổng booking" },
    { icon: CircleCheck, label: "Thanh toán thành công", value: metrics.paidPayments, detail: "Giao dịch PayOS" },
    { icon: ShieldCheck, label: "Bài test gia sư đạt", value: metrics.testsPassed, detail: "Lượt thi đạt chuẩn" },
  ];
  return (
    <Panel>
      <h2 className="sr-only">Quy mô nền tảng</h2>
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl bg-slate-200/70 @2xl:grid-cols-3 @5xl:grid-cols-6">
        {items.map(({ icon: Icon, label, value, detail }) => (
          <div key={label} className="flex flex-col bg-white p-4">
            <dt className="flex items-start gap-1.5 text-xs font-medium leading-4 text-slate-600">
              <Icon size={14} aria-hidden="true" className="mt-px shrink-0 text-brand-700" />
              {label}
            </dt>
            <dd className="mt-2 text-xl font-bold text-slate-900 tabular-nums">{value}</dd>
            <dd className="mt-0.5 text-xs text-slate-600">{detail}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

const MEDALS = ["bg-amber-100 text-amber-800", "bg-slate-200 text-slate-700", "bg-orange-100 text-orange-800"];

function Rank({ position }) {
  if (position > 3) {
    return <span className="flex h-8 w-8 items-center justify-center text-[13px] font-semibold text-slate-600 tabular-nums">{position}</span>;
  }
  return (
    <span className={`relative flex h-8 w-8 items-center justify-center rounded-full ${MEDALS[position - 1]}`}>
      <Medal size={17} aria-hidden="true" />
      <span className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center rounded-full bg-white text-[10px] font-bold text-slate-800 shadow-sm">{position}</span>
    </span>
  );
}

function CompletionBar({ completed, total }) {
  const percent = percentOf(completed, total) ?? 0;
  return (
    <div className="min-w-32">
      <p className="flex justify-between gap-2 text-xs text-slate-700 tabular-nums">
        <span><strong className="text-slate-900">{completed}</strong>/{total} buổi</span>
        <span className="font-semibold">{formatPercent(percent, 0)}</span>
      </p>
      <div aria-hidden="true" className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-100">
        <div className="h-full rounded-full bg-brand-700" style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}

function TopTutors({ tutors }) {
  if (tutors.length === 0) {
    return <AdminEmpty icon={GraduationCap} title="Chưa có booking nào" description="Bảng xếp hạng sẽ có khi học viên bắt đầu đặt lịch với gia sư." />;
  }
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full text-[13px]">
        <caption className="sr-only">10 gia sư có nhiều booking nhất</caption>
        <thead className="bg-slate-50 text-left text-xs text-slate-600">
          <tr>
            <th scope="col" className="py-2.5 pl-5 pr-2 font-semibold">Hạng</th>
            <th scope="col" className="px-2 py-2.5 font-semibold">Gia sư</th>
            <th scope="col" className="hidden px-3 py-2.5 font-semibold @2xl:table-cell">Hoàn thành / Tổng booking</th>
            <th scope="col" className="hidden px-3 py-2.5 text-right font-semibold @4xl:table-cell">Hủy / từ chối</th>
            <th scope="col" className="py-2.5 pl-3 pr-5 text-right font-semibold">Doanh thu</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {tutors.map((tutor, i) => (
            <tr key={tutor.tutorId} className="hover:bg-slate-50/70">
              <td className="py-3 pl-5 pr-2 align-top @2xl:align-middle"><Rank position={i + 1} /></td>
              <td className="w-full max-w-0 px-2 py-3 @2xl:w-auto @2xl:max-w-64">
                <div className="flex items-center gap-3">
                  <span className="hidden @md:block"><InitialsAvatar name={tutor.fullName} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-slate-900">{tutor.fullName}</p>
                    <p className="truncate text-xs text-slate-600">{tutor.email}</p>
                    <div className="mt-2 max-w-48 @2xl:hidden">
                      <CompletionBar completed={tutor.completedCount} total={tutor.bookingCount} />
                    </div>
                  </div>
                </div>
              </td>
              <td className="hidden px-3 py-3 @2xl:table-cell">
                <CompletionBar completed={tutor.completedCount} total={tutor.bookingCount} />
              </td>
              <td className="hidden px-3 py-3 text-right text-slate-700 tabular-nums @4xl:table-cell">{tutor.cancelledCount}</td>
              <td className="whitespace-nowrap py-3 pl-3 pr-5 text-right align-top font-bold text-slate-900 tabular-nums @2xl:align-middle">{formatVnd(tutor.revenue)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function OverviewSkeleton() {
  return (
    <div role="status" aria-label="Đang tải số liệu tổng quan" className="space-y-6">
      <div className="grid gap-4 @xl:grid-cols-2 @5xl:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-5">
            <Skeleton className="h-10 w-10" />
            <Skeleton className="mt-4 h-3.5 w-2/3" />
            <Skeleton className="mt-2.5 h-7 w-4/5" />
            <Skeleton className="mt-4 h-1.5 w-full" />
            <Skeleton className="mt-3 h-3 w-3/4" />
          </div>
        ))}
      </div>
      <div className="rounded-2xl border border-slate-200 bg-white p-5">
        <Skeleton className="h-4 w-64 max-w-full" />
        <Skeleton className="mt-5 h-72 w-full" />
      </div>
      <Panel><RowsSkeleton rows={5} /></Panel>
    </div>
  );
}

export default function OverviewTab({ adminName, queue, metrics, onOpenPayouts }) {
  const [chartMode, setChartMode] = useState("chart");
  const data = metrics.data;
  const months = data?.monthlyGrowth || [];
  const yearRevenue = months.reduce((sum, m) => sum + (Number(m.revenue) || 0), 0);
  const yearFee = months.reduce((sum, m) => sum + (Number(m.platformFee) || 0), 0);

  return (
    <div className="space-y-6">
      <CommandBanner adminName={adminName} queue={queue} onOpenPayouts={onOpenPayouts} />
      {metrics.error && <LoadError message={metrics.error} onRetry={metrics.reload} stale={Boolean(data)} />}
      {metrics.loading && <OverviewSkeleton />}
      {data && (
        <>
          <section aria-labelledby="admin-cashflow">
            <h2 id="admin-cashflow" className="text-base font-bold text-slate-900">Dòng tiền hệ thống</h2>
            <p className="mb-4 mt-1 text-[13px] text-slate-600">Tiền học viên trả vào PayOS, phần 80% của gia sư giữ ký quỹ rồi mới về ví, phần 20% là hoa hồng sàn.</p>
            <FinanceCards metrics={data} />
          </section>

          <Panel
            title="Doanh số và hoa hồng 12 tháng gần nhất"
            description={
              yearRevenue > 0
                ? `Tổng ${formatVnd(yearRevenue)} doanh số, ${formatVnd(yearFee)} hoa hồng sàn.`
                : "Chưa ghi nhận doanh số nào trong 12 tháng gần nhất."
            }
            action={
              <SegmentedControl
                label="Cách hiển thị số liệu"
                value={chartMode}
                onChange={setChartMode}
                options={[
                  { value: "chart", label: "Biểu đồ" },
                  { value: "table", label: "Bảng số liệu" },
                ]}
              />
            }
          >
            {months.length > 0 ? (
              <RevenueChart months={months} mode={chartMode} />
            ) : (
              <AdminEmpty title="Chưa có số liệu theo tháng" />
            )}
          </Panel>

          <ScaleStrip metrics={data} />

          <Panel
            title="Top 10 gia sư nổi bật"
            description="Xếp theo tổng số lượt đặt lịch ở mọi trạng thái. Doanh thu tính trên các buổi đã xác nhận hoặc hoàn thành."
            className="overflow-hidden"
          >
            <TopTutors tutors={data.topBookedTutors || []} />
          </Panel>
        </>
      )}
    </div>
  );
}
