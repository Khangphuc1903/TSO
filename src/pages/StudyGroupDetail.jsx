import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, Flag, ImagePlus, LogOut, MessageCircle, Send, Sparkles, Users } from "lucide-react";
import {
  getGroupFeed,
  getStudyGroup,
  joinStudyGroup,
  leaveStudyGroup,
  moderateGroupJoin,
  publishGroupComment,
  publishGroupPost,
  reviewGroupPost,
  reportGroupComment,
  reportGroupPost,
  requestGroupJoin,
  respondJoinRequest,
} from "../api/studyGroups";
import ConfirmModal from "../components/ui/ConfirmModal";
import StarfieldCanvas from "../components/StarfieldCanvas";
import { API_ORIGIN } from "../api/axiosClient";
import { avatarUrl, getUser, isLoggedIn, loginPath } from "../auth";

const REASONS = [
  { id: "Spam", label: "Spam" },
  { id: "Harassment", label: "Quấy rối" },
  { id: "Inappropriate", label: "Nội dung không phù hợp" },
  { id: "Other", label: "Khác" },
];

export function media(path) {
  if (!path) return "";
  if (path.startsWith("http")) return path;
  return `${API_ORIGIN}${path}`;
}

export function face(person) {
  return person?.avatarUrl ? media(person.avatarUrl) : avatarUrl(person?.fullName);
}

function when(value) {
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toLocaleString("vi-VN") : "";
}

export function RoleMark({ role }) {
  if (!role) return null;
  return <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{role}</span>;
}

export function Files({ files }) {
  const images = (files || []).filter((file) => file.kind === "image");
  const docs = (files || []).filter((file) => file.kind !== "image");
  if (!images.length && !docs.length) return null;
  return (
    <div className="mt-3 space-y-2">
      {images.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {images.map((file) => (
            <a key={file.fileUrl} href={media(file.fileUrl)} target="_blank" rel="noreferrer">
              <img src={media(file.fileUrl)} alt={file.fileName} className="h-40 w-full rounded-xl object-cover" />
            </a>
          ))}
        </div>
      )}
      {docs.map((file) => (
        <a key={file.fileUrl} href={media(file.fileUrl)} target="_blank" rel="noreferrer" className="block rounded-lg bg-slate-50 px-3 py-2 text-sm text-brand-700">
          {file.fileName || "Tệp đính kèm"}
        </a>
      ))}
    </div>
  );
}

