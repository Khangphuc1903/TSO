import { Snowflake, TriangleAlert } from "lucide-react";
import FrozenCycleList from "../FrozenCycleList";
import PayoutFundCard from "../PayoutFundCard";
import Skeleton from "../ui/Skeleton";
import { AdminEmpty, CardsSkeleton, LoadError, SegmentedControl } from "./AdminUi";
import PayoutIncome from "./PayoutIncome";
import { BookingRefunds, SosRefunds } from "./PayoutRefunds";
import PayoutWithdrawals from "./PayoutWithdrawals";

const EMPTY_PAYOUTS = { tutorPayouts: [], bookingRefunds: [], sosRefunds: [], legacyMode: false };

function FrozenCycles({ frozen, busyKey, onRelease }) {
  return (
    <div className="space-y-4">
      <p className="max-w-4xl text-[13px] leading-5 text-slate-700">
        Gia sư tự hủy buổi giữa kỳ thì học phí cả kỳ bị giữ lại, kể cả các buổi đã dạy. Chỉ mở khóa khi đã xác minh gia sư hủy vì lý do bất khả kháng. Sau khi mở, tiền vào ví nếu kỳ không còn buổi nào chưa dạy.
      </p>
      {frozen.error && <LoadError message={frozen.error} onRetry={frozen.reload} stale={Boolean(frozen.data)} />}
      {frozen.loading && <CardsSkeleton count={2} className="h-56" />}
      {frozen.data?.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty icon={Snowflake} title="Không có kỳ học nào đang bị đóng băng" description="Kỳ học có buổi do gia sư tự hủy sẽ hiện ở đây chờ bạn đối soát." />
        </div>
      )}
      {frozen.data?.length > 0 && <FrozenCycleList cycles={frozen.data} busy={Boolean(busyKey)} onRelease={onRelease} />}
    </div>
  );
}

export default function PayoutsTab({
  payouts,
  withdrawals,
  frozen,
  fund,
  waiting,
  view,
  onView,
  bookingView,
  onBookingView,
  pages,
  onPage,
  proofs,
  busyKey,
  onAutoPay,
  onApproveWithdrawal,
  onRejectWithdrawal,
  onReleaseCycle,
  onConfirmBookingRefund,
  onConfirmSosRefund,
}) {
  const data = payouts.data || EMPTY_PAYOUTS;
  const pageProps = (key) => ({ page: pages[key] || 1, onPage: (next) => onPage(key, next) });
  const needsPayouts = view === "booking" || view === "sosRefund";

  return (
    <div className="space-y-5">
      {data.legacyMode && (
        <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-[13px] leading-5 text-amber-900">
          <TriangleAlert size={18} aria-hidden="true" className="mt-0.5 shrink-0" />
          <p>
            <strong>Backend đang chạy bản cũ.</strong> Tắt và khởi động lại backend (<code>dotnet run</code> hoặc <code>TutorPlatform.exe</code>) rồi bấm <code>F5</code> để có dữ liệu SOS, hoàn tiền 20% và chức năng tải ảnh chuyển khoản.
          </p>
        </div>
      )}

      {fund.loading ? (
        <div role="status" aria-label="Đang kiểm tra quỹ chi hộ payOS">
          <Skeleton className="h-36 w-full !rounded-3xl" />
        </div>
      ) : fund.data ? (
        <PayoutFundCard fund={fund.data} waitingAmount={waiting.withdrawalAmount} />
      ) : (
        <LoadError message="Không lấy được số dư quỹ chi hộ payOS." onRetry={fund.reload} />
      )}

      <SegmentedControl
        label="Luồng chi trả"
        value={view}
        onChange={onView}
        options={[
          { value: "withdrawals", label: "Rút ví gia sư", count: waiting.withdrawals ?? undefined, alert: true },
          { value: "frozenCycles", label: "Kỳ tháng đóng băng", count: waiting.frozen ?? undefined, alert: true },
          { value: "booking", label: "Chi trả & Hoàn tiền hủy lịch", count: waiting.bookingRefunds ?? undefined, alert: true },
          { value: "sosRefund", label: "Hoàn tiền SOS", count: waiting.sosRefunds ?? undefined, alert: true },
        ]}
      />

      {view === "withdrawals" && (
        <PayoutWithdrawals
          withdrawals={withdrawals}
          fund={fund}
          proofs={proofs}
          busyKey={busyKey}
          onAutoPay={onAutoPay}
          onApprove={onApproveWithdrawal}
          onReject={onRejectWithdrawal}
          {...pageProps("payoutWithdrawals")}
        />
      )}
      {view === "frozenCycles" && <FrozenCycles frozen={frozen} busyKey={busyKey} onRelease={onReleaseCycle} />}

      {needsPayouts && payouts.error && <LoadError message={payouts.error} onRetry={payouts.reload} stale={Boolean(payouts.data)} />}
      {needsPayouts && payouts.loading && <CardsSkeleton count={3} className="h-60" />}
      {view === "booking" && payouts.data && (
        <>
          <SegmentedControl
            label="Loại khoản của booking"
            value={bookingView}
            onChange={onBookingView}
            options={[
              { value: "refunds", label: "Hoàn tiền hủy buổi", count: data.bookingRefunds.length },
              { value: "income", label: "Thu nhập gia sư theo buổi", count: data.tutorPayouts.length },
            ]}
          />
          {bookingView === "refunds" ? (
            <BookingRefunds rows={data.bookingRefunds} proofs={proofs} busyKey={busyKey} onConfirm={onConfirmBookingRefund} {...pageProps("payoutBookingRefund")} />
          ) : (
            <PayoutIncome rows={data.tutorPayouts} {...pageProps("payoutTutor")} />
          )}
        </>
      )}
      {view === "sosRefund" && payouts.data && (
        <SosRefunds rows={data.sosRefunds} proofs={proofs} busyKey={busyKey} onConfirm={onConfirmSosRefund} {...pageProps("payoutSosRefund")} />
      )}
    </div>
  );
}
