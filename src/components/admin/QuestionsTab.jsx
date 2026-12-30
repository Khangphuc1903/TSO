import { useRef, useState } from "react";
import { flushSync } from "react-dom";
import { Check, ClipboardList, Pencil, Plus, Save, X } from "lucide-react";
import Badge from "../ui/Badge";
import Pagination, { paginateItems } from "../ui/Pagination";
import { AdminButton, AdminEmpty, CardsSkeleton, LoadError, SearchField, SegmentedControl, ToggleSwitch } from "./AdminUi";
import { difficultyLevel } from "./adminHelpers";
import { ANSWER_KEYS, DIFFICULTY_META, GRADE_LEVELS, TEST_TYPE_META } from "./adminLabels";

const PAGE_SIZE = 8;
const IELTS_NOTE = "Máy chủ chưa nhận tạo hoặc sửa câu hỏi IELTS, chỉ bật và ẩn được.";

const isSafety = (type) => type === "Safety" || type === "Pedagogical";
const matchesType = (question, type) => type === "all" || question.testType === type || (type === "Safety" && isSafety(question.testType));

/** Cùng điều kiện với ValidateQuestion của backend, để báo lỗi ngay tại ô nhập. */
function findErrors(draft) {
  const errors = {};
  if (draft.testType === "Professional") {
    if (!draft.subjectId) errors.subjectId = "Chọn môn học";
    if (!draft.gradeLevel.trim()) errors.gradeLevel = "Chọn khối lớp";
  }
  if (draft.content.trim().length < 10) errors.content = "Đề bài cần ít nhất 10 ký tự";
  const options = ANSWER_KEYS.map((key) => draft[`option${key}`].trim().toLowerCase());
  if (options.some((text) => !text)) errors.options = "Nhập đủ cả 4 đáp án";
  else if (new Set(options).size < 4) errors.options = "Bốn đáp án không được trùng nhau";
  return errors;
}

/** Ô đáp án còn trống, hoặc trùng với một đáp án khác. */
function isBadOption(draft, key) {
  const text = draft[`option${key}`].trim().toLowerCase();
  return !text || ANSWER_KEYS.some((other) => other !== key && draft[`option${other}`].trim().toLowerCase() === text);
}

function ErrorText({ children }) {
  return children ? <p role="alert" className="mt-1.5 text-xs font-medium text-red-700">{children}</p> : null;
}

function ChoiceButton({ active, disabled, title, onClick, activeLook = "border-brand-700 bg-brand-50 text-brand-900", children }) {
  return (
    <button
      type="button"
      aria-pressed={active}
      disabled={disabled}
      title={title}
      onClick={onClick}
      className={`min-h-10 cursor-pointer rounded-xl border px-2.5 py-1.5 text-[13px] font-semibold leading-4 transition focus-ring disabled:cursor-not-allowed disabled:border-dashed disabled:bg-slate-50 disabled:text-slate-500 ${
        active ? activeLook : "border-slate-200 bg-white text-slate-700 hover:border-slate-300"
      }`}
    >
      {children}
    </button>
  );
}

