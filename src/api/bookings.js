import axiosClient from "./axiosClient";

export async function createBooking(payload) {
  const res = await axiosClient.post("/bookings", payload);
  return res.data;
}

export async function createBookingMeetLink(bookingId) {
  const res = await axiosClient.post(`/bookings/${bookingId}/meet-link`);
  return res.data;
}
