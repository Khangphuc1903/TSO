import { GraduationCap, Landmark, SlidersHorizontal, Siren } from "lucide-react";

/**
 * Cách hiển thị và kiểm tra từng tham số trong bảng PlatformSettings.
 * kind: "percent" | "days" | "minutes" | "times" | "money" | "boolean" | "text".
 * `unused: true` là tham số backend hiện chưa đọc; vẫn lưu được nhưng phải nói rõ để Admin không hiểu nhầm.
 */
export const SETTING_META = {
  SUBJECT_TEST_PASS_SCORE: {
    label: "Điểm đạt bài test chuyên môn",
    kind: "percent",
    hint: "Gia sư phải đạt từ mức này mới được dạy môn đó. Dùng chung cho bài thi IELTS.",
  },
  SAFETY_TEST_PASS_SCORE: {
    label: "Điểm đạt bài test an toàn sư phạm",
    kind: "percent",
    hint: "Áp dụng cho bài test bắt buộc trước khi hồ sơ gia sư được xuất bản.",
  },
  FACE_MATCH_MIN_CONFIDENCE: {
    label: "Ngưỡng tin cậy khuôn mặt AI",
    kind: "percent",
    unused: true,
    hint: "Hệ thống đang tự duyệt CCCD ở mức cố định 85%, đổi số này chưa có tác dụng.",
  },
  TEST_RETRY_WAIT_DAYS: {
    label: "Số ngày chờ thi lại",
    kind: "days",
    unused: true,
    hint: "Hệ thống đang tính chờ theo giờ, tăng dần sau mỗi lần trượt, và khóa 30 ngày khi trượt 3 lần. Đổi số này chưa có tác dụng.",
  },
  SosFeeAmount: {
    label: "Phí một ca SOS",
    kind: "money",
    hint: "Học viên trả khi gửi yêu cầu cứu viện. Gia sư nhận 80%.",
  },
  SosDurationMinutes: {
    label: "Thời lượng một phiên SOS",
    kind: "minutes",
    min: 1,
    max: 120,
    hint: "Phiên tự kết thúc khi hết giờ. Nhận từ 1 đến 120 phút.",
  },
  AutoDisbursementEnabled: {
    label: "Tự động chuyển tiền rút ví",
    kind: "boolean",
    hint: "Bật thì lệnh trong hạn mức ngày được payOS chuyển ngay. Tắt thì mọi lệnh đều chờ Admin duyệt.",
  },
  AutoDisbursementDailyLimit: {
    label: "Hạn mức tự động mỗi gia sư một ngày",
    kind: "money",
    hint: "Tổng tiền rút trong ngày vượt mức này thì lệnh dừng lại chờ duyệt.",
  },
  MinimumWithdrawalAmount: {
    label: "Số tiền rút tối thiểu",
    kind: "money",
    hint: "Gia sư không tạo được lệnh rút nhỏ hơn số này.",
  },
  MaximumWithdrawalsPerDay: {
    label: "Số lần rút tối đa mỗi ngày",
    kind: "times",
    hint: "Tính cho từng gia sư. Đặt 0 là chặn toàn bộ việc rút tiền.",
  },
};

export const SETTING_GROUPS = [
  {
    title: "Tiêu chuẩn Kiểm định & Thi Gia sư",
    description: "Điều kiện để một gia sư được xuất bản hồ sơ.",
    icon: GraduationCap,
    keys: ["SUBJECT_TEST_PASS_SCORE", "SAFETY_TEST_PASS_SCORE", "FACE_MATCH_MIN_CONFIDENCE", "TEST_RETRY_WAIT_DAYS"],
  },
  {
    title: "Cứu viện Khẩn cấp SOS 15 phút",
    description: "Mức phí và thời lượng của một ca cứu viện.",
    icon: Siren,
    keys: ["SosFeeAmount", "SosDurationMinutes"],
  },
  {
    title: "Ví Gia sư & Chi trả Tự động PayOS",
    description: "Luật rút tiền và mức payOS được tự chuyển.",
    icon: Landmark,
    keys: ["AutoDisbursementEnabled", "AutoDisbursementDailyLimit", "MinimumWithdrawalAmount", "MaximumWithdrawalsPerDay"],
  },
];

/** Gom các tham số máy chủ trả về vào nhóm; key chưa có trong danh mục vào nhóm "Tham số khác". */
export function groupSettings(settings) {
  const byKey = new Map(settings.map((item) => [item.key, item]));
  const known = new Set(SETTING_GROUPS.flatMap((group) => group.keys));
  const groups = SETTING_GROUPS.map((group) => ({ ...group, items: group.keys.map((key) => byKey.get(key)).filter(Boolean) }));
  const others = settings.filter((item) => !known.has(item.key));
  return [
    ...groups,
    { title: "Tham số khác", description: "Tham số có trong hệ thống nhưng chưa được mô tả ở đây.", icon: SlidersHorizontal, items: others },
  ].filter((group) => group.items.length > 0);
}

export const isTruthySetting = (value) => ["true", "1"].includes(String(value ?? "").trim().toLowerCase());

const isNumeric = (key) => ["percent", "days", "minutes", "times", "money"].includes(SETTING_META[key]?.kind);

/** Giá trị nháp có thật sự khác giá trị đã lưu không; "25000" và "25000.00" là một. */
export function settingChanged(item, draftValue) {
  if (draftValue === undefined || draftValue === item.value) return false;
  if (SETTING_META[item.key]?.kind === "boolean") return isTruthySetting(draftValue) !== isTruthySetting(item.value);
  if (isNumeric(item.key) && String(draftValue).trim() !== "") return Number(draftValue) !== Number(item.value);
  return true;
}

/** Danh sách gửi lên API: chỉ thay giá trị đã sửa, số được viết gọn lại ("080." thành "80"). */
export function mergeSettings(items, draft) {
  return items.map((item) => {
    const value = draft[item.key];
    if (!settingChanged(item, value)) return item;
    return { ...item, value: isNumeric(item.key) ? String(Number(value)) : value };
  });
}

/** Trả về câu báo lỗi, hoặc chuỗi rỗng nếu giá trị hợp lệ. */
export function settingError(key, value) {
  const meta = SETTING_META[key];
  if (!isNumeric(key)) return "";
  const text = String(value ?? "").trim();
  if (text === "") return "Không được để trống";
  const number = Number(text);
  if (!Number.isFinite(number)) return "Chỉ nhập số";
  const min = meta.min ?? 0;
  const max = meta.max ?? (meta.kind === "percent" ? 100 : undefined);
  if (number < min || (max !== undefined && number > max)) return max === undefined ? `Phải từ ${min} trở lên` : `Phải từ ${min} đến ${max}`;
  if (meta.kind !== "percent" && !Number.isInteger(number)) return "Phải là số nguyên";
  return "";
}
