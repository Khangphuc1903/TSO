import { X } from "lucide-react";

export default function ConfirmModal({
  isOpen = false,
  onClose,
  title = "Xác nhận",
  message = "Bạn có chắc chắn thực hiện thao tác này?",
  confirmLabel = "Đồng ý",
  cancelLabel = "Hủy",
  onConfirm,
  confirmVariant = "destructive", // 'destructive' | 'default'
}) {
  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-md mx-4 p-6 animate-in fade-in zoom-in duration-200"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between mb-4">
          <div>
            <h3 className="text-lg font-bold text-slate-900">{title}</h3>
            <p className="text-sm text-slate-500 mt-1">{message}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600 transition-colors"
            aria-label="Đóng"
          >
            <X size={20} />
          </button>
        </div>

        <div className="flex flex-col sm:flex-row sm:justify-end gap-3 pt-4">
          <button
            type="button"
            onClick={onClose}
            className={`flex-1 h-10 rounded-lg text-sm font-medium transition-colors ${
              confirmVariant === "destructive"
                ? "border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-red-600 hover:border-red-200"
                : "bg-slate-100 text-slate-600 hover:bg-slate-200"
            }`}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            className={`flex-1 h-10 rounded-lg text-sm font-medium text-white transition-colors shadow-sm ${
              confirmVariant === "destructive"
                ? "bg-red-600 hover:bg-red-700"
                : "bg-brand-600 hover:bg-brand-700"
            }`}
          >
            {confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
