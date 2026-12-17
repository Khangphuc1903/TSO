import axiosClient from "./axiosClient";

export async function createPaymentIntent(bookingId, couponCode, bookingIds = null) {
  const payload = {
    bookingId,
    couponCode: couponCode || null,
  };
  if (Array.isArray(bookingIds) && bookingIds.length > 0) {
    payload.bookingIds = bookingIds;
  }
  const res = await axiosClient.post("/payments/create-intent", payload);
  return res.data;
}

export async function getPaymentByBooking(bookingId) {
  const res = await axiosClient.get(`/payments/booking/${bookingId}`);
  return res.data;
}

export async function getRefundPreview(bookingId) {
  const res = await axiosClient.get(`/payments/booking/${bookingId}/refund-preview`);
  return res.data;
}

export async function cancelAndRefundBooking(bookingId, reason) {
  const res = await axiosClient.post(`/payments/booking/${bookingId}/cancel`, { reason });
  return res.data;
}

export async function cancelMonthBookings(bookingIds, reason) {
  const res = await axiosClient.post("/payments/bookings/cancel-month", { bookingIds, reason });
  return res.data;
}

export async function getMyPayments() {
  const res = await axiosClient.get("/payments/mine");
  return res.data;
}

export async function getBankAccount() {
  const res = await axiosClient.get("/payments/bank-account");
  return res.data;
}

export async function saveBankAccount(data) {
  const res = await axiosClient.post("/payments/bank-account", data);
  return res.data;
}

export async function uploadQrImage(file) {
  const formData = new FormData();
  formData.append("file", file);
  const res = await axiosClient.post("/payments/upload-qr", formData);
  return res.data;
}

export async function simulatePaymentSuccess(bookingId) {
  const res = await axiosClient.post(`/payments/booking/${bookingId}/simulate-success`);
  return res.data;
}
