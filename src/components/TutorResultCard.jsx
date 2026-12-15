import { Link } from "react-router-dom";
import { Star, BadgeCheck, Plus, Check, MapPin } from "lucide-react";
import { formatVnd } from "../utils/format";
import WishlistButton from "./WishlistButton";

const TIER_STYLES = {
  "Top 1%": "bg-brand-50 text-brand-700",
  "Super Tutor": "bg-verified-50 text-verified-600",
  Fellow: "bg-slate-100 text-slate-600",
  Verified: "bg-verified-50 text-verified-600",
};

function genderLabel(g) {
  if (!g) return "";
  const lower = String(g).toLowerCase();
  if (lower === "male" || lower === "nam") return "Nam";
  if (lower === "female" || lower === "nữ" || lower === "nu") return "Nữ";
  return g;
}

export default function TutorResultCard({
  tutor,
  saved = false,
  onWishlistChange,
  compareSelected = false,
  onToggleCompare,
  compareDisabled = false,
}) {
  const {
    name,
    university,
    degree,
    tier,
    rating = 0,
    reviews = 0,
    bio,
    tags = [],
    price = 0,
    photoUrl,
    city,
    district,
    gender,
    yearsOfExperience,
  } = tutor;

  const gText = genderLabel(gender);
  const locationText = [district, city].filter(Boolean).join(", ");

  return (
    <div
      className={`bg-white rounded-2xl border p-5 hover:shadow-md transition-all flex flex-col justify-between h-full ${
        compareSelected ? "border-brand-500 ring-2 ring-brand-500/20" : "border-slate-100"
      }`}
    >
      <div>
        <div className="flex items-start gap-3 mb-3">
          <img
            src={photoUrl}
            alt={name}
            className="h-14 w-14 rounded-full object-cover flex-shrink-0"
          />

          <div className="flex-1 min-w-0">
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-semibold text-slate-900 truncate">{name}</h3>
              {tier && (
                <span
                  className={`text-[11px] font-medium px-2 py-0.5 rounded-full whitespace-nowrap ${TIER_STYLES[tier] || "bg-slate-100 text-slate-600"}`}
                >
                  {tier === "Verified" ? "Đã xác thực" : tier}
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500 truncate">
              {[university, degree].filter(Boolean).join(" • ") || "Gia sư"}
            </p>
            <div className="flex items-center flex-wrap gap-1.5 mt-1">
              <BadgeCheck size={13} className="text-verified-600" />
              <Star size={13} className="fill-star text-star" />
              <span className="text-xs font-medium text-slate-700">
                {rating.toFixed(2)}
              </span>
              <span className="text-xs text-slate-400">
                • {reviews} đánh giá
              </span>
              {yearsOfExperience > 0 && (
                <span className="text-[11px] text-slate-500">• {yearsOfExperience} năm KN</span>
              )}
              {gText && (
                <span className="text-[11px] text-slate-500">• {gText}</span>
              )}
            </div>
            {locationText && (
              <p className="mt-1 flex items-center gap-1 text-[11px] text-slate-400 truncate">
                <MapPin size={11} className="shrink-0" />
                {locationText}
              </p>
            )}
          </div>
        </div>

        <p className="text-sm text-slate-500 leading-relaxed mb-3 line-clamp-2">
          {bio}
        </p>

        <div className="flex flex-wrap gap-1.5 mb-4">
          {tags.map((tag) => (
            <span
              key={tag}
              className="text-xs bg-slate-100 text-slate-600 px-2 py-0.5 rounded-md"
            >
              {tag}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-2.5 pt-2 border-t border-slate-100">
        <div className="flex items-center justify-between">
          <div>
            <span className="font-bold text-slate-900">{formatVnd(price)}</span>
            <span className="text-xs text-slate-400"> /buổi</span>
          </div>
          <div className="flex items-center gap-1.5">
            <WishlistButton tutorId={tutor.id} saved={saved} onChange={onWishlistChange} />
            <Link
              to={`/tutors/${tutor.id}`}
              state={{ tutor }}
              className="bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg px-3.5 py-2 transition-colors whitespace-nowrap"
            >
              Xem hồ sơ
            </Link>
            {onToggleCompare && (
              <button
                type="button"
                disabled={compareDisabled && !compareSelected}
                onClick={() => onToggleCompare(tutor)}
                aria-label={compareSelected ? "Bỏ khỏi so sánh CV" : "Thêm vào so sánh CV"}
                title={compareSelected ? "Đã thêm vào so sánh CV (bấm để bỏ)" : "Thêm vào so sánh CV"}
                className={`h-9 w-9 inline-flex items-center justify-center rounded-lg border transition-colors cursor-pointer shrink-0 disabled:opacity-45 disabled:cursor-not-allowed ${
                  compareSelected
                    ? "bg-brand-50 text-brand-700 border-brand-400"
                    : "bg-slate-50 text-slate-600 border-slate-200 hover:border-brand-300 hover:text-brand-700 hover:bg-brand-50/50"
                }`}
              >
                {compareSelected ? <Check size={16} /> : <Plus size={16} />}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}