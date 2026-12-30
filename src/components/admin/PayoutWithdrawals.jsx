import { useState } from "react";
import { CircleAlert, HandCoins, Hash, Zap } from "lucide-react";
import { formatDateTimeVN, formatVnd } from "../../utils/format";
import { WITHDRAWAL_STATUS } from "../../utils/withdrawal";
import WithdrawalProgressStepper from "../WithdrawalProgressStepper";
import Modal from "../ui/Modal";
import Pagination, { paginateItems } from "../ui/Pagination";
import { AdminButton, AdminEmpty, CardsSkeleton, CopyButton, EmailText, InitialsAvatar, LoadError } from "./AdminUi";
import { PaidProof, ProofUploader } from "./PayoutProof";
import QrPreview from "./QrPreview";
import { recipientQr } from "./adminHelpers";

const PAGE_SIZE = 6;

const shortageOf = (fund, amount) => (typeof fund?.balance === "number" ? Math.max(0, Number(amount) - fund.balance) : 0);

function fundProblem(fund, loading) {
  if (loading) return "Đang kiểm tra quỹ chi hộ payOS...";
  if (!fund) return "Chưa lấy được trạng thái quỹ chi hộ payOS. Bấm Làm mới dữ liệu để thử lại.";
  return fund.ready ? "" : fund.message || "Kênh chi hộ payOS chưa sẵn sàng.";
}

function AutoPayPanel({ withdrawal, fund, fundLoading, busyKey, onAsk }) {
  const problem = fundProblem(fund, fundLoading);
  const shortage = shortageOf(fund, withdrawal.amount);
  return (
    <section className="flex flex-col rounded-xl border border-brand-200 bg-brand-50 p-4">
      <h3 className="flex items-center gap-1.5 text-[13px] font-bold text-brand-900">
        <Zap size={15} aria-hidden="true" className="text-brand-700" /> Cách 1: payOS tự chuyển
      </h3>
      <p className="mt-1.5 text-xs leading-5 text-slate-700">
        {problem || "Tiền đi thẳng từ quỹ chi hộ tới tài khoản gia sư qua Napas 247, không cần ảnh chứng từ."}
      </p>
      {!problem && shortage > 0 && <p className="mt-1.5 text-xs font-semibold text-red-700">Quỹ đang thiếu {formatVnd(shortage)} cho lệnh này.</p>}
      <div className="mt-auto pt-3">
        <AdminButton
          disabled={Boolean(busyKey) || Boolean(problem)}
          loading={busyKey === `withdraw-auto-${withdrawal.withdrawalId}`}
          onClick={() => onAsk(withdrawal)}
          className="w-full whitespace-normal"
        >
          Phê duyệt &amp; Tự động chuyển PayOS
        </AdminButton>
      </div>
    </section>
  );
}

function ManualPayPanel({ withdrawal, proofs, busyKey, onApprove }) {
  const qr = recipientQr({
    bankCode: withdrawal.bankCode,
    accountNumber: withdrawal.accountNumber,
    accountName: withdrawal.accountHolderName,
    qrCodeUrl: withdrawal.qrCodeUrl,
    amount: withdrawal.amount,
    label: `TSG RUT ${withdrawal.withdrawalId}`,
  });
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-4">
      <h3 className="text-[13px] font-bold text-slate-900">Cách 2: tự chuyển khoản</h3>
      <div className="mt-3 flex flex-wrap items-start gap-4">
        <QrPreview
          src={qr}
          title={`VietQR lệnh rút #${withdrawal.withdrawalId}`}
          note={`${formatVnd(withdrawal.amount)} · ${withdrawal.bankCode} ${withdrawal.accountNumber} · ${withdrawal.accountHolderName}`}
          missingText="Không có QR"
        />
        <div className="min-w-44 flex-1">
          <ProofUploader
            itemKey={`withdraw-${withdrawal.withdrawalId}`}
            amount={withdrawal.amount}
            proofs={proofs}
            busyKey={busyKey}
            onConfirm={(key, url) => onApprove(key, withdrawal, url)}
          />
        </div>
      </div>
    </section>
  );
}

function RejectForm({ withdrawal, busyKey, onReject, onClose }) {
  const [reason, setReason] = useState("");
  const busy = Boolean(busyKey);
  return (
    <form
      className="flex flex-wrap items-center gap-2 rounded-xl border border-red-200 bg-red-50/60 p-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await onReject(withdrawal, reason)) onClose();
      }}
    >
      <input
        type="text"
        value={reason}
        autoFocus
        maxLength={200}
        onChange={(e) => setReason(e.target.value)}
        aria-label="Lý do từ chối yêu cầu rút tiền"
        placeholder="Lý do từ chối (gia sư sẽ đọc được)"
        className="input h-10 min-w-0 flex-[1_1_16rem] placeholder:text-slate-500"
      />
      <AdminButton type="submit" tone="danger" size="sm" disabled={busy} loading={busyKey === `withdraw-reject-${withdrawal.withdrawalId}`}>
        Xác nhận từ chối
      </AdminButton>
      <AdminButton tone="neutral" size="sm" disabled={busy} onClick={onClose}>Quay lại</AdminButton>
    </form>
  );
}

function WithdrawalCard({ withdrawal, fund, fundLoading, proofs, busyKey, onAskAuto, onApprove, onReject }) {
  const [rejecting, setRejecting] = useState(false);
  const pending = withdrawal.status === "Pending";
  const status = WITHDRAWAL_STATUS[withdrawal.status] || WITHDRAWAL_STATUS.Pending;
  const name = withdrawal.tutorName || `Gia sư #${withdrawal.tutorId}`;

  return (
    <article className={`rounded-2xl border bg-white shadow-card ${pending ? "border-amber-300" : "border-slate-200"}`}>
      <header className="flex flex-wrap items-center gap-3 border-b border-slate-100 px-5 py-4">
        <InitialsAvatar name={name} />
        <div className="min-w-0 flex-1 basis-44">
          <h2 className="text-[15px] font-bold text-slate-900">{name}</h2>
          <p className="break-words text-xs text-slate-600">
            Lệnh rút #{withdrawal.withdrawalId} · {formatDateTimeVN(withdrawal.createdAt)}
            {withdrawal.tutorEmail && <> · <EmailText value={withdrawal.tutorEmail} /></>}
          </p>
        </div>
        <span className={`whitespace-nowrap rounded-full border px-2.5 text-xs font-semibold leading-6 ${status.tone}`}>{status.label}</span>
      </header>

      <div className="space-y-4 p-5">
        <div className="grid gap-x-8 gap-y-4 @3xl:grid-cols-[auto_minmax(0,1fr)_minmax(0,22rem)] @3xl:items-start">
          <div>
            <p className="text-xs font-medium text-slate-600">Số tiền rút</p>
            <p className="mt-0.5 whitespace-nowrap text-2xl font-bold tracking-tight text-slate-900 tabular-nums">{formatVnd(withdrawal.amount)}</p>
          </div>
          <div className="min-w-0">
            <p className="text-xs font-medium text-slate-600">Tài khoản nhận</p>
            <p className="mt-1 flex flex-wrap items-center gap-2 text-sm font-bold text-slate-900 tabular-nums">
              {withdrawal.bankCode} · {withdrawal.accountNumber}
              <CopyButton value={withdrawal.accountNumber} label="số tài khoản" />
            </p>
            <p className="mt-0.5 break-words text-[13px] text-slate-700">{withdrawal.verifiedAccountName || withdrawal.accountHolderName}</p>
            {withdrawal.bankReferenceId && (
              <p className="mt-2 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-700">
                <Hash size={13} aria-hidden="true" className="text-slate-500" />
                Mã Napas <span className="break-all font-mono font-semibold text-slate-900">{withdrawal.bankReferenceId}</span>
                <CopyButton value={withdrawal.bankReferenceId} label="mã Napas" />
              </p>
            )}
          </div>
          <WithdrawalProgressStepper withdrawal={withdrawal} />
        </div>

        {withdrawal.note && <p className="break-words text-[13px] text-slate-700">Ghi chú: {withdrawal.note}</p>}
        {withdrawal.disbursementError && (
          <p className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] leading-5 text-red-800">
            <CircleAlert size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            <span className="min-w-0 break-words">Lần chuyển gần nhất: {withdrawal.disbursementError}</span>
          </p>
        )}

        {withdrawal.status === "Approved" && <PaidProof at={withdrawal.processedAt || withdrawal.createdAt} proofUrl={withdrawal.proofUrl} />}

        {pending && (
          <>
            <div className="grid gap-3 @3xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <AutoPayPanel withdrawal={withdrawal} fund={fund} fundLoading={fundLoading} busyKey={busyKey} onAsk={onAskAuto} />
              <ManualPayPanel withdrawal={withdrawal} proofs={proofs} busyKey={busyKey} onApprove={onApprove} />
            </div>
            {rejecting ? (
              <RejectForm withdrawal={withdrawal} busyKey={busyKey} onReject={onReject} onClose={() => setRejecting(false)} />
            ) : (
              <button
                type="button"
                disabled={Boolean(busyKey)}
                onClick={() => setRejecting(true)}
                className="cursor-pointer rounded text-[13px] font-semibold text-red-700 hover:underline focus-ring disabled:cursor-not-allowed disabled:opacity-50"
              >
                Từ chối yêu cầu rút tiền
              </button>
            )}
          </>
        )}
      </div>
    </article>
  );
}

