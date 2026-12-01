export const ATTENDANCE_OPTIONS = [
  { value: "Present", label: "Có mặt", badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  { value: "Late", label: "Đi muộn", badgeClass: "bg-amber-50 text-amber-700 border-amber-200" },
  { value: "Absent", label: "Vắng mặt", badgeClass: "bg-red-50 text-red-700 border-red-200" },
  { value: "Excused", label: "Nghỉ có phép", badgeClass: "bg-slate-100 text-slate-700 border-slate-200" },
];

export const PERFORMANCE_OPTIONS = [
  { value: "Good", label: "Học tốt", badgeClass: "bg-blue-50 text-blue-700 border-blue-200" },
  { value: "Fair", label: "Khá", badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  { value: "NeedsImprovement", label: "Cần cố gắng", badgeClass: "bg-orange-50 text-orange-700 border-orange-200" },
];

export function getAttendanceMeta(value) {
  return ATTENDANCE_OPTIONS.find((item) => item.value === value) || {
    value: value || "",
    label: "Chưa điểm danh",
    badgeClass: "bg-slate-50 text-slate-500 border-slate-200",
  };
}

export function getPerformanceMeta(value) {
  return PERFORMANCE_OPTIONS.find((item) => item.value === value) || {
    value: value || "",
    label: "Chưa đánh giá",
    badgeClass: "bg-slate-50 text-slate-500 border-slate-200",
  };
}
