import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  Banknote,
  CheckCircle2,
  Clock3,
  ExternalLink,
  Landmark,
  Lock,
  RefreshCw,
  ShieldCheck,
  Wallet,
  XCircle,
} from "lucide-react";
import { walletApi } from "../api/wallet";
import { getBankAccount } from "../api/payment";
import { API_ORIGIN } from "../api/axiosClient";
import { fileHref, formatDateTimeVN, formatVnd } from "../utils/format";
import BankAccountManager from "../components/BankAccountManager";
import StarfieldCanvas from "../components/StarfieldCanvas";
import { Spinner } from "../components/ui/Spinner";

function statusBadge(status) {
  switch (status) {
    case "Approved":
    case "Paid":
      return { cls: "bg-emerald-50 text-emerald-700 border-emerald-200", label: "Đã chuyển khoản" };
    case "Rejected":
      return { cls: "bg-red-50 text-red-700 border-red-200", label: "Từ chối (Hoàn ví)" };
    case "Unlocked":
      return { cls: "bg-brand-50 text-brand-700 border-brand-200", label: "Đã cộng vào ví" };
    case "Escrow":
      return { cls: "bg-amber-50 text-amber-700 border-amber-200", label: "Đang ký quỹ" };
    default:
      return { cls: "bg-amber-50 text-amber-700 border-amber-200", label: "Chờ Admin duyệt" };
  }
}

/** Tiền vào ví khi buổi học hoàn thành, nên lúc cộng ví khác lúc học viên thanh toán. */
function ledgerTime(item) {
  const at = formatDateTimeVN(item.createdAt);
  if (item.kind === "Withdrawal") return at;
  const paid = item.paidAt ? `Học viên thanh toán lúc ${formatDateTimeVN(item.paidAt)}` : "";
  if (item.direction === "Hold") return paid || at;
  const label = item.kind === "DirectPayout" ? "Chuyển khoản lúc" : "Cộng ví lúc";
  return [paid, `${label} ${at}`].filter(Boolean).join(" · ");
}

