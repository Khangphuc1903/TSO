import { useState } from "react";
import { Ban, LockKeyhole, LockOpen, ShieldCheck, TriangleAlert, Users } from "lucide-react";
import Badge from "../ui/Badge";
import Modal from "../ui/Modal";
import Pagination, { paginateItems } from "../ui/Pagination";
import { AdminButton, AdminEmpty, InitialsAvatar, LoadError, RowsSkeleton, SearchField, SegmentedControl } from "./AdminUi";
import { BAN_REASONS, MAX_WARNINGS, ROLE_META, UNBAN_REASONS, USER_STATUS_META } from "./adminLabels";

const PAGE_SIZE = 10;
/** Backend chỉ trả tối đa 100 tài khoản mới nhất cho mỗi lần tìm. */
const SERVER_LIMIT = 100;
const OTHER = "other";

function Warnings({ count }) {
  if (count === undefined) return <span className="text-slate-600">—</span>;
  const look = count >= MAX_WARNINGS ? "text-red-700" : count > 0 ? "text-amber-800" : "text-slate-600";
  const dot = count >= MAX_WARNINGS ? "bg-red-600" : "bg-amber-500";
  return (
    <span className={`inline-flex items-center gap-2 text-[13px] font-semibold tabular-nums ${look}`}>
      <span aria-hidden="true" className="flex gap-1">
        {Array.from({ length: MAX_WARNINGS }, (_, i) => (
          <span key={i} className={`h-2 w-2 rounded-full ${i < count ? dot : "bg-slate-200"}`} />
        ))}
      </span>
      {count}/{MAX_WARNINGS}
      <span className="sr-only"> lần cảnh cáo</span>
    </span>
  );
}

function LockModal({ user, busy, onClose, onConfirm }) {
  const locking = user.status !== "Banned";
  const reasons = locking ? BAN_REASONS : UNBAN_REASONS;
  const [choice, setChoice] = useState("");
  const [note, setNote] = useState("");
  const reason = choice === OTHER ? note.trim() : choice;

  return (
    <Modal
      open
      onClose={onClose}
      title={locking ? "Khóa tài khoản" : "Mở khóa tài khoản"}
      footer={
        <>
          <AdminButton tone="neutral" onClick={onClose} disabled={busy}>Hủy</AdminButton>
          <AdminButton
            type="submit"
            form="lock-account"
            tone={locking ? "danger" : "success"}
            loading={busy}
            disabled={!reason}
            icon={locking ? <Ban size={16} aria-hidden="true" /> : <LockOpen size={16} aria-hidden="true" />}
          >
            {locking ? "Khóa tài khoản" : "Mở khóa tài khoản"}
          </AdminButton>
        </>
      }
    >
      <form
        id="lock-account"
        onSubmit={(e) => {
          e.preventDefault();
          if (reason) onConfirm(user, locking, reason);
        }}
      >
        <div className="flex items-center gap-3 rounded-xl bg-slate-50 p-3">
          <InitialsAvatar name={user.fullName} />
          <div className="min-w-0">
            <p className="truncate text-sm font-bold text-slate-900">{user.fullName}</p>
            <p className="truncate text-xs text-slate-600">{user.email}</p>
          </div>
        </div>
        <p className="mt-4 text-[13px] leading-5 text-slate-700">
          {locking
            ? "Người này sẽ không đăng nhập lại được cho tới khi bạn mở khóa. Nếu họ đang đăng nhập sẵn thì phiên đó vẫn dùng được tới khi hết hạn. Hệ thống không tự báo cho họ."
            : "Người này sẽ đăng nhập và dùng lại tài khoản ngay sau khi bạn xác nhận."}
        </p>
        <fieldset className="mt-4">
          <legend className="text-[13px] font-semibold text-slate-900">Lý do (lưu vào nhật ký quản trị)</legend>
          <div className="mt-2 space-y-1.5">
            {[...reasons, OTHER].map((item) => (
              <label
                key={item}
                className={`flex cursor-pointer items-center gap-2.5 rounded-xl border px-3 py-2.5 text-[13px] transition ${
                  choice === item ? "border-brand-700 bg-brand-50 font-semibold text-brand-900" : "border-slate-200 text-slate-700 hover:border-slate-300"
                }`}
              >
                <input type="radio" name="lock-reason" value={item} checked={choice === item} onChange={() => setChoice(item)} className="accent-brand-700" />
                {item === OTHER ? "Lý do khác" : item}
              </label>
            ))}
          </div>
        </fieldset>
        {choice === OTHER && (
          <input
            type="text"
            value={note}
            autoFocus
            maxLength={200}
            onChange={(e) => setNote(e.target.value)}
            aria-label="Ghi rõ lý do"
            placeholder="Ghi rõ lý do"
            className="input mt-2 placeholder:text-slate-500"
          />
        )}
      </form>
    </Modal>
  );
}

