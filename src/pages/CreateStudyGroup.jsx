import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { createGroupFeed } from "../api/studyGroups";
import { getSubjects } from "../api/tutorSearch";
import { getUser, isLoggedIn, loginPath } from "../auth";

export default function CreateStudyGroup() {
  const navigate = useNavigate();
  const tutor = (getUser()?.role || "").toLowerCase() === "tutor";
  const [subjects, setSubjects] = useState([]);
  const [form, setForm] = useState({
    title: "",
    subjectId: "",
    slogan: "",
    studyGoal: "",
    targetAudience: "",
    tutorRequirements: "",
    description: "",
  });
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!isLoggedIn()) {
      navigate(loginPath("/study-groups/new"));
      return;
    }
    getSubjects().then(setSubjects).catch(() => setSubjects([]));
  }, [navigate]);

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (!form.subjectId) {
      setError("Vui lòng chọn môn học.");
      return;
    }
    if (!form.slogan.trim() || !form.studyGoal.trim() || !form.targetAudience.trim() || !form.tutorRequirements.trim()) {
      setError("Vui lòng điền đầy đủ Khẩu hiệu, Mục tiêu, Đối tượng và Yêu cầu của nhóm.");
      return;
    }
    setSaving(true);
    try {
      const data = await createGroupFeed({
        title: form.title.trim(),
        subjectId: Number(form.subjectId),
        slogan: form.slogan.trim(),
        studyGoal: form.studyGoal.trim(),
        targetAudience: form.targetAudience.trim(),
        tutorRequirements: form.tutorRequirements.trim(),
        description: form.description.trim(),
      });
      navigate(`/study-groups/${data.groupId}`);
    } catch (err) {
      setError(err.response?.data?.message || "Không tạo được nhóm.");
    } finally {
      setSaving(false);
    }
  };

  if (!tutor) {
    return (
      <div className="mx-auto max-w-lg px-6 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Chỉ gia sư được tạo nhóm</h1>
        <p className="mt-2 text-sm text-slate-500">Học sinh và phụ huynh có thể xin vào nhóm do gia sư tạo.</p>
        <Link to="/study-groups" className="mt-5 inline-block text-sm font-medium text-brand-700">Về danh sách nhóm</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-6 py-12">
      <Link to="/study-groups" className="text-sm text-brand-700">← Danh sách nhóm</Link>
      <h1 className="mt-3 text-2xl font-bold text-slate-900">Tạo nhóm học mới</h1>
      <p className="mt-1 text-sm text-slate-500">Điền đầy đủ thông tin để học viên hiểu rõ định hướng và tiêu chí của nhóm.</p>
      <form onSubmit={submit} className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        {error && <p className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-600">{error}</p>}
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-medium text-slate-700">
            Tên nhóm <span className="text-red-500">*</span>
            <input
              required
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal"
              placeholder="VD: Toán 12 - Luyện đề mỗi tối"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Môn học <span className="text-red-500">*</span>
            <select
              required
              value={form.subjectId}
              onChange={(e) => setForm({ ...form, subjectId: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal bg-white"
            >
              <option value="">Chọn môn học</option>
              {subjects.map((subject) => (
                <option key={subject.subjectId} value={subject.subjectId}>{subject.subjectName}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="block text-sm font-medium text-slate-700">
          Khẩu hiệu nhóm (Slogan) <span className="text-red-500">*</span>
          <input
            required
            maxLength={300}
            value={form.slogan}
            onChange={(e) => setForm({ ...form, slogan: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal"
            placeholder="VD: Học chắc từng bước — Vượt đích 8.5+ cùng nhau!"
          />
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Mục tiêu của nhóm <span className="text-red-500">*</span>
          <textarea
            required
            maxLength={500}
            rows={2}
            value={form.studyGoal}
            onChange={(e) => setForm({ ...form, studyGoal: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal"
            placeholder="VD: Nắm chắc chuyên đề hàm số, tích phân và giải thành thạo đề thi THPT Quốc gia."
          />
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Đối tượng tham gia <span className="text-red-500">*</span>
          <input
            required
            maxLength={300}
            value={form.targetAudience}
            onChange={(e) => setForm({ ...form, targetAudience: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal"
            placeholder="VD: Học sinh lớp 12 mất gốc hoặc cần củng cố điểm 7-8+"
          />
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Yêu cầu khi tham gia <span className="text-red-500">*</span>
          <textarea
            required
            maxLength={1000}
            rows={3}
            value={form.tutorRequirements}
            onChange={(e) => setForm({ ...form, tutorRequirements: e.target.value })}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal"
            placeholder="VD: Hoàn thành bài tập trước buổi thảo luận, tích cực đặt câu hỏi và tôn trọng thành viên."
          />
        </label>

        <label className="block text-sm font-medium text-slate-700">
          Mô tả thêm (tùy chọn)
          <textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            rows={3}
            className="mt-1 w-full rounded-lg border border-slate-200 px-3 py-2.5 text-sm font-normal"
            placeholder="Giới thiệu thêm về lịch sinh hoạt hoặc cách thức hoạt động của nhóm."
          />
        </label>

        <button type="submit" disabled={saving} className="w-full rounded-xl bg-brand-600 hover:bg-brand-700 py-3 text-sm font-semibold text-white disabled:opacity-60 transition-colors cursor-pointer">
          {saving ? "Đang tạo nhóm..." : "Tạo nhóm"}
        </button>
      </form>
    </div>
  );
}
