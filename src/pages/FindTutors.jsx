import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Search,
  SlidersHorizontal,
  Sparkles,
  Scale,
  X,
  ShieldCheck,
  Siren,
  ArrowRight,
  Loader2,
  Award,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";
import TutorResultCard from "../components/TutorResultCard";
import StarfieldCanvas from "../components/StarfieldCanvas";
import { getSubjects, searchTutors } from "../api/tutorSearch";
import { compareTutorsCv } from "../api/ai";
import { wishlistApi } from "../api/wishlist";
import { isLoggedIn } from "../auth";
import { API_ORIGIN } from "../api/axiosClient";
import Pagination, { paginateItems } from "../components/ui/Pagination";
import { fileHref, formatVnd } from "../utils/format";
import LocationFields from "../components/LocationFields";
import { SkeletonTutorCard } from "../components/ui/Skeleton";
import EmptyState from "../components/ui/EmptyState";
import Button from "../components/ui/Button";

const EMPTY_FILTERS = {
  keyword: "",
  subjectId: "",
  city: "",
  district: "",
  teachingMode: "",
  educationLevel: "",
  gender: "",
  minPrice: "",
  maxPrice: "",
  minExperience: "",
  sortBy: "",
};

export default function FindTutors() {
  const [searchParams, setSearchParams] = useSearchParams();
  const [subjects, setSubjects] = useState([]);
  const [tutors, setTutors] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [savedIds, setSavedIds] = useState(() => new Set());

  // AI CV Comparison state (2 - 3 tutors)
  const [compareTutorsList, setCompareTutorsList] = useState([]);
  const [compareGoal, setCompareGoal] = useState("");
  const [comparing, setComparing] = useState(false);
  const [compareResult, setCompareResult] = useState(null);
  const [compareError, setCompareError] = useState("");

  const [filters, setFilters] = useState({
    keyword: searchParams.get("keyword") || "",
    subjectId: searchParams.get("subjectId") || "",
    city: searchParams.get("city") || "",
    district: searchParams.get("district") || "",
    teachingMode: searchParams.get("teachingMode") || "",
    educationLevel: searchParams.get("educationLevel") || "",
    gender: searchParams.get("gender") || "",
    minPrice: searchParams.get("minPrice") || "",
    maxPrice: searchParams.get("maxPrice") || "",
    minExperience: searchParams.get("minExperience") || "",
    sortBy: searchParams.get("sortBy") || "",
  });

  useEffect(() => {
    getSubjects()
      .then(setSubjects)
      .catch(() => setSubjects([]));
    if (isLoggedIn()) {
      wishlistApi
        .ids()
        .then((ids) => setSavedIds(new Set((ids || []).map(Number))))
        .catch(() => {});
    }
  }, []);

  useEffect(() => {
    const next = {
      keyword: searchParams.get("keyword") || "",
      subjectId: searchParams.get("subjectId") || "",
      city: searchParams.get("city") || "",
      district: searchParams.get("district") || "",
      teachingMode: searchParams.get("teachingMode") || "",
      educationLevel: searchParams.get("educationLevel") || "",
      gender: searchParams.get("gender") || "",
      minPrice: searchParams.get("minPrice") || "",
      maxPrice: searchParams.get("maxPrice") || "",
      minExperience: searchParams.get("minExperience") || "",
      sortBy: searchParams.get("sortBy") || "",
    };
    setFilters(next);
    loadTutors(next);
  }, [searchParams]);

  const loadTutors = async (current) => {
    setLoading(true);
    setError("");
    try {
      const params = { isPublishedOnly: true };
      if (current.keyword) params.keyword = current.keyword;
      if (current.subjectId) params.subjectId = Number(current.subjectId);
      if (current.city) params.city = current.city;
      if (current.district) params.district = current.district;
      if (current.teachingMode) params.teachingMode = current.teachingMode;
      if (current.educationLevel) params.educationLevel = current.educationLevel;
      if (current.gender) params.gender = current.gender;
      if (current.minPrice) params.minPrice = Number(current.minPrice);
      if (current.maxPrice) params.maxPrice = Number(current.maxPrice);
      if (current.minExperience) params.minExperience = Number(current.minExperience);
      if (current.sortBy) params.sortBy = current.sortBy;

      const result = await searchTutors(params);
      setTutors(result.items);
      setPage(1);
      setTotal(result.totalCount);
      if (result.message) setError(result.message);
    } catch {
      setTutors([]);
      setTotal(0);
    } finally {
      setLoading(false);
    }
  };

  const applyFilters = (e) => {
    e.preventDefault();
    const next = {};
    Object.entries(filters).forEach(([key, value]) => {
      if (value !== "" && value != null) next[key] = value;
    });
    setSearchParams(next);
  };

  const resetFilters = () => {
    setFilters({ ...EMPTY_FILTERS });
    setSearchParams({});
  };

  const update = (key) => (e) =>
    setFilters((prev) => ({ ...prev, [key]: e.target.value }));

  const toggleCompareTutor = (tutor) => {
    setCompareError("");
    setCompareTutorsList((prev) => {
      const exists = prev.some((x) => Number(x.id) === Number(tutor.id));
      if (exists) return prev.filter((x) => Number(x.id) !== Number(tutor.id));
      if (prev.length >= 3) {
        setCompareError("Bạn chỉ nên chọn tối đa 3 gia sư để AI so sánh trực quan nhất.");
        return prev;
      }
      return [...prev, tutor];
    });
  };

  const handleCompareCv = async (e) => {
    e?.preventDefault();
    if (compareTutorsList.length < 2) {
      setCompareError("Vui lòng chọn ít nhất 2 gia sư từ danh sách bên dưới để so sánh CV.");
      return;
    }
    setComparing(true);
    setCompareError("");
    try {
      const data = await compareTutorsCv(
        compareTutorsList.map((t) => Number(t.id)),
        compareGoal.trim()
      );
      setCompareResult(data);
    } catch (err) {
      setCompareError(err.response?.data?.message || "Không thể phân tích so sánh CV lúc này.");
    } finally {
      setComparing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-100/90 via-[#F1F5F9] to-slate-100/80">
      {/* HERO BANNER ĐỒNG BỘ TRANG CHỦ */}
      <section className="relative overflow-hidden">
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-85" starCount={85} shootingStars />
        <div className="absolute -right-20 -top-20 h-72 w-72 rounded-full bg-teal-300/15 blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-[1440px] mx-auto px-4 sm:px-8 pt-8 pb-16">
          <div className="grid lg:grid-cols-12 gap-6 items-center">
            <div className="lg:col-span-7">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10 text-teal-100 border border-white/20 backdrop-blur-md mb-3">
                <ShieldCheck size={13} className="text-emerald-300" />
                100% gia sư xác thực CCCD, bằng cấp &amp; bài test
              </span>
              <h1 className="text-2xl sm:text-3xl lg:text-4xl font-extrabold text-white tracking-tight">
                Tìm <span className="bg-gradient-to-r from-teal-200 to-emerald-200 bg-clip-text text-transparent">gia sư giỏi</span> phù hợp mục tiêu
              </h1>
              <p className="text-white/75 text-xs sm:text-sm mt-2 max-w-2xl">
                Lọc chi tiết theo môn học, cấp học, giới tính, khu vực, mức giá, kinh nghiệm và chọn nhiều gia sư để AI phân tích – so sánh CV khách quan.
              </p>
              <div className="flex flex-wrap items-center gap-2 mt-4">
                <span className="text-[11px] font-semibold text-white/60">Môn phổ biến:</span>
                {["Toán", "Tiếng Anh", "Vật Lý", "Hóa Học", "Ngữ Văn", "Tin Học"].map((subjectTag) => (
                  <button
                    key={subjectTag}
                    type="button"
                    onClick={() => {
                      const next = { ...filters, keyword: subjectTag };
                      setFilters(next);
                      loadTutors(next);
                    }}
                    className="px-3 py-1 rounded-full text-xs font-semibold bg-white/10 hover:bg-teal-400 hover:text-slate-950 text-teal-100 border border-white/15 transition cursor-pointer"
                  >
                    {subjectTag}
                  </button>
                ))}
              </div>
            </div>

            {/* BANNER CHẨN ĐOÁN AI TRÊN HERO */}
            <div className="lg:col-span-5">
              <div className="rounded-3xl bg-white/10 backdrop-blur-xl border border-white/20 p-4 sm:p-5 text-white shadow-2xl flex items-center gap-4">
                <img
                  src="/images/hero-tutor-student.jpg"
                  alt="Chẩn đoán năng lực cùng gia sư AI"
                  className="hidden sm:block h-24 w-24 rounded-2xl object-cover border border-white/20 shrink-0"
                />
                <div className="min-w-0 flex-1 space-y-1.5">
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-400/20 text-[10px] font-bold text-amber-200 border border-amber-300/30">
                    <Sparkles size={11} /> Chẩn đoán với Gemini AI
                  </span>
                  <h2 className="text-sm sm:text-base font-bold text-white leading-snug">
                    Chưa biết con hổng kiến thức ở phần nào?
                  </h2>
                  <p className="text-[11px] text-white/75 line-clamp-2">
                    Tải ảnh bài tập để AI tìm lỗ hổng và gợi ý Top 3 Gia sư đạt điểm cao nhất chuyên đề đó.
                  </p>
                  <Link
                    to="/ai-diagnosis"
                    className="inline-flex items-center gap-1.5 mt-1 px-4 py-2 bg-gradient-to-r from-amber-400 to-amber-500 hover:from-amber-300 hover:to-amber-400 text-slate-950 font-extrabold text-xs rounded-xl shadow-lg shadow-amber-500/20 transition"
                  >
                    Chẩn đoán qua ảnh ngay <ArrowRight size={13} />
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <main className="relative z-20 max-w-[1440px] mx-auto px-4 sm:px-8 -mt-8 pb-16 grid grid-cols-1 lg:grid-cols-[290px_1fr] gap-6 items-start">
        {/* ASIDE BỘ LỌC CỔ ĐIỂN */}
        <aside className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
          <div className="bg-white rounded-3xl border border-slate-200/90 p-5 shadow-lg shadow-slate-200/50">
            <div className="flex items-center justify-between mb-4">
              <div className="flex items-center gap-2">
                <SlidersHorizontal size={16} className="text-brand-600" />
                <h2 className="font-bold text-slate-900 text-sm">Bộ lọc gia sư</h2>
              </div>
              <button
                type="button"
                onClick={resetFilters}
                className="text-[11px] font-semibold text-slate-400 hover:text-brand-600 cursor-pointer"
              >
                Đặt lại
              </button>
            </div>

          <form onSubmit={applyFilters} className="space-y-3.5">
            <label className="block text-xs font-semibold text-slate-700">
              Từ khóa
              <div className="relative mt-1">
                <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  value={filters.keyword}
                  onChange={update("keyword")}
                  placeholder="Tên, môn, trường..."
                  className="w-full rounded-xl border border-slate-200 pl-9 pr-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </div>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Môn học
              <select
                value={filters.subjectId}
                onChange={update("subjectId")}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 bg-white"
              >
                <option value="">Tất cả môn học</option>
                {subjects.map((s) => (
                  <option key={s.subjectId} value={s.subjectId}>
                    {s.subjectName}
                    {s.educationLevel ? ` (${s.educationLevel === "Primary" ? "Tiểu học" : s.educationLevel === "Secondary" ? "THCS" : s.educationLevel === "HighSchool" ? "THPT" : s.educationLevel})` : ""}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Cấp học
              <select
                value={filters.educationLevel}
                onChange={update("educationLevel")}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 bg-white"
              >
                <option value="">Tất cả cấp học</option>
                <option value="Primary">Tiểu học</option>
                <option value="Secondary">THCS (Cấp 2)</option>
                <option value="HighSchool">THPT (Cấp 3)</option>
                <option value="University">Đại học</option>
              </select>
            </label>

            <div className="border-t border-slate-100 pt-3">
              <span className="block text-xs font-semibold text-slate-700 mb-1">Khu vực dạy</span>
              <LocationFields
                city={filters.city}
                district={filters.district}
                onChange={({ city, district }) => setFilters((p) => ({ ...p, city, district }))}
              />
            </div>

            <label className="block text-xs font-semibold text-slate-700">
              Giới tính gia sư
              <select
                value={filters.gender}
                onChange={update("gender")}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 bg-white"
              >
                <option value="">Tất cả giới tính</option>
                <option value="Male">Nam</option>
                <option value="Female">Nữ</option>
              </select>
            </label>

            <label className="block text-xs font-semibold text-slate-700">
              Hình thức dạy
              <select
                value={filters.teachingMode}
                onChange={update("teachingMode")}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 bg-white"
              >
                <option value="">Tất cả</option>
                <option value="Online">Online</option>
                <option value="Offline">Offline</option>
                <option value="Both">Cả Online &amp; Offline</option>
              </select>
            </label>

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                Giá từ (₫)
                <input
                  type="number"
                  min="0"
                  step="50000"
                  value={filters.minPrice}
                  onChange={update("minPrice")}
                  placeholder="0"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-mono"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Giá đến (₫)
                <input
                  type="number"
                  min="0"
                  step="50000"
                  value={filters.maxPrice}
                  onChange={update("maxPrice")}
                  placeholder="500000"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 font-mono"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block text-xs font-semibold text-slate-700">
                Kinh nghiệm tối thiểu
                <input
                  type="number"
                  min="0"
                  max="40"
                  value={filters.minExperience}
                  onChange={update("minExperience")}
                  placeholder="VD: 2 năm"
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2.5 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
                />
              </label>
              <label className="block text-xs font-semibold text-slate-700">
                Sắp xếp
                <select
                  value={filters.sortBy}
                  onChange={update("sortBy")}
                  className="mt-1 w-full rounded-xl border border-slate-200 px-2 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 bg-white"
                >
                  <option value="">Đánh giá cao</option>
                  <option value="price_asc">Giá tăng dần</option>
                  <option value="price_desc">Giá giảm dần</option>
                  <option value="experience">Kinh nghiệm cao</option>
                </select>
              </label>
            </div>

            <Button type="submit" className="w-full text-xs py-2.5 rounded-xl cursor-pointer">
              Áp dụng bộ lọc
            </Button>
          </form>
          </div>

          {/* Card hỗ trợ nhanh lấp khoảng trống dưới bộ lọc */}
          <div className="rounded-3xl bg-hero text-white p-5 shadow-lg relative overflow-hidden">
            <div className="relative z-10 space-y-2.5">
              <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-rose-200 bg-rose-500/25 border border-rose-300/30 px-2.5 py-1 rounded-full">
                <Siren size={12} /> Cứu viện bài tập 15 phút
              </span>
              <p className="text-sm font-bold leading-snug">Cần giải đáp gấp ngay lúc này?</p>
              <p className="text-xs text-white/75 leading-relaxed">
                Gửi ảnh đề bài để kết nối gia sư online nhận đơn trong vài phút.
              </p>
              <Link
                to="/sos"
                className="inline-flex items-center gap-1.5 text-xs font-bold text-teal-200 hover:text-white pt-1"
              >
                Mở SOS ngay <ArrowRight size={13} />
              </Link>
            </div>
          </div>
        </aside>

        {/* PHẦN NỘI DUNG CHÍNH */}
        <section className="space-y-5">

          {/* KHUNG AI PHÂN TÍCH & SO SÁNH CV GIA SƯ */}
          <div className="bg-white rounded-3xl p-5 border border-slate-200/90 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <Scale size={16} className="text-brand-600" />
                  AI Phân tích CV &amp; So sánh Gia sư theo nhiều tiêu chí
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Chọn 2–3 gia sư trực tiếp trên thanh này hoặc bấm dấu + sau nút Xem hồ sơ để AI đối chiếu học vấn, kinh nghiệm, chứng chỉ và học phí.
                </p>
              </div>
              {compareTutorsList.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setCompareTutorsList([]);
                    setCompareResult(null);
                    setCompareError("");
                  }}
                  className="text-xs font-semibold text-slate-500 hover:text-red-600 cursor-pointer"
                >
                  Bỏ chọn tất cả ({compareTutorsList.length})
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value=""
                disabled={compareTutorsList.length >= 3 || tutors.length === 0}
                onChange={(e) => {
                  const pickedId = Number(e.target.value);
                  const found = tutors.find((t) => Number(t.id) === pickedId);
                  if (found) toggleCompareTutor(found);
                }}
                aria-label="Chọn gia sư thêm vào so sánh CV"
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-slate-50 text-xs font-medium text-slate-700 focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500 disabled:opacity-50 cursor-pointer"
              >
                <option value="">
                  {compareTutorsList.length >= 3
                    ? "Đã chọn đủ tối đa 3 gia sư"
                    : `+ Chọn gia sư để so sánh (${compareTutorsList.length}/3)...`}
                </option>
                {tutors
                  .filter((t) => !compareTutorsList.some((x) => Number(x.id) === Number(t.id)))
                  .map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name} • {formatVnd(t.price)}/buổi
                    </option>
                  ))}
              </select>

              {compareTutorsList.map((t) => (
                <span
                  key={t.id}
                  className="inline-flex items-center gap-2 rounded-xl border border-brand-200 bg-brand-50 px-3 py-1.5 text-xs font-semibold text-brand-800"
                >
                  <img src={t.photoUrl} alt="" className="h-5 w-5 rounded-full object-cover" />
                  {t.name}
                  <button
                    type="button"
                    onClick={() => toggleCompareTutor(t)}
                    className="text-brand-600 hover:text-red-600 cursor-pointer"
                    aria-label={`Bỏ chọn ${t.name}`}
                  >
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>

            <form onSubmit={handleCompareCv} className="flex flex-col sm:flex-row gap-2">
              <input
                type="text"
                value={compareGoal}
                onChange={(e) => setCompareGoal(e.target.value)}
                placeholder="Mục tiêu học tập (tùy chọn): VD: Ôn thi ĐH Toán 12, cần gia sư nhiều kinh nghiệm luyện đề..."
                className="flex-1 px-4 py-2.5 rounded-2xl border border-slate-200 text-xs sm:text-sm focus:outline-none focus:ring-2 focus:ring-brand-500/20 focus:border-brand-500"
              />
              <button
                type="submit"
                disabled={comparing || compareTutorsList.length < 2}
                className="px-5 py-2.5 bg-brand-600 hover:bg-brand-700 disabled:opacity-50 disabled:cursor-not-allowed text-white font-bold text-xs sm:text-sm rounded-2xl shadow-sm transition flex items-center justify-center gap-1.5 cursor-pointer shrink-0"
              >
                {comparing ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    Đang phân tích CV...
                  </>
                ) : (
                  <>
                    <Sparkles size={15} />
                    So sánh CV ({compareTutorsList.length}/3)
                  </>
                )}
              </button>
            </form>

            {compareError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
                {compareError}
              </p>
            )}
          </div>

          {/* HEADER DANH SÁCH GIA SƯ */}
          <div className="flex items-end justify-between">
            <div>
              <h2 className="text-xl font-bold text-slate-900">Danh sách gia sư</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {loading ? "Đang tải dữ liệu..." : `${total} gia sư phù hợp`}
              </p>
            </div>
          </div>

          {error && (
            <div role="alert" className="p-4 rounded-2xl border border-red-200 bg-red-50 text-xs text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, i) => (
                <SkeletonTutorCard key={i} />
              ))}
            </div>
          ) : tutors.length === 0 ? (
            <div className="bg-white rounded-3xl border border-slate-200/90 p-8 text-center space-y-3">
              <EmptyState
                title="Không tìm thấy gia sư phù hợp"
                description="Thử thay đổi từ khóa, giới tính, môn học hoặc nới lỏng bộ lọc giá và khu vực."
                action={{
                  label: "Xóa bộ lọc",
                  onClick: resetFilters,
                }}
              />
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-5">
                {paginateItems(tutors, page, 9).items.map((tutor) => (
                <div key={tutor.id} className="relative">
                  <TutorResultCard
                    tutor={tutor}
                    saved={savedIds.has(Number(tutor.id))}
                    compareSelected={compareTutorsList.some((x) => Number(x.id) === Number(tutor.id))}
                    compareDisabled={compareTutorsList.length >= 3}
                    onToggleCompare={toggleCompareTutor}
                    onWishlistChange={(next) => {
                      setSavedIds((prev) => {
                        const copy = new Set(prev);
                        if (next) copy.add(Number(tutor.id));
                        else copy.delete(Number(tutor.id));
                        return copy;
                      });
                    }}
                  />
                </div>
              ))}
              </div>
              <Pagination
                page={page}
                totalItems={tutors.length}
                pageSize={9}
                onPageChange={(p) => {
                  setPage(p);
                  window.scrollTo({ top: 0, behavior: "smooth" });
                }}
                itemLabel="gia sư"
              />
            </>
          )}
        </section>
      </main>

      {/* MODAL KẾT QUẢ AI PHÂN TÍCH & SO SÁNH CV */}
      {compareResult && (
        <div className="fixed inset-0 z-[130] flex items-center justify-center p-4 bg-slate-900/55 backdrop-blur-xs">
          <div className="bg-white rounded-3xl max-w-5xl w-full max-h-[90vh] overflow-y-auto shadow-2xl border border-slate-200">
            <div className="sticky top-0 z-10 bg-white/95 backdrop-blur-sm border-b border-slate-100 px-6 py-4 flex items-center justify-between gap-4">
              <div>
                <div className="flex items-center gap-2">
                  <Sparkles size={18} className="text-brand-600" />
                  <h3 className="text-lg font-bold text-slate-900">
                    Bảng phân tích &amp; so sánh CV gia sư
                  </h3>
                  <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-brand-50 text-brand-700 border border-brand-200">
                    {compareResult.usedAi ? "Gemini AI" : "Đánh giá đa tiêu chí"}
                  </span>
                </div>
                {compareResult.studentGoal && (
                  <p className="text-xs text-slate-500 mt-0.5">Mục tiêu: {compareResult.studentGoal}</p>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCompareResult(null)}
                className="h-9 w-9 rounded-xl border border-slate-200 flex items-center justify-center text-slate-500 hover:text-slate-800 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div className="rounded-2xl bg-gradient-to-r from-brand-50 to-emerald-50 border border-brand-200 p-4 space-y-2">
                <p className="text-xs font-bold uppercase tracking-wide text-brand-800 flex items-center gap-1.5">
                  <Award size={15} /> Nhận định tổng quan
                </p>
                <p className="text-sm text-slate-800 leading-relaxed">{compareResult.overallVerdict}</p>
                {compareResult.comparisonHighlights?.length > 0 && (
                  <ul className="grid sm:grid-cols-3 gap-2 pt-1">
                    {compareResult.comparisonHighlights.map((hl, idx) => (
                      <li key={idx} className="rounded-xl bg-white/90 border border-brand-100 px-3 py-2 text-xs text-slate-700">
                        {hl}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="overflow-x-auto rounded-2xl border border-slate-200">
                <table className="w-full text-left border-collapse text-xs sm:text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200">
                    <tr>
                      <th className="p-3.5 font-semibold text-slate-600 min-w-[150px]">Tiêu chí CV</th>
                      {(compareResult.tutors || []).map((t) => {
                        const isRecommended = t.tutorId === compareResult.recommendedTutorId;
                        return (
                          <th key={t.tutorId} className="p-3.5 min-w-[220px] align-top">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <p className="font-bold text-slate-900">{t.fullName}</p>
                                <p className="text-[11px] font-normal text-slate-500">
                                  Điểm tổng: <strong className="text-brand-700">{t.overallScore}/100</strong>
                                </p>
                              </div>
                              {isRecommended && (
                                <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                  Đề xuất #1
                                </span>
                              )}
                            </div>
                          </th>
                        );
                      })}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Học vấn &amp; Chuyên ngành</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top">
                          <p className="font-medium text-slate-800">{t.university || "Chưa cập nhật"}</p>
                          <p className="text-xs text-slate-500">{t.major || "—"}</p>
                          <p className="text-[11px] font-semibold text-brand-700 mt-1">
                            Điểm học vấn: {t.criteriaScores?.educationScore ?? 0}/100
                          </p>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Kinh nghiệm &amp; Thực tế</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top">
                          <p className="font-medium text-slate-800">{t.yearsOfExperience} năm kinh nghiệm</p>
                          <p className="text-xs text-slate-500">{t.completedLessons} buổi dạy hoàn thành</p>
                          <p className="text-[11px] font-semibold text-brand-700 mt-1">
                            Điểm kinh nghiệm: {t.criteriaScores?.experienceScore ?? 0}/100
                          </p>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Chứng chỉ &amp; Kiểm tra</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top space-y-1">
                          <p className="text-xs text-slate-700">
                            {t.certificates?.length > 0 ? t.certificates.join(", ") : "Chưa đính kèm chứng chỉ"}
                          </p>
                          <p className="text-xs text-slate-500">
                            Test đạt: {t.passedTests?.length > 0 ? t.passedTests.join(" · ") : "Chưa có"}
                          </p>
                          <p className="text-[11px] font-semibold text-brand-700">
                            Điểm năng lực: {t.criteriaScores?.certificateAndTestScore ?? 0}/100
                          </p>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Đánh giá &amp; Học phí</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top">
                          <p className="font-semibold text-slate-900">{formatVnd(t.hourlyRate)}/buổi</p>
                          <p className="text-xs text-slate-500">
                            {Number(t.averageRating || 0).toFixed(1)}★ ({t.totalReviews} đánh giá)
                          </p>
                          <p className="text-[11px] font-semibold text-brand-700 mt-1">
                            Giá trị / Chi phí: {t.criteriaScores?.priceValueScore ?? 0}/100
                          </p>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Điểm mạnh</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top">
                          <ul className="space-y-1">
                            {(t.strengths || []).map((s, idx) => (
                              <li key={idx} className="flex items-start gap-1.5 text-xs text-emerald-800">
                                <CheckCircle2 size={13} className="shrink-0 mt-0.5 text-emerald-600" />
                                <span>{s}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Điểm cần lưu ý</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top">
                          <ul className="space-y-1">
                            {(t.weaknesses || []).map((w, idx) => (
                              <li key={idx} className="flex items-start gap-1.5 text-xs text-amber-800">
                                <AlertCircle size={13} className="shrink-0 mt-0.5 text-amber-600" />
                                <span>{w}</span>
                              </li>
                            ))}
                          </ul>
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-3.5 font-semibold text-slate-600">Phù hợp nhất với</td>
                      {(compareResult.tutors || []).map((t) => (
                        <td key={t.tutorId} className="p-3.5 align-top space-y-2">
                          <p className="text-xs font-medium text-slate-800">{t.bestFor}</p>
                          <Link
                            to={`/tutors/${t.tutorId}`}
                            className="inline-flex items-center gap-1 rounded-xl bg-brand-600 hover:bg-brand-700 px-3 py-1.5 text-xs font-semibold text-white"
                          >
                            Xem lịch &amp; đăng ký <ArrowRight size={12} />
                          </Link>
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
