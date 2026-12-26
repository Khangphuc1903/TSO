import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Wallet, CreditCard } from "lucide-react";
import { isLoggedIn, getUser } from "../auth";
import { getMyPayments } from "../api/payment";
import StarfieldCanvas from "../components/StarfieldCanvas";
import { formatDateTimeVN, formatDateVN, formatVnd } from "../utils/format";

const STATUS = {
  Pending: { label: "Đang chờ", tone: "bg-amber-50 text-amber-800 border-amber-200" },
  Success: { label: "Đã thanh toán", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Paid: { label: "Đã thanh toán", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Failed: { label: "Thất bại", tone: "bg-red-50 text-red-700 border-red-200" },
  Cancelled: { label: "Đã hủy", tone: "bg-slate-100 text-slate-600 border-slate-200" },
  Refunded: { label: "Đã hoàn tiền", tone: "bg-sky-50 text-sky-700 border-sky-200" },
  PartiallyRefunded: { label: "Hoàn một phần", tone: "bg-sky-50 text-sky-700 border-sky-200" },
};

export default function PaymentHistory() {
  const navigate = useNavigate();
  const isTutor = (getUser()?.role || "").toLowerCase() === "tutor";
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }
    getMyPayments()
      .then((data) => setItems(Array.isArray(data) ? data : []))
      .catch(() => setError("Không tải được lịch sử thanh toán."))
      .finally(() => setLoading(false));
  }, [navigate]);

  return (
    <div className="min-h-screen bg-surface">
      <section className="relative overflow-hidden text-white">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-75" starCount={70} shootingStars />
        <div className="relative z-10 max-w-4xl mx-auto px-6 py-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-teal-100 bg-white/10 border border-white/15 px-3 py-1 rounded-full mb-3">
                <Wallet size={13} className="text-brand-300" />
                Giao dịch & đối soát
              </span>
              <h1 className="text-2xl sm:text-3xl font-bold text-white">Lịch sử thanh toán</h1>
              <p className="text-sm text-slate-200/85 mt-1">
                Các khoản đã thanh toán, hoàn tiền và đang chờ qua PayOS.
              </p>
            </div>
            {isTutor && (
              <Link
                to="/profile"
                className="text-xs font-semibold text-white bg-white/10 hover:bg-white/20 px-3.5 py-2 rounded-xl border border-white/20 transition flex items-center gap-1.5"
              >
                <CreditCard size={14} /> Cài đặt tài khoản ngân hàng nhận tiền &rarr;
              </Link>
            )}
          </div>
        </div>
      </section>

      <main className="max-w-4xl mx-auto px-6 py-8">
        {error && <div className="mb-4 text-sm text-red-600 bg-red-50 border border-red-100 rounded-lg px-3 py-2">{error}</div>}
        {loading ? (
          <p className="text-slate-500 inline-flex items-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Đang tải...
          </p>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-100 p-10 text-center">
            <p className="text-slate-500 mb-4">Chưa có giao dịch nào.</p>
            <Link to="/bookings" className="text-sm font-medium text-brand-600 hover:underline">
              Xem lịch học →
            </Link>
          </div>
        ) : (
          <ul className="space-y-3">
            {items.map((p) => {
              const status = STATUS[p.status] || { label: p.status, tone: STATUS.Cancelled.tone };
              return (
                <li key={p.paymentId} className="bg-white rounded-2xl border border-slate-100 p-4 flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-slate-900">{p.subjectName || `Buổi học #${p.bookingId}`}</p>
                    <p className="text-xs text-slate-500 mt-1">
                      {[p.tutorName || "Gia sư", p.paymentMethod || "PayOS"].join(" · ")}
                    </p>
                    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-xs">
                      <dt className="text-slate-500">{p.paidAt ? "Thanh toán lúc" : "Tạo lúc"}</dt>
                      <dd className="font-medium text-slate-700">{formatDateTimeVN(p.paidAt || p.createdAt) || "—"}</dd>
                      {p.scheduledDate && (
                        <>
                          <dt className="text-slate-500">Buổi học</dt>
                          <dd className="font-medium text-slate-700">
                            {[String(p.startTime || "").slice(0, 5), formatDateVN(p.scheduledDate)].filter(Boolean).join(" ")}
                          </dd>
                        </>
                      )}
                      {p.transactionCode && (
                        <>
                          <dt className="text-slate-500">Mã giao dịch</dt>
                          <dd className="font-mono text-slate-700 break-all">{p.transactionCode}</dd>
                        </>
                      )}
                    </dl>
                  </div>
                  <div className="text-right">
                    <p className="font-bold text-slate-900">{formatVnd(p.amount)}</p>
                    <span className={`mt-1.5 inline-block rounded-full border px-2.5 py-0.5 text-xs font-semibold ${status.tone}`}>
                      {status.label}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </main>
    </div>
  );
}
