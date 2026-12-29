/** Sự kiện SignalR backend gửi mỗi khi một lệnh rút đổi bước. Dữ liệu kèm theo là lệnh rút mới nhất. */
export const WITHDRAWAL_EVENT = "WithdrawalProgressUpdated";

export const WITHDRAWAL_STATUS = {
  Pending: { label: "Chờ Admin duyệt", tone: "bg-amber-50 text-amber-800 border-amber-200" },
  Disbursing: { label: "Đang chuyển Napas 247", tone: "bg-sky-50 text-sky-700 border-sky-200" },
  Approved: { label: "Đã rút tiền thành công", tone: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  Rejected: { label: "Từ chối - Hoàn ví", tone: "bg-red-50 text-red-700 border-red-200" },
};

/** Thay lệnh rút vừa đổi trong danh sách, hoặc thêm lên đầu nếu là lệnh mới. */
export function upsertWithdrawal(list, incoming) {
  const items = Array.isArray(list) ? list : [];
  return items.some((w) => w.withdrawalId === incoming.withdrawalId)
    ? items.map((w) => (w.withdrawalId === incoming.withdrawalId ? incoming : w))
    : [incoming, ...items];
}
