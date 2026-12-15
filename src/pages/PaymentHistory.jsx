import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Loader2, Wallet, CreditCard } from "lucide-react";
import { isLoggedIn, getUser } from "../auth";
import { getMyPayments } from "../api/payment";
import StarfieldCanvas from "../components/StarfieldCanvas";

const STATUS_LABEL = {
  Pending: "Đang chờ",
  Success: "Đã thanh toán",
  Paid: "Đã thanh toán",
  Failed: "Thất bại",
  Cancelled: "Đã hủy",
  Refunded: "Đã hoàn tiền",
  PartiallyRefunded: "Hoàn một phần",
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
            {items.map((p) => (
              <li key={p.paymentId} className="bg-white rounded-2xl border border-slate-100 p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{p.subjectName || `Buổi học #${p.bookingId}`}</p>
                  <p className="text-xs text-slate-500 mt-1">
                    {[p.tutorName || "Gia sư", p.scheduledDate, p.paymentMethod || "PayOS"].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-bold text-slate-900">{Number(p.amount).toLocaleString("vi-VN")} ₫</p>
                  <p className="text-xs text-slate-500 mt-1">{STATUS_LABEL[p.status] || p.status}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
