const WEEKDAY_ART = [
  { day: "Sunday", colors: ["#0f172a", "#3730a3"], motif: "sun" },
  { day: "Monday", colors: ["#082f49", "#1e3a8a"], motif: "book" },
  { day: "Tuesday", colors: ["#064e3b", "#1e3a8a"], motif: "leaf" },
  { day: "Wednesday", colors: ["#451a03", "#312e81"], motif: "spark" },
  { day: "Thursday", colors: ["#4c0519", "#312e81"], motif: "cloud" },
  { day: "Friday", colors: ["#2e1065", "#164e63"], motif: "moon" },
  { day: "Saturday", colors: ["#042f2e", "#1e3a8a"], motif: "star" },
];

const FESTIVAL_ART = {
  christmas: { colors: ["#102b3f", "#14532d"], motif: "tree" },
  new_year: { colors: ["#1e1b4b", "#164e63"], motif: "fireworks" },
  pongal: { colors: ["#422006", "#14532d"], motif: "harvest" },
  republic_day: { colors: ["#431407", "#064e3b"], motif: "flag" },
  holi: { colors: ["#500724", "#164e63"], motif: "colors" },
  independence_day: { colors: ["#431407", "#064e3b"], motif: "flag" },
  diwali: { colors: ["#451a03", "#4c1d95"], motif: "diya" },
};