function UserAction({ user, isMe, busy, onLock }) {
  if (isMe) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600" title="Không thể tự khóa tài khoản đang đăng nhập">
        <LockKeyhole size={14} aria-hidden="true" />
        <span className="@2xl:hidden">Là bạn</span>
        <span className="hidden @2xl:inline">Tài khoản của bạn</span>
      </span>
    );
  }
  if (user.role === "Admin") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600" title="Hệ thống không cho khóa tài khoản quản trị">
        <ShieldCheck size={14} aria-hidden="true" /> Được bảo vệ
      </span>
    );
  }
  const banned = user.status === "Banned";
  return (
    <AdminButton
      tone={banned ? "neutral" : "dangerOutline"}
      size="sm"
      disabled={busy}
      onClick={() => onLock(user)}
      icon={banned ? <LockOpen size={14} aria-hidden="true" /> : <Ban size={14} aria-hidden="true" />}
    >
      {banned ? "Mở khóa" : "Khóa"}
    </AdminButton>
  );
}

/**
 * `users.latest` là kết quả gần nhất của máy chủ: gõ tới đâu lọc tạm tới đó, rồi thay bằng kết quả tìm mới.
 * `warnings` là Map email -> số lần cảnh cáo, hoặc null khi chưa lấy được.
 */
