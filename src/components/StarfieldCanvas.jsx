import { useEffect, useRef } from "react";

const STAR_COLORS = [
  "255, 255, 255", // Pure starlight
  "153, 246, 228", // Teal-200
  "186, 230, 253", // Sky-200
  "167, 243, 208", // Emerald-200
  "253, 230, 138", // Warm gold accent
];

function randomBetween(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Animated deep-space starfield with twinkling stars, subtle constellation links,
 * gentle mouse parallax, and periodic shooting stars.
 */
export default function StarfieldCanvas({ className = "", starCount = 120, shootingStars = true }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;

    const reduceMotion =
      typeof window !== "undefined" &&
      window.matchMedia &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let width = 0;
    let height = 0;
    let dpr = 1;
    let rafId = 0;
    let stars = [];
    const meteors = [];
    const meteorSparks = [];
    const pointer = { x: -9999, y: -9999, active: false };

    const METEOR_PALETTES = [
      { head: "255, 255, 255", mid: "153, 246, 228" }, // Starlight -> Teal
      { head: "254, 249, 195", mid: "253, 230, 138" }, // Warm gold meteor
      { head: "224, 242, 254", mid: "125, 211, 252" }, // Sky blue meteor
    ];

    function createStars() {
      const count = width < 640 ? Math.round(starCount * 0.6) : starCount;
      stars = Array.from({ length: count }, (_, idx) => {
        const layer = idx % 10 === 0 ? 3 : idx % 3 === 0 ? 2 : 1;
        const speedBase = layer === 3 ? 0.24 : layer === 2 ? 0.14 : 0.06;
        const angle = randomBetween(-Math.PI * 0.85, -Math.PI * 0.15);
        return {
          x: Math.random() * width,
          y: Math.random() * height,
          vx: Math.cos(angle) * speedBase * randomBetween(0.5, 1.25),
          vy: Math.sin(angle) * speedBase * randomBetween(0.35, 0.9),
          radius:
            layer === 3
              ? randomBetween(1.7, 2.5)
              : layer === 2
              ? randomBetween(1.0, 1.6)
              : randomBetween(0.45, 0.95),
          alpha: randomBetween(0.35, 0.95),
          twinkleSpeed: randomBetween(0.012, 0.038),
          twinklePhase: Math.random() * Math.PI * 2,
          color: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
          layer,
        };
      });
    }

    function spawnMeteor() {
      if (!width || !height) return;
      const startX = randomBetween(width * 0.1, width * 1.05);
      const startY = randomBetween(-20, height * 0.45);
      const speed = randomBetween(8.5, 15.5);
      const angle = randomBetween(Math.PI * 0.66, Math.PI * 0.8);
      const palette = METEOR_PALETTES[Math.floor(Math.random() * METEOR_PALETTES.length)];
      meteors.push({
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: randomBetween(85, 175),
        thickness: randomBetween(1.4, 2.6),
        palette,
        life: 0,
        maxLife: randomBetween(34, 62),
      });
    }

    function resize() {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, rect.width);
      height = Math.max(1, rect.height);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      createStars();
    }

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    function onMouseMove(e) {
      const rect = canvas.getBoundingClientRect();
      if (
        e.clientX >= rect.left &&
        e.clientX <= rect.right &&
        e.clientY >= rect.top &&
        e.clientY <= rect.bottom
      ) {
        pointer.x = e.clientX - rect.left;
        pointer.y = e.clientY - rect.top;
        pointer.active = true;
      } else {
        pointer.active = false;
      }
    }

    window.addEventListener("mousemove", onMouseMove, { passive: true });

    let frame = 0;
    let nextMeteorAt = 12;
    if (shootingStars && !reduceMotion) {
      spawnMeteor();
    }

    function drawFourPointFlare(x, y, size, color, alpha) {
      ctx.save();
      ctx.translate(x, y);
      ctx.fillStyle = `rgba(${color}, ${alpha})`;
      ctx.beginPath();
      const arm = size * 3.4;
      const core = size * 0.45;
      ctx.moveTo(0, -arm);
      ctx.quadraticCurveTo(core * 0.35, -core * 0.35, arm, 0);
      ctx.quadraticCurveTo(core * 0.35, core * 0.35, 0, arm);
      ctx.quadraticCurveTo(-core * 0.35, core * 0.35, -arm, 0);
      ctx.quadraticCurveTo(-core * 0.35, -core * 0.35, 0, -arm);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    function render() {
      ctx.clearRect(0, 0, width, height);
      frame += 1;

      const brightStars = [];

      for (let i = 0; i < stars.length; i += 1) {
        const s = stars[i];
        if (!reduceMotion) {
          s.x += s.vx;
          s.y += s.vy;
          s.twinklePhase += s.twinkleSpeed;

          if (s.x < -8) s.x = width + 8;
          if (s.x > width + 8) s.x = -8;
          if (s.y < -8) s.y = height + 8;
          if (s.y > height + 8) s.y = -8;
        }

        const twinkle = 0.55 + 0.45 * Math.sin(s.twinklePhase);
        const a = Math.min(1, s.alpha * twinkle);

        // Soft outer glow on larger stars
        if (s.layer >= 2) {
          const glow = ctx.createRadialGradient(s.x, s.y, 0, s.x, s.y, s.radius * 4.5);
          glow.addColorStop(0, `rgba(${s.color}, ${a * 0.45})`);
          glow.addColorStop(1, `rgba(${s.color}, 0)`);
          ctx.fillStyle = glow;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.radius * 4.5, 0, Math.PI * 2);
          ctx.fill();
        }

        // Core dot
        ctx.fillStyle = `rgba(${s.color}, ${a})`;
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.radius, 0, Math.PI * 2);
        ctx.fill();

        // Diamond twinkle flare on brightest stars
        if (s.layer === 3 && twinkle > 0.72) {
          drawFourPointFlare(s.x, s.y, s.radius, s.color, a * 0.65);
        }

        if (s.layer >= 2) brightStars.push(s);
      }

      // Subtle constellation hairlines between nearby bright stars
      const linkDist = 118;
      ctx.lineWidth = 0.7;
      for (let i = 0; i < brightStars.length; i += 1) {
        const aStar = brightStars[i];
        for (let j = i + 1; j < brightStars.length; j += 1) {
          const bStar = brightStars[j];
          const dx = aStar.x - bStar.x;
          const dy = aStar.y - bStar.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < linkDist * linkDist) {
            const dist = Math.sqrt(d2);
            const lineAlpha = (1 - dist / linkDist) * 0.14;
            ctx.strokeStyle = `rgba(153, 246, 228, ${lineAlpha})`;
            ctx.beginPath();
            ctx.moveTo(aStar.x, aStar.y);
            ctx.lineTo(bStar.x, bStar.y);
            ctx.stroke();
          }
        }

        // Gentle constellation pull toward mouse cursor
        if (pointer.active && !reduceMotion) {
          const dx = aStar.x - pointer.x;
          const dy = aStar.y - pointer.y;
          const d2 = dx * dx + dy * dy;
          if (d2 < 150 * 150) {
            const dist = Math.sqrt(d2);
            ctx.strokeStyle = `rgba(167, 243, 208, ${(1 - dist / 150) * 0.28})`;
            ctx.beginPath();
            ctx.moveTo(aStar.x, aStar.y);
            ctx.lineTo(pointer.x, pointer.y);
            ctx.stroke();
          }
        }
      }

      // Continuous meteor shower (2-4 active meteors overlapping smoothly)
      if (shootingStars && !reduceMotion) {
        if (frame >= nextMeteorAt && meteors.length < 5) {
          spawnMeteor();
          if (Math.random() < 0.35 && meteors.length < 4) {
            spawnMeteor();
          }
          nextMeteorAt = frame + Math.round(randomBetween(26, 58));
        }

        for (let i = meteors.length - 1; i >= 0; i -= 1) {
          const m = meteors[i];
          m.x += m.vx;
          m.y += m.vy;
          m.life += 1;

          const progress = m.life / m.maxLife;
          const opacity = progress < 0.18 ? progress / 0.18 : Math.max(0, 1 - (progress - 0.18) / 0.82);
          const norm = Math.hypot(m.vx, m.vy) || 1;
          const tailX = m.x - (m.vx / norm) * m.length;
          const tailY = m.y - (m.vy / norm) * m.length;

          const grad = ctx.createLinearGradient(m.x, m.y, tailX, tailY);
          grad.addColorStop(0, `rgba(${m.palette.head}, ${opacity * 0.96})`);
          grad.addColorStop(0.28, `rgba(${m.palette.mid}, ${opacity * 0.6})`);
          grad.addColorStop(1, `rgba(${m.palette.mid}, 0)`);

          ctx.strokeStyle = grad;
          ctx.lineWidth = m.thickness;
          ctx.lineCap = "round";
          ctx.beginPath();
          ctx.moveTo(m.x, m.y);
          ctx.lineTo(tailX, tailY);
          ctx.stroke();

          // Luminous head halo
          const headGlow = ctx.createRadialGradient(m.x, m.y, 0, m.x, m.y, m.thickness * 3.6);
          headGlow.addColorStop(0, `rgba(${m.palette.head}, ${opacity * 0.9})`);
          headGlow.addColorStop(1, `rgba(${m.palette.mid}, 0)`);
          ctx.fillStyle = headGlow;
          ctx.beginPath();
          ctx.arc(m.x, m.y, m.thickness * 3.6, 0, Math.PI * 2);
          ctx.fill();

          // Tiny trailing stardust sparks
          if (Math.random() < 0.45) {
            meteorSparks.push({
              x: m.x - (m.vx / norm) * randomBetween(4, 24),
              y: m.y - (m.vy / norm) * randomBetween(4, 24),
              vx: randomBetween(-0.25, 0.25),
              vy: randomBetween(-0.15, 0.3),
              radius: randomBetween(0.6, 1.3),
              color: m.palette.mid,
              life: 0,
              maxLife: randomBetween(14, 24),
            });
          }

          if (m.life >= m.maxLife) {
            meteors.splice(i, 1);
          }
        }

        for (let i = meteorSparks.length - 1; i >= 0; i -= 1) {
          const sp = meteorSparks[i];
          sp.x += sp.vx;
          sp.y += sp.vy;
          sp.life += 1;
          const spAlpha = Math.max(0, 1 - sp.life / sp.maxLife) * 0.7;
          ctx.fillStyle = `rgba(${sp.color}, ${spAlpha})`;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
          ctx.fill();
          if (sp.life >= sp.maxLife) {
            meteorSparks.splice(i, 1);
          }
        }
      }

      if (!reduceMotion) {
        rafId = window.requestAnimationFrame(render);
      }
    }

    render();

    return () => {
      window.cancelAnimationFrame(rafId);
      ro.disconnect();
      window.removeEventListener("mousemove", onMouseMove);
    };
  }, [starCount, shootingStars]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none ${className}`}
    />
  );
}
