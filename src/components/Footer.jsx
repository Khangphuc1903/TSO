import { useState } from "react";
import { ChevronDown, HelpCircle, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";

const FAQ_ITEMS = [
  {
    q: "Làm sao trở thành gia sư?",
    a: "Đăng ký / Google, chọn vai trò Gia sư, xác thực CCCD, đạt bài test chuyên môn, rồi mở lịch dạy.",
  },
  {
    q: "Thanh toán hoạt động thế nào?",
    a: "Học viên thanh toán qua PayOS (VietQR). Buổi học được xác nhận bởi gia sư; hoàn tiền theo chính sách hủy trên Admin.",
  },
  {
    q: "CCCD được xử lý ra sao?",
    a: "Ảnh CCCD gửi VNPT eKYC để OCR và so khớp khuôn mặt. Admin duyệt các ca điểm thấp hoặc bị từ chối tự động.",
  },
  {
    q: "Bị khóa tài khoản thì sao?",
    a: "Admin khóa khi có báo cáo nghiêm trọng. Liên hệ form Contact kèm email đã đăng ký để được xem xét mở khóa.",
  },
  {
    q: "Nhóm học có mất phí?",
    a: "Tham gia / tạo nhóm học trên TSG không thu phí nền tảng. Mentoring 1-1 với gia sư mới tính theo lịch booking.",
  },
];

const FOOTER_COLUMNS = [
  {
    title: "Nền tảng",
    links: [
      { label: "Tìm gia sư", to: "/tutors" },
      { label: "Nhóm học", to: "/study-groups" },
      { label: "Về chúng tôi", to: "/about" },
    ],
  },
  {
    title: "An toàn",
    links: [
      { label: "FAQ / Trợ giúp", to: "/faq" },
      { label: "Liên hệ", to: "/contact" },
      { label: "Đánh giá", to: "/reviews" },
    ],
  },
  {
    title: "Tài khoản",
    links: [
      { label: "Đăng nhập", to: "/login" },
      { label: "Đăng ký", to: "/register" },
      { label: "Trở thành gia sư", to: "/register" },
    ],
  },
];

export default function Footer() {
  const [openFaq, setOpenFaq] = useState(-1);

  return (
    <footer className="bg-[#0F294A] text-slate-300">
      {/* Hỏi đáp nhanh (FAQ) */}
      <div className="border-b border-white/10">
        <div className="max-w-7xl mx-auto px-6 py-10">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <div className="flex items-center gap-2">
              <HelpCircle size={18} className="text-[#2DD4BF]" />
              <h3 className="text-base font-bold text-white">Hỏi đáp thường gặp (FAQ)</h3>
            </div>
            <Link to="/faq" className="text-xs font-medium text-[#5EEAD4] hover:underline">
              Xem trang trợ giúp →
            </Link>
          </div>
          <div className="grid md:grid-cols-2 gap-2.5">
            {FAQ_ITEMS.map((item, i) => {
              const isOpen = openFaq === i;
              return (
                <button
                  key={item.q}
                  type="button"
                  onClick={() => setOpenFaq(isOpen ? -1 : i)}
                  className="text-left rounded-xl border border-white/10 bg-white/5 hover:bg-white/10 px-4 py-3 transition-colors cursor-pointer"
                >
                  <span className="flex items-center justify-between gap-3 text-sm font-medium text-white">
                    {item.q}
                    <ChevronDown
                      size={16}
                      className={`shrink-0 text-slate-400 transition-transform ${isOpen ? "rotate-180 text-[#5EEAD4]" : ""}`}
                    />
                  </span>
                  {isOpen && (
                    <p className="text-xs text-slate-300 mt-2 leading-relaxed">{item.a}</p>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 pt-12 pb-8 grid sm:grid-cols-2 lg:grid-cols-4 gap-10">
        <div>
          <div className="flex items-center gap-2 mb-3">
            <span className="text-lg font-extrabold text-white">TSG<span className="text-[#2DD4BF]">Tutor</span></span>
          </div>
          <p className="text-sm text-slate-400 leading-relaxed mb-4">
            Nền tảng kết nối học viên với gia sư đã xác thực CCCD, đạt bài test và thanh toán ký quỹ.
          </p>
          <div className="flex items-center gap-1.5 text-sm text-slate-300">
            <ShieldCheck size={16} className="text-[#2DD4BF]" />
            VNPT eKYC · PayOS
          </div>
        </div>
        {FOOTER_COLUMNS.map((col) => (
          <div key={col.title}>
            <h4 className="text-xs font-bold tracking-wide text-white mb-4">{col.title}</h4>
            <ul className="space-y-3">
              {col.links.map((link) => (
                <li key={link.label}>
                  <Link to={link.to} className="text-sm text-slate-400 transition-colors hover:text-[#5EEAD4]">
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-white/10">
        <div className="max-w-7xl mx-auto px-6 py-5 text-xs text-slate-500">
          © {new Date().getFullYear()} TSG Tutor · Học thật, tiến bộ thật
        </div>
      </div>
    </footer>
  );
}