function FestivalMotif({ type, accent, secondary }) {
  if (type === "tree") {
    return (
      <g>
        <path d="M0-115 42-58H21L58-10H29L70 43H-70L-29-10H-58L-21-58H-42Z" fill={secondary} />
        <path d="M-12 42H12V76H-12Z" fill="#78350f" />
        <path d="M0-132 7-116 24-115 11-104 15-88 0-97-15-88-11-104-24-115-7-116Z" fill="#fde68a" />
        <circle cx="-24" cy="-38" r="6" fill="#fde68a" />
        <circle cx="23" cy="-5" r="6" fill="#fca5a5" />
        <circle cx="-4" cy="12" r="6" fill="#bfdbfe" />
      </g>
    );
  }
  if (type === "fireworks") {
    return (
      <g fill="none" strokeLinecap="round" strokeWidth="5">
        {[[-48, -55], [47, -38], [6, 42]].map(([x, y], index) => (
          <g key={index} transform={`translate(${x} ${y})`}>
            {Array.from({ length: 8 }, (_, ray) => (
              <line
                key={ray}
                x1="0"
                y1="-12"
                x2="0"
                y2="-36"
                transform={`rotate(${ray * 45})`}
                stroke={index % 2 ? secondary : accent}
              />
            ))}
            <circle r="5" fill={index % 2 ? secondary : accent} stroke="none" />
          </g>
        ))}
      </g>
    );
  }
  if (type === "harvest") {
    return (
      <g>
        <path d="M-10 45Q-58 6-47-57Q-5-42-10 45ZM7 42Q-3-20 43-70Q64-17 7 42Z" fill={secondary} />
        <path d="M-42-34Q-3-8-10 44M40-48Q12-8 7 42" fill="none" stroke="#dcfce7" strokeWidth="4" />
        <path d="M-55 44Q0 22 55 44L43 91Q0 113-43 91Z" fill={accent} />
        <path d="M-59 42H59V56H-59Z" fill="#fde68a" />
        <path d="M-35 22Q0 8 35 22" fill="none" stroke="#fef3c7" strokeWidth="5" />
      </g>
    );
  }
  if (type === "flag") {
    return (
      <g>
        <path d="M-44 92V-104" stroke="#e2e8f0" strokeWidth="8" strokeLinecap="round" />
        <path d="M-37-96H60V-62H-37Z" fill="#f97316" />
        <path d="M-37-62H60V-28H-37Z" fill="#fff" />
        <path d="M-37-28H60V6H-37Z" fill="#16a34a" />
        <circle cx="11" cy="-45" r="11" fill="none" stroke="#2563eb" strokeWidth="3" />
        <circle cx="11" cy="-45" r="3" fill="#2563eb" />
        <path d="M-44 92H50" stroke={accent} strokeWidth="8" strokeLinecap="round" />
      </g>
    );
  }
  if (type === "colors") {
    return (
      <g>
        <circle cx="-37" cy="-33" r="38" fill={accent} opacity=".9" />
        <circle cx="38" cy="-49" r="28" fill={secondary} opacity=".9" />
        <circle cx="19" cy="25" r="46" fill="#facc15" opacity=".9" />
        <circle cx="-48" cy="40" r="20" fill="#60a5fa" opacity=".95" />
        <circle cx="63" cy="29" r="14" fill="#fb7185" />
        <path d="M-70-83l8-15m120 25 13-9m-104 150 4 14m93-17 12 9" stroke="#fff" strokeWidth="7" strokeLinecap="round" />
      </g>
    );
  }
  if (type === "diya") {
    return (
      <g>
        <path d="M0-105Q-47-49 0-20Q47-49 0-105Z" fill="#fde68a" />
        <path d="M0-79Q-22-48 0-37Q22-48 0-79Z" fill={accent} />
        <path d="M-74 17Q0-8 74 17L51 62Q0 88-51 62Z" fill={secondary} />
        <path d="M-81 14Q0-14 81 14L74 29Q0 3-74 29Z" fill={accent} />
        <path d="M-43 62Q0 79 43 62" fill="none" stroke="#fef3c7" strokeWidth="5" />
      </g>
    );
  }
  if (type === "sun") {
    return (
      <g stroke={accent} strokeWidth="7" strokeLinecap="round">
        {Array.from({ length: 12 }, (_, ray) => (
          <line key={ray} x1="0" y1="-76" x2="0" y2="-103" transform={`rotate(${ray * 30})`} />
        ))}
        <circle r="58" fill="#fbbf24" stroke="none" />
      </g>
    );
  }
  if (type === "book") {
    return (
      <g>
        <path d="M-83-56Q-38-75 0-48V64Q-38 37-83 56Z" fill="#f8fafc" />
        <path d="M83-56Q38-75 0-48V64Q38 37 83 56Z" fill="#e0e7ff" />
        <path d="M0-48V64" stroke={accent} strokeWidth="5" />
        <path d="M-62-31Q-35-38-15-26M-62-9Q-35-16-15-4M15-26Q35-38 62-31M15-4Q35-16 62-9" stroke={secondary} strokeWidth="4" strokeLinecap="round" />
      </g>
    );
  }
  if (type === "leaf") {
    return (
      <g>
        <path d="M-8 85Q-30-13 68-96Q91 14-8 85Z" fill={secondary} />
        <path d="M-8 85Q18 2 65-77" stroke="#dcfce7" strokeWidth="5" fill="none" />
        <path d="M12 37 48 28M24 13 61 2M0 58-19 30" stroke="#dcfce7" strokeWidth="4" fill="none" />
      </g>
    );
  }
  if (type === "cloud") {
    return (
      <g fill="#e0f2fe">
        <circle cx="-39" cy="9" r="38" />
        <circle cx="1" cy="-16" r="48" />
        <circle cx="46" cy="8" r="35" />
        <rect x="-47" y="7" width="93" height="38" rx="19" />
        <path d="M-22 55l-12 19m38-19-12 19m39-19-12 19" stroke={accent} strokeWidth="6" strokeLinecap="round" />
      </g>
    );
  }
  if (type === "moon") {
    return (
      <g>
        <path d="M36-78Q-34-72-28-5Q-23 60 43 56Q-10 91-55 44Q-97-2-63-51Q-20-106 36-78Z" fill="#fef3c7" />
        <path d="M58-67l7 16 17 2-13 11 4 17-15-9-15 9 4-17-13-11 17-2Z" fill={accent} />
        <circle cx="47" cy="25" r="5" fill={secondary} />
        <circle cx="-58" cy="31" r="4" fill={secondary} />
      </g>
    );
  }
  if (type === "star") {
    return (
      <g fill={accent}>
        {[[0, -56, 1], [-62, 16, 0.62], [56, 36, 0.8]].map(([x, y, scale], index) => (
          <path
            key={index}
            d="M0-42 11-11 42 0 11 11 0 42-11 11-42 0-11-11Z"
            transform={`translate(${x} ${y}) scale(${scale})`}
          />
        ))}
        <circle cx="34" cy="-49" r="5" fill={secondary} />
        <circle cx="-35" cy="-43" r="4" fill={secondary} />
      </g>
    );
  }
  return (
    <g>
      <path d="M0-80 17-17 80 0 17 17 0 80-17 17-80 0-17-17Z" fill={accent} />
      <circle r="22" fill={secondary} />
    </g>
  );
}

