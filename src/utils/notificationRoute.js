import {
  AlertTriangle,
  Bell,
  BookOpen,
  CalendarCheck,
  MessageCircle,
  ShieldCheck,
  Star,
  Users,
  Wallet,
  Zap,
} from "lucide-react";

export function getNotificationMeta(n) {
  const type = n?.type || "";
  const entity = n?.relatedEntityType || "";

  if (type === "LessonReport") {
    return {
      category: "booking",
      label: "Báo cáo học tập",
      Icon: BookOpen,
      iconBg: "bg-teal-50 text-teal-600 ring-teal-100",
      pill: "bg-teal-50 text-teal-700",
    };
  }
  if (
    type === "MonthlyPaymentReminder" ||
    type === "TutorPayout" ||
    type.startsWith("Withdrawal") ||
    type.startsWith("EscrowCycle") ||
    type === "RefundConfirmed" ||
    type === "SosRefundConfirmed" ||
    type === "BookingApprovedForPayment" ||
    type === "PaymentSuccess" ||
    type.includes("Payout") ||
    type.includes("Refund") ||
    type.includes("Payment")
  ) {
    return {
      category: "payment",
      label: type === "MonthlyPaymentReminder" ? "Nhắc học phí" : "Thanh toán",
      Icon: Wallet,
      iconBg: "bg-emerald-50 text-emerald-600 ring-emerald-100",
      pill: "bg-emerald-50 text-emerald-700",
    };
  }
  if (entity === "SosSession" || entity === "SosRequest" || type.includes("Sos")) {
    return {
      category: "sos",
      label: "SOS Cứu viện",
      Icon: Zap,
      iconBg: "bg-rose-50 text-rose-600 ring-rose-100",
      pill: "bg-rose-50 text-rose-700",
    };
  }
  if (entity === "Booking" || type.includes("Booking") || type === "LessonReminder") {
    return {
      category: "booking",
      label: "Lịch học",
      Icon: CalendarCheck,
      iconBg: "bg-brand-50 text-brand-600 ring-brand-100",
      pill: "bg-brand-50 text-brand-700",
    };
  }
  if (entity === "StudyGroup" || type.includes("Group") || type.includes("Mentor")) {
    return {
      category: "group",
      label: "Nhóm học",
      Icon: Users,
      iconBg: "bg-indigo-50 text-indigo-600 ring-indigo-100",
      pill: "bg-indigo-50 text-indigo-700",
    };
  }
  if (entity === "Conversation" || type.includes("Message")) {
    return {
      category: "other",
      label: "Tin nhắn",
      Icon: MessageCircle,
      iconBg: "bg-sky-50 text-sky-600 ring-sky-100",
      pill: "bg-sky-50 text-sky-700",
    };
  }
  if (type === "NewReview" || entity === "Review") {
    return {
      category: "other",
      label: "Đánh giá",
      Icon: Star,
      iconBg: "bg-amber-50 text-amber-600 ring-amber-100",
      pill: "bg-amber-50 text-amber-700",
    };
  }
  if (entity === "IdentityDocument" || type.includes("Identity")) {
    return {
      category: "other",
      label: "Xác minh",
      Icon: ShieldCheck,
      iconBg: "bg-violet-50 text-violet-600 ring-violet-100",
      pill: "bg-violet-50 text-violet-700",
    };
  }
  if (entity === "Report" || type.includes("Report")) {
    return {
      category: "other",
      label: "Báo cáo",
      Icon: AlertTriangle,
      iconBg: "bg-orange-50 text-orange-600 ring-orange-100",
      pill: "bg-orange-50 text-orange-700",
    };
  }
  return {
    category: "other",
    label: "Hệ thống",
    Icon: Bell,
    iconBg: "bg-slate-100 text-slate-600 ring-slate-200",
    pill: "bg-slate-100 text-slate-700",
  };
}

export function parseUtcDate(iso) {
  if (!iso) return null;
  if (iso instanceof Date) return Number.isNaN(iso.getTime()) ? null : iso;
  const raw = String(iso).trim();
  const hasTz = /([zZ]|[+-]\d{2}:?\d{2})$/.test(raw);
  const normalized = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(raw) && !hasTz ? `${raw}Z` : raw;
  const date = new Date(normalized);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatRelativeTime(iso) {
  const date = parseUtcDate(iso);
  if (!date) return "";
  const diffSec = Math.floor((Date.now() - date.getTime()) / 1000);
  if (diffSec < 60) return "Vừa xong";
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin} phút trước`;
  const diffHour = Math.floor(diffMin / 60);
  if (diffHour < 24) return `${diffHour} giờ trước`;
  const diffDay = Math.floor(diffHour / 24);
  if (diffDay === 1) {
    return `Hôm qua · ${date.toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}`;
  }
  if (diffDay < 7) return `${diffDay} ngày trước`;
  return date.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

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

  // 3. Thanh toán / Hoàn tiền / Rút ví / Ký quỹ theo kỳ tháng
  if (type.startsWith("Withdrawal") || type.startsWith("EscrowCycle")) {
    return isAdmin ? "/admin?tab=payouts" : "/wallet";
  }
  if (type === "MonthlyPaymentReminder") {
    return "/student/dashboard";
  }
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
