import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ClipboardCheck,
  Clock3,
  FileText,
  Search,
  Sparkles,
  UserCheck,
  XCircle,
} from "lucide-react";
import { getUser, isLoggedIn } from "../auth";
import { getLearningReports, saveLessonReport } from "../api/study";
import { Spinner } from "../components/ui/Spinner";
import EmptyState from "../components/ui/EmptyState";
import {
  ATTENDANCE_OPTIONS,
  PERFORMANCE_OPTIONS,
  getAttendanceMeta,
  getPerformanceMeta,
} from "../utils/learningReportLabels";

export default function LearningReports() {
  const navigate = useNavigate();
  const user = getUser();
  const role = (user?.role || "").toLowerCase();
  const isTutor = role === "tutor";
  const isParent = role === "parent";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");

  const [keyword, setKeyword] = useState("");
  const [attendanceFilter, setAttendanceFilter] = useState("all");
  const [performanceFilter, setPerformanceFilter] = useState("all");

  // Modal điền/sửa báo cáo nhanh cho gia sư
  const [editingRow, setEditingRow] = useState(null);
  const [attendanceStatus, setAttendanceStatus] = useState("Present");
  const [performanceLevel, setPerformanceLevel] = useState("Good");
  const [content, setContent] = useState("");
  const [homework, setHomework] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const load = () => {
    setLoading(true);
    return getLearningReports()
      .then((res) => {
        setData(res);
        setError("");
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Không tải được bảng báo cáo học tập.");
      })
      .finally(() => setLoading(false));
  };

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate("/login");
      return;
    }
    if (!isTutor && !isParent) {
      navigate("/");
      return;
    }
    load();
  }, [navigate, isTutor, isParent]);

  const items = data?.items || [];

  const filteredItems = useMemo(() => {
    const q = keyword.trim().toLowerCase();
    return items.filter((item) => {
      if (attendanceFilter === "unreported" && item.hasReport) return false;
      if (attendanceFilter !== "all" && attendanceFilter !== "unreported" && item.attendanceStatus !== attendanceFilter) {
        return false;
      }
      if (performanceFilter !== "all" && item.performanceLevel !== performanceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (item.subjectName || "").toLowerCase().includes(q) ||
        (item.tutorName || "").toLowerCase().includes(q) ||
        (item.studentName || "").toLowerCase().includes(q) ||
        (item.content || "").toLowerCase().includes(q)
      );
    });
  }, [items, keyword, attendanceFilter, performanceFilter]);

  const openEditor = (row) => {
    setEditingRow(row);
    setAttendanceStatus(row.attendanceStatus || "Present");
    setPerformanceLevel(row.performanceLevel || "Good");
    setContent(row.content || "");
    setHomework(row.homework || "");
    setSaveError("");
  };

  const handleSave = async (e) => {
    e.preventDefault();
    if (!editingRow) return;
    setSaving(true);
    setSaveError("");
    try {
      const res = await saveLessonReport(editingRow.bookingId, {
        attendanceStatus,
        performanceLevel,
        content,
        homework,
      });
      setInfo(res.message || "Đã lưu báo cáo học tập & điểm danh.");
      setEditingRow(null);
      await load();
    } catch (err) {
      setSaveError(err.response?.data?.message || "Không lưu được báo cáo.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-surface pb-16">
      <section className="relative overflow-hidden pt-10 pb-8 px-6">
        <div
          className="absolute inset-0 -z-10"
          style={{
            background: "radial-gradient(60% 50% at 50% 0%, rgba(59,91,219,0.12), transparent)",
          }}
        />
        <div className="max-w-6xl mx-auto">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-brand-700 bg-brand-50 px-3 py-1.5 rounded-full">
            <Sparkles size={14} />
            Theo dõi chuyên cần &amp; tiến độ từng buổi học
          </span>
          <h1 className="text-3xl sm:text-4xl font-bold text-slate-900 mt-3">
            Bảng <span className="text-brand-600">báo cáo học tập &amp; điểm danh</span>
          </h1>
          <p className="text-slate-500 mt-2 max-w-2xl text-sm sm:text-base">
            {isTutor
              ? "Điểm danh và ghi nhận mức độ tiếp thu, nội dung đã dạy trong buổi học để gửi trực tiếp cho phụ huynh."
              : "Xem đầy đủ tình hình điểm danh, mức độ học tập (học tốt hay cần cố gắng), nội dung đã học và bài tập về nhà của con."}
          </p>
        </div>
      </section>

      <main className="max-w-6xl mx-auto px-6 space-y-6">
        {error && (
          <div className="text-sm text-red-600 bg-red-50 border border-red-100 rounded-xl px-4 py-3">
            {error}
          </div>
        )}
        {info && (
          <div className="text-sm text-emerald-700 bg-emerald-50 border border-emerald-100 rounded-xl px-4 py-3">
            {info}
          </div>
        )}

        {loading ? (
          <div className="flex flex-col items-center gap-3 py-16 text-slate-400">
            <Spinner size="lg" className="text-brand-500" />
            <p className="text-sm">Đang tải bảng báo cáo học tập...</p>
          </div>
        ) : (
          <>
            {/* Thẻ thống kê tổng quan */}
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <SummaryCard
                icon={<FileText size={18} className="text-brand-600" />}
                label="Tổng buổi học"
                value={data?.totalLessons ?? 0}
                sub={`${data?.reportedCount ?? 0} buổi đã có báo cáo`}
              />
              <SummaryCard
                icon={<UserCheck size={18} className="text-emerald-600" />}
                label="Có mặt"
                value={data?.presentCount ?? 0}
                sub="Đi học đúng giờ"
              />
              <SummaryCard
                icon={<Clock3 size={18} className="text-amber-600" />}
                label="Đi muộn"
                value={data?.lateCount ?? 0}
                sub="Cần lưu ý giờ giấc"
              />
              <SummaryCard
                icon={<XCircle size={18} className="text-red-500" />}
                label="Vắng / Nghỉ phép"
                value={data?.absentCount ?? 0}
                sub="Theo dõi chuyên cần"
              />
              <SummaryCard
                icon={<CheckCircle2 size={18} className="text-blue-600" />}
                label="Buổi học tốt"
                value={data?.goodCount ?? 0}
                sub={`Khá: ${data?.fairCount ?? 0} • Cần cố gắng: ${data?.needsImprovementCount ?? 0}`}
              />
            </div>

            {/* Bộ lọc */}
            <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs grid sm:grid-cols-3 gap-3">
              <div className="relative">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={keyword}
                  onChange={(e) => setKeyword(e.target.value)}
                  placeholder={isTutor ? "Tìm theo môn, tên phụ huynh, nội dung..." : "Tìm theo môn, tên gia sư, nội dung..."}
                  className="w-full h-10 pl-9 pr-3 rounded-xl border border-slate-200 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>

              <select
                value={attendanceFilter}
                onChange={(e) => setAttendanceFilter(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">Tất cả điểm danh</option>
                <option value="unreported">Chưa lập báo cáo</option>
                {ATTENDANCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>

              <select
                value={performanceFilter}
                onChange={(e) => setPerformanceFilter(e.target.value)}
                className="h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
              >
                <option value="all">Tất cả đánh giá học tập</option>
                {PERFORMANCE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>{opt.label}</option>
                ))}
              </select>
            </div>

            {/* Bảng báo cáo */}
            {filteredItems.length === 0 ? (
              <div className="bg-white rounded-3xl border border-slate-200/80 p-8 text-center shadow-xs">
                <EmptyState
                  icon={<ClipboardCheck size={28} className="text-slate-400" />}
                  title="Chưa có dữ liệu báo cáo học tập"
                  description={
                    isTutor
                      ? "Khi có buổi học đã xác nhận hoặc hoàn thành với tài khoản phụ huynh, bạn có thể điểm danh và lập báo cáo tại đây."
                      : "Khi bạn đặt lịch học với gia sư, bảng điểm danh và nhận xét từng buổi sẽ hiển thị tại đây."
                  }
                />
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200/80 shadow-xs overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        <th className="py-3.5 px-4">Ngày &amp; giờ</th>
                        <th className="py-3.5 px-4">Môn học</th>
                        <th className="py-3.5 px-4">{isTutor ? "Phụ huynh" : "Gia sư"}</th>
                        <th className="py-3.5 px-4">Điểm danh</th>
                        <th className="py-3.5 px-4">Đánh giá</th>
                        <th className="py-3.5 px-4 min-w-[260px]">Hôm nay đã học / làm gì</th>
                        <th className="py-3.5 px-4 min-w-[160px]">Bài về nhà</th>
                        {isTutor && <th className="py-3.5 px-4 text-right">Thao tác</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                      {filteredItems.map((row) => {
                        const att = getAttendanceMeta(row.attendanceStatus);
                        const perf = getPerformanceMeta(row.performanceLevel);
                        return (
                          <tr key={row.bookingId} className="hover:bg-slate-50/70 align-top">
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <p className="font-semibold text-slate-900">{row.scheduledDate}</p>
                              <p className="text-xs text-slate-500">{row.startTime} – {row.endTime}</p>
                            </td>
                            <td className="py-3.5 px-4">
                              <p className="font-medium text-slate-800">{row.subjectName}</p>
                              <p className="text-xs text-slate-400">{row.teachingMode}</p>
                            </td>
                            <td className="py-3.5 px-4 font-medium text-slate-700">
                              {isTutor ? row.studentName : row.tutorName}
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-semibold ${att.badgeClass}`}>
                                {row.hasReport ? att.label : "Chưa điểm danh"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 whitespace-nowrap">
                              <span className={`inline-block px-2.5 py-0.5 rounded-full border text-xs font-semibold ${perf.badgeClass}`}>
                                {row.hasReport ? perf.label : "Chưa đánh giá"}
                              </span>
                            </td>
                            <td className="py-3.5 px-4 text-slate-700">
                              {row.content ? (
                                <>
                                  <p className="whitespace-pre-wrap leading-relaxed">{row.content}</p>
                                  {row.reportedAt && (
                                    <p className="text-[11px] text-slate-400 mt-1">Cập nhật: {row.reportedAt}</p>
                                  )}
                                </>
                              ) : (
                                <span className="text-slate-400 italic">Gia sư chưa ghi nhận nội dung</span>
                              )}
                            </td>
                            <td className="py-3.5 px-4 text-slate-600">
                              {row.homework ? row.homework : <span className="text-slate-400">—</span>}
                            </td>
                            {isTutor && (
                              <td className="py-3.5 px-4 text-right whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => openEditor(row)}
                                  className="h-8 px-3 rounded-lg bg-brand-600 hover:bg-brand-700 text-white text-xs font-semibold transition-colors"
                                >
                                  {row.hasReport ? "Sửa báo cáo" : "Lập báo cáo"}
                                </button>
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Modal lập / sửa báo cáo cho gia sư */}
      {editingRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setEditingRow(null);
          }}
        >
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-lg p-6">
            <div className="flex items-start justify-between mb-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">Báo cáo học tập &amp; điểm danh</h3>
                <p className="text-xs text-slate-500 mt-0.5">
                  {editingRow.subjectName} • {editingRow.scheduledDate} ({editingRow.startTime}–{editingRow.endTime}) • Phụ huynh: {editingRow.studentName}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditingRow(null)}
                className="text-slate-400 hover:text-slate-600 text-xl leading-none"
              >
                ×
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Điểm danh</label>
                  <select
                    value={attendanceStatus}
                    onChange={(e) => setAttendanceStatus(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
                  >
                    {ATTENDANCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Đánh giá buổi học</label>
                  <select
                    value={performanceLevel}
                    onChange={(e) => setPerformanceLevel(e.target.value)}
                    className="w-full h-10 rounded-xl border border-slate-200 bg-white px-3 text-sm"
                  >
                    {PERFORMANCE_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Hôm nay con đã học &amp; làm gì</label>
                <textarea
                  required
                  minLength={10}
                  rows={4}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Ghi rõ nội dung bài học, thái độ học tập, bài tập đã làm và điểm cần rèn thêm..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Bài tập về nhà (không bắt buộc)</label>
                <input
                  value={homework}
                  onChange={(e) => setHomework(e.target.value)}
                  placeholder="VD: Làm bài 1, 2, 3 trang 42..."
                  className="w-full h-10 rounded-xl border border-slate-200 px-3 text-sm"
                />
              </div>

              {saveError && <p className="text-xs text-red-600">{saveError}</p>}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEditingRow(null)}
                  className="h-10 px-4 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="h-10 px-5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white text-sm font-semibold disabled:opacity-60"
                >
                  {saving ? "Đang lưu..." : "Lưu & gửi phụ huynh"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ icon, label, value, sub }) {
  return (
    <div className="bg-white rounded-2xl border border-slate-200/80 p-4 shadow-xs">
      <div className="flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-500">{label}</span>
        {icon}
      </div>
      <p className="text-2xl font-extrabold text-slate-900 mt-1.5">{value}</p>
      <p className="text-[11px] text-slate-400 mt-0.5">{sub}</p>
    </div>
  );
}