function QuestionEditor({ draft, onDraft, editing, subjects, busy, saving, onCancel, onSave }) {
  const [submitted, setSubmitted] = useState(false);
  const errors = submitted ? findErrors(draft) : {};
  const professional = draft.testType === "Professional";
  const set = (patch) => onDraft({ ...draft, ...patch });

  // Câu hỏi cũ có thể mang môn, khối lớp hoặc độ khó nằm ngoài danh sách chọn; giữ lại để lưu không làm mất.
  const subjectOptions = editing?.subjectId && !subjects.some((s) => s.subjectId === editing.subjectId)
    ? [{ subjectId: editing.subjectId, subjectName: editing.subjectName || `Môn #${editing.subjectId}` }, ...subjects]
    : subjects;
  const gradeOptions = editing?.gradeLevel && !GRADE_LEVELS.includes(editing.gradeLevel) ? [editing.gradeLevel, ...GRADE_LEVELS] : GRADE_LEVELS;
  const oldDifficulty = editing?.difficulty && !DIFFICULTY_META[editing.difficulty] ? editing.difficulty : "";

  const submit = async (e) => {
    e.preventDefault();
    const form = e.currentTarget;
    flushSync(() => setSubmitted(true));
    if (Object.keys(findErrors(draft)).length > 0) {
      // Ô sai có thể nằm ngoài phần đang cuộn tới, không đưa về thì trông như nút Lưu không chạy.
      const field = form.querySelector('[aria-invalid="true"]');
      field?.focus({ preventScroll: true });
      field?.scrollIntoView({ block: "nearest" });
      return;
    }
    if (await onSave()) setSubmitted(false);
  };

  return (
    <form
      onSubmit={submit}
      noValidate
      // Lề cuộn phía trên chừa chỗ cho các thanh dính trên cùng khi đưa ô sai vào tầm nhìn.
      className="flex min-h-0 flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card [&_[aria-invalid=true]]:scroll-mb-12 [&_[aria-invalid=true]]:scroll-mt-48"
    >
      <div className={`flex min-h-14 shrink-0 items-center justify-between gap-3 border-b px-5 py-2.5 ${editing ? "border-amber-200 bg-amber-50" : "border-slate-100"}`}>
        <h2 className="flex items-center gap-2 text-[15px] font-bold text-slate-900">
          {editing ? <Pencil size={16} aria-hidden="true" className="text-amber-800" /> : <Plus size={17} aria-hidden="true" className="text-brand-700" />}
          {editing ? `Đang chỉnh sửa câu #${editing.questionId}` : "Thêm câu hỏi mới"}
        </h2>
        {editing && (
          <AdminButton
            tone="neutral"
            size="sm"
            disabled={busy}
            onClick={() => {
              setSubmitted(false);
              onCancel();
            }}
            icon={<X size={14} aria-hidden="true" />}
          >
            Hủy sửa
          </AdminButton>
        )}
      </div>

      <div className="relative min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-slate-900">Phân loại bài thi</legend>
          <div className="grid grid-cols-3 gap-2">
            <ChoiceButton active={professional} onClick={() => set({ testType: "Professional" })}>Chuyên môn</ChoiceButton>
            <ChoiceButton disabled title={IELTS_NOTE}>IELTS</ChoiceButton>
            <ChoiceButton active={isSafety(draft.testType)} onClick={() => set({ testType: "Safety" })}>An toàn sư phạm</ChoiceButton>
          </div>
          <p className="mt-1.5 text-xs leading-5 text-slate-600">{IELTS_NOTE}</p>
        </fieldset>

        {professional && (
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-[13px] font-semibold text-slate-900">
              Môn học
              <select
                value={draft.subjectId}
                onChange={(e) => set({ subjectId: e.target.value })}
                aria-invalid={Boolean(errors.subjectId)}
                className={`input mt-1.5 font-medium ${errors.subjectId ? "input-error" : ""}`}
              >
                <option value="">Chọn môn</option>
                {subjectOptions.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>{s.subjectName}</option>
                ))}
              </select>
              <ErrorText>{errors.subjectId}</ErrorText>
            </label>
            <label className="block text-[13px] font-semibold text-slate-900">
              Khối lớp
              <select
                value={draft.gradeLevel}
                onChange={(e) => set({ gradeLevel: e.target.value })}
                aria-invalid={Boolean(errors.gradeLevel)}
                className={`input mt-1.5 font-medium ${errors.gradeLevel ? "input-error" : ""}`}
              >
                <option value="">Chọn khối</option>
                {gradeOptions.map((grade) => (
                  <option key={grade} value={grade}>{grade}</option>
                ))}
              </select>
              <ErrorText>{errors.gradeLevel}</ErrorText>
            </label>
          </div>
        )}

        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-slate-900">Độ khó</legend>
          <div className="grid grid-cols-3 gap-2">
            {Object.entries(DIFFICULTY_META).map(([value, meta]) => (
              <ChoiceButton key={value} active={draft.difficulty === value} activeLook={meta.active} onClick={() => set({ difficulty: value })}>
                {meta.label}
              </ChoiceButton>
            ))}
          </div>
          {oldDifficulty && (
            <div className="mt-2">
              <ChoiceButton
                active={draft.difficulty === oldDifficulty}
                activeLook={DIFFICULTY_META[difficultyLevel(oldDifficulty)].active}
                onClick={() => set({ difficulty: oldDifficulty })}
              >
                Giữ nhãn cũ: {oldDifficulty}
              </ChoiceButton>
            </div>
          )}
        </fieldset>

        <label className="block text-[13px] font-semibold text-slate-900">
          Đề bài
          <textarea
            rows={5}
            value={draft.content}
            onChange={(e) => set({ content: e.target.value })}
            placeholder="Nhập nội dung câu hỏi"
            aria-invalid={Boolean(errors.content)}
            className={`input mt-1.5 min-h-28 resize-y font-normal leading-6 placeholder:text-slate-500 ${errors.content ? "input-error" : ""}`}
          />
          <ErrorText>{errors.content}</ErrorText>
        </label>

        <fieldset>
          <legend className="mb-1.5 text-[13px] font-semibold text-slate-900">Đáp án (chọn chữ cái của đáp án đúng)</legend>
          <div className="space-y-2">
            {ANSWER_KEYS.map((key) => {
              const correct = draft.correctAnswer === key;
              const bad = Boolean(errors.options) && isBadOption(draft, key);
              const border = bad ? "border-red-600" : correct ? "border-emerald-600" : "border-slate-200";
              return (
                <div
                  key={key}
                  className={`flex items-center gap-2 rounded-xl border-2 p-1.5 transition focus-within:ring-2 focus-within:ring-brand-600/40 ${border} ${correct ? "bg-emerald-50" : "bg-white"}`}
                >
                  <label
                    title={correct ? "Đáp án đúng" : `Chọn ${key} làm đáp án đúng`}
                    className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-lg text-[13px] font-bold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-brand-700 ${
                      correct ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700 hover:bg-emerald-100 hover:text-emerald-800"
                    }`}
                  >
                    <input
                      type="radio"
                      name="correct-answer"
                      value={key}
                      checked={correct}
                      onChange={() => set({ correctAnswer: key })}
                      aria-label={`${key} là đáp án đúng`}
                      className="sr-only"
                    />
                    <span aria-hidden="true">{correct ? <Check size={16} strokeWidth={3} /> : key}</span>
                  </label>
                  <input
                    type="text"
                    value={draft[`option${key}`]}
                    onChange={(e) => set({ [`option${key}`]: e.target.value })}
                    aria-label={`Nội dung đáp án ${key}`}
                    aria-invalid={bad}
                    placeholder={`Đáp án ${key}`}
                    className="h-8 min-w-0 flex-1 bg-transparent pr-2 text-sm text-slate-900 outline-none placeholder:text-slate-500"
                  />
                </div>
              );
            })}
          </div>
          <ErrorText>{errors.options}</ErrorText>
        </fieldset>
      </div>

      <div className="flex shrink-0 items-center justify-between gap-3 border-t border-slate-200 px-5 py-3">
        <span className="flex items-center gap-2.5 text-[13px] font-medium text-slate-700">
          <ToggleSwitch checked={draft.isActive} onChange={(isActive) => set({ isActive })} label="Đưa câu hỏi vào đề thi ngay" />
          {draft.isActive ? "Đang bật" : "Đã ẩn"}
        </span>
        <AdminButton type="submit" disabled={busy} loading={saving} icon={<Save size={16} aria-hidden="true" />}>
          {editing ? "Lưu thay đổi" : "Thêm câu hỏi"}
        </AdminButton>
      </div>
    </form>
  );
}

function QuestionCard({ question, editing, busyKey, onEdit, onToggle }) {
  const type = TEST_TYPE_META[question.testType] || { label: question.testType, tone: "neutral" };
  const level = DIFFICULTY_META[difficultyLevel(question.difficulty)];
  const ielts = question.testType === "IELTS";
  const busy = Boolean(busyKey);
  return (
    <article className={`rounded-2xl border bg-white p-5 shadow-card transition ${editing ? "border-amber-400 ring-2 ring-amber-200" : "border-slate-200"}`}>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="mr-1 text-xs font-medium text-slate-600 tabular-nums">#{question.questionId}</span>
        <Badge tone={type.tone}>{type.label}</Badge>
        {question.subjectName && <Badge>{question.subjectName}</Badge>}
        {question.gradeLevel && <Badge>{question.gradeLevel}</Badge>}
        <Badge tone={level.tone}>{DIFFICULTY_META[question.difficulty]?.label || question.difficulty || level.label}</Badge>
      </div>
      <p className={`mt-3 whitespace-pre-wrap break-words text-sm font-semibold leading-6 ${question.isActive ? "text-slate-900" : "text-slate-600"}`}>{question.content}</p>
      <ol className="mt-3 grid gap-1.5 @md:grid-cols-2">
        {ANSWER_KEYS.map((key) => {
          const correct = String(question.correctAnswer || "").trim().toUpperCase() === key;
          return (
            <li
              key={key}
              className={`flex min-w-0 items-start gap-2 rounded-lg border px-2.5 py-2 text-[13px] leading-5 ${
                correct ? "border-emerald-300 bg-emerald-50 font-semibold text-emerald-900" : "border-slate-200 text-slate-700"
              }`}
            >
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded text-[11px] font-bold ${correct ? "bg-emerald-700 text-white" : "bg-slate-100 text-slate-700"}`}>
                {correct ? <Check size={13} strokeWidth={3} aria-hidden="true" /> : key}
              </span>
              <span className="min-w-0 break-words">
                {correct && <span className="sr-only">Đáp án đúng, {key}: </span>}
                {question[`option${key}`]}
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-3.5">
        <span className={`flex items-center gap-2.5 text-[13px] font-medium ${question.isActive ? "text-emerald-800" : "text-slate-600"}`}>
          <ToggleSwitch checked={question.isActive} disabled={busy} onChange={() => onToggle(question)} label={`Dùng câu #${question.questionId} trong đề thi`} />
          {question.isActive ? "Đang bật" : "Đã ẩn"}
        </span>
        <AdminButton
          tone="neutral"
          size="sm"
          disabled={busy || ielts || editing}
          title={ielts ? IELTS_NOTE : undefined}
          onClick={() => onEdit(question)}
          icon={<Pencil size={14} aria-hidden="true" />}
        >
          {editing ? "Đang sửa" : "Chỉnh sửa"}
        </AdminButton>
      </div>
    </article>
  );
}

export default function QuestionsTab({ questions, subjects, filters, onFilters, draft, onDraft, editId, onEdit, onCancelEdit, onSave, onToggle, page, onPage, busyKey }) {
  const [formOpen, setFormOpen] = useState(editId !== null);
  const formRef = useRef(null);
  const rows = questions.data || [];
  const text = filters.q.trim().toLowerCase();
  const narrowed = rows.filter((q) => {
    if (text && !`${q.content} ${q.optionA} ${q.optionB} ${q.optionC} ${q.optionD} #${q.questionId}`.toLowerCase().includes(text)) return false;
    if (filters.subject !== "all" && q.subjectName !== filters.subject) return false;
    return filters.status === "all" || q.isActive === (filters.status === "active");
  });
  const visible = narrowed.filter((q) => matchesType(q, filters.type));
  const paged = paginateItems(visible, page, PAGE_SIZE);
  const count = (type) => (questions.data ? narrowed.filter((q) => matchesType(q, type)).length : undefined);
  const usedSubjects = [...new Set(rows.map((q) => q.subjectName).filter(Boolean))].sort((a, b) => a.localeCompare(b, "vi"));
  const editing = editId === null ? null : rows.find((q) => q.questionId === editId) || { ...draft, questionId: editId };

  const edit = (question) => {
    onEdit(question);
    setFormOpen(true);
    requestAnimationFrame(() => {
      const top = (formRef.current?.getBoundingClientRect().top ?? 0) + window.scrollY - 160;
      if (formRef.current && top < window.scrollY) window.scrollTo({ top: Math.max(0, top), behavior: "smooth" });
    });
  };

  return (
    <div className="grid items-start gap-6 @4xl:grid-cols-[minmax(0,24rem)_minmax(0,1fr)] @7xl:grid-cols-[minmax(0,28rem)_minmax(0,1fr)]">
      <div
        ref={formRef}
        className="@4xl:sticky @4xl:top-[calc(var(--admin-top)+5.5rem)] @4xl:flex @4xl:max-h-[calc(100dvh-var(--admin-top)-7rem)] @4xl:flex-col"
      >
        <AdminButton
          tone={formOpen ? "neutral" : "primary"}
          aria-expanded={formOpen}
          onClick={() => setFormOpen(!formOpen)}
          icon={formOpen ? <X size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}
          className="w-full @4xl:hidden"
        >
          {formOpen ? "Đóng khung soạn câu hỏi" : "Thêm câu hỏi mới"}
        </AdminButton>
        <div className={`${formOpen ? "mt-3 block" : "hidden"} @4xl:mt-0 @4xl:flex @4xl:min-h-0 @4xl:flex-col`}>
          <QuestionEditor
            key={editId ?? "new"}
            draft={draft}
            onDraft={onDraft}
            editing={editing}
            subjects={subjects}
            busy={Boolean(busyKey)}
            saving={busyKey === "question-save"}
            onCancel={onCancelEdit}
            onSave={onSave}
          />
        </div>
      </div>

      <div className="@container min-w-0 space-y-4">
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-card">
          <div className="grid grid-cols-2 gap-2.5 @3xl:grid-cols-[minmax(0,1fr)_12rem_11rem]">
            <SearchField value={filters.q} onChange={(q) => onFilters({ q })} placeholder="Tìm trong đề bài, đáp án hoặc #ID" className="col-span-2 @3xl:col-span-1" />
            <select value={filters.subject} onChange={(e) => onFilters({ subject: e.target.value })} aria-label="Lọc theo môn học" className="input h-10 py-0 font-medium">
              <option value="all">Tất cả môn</option>
              {usedSubjects.map((name) => (
                <option key={name} value={name}>{name}</option>
              ))}
            </select>
            <select value={filters.status} onChange={(e) => onFilters({ status: e.target.value })} aria-label="Lọc theo trạng thái" className="input h-10 py-0 font-medium">
              <option value="all">Mọi trạng thái</option>
              <option value="active">Đang bật</option>
              <option value="hidden">Đã ẩn</option>
            </select>
          </div>
          <SegmentedControl
            label="Lọc theo loại bài thi"
            value={filters.type}
            onChange={(type) => onFilters({ type })}
            options={[
              { value: "all", label: "Tất cả", count: count("all") },
              { value: "Professional", label: "Chuyên môn", count: count("Professional") },
              { value: "IELTS", label: "IELTS", count: count("IELTS") },
              { value: "Safety", label: "An toàn sư phạm", count: count("Safety") },
            ]}
          />
        </div>

        {questions.error && <LoadError message={questions.error} onRetry={questions.reload} stale={Boolean(questions.data)} />}
        {questions.loading && <CardsSkeleton count={4} className="h-60" />}
        {questions.data && visible.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
            <AdminEmpty
              icon={ClipboardList}
              title={rows.length === 0 ? "Ngân hàng câu hỏi đang trống" : "Không có câu hỏi nào khớp bộ lọc"}
              description={rows.length === 0 ? "Soạn câu đầu tiên để gia sư có đề thi." : "Thử từ khóa khác hoặc bỏ bớt bộ lọc."}
              action={rows.length > 0 ? { label: "Xóa bộ lọc", onClick: () => onFilters({ q: "", type: "all", subject: "all", status: "all" }) } : undefined}
            />
          </div>
        )}
        {paged.items.map((question) => (
          <QuestionCard key={question.questionId} question={question} editing={question.questionId === editId} busyKey={busyKey} onEdit={edit} onToggle={onToggle} />
        ))}
        <Pagination page={paged.page} totalItems={visible.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="câu hỏi" />
      </div>
    </div>
  );
}
