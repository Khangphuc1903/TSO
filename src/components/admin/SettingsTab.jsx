import { CircleAlert, Save, SlidersHorizontal, Undo2 } from "lucide-react";
import { formatVnd } from "../../utils/format";
import Badge from "../ui/Badge";
import { AdminButton, AdminEmpty, CardsSkeleton, LoadError, ToggleSwitch } from "./AdminUi";
import { SETTING_META, groupSettings, isTruthySetting, settingChanged, settingError } from "./settingsCatalog";

const SUFFIX = { percent: "%", days: "ngày", minutes: "phút", times: "lần", money: "VNĐ" };

/** Chỉ giữ chữ số; riêng phần trăm nhận số lẻ, gõ dấu phẩy hay dấu chấm đều được. */
function cleanInput(kind, text) {
  if (kind === "text") return text;
  return kind === "percent" ? text.replace(/,/g, ".").replace(/[^\d.]/g, "") : text.replace(/\D/g, "");
}

/** "25000.00" trong database hiện thành "25000", để gõ thêm không biến phần lẻ thành hai số 0. */
function shownValue(kind, value) {
  const number = Number(value);
  return kind !== "text" && String(value).trim() !== "" && Number.isInteger(number) ? String(number) : value;
}

function SettingRow({ item, draftValue, disabled, onChange }) {
  const meta = SETTING_META[item.key] || { label: item.description || item.key, kind: "text", hint: item.description ? item.key : "" };
  const value = draftValue ?? shownValue(meta.kind, item.value ?? "");
  const changed = settingChanged(item, draftValue);
  const error = settingError(item.key, value);
  const id = `setting-${item.key}`;
  const on = isTruthySetting(value);
  const friendly = meta.kind === "money" && !error ? formatVnd(value) : "";

  return (
    <div className={`px-5 pt-4 transition-colors ${meta.kind === "boolean" ? "pb-4" : "pb-2.5"} ${changed ? "bg-amber-50/70" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor={meta.kind === "boolean" ? undefined : id} className="text-sm font-semibold text-slate-900">
          {meta.label}
        </label>
        {changed && <Badge tone="warning">Chưa lưu</Badge>}
        {meta.unused && <Badge>Chưa áp dụng</Badge>}
      </div>
      <p id={`${id}-hint`} className="mt-1 text-[13px] leading-5 text-slate-600">{meta.hint}</p>

      {meta.kind === "boolean" ? (
        <div className="mt-3 flex items-center gap-3">
          <ToggleSwitch checked={on} disabled={disabled} label={meta.label} onChange={(next) => onChange(next ? "true" : "false")} />
          <span className={`text-[13px] font-semibold ${on ? "text-emerald-800" : "text-slate-700"}`}>{on ? "Đang bật" : "Đang tắt"}</span>
        </div>
      ) : (
        <>
          <div className="relative mt-3">
            <input
              id={id}
              type="text"
              inputMode={meta.kind === "text" ? undefined : meta.kind === "percent" ? "decimal" : "numeric"}
              value={value}
              disabled={disabled}
              autoComplete="off"
              aria-invalid={Boolean(error)}
              aria-describedby={`${id}-hint ${id}-note`}
              onChange={(e) => onChange(cleanInput(meta.kind, e.target.value))}
              className={`input h-11 font-semibold tabular-nums ${SUFFIX[meta.kind] ? "pr-16" : ""} ${error ? "input-error" : ""}`}
            />
            {SUFFIX[meta.kind] && (
              <span aria-hidden="true" className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-[13px] font-semibold text-slate-600">
                {SUFFIX[meta.kind]}
              </span>
            )}
          </div>
          <p id={`${id}-note`} className={`mt-1.5 min-h-4 text-xs font-medium ${error ? "text-red-700" : "text-brand-700"}`} role={error ? "alert" : undefined}>
            {error || friendly}
          </p>
        </>
      )}
    </div>
  );
}

/** `draft` chỉ giữ các giá trị đã sửa: { [key]: value }. */
export default function SettingsTab({ settings, draft, onDraft, busyKey, onSave }) {
  const items = settings.data || [];
  const changedKeys = items.filter((item) => settingChanged(item, draft[item.key])).map((item) => item.key);
  const invalid = changedKeys.filter((key) => settingError(key, draft[key]));
  const saving = busyKey === "settings-save";
  const groups = groupSettings(items);

  return (
    <form
      className="flex flex-1 flex-col"
      onSubmit={(e) => {
        e.preventDefault();
        if (changedKeys.length > 0 && invalid.length === 0) onSave();
      }}
    >
      <div className="space-y-5">
        {settings.error && <LoadError message={settings.error} onRetry={settings.reload} stale={Boolean(settings.data)} />}
        {settings.loading && <CardsSkeleton count={3} className="h-64" />}
        {settings.data && items.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-card">
            <AdminEmpty icon={SlidersHorizontal} title="Chưa có tham số nào" description="Hệ thống đang dùng toàn bộ giá trị mặc định." />
          </div>
        )}
        <div className="grid items-start gap-5 @3xl:grid-cols-2 @3xl:grid-rows-[auto_1fr] @7xl:grid-cols-3 @7xl:grid-rows-none">
          {groups.map(({ title, description, icon: Icon, items: groupItems }, index) => (
            // Thẻ đầu dài nhất: ở bố cục 2 cột nó đứng riêng bên trái, hai thẻ còn lại xếp chồng bên phải.
            <section
              key={title}
              className={`overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-card ${index === 0 && groups.length > 2 ? "@3xl:row-span-2 @7xl:row-span-1" : ""}`}
            >
              <header className="flex items-start gap-3 border-b border-slate-100 px-5 py-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                  <Icon size={19} aria-hidden="true" />
                </span>
                <div>
                  <h2 className="text-[15px] font-bold leading-5 text-slate-900">{index + 1}. {title}</h2>
                  <p className="mt-1 text-[13px] leading-5 text-slate-600">{description}</p>
                </div>
              </header>
              <div className="divide-y divide-slate-100">
                {groupItems.map((item) => (
                  <SettingRow
                    key={item.key}
                    item={item}
                    draftValue={draft[item.key]}
                    disabled={saving}
                    onChange={(value) => onDraft({ ...draft, [item.key]: value })}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>
      </div>

      {changedKeys.length > 0 && (
        <div className="sticky bottom-4 z-20 mt-auto pt-6">
          <div role="status" className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-900 px-5 py-3.5 text-white shadow-pop animate-fade-up">
            <CircleAlert size={18} aria-hidden="true" className="shrink-0 text-amber-300" />
            <p className="min-w-0 flex-1 basis-52 text-sm font-semibold">
              Bạn có {changedKeys.length} thay đổi cấu hình chưa lưu
              {invalid.length > 0 && <span className="block text-xs font-medium text-amber-200">Có {invalid.length} giá trị chưa hợp lệ, sửa lại rồi mới lưu được.</span>}
            </p>
            <div className="flex gap-2">
              <AdminButton tone="neutral" size="sm" disabled={saving} onClick={() => onDraft({})} icon={<Undo2 size={15} aria-hidden="true" />}>
                Khôi phục
              </AdminButton>
              <AdminButton type="submit" size="sm" disabled={invalid.length > 0 || Boolean(busyKey)} loading={saving} icon={<Save size={15} aria-hidden="true" />}>
                Lưu cấu hình
              </AdminButton>
            </div>
          </div>
        </div>
      )}
    </form>
  );
}
