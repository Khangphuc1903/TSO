import { createContext, useContext, useEffect, useState, useCallback } from "react";
import { getMyBookings } from "../api/study";
import { cancelAndRefundBooking } from "../api/payment";
import { getUser, isLoggedIn } from "../auth";

const CartContext = createContext(null);

export function CartProvider({ children }) {
  const [cartItems, setCartItems] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);

  const refreshCart = useCallback(async () => {
    if (!isLoggedIn()) {
      setCartItems([]);
      setSelectedIds([]);
      return;
    }

    const user = getUser();
    const isTutor = (user?.role || "").toLowerCase() === "tutor";
    if (isTutor) {
      setCartItems([]);
      return;
    }

    try {
      setLoading(true);
      const bookings = await getMyBookings();
      // Các buổi học nằm trong giỏ: đơn Other đang chờ gia sư duyệt HOẶC đơn sẵn sàng thanh toán
      const unpaid = (bookings || []).filter(
        (b) =>
          b.status === "AwaitingTutor" ||
          (b.status === "Pending" && (b.paymentStatus === "Unpaid" || b.paymentStatus === "Pending"))
      );
      setCartItems(unpaid);
      setSelectedIds((prev) => {
        const payableIds = unpaid.filter((item) => item.status !== "AwaitingTutor").map((item) => item.bookingId);
        const filtered = prev.filter((id) => payableIds.includes(id));
        return filtered.length > 0 ? filtered : payableIds;
      });
    } catch {
      // Bỏ qua lỗi kết nối
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshCart();
  }, [refreshCart]);

  const toggleSelect = (bookingId) => {
    const target = cartItems.find((item) => item.bookingId === bookingId);
    if (target?.status === "AwaitingTutor") return;
    setSelectedIds((prev) =>
      prev.includes(bookingId)
        ? prev.filter((id) => id !== bookingId)
        : [...prev, bookingId]
    );
  };

  const toggleSelectAll = () => {
    const payableIds = cartItems.filter((item) => item.status !== "AwaitingTutor").map((item) => item.bookingId);
    if (selectedIds.length === payableIds.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(payableIds);
    }
  };

  const removeItem = async (bookingId, reason = "Học viên xóa khỏi giỏ hàng") => {
    try {
      await cancelAndRefundBooking(bookingId, reason);
    } catch (err) {
      const message = err.response?.data?.message || "Không thể xóa buổi học.";
      const alreadyGone = /đã được hủy|đã hủy/i.test(message);
      if (!alreadyGone) return { success: false, message };
    }
    setCartItems((prev) => prev.filter((item) => item.bookingId !== bookingId));
    setSelectedIds((prev) => prev.filter((id) => id !== bookingId));
    return { success: true };
  };

  const cartCount = cartItems.length;

  return (
    <CartContext.Provider
      value={{
        cartItems,
        cartCount,
        loading,
        selectedIds,
        toggleSelect,
        toggleSelectAll,
        removeItem,
        refreshCart,
      }}
    >
      {children}
    </CartContext.Provider>
  );
}

export function useCart() {
  const context = useContext(CartContext);
  if (!context) {
    throw new Error("useCart must be used within a CartProvider");
  }
  return context;
}
