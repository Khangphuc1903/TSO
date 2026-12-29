import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Search,
  Users,
  GraduationCap,
  ShieldCheck,
  Award,
  ShieldAlert,
  ArrowRight,
  Star,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  Globe,
  MessageCircle,
  Heart,
  Play,
  Lock,
  Siren,
  Sparkles
} from "lucide-react";
import Footer from "../components/Footer";
import StarfieldCanvas from "../components/StarfieldCanvas";
import { getUser } from "../auth";
import Button from "../components/ui/Button";
import { SkeletonTutorCard } from "../components/ui/Skeleton";
import { getDefaultTutors } from "../api/tutorSearch";
import { getPublicHome } from "../api/admin";
import { formatVnd } from "../utils/format";

export default function Home() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState("tutors");
  const [query, setQuery] = useState("");
  const [level, setLevel] = useState("");
  const [featured, setFeatured] = useState([]);
  const [loadingTutors, setLoadingTutors] = useState(true);
  const [homeStats, setHomeStats] = useState(null);
  const [phrase, setPhrase] = useState(0);
  const [heroIndex, setHeroIndex] = useState(0);
  const [sosIndex, setSosIndex] = useState(0);
  const [groupAiIndex, setGroupAiIndex] = useState(0);
  const [heroPaused, setHeroPaused] = useState(false);
  const phrases = [
    "Gia sư đã xác thực CCCD",
    "Nhóm học cùng cấp",
    "Cứu viện bài tập 15 phút",
  ];

  const mainSlides = useMemo(() => {
    const base = [
      {
        key: "one-on-one-home",
        image: "/images/hero-tutor-student.jpg",
        imgPos: "object-center",
        alt: "Gia sư hướng dẫn học sinh học 1 kèm 1",
        to: "/tutors",
        badge: "1 kèm 1 tận tâm",
        badgeTone: "bg-slate-950/65 text-amber-300 border-white/15",
        chipTone: "bg-emerald-500/30 text-emerald-200 border-emerald-300/30",
        pill: "Tìm gia sư",
        title: "Kèm cặp 1-kèm-1 hiệu quả",
        subtitle: "Gia sư xác thực CCCD · Học tại nhà hoặc online",
      },
      {
        key: "one-on-one-board",
        image: "/images/hero-teacher-board.jpg",
        imgPos: "object-top",
        alt: "Gia sư giảng bài tận tâm trước bảng lớp",
        to: "/tutors",
        badge: "Chuẩn sư phạm",
        badgeTone: "bg-slate-950/65 text-teal-200 border-white/15",
        chipTone: "bg-emerald-500/30 text-emerald-200 border-emerald-300/30",
        pill: "Tìm gia sư",
        title: "Gia sư giỏi giàu kinh nghiệm",
        subtitle: "Vượt qua bài kiểm tra chuyên môn & sư phạm TSG",
      },
      {
        key: "one-on-one-math",
        image: "/images/hero-classroom-math.jpg",
        imgPos: "object-top",
        alt: "Thầy giáo và học sinh học Toán tương tác",
        to: "/tutors",
        badge: "Mọi cấp học",
        badgeTone: "bg-slate-950/65 text-sky-200 border-white/15",
        chipTone: "bg-emerald-500/30 text-emerald-200 border-emerald-300/30",
        pill: "Tiểu học · THCS · THPT",
        title: "Lấy lại gốc & Bứt phá điểm số",
        subtitle: "Toán, Lý, Hóa, Tiếng Anh, Văn kèm sát lộ trình",
      },
      {
        key: "one-on-one-chalk",
        image: "/images/hero-chalkboard-tutor.webp",
        imgPos: "object-top",
        alt: "Cô giáo TSG hướng dẫn kiến thức chi tiết",
        to: "/tutors",
        badge: "Xác thực 100%",
        badgeTone: "bg-slate-950/65 text-emerald-200 border-white/15",
        chipTone: "bg-emerald-500/30 text-emerald-200 border-emerald-300/30",
        pill: "Gia sư uy tín",
        title: "Minh bạch học phí ký quỹ",
        subtitle: "Thanh toán an toàn PayOS – hoàn tiền theo chính sách",
      },
    ];

    const usedInOtherSlots = new Set([
      "minh-hoang.jpg",
      "nhat-nam.jpg",
      "quynh-chi.jpg",
      "ngoc-mai.webp",
      "phuong-thao.jpg",
      "lan-anh.jpg",
      "gia-minh.jpg",
      "hoang-long.jpg",
    ]);

    const extraTutors = featured
      .filter((t) => {
        if (!t?.photoUrl) return false;
        const file = String(t.photoUrl).split("/").pop()?.split("?")[0]?.toLowerCase() || "";
        return !usedInOtherSlots.has(file);
      })
      .slice(0, 2)
      .map((t, idx) => ({
        key: `tutor-${t.id || idx}`,
        image: t.photoUrl,
        imgPos: "object-top",
        alt: `Gia sư ${t.name}`,
        to: t.id ? `/tutors/${t.id}` : "/tutors",
        badge: `${Number(t.rating || 5).toFixed(1)}★ Nổi bật`,
        badgeTone: "bg-slate-950/70 text-amber-300 border-white/20",
        chipTone: "bg-amber-500/30 text-amber-200 border-amber-300/35",
        pill: "Gia sư nổi bật",
        title: t.name,
        subtitle: t.tags?.length ? t.tags.slice(0, 3).join(" · ") : t.university || "Gia sư đã xác thực",
        state: { tutor: t },
      }));

    return [...base, ...extraTutors];
  }, [featured]);

  const sosSlides = useMemo(
    () => [
      {
        key: "sos-online",
        image: "/images/hero-online-student.jpg",
        imgPos: "object-center",
        alt: "Học sinh học trực tuyến gọi SOS giải bài tập",
        to: "/sos",
        chipTone: "bg-rose-500/35 text-rose-200 border-rose-300/35",
        pill: "SOS 15 phút",
        title: "Chụp đề, gọi SOS ngay",
      },
      {
        key: "sos-notes",
        image: "/images/hero-student-notes.jpg",
        imgPos: "object-top",
        alt: "Học sinh ôn tập và giải bài khó",
        to: "/sos",
        chipTone: "bg-rose-500/35 text-rose-200 border-rose-300/35",
        pill: "SOS tức thì",
        title: "Kẹt bài khó? Có gia sư trực",
      },
      {
        key: "sos-board",
        image: "/images/hero-board-student.jpg",
        imgPos: "object-top",
        alt: "Trao đổi nhanh lời giải bài tập",
        to: "/sos",
        chipTone: "bg-rose-500/35 text-rose-200 border-rose-300/35",
        pill: "Chat & Audio 15p",
        title: "Giải đáp trực tiếp 1-1",
      },
    ],
    []
  );

  const groupAiSlides = useMemo(
    () => [
      {
        key: "group-study",
        image: "/images/hero-study-group.jpg",
        imgPos: "object-center",
        alt: "Nhóm học sinh học cùng gia sư mentor",
        to: "/study-groups",
        chipTone: "bg-teal-500/30 text-teal-200 border-teal-300/35",
        icon: "group",
        pill: "Nhóm cùng cấp",
        title: "Học nhóm có Mentor",
      },
      {
        key: "group-english",
        image: "/images/hero-classroom-english.jpg",
        imgPos: "object-top",
        alt: "Thảo luận Tiếng Anh và bài tập nhóm cùng bạn",
        to: "/study-groups",
        chipTone: "bg-teal-500/30 text-teal-200 border-teal-300/35",
        icon: "group",
        pill: "Cộng đồng học tập",
        title: "Hỏi bài & Chat nhóm free",
      },
      {
        key: "ai-primary",
        image: "/images/hero-primary-tutor.jpg",
        imgPos: "object-top",
        alt: "Chẩn đoán năng lực và lộ trình học tập AI",
        to: "/ai-diagnosis",
        chipTone: "bg-sky-500/30 text-sky-200 border-sky-300/35",
        icon: "ai",
        pill: "Chẩn đoán AI",
        title: "Tìm lỗ hổng kiến thức",
      },
      {
        key: "ai-mentor",
        image: "/images/hero-mentor-suit.jpg",
        imgPos: "object-top",
        alt: "AI gợi ý gia sư phù hợp trình độ",
        to: "/ai-diagnosis",
        chipTone: "bg-sky-500/30 text-sky-200 border-sky-300/35",
        icon: "ai",
        pill: "Lộ trình AI",
        title: "Gợi ý gia sư chuẩn gu",
      },
    ],
    []
  );

  useEffect(() => {
    if (heroPaused) return undefined;
    const t1 = setInterval(() => setHeroIndex((i) => (i + 1) % mainSlides.length), 3800);
    const t2 = setInterval(() => setSosIndex((i) => (i + 1) % sosSlides.length), 4400);
    const t3 = setInterval(() => setGroupAiIndex((i) => (i + 1) % groupAiSlides.length), 5000);
    return () => {
      clearInterval(t1);
      clearInterval(t2);
      clearInterval(t3);
    };
  }, [heroPaused, mainSlides.length, sosSlides.length, groupAiSlides.length]);

  useEffect(() => {
    const timer = setInterval(() => setPhrase((p) => (p + 1) % phrases.length), 3200);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setLoadingTutors(true);
    getDefaultTutors()
      .then((items) => {
        if (items.length) setFeatured(items.slice(0, 8));
      })
      .catch(() => {})
      .finally(() => setLoadingTutors(false));
    getPublicHome().then(setHomeStats).catch(() => {});
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    const params = new URLSearchParams();
    if (query.trim()) params.set("keyword", query.trim());
    if (activeTab === "tutors") {
      if (level) params.set("educationLevel", level);
      navigate(`/tutors${params.toString() ? `?${params}` : ""}`);
      return;
    }
    navigate(`/study-groups${params.toString() ? `?${params}` : ""}`);
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#F8FAFC] via-white to-[#F8FAFC]">

      {/* ═══════════════════ HERO ═══════════════════ */}
      <section className="relative overflow-hidden">
        {/* Background + Animated Starfield */}
        <div className="absolute inset-0 bg-hero" />
        <StarfieldCanvas className="absolute inset-0 w-full h-full" starCount={135} shootingStars />
        <div className="absolute -right-24 -top-24 h-80 w-80 rounded-full bg-teal-300/15 blur-3xl pointer-events-none animate-drift" />
        <div className="absolute bottom-0 left-10 h-72 w-72 rounded-full bg-sky-400/15 blur-3xl pointer-events-none animate-drift-slow" />

        <div className="relative z-10 max-w-7xl mx-auto px-6 pt-12 sm:pt-16 lg:pt-20 pb-28 sm:pb-32 lg:pb-36">
          <div className="grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            {/* Left content */}
            <div className="lg:col-span-6">
              {/* Badge */}
              <div className="flex flex-wrap items-center gap-2.5 mb-6 animate-fade-up">
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold bg-white/10 text-teal-100 border border-white/20 backdrop-blur-md">
                  <span className="h-2 w-2 rounded-full bg-teal-300 animate-pulse" />
                  100% gia sư xác thực CCCD, bằng cấp và bài test
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold bg-emerald-400/15 text-emerald-200 border border-emerald-300/25 backdrop-blur-md">
                  <ShieldCheck size={13} className="text-emerald-300" />
                  Xác thực 100%
                </span>
              </div>

              {/* Headline */}
              <h1 className="text-4xl sm:text-5xl lg:text-[50px] font-extrabold text-white tracking-tight leading-[1.15] animate-fade-up" style={{ animationDelay: "80ms" }}>
                Kết nối đúng <span className="bg-gradient-to-r from-teal-200 to-emerald-200 bg-clip-text text-transparent">gia sư giỏi</span>
                <br />
                và nhóm học cùng cấp
              </h1>
              <p key={phrase} className="mt-4 text-lg sm:text-xl font-semibold text-teal-100 animate-phrase">
                {phrases[phrase]}
              </p>

              <p className="text-sm sm:text-base lg:text-lg text-white/75 mt-4 max-w-xl leading-relaxed animate-fade-up" style={{ animationDelay: "160ms" }}>
                Kết nối gia sư đã xác thực CCCD với học viên trên toàn quốc. Thanh toán ký quỹ PayOS – hoàn tiền theo chính sách hủy.
              </p>

              {/* Stats row */}
              <div className="flex flex-wrap gap-8 mt-8 pt-6 border-t border-white/15 animate-fade-up" style={{ animationDelay: "240ms" }}>
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-white">{homeStats?.tutorCount ?? "—"}</p>
                  <p className="text-[11px] text-white/60 font-medium mt-0.5">Gia sư đang mở lớp</p>
                </div>
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-white">{homeStats?.studentCount ?? "—"}</p>
                  <p className="text-[11px] text-white/60 font-medium mt-0.5">Học viên</p>
                </div>
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-white">
                    {homeStats?.averageRating ? Number(homeStats.averageRating).toFixed(1) : "—"}
                    <span className="text-lg text-amber-300">★</span>
                  </p>
                  <p className="text-[11px] text-white/60 font-medium mt-0.5">Đánh giá trung bình</p>
                </div>
                <div>
                  <p className="text-2xl sm:text-3xl font-black text-emerald-300">{homeStats?.reviewCount ?? 0}</p>
                  <p className="text-[11px] text-white/60 font-medium mt-0.5">Lượt đánh giá</p>
                </div>
              </div>
            </div>

            {/* Right visual bento: Dynamic rotating Tutors & Features */}
            <div
              className="lg:col-span-6 animate-fade-up"
              style={{ animationDelay: "180ms" }}
              onMouseEnter={() => setHeroPaused(true)}
              onMouseLeave={() => setHeroPaused(false)}
            >
              {(() => {
                const activeSlide = mainSlides[heroIndex % mainSlides.length];
                const sosItem = sosSlides[sosIndex % sosSlides.length];
                const groupAiItem = groupAiSlides[groupAiIndex % groupAiSlides.length];
                return (
                  <div className="relative space-y-4">
                    {/* Main Spotlight Card (Clickable, controls hidden until hover) */}
                    <Link
                      to={activeSlide.to}
                      state={activeSlide.state}
                      className="group relative block h-60 sm:h-68 rounded-3xl overflow-hidden border border-white/20 hover:border-teal-300/60 ring-1 ring-white/10 shadow-2xl shadow-slate-950/60 bg-slate-900 transition-all"
                    >
                      <img
                        key={activeSlide.key}
                        src={activeSlide.image}
                        alt={activeSlide.alt}
                        className={`w-full h-full object-cover ${activeSlide.imgPos || "object-center"} animate-ken-burns group-hover:scale-105 transition-transform duration-700`}
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/20 to-slate-950/10" />

                      {/* Invisible by default ("tàng hình"), softly shown only on hover */}
                      <div className="absolute top-3.5 left-4 right-4 flex items-center justify-between gap-2">
                        <div className="opacity-0 pointer-events-none group-hover:opacity-100 group-hover:pointer-events-auto transition-opacity duration-300 flex items-center gap-1.5 bg-slate-950/45 backdrop-blur-md px-2 py-1 rounded-full border border-white/15">
                          <button
                            type="button"
                            aria-label="Ảnh trước"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setHeroIndex((i) => (i - 1 + mainSlides.length) % mainSlides.length);
                            }}
                            className="text-white/80 hover:text-white cursor-pointer"
                          >
                            <ChevronLeft size={14} />
                          </button>
                          <div className="flex items-center gap-1">
                            {mainSlides.map((s, i) => (
                              <button
                                key={s.key}
                                type="button"
                                aria-label={`Xem ${s.title}`}
                                onClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setHeroIndex(i);
                                }}
                                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                                  i === heroIndex % mainSlides.length ? "w-4 bg-teal-300" : "w-1.5 bg-white/40 hover:bg-white/70"
                                }`}
                              />
                            ))}
                          </div>
                          <button
                            type="button"
                            aria-label="Ảnh tiếp theo"
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setHeroIndex((i) => (i + 1) % mainSlides.length);
                            }}
                            className="text-white/80 hover:text-white cursor-pointer"
                          >
                            <ChevronRight size={14} />
                          </button>
                        </div>

                        <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border backdrop-blur-md ${activeSlide.badgeTone}`}>
                          <Star size={12} className="fill-current" />
                          {activeSlide.badge}
                        </span>
                      </div>

                      {/* Bottom title & CTA */}
                      <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3">
                        <div className="min-w-0">
                          <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2.5 py-0.5 rounded-full border backdrop-blur-sm mb-1.5 ${activeSlide.chipTone}`}>
                            <BadgeCheck size={11} />
                            {activeSlide.pill}
                          </span>
                          <p className="text-base sm:text-lg font-extrabold text-white truncate">{activeSlide.title}</p>
                          <p className="text-xs text-teal-100/90 truncate">{activeSlide.subtitle}</p>
                        </div>
                        <span className="shrink-0 inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-white/95 group-hover:bg-teal-300 text-slate-900 text-xs font-bold shadow-lg transition-colors">
                          Mở ngay
                          <ArrowRight size={13} className="group-hover:translate-x-0.5 transition-transform" />
                        </span>
                      </div>
                    </Link>

                    {/* Bottom duo rotating feature cards (Distinct galleries, zero duplicate images) */}
                    <div className="grid grid-cols-2 gap-4">
                      {[
                        { item: sosItem, kind: "sos" },
                        { item: groupAiItem, kind: "groupAi" },
                      ].map(({ item, kind }) => (
                        <Link
                          key={kind}
                          to={item.to}
                          className="group relative block h-40 sm:h-44 rounded-2xl overflow-hidden border border-white/20 hover:border-teal-300/60 ring-1 ring-white/10 shadow-xl shadow-slate-950/50 bg-slate-900 transition-all"
                        >
                          <img
                            key={item.key}
                            src={item.image}
                            alt={item.alt}
                            className={`w-full h-full object-cover ${item.imgPos || "object-center"} animate-ken-burns group-hover:scale-105 transition-transform duration-700`}
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/15 to-transparent" />
                          <span className="opacity-0 group-hover:opacity-100 absolute top-2.5 right-2.5 inline-flex items-center gap-1 rounded-full bg-teal-400 px-2.5 py-0.5 text-[10px] font-bold text-slate-950 shadow transition-opacity duration-300">
                            Đi tới <ArrowRight size={10} />
                          </span>
                          <div className="absolute bottom-2.5 left-3 right-3">
                            <span className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full border backdrop-blur-sm ${item.chipTone}`}>
                              {kind === "sos" ? (
                                <Siren size={10} />
                              ) : item.icon === "ai" ? (
                                <Sparkles size={10} />
                              ) : (
                                <Users size={10} />
                              )}
                              {item.pill}
                            </span>
                            <p className="text-xs sm:text-sm font-bold text-white mt-1 truncate">{item.title}</p>
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </div>
        </div>
      </section>

      {/* ═══════════════════ SEARCH CARD (Floating) ═══════════════════ */}
      <div className="relative z-20 max-w-4xl mx-auto px-4 sm:px-6 -mt-20 animate-fade-up" style={{ animationDelay: "280ms" }}>
        <div className="bg-white/95 backdrop-blur-xl rounded-3xl shadow-2xl shadow-slate-300/30 border border-slate-200/80 p-5 sm:p-7">
          {/* Tab buttons */}
          <div className="flex border-b border-slate-100 mb-5">
            <TabButton
              active={activeTab === "tutors"}
              onClick={() => setActiveTab("tutors")}
              icon={<GraduationCap size={17} />}
              label="Tìm Gia sư"
            />
            <TabButton
              active={activeTab === "groups"}
              onClick={() => setActiveTab("groups")}
              icon={<Users size={17} />}
              label="Tìm Nhóm học"
            />
          </div>

          {/* Search form */}
          <form onSubmit={handleSearch} className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={
                  activeTab === "tutors"
                    ? "Bạn muốn học gì? (Toán, Lý, Hóa, Tiếng Anh, Lập trình...)"
                    : "Tìm nhóm học theo tên hoặc môn..."
                }
                className="w-full rounded-2xl border border-slate-200 pl-11 pr-4 py-3.5 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 transition placeholder:text-slate-400"
              />
            </div>

            {activeTab === "tutors" && (
              <select
                value={level}
                onChange={(e) => setLevel(e.target.value)}
                className="rounded-2xl border border-slate-200 px-4 py-3.5 text-sm font-medium text-slate-600 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500 transition sm:w-52"
              >
                <option value="">Tất cả cấp độ</option>
                <option value="Primary">Tiểu học</option>
                <option value="Secondary">THCS</option>
                <option value="High">THPT</option>
                <option value="University">Đại học</option>
              </select>
            )}

            <button
              type="submit"
              className="flex items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-[#0D9488] to-emerald-600 px-7 py-3.5 text-sm font-bold text-white shadow-lg shadow-teal-700/25 transition hover:from-teal-600 hover:to-emerald-700 cursor-pointer"
            >
              <Search size={16} />
              Tìm kiếm
            </button>
          </form>

          {/* Quick suggestion chips */}
          <div className="flex flex-wrap items-center gap-2 mt-4 text-[11px]">
            <span className="text-slate-400 font-medium">Phổ biến:</span>
            {["Toán", "Tiếng Anh", "Lập trình", "Hóa Học", "Vật Lý", "IELTS"].map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => {
                  setQuery(tag);
                  setActiveTab("tutors");
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-50 hover:bg-brand-50 text-slate-600 hover:text-brand-700 font-semibold border border-slate-200 hover:border-brand-200 transition cursor-pointer"
              >
                {tag}
              </button>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-4 sm:px-6 mt-6">
        <Link
          to="/sos"
          className="flex flex-col sm:flex-row sm:items-center gap-3 rounded-2xl border border-rose-100 bg-rose-50 px-5 py-4 hover:bg-rose-100/70 transition"
        >
          <span className="relative h-11 w-11 rounded-xl bg-rose-600 text-white grid place-items-center shrink-0">
            <span className="absolute inset-0 rounded-xl bg-rose-500 animate-ping opacity-40" />
            <Siren size={20} className="relative" />
          </span>
          <div className="flex-1 min-w-0">
            <p className="font-semibold text-slate-900">Cứu viện bài tập 15 phút</p>
            <p className="text-sm text-slate-600">
              Chụp đề, gọi SOS. Gia sư online nhận đơn, chat + gọi audio 15 phút. Chat nhóm vẫn gửi ảnh/file, không gọi.
            </p>
          </div>
          <span className="text-sm font-semibold text-rose-700 whitespace-nowrap">Mở SOS →</span>
        </Link>
      </div>

      {/* ═══════════════════ HOW IT WORKS ═══════════════════ */}
      <section className="max-w-7xl mx-auto px-6 py-20">
        <div className="text-center mb-12">
          <span className="text-[11px] uppercase font-extrabold tracking-[0.15em] text-brand-600">Quy trình</span>
          <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
            Bắt đầu học trong 3 bước đơn giản
          </h2>
          <p className="text-sm text-slate-500 mt-2 max-w-lg mx-auto">
            Từ tìm kiếm đến buổi học đầu tiên, mọi thứ được thiết kế để nhanh chóng và an toàn nhất.
          </p>
        </div>

        <div className="grid sm:grid-cols-3 gap-6 max-w-5xl mx-auto">
          <StepCard
            step="01"
            icon={<Search size={24} />}
            title="Tìm & Chọn gia sư"
            desc="Duyệt hồ sơ gia sư đã xác thực, đọc đánh giá từ học viên trước và chọn khung giờ phù hợp."
            color="brand"
          />
          <StepCard
            step="02"
            icon={<Lock size={24} />}
            title="Thanh toán Escrow"
            desc="Học phí được giữ an toàn trong quỹ ký quỹ. Gia sư chỉ nhận tiền sau khi dạy xong trọn kỳ học 1 tháng."
            color="emerald"
          />
          <StepCard
            step="03"
            icon={<Play size={24} />}
            title="Bắt đầu buổi học"
            desc="Gia sư duyệt lịch, bạn nhận link Google Meet hoặc địa chỉ gặp mặt. Học 1-kèm-1 chất lượng cao!"
            color="indigo"
          />
        </div>
      </section>

      {/* ═══════════════════ TRUST STANDARD ═══════════════════ */}
      <section className="relative overflow-hidden py-20 px-6">
        <div className="absolute inset-0 bg-gradient-to-b from-brand-50/60 to-white" />

        <div className="relative z-10 max-w-7xl mx-auto">
          <div className="text-center mb-12">
            <span className="text-[11px] uppercase font-extrabold tracking-[0.15em] text-brand-600">Cam kết chất lượng</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-2">
              Tiêu chuẩn tin cậy TSG
            </h2>
            <p className="text-sm text-slate-500 mt-2 max-w-lg mx-auto">
              An toàn và thành công trong học tập là ưu tiên hàng đầu của chúng tôi.
            </p>
          </div>

          <div className="grid sm:grid-cols-3 gap-6 max-w-5xl mx-auto">
            <TrustCard
              icon={<ShieldCheck size={26} />}
              iconBg="bg-brand-50"
              iconColor="text-brand-600"
              title="Xác thực danh tính"
              desc="Mỗi gia sư đều trải qua quy trình xác minh CMND/CCCD và bằng cấp nghiêm ngặt trước khi được hiển thị trên nền tảng."
            />
            <TrustCard
              icon={<Award size={26} />}
              iconBg="bg-emerald-50"
              iconColor="text-emerald-600"
              title="Kiểm tra năng lực"
              desc="Gia sư phải cung cấp bằng cấp hoặc chứng chỉ có thể xác minh cho từng môn giảng dạy đã đăng ký."
            />
            <TrustCard
              icon={<ShieldAlert size={26} />}
              iconBg="bg-amber-50"
              iconColor="text-amber-600"
              title="Thanh toán bảo đảm"
              desc="Mọi giao dịch đều qua hệ thống Escrow ký quỹ. Học phí chỉ được giải ngân khi gia sư dạy xong trọn kỳ học 1 tháng."
            />
          </div>
        </div>
      </section>

      {/* ═══════════════════ FEATURED TUTORS ═══════════════════ */}
      <section className="max-w-7xl mx-auto py-16 px-6">
        <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
          <div>
            <span className="text-[11px] uppercase font-extrabold tracking-[0.15em] text-brand-600">Gia sư nổi bật</span>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-slate-900 mt-1">
              Được đánh giá cao nhất
            </h2>
            <p className="text-xs text-slate-500 mt-1">Những gia sư được học viên tin tưởng và đánh giá xuất sắc trên TSG</p>
          </div>
          <Link
            to="/tutors"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-brand-600 hover:text-brand-700 bg-brand-50 hover:bg-brand-100 px-4 py-2 rounded-xl border border-brand-200 transition"
          >
            Xem tất cả gia sư
            <ArrowRight size={14} />
          </Link>
        </div>

        {loadingTutors ? (
          <div
            className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5"
            aria-busy="true"
            aria-label="Đang tải danh sách gia sư"
          >
            {Array.from({ length: 4 }).map((_, i) => (
              <SkeletonTutorCard key={i} />
            ))}
          </div>
        ) : featured.length === 0 ? (
          <div className="bg-white rounded-3xl border border-slate-200/80 p-12 text-center shadow-sm">
            <GraduationCap size={40} className="text-slate-300 mx-auto mb-3" />
            <p className="text-sm text-slate-500">Chưa có gia sư nào..</p>
            <div className="mt-5">
              <Button to="/tutors" variant="outline">
                Xem tất cả gia sư
              </Button>
            </div>
          </div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-5">
            {featured.slice(0, 4).map((tutor) => (
              <FeaturedTutorCard key={tutor.id || tutor.name} tutor={tutor} />
            ))}
          </div>
        )}
      </section>

      {homeStats?.testimonials?.length > 0 && (
        <section className="max-w-7xl mx-auto px-6 pb-8">
          <h2 className="text-2xl font-extrabold text-slate-900 mb-6">Học viên nói gì</h2>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {homeStats.testimonials.map((t, i) => (
              <div key={i} className="bg-white rounded-2xl border border-slate-100 p-5">
                <p className="text-amber-500 text-sm font-bold">{"★".repeat(t.rating)}</p>
                <p className="text-sm text-slate-700 mt-2 leading-relaxed">“{t.comment}”</p>
                <p className="text-xs text-slate-500 mt-3">{t.studentName} · gia sư {t.tutorName}</p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* ═══════════════════ CTA: NHÓM HỌC ═══════════════════ */}
      <section className="max-w-7xl mx-auto px-6 pb-16">
        <div className="relative overflow-hidden rounded-3xl bg-hero p-8 sm:p-12 lg:p-16">
          <StarfieldCanvas className="absolute inset-0 w-full h-full opacity-80" starCount={65} shootingStars={false} />
          <div className="absolute -right-20 -top-20 w-72 h-72 rounded-full bg-teal-300/15 blur-3xl pointer-events-none" />
          <div className="absolute -left-20 -bottom-20 w-72 h-72 rounded-full bg-blue-400/10 blur-3xl pointer-events-none" />

          <div className="relative z-10 grid lg:grid-cols-2 gap-8 items-center">
            <div>
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-white/10 text-white/90 border border-white/15 mb-4">
                <Users size={13} className="text-blue-200" />
                Cộng đồng học tập
              </span>
              <h2 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight leading-tight">
                Học nhóm cùng bạn bè
                <span className="block text-blue-200 mt-1">& gia sư mentor</span>
              </h2>
              <p className="text-sm text-white/70 mt-3 leading-relaxed max-w-md">
                Tìm nhóm theo môn và xin vào. Gia sư tạo nhóm và duyệt thành viên.
              </p>

              <div className="flex flex-wrap gap-3 mt-6">
                <Link
                  to="/study-groups"
                  className="inline-flex items-center gap-2 bg-white hover:bg-brand-50 text-brand-700 font-bold text-sm px-6 py-3 rounded-xl shadow-lg transition"
                >
                  <Users size={16} />
                  Tìm nhóm học
                  <ArrowRight size={14} />
                </Link>
                {(getUser()?.role || "").toLowerCase() === "tutor" && (
                <Link
                  to="/study-groups/new"
                  className="inline-flex items-center gap-2 bg-white/10 hover:bg-white/20 text-white font-bold text-sm px-6 py-3 rounded-xl border border-white/20 transition"
                >
                  Tạo nhóm mới
                </Link>
                )}
              </div>
            </div>

            {/* Visual highlights */}
            <div className="hidden lg:grid grid-cols-2 gap-3">
              <div className="bg-white/10 backdrop-blur rounded-2xl p-5 border border-white/15">
                <MessageCircle size={22} className="text-blue-200 mb-2" />
                <p className="text-sm font-bold text-white">Chat realtime</p>
                <p className="text-xs text-white/60 mt-1">Nhắn tin ngay với thành viên nhóm</p>
              </div>
              <div className="bg-white/10 backdrop-blur rounded-2xl p-5 border border-white/15">
                <GraduationCap size={22} className="text-emerald-200 mb-2" />
                <p className="text-sm font-bold text-white">Gia sư Mentor</p>
                <p className="text-xs text-white/60 mt-1">Mời gia sư hỗ trợ chuyên môn</p>
              </div>
              <div className="bg-white/10 backdrop-blur rounded-2xl p-5 border border-white/15">
                <Globe size={22} className="text-amber-200 mb-2" />
                <p className="text-sm font-bold text-white">Mọi khu vực</p>
                <p className="text-xs text-white/60 mt-1">Online hoặc gặp mặt trực tiếp</p>
              </div>
              <div className="bg-white/10 backdrop-blur rounded-2xl p-5 border border-white/15">
                <Heart size={22} className="text-pink-200 mb-2" />
                <p className="text-sm font-bold text-white">Miễn phí 100%</p>
                <p className="text-xs text-white/60 mt-1">Không thu bất kỳ phí nào</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      <Footer />
    </div>
  );
}

/* ─────────────────────── Sub-components ─────────────────────── */

function TabButton({ active, onClick, icon, label }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center gap-2 px-5 py-3 text-sm font-bold border-b-2 transition-all cursor-pointer ${
        active
          ? "border-brand-600 text-brand-600"
          : "border-transparent text-slate-500 hover:text-slate-700"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function StepCard({ step, icon, title, desc, color }) {
  const colorMap = {
    brand: "bg-brand-50 text-brand-600 border-brand-100",
    emerald: "bg-emerald-50 text-emerald-600 border-emerald-100",
    indigo: "bg-sky-50 text-[#1E40AF] border-sky-100",
  };
  const stepColor = {
    brand: "text-brand-600",
    emerald: "text-emerald-600",
    indigo: "text-[#1E40AF]",
  };

  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 p-7 text-center shadow-sm hover:shadow-lg hover:-translate-y-0.5 transition-all">
      <span className={`text-[11px] uppercase font-black tracking-[0.15em] ${stepColor[color]}`}>
        Bước {step}
      </span>
      <div className={`mx-auto mt-3 mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border ${colorMap[color]}`}>
        {icon}
      </div>
      <h3 className="font-extrabold text-slate-900 text-base mb-2">{title}</h3>
      <p className="text-xs text-slate-500 leading-relaxed">{desc}</p>
    </div>
  );
}

function TrustCard({ icon, iconBg, iconColor, title, desc }) {
  return (
    <div className="bg-white rounded-3xl border border-slate-200/80 p-7 text-center shadow-sm hover:shadow-md transition-shadow">
      <div className={`mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl ${iconBg} ${iconColor}`}>
        {icon}
      </div>
      <h3 className="font-extrabold text-slate-900 text-base mb-2">{title}</h3>
      <p className="text-xs text-slate-500 leading-relaxed">{desc}</p>
    </div>
  );
}

function FeaturedTutorCard({ tutor }) {
  const { id, name, degree, university, tags = [], rating = 0, price = 0, photoUrl, reviews = 0 } = tutor;

  const card = (
    <div className="group bg-white rounded-3xl border border-slate-200/80 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all overflow-hidden">
      {/* Photo */}
      <div className="relative h-44 overflow-hidden">
        <img
          src={photoUrl}
          alt={name}
          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-black/30 to-transparent" />

        {/* Rating badge */}
        <span className="absolute top-3 right-3 flex items-center gap-1 bg-white/95 backdrop-blur text-xs font-bold px-2.5 py-1 rounded-xl shadow-sm border border-slate-100">
          <Star size={12} className="fill-amber-400 text-amber-400" />
          {rating.toFixed(1)}
          {reviews > 0 && <span className="text-slate-400 font-medium">({reviews})</span>}
        </span>

        {/* Verified badge */}
        <span className="absolute bottom-3 left-3 flex items-center gap-1 bg-emerald-500/90 backdrop-blur text-white text-[11px] font-bold px-2.5 py-1 rounded-xl shadow-sm">
          <BadgeCheck size={13} />
          Đã xác thực
        </span>
      </div>

      {/* Body */}
      <div className="p-5">
        <h3 className="font-extrabold text-slate-900 text-base group-hover:text-brand-700 transition truncate">{name}</h3>
        <p className="text-xs text-slate-500 mt-0.5 truncate">{university || degree || "Gia sư xác thực"}</p>

        {/* Tags */}
        <div className="flex flex-wrap gap-1.5 mt-3">
          {tags.slice(0, 3).map((tag) => (
            <span
              key={tag}
              className="text-[11px] bg-brand-50 text-brand-700 font-semibold px-2 py-0.5 rounded-md border border-brand-100"
            >
              {tag}
            </span>
          ))}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between mt-4 pt-3 border-t border-slate-100">
          <div>
            <span className="font-black text-brand-600 text-base">{formatVnd(price)}</span>
            <span className="text-[11px] text-slate-400 font-medium"> /buổi</span>
          </div>
          <span className="w-9 h-9 flex items-center justify-center rounded-xl bg-brand-50 text-brand-600 group-hover:bg-brand-600 group-hover:text-white transition shadow-2xs">
            <ChevronRight size={16} />
          </span>
        </div>
      </div>
    </div>
  );

  if (!id) return card;
  return (
    <Link to={`/tutors/${id}`} state={{ tutor }} className="block">
      {card}
    </Link>
  );
}