export default function TutorWallet() {
  const [wallet, setWallet] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [activeTab, setActiveTab] = useState("withdrawals"); // "withdrawals" | "ledger" | "bank"

  const loadWallet = async () => {
    setLoading(true);
    setError("");
    try {
      const [data, fallbackBank] = await Promise.all([
        walletApi.getMyWallet(),
        getBankAccount().catch(() => null),
      ]);
      setWallet({
        ...data,
        linkedBank: data?.linkedBank || fallbackBank || null,
      });
    } catch (err) {
      setError(err.response?.data?.message || "Không tải được thông tin ví gia sư.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadWallet();
  }, []);

  const handleWithdraw = async (e) => {
    e.preventDefault();
    setError("");
    setInfo("");
    const num = Number(amount);
    if (!num || num < (wallet?.minimumWithdrawal || 50000)) {
      setError(`Số tiền rút tối thiểu là ${formatVnd(wallet?.minimumWithdrawal || 50000)}.`);
      return;
    }
    if (num > Number(wallet?.availableBalance || 0)) {
      setError("Số tiền rút vượt quá số dư khả dụng trong ví.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await walletApi.requestWithdrawal(num, note.trim());
      setInfo(res.message || "Đã gửi yêu cầu rút tiền thành công.");
      setAmount("");
      setNote("");
      await loadWallet();
    } catch (err) {
      setError(err.response?.data?.message || "Không thể gửi yêu cầu rút tiền.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80 pb-16">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={70} shootingStars />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 pb-18 pt-9 sm:px-8">
          <div className="flex flex-col justify-between gap-6 lg:flex-row lg:items-end">
            <div>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-amber-300 backdrop-blur-sm">
                <Wallet size={14} />
                Ví tiền &amp; Nguồn tiền minh bạch
              </span>
              <h1 className="mt-3 text-3xl font-bold tracking-tight text-white sm:text-4xl">
                Ví <span className="text-brand-300">gia sư</span>
              </h1>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
                Theo dõi học phí đang ký quỹ, thu nhập khả dụng (80% thực nhận) và gửi yêu cầu rút tiền về tài khoản ngân hàng của bạn.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={loadWallet}
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition hover:bg-white/20 cursor-pointer"
              >
                <RefreshCw size={15} />
                Làm mới số dư
              </button>
              <Link
                to="/tutor/dashboard"
                className="inline-flex items-center gap-2 rounded-xl bg-amber-300 px-4 py-2.5 text-sm font-semibold text-slate-900 shadow-sm transition hover:bg-amber-200"
              >
                Về Dashboard <ArrowRight size={15} />
              </Link>
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-20 mx-auto -mt-10 max-w-[1440px] space-y-6 px-4 sm:px-8">
        {loading && !wallet ? (
          <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
            <Spinner />
            <p className="mt-3 text-sm text-slate-500">Đang tải dữ liệu ví gia sư...</p>
          </div>
        ) : (
          <>
            {/* 4 THẺ SỐ DƯ CHÍNH */}
            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <div className="rounded-2xl border border-emerald-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Số dư khả dụng</p>
                    <p className="mt-2 text-3xl font-extrabold text-slate-900">
                      {formatVnd(wallet?.availableBalance || 0)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Có thể tạo lệnh rút ngay</p>
                  </div>
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-emerald-50 text-emerald-600">
                    <Wallet size={20} />
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-amber-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-amber-700">Đang ký quỹ (Escrow)</p>
                    <p className="mt-2 text-3xl font-extrabold text-slate-900">
                      {formatVnd(wallet?.escrowBalance || 0)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Mở khóa sau khi hoàn thành buổi học</p>
                  </div>
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-amber-50 text-amber-600">
                    <Lock size={20} />
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-brand-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">Đang chờ duyệt rút</p>
                    <p className="mt-2 text-3xl font-extrabold text-slate-900">
                      {formatVnd(wallet?.pendingWithdrawalAmount || 0)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">Admin đang xử lý chuyển khoản</p>
                  </div>
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                    <Clock3 size={20} />
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
                <div className="flex items-start justify-between">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-600">Tổng đã rút về NH</p>
                    <p className="mt-2 text-3xl font-extrabold text-slate-900">
                      {formatVnd(wallet?.totalWithdrawn || 0)}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Phí nền tảng 20%: {formatVnd(wallet?.totalPlatformFee || 0)}
                    </p>
                  </div>
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-slate-100 text-slate-700">
                    <Landmark size={20} />
                  </span>
                </div>
              </div>
            </section>

            {/* SƠ ĐỒ NGUỒN TIỀN TRONG HỆ THỐNG */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center gap-2 mb-3">
                <ShieldCheck size={18} className="text-brand-600" />
                <h2 className="text-sm font-bold text-slate-900">Luồng nguồn tiền trong hệ thống TSGTutor</h2>
              </div>
              <div className="grid gap-3 sm:grid-cols-4 text-xs">
                <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
                  <p className="font-bold text-slate-900">1. Học viên thanh toán (100%)</p>
                  <p className="mt-1 text-slate-500">Qua VietQR PayOS ngay khi đăng ký gói tháng hoặc SOS.</p>
                </div>
                <div className="rounded-xl border border-amber-100 bg-amber-50/50 p-3">
                  <p className="font-bold text-amber-900">2. Ký quỹ TSG Escrow</p>
                  <p className="mt-1 text-amber-800/80">Hệ thống tạm giữ để bảo vệ cả học viên và gia sư đến khi học xong.</p>
                </div>
                <div className="rounded-xl border border-brand-100 bg-brand-50/50 p-3">
                  <p className="font-bold text-brand-900">3. Mở khóa Ví (80% / 20%)</p>
                  <p className="mt-1 text-brand-800/80">Hoàn tất buổi học: cộng 80% vào Ví gia sư, 20% phí vận hành nền tảng.</p>
                </div>
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
                  <p className="font-bold text-emerald-900">4. Rút về Ngân hàng</p>
                  <p className="mt-1 text-emerald-800/80">Gia sư tạo lệnh rút (tối thiểu 50.000 ₫), Admin chuyển khoản &amp; đính ảnh đối soát.</p>
                </div>
              </div>
            </section>

            {error && (
              <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
                {error}
              </div>
            )}
            {info && (
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">
                {info}
              </div>
            )}

            <div className="grid gap-6 lg:grid-cols-12 items-start">
              {/* CỘT TRÁI: FORM RÚT TIỀN */}
              <div className="lg:col-span-4 space-y-5">
                <form
                  onSubmit={handleWithdraw}
                  className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm space-y-4"
                >
                  <div className="flex items-center gap-2">
                    <Banknote size={19} className="text-brand-600" />
                    <h2 className="text-base font-bold text-slate-900">Yêu cầu rút tiền về ngân hàng</h2>
                  </div>

                  {wallet?.linkedBank ? (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs space-y-1">
                      <p className="text-slate-500">Tài khoản nhận tiền mặc định:</p>
                      <p className="font-bold text-slate-900">
                        {wallet.linkedBank.bankCode} — {wallet.linkedBank.accountNumber}
                      </p>
                      <p className="text-slate-700">{wallet.linkedBank.accountHolderName}</p>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800 space-y-2">
                      <p className="font-semibold">Bạn chưa liên kết tài khoản ngân hàng.</p>
                      <button
                        type="button"
                        onClick={() => setActiveTab("bank")}
                        className="font-bold text-brand-700 underline cursor-pointer"
                      >
                        Mở mục Tài khoản ngân hàng để thiết lập ngay →
                      </button>
                    </div>
                  )}

                  <label className="block text-xs font-semibold text-slate-700">
                    Số tiền muốn rút (₫)
                    <div className="mt-1 flex gap-2">
                      <input
                        type="number"
                        min={wallet?.minimumWithdrawal || 50000}
                        max={wallet?.availableBalance || 0}
                        step="1000"
                        value={amount}
                        onChange={(e) => setAmount(e.target.value)}
                        placeholder={`Tối thiểu ${formatVnd(wallet?.minimumWithdrawal || 50000)}`}
                        className="flex-1 rounded-xl border border-slate-200 px-3 py-2.5 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                      />
                      <button
                        type="button"
                        onClick={() => setAmount(String(Math.floor(wallet?.availableBalance || 0)))}
                        disabled={!wallet?.availableBalance}
                        className="rounded-xl border border-slate-200 bg-slate-50 px-3 text-xs font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer disabled:opacity-40"
                      >
                        Rút hết
                      </button>
                    </div>
                  </label>

                  <label className="block text-xs font-semibold text-slate-700">
                    Ghi chú (tùy chọn)
                    <input
                      type="text"
                      maxLength={300}
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                      placeholder="VD: Rút thu nhập tháng này"
                      className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                    />
                  </label>

                  {Number(wallet?.availableBalance || 0) < (wallet?.minimumWithdrawal || 50000) && (
                    <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 text-xs text-slate-600">
                      Số dư khả dụng hiện tại là <strong>{formatVnd(wallet?.availableBalance || 0)}</strong> (cần tối thiểu{" "}
                      <strong>{formatVnd(wallet?.minimumWithdrawal || 50000)}</strong>). Nếu học viên đã thanh toán nhưng tiền đang ở mục{" "}
                      <strong>Đang ký quỹ</strong>, hãy hoàn thành buổi học để mở khóa 80% vào số dư khả dụng.
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !wallet?.linkedBank || Number(wallet?.availableBalance || 0) < (wallet?.minimumWithdrawal || 50000)}
                    className="w-full rounded-xl bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed py-3 text-sm font-bold text-white shadow-sm transition cursor-pointer"
                  >
                    {submitting ? "Đang gửi yêu cầu..." : "Gửi yêu cầu rút tiền"}
                  </button>
                </form>
              </div>

              {/* CỘT PHẢI: TABS LỊCH SỬ RÚT / DÒNG TIỀN / NGÂN HÀNG */}
              <div className="lg:col-span-8 rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
                <div className="flex flex-wrap border-b border-slate-100 px-4 pt-3 gap-2">
                  {[
                    { id: "withdrawals", label: `Lịch sử rút tiền (${wallet?.withdrawals?.length || 0})` },
                    { id: "ledger", label: `Nhật ký nguồn tiền (${wallet?.ledger?.length || 0})` },
                    { id: "bank", label: "Tài khoản ngân hàng nhận tiền" },
                  ].map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setActiveTab(t.id)}
                      className={`px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition cursor-pointer ${
                        activeTab === t.id
                          ? "border-brand-600 text-brand-700"
                          : "border-transparent text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                <div className="p-6">
                  {activeTab === "withdrawals" && (
                    <div className="space-y-3">
                      {!wallet?.withdrawals?.length ? (
                        <p className="text-sm text-slate-500 py-6 text-center">
                          Bạn chưa gửi yêu cầu rút tiền nào.
                        </p>
                      ) : (
                        wallet.withdrawals.map((w) => {
                          const badge = statusBadge(w.status);
                          const proof = w.proofUrl ? fileHref(w.proofUrl, API_ORIGIN) : "";
                          return (
                            <div
                              key={w.withdrawalId}
                              className="rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-bold text-slate-900">
                                    Lệnh rút #{w.withdrawalId} — {formatVnd(w.amount)}
                                  </span>
                                  <span className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${badge.cls}`}>
                                    {badge.label}
                                  </span>
                                </div>
                                <p className="text-xs text-slate-600">
                                  Ngân hàng: {w.bankCode} · {w.accountNumber} · {w.accountHolderName}
                                </p>
                                <p className="text-[11px] text-slate-400">
                                  Tạo lúc: {formatDateTimeVN(w.createdAt)}
                                  {w.processedAt ? ` · Xử lý lúc: ${formatDateTimeVN(w.processedAt)}` : ""}
                                </p>
                                {w.note && <p className="text-xs text-slate-500 italic">Ghi chú: {w.note}</p>}
                              </div>
                              {proof && (
                                <a
                                  href={proof}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-semibold text-emerald-700 hover:bg-emerald-100 shrink-0"
                                >
                                  Xem minh chứng CK <ExternalLink size={12} />
                                </a>
                              )}
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {activeTab === "ledger" && (
                    <div className="space-y-2.5">
                      {!wallet?.ledger?.length ? (
                        <p className="text-sm text-slate-500 py-6 text-center">
                          Chưa có biến động nguồn tiền nào.
                        </p>
                      ) : (
                        wallet.ledger.map((item, idx) => {
                          const badge = statusBadge(item.status);
                          const isOut = item.direction === "Out";
                          const isHold = item.direction === "Hold";
                          return (
                            <div
                              key={`${item.kind}-${idx}`}
                              className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                            >
                              <div className="flex items-start gap-3">
                                <span
                                  className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                                    isOut
                                      ? "bg-slate-200 text-slate-700"
                                      : isHold
                                        ? "bg-amber-100 text-amber-700"
                                        : "bg-emerald-100 text-emerald-700"
                                  }`}
                                >
                                  {isOut ? <ArrowUpRight size={16} /> : isHold ? <Lock size={15} /> : <ArrowDownLeft size={16} />}
                                </span>
                                <div>
                                  <p className="text-sm font-semibold text-slate-900">{item.title}</p>
                                  <p className="text-xs text-slate-500">{item.description}</p>
                                  <p className="text-[11px] text-slate-400 mt-0.5">
                                    {ledgerTime(item)}
                                    {item.platformFee > 0 ? ` · Học viên trả ${formatVnd(item.grossAmount)} (Phí sàn 20%: ${formatVnd(item.platformFee)})` : ""}
                                  </p>
                                </div>
                              </div>
                              <div className="text-right shrink-0">
                                <p
                                  className={`text-sm font-bold ${
                                    isOut ? "text-slate-700" : isHold ? "text-amber-700" : "text-emerald-700"
                                  }`}
                                >
                                  {isOut ? "-" : isHold ? "" : "+"}
                                  {formatVnd(item.netAmount)}
                                </p>
                                <span className={`inline-block mt-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold ${badge.cls}`}>
                                  {badge.label}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  )}

                  {activeTab === "bank" && (
                    <div>
                      <BankAccountManager onAccountSaved={loadWallet} />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