function ConfirmAutoModal({ withdrawal, fund, busy, onClose, onConfirm }) {
  const shortage = shortageOf(fund, withdrawal.amount);
  const rows = [
    ["Người nhận", withdrawal.verifiedAccountName || withdrawal.accountHolderName],
    ["Ngân hàng", withdrawal.bankName || withdrawal.bankCode],
    ["Số tài khoản", withdrawal.accountNumber],
    ...(typeof fund?.balance === "number" ? [["Số dư quỹ hiện tại", formatVnd(fund.balance)]] : []),
  ];
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Chuyển ${formatVnd(withdrawal.amount)} qua payOS?`}
      footer={
        <>
          <AdminButton tone="neutral" onClick={onClose} disabled={busy}>Hủy</AdminButton>
          <AdminButton loading={busy} onClick={() => onConfirm(withdrawal)}>Chuyển {formatVnd(withdrawal.amount)}</AdminButton>
        </>
      }
    >
      <dl className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4 text-[13px]">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 py-2.5">
            <dt className="shrink-0 text-slate-600">{label}</dt>
            <dd className="break-words text-right font-semibold text-slate-900 tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {shortage > 0 && (
        <p className="mt-3 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-[13px] leading-5 text-red-800">
          Quỹ thiếu {formatVnd(shortage)}. payOS có thể từ chối, khi đó lệnh vẫn nằm lại trong hàng chờ.
        </p>
      )}
      <p className="mt-3 text-[13px] leading-5 text-slate-700">
        {fund?.isSandbox
          ? "Hệ thống đang chạy giả lập, không có tiền thật nào được chuyển."
          : "Tiền đã chuyển thì không thu hồi được. Đừng tự chuyển khoản thêm cho lệnh này."}
      </p>
    </Modal>
  );
}

export default function PayoutWithdrawals({ withdrawals, fund, proofs, page, onPage, busyKey, onAutoPay, onApprove, onReject }) {
  const [asking, setAsking] = useState(null);
  const rows = withdrawals.data || [];
  const paged = paginateItems(rows, page, PAGE_SIZE);

  const confirmAuto = async (withdrawal) => {
    await onAutoPay(withdrawal);
    setAsking(null);
  };

  return (
    <div className="space-y-4">
      <p className="max-w-4xl text-[13px] leading-5 text-slate-700">
        Lệnh trong hạn mức ngày được payOS tự chuyển. Lệnh vượt hạn mức hoặc chuyển lỗi dừng ở đây chờ bạn. Mỗi lệnh chỉ chọn một cách trả để không trả tiền hai lần.
      </p>
      {withdrawals.error && <LoadError message={withdrawals.error} onRetry={withdrawals.reload} stale={Boolean(withdrawals.data)} />}
      {withdrawals.loading && <CardsSkeleton count={3} className="h-64" />}
      {withdrawals.data && rows.length === 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
          <AdminEmpty icon={HandCoins} title="Chưa có yêu cầu rút tiền nào" description="Lệnh rút từ ví gia sư sẽ tự hiện ở đây, kèm tiến trình chuyển tiền theo thời gian thực." />
        </div>
      )}
      {paged.items.map((withdrawal) => (
        <WithdrawalCard
          key={withdrawal.withdrawalId}
          withdrawal={withdrawal}
          fund={fund.data}
          fundLoading={fund.loading}
          proofs={proofs}
          busyKey={busyKey}
          onAskAuto={setAsking}
          onApprove={onApprove}
          onReject={onReject}
        />
      ))}
      <Pagination page={paged.page} totalItems={rows.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="yêu cầu rút" />
      {asking && <ConfirmAutoModal withdrawal={asking} fund={fund.data} busy={Boolean(busyKey)} onClose={() => setAsking(null)} onConfirm={confirmAuto} />}
    </div>
  );
}
