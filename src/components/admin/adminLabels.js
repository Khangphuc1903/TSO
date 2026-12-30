export const ROLE_META = {
  Tutor: { label: "Gia sư", tone: "brand" },
  Student: { label: "Học viên", tone: "info" },
  Parent: { label: "Phụ huynh", tone: "violet" },
  Admin: { label: "Quản trị", tone: "navy" },
  Pending: { label: "Chưa chọn vai trò", tone: "neutral" },
};

export const USER_STATUS_META = {
  Active: { label: "Đang hoạt động", tone: "success" },
  Banned: { label: "Đã khóa", tone: "danger" },
  Inactive: { label: "Chưa kích hoạt", tone: "neutral" },
};

/** Đủ số lần này backend tự khóa tài khoản. */
export const MAX_WARNINGS = 3;

export const REPORT_REASONS = {
  FakeReview: "Đánh giá sai sự thật / Bịa đặt",
  Defamation: "Bôi nhọ danh dự / Xúc phạm",
  NeverStudied: "Chưa từng học / Nhầm ca dạy",
  Extortion: "Tống tiền / Đe dọa",
  Harassment: "Quấy rối / Thiếu văn hóa",
  Attendance: "Bùng lịch / Không tham gia",
  Cheating: "Gian lận / Yêu cầu làm bài hộ",
  Quality: "Chất lượng không đúng cam kết",
  Absence: "Vắng mặt / Không dạy đúng giờ",
  Fraud: "Gian lận",
  Safety: "An toàn",
  Other: "Khác",
};

const URGENT_REASONS = new Set(["Extortion", "Harassment", "Safety", "Fraud"]);

export function isUrgentReason(reason) {
  return URGENT_REASONS.has(reason);
}

export const REPORT_ENTITY_META = {
  Review: { label: "Báo cáo đánh giá", tone: "warning" },
  Student: { label: "Báo cáo học viên", tone: "info" },
  Tutor: { label: "Báo cáo gia sư", tone: "violet" },
  GroupPost: { label: "Bài viết nhóm học", tone: "neutral" },
  GroupComment: { label: "Bình luận nhóm học", tone: "neutral" },
};

export const BOOKING_STATUS = {
  Pending: "Chờ xác nhận",
  AwaitingTutor: "Chờ gia sư",
  Confirmed: "Đã xác nhận",
  Completed: "Hoàn thành",
  Cancelled: "Đã hủy",
  Rejected: "Từ chối",
  SosCompleted: "SOS đã kết thúc",
  SosActive: "SOS đang diễn ra",
};

export const DEFAULT_IDENTITY_REJECT_REASON = "Admin từ chối sau rà soát";

export const IDENTITY_REJECT_REASONS = [
  "Ảnh CCCD bị mờ/lóa sáng",
  "Khuôn mặt selfie không khớp CCCD",
  "Giấy tờ hết hạn / bị che khuất",
];

export const BAN_REASONS = [
  "Vi phạm quy tắc cộng đồng nhiều lần",
  "Gian lận hoặc lừa đảo thanh toán",
  "Quấy rối, xúc phạm người dùng khác",
  "Giả mạo danh tính hoặc giấy tờ",
  "Theo yêu cầu của chủ tài khoản",
];

export const UNBAN_REASONS = [
  "Đã xác minh lại, không vi phạm",
  "Khóa nhầm tài khoản",
  "Đã hết thời hạn xử phạt",
];

export const DELETE_REVIEW_REASONS = [
  { value: "Đánh giá sai sự thật / Bịa đặt", label: "Đánh giá sai sự thật / Bịa đặt" },
  { value: "Bôi nhọ danh dự / Xúc phạm gia sư", label: "Bôi nhọ danh dự / Xúc phạm gia sư" },
  { value: "Học viên chưa từng học hoặc nhầm ca", label: "Học viên chưa từng học hoặc nhầm ca" },
  { value: "Tống tiền / Đe dọa đánh giá xấu", label: "Tống tiền / Đe dọa đánh giá xấu" },
  { value: "Ngôn từ độc hại / Vi phạm quy tắc", label: "Ngôn từ độc hại / Vi phạm quy tắc" },
  { value: "Khác", label: "Lý do khác" },
];

/** Pedagogical là tên lưu trong database, Safety là tên form gửi lên; cả hai là bài An toàn sư phạm. */
export const TEST_TYPE_META = {
  Professional: { label: "Chuyên môn", tone: "brand" },
  IELTS: { label: "IELTS", tone: "info" },
  Safety: { label: "An toàn sư phạm", tone: "violet" },
  Pedagogical: { label: "An toàn sư phạm", tone: "violet" },
};

export const DIFFICULTY_META = {
  Easy: { label: "Dễ", tone: "success", active: "border-emerald-600 bg-emerald-50 text-emerald-800" },
  Medium: { label: "Trung bình", tone: "warning", active: "border-amber-500 bg-amber-50 text-amber-800" },
  Hard: { label: "Khó", tone: "danger", active: "border-red-500 bg-red-50 text-red-700" },
};

/** Các khối lớp mà bài thi gia sư tra cứu được; nhập khác đi thì câu hỏi không bao giờ được chọn. */
export const GRADE_LEVELS = [
  "Tiểu học",
  "THCS",
  "THPT",
  ...Array.from({ length: 12 }, (_, i) => `Lớp ${i + 1}`),
];

export const ANSWER_KEYS = ["A", "B", "C", "D"];

export const EMPTY_QUESTION = {
  testType: "Professional",
  subjectId: "",
  gradeLevel: "",
  content: "",
  optionA: "",
  optionB: "",
  optionC: "",
  optionD: "",
  correctAnswer: "A",
  difficulty: "Medium",
  isActive: true,
};