export default function UsersTab({ users, warnings, meId, filters, onFilters, page, onPage, busyKey, onBan }) {
  const [target, setTarget] = useState(null);
  const rows = users.latest || [];
  const text = filters.q.trim().toLowerCase();
  const matched = rows.filter((u) => !text || `${u.fullName} ${u.email}`.toLowerCase().includes(text));
  const byStatus = matched.filter((u) => filters.status === "all" || u.status === filters.status);
  const visible = byStatus.filter((u) => filters.role === "all" || u.role === filters.role);
  const paged = paginateItems(visible, page, PAGE_SIZE);
  const waiting = users.loading && visible.length === 0;
  const busy = Boolean(busyKey);
  const roleCount = (role) => (users.latest ? byStatus.filter((u) => role === "all" || u.role === role).length : undefined);

  const confirm = async (user, locking, reason) => {
    if (await onBan(user, locking, reason)) setTarget(null);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <SearchField
          value={filters.q}
          onChange={(q) => onFilters({ q })}
          placeholder="Tìm theo tên hoặc email"
          busy={users.loading && users.latest !== null}
          className="w-full @2xl:w-auto @2xl:min-w-64 @2xl:flex-1"
        />
        <select
          value={filters.status}
          onChange={(e) => onFilters({ status: e.target.value })}
          aria-label="Lọc theo trạng thái"
          className="input h-10 w-full py-0 font-medium @2xl:w-52"
        >
          <option value="all">Mọi trạng thái</option>
          <option value="Active">Đang hoạt động</option>
          <option value="Banned">Đã khóa</option>
          <option value="Inactive">Chưa kích hoạt</option>
        </select>
        <SegmentedControl
          label="Lọc theo vai trò"
          value={filters.role}
          onChange={(role) => onFilters({ role })}
          options={[
            { value: "all", label: "Tất cả", count: roleCount("all") },
            { value: "Tutor", label: "Gia sư", count: roleCount("Tutor") },
            { value: "Student", label: "Học viên", count: roleCount("Student") },
            { value: "Parent", label: "Phụ huynh", count: roleCount("Parent") },
            { value: "Admin", label: "Quản trị", count: roleCount("Admin") },
          ]}
        />
      </div>

      {users.error && <LoadError message={users.error} onRetry={users.reload} stale={rows.length > 0} />}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card" aria-label="Danh sách tài khoản">
        {waiting ? (
          <RowsSkeleton rows={8} />
        ) : visible.length === 0 ? (
          !users.error && (
            <AdminEmpty
              icon={Users}
              title="Không tìm thấy tài khoản nào"
              description="Thử từ khóa ngắn hơn hoặc bỏ bớt bộ lọc vai trò và trạng thái."
              action={{ label: "Xóa bộ lọc", onClick: () => onFilters({ q: "", role: "all", status: "all" }) }}
            />
          )
        ) : (
          <table className="w-full text-[13px]">
            <caption className="sr-only">Danh sách tài khoản trên nền tảng</caption>
            <thead className="bg-slate-50 text-left text-xs text-slate-600">
              <tr>
                <th scope="col" className="py-3 pl-4 pr-0 font-semibold @2xl:px-5">Người dùng</th>
                <th scope="col" className="hidden px-3 py-3 font-semibold @2xl:table-cell">Vai trò</th>
                <th scope="col" className="hidden px-3 py-3 font-semibold @4xl:table-cell">Cảnh cáo</th>
                <th scope="col" className="hidden px-3 py-3 font-semibold @2xl:table-cell">Trạng thái</th>
                <th scope="col" className="py-3 pl-3 pr-4 text-right font-semibold @2xl:pr-5">Thao tác</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.items.map((user) => {
                const role = ROLE_META[user.role] || { label: user.role || "—", tone: "neutral" };
                const status = USER_STATUS_META[user.status] || { label: user.status || "—", tone: "neutral" };
                const warned = warnings ? (warnings.get(user.email) ?? 0) : undefined;
                return (
                  <tr key={user.userId} className="hover:bg-slate-50/70">
                    <td className="w-full max-w-0 py-3 pl-4 pr-0 @2xl:px-5 @4xl:w-auto @4xl:max-w-80">
                      <div className="flex items-center gap-3">
                        <InitialsAvatar name={user.fullName} />
                        <div className="min-w-0">
                          <p className="truncate font-semibold text-slate-900">{user.fullName}</p>
                          <p className="truncate text-xs text-slate-600">{user.email}</p>
                          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 @2xl:hidden">
                            <Badge tone={role.tone} className="whitespace-nowrap">{role.label}</Badge>
                            <Badge tone={status.tone} dot className="whitespace-nowrap">{status.label}</Badge>
                          </div>
                          {warned > 0 && <div className="mt-1.5 @4xl:hidden"><Warnings count={warned} /></div>}
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 @2xl:table-cell"><Badge tone={role.tone} className="whitespace-nowrap">{role.label}</Badge></td>
                    <td className="hidden px-3 py-3 @4xl:table-cell"><Warnings count={warned} /></td>
                    <td className="hidden px-3 py-3 @2xl:table-cell"><Badge tone={status.tone} dot className="whitespace-nowrap">{status.label}</Badge></td>
                    <td className="whitespace-nowrap py-3 pl-3 pr-4 text-right @2xl:pr-5">
                      <UserAction user={user} isMe={String(user.userId) === String(meId)} busy={busy} onLock={setTarget} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>

      {rows.length >= SERVER_LIMIT && (
        <p className="flex items-start gap-2 text-xs leading-5 text-slate-700">
          <TriangleAlert size={14} aria-hidden="true" className="mt-0.5 shrink-0 text-amber-700" />
          Chỉ hiện {SERVER_LIMIT} tài khoản mới nhất khớp từ khóa, và các con số trên bộ lọc cũng chỉ đếm trong số này. Gõ tên hoặc email để tìm người khác.
        </p>
      )}
      <Pagination page={paged.page} totalItems={visible.length} pageSize={PAGE_SIZE} onPageChange={onPage} itemLabel="tài khoản" />

      {target && <LockModal user={target} busy={busy} onClose={() => setTarget(null)} onConfirm={confirm} />}
    </div>
  );
}