export default function AuthHeroArt({ activeFestival, date = new Date() }) {
  const weekdayArt = WEEKDAY_ART[date.getDay()];
  const festivalArt = FESTIVAL_ART[activeFestival?.id];
  const art = festivalArt || weekdayArt;
  const title = activeFestival
    ? `${activeFestival.name} campus illustration`
    : `${weekdayArt.day} campus illustration`;

  return (
    <svg
      className="auth-split-image-bg"
      viewBox="0 0 960 960"
      preserveAspectRatio="xMidYMid slice"
      role="img"
      aria-label={title}
      data-day={weekdayArt.day.toLowerCase()}
      data-festival={activeFestival?.id || "none"}
    >
      <defs>
        <linearGradient id="auth-hero-sky" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={art.colors[0]} />
          <stop offset="1" stopColor={art.colors[1]} />
        </linearGradient>
        <radialGradient id="auth-hero-glow">
          <stop offset="0" stopColor="#fff" stopOpacity=".4" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="960" height="960" fill="url(#auth-hero-sky)" />
      <g fill="none" strokeLinecap="round" opacity=".55">
        <path d="M162 675C230 398 728 398 798 675" stroke="#93c5fd" strokeWidth="2" />
        <path d="M191 675C254 432 700 432 769 675" stroke="#c4b5fd" strokeWidth="2" />
        <path d="M220 675C280 466 673 466 740 675" stroke="#67e8f9" strokeWidth="2" />
      </g>
      <circle cx="676" cy="250" r="310" fill="url(#auth-hero-glow)" />
      <circle cx="758" cy="188" r="72" fill="#fff" opacity=".3" />
      <g fill="none" strokeLinecap="round" opacity=".72">
        <circle cx="758" cy="188" r="120" stroke="#c4b5fd" strokeWidth="1.5" />
        <circle cx="758" cy="188" r="158" stroke="#c4b5fd" strokeWidth="1" strokeDasharray="3 12" />
        <path d="M80 512H320M112 536H280" stroke="#cbd5e1" strokeWidth="1.5" />
        <path d="M642 460H878M680 484H850" stroke="#cbd5e1" strokeWidth="1.5" />
      </g>
      <g transform="translate(704 335)" stroke="#e2e8f0" strokeWidth="2.5" strokeLinejoin="round">
        <FestivalMotif type={art.motif} accent="#fbbf24" secondary="#34d399" />
      </g>
      <path d="M0 690Q220 570 445 660T960 625V960H0Z" fill="#123d46" opacity=".88" />
      <path d="M0 760Q220 665 460 740T960 700V960H0Z" fill="#0b2936" opacity=".92" />
      <g opacity=".95">
        <path d="M95 760V575L270 492 445 575V760Z" fill="#162a48" stroke="#93c5fd" strokeWidth="2" />
        <path d="M66 581 270 460 474 581" fill="none" stroke="#c4b5fd" strokeWidth="5" strokeLinejoin="round" />
        <path d="M230 760V650Q270 596 310 650V760Z" fill="#0b172a" stroke="#93c5fd" strokeWidth="2" />
        <rect x="131" y="613" width="56" height="60" rx="5" fill="#fbbf24" opacity=".82" />
        <rect x="354" y="613" width="56" height="60" rx="5" fill="#67e8f9" opacity=".82" />
        <path d="M158 613V673M131 643H187M382 613V673M354 643H410" stroke="#162a48" strokeWidth="2" />
        <path d="M63 765H477" stroke="#c4b5fd" strokeWidth="3" />
      </g>
      <g opacity=".82">
        <path d="M602 760V624L726 554 850 624V760Z" fill="#182c45" stroke="#a5b4fc" strokeWidth="2" />
        <path d="M582 630 726 538 870 630" fill="none" stroke="#67e8f9" strokeWidth="4" strokeLinejoin="round" />
        <path d="M691 760V686Q726 639 761 686V760Z" fill="#0b172a" stroke="#a5b4fc" strokeWidth="2" />
        <rect x="630" y="650" width="38" height="44" rx="4" fill="#fbbf24" opacity=".78" />
        <rect x="782" y="650" width="38" height="44" rx="4" fill="#67e8f9" opacity=".78" />
      </g>
      <g transform="translate(478 852)" opacity=".94" stroke="#cbd5e1" strokeWidth="2">
        <path d="M-142-38Q-66-72 0-30V55Q-66 15-142 48Z" fill="#f8fafc" />
        <path d="M142-38Q66-72 0-30V55Q66 15 142 48Z" fill="#e0e7ff" />
        <path d="M0-30V55" stroke="#6366f1" strokeWidth="4" />
        <path d="M-112-15Q-69-30-31-9M-112 9Q-69-6-31 15M31-9Q69-30 112-15M31 15Q69-6 112 9" stroke="#0f766e" strokeWidth="3" strokeLinecap="round" />
      </g>
      {Array.from({ length: 12 }, (_, index) => (
        <circle
          key={index}
          cx={(index * 173 + 71) % 940}
          cy={(index * 97 + 64) % 530}
          r={index % 3 === 0 ? 4 : 2}
          fill={index % 2 ? "#c4b5fd" : "#67e8f9"}
          opacity=".72"
        />
      ))}
    </svg>
  );
}
