import {
  BarChart3,
  ClipboardList,
  Flag,
  IdCard,
  Landmark,
  LayoutDashboard,
  Settings,
  Star,
  Users,
} from "lucide-react";

/** 9 phân hệ của trang Quản trị, xếp theo 4 nhóm vận hành. `id` là giá trị của ?tab= trên URL. */
export const ADMIN_NAV_GROUPS = [
  {
    title: "Giám sát & Phân tích",
    items: [
      { id: "overview", label: "Tổng quan", icon: LayoutDashboard },
      { id: "revenue", label: "Doanh số", icon: BarChart3 },
    ],
  },
  {
    title: "Kiểm duyệt & An toàn",
    items: [
      { id: "identity", label: "Duyệt CCCD / AI", icon: IdCard },
      { id: "reports", label: "Báo cáo vi phạm", icon: Flag },
      { id: "reviews", label: "Quản lý đánh giá", icon: Star },
    ],
  },
  {
    title: "Người dùng & Học thuật",
    items: [
      { id: "users", label: "Tài khoản", icon: Users },
      { id: "questions", label: "Ngân hàng câu hỏi", icon: ClipboardList },
    ],
  },
  {
    title: "Tài chính & Hệ thống",
    items: [
      { id: "payouts", label: "Chi trả & Hoàn tiền", icon: Landmark },
      { id: "settings", label: "Cấu hình hệ thống", icon: Settings },
    ],
  },
];

export const ADMIN_TABS = ADMIN_NAV_GROUPS.flatMap((group) =>
  group.items.map((item) => ({ ...item, group: group.title })),
);

/** Tab lạ hoặc thiếu ?tab= thì về Tổng quan. */
export function resolveAdminTab(requested) {
  return ADMIN_TABS.find((item) => item.id === requested) || ADMIN_TABS[0];
}

export function adminTabPath(id) {
  return `/admin?tab=${id}`;
}