export function Composer({ placeholder, onSend, onCancel }) {
  const [text, setText] = useState("");
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const send = async () => {
    setError("");
    setBusy(true);
    try {
      await onSend({ body: text.trim(), files });
      setText("");
      setFiles([]);
    } catch (err) {
      setError(err.response?.data?.message || "Không gửi được.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3">
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={3}
        placeholder={placeholder}
        className="w-full resize-none bg-transparent text-sm outline-none"
      />
      {files.length > 0 && (
        <p className="mb-2 text-xs text-slate-500">{files.map((file) => file.name).join(", ")}</p>
      )}
      {error && <p className="mb-2 text-xs text-red-600">{error}</p>}
      <div className="flex items-center justify-between">
        <label className="inline-flex cursor-pointer items-center gap-1 text-xs font-medium text-slate-600">
          <ImagePlus size={15} /> Ảnh / tệp
          <input
            type="file"
            multiple
            className="hidden"
            accept="image/*,.pdf,.txt,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.zip"
            onChange={(e) => setFiles(Array.from(e.target.files || []).slice(0, 6))}
          />
        </label>
        <div className="flex items-center gap-2">
          {onCancel && (
            <button type="button" onClick={onCancel} className="rounded-lg px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-white">
              Hủy trả lời
            </button>
          )}
          <button type="button" disabled={busy} onClick={send} className="inline-flex items-center gap-1 rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-60">
            <Send size={13} /> {busy ? "Đang gửi" : "Đăng"}
          </button>
        </div>
      </div>
    </div>
  );
}

export function ReportBox({ onSubmit, onClose }) {
  const [reason, setReason] = useState("Spam");
  const [description, setDescription] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const send = async () => {
    setBusy(true);
    setError("");
    try {
      await onSubmit({ reason, description });
      onClose();
    } catch (err) {
      setError(err.response?.data?.message || "Không gửi được báo cáo.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-2 rounded-lg border border-amber-100 bg-amber-50 p-3">
      <select value={reason} onChange={(e) => setReason(e.target.value)} className="w-full rounded-lg border border-amber-200 bg-white px-2 py-1.5 text-xs">
        {REASONS.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={2} placeholder="Mô tả thêm cho admin" className="mt-2 w-full rounded-lg border border-amber-200 px-2 py-1.5 text-xs" />
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <div className="mt-2 flex gap-2">
        <button type="button" disabled={busy} onClick={send} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white">Gửi báo cáo</button>
        <button type="button" onClick={onClose} className="text-xs text-slate-500">Hủy</button>
      </div>
    </div>
  );
}

export default function StudyGroupDetail() {
  const { groupId } = useParams();
  const navigate = useNavigate();
  const [group, setGroup] = useState(null);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [joinNote, setJoinNote] = useState("");
  const [replyTo, setReplyTo] = useState(null);
  const [report, setReport] = useState(null);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const me = getUser();
  const mineId = String(me?.userId || "");

  const load = async () => {
    const [feed, classic] = await Promise.all([
      getGroupFeed(groupId).catch(() => null),
      getStudyGroup(groupId).catch(() => null),
    ]);
    const requests = (feed?.joinRequests?.length ? feed.joinRequests : (classic?.joinRequests || [])).map((person) => ({
      userId: person.userId,
      fullName: person.fullName,
      avatarUrl: person.avatarUrl,
      role: person.role || "",
      message: person.message || person.joinMessage || "",
    }));
    if (feed) {
      setGroup({ ...feed, joinRequests: requests });
      setError("");
      return;
    }
    if (classic) {
      const role = (getUser()?.role || "").toLowerCase();
      setGroup({
        groupId: classic.groupId,
        title: classic.title,
        description: classic.description,
        subjectName: classic.subjectName,
        ownerName: classic.creatorName,
        ownerRole: "",
        memberCount: classic.memberCount,
        isOwner: classic.isOwner,
        isMember: classic.isMember,
        canModerate: classic.isOwner && role === "tutor",
        myStatus: classic.myJoinStatus || "None",
        joinRequests: requests,
        posts: [],
      });
      setError("");
      return;
    }
    setError("Không tải được nhóm.");
  };

  useEffect(() => {
    load();
  }, [groupId]);

  useEffect(() => {
    if (!group) return;
    const hash = window.location.hash.replace("#", "");
    if (!hash) return;
    document.getElementById(hash)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [group]);

  const join = async () => {
    if (!isLoggedIn()) {
      navigate(loginPath(`/study-groups/${groupId}`));
      return;
    }
    setError("");
    try {
      let data;
      try {
        data = await requestGroupJoin(groupId, joinNote);
      } catch (err) {
        if (err.response?.status !== 404) throw err;
        if ((joinNote || "").trim().length < 10) {
          setError("Viết lời xin ít nhất 10 ký tự để gia sư nhận được thông báo.");
          return;
        }
        data = await joinStudyGroup(groupId, joinNote.trim());
      }
      setNote(data.message || "Đã gửi lời xin. Gia sư sẽ nhận thông báo.");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Không xin vào được.");
    }
  };

  const reviewPost = async (postId, accept) => {
    setError("");
    try {
      const data = await reviewGroupPost(groupId, postId, accept);
      setNote(data.message || (accept ? "Đã duyệt bài." : "Đã từ chối bài."));
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Không duyệt được bài.");
    }
  };

  const moderate = async (userId, accept) => {
    setError("");
    try {
      try {
        await moderateGroupJoin(groupId, userId, accept);
      } catch (err) {
        if (err.response?.status !== 404) throw err;
        await respondJoinRequest(groupId, userId, accept);
      }
      await load();
    } catch (err) {
      setError(err.response?.data?.message || "Không duyệt được.");
    }
  };

  if (!group) {
    return <div className="px-6 py-16 text-center text-sm text-slate-500">{error || "Đang tải nhóm..."}</div>;
  }

  const pendingPosts = (group.posts || []).filter((post) => post.status === "Pending");
  const publishedPosts = (group.posts || []).filter((post) => post.status !== "Pending");
  const members = [...(group.members || [])].sort((a, b) => {
    const rank = (person) => (person.fullName === group.ownerName ? 0 : person.role === "Gia sư" ? 1 : 2);
    return rank(a) - rank(b);
  });

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80 pb-16">
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={75} shootingStars />
        <div className="relative z-10 mx-auto max-w-[1440px] px-4 pb-16 pt-8 sm:px-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to="/study-groups"
              className="inline-flex items-center gap-1.5 text-sm font-medium text-slate-200 hover:text-white transition-colors"
            >
              <ArrowLeft size={16} />
              Tất cả nhóm học
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-xs font-semibold text-amber-300 backdrop-blur-sm">
              <BookOpen size={13} />
              {group.subjectName || "Tổng hợp"}
            </span>
          </div>

          <div className="mt-4 flex flex-col gap-5 lg:flex-row lg:items-end lg:justify-between">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-white sm:text-4xl">{group.title}</h1>
              {group.slogan && (
                <p className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-amber-400/15 border border-amber-300/30 px-3 py-1 text-xs font-semibold text-amber-200">
                  <Sparkles size={13} />
                  “{group.slogan}”
                </p>
              )}
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-200/90 sm:text-base">
                {group.description || group.studyGoal || "Nhóm hỏi bài và thảo luận chuyên môn cùng gia sư."}
              </p>
              <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-slate-300">
                <Users size={14} className="text-amber-300" />
                <span>{group.memberCount} thành viên</span>
                <span>·</span>
                <span>Trưởng nhóm {group.ownerName}</span>
                <RoleMark role={group.ownerRole} />
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <Link
                to="/study-groups/mine"
                className="inline-flex items-center gap-2 rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-semibold text-white backdrop-blur-sm transition-colors hover:bg-white/20"
              >
                Nhóm của tôi
              </Link>
              {(group.isMember || group.isOwner) && (
                <button
                  type="button"
                  onClick={() => setLeaveOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-300/30 bg-rose-500/20 px-4 py-2.5 text-sm font-semibold text-rose-100 backdrop-blur-sm transition-colors hover:bg-rose-500/30"
                >
                  <LogOut size={15} />
                  Thoát nhóm
                </button>
              )}
            </div>
          </div>
        </div>
      </section>

      <div className="relative z-20 mx-auto -mt-8 grid max-w-[1440px] items-start gap-6 px-4 sm:px-8 lg:grid-cols-[280px_minmax(0,1fr)_300px]">
        <aside className="hidden space-y-4 lg:sticky lg:top-20 lg:block">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-400">Giới thiệu nhóm</p>
            {group.slogan && (
              <p className="mt-2 rounded-lg bg-amber-50 border border-amber-200/80 px-3 py-2 text-xs font-semibold italic text-amber-900">
                “{group.slogan}”
              </p>
            )}
            <p className="mt-2 text-sm leading-6 text-slate-700">{group.description || "Nhóm hỏi bài do gia sư phụ trách."}</p>
            <dl className="mt-4 space-y-2.5 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Môn học</dt>
                <dd className="font-medium text-slate-800">{group.subjectName || "Tổng hợp"}</dd>
              </div>
              {group.studyGoal && (
                <div>
                  <dt className="text-slate-400">Mục tiêu</dt>
                  <dd className="mt-0.5 text-xs leading-5 font-medium text-slate-800">{group.studyGoal}</dd>
                </div>
              )}
              {group.targetAudience && (
                <div>
                  <dt className="text-slate-400">Đối tượng</dt>
                  <dd className="mt-0.5 text-xs leading-5 font-medium text-slate-800">{group.targetAudience}</dd>
                </div>
              )}
              {group.requirements && (
                <div>
                  <dt className="text-slate-400">Yêu cầu</dt>
                  <dd className="mt-0.5 text-xs leading-5 font-medium text-slate-800">{group.requirements}</dd>
                </div>
              )}
              <div className="flex justify-between gap-3">
                <dt className="text-slate-400">Thành viên</dt>
                <dd className="font-medium text-slate-800">{group.memberCount}</dd>
              </div>
              <div>
                <dt className="text-slate-400">Trưởng nhóm</dt>
                <dd className="mt-1 font-medium text-slate-800">{group.ownerName} <RoleMark role={group.ownerRole || "Gia sư"} /></dd>
              </div>
            </dl>
          </div>
        </aside>

        <div className="min-w-0">
        {!group.isMember && (
          <div className="mb-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            {group.myStatus === "Pending" ? (
              <p className="text-sm font-medium text-amber-700">Lời xin gia nhập đang chờ gia sư duyệt.</p>
            ) : (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-800">Tham gia nhóm để đặt câu hỏi và xem lời giải</p>
                <input value={joinNote} onChange={(e) => setJoinNote(e.target.value)} placeholder="Lời nhắn cho gia sư (không bắt buộc)" className="w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30" />
                <button type="button" onClick={join} className="rounded-xl bg-brand-600 px-4 py-2 text-sm font-semibold text-white hover:bg-brand-700 transition-colors">Xin vào nhóm</button>
              </div>
            )}
          </div>
        )}

        {(error || note) && <p className={`mb-4 rounded-xl px-4 py-3 text-sm ${error ? "bg-red-50 text-red-600 border border-red-100" : "bg-emerald-50 text-emerald-700 border border-emerald-100"}`}>{error || note}</p>}

        {group.canModerate && (
          <section id="duyet" className="mt-4 scroll-mt-24 rounded-2xl border border-amber-300 bg-white p-4 shadow-sm">
            <h2 className="text-sm font-bold text-slate-800">Duyệt học sinh</h2>
            {(group.joinRequests || []).length === 0 ? (
              <p className="mt-2 text-sm text-slate-500">Chưa có học sinh chờ duyệt.</p>
            ) : (
              <p className="mt-1 text-sm text-amber-800">Có {group.joinRequests.length} người xin vào nhóm.</p>
            )}
            {(group.joinRequests || []).length > 0 && (
            <ul className="mt-3 space-y-3">
              {group.joinRequests.map((person) => (
                <li key={person.userId} className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <img src={face(person)} alt="" className="h-9 w-9 rounded-full object-cover" />
                    <div>
                      <p className="text-sm font-medium text-slate-800">{person.fullName} <RoleMark role={person.role} /></p>
                      {person.message && <p className="text-xs text-slate-500">{person.message}</p>}
                    </div>
                  </div>
                  <div className="flex gap-2">
                    <button type="button" onClick={() => moderate(person.userId, true)} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white">Duyệt</button>
                    <button type="button" onClick={() => moderate(person.userId, false)} className="rounded-lg border px-3 py-1.5 text-xs">Từ chối</button>
                  </div>
                </li>
              ))}
            </ul>
            )}
          </section>
        )}

        {group.isMember ? (
          <div className="mt-4 space-y-4">
            <section className="rounded-2xl bg-white p-4 shadow-sm">
              <p className="mb-2 text-sm font-semibold text-slate-800">Hỏi bài</p>
              <Composer
                placeholder="Đặt câu hỏi. Bài của học sinh hiện sau khi gia sư duyệt."
                onSend={(payload) => publishGroupPost(groupId, payload).then((data) => {
                  setNote(data?.message || "Đã gửi bài.");
                  setError("");
                  return load();
                })}
              />
            </section>
            {pendingPosts.length > 0 && (
              <section id="bai-cho" className="scroll-mt-24 rounded-2xl border border-amber-200 bg-amber-50 p-4">
                <h2 className="text-sm font-bold text-amber-950">
                  {group.canModerate ? `Bài chờ duyệt (${pendingPosts.length})` : "Bài của bạn đang chờ gia sư duyệt"}
                </h2>
                <div className="mt-3 space-y-3">
                  {pendingPosts.map((post) => (
                    <article key={post.postId} className="rounded-xl bg-white p-3">
                      <p className="text-sm font-semibold text-slate-900">
                        {post.author?.fullName} <RoleMark role={post.author?.role} />
                      </p>
                      {post.body && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{post.body}</p>}
                      <Files files={post.files} />
                      {group.canModerate && (
                        <div className="mt-3 flex gap-2">
                          <button type="button" onClick={() => reviewPost(post.postId, true)} className="rounded-lg bg-brand-600 px-3 py-1.5 text-xs font-medium text-white">Duyệt</button>
                          <button type="button" onClick={() => reviewPost(post.postId, false)} className="rounded-lg border px-3 py-1.5 text-xs">Từ chối</button>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            )}
            {publishedPosts.length === 0 && (
              <div className="rounded-2xl border border-slate-200/80 bg-white px-6 py-12 text-center shadow-xs">
                <p className="text-sm font-medium text-slate-600">Chưa có bài đã duyệt trong nhóm này.</p>
                <p className="mt-1 text-xs text-slate-400">Hãy đặt câu hỏi đầu tiên ở khung phía trên để gia sư hỗ trợ nhé.</p>
              </div>
            )}
            {publishedPosts.map((post) => (
              <article key={post.postId} className="rounded-2xl bg-white p-4 shadow-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <img src={face(post.author)} alt="" className="h-10 w-10 rounded-full object-cover" />
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {post.author?.fullName} <RoleMark role={post.author?.role} />
                      </p>
                      <p className="text-xs text-slate-400">{when(post.createdAt)} · Hỏi bài</p>
                    </div>
                  </div>
                  {mineId !== String(post.author?.userId || "") && (
                    <button type="button" onClick={() => setReport({ type: "post", id: post.postId })} className="text-slate-400" title="Báo cáo bài đăng">
                      <Flag size={15} />
                    </button>
                  )}
                </div>
                {post.body && <p className="mt-3 whitespace-pre-wrap text-sm text-slate-800">{post.body}</p>}
                <Files files={post.files} />
                {report?.type === "post" && report.id === post.postId && (
                  <ReportBox
                    onClose={() => setReport(null)}
                    onSubmit={async (payload) => {
                      const data = await reportGroupPost(groupId, post.postId, payload);
                      setNote(data.message);
                    }}
                  />
                )}

                <div className="mt-4 space-y-3 border-t border-slate-100 pt-3">
                  {(post.comments || []).map((comment) => (
                    <div key={comment.commentId}>
                      <CommentRow
                        comment={comment}
                        mine={mineId === String(comment.author?.userId || "")}
                        onReply={() => setReplyTo(comment.commentId)}
                        onReport={() => setReport({ type: "comment", id: comment.commentId })}
                      />
                      {report?.type === "comment" && report.id === comment.commentId && (
                        <ReportBox
                          onClose={() => setReport(null)}
                          onSubmit={async (payload) => {
                            const data = await reportGroupComment(groupId, comment.commentId, payload);
                            setNote(data.message);
                          }}
                        />
                      )}
                      <div className="ml-10 mt-2 space-y-2">
                        {(comment.replies || []).map((reply) => (
                          <div key={reply.commentId}>
                            <CommentRow
                              comment={reply}
                              mine={mineId === String(reply.author?.userId || "")}
                              onReport={() => setReport({ type: "comment", id: reply.commentId })}
                            />
                            {report?.type === "comment" && report.id === reply.commentId && (
                              <ReportBox
                                onClose={() => setReport(null)}
                                onSubmit={async (payload) => {
                                  const data = await reportGroupComment(groupId, reply.commentId, payload);
                                  setNote(data.message);
                                }}
                              />
                            )}
                          </div>
                        ))}
                        {replyTo === comment.commentId && (
                          <Composer
                            placeholder="Trả lời bình luận. Có thể kèm ảnh và tệp."
                            onCancel={() => setReplyTo(null)}
                            onSend={(payload) => publishGroupComment(groupId, post.postId, { ...payload, parentCommentId: comment.commentId }).then(() => {
                              setReplyTo(null);
                              return load();
                            })}
                          />
                        )}
                      </div>
                    </div>
                  ))}
                  {!(post.comments || []).some((comment) => comment.commentId === replyTo) && (
                    <Composer
                      placeholder="Viết bình luận"
                      onSend={(payload) => publishGroupComment(groupId, post.postId, payload).then(load)}
                    />
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <p className="mt-6 rounded-2xl bg-white px-4 py-8 text-center text-sm text-slate-500">Bài đăng chỉ hiện với thành viên đã được gia sư duyệt.</p>
        )}
        </div>

        <aside className="hidden space-y-4 lg:sticky lg:top-20 lg:block">
          <div className="rounded-2xl border border-slate-200/80 bg-white p-5 shadow-sm">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-800">Thành viên</h2>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600">{group.memberCount}</span>
            </div>
            <ul className="mt-3 max-h-[55vh] space-y-2.5 overflow-y-auto pr-1">
              {members.length === 0 && <li className="text-sm text-slate-400">Chưa có danh sách thành viên.</li>}
              {members.map((person) => (
                <li key={person.userId} className="flex items-center gap-2.5">
                  <img src={face(person)} alt="" className="h-8 w-8 rounded-full object-cover ring-1 ring-slate-100" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-slate-800">{person.fullName}</p>
                    <p className="text-[11px] text-slate-400">{person.fullName === group.ownerName ? "Trưởng nhóm" : person.role}</p>
                  </div>
                </li>
              ))}
            </ul>
          </div>

          <div className="rounded-2xl bg-slate-900 p-5 text-white shadow-sm">
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-amber-300">
              <Sparkles size={14} />
              Mẹo hỏi bài hiệu quả
            </div>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              Chụp rõ đề bài và phần bạn đã thử giải để gia sư và các bạn trong nhóm nhìn ra chỗ vướng nhanh nhất.
            </p>
          </div>
        </aside>
      </div>
      <ConfirmModal
        isOpen={leaveOpen}
        onClose={() => !leaving && setLeaveOpen(false)}
        title={
          group?.isOwner && String(me?.role || "").toLowerCase() === "tutor"
            ? "Cảnh báo: Thoát nhóm sẽ xóa nhóm học"
            : "Thoát khỏi nhóm học"
        }
        message={
          group?.isOwner && String(me?.role || "").toLowerCase() === "tutor"
            ? `Bạn là gia sư chủ nhóm. Nếu bạn thoát khỏi nhóm "${group?.title || ""}", toàn bộ nhóm học (gồm thành viên, bài viết và phòng chat) sẽ bị xóa vĩnh viễn. Bạn có chắc chắn muốn xóa nhóm?`
            : `Bạn có chắc muốn thoát khỏi nhóm "${group?.title || ""}"? Bạn cũng sẽ rời khỏi phòng chat của nhóm này.`
        }
        confirmLabel={
          group?.isOwner && String(me?.role || "").toLowerCase() === "tutor"
            ? leaving
              ? "Đang xóa nhóm..."
              : "Thoát & xóa nhóm"
            : leaving
            ? "Đang thoát..."
            : "Thoát nhóm"
        }
        cancelLabel="Hủy"
        confirmVariant="danger"
        onConfirm={async () => {
          setLeaving(true);
          setError("");
          try {
            await leaveStudyGroup(groupId);
            setLeaveOpen(false);
            navigate("/study-groups/mine");
          } catch (err) {
            setError(err.response?.data?.message || "Không thoát được nhóm.");
          } finally {
            setLeaving(false);
          }
        }}
      />
    </div>
  );
}

export function CommentRow({ comment, mine, onReply, onReport }) {
  return (
    <div className="flex gap-2">
      <img src={face(comment.author)} alt="" className="h-8 w-8 rounded-full object-cover" />
      <div className="min-w-0 flex-1 rounded-2xl bg-slate-50 px-3 py-2">
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-medium text-slate-800">
            {comment.author?.fullName} <RoleMark role={comment.author?.role} />
          </p>
          {!mine && onReport && (
            <button type="button" onClick={onReport} className="text-slate-400" title="Báo cáo bình luận">
              <Flag size={13} />
            </button>
          )}
        </div>
        {comment.body && <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{comment.body}</p>}
        <Files files={comment.files} />
        <div className="mt-1 flex items-center gap-3 text-[11px] text-slate-400">
          <span>{when(comment.createdAt)}</span>
          {onReply && (
            <button type="button" onClick={onReply} className="inline-flex items-center gap-1 font-medium text-slate-500">
              <MessageCircle size={12} /> Trả lời
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
