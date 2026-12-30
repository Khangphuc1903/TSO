/**
 * Bảng số liệu của trang Admin. Khung đủ rộng thì là bảng thường;
 * hẹp hơn thì mỗi hàng thành một thẻ và nhãn cột hiện ngay trên từng giá trị, nên không phải cuộn ngang.
 * `heads` là mảng { label, left? }.
 */
export function DataTable({ caption, heads, children }) {
  return (
    <div className="relative overflow-x-auto">
      <table className="block w-full text-[13px] @4xl:table">
        <caption className="sr-only">{caption}</caption>
        <thead className="hidden bg-slate-50 text-xs text-slate-600 @4xl:table-header-group">
          <tr>
            {heads.map(({ label, left }) => (
              <th key={label} scope="col" className={`px-3 py-2.5 font-semibold first:pl-5 last:pr-5 ${left ? "text-left" : "text-right"}`}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="block divide-y divide-slate-100 @4xl:table-row-group">{children}</tbody>
      </table>
    </div>
  );
}

export function DataRow({ children }) {
  return (
    <tr className="grid grid-cols-2 gap-x-4 gap-y-2.5 px-5 py-4 @2xl:grid-cols-4 @4xl:table-row @4xl:hover:bg-slate-50/70">{children}</tr>
  );
}

/** `label` là tên cột hiện ở dạng thẻ. `wide` là ô chữ (tên, tài khoản) chiếm trọn chiều ngang của thẻ. */
export function DataCell({ as: Cell = "td", label, wide = false, className = "", children, ...rest }) {
  const layout = wide ? "col-span-full text-left" : "whitespace-nowrap text-left @4xl:text-right";
  return (
    <Cell className={`block tabular-nums @4xl:table-cell @4xl:px-3 @4xl:py-3 @4xl:first:pl-5 @4xl:last:pr-5 ${layout} ${className}`} {...rest}>
      {label && <span className="block text-xs font-normal text-slate-600 @4xl:hidden">{label}</span>}
      {children}
    </Cell>
  );
}
