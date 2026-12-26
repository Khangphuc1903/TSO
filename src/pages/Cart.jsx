import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  Clock,
  GraduationCap,
  MapPin,
  ShieldCheck,
  ShoppingCart,
  Trash2,
  User,
  Sparkles,
} from "lucide-react";
import { useCart } from "../context/CartContext";
import { avatarUrl } from "../auth";
import ConfirmModal from "../components/ui/ConfirmModal";
import { cancelMonthBookings } from "../api/payment";
import { groupBookingsByBillingCycle } from "../utils/billingCycle";
import { formatDateTimeVN } from "../utils/format";

export default function Cart() {
  const navigate = useNavigate();
  const {
    cartItems,
    cartCount,
    loading,
    selectedIds,
    toggleSelect,
    toggleSelectAll,
    removeItem,
    refreshCart,
  } = useCart();

  const [deletingId, setDeletingId] = useState(null);
  const [cancellingMonth, setCancellingMonth] = useState("");
  const [removeError, setRemoveError] = useState("");
  // Confirm modal state (thay thế window.confirm)
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBookingId, setConfirmBookingId] = useState(null);
  const [confirmMonthGroup, setConfirmMonthGroup] = useState(null);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const payableItems = cartItems.filter((item) => item.status !== "AwaitingTutor");
  const selectedItems = payableItems.filter((item) => selectedIds.includes(item.bookingId));
  const subtotal = selectedItems.reduce((sum, item) => sum + Number(item.price || 0), 0);
  const total = subtotal;

  const monthGroups = useMemo(() => groupBookingsByBillingCycle(cartItems), [cartItems]);

  const goCheckoutItems = (items) => {
    if (!items || items.length === 0) return;
    if (items.length === 1) {
      navigate(`/checkout/${items[0].bookingId}`);
      return;
    }
    const ids = items.map((i) => i.bookingId).join(",");
    navigate(`/checkout/${items[0].bookingId}?ids=${ids}`);
  };

  const handleCancelMonth = (group) => {
    setConfirmBookingId(null);
    setConfirmMonthGroup(group);
    setConfirmOpen(true);
  };

  const handleRemoveItem = (bookingId) => {
    setConfirmMonthGroup(null);
    setConfirmBookingId(bookingId);
    setConfirmOpen(true);
  };

  const handleConfirmRemoveItem = async () => {
    setConfirmOpen(false);
    setRemoveError("");
    if (confirmMonthGroup) {
      setCancellingMonth(confirmMonthGroup.ym);
      try {
        await cancelMonthBookings(
          confirmMonthGroup.items.map((i) => i.bookingId),
          `Học viên hủy lịch ${confirmMonthGroup.label}`
        );
        await refreshCart();
      } catch (err) {
        setRemoveError(err.response?.data?.message || "Không thể hủy lịch theo tháng.");
      } finally {
        setCancellingMonth("");
        setConfirmMonthGroup(null);
      }
      return;
    }
    setDeletingId(confirmBookingId);
    const result = await removeItem(confirmBookingId);
    if (!result.success) setRemoveError(result.message);
    setDeletingId(null);
  };

  const handleCheckout = () => {
    if (selectedItems.length === 0) return;
    if (selectedItems.length === 1) {
      navigate(`/checkout/${selectedItems[0].bookingId}`);
      return;
    }
    const ids = selectedItems.map((i) => i.bookingId).join(",");
    navigate(`/checkout/${selectedItems[0].bookingId}?ids=${ids}`);
  };

  return (
    <div className="min-h-screen bg-slate-50 pb-20">

      <main className="max-w-6xl mx-auto pt-8 px-4 sm:px-6">
        {/* Breadcrumb & Header */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 mb-1">
              <Link to="/" className="hover:text-slate-800">Trang chủ</Link>
              <span>/</span>
              <span className="text-brand-600 font-medium">Giỏ hàng & Đơn chờ thanh toán</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 flex items-center gap-3">
              Giỏ hàng học tập
              {cartCount > 0 && (
                <span className="text-xs font-semibold px-2.5 py-1 rounded-full bg-brand-50 text-brand-600 border border-brand-200">
                  {cartCount} buổi học
                </span>
              )}
            </h1>
          </div>

          <Link
            to="/tutors"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100/80 px-4 py-2 rounded-xl transition"
          >
            <GraduationCap size={16} />
            Tìm thêm gia sư
          </Link>
        </div>

        {removeError && (
          <div className="mb-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
            {removeError}
          </div>
        )}

        {loading ? (
          <div className="bg-white rounded-2xl p-16 border border-slate-100 text-center shadow-sm">
            <div className="w-10 h-10 border-4 border-brand-600 border-t-transparent rounded-full animate-spin mx-auto mb-4" />
            <p className="text-slate-500 font-medium">Đang kiểm tra giỏ hàng của bạn...</p>
          </div>
        ) : cartItems.length === 0 ? (
          /* EMPTY STATE */
          <div className="bg-white rounded-3xl p-12 sm:p-16 border border-slate-100 text-center shadow-sm max-w-2xl mx-auto my-8">
            <div className="w-20 h-20 rounded-full bg-brand-50 text-brand-600 flex items-center justify-center mx-auto mb-6 shadow-inner">
              <ShoppingCart size={36} />
            </div>
            <h2 className="text-2xl font-bold text-slate-900 mb-2">Giỏ hàng của bạn đang trống</h2>
            <p className="text-slate-500 text-sm max-w-md mx-auto mb-8 leading-relaxed">
              Bạn chưa có buổi học nào đang chờ thanh toán. Hãy khám phá danh sách gia sư chất lượng cao và chọn các khung giờ học phù hợp để thêm vào danh sách!
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <Link
                to="/tutors"
                className="bg-brand-600 hover:bg-brand-700 text-white font-semibold px-6 py-3 rounded-xl text-sm transition shadow-sm inline-flex items-center gap-2"
              >
                <GraduationCap size={18} />
                Khám phá gia sư ngay
              </Link>
              <Link
                to="/bookings"
                className="bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold px-6 py-3 rounded-xl text-sm transition inline-flex items-center gap-2"
              >
                <Calendar size={18} />
                Xem lịch học của tôi
              </Link>
            </div>
          </div>
        ) : (
          /* CART CONTENT */
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* CỘT DANH SÁCH MỤC GIỎ HÀNG (7 CỘT) */}
            <div className="lg:col-span-7 space-y-4">
              {/* Toolbar chọn tất cả */}
              <div className="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <label className="flex items-center gap-3 cursor-pointer text-sm font-medium text-slate-700 select-none">
                  <input
                    type="checkbox"
                    disabled={payableItems.length === 0}
                    checked={payableItems.length > 0 && selectedIds.length === payableItems.length}
                    onChange={toggleSelectAll}
                    className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300 disabled:opacity-40"
                  />
                  <span>
                    Chọn tất cả có thể thanh toán ({payableItems.length}/{cartItems.length} buổi học)
                  </span>
                </label>
                <div className="flex items-center gap-2">
                  {monthGroups.length > 1 && payableItems.length > 0 && (
                    <button
                      type="button"
                      onClick={() => goCheckoutItems(payableItems)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-brand-600 hover:bg-brand-700 text-white transition"
                    >
                      Nộp hết ({payableItems.length} buổi)
                    </button>
                  )}
                  <span className="text-xs text-slate-400">
                    Đã chọn: <strong className="text-slate-700">{selectedItems.length}</strong>
                  </span>
                </div>
              </div>

              {/* Danh sách nhóm theo tháng */}
              <div className="space-y-5">
                {monthGroups.map((group) => (
                  <div key={group.ym} className="space-y-3">
                    <div className="bg-slate-100/90 border border-slate-200 rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {group.label} · {group.items.length} buổi
                        </p>
                        <p className="text-xs text-slate-500">
                          Tổng tháng: <strong className="text-slate-800">{group.total.toLocaleString("vi-VN")} ₫</strong>
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {group.payable.length > 0 && (
                          <button
                            type="button"
                            onClick={() => goCheckoutItems(group.payable)}
                            className="inline-flex items-center gap-1 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold px-3 py-1.5 rounded-lg transition"
                          >
                            Thanh toán {group.label} ({group.payable.length} buổi)
                            <ArrowRight size={13} />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={cancellingMonth === group.ym}
                          onClick={() => handleCancelMonth(group)}
                          className="inline-flex items-center gap-1 border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 text-xs font-semibold px-3 py-1.5 rounded-lg transition disabled:opacity-50"
                        >
                          <Trash2 size={13} />
                          {cancellingMonth === group.ym ? "Đang hủy..." : `Hủy cả ${group.label.toLowerCase()}`}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-3.5">
                      {group.items.map((item) => {
                  const isWaitingTutor = item.status === "AwaitingTutor";
                  const isSelected = !isWaitingTutor && selectedIds.includes(item.bookingId);
                  const isDeleting = deletingId === item.bookingId;

                  return (
                    <article
                      key={item.bookingId}
                      className={`bg-white rounded-2xl border p-5 transition-all shadow-sm ${
                        isWaitingTutor
                          ? "border-amber-200/90 bg-amber-50/20"
                          : isSelected
                          ? "border-brand-300 ring-1 ring-brand-200 shadow-md"
                          : "border-slate-200/80 hover:border-slate-300"
                      }`}
                    >
                      <div className="flex items-start gap-4">
                        {/* Checkbox chọn */}
                        <div className="pt-1">
                          <input
                            type="checkbox"
                            disabled={isWaitingTutor}
                            checked={isSelected}
                            onChange={() => toggleSelect(item.bookingId)}
                            title={isWaitingTutor ? "Đang chờ gia sư xác nhận, chưa thể thanh toán" : "Chọn thanh toán"}
                            className="w-4 h-4 rounded text-brand-600 focus:ring-brand-500 border-slate-300 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                          />
                        </div>

                        {/* Thông tin buổi học */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-start justify-between gap-3 mb-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2 mb-1">
                                <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
                                  {item.subjectName}
                                </span>
                                {item.isCustomRequest && (
                                  <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-700 border border-indigo-200">
                                    Lịch theo yêu cầu
                                  </span>
                                )}
                                <span className="text-xs text-slate-400">
                                  #{item.bookingId}
                                </span>
                              </div>
                              <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
                                <User size={16} className="text-slate-400 shrink-0" />
                                {item.tutorName}
                              </h3>
                            </div>

                            {/* Học phí */}
                            <div className="text-right shrink-0">
                              <p className="text-lg font-extrabold text-brand-600">
                                {Number(item.price || 0).toLocaleString("vi-VN")} ₫
                              </p>
                              {isWaitingTutor ? (
                                <span className="inline-block text-[11px] font-semibold text-orange-700 bg-orange-50 px-2 py-0.5 rounded-full border border-orange-200">
                                  Chờ gia sư xác nhận
                                </span>
                              ) : item.isCustomRequest ? (
                                <span className="inline-block text-[11px] font-semibold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                                  Gia sư đã xác nhận · Chờ thanh toán
                                </span>
                              ) : (
                                <span className="inline-block text-[11px] font-medium text-amber-600 bg-amber-50 px-2 py-0.5 rounded-full border border-amber-200">
                                  Chờ thanh toán
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Chi tiết ngày, giờ, hình thức */}
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 py-3 my-2 border-y border-slate-100 bg-slate-50/50 rounded-xl px-3">
                            <div className="flex items-center gap-2">
                              <Calendar size={14} className="text-brand-600 shrink-0" />
                              <span>Ngày: <strong>{item.scheduledDate}</strong></span>
                            </div>
                            <div className="flex items-center gap-2">
                              <Clock size={14} className="text-brand-600 shrink-0" />
                              <span>Giờ: <strong>{item.startTime} – {item.endTime}</strong></span>
                            </div>
                            <div className="flex items-center gap-2 sm:col-span-2">
                              <MapPin size={14} className="text-brand-600 shrink-0" />
                              <span>Hình thức: <strong>{item.teachingMode || "Online"}</strong></span>
                            </div>
                          </div>

                          {isWaitingTutor ? (
                            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2 mb-3">
                              Lịch học theo yêu cầu đang chờ gia sư xác nhận. Nút thanh toán sẽ tự mở khi gia sư đồng ý (cần thanh toán trong vòng 12 giờ sau khi được duyệt).
                            </p>
                          ) : item.paymentDeadlineAt ? (
                            <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200/80 rounded-xl px-3 py-2 mb-3">
                              Hạn thanh toán:{" "}
                              <strong>{formatDateTimeVN(item.paymentDeadlineAt)}</strong> — quá hạn lịch sẽ tự động hủy.
                            </p>
                          ) : null}

                          {/* Nút hành động */}
                          <div className="flex items-center justify-between pt-1">
                            <button
                              type="button"
                              disabled={isDeleting}
                              onClick={() => handleRemoveItem(item.bookingId)}
                              className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-red-600 font-medium transition py-1"
                            >
                              <Trash2 size={14} />
                              {isDeleting ? "Đang xóa..." : isWaitingTutor ? "Hủy yêu cầu" : "Xóa khỏi danh sách"}
                            </button>

                            {isWaitingTutor ? (
                              <button
                                type="button"
                                disabled
                                className="inline-flex items-center gap-1.5 bg-slate-100 text-slate-400 border border-slate-200 text-xs font-semibold px-4 py-2 rounded-xl cursor-not-allowed"
                              >
                                <Clock size={13} />
                                Đợi gia sư xác nhận
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => navigate(`/checkout/${item.bookingId}`)}
                                className="inline-flex items-center gap-1 bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold px-4 py-2 rounded-xl transition shadow-sm"
                              >
                                Thanh toán buổi này
                                <ArrowRight size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      </div>
                    </article>
                  );
                })}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* CỘT TỔNG HỢP & TIẾN HÀNH THANH TOÁN (5 CỘT) */}
            <div className="lg:col-span-5">
              <div className="bg-white rounded-3xl p-6 border border-slate-200/80 shadow-sm sticky top-24 space-y-6">
                <h3 className="text-lg font-bold text-slate-900 pb-3 border-b border-slate-100 flex items-center justify-between">
                  <span>Tóm tắt đơn hàng</span>
                  <span className="text-xs font-normal text-slate-500">
                    {selectedItems.length} buổi được chọn
                  </span>
                </h3>

                {/* Chi tiết chi phí */}
                <div className="space-y-3 text-sm">
                  <div className="flex justify-between text-slate-600">
                    <span>Tạm tính học phí ({selectedItems.length} buổi):</span>
                    <span className="font-semibold text-slate-900">
                      {subtotal.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>

                  <div className="flex justify-between text-slate-600">
                    <span>Phí bảo đảm Escrow:</span>
                    <span className="text-emerald-600 font-medium">Miễn phí</span>
                  </div>

                  <div className="pt-3 border-t border-slate-100 flex justify-between items-baseline">
                    <div>
                      <span className="text-base font-bold text-slate-900">Tổng thanh toán:</span>
                      <p className="text-[11px] text-slate-400">Đã bao gồm thuế & phí tạm giữ</p>
                    </div>
                    <span className="text-2xl font-extrabold text-brand-600">
                      {total.toLocaleString("vi-VN")} ₫
                    </span>
                  </div>
                </div>

                {/* Nút hành động */}
                <button
                  type="button"
                  onClick={handleCheckout}
                  disabled={selectedItems.length === 0}
                  className="w-full bg-brand-600 hover:bg-brand-700 disabled:opacity-50 text-white font-bold py-3.5 px-4 rounded-xl text-sm shadow-md shadow-brand-600/20 transition flex items-center justify-center gap-2"
                >
                  <Sparkles size={18} />
                  Tiến hành thanh toán ({selectedItems.length})
                </button>

                {/* Badge cam kết bảo vệ */}
                <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-2xl p-4 text-xs space-y-2">
                  <div className="flex items-center gap-2 text-emerald-800 font-bold">
                    <ShieldCheck size={18} className="text-emerald-600 shrink-0" />
                    Bảo đảm an toàn học phí TSG Escrow
                  </div>
                  <p className="text-emerald-700/90 leading-relaxed">
                    Học phí được tạm giữ an toàn. Hệ thống tự động hoàn tiền 100% vào tài khoản của bạn nếu gia sư không xác nhận lịch học.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}
        {/* Confirm modal xóa khỏi giỏ hàng / hủy theo tháng */}
        <ConfirmModal
          isOpen={confirmOpen}
          onClose={() => {
            setConfirmOpen(false);
            setConfirmMonthGroup(null);
          }}
          title={confirmMonthGroup ? `Xác nhận hủy cả ${confirmMonthGroup.label}` : "Xác nhận xóa khỏi giỏ hàng"}
          message={
            confirmMonthGroup
              ? `Bạn có chắc chắn muốn hủy toàn bộ ${confirmMonthGroup.items.length} buổi học trong ${confirmMonthGroup.label}?`
              : "Bạn có chắc chắn muốn bỏ buổi học này khỏi danh sách?"
          }
          confirmLabel={confirmMonthGroup ? "Hủy cả tháng" : "Xóa"}
          cancelLabel="Quay lại"
          onConfirm={handleConfirmRemoveItem}
          confirmVariant="destructive"
        />
      </main>
    </div>
  );
}
