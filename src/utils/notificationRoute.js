export function getNotificationTarget(n, userRole = "") {
  if (!n) return null;
  const id = n.relatedEntityId;
  const type = n.type || "";
  const entity = n.relatedEntityType || "";
  const isAdmin = String(userRole || "").toLowerCase() === "admin";

  // 1. Đánh giá mới / Review
  if (type === "NewReview" || entity === "Review") {
    return isAdmin ? "/admin?tab=reviews" : "/tutor/dashboard#reviews";
  }

  // 2. Báo cáo học tập & điểm danh
  if (type === "LessonReport") {
    return isAdmin ? "/admin" : "/learning-reports";
  }

  // 3. Thanh toán / Hoàn tiền / Giải ngân
  if (type === "BookingApprovedForPayment") {
    return isAdmin ? "/admin?tab=payouts" : (id ? `/checkout/${id}` : "/cart");
  }
  if (type === "TutorPayout" || type === "RefundConfirmed" || type === "SosRefundConfirmed" || type.includes("Payout") || type.includes("Refund")) {
    return isAdmin ? "/admin?tab=payouts" : "/payments";
  }

  // 4. Lịch học / Đặt lịch (Booking)
  if (entity === "Booking" || type.includes("Booking") || type === "LessonReminder" || type === "PaymentSuccess") {
    return isAdmin ? "/admin?tab=payouts" : "/bookings";
  }

  // 5. Cứu viện bài tập SOS
  if (entity === "SosSession" && id) {
    return isAdmin ? "/admin?tab=payouts" : `/sos/session/${id}`;
  }
  if (entity === "SosRequest" || type.includes("Sos")) {
    return isAdmin ? "/admin?tab=payouts" : "/sos";
  }

  // 6. Nhóm học (Study Group) & Lời mời Mentor
  if (type === "MentorInvite") {
    return "/tutor";
  }
  if (type === "GroupJoinRequest" && id) {
    return `/study-groups/mine?duyet=${id}`;
  }
  if (type === "GroupPostReview" && id) {
    return `/study-groups/${id}#bai-cho`;
  }
  if (entity === "StudyGroup" || type.includes("Group") || type.includes("Mentor")) {
    return id ? `/study-groups/${id}` : "/study-groups";
  }

  // 7. Xác minh danh tính / Hồ sơ gia sư
  if (entity === "IdentityDocument" || type.includes("Identity")) {
    return isAdmin ? "/admin?tab=identity" : "/tutor-identity";
  }

  // 8. Tin nhắn / Hội thoại
  if (type === "NewGroupMessage") {
    return id ? `/messages?tab=groups&g=${id}` : "/messages?tab=groups";
  }
  if (type === "NewMessage") {
    return id ? `/messages?c=${id}` : "/messages";
  }
  if (entity === "Conversation" || type.includes("Message")) {
    return id ? `/messages?c=${id}` : "/messages";
  }

  // 9. Báo cáo vi phạm / Cảnh cáo
  if (entity === "Report" || type.includes("Report")) {
    return isAdmin ? "/admin?tab=reports" : "/profile";
  }

  return null;
}
