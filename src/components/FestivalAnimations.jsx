import { useEffect, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { useFestivalTheme } from "../lib/festivalTheme.js";

const THEME_PARTICLES = {
  christmas: ["❄", "❅", "❄", "✦", "❄", "❅", "❄", "❄", "✦", "❅", "❄", "❄"],
  new_year: ["✦", "✧", "★", "✩", "✶", "✦", "★", "✧", "✩", "✶", "✦", "★"],
  pongal: ["✿", "❀", "✾", "❁", "✿", "❀", "✾", "❁", "✿", "❀", "✾", "❁"],
  republic_day: ["✿", "✦", "✿", "✦", "✿", "✦", "✿", "✦", "✿", "✦", "✿", "✦"],
  holi: ["✿", "❀", "✾", "❁", "✿", "❀", "✾", "❁", "✿", "❀", "✾", "❁"],
  independence_day: ["✿", "✦", "✿", "✦", "✿", "✦", "✿", "✦", "✿", "✦", "✿", "✦"],
  diwali: ["✦", "✧", "★", "✩", "✶", "✦", "★", "✧", "✩", "✶", "✦", "★"],
};

const FESTIVAL_WISHES = {
  christmas: {
    headline: "Ho Ho Ho! Merry Christmas!",
    subline: "Wishing you warmth, joy & festive cheer!",
    pill: "🎅 Merry Christmas!",
  },
  new_year: {
    headline: "Happy New Year!",
    subline: "Wishing you a bright & successful year ahead!",
    pill: "🎆 Happy New Year!",
  },
  pongal: {
    headline: "Happy Pongal!",
    subline: "May this harvest bring abundance & happiness!",
    pill: "🌾 Happy Pongal!",
  },
  republic_day: {
    headline: "Happy Republic Day!",
    subline: "Celebrating pride, unity & progress!",
    pill: "🇮🇳 Happy Republic Day!",
  },
  holi: {
    headline: "Happy Holi!",
    subline: "Wishing you a vibrant & joyful festival of colors!",
    pill: "🎨 Happy Holi!",
  },
  independence_day: {
    headline: "Happy Independence Day!",
    subline: "Celebrating freedom, spirit & achievement!",
    pill: "🇮🇳 Happy Independence Day!",
  },
  diwali: {
    headline: "Happy Diwali!",
    subline: "May the festival of lights brighten every step!",
    pill: "🪔 Happy Diwali!",
  },
};

function SantaClausSvg() {
  return (
    <svg
      className="festival-santa-svg"
      viewBox="0 0 120 120"
      width="74"
      height="74"
      aria-hidden="true"
    >
      {/* Soft glow behind Santa */}
      <circle cx="60" cy="64" r="48" fill="rgba(220, 38, 38, 0.14)" />

      {/* Waving left arm */}
      <g className="festival-santa-arm">
        <path
          d="M32 68 C20 58, 16 44, 22 36"
          fill="none"
          stroke="#dc2626"
          strokeWidth="12"
          strokeLinecap="round"
        />
        <circle cx="22" cy="35" r="7" fill="#ffffff" />
        <circle cx="22" cy="33" r="5.5" fill="#fde2c4" />
      </g>

      {/* Gift bag on right */}
      <ellipse cx="93" cy="84" rx="14" ry="17" fill="#15803d" stroke="#166534" strokeWidth="2" />
      <path d="M84 70 Q93 64 102 70" fill="none" stroke="#facc15" strokeWidth="2.5" strokeLinecap="round" />

      {/* Body / Red coat */}
      <path
        d="M34 66 C34 52, 86 52, 86 66 L90 102 C90 107, 30 107, 30 102 Z"
        fill="#dc2626"
      />
      {/* White coat trim & belt */}
      <rect x="33" y="84" width="54" height="8" rx="3" fill="#1e293b" />
      <rect x="53" y="83" width="14" height="10" rx="2" fill="#facc15" stroke="#b45309" strokeWidth="1.5" />
      <rect x="56" y="64" width="8" height="39" rx="4" fill="#ffffff" />

      {/* Right arm resting */}
      <path
        d="M84 68 C94 74, 96 84, 90 90"
        fill="none"
        stroke="#b91c1c"
        strokeWidth="11"
        strokeLinecap="round"
      />
      <circle cx="89" cy="91" r="6" fill="#ffffff" />

      {/* Face */}
      <circle cx="60" cy="46" r="19" fill="#fde2c4" />
      {/* Rosy cheeks */}
      <circle cx="49" cy="49" r="3.5" fill="#fca5a5" opacity="0.7" />
      <circle cx="71" cy="49" r="3.5" fill="#fca5a5" opacity="0.7" />
      {/* Eyes */}
      <circle cx="53" cy="43" r="2.2" fill="#0f172a" />
      <circle cx="67" cy="43" r="2.2" fill="#0f172a" />
      {/* Nose */}
      <circle cx="60" cy="47" r="3.2" fill="#ef4444" />

      {/* Fluffy beard & mustache */}
      <path
        d="M41 49 C40 66, 50 75, 60 75 C70 75, 80 66, 79 49 C74 54, 67 55, 60 54 C53 55, 46 54, 41 49 Z"
        fill="#ffffff"
      />
      <path
        d="M48 51 Q54 47 60 51 Q66 47 72 51 Q66 56 60 53 Q54 56 48 51 Z"
        fill="#f8fafc"
      />

      {/* Santa Hat */}
      <path d="M39 36 C42 15, 70 11, 84 26 L79 37 Z" fill="#dc2626" />
      <rect x="37" y="33" width="46" height="8" rx="4" fill="#ffffff" />
      <circle cx="86" cy="27" r="6" fill="#ffffff" />
    </svg>
  );
}

function SantaSleighSvg() {
  return (
    <svg className="festival-santa-sleigh-svg" viewBox="0 0 170 96" aria-hidden="true">
      <path d="M22 76c2 11 15 14 35 11l79-14c13-2 20-8 17-17" fill="none" stroke="#facc15" strokeWidth="4" strokeLinecap="round" />
      <path d="M37 68c14 8 31 9 50 6l51-10c10-2 14-7 14-14l-8 4c-9 5-18 6-29 5l-61-8z" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="3" />
      <path d="M42 66c14 5 31 6 46 3l44-8" fill="none" stroke="#facc15" strokeWidth="2" />
      <path d="M52 56h60" fill="none" stroke="#fbbf24" strokeWidth="3" strokeLinecap="round" />
      <path d="M51 40c-8-4-10-12-5-17 8-7 20 1 24 11l-2 22H50z" fill="#15803d" stroke="#166534" strokeWidth="2" />
      <path d="M55 27c4-5 9-5 13-1M59 34l11 1" fill="none" stroke="#facc15" strokeWidth="2" strokeLinecap="round" />
      <path d="M77 46c1-10 8-17 19-17 12 0 20 8 20 20v16H76z" fill="#dc2626" stroke="#991b1b" strokeWidth="2" />
      <path d="M78 53c7 5 25 6 37 0v9H78z" fill="#fff" />
      <path d="M88 46h24" stroke="#1e293b" strokeWidth="4" />
      <rect x="98" y="44" width="7" height="7" rx="1" fill="#facc15" />
      <path d="M87 36c-2-12 5-20 15-20 10 0 16 7 15 18-3 8-9 12-15 12-8 0-13-4-15-10z" fill="#fde2c4" />
      <path d="M85 35c1 10 8 16 17 16s16-7 16-17c-4 5-9 6-16 5-7 1-12 0-17-4z" fill="#fff" />
      <circle cx="97" cy="33" r="1.5" fill="#0f172a" />
      <circle cx="108" cy="33" r="1.5" fill="#0f172a" />
      <circle cx="103" cy="38" r="2.2" fill="#ef4444" />
      <path d="M86 27c1-12 10-18 20-16 8 1 13 7 14 15-8-4-18-4-27 3z" fill="#dc2626" />
      <path d="M85 27c8-4 23-5 34 0v5c-10-3-24-3-34 1z" fill="#fff" />
      <circle cx="120" cy="24" r="4" fill="#fff" />
      <path d="M113 47c7-4 12-5 16-3" fill="none" stroke="#dc2626" strokeWidth="6" strokeLinecap="round" />
      <circle cx="129" cy="43" r="3" fill="#fff" />
      <path d="M39 70c-4 5-9 8-16 9" fill="none" stroke="#facc15" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Shows the active festival wishes, with motion effects reserved for Christmas.
 */
export default function FestivalAnimations() {
  const { activeFestival } = useFestivalTheme();
  const [minimized, setMinimized] = useState(false);
  const [minimizing, setMinimizing] = useState(false);
  const [flyKey, setFlyKey] = useState(0);

  useEffect(() => {
    setMinimized(false);
    setMinimizing(false);
    setFlyKey((k) => k + 1);
    if (activeFestival?.id !== "christmas") return undefined;

    const timeoutId = window.setTimeout(() => setMinimizing(true), 10_000);
    return () => window.clearTimeout(timeoutId);
  }, [activeFestival?.id]);

  useEffect(() => {
    if (!minimizing) return undefined;

    const timeoutId = window.setTimeout(() => {
      setMinimized(true);
      setMinimizing(false);
    }, 800);
    return () => window.clearTimeout(timeoutId);
  }, [minimizing]);

  if (!activeFestival) return null;

  const festId = activeFestival.id;
  const particles = THEME_PARTICLES[festId] || [];
  const wish = FESTIVAL_WISHES[festId] || {
    headline: activeFestival.greeting,
    subline: activeFestival.badge,
    pill: `${activeFestival.emoji} ${activeFestival.greeting}`,
  };

  return (
    <div className={`festival-fx-root festival-fx-${festId}`} aria-live="polite">
      {particles.length > 0 && (
        <div className="festival-fx-particles" aria-hidden="true">
          {particles.map((symbol, idx) => (
            <span
              key={`${festId}-p-${idx}`}
              className={`festival-fx-particle p-${(idx % 6) + 1}`}
              style={{
                left: `${4 + idx * 8}%`,
                animationDelay: `${(idx % 5) * 1.15}s`,
                animationDuration: `${6.5 + (idx % 4) * 1.6}s`,
              }}
            >
              {symbol}
            </span>
          ))}
        </div>
      )}

      {/* Christmas Sleigh Flyby Banner */}
      {festId === "christmas" && (
        <div key={`fly-${flyKey}`} className="festival-santa-flyby" aria-hidden="true">
          <span className="festival-santa-flyby-trail">✨❄️</span>
          <span className="festival-santa-flyby-sleigh"><SantaSleighSvg /></span>
          <span className="festival-santa-flyby-reindeer">🦌🦌</span>
          <span className="festival-santa-flyby-tag">Merry Christmas!</span>
        </div>
      )}

      {/* Animated Christmas character or static festival wishes */}
      {minimized ? (
        <button
          type="button"
          className={`festival-mascot-pill festival-pill-${festId}`}
          onClick={() => {
            setMinimized(false);
            if (festId === "christmas") setFlyKey((k) => k + 1);
          }}
          title={festId === "christmas" ? "Show festival greeting animation" : "Show festival wishes"}
        >
          <span>{wish.pill}</span>
        </button>
      ) : (
        <aside className={`festival-mascot-card festival-mascot-${festId}${minimizing ? " is-minimizing" : ""}`} aria-label={wish.headline}>
          <button
            type="button"
            className="festival-mascot-close"
            onClick={() => {
              if (festId === "christmas") setMinimizing(true);
              else setMinimized(true);
            }}
            aria-label={festId === "christmas" ? "Minimize festival greeting" : "Hide festival wishes"}
            title={festId === "christmas" ? "Minimize" : "Hide"}
          >
            <X size={13} />
          </button>

          <div
            className="festival-mascot-avatar"
            onClick={festId === "christmas" ? () => setFlyKey((k) => k + 1) : undefined}
            title={festId === "christmas" ? "Click to replay festive animation" : undefined}
          >
            {festId === "christmas" ? (
              <SantaClausSvg />
            ) : (
              <span className="festival-mascot-emoji" aria-hidden="true">
                {activeFestival.emoji}
              </span>
            )}
          </div>

          <div className="festival-mascot-bubble">
            <div className="festival-mascot-tag">
              <Sparkles size={11} />
              <span>{activeFestival.name}</span>
            </div>
            <strong className="festival-mascot-title">{wish.headline}</strong>
            <p className="festival-mascot-sub">{wish.subline}</p>
          </div>
        </aside>
      )}
    </div>
  );
}
