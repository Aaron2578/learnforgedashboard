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

function NewYearShootingStarSvg() {
  return (
    <svg
      className="festival-ny-star-svg"
      viewBox="0 0 64 64"
      width="46"
      height="46"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="nyStarGlow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.95" />
          <stop offset="55%" stopColor="#facc15" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="nyStarFill" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#facc15" />
          <stop offset="100%" stopColor="#f59e0b" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="28" fill="url(#nyStarGlow)" />
      <path
        d="M32 6 L39.2 22.8 L57.4 24.5 L43.6 36.6 L47.7 54.4 L32 45 L16.3 54.4 L20.4 36.6 L6.6 24.5 L24.8 22.8 Z"
        fill="url(#nyStarFill)"
        stroke="#fffbeb"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <circle cx="27" cy="24" r="3" fill="#ffffff" opacity="0.8" />
    </svg>
  );
}

function PongalBullockCartSvg() {
  return (
    <svg
      className="festival-pongal-cart-svg"
      viewBox="0 0 460 128"
      width="350"
      height="98"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="pgGroundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pgSkin" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#c67d47" />
          <stop offset="60%" stopColor="#9c5627" />
          <stop offset="100%" stopColor="#733915" />
        </linearGradient>
        <linearGradient id="pgSkinLight" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d48d56" />
          <stop offset="100%" stopColor="#8b481d" />
        </linearGradient>
        <linearGradient id="pgVeshti" x1="0%" y1="0%" x2="100%" y2="90%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="pgSaree" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f43f5e" />
          <stop offset="50%" stopColor="#be123c" />
          <stop offset="100%" stopColor="#881337" />
        </linearGradient>
        <linearGradient id="pgClayPot" x1="20%" y1="0%" x2="85%" y2="100%">
          <stop offset="0%" stopColor="#ea580c" />
          <stop offset="45%" stopColor="#c2410c" />
          <stop offset="100%" stopColor="#7c2d12" />
        </linearGradient>
        <linearGradient id="pgWood" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#d97706" />
          <stop offset="45%" stopColor="#92400e" />
          <stop offset="100%" stopColor="#451a03" />
        </linearGradient>
        <linearGradient id="pgKangayam" x1="25%" y1="0%" x2="75%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#e2e8f0" />
          <stop offset="85%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="pgBrownBull" x1="20%" y1="0%" x2="80%" y2="100%">
          <stop offset="0%" stopColor="#d97706" />
          <stop offset="55%" stopColor="#9a3412" />
          <stop offset="100%" stopColor="#5c1d0c" />
        </linearGradient>
        <linearGradient id="pgCane" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#3f6212" />
          <stop offset="32%" stopColor="#a3e635" />
          <stop offset="68%" stopColor="#65a30d" />
          <stop offset="100%" stopColor="#365314" />
        </linearGradient>
        <linearGradient id="pgCanePurple" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stopColor="#581c87" />
          <stop offset="38%" stopColor="#9333ea" />
          <stop offset="72%" stopColor="#6b21a8" />
          <stop offset="100%" stopColor="#3b0764" />
        </linearGradient>
        <linearGradient id="pgCaneLeaf" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#4ade80" />
          <stop offset="55%" stopColor="#16a34a" />
          <stop offset="100%" stopColor="#14532d" />
        </linearGradient>
      </defs>

      {/* Soft Realistic Ground Cast Shadows */}
      <ellipse cx="34" cy="116" rx="20" ry="5" fill="url(#pgGroundShadow)" />
      <ellipse cx="75" cy="116" rx="22" ry="5" fill="url(#pgGroundShadow)" />
      <ellipse cx="116" cy="116" rx="20" ry="5" fill="url(#pgGroundShadow)" />
      <ellipse cx="182" cy="115" rx="34" ry="6" fill="url(#pgGroundShadow)" />
      <ellipse cx="318" cy="116" rx="58" ry="7.5" fill="url(#pgGroundShadow)" />
      <ellipse cx="424" cy="116" rx="22" ry="5" fill="url(#pgGroundShadow)" />

      {/* ================= 1. PERSON CARRYING REALISTIC SUGARCANE BUNDLE ================= */}
      <g className="festival-pongal-walker" style={{ animationDelay: "0s" }}>
        {/* Tied Bundle of 3 Segmented Tamil Karumbu (Purple & Green-Gold) Stalks + Lush Arching Leaf Crown */}
        <g>
          {/* Lush back arching leaf blades */}
          <path d="M36 16 Q21 3 6 12 Q18 11 33 20 Z" fill="url(#pgCaneLeaf)" />
          <path d="M37 15 Q32 0 46 3 Q38 8 39 18 Z" fill="#22c55e" />
          <path d="M41 18 Q54 7 61 19 Q49 16 40 22 Z" fill="url(#pgCaneLeaf)" />
          <path d="M35 20 Q17 14 10 24 Q22 20 34 23 Z" fill="#15803d" />
          <path d="M42 20 Q55 18 58 29 Q48 24 39 24 Z" fill="#16a34a" />

          {/* Stalk 1 (Green-Gold Rind) */}
          <path d="M9 84 L34 15" stroke="url(#pgCane)" strokeWidth="4.4" strokeLinecap="round" />
          {/* Stalk 2 (Traditional Purple-Maroon Karumbu) */}
          <path d="M13 86 L38 17" stroke="url(#pgCanePurple)" strokeWidth="4.6" strokeLinecap="round" />
          {/* Stalk 3 (Green-Gold Front) */}
          <path d="M17 87 L42 19" stroke="url(#pgCane)" strokeWidth="4.2" strokeLinecap="round" />

          {/* Crisp Segment Joint Rings + Golden Node Bands across all 3 stalks */}
          <path
            d="M11 76 L21 79 M15 65 L25 68 M19 54 L29 57 M23 43 L33 46 M27 32 L37 35 M31 21 L41 24"
            stroke="#fef08a"
            strokeWidth="1.5"
            strokeLinecap="round"
            opacity="0.92"
          />
          <path
            d="M12 77 L20 79.5 M16 66 L24 68.5 M20 55 L28 57.5 M24 44 L32 46.5 M28 33 L36 35.5"
            stroke="#365314"
            strokeWidth="0.9"
            opacity="0.7"
          />
          {/* Jute Harvest Rope tying the sugarcane bundle */}
          <path d="M19 50 L31 53" stroke="#d97706" strokeWidth="2.8" strokeLinecap="round" />
          <path d="M19 52 L31 55" stroke="#92400e" strokeWidth="1.6" strokeLinecap="round" />
        </g>

        {/* Sculpted Walking Legs & Sandals */}
        <g className="festival-cow-leg leg-b">
          <path d="M35 88 Q36 99 39 111" fill="none" stroke="url(#pgSkin)" strokeWidth="4.2" strokeLinecap="round" />
          <ellipse cx="41" cy="112" rx="4.2" ry="2" fill="#451a03" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M29 88 Q27 99 25 111" fill="none" stroke="url(#pgSkinLight)" strokeWidth="4.4" strokeLinecap="round" />
          <ellipse cx="27" cy="112" rx="4.4" ry="2" fill="#78350f" />
        </g>

        {/* Flowing Veshti Drape with Pleats */}
        <path d="M22 69 Q31 70 40 69 L43 92 Q32 95 20 92 Z" fill="url(#pgVeshti)" stroke="#cbd5e1" strokeWidth="0.9" />
        <path d="M28 70 L27 92 M34 70 L35 92" stroke="#cbd5e1" strokeWidth="0.9" />
        <path d="M21 89 L42 89" stroke="#d97706" strokeWidth="1.5" />

        {/* Emerald Kurta Shirt & Natural Arms */}
        <path d="M22 50 C26 47, 36 47, 39 54 L40 70 L21 70 Z" fill="#15803d" stroke="#166534" strokeWidth="0.8" />
        <path d="M34 53 Q27 57 22 51" fill="none" stroke="url(#pgSkinLight)" strokeWidth="3.8" strokeLinecap="round" />

        {/* Sculpted Head, Hair, Nose Profile & Turban */}
        <circle cx="32" cy="40" r="6.2" fill="url(#pgSkinLight)" />
        <path d="M38 40 L40 41.5 L37.5 42.5" fill="#9c5627" />
        <circle cx="35.2" cy="39.2" r="0.9" fill="#0f172a" />
        <path d="M25 38 C25 30, 39 30, 39 37 C36 39, 28 39, 25 38 Z" fill="#dc2626" stroke="#991b1b" strokeWidth="0.9" />
        <path d="M26 35 Q32 33 38 35" fill="none" stroke="#facc15" strokeWidth="1.1" />
      </g>

      {/* ================= 2. WOMAN WITH OVERFLOWING PONGAL POT ================= */}
      <g className="festival-pongal-walker" style={{ animationDelay: "0.18s" }}>
        {/* Walking Legs & Anklets */}
        <g className="festival-cow-leg leg-a">
          <path d="M77 92 L81 112" stroke="url(#pgSkin)" strokeWidth="3.8" strokeLinecap="round" />
          <ellipse cx="83" cy="113" rx="3.8" ry="1.8" fill="#451a03" />
        </g>
        <g className="festival-cow-leg leg-b">
          <path d="M70 92 L67 112" stroke="url(#pgSkinLight)" strokeWidth="3.8" strokeLinecap="round" />
          <ellipse cx="69" cy="113" rx="3.8" ry="1.8" fill="#451a03" />
        </g>

        {/* Silk Pattu Saree Silhouette + Gold Zari Border + Pleats */}
        <path d="M64 56 C69 54, 78 54, 81 62 L87 96 Q74 99 61 95 Z" fill="url(#pgSaree)" stroke="#881337" strokeWidth="0.8" />
        <path d="M62 91 Q74 94 86 91" fill="none" stroke="#facc15" strokeWidth="2.4" />
        <path d="M72 72 L70 95 M76 72 L76 95 M80 72 L82 94" stroke="#9f1239" strokeWidth="0.8" opacity="0.7" />
        {/* Diagonal Gold Pallu Saree Drape */}
        <path d="M64 56 L82 74" stroke="#facc15" strokeWidth="2.4" strokeLinecap="round" />

        {/* Shaded Head, Hair Bun & Jasmine Garland */}
        <circle cx="74" cy="45" r="6" fill="url(#pgSkinLight)" />
        <path d="M68 41 C66 44, 65 48, 69 50 C71 46, 73 43, 68 41 Z" fill="#0f172a" />
        <circle cx="67.5" cy="45.5" r="3.4" fill="#0f172a" />
        <path d="M65.5 43 Q68 41 69.5 44.5 Q67 48 65.5 46" fill="none" stroke="#ffffff" strokeWidth="2.4" strokeLinecap="round" />
        <circle cx="77.2" cy="44" r="0.9" fill="#0f172a" />

        {/* Graceful Raised Arms Supporting Pot */}
        <path d="M64 59 Q58 49 62 36" fill="none" stroke="url(#pgSkinLight)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M80 59 Q88 49 84 36" fill="none" stroke="url(#pgSkin)" strokeWidth="3.2" strokeLinecap="round" />
        {/* Gold Bangles */}
        <circle cx="61" cy="39" r="1.4" fill="#facc15" />
        <circle cx="85" cy="39" r="1.4" fill="#facc15" />

        {/* Shaded Clay Pongal Pot with Turmeric Collar & Overflowing Rice Cream */}
        <g transform="translate(61, 13)">
          <path d="M8 5 Q6 -1 10 -4 M16 4 Q19 -2 15 -5" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" className="festival-pongal-steam" opacity="0.85" />
          <ellipse cx="12.5" cy="20" rx="10.5" ry="8.5" fill="url(#pgClayPot)" stroke="#7c2d12" strokeWidth="0.9" />
          {/* Clay rim */}
          <ellipse cx="12.5" cy="12" rx="7" ry="2.6" fill="#9a3412" />
          {/* Traditional Vibhuti/Kumkum stripes + Turmeric leaf wrap */}
          <path d="M5 17 Q12.5 21 20 17" fill="none" stroke="#16a34a" strokeWidth="2.4" strokeLinecap="round" />
          <path d="M6 21 Q12.5 24 19 21" fill="none" stroke="#fef3c7" strokeWidth="1.2" opacity="0.85" />
          <circle cx="12.5" cy="20" r="1.4" fill="#dc2626" />
          {/* Glossy Overflowing Sweet Pongal Foam */}
          <path
            d="M4.5 11.5 C6.5 5.5, 18.5 5.5, 20.5 11.5 C21.5 15, 18.5 18, 16 14 C14 19, 10.5 19, 9.5 14.5 C7.5 18, 3.5 15.5, 4.5 11.5 Z"
            fill="#fffdf5"
            stroke="#fde68a"
            strokeWidth="0.9"
          />
        </g>
      </g>

      {/* ================= 3. PERSON WALKING WITH SUGARCANE ================= */}
      <g className="festival-pongal-walker" style={{ animationDelay: "0.09s" }}>
        {/* Detailed Upright Segmented Sugarcane Pair with Arching Leaf Fountain */}
        <g>
          {/* Arching leaf blades */}
          <path d="M128 17 Q112 5 100 16 Q113 13 127 21 Z" fill="url(#pgCaneLeaf)" />
          <path d="M130 16 Q128 1 143 5 Q134 11 132 20 Z" fill="#22c55e" />
          <path d="M134 19 Q149 9 156 22 Q144 17 134 23 Z" fill="url(#pgCaneLeaf)" />
          <path d="M127 21 Q112 18 106 27 Q117 22 128 24 Z" fill="#15803d" />
          <path d="M135 21 Q148 20 151 31 Q141 25 133 25 Z" fill="#16a34a" />

          {/* Stalk 1 (Purple Karumbu) */}
          <path d="M122 86 L128 17" stroke="url(#pgCanePurple)" strokeWidth="4.4" strokeLinecap="round" />
          {/* Stalk 2 (Golden Green Cane) */}
          <path d="M127 87 L133 19" stroke="url(#pgCane)" strokeWidth="4.2" strokeLinecap="round" />

          {/* Crisp Segment Rings */}
          <path
            d="M121 76 L130 76.5 M122 65 L131 65.5 M123 54 L132 54.5 M124 43 L133 43.5 M125 32 L134 32.5 M126 22 L134 22.5"
            stroke="#fef08a"
            strokeWidth="1.4"
            strokeLinecap="round"
            opacity="0.92"
          />
          <path d="M121 56 L132 56.5" stroke="#d97706" strokeWidth="2.4" strokeLinecap="round" />
        </g>

        {/* Walking Legs */}
        <g className="festival-cow-leg leg-b">
          <path d="M119 90 L124 112" stroke="url(#pgSkin)" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="126" cy="113" rx="4" ry="1.9" fill="#451a03" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M112 90 L108 112" stroke="url(#pgSkinLight)" strokeWidth="4.2" strokeLinecap="round" />
          <ellipse cx="110" cy="113" rx="4.2" ry="1.9" fill="#78350f" />
        </g>

        <path d="M106 71 Q115 72 124 71 L126 93 Q115 95 104 93 Z" fill="url(#pgVeshti)" stroke="#cbd5e1" strokeWidth="0.9" />
        <path d="M106 53 C111 50, 120 50, 123 56 L123 72 L106 72 Z" fill="#ea580c" stroke="#c2410c" strokeWidth="0.8" />
        <circle cx="115" cy="43" r="5.8" fill="url(#pgSkinLight)" />
        <circle cx="118.2" cy="42.2" r="0.8" fill="#0f172a" />
        <path d="M108.5 41 C109 33, 121 33, 121.5 41 Z" fill="#facc15" stroke="#ca8a04" strokeWidth="0.8" />
        <path d="M119 57 Q125 60 128 56" fill="none" stroke="url(#pgSkinLight)" strokeWidth="3.4" strokeLinecap="round" />
      </g>

      {/* ================= 4. FARMER + RACING CART + SINGLE RACING COW ================= */}
      {/* Carved Wooden Yoke Pole */}
      <path d="M210 80 L335 53" stroke="url(#pgWood)" strokeWidth="5.2" strokeLinecap="round" />

      {/* Single Racing Bull (Shaded Kangayam White Bull) */}
      <g className="festival-pongal-bulls">
        <g className="festival-cow-tail">
          <path d="M271 62 Q257 63 251 79" fill="none" stroke="#94a3b8" strokeWidth="2.8" strokeLinecap="round" />
          <ellipse cx="250" cy="81" rx="2.8" ry="4.5" fill="#1e293b" transform="rotate(20 250 81)" />
        </g>

        {/* Far-side legs (shaded slate) */}
        <g className="festival-cow-leg leg-b">
          <path d="M279 77 Q273 91 268 98 L263 111" fill="none" stroke="#94a3b8" strokeWidth="6.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M263 111 L268 112" stroke="#0f172a" strokeWidth="4.6" strokeLinecap="round" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M331 75 Q337 89 341 97 L347 110" fill="none" stroke="#94a3b8" strokeWidth="5.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M347 110 L352 111" stroke="#0f172a" strokeWidth="4.6" strokeLinecap="round" />
        </g>

        {/* Anatomical White Bull Torso + High Hump + Underbelly Shade */}
        <path
          d="M270 68 C268 53, 286 49, 309 51 C316 37, 332 35, 342 47 L356 53 C359 64, 351 77, 337 80 C321 83, 289 83, 274 78 Z"
          fill="url(#pgKangayam)"
          stroke="#94a3b8"
          strokeWidth="1.1"
        />
        {/* Muscle & Belly Highlight/Shadow */}
        <path d="M279 76 Q306 82 335 76" fill="none" stroke="#94a3b8" strokeWidth="3.2" opacity="0.55" strokeLinecap="round" />
        <path d="M337 71 Q347 83 355 68" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.9" />
        {/* Silk Back Saddle Cloth (Festive Red/Gold Jallikattu/Rekla Blanket) */}
        <path d="M286 51 C294 49, 306 49, 313 52 L311 66 Q298 69 285 65 Z" fill="#dc2626" stroke="#facc15" strokeWidth="1.6" />

        {/* Near-side Muscular Thigh + Knee + Lower Leg + Split Hoof */}
        <g className="festival-cow-leg leg-a">
          <path d="M281 74 Q287 88 284 96 L280 111" fill="none" stroke="url(#pgKangayam)" strokeWidth="7.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M281 74 Q287 88 284 96 L280 111" fill="none" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M280 111 L286 112" stroke="#0f172a" strokeWidth="4.8" strokeLinecap="round" />
        </g>
        <g className="festival-cow-leg leg-b">
          <path d="M330 72 Q327 87 330 96 L334 111" fill="none" stroke="url(#pgKangayam)" strokeWidth="6.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M330 72 Q327 87 330 96 L334 111" fill="none" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M334 111 L340 112" stroke="#0f172a" strokeWidth="4.8" strokeLinecap="round" />
        </g>

        {/* Expressive Sculpted Cow Head, Ear, Pink Muzzle & Brass-Tipped Painted Horns */}
        <path d="M353 48 C364 47, 376 55, 379 63 C375 70, 363 70, 353 65 Z" fill="url(#pgKangayam)" stroke="#94a3b8" strokeWidth="1" />
        <path d="M357 52 L347 58 L355 60 Z" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.9" />
        <ellipse cx="375.5" cy="63" rx="4.8" ry="3.6" fill="#fbcfe8" stroke="#f472b6" strokeWidth="0.9" />
        <circle cx="376.5" cy="62" r="1" fill="#9d174d" />
        <circle cx="364" cy="56" r="2" fill="#0f172a" />
        <circle cx="364.7" cy="55.3" r="0.7" fill="#ffffff" />

        {/* Graceful Painted Crescent Horns + Brass Caps */}
        <path d="M358 49 Q366 25 381 29" fill="none" stroke="#dc2626" strokeWidth="4.2" strokeLinecap="round" />
        <circle cx="381" cy="29" r="2.6" fill="#facc15" />
        <path d="M353 49 Q357 29 371 31" fill="none" stroke="#16a34a" strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="371" cy="31" r="2.4" fill="#facc15" />

        {/* Garland + Gold Temple Bell */}
        <path d="M335 53 Q344 74 355 63" fill="none" stroke="#ec4899" strokeWidth="4.4" strokeLinecap="round" strokeDasharray="3.2 2.5" />
        <circle cx="345" cy="70" r="3.6" fill="#facc15" stroke="#92400e" strokeWidth="1" />
      </g>

      {/* Carved Wooden Neck Yoke */}
      <path d="M332 49 Q340 52 343 62" fill="none" stroke="url(#pgWood)" strokeWidth="5.4" strokeLinecap="round" />

      {/* Farmer Driving the Cart */}
      <g className="festival-pongal-farmer">
        <path d="M174 51 L157 35" stroke="url(#pgSkin)" strokeWidth="4.4" strokeLinecap="round" />
        <path d="M157 35 L142 22" stroke="#facc15" strokeWidth="2.2" strokeLinecap="round" />
        <path d="M175 49 C182 47, 189 49, 191 60 L192 75 L172 75 L174 55 Z" fill="url(#pgVeshti)" stroke="#cbd5e1" strokeWidth="1" />
        <path d="M174 51 L189 58" stroke="#15803d" strokeWidth="4.2" strokeLinecap="round" />
        <circle cx="183" cy="38" r="6.8" fill="url(#pgSkinLight)" />
        <circle cx="186.5" cy="37.2" r="0.9" fill="#0f172a" />
        <path d="M174.5 36 C175 26, 190 26, 191 36 Z" fill="url(#pgVeshti)" stroke="#f59e0b" strokeWidth="1.4" />
        <path d="M186 53 L203 57" stroke="url(#pgSkinLight)" strokeWidth="4.2" strokeLinecap="round" />
        {/* Taut Leather Reins */}
        <path d="M203 57 Q282 67 363 63" fill="none" stroke="#f59e0b" strokeWidth="1.9" strokeLinecap="round" />
      </g>

      {/* Teakwood Rekla Cart & Brass-Rimmed Spoked Wheel */}
      <g>
        <path d="M148 68 L216 68 L220 80 L150 80 Z" fill="url(#pgWood)" stroke="#451a03" strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M152 62 L210 62" stroke="#16a34a" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M156 62 L156 78 M182 62 L182 78 M208 62 L208 78" stroke="#451a03" strokeWidth="2.4" />
        <path d="M152 73 Q167 78 182 73 Q198 78 214 73" fill="none" stroke="#facc15" strokeWidth="2.2" />

        <g className="festival-pongal-wheel" style={{ transformOrigin: "182px 86px" }}>
          <circle cx="182" cy="86" r="21" fill="none" stroke="#451a03" strokeWidth="4.8" />
          <circle cx="182" cy="86" r="18" fill="none" stroke="#f59e0b" strokeWidth="1.6" />
          <line x1="182" y1="65" x2="182" y2="107" stroke="#78350f" strokeWidth="2.6" />
          <line x1="161" y1="86" x2="203" y2="86" stroke="#78350f" strokeWidth="2.6" />
          <line x1="167" y1="71" x2="197" y2="101" stroke="#78350f" strokeWidth="2.2" />
          <line x1="197" y1="71" x2="167" y2="101" stroke="#78350f" strokeWidth="2.2" />
          <circle cx="182" cy="86" r="4.6" fill="#facc15" stroke="#451a03" strokeWidth="1.4" />
        </g>
      </g>

      {/* ================= 5. HANDLER RUNNING IN FRONT LEADING THE COW ================= */}
      {/* Braided Red & Gold Lead Rope */}
      <path d="M372 67 Q395 77 413 64" fill="none" stroke="#dc2626" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="4.5 2.5" />

      <g className="festival-pongal-walker" style={{ animationDelay: "0.05s" }}>
        <g className="festival-cow-leg leg-b">
          <path d="M420 84 Q416 97 412 110" fill="none" stroke="url(#pgSkin)" strokeWidth="4.4" strokeLinecap="round" />
          <ellipse cx="414" cy="111" rx="4.4" ry="2" fill="#451a03" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M427 84 Q432 97 436 110" fill="none" stroke="url(#pgSkinLight)" strokeWidth="4.4" strokeLinecap="round" />
          <ellipse cx="438" cy="111" rx="4.4" ry="2" fill="#78350f" />
        </g>
        <path d="M416 69 Q425 70 433 69 L436 89 Q425 92 414 89 Z" fill="url(#pgVeshti)" stroke="#cbd5e1" strokeWidth="0.9" />
        <path d="M416 51 C421 48, 430 48, 432 55 L433 70 L416 70 Z" fill="#0d9488" stroke="#0f766e" strokeWidth="0.8" />
        <path d="M416 53 L432 61" stroke="#facc15" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="424.5" cy="41" r="6.2" fill="url(#pgSkinLight)" />
        <circle cx="428" cy="40.2" r="0.9" fill="#0f172a" />
        <path d="M417 39 C418 30, 431 30, 432 39 Z" fill="url(#pgVeshti)" stroke="#f59e0b" strokeWidth="1.4" />
        <path d="M418 58 L411 64" stroke="url(#pgSkin)" strokeWidth="3.8" strokeLinecap="round" />
        <path d="M430 56 L445 45" stroke="url(#pgSkinLight)" strokeWidth="3.8" strokeLinecap="round" />
      </g>
    </svg>
  );
}

function PatrioticMarchPastSvg() {
  return (
    <svg
      className="festival-patriotic-svg"
      viewBox="0 0 280 132"
      width="232"
      height="110"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="patGroundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="patTunic" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#1e3a8a" />
          <stop offset="52%" stopColor="#172554" />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
        <linearGradient id="patTrouser" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="55%" stopColor="#e2e8f0" />
          <stop offset="100%" stopColor="#94a3b8" />
        </linearGradient>
        <linearGradient id="patTrouserShade" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#cbd5e1" />
          <stop offset="100%" stopColor="#64748b" />
        </linearGradient>
        <linearGradient id="patSkin" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d48d56" />
          <stop offset="65%" stopColor="#9c5627" />
          <stop offset="100%" stopColor="#733915" />
        </linearGradient>
        <linearGradient id="patBrass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#a16207" />
        </linearGradient>
        <linearGradient id="patFlagShade" x1="0%" y1="0%" x2="100%" y2="30%">
          <stop offset="0%" stopColor="#ffffff" stopOpacity="0.18" />
          <stop offset="35%" stopColor="#0f172a" stopOpacity="0.12" />
          <stop offset="68%" stopColor="#ffffff" stopOpacity="0.2" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0.14" />
        </linearGradient>
      </defs>

      {/* Soft Cast Shadows under Marching Guards */}
      <ellipse cx="62" cy="121" rx="28" ry="5.5" fill="url(#patGroundShadow)" />
      <ellipse cx="148" cy="121" rx="30" ry="5.5" fill="url(#patGroundShadow)" />

      {/* ================= 1. FOLLOW-UP CEREMONIAL GUARD (MARCH PAST) ================= */}
      <g className="festival-march-body">
        {/* Far Leg with Articulated Knee & Polished Parade Boot */}
        <g className="festival-march-leg leg-b">
          <path d="M60 77 Q52 94 46 104 L39 116" fill="none" stroke="url(#patTrouserShade)" strokeWidth="7.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M37 115 L47 116.5 C48 117.5, 48 119.5, 46 119.5 L36 119 Z" fill="#0f172a" />
          <path d="M39 115.5 L45 116.5" stroke="#64748b" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Far Swinging Arm (March Past Back Swing) */}
        <g className="festival-march-arm arm-b">
          <path d="M65 46 Q74 52 84 55" fill="none" stroke="#1e3a8a" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="86" cy="55.5" rx="3.4" ry="2.6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.7" />
        </g>

        {/* Near High-Step March Past Leg + Crisp Trouser Crease & Shiny Boot */}
        <g className="festival-march-leg leg-a">
          <path d="M64 77 Q77 90 83 100 L89 116" fill="none" stroke="url(#patTrouser)" strokeWidth="7.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M65 78 Q76 90 82 100 L88 115" fill="none" stroke="#ffffff" strokeWidth="1.2" opacity="0.85" />
          {/* Polished Black Parade Boot with Specular Highlight */}
          <path d="M86 115 L97 116.5 C98 117.5, 98 119.5, 96 119.5 L85 119 Z" fill="#020617" />
          <path d="M89 116 L95 116.8" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Ceremonial Parade Tunic, Cross Sash, Medals, Brass Buttons & Belt */}
        <path
          d="M50 42 C56 39, 69 39, 73 48 L74 79 Q62 81 49 79 Z"
          fill="url(#patTunic)"
          stroke="#0f172a"
          strokeWidth="0.9"
        />
        {/* Tricolor Sash Across Chest */}
        <path d="M52 42 L72 68" stroke="#ea580c" strokeWidth="2.8" />
        <path d="M50 43 L70 69" stroke="#ffffff" strokeWidth="1.6" />
        <path d="M48 44 L68 70" stroke="#15803d" strokeWidth="2.4" />
        {/* Chest Medal Ribbon Bars */}
        <rect x="61" y="48" width="7.5" height="2.4" rx="0.5" fill="#f97316" />
        <rect x="61" y="50.4" width="7.5" height="2.2" rx="0.5" fill="#ffffff" />
        <rect x="61" y="52.6" width="7.5" height="2.2" rx="0.5" fill="#16a34a" />
        {/* Brass Tunic Buttons & Gold Epaulet + Lanyard */}
        <path d="M54 41 L68 41" stroke="url(#patBrass)" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M54 42 Q59 52 57 65" fill="none" stroke="#facc15" strokeWidth="1.2" opacity="0.9" />
        <circle cx="63" cy="57" r="1.1" fill="url(#patBrass)" />
        <circle cx="63" cy="62" r="1.1" fill="url(#patBrass)" />
        {/* Crisp White Ceremonial Belt + Ashoka Brass Buckle */}
        <rect x="49.5" y="68" width="24" height="4.4" rx="1" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.6" />
        <rect x="61" y="67.5" width="6" height="5.4" rx="1" fill="url(#patBrass)" />

        {/* Realistic Head Profile (Ear, Hair, Nose Bridge, Peaked Cap with Gold Band & Visor) */}
        <rect x="59" y="34" width="5" height="6" rx="2" fill="url(#patSkin)" />
        <circle cx="62" cy="28" r="7.2" fill="url(#patSkin)" />
        {/* Nose & Chin Contour */}
        <path d="M69 27.5 L71.2 29.5 L68.6 31" fill="#9c5627" />
        <path d="M55 24 C54 27, 54 31, 57 33 L59 27 Z" fill="#0f172a" />
        <circle cx="65.8" cy="27.2" r="1" fill="#0f172a" />
        {/* Ceremonial Peaked Cap with Gold Braid & Visor */}
        <path d="M53 25 C53 16.5, 69 16, 71 24 L76 26 L53 25.5 Z" fill="#172554" stroke="#0f172a" strokeWidth="0.8" />
        <path d="M53.5 24.2 L70.5 24.2" stroke="url(#patBrass)" strokeWidth="2.2" />
        <path d="M68 24.5 L76.5 26.2 L70 26.5 Z" fill="#020617" />
        <circle cx="62.5" cy="20.5" r="2" fill="url(#patBrass)" />

        {/* Near Sharp High-Swing March Past Arm + White Parade Glove */}
        <g className="festival-march-arm arm-a">
          <path d="M57 46 Q45 59 38 61 L31 54" fill="none" stroke="url(#patTunic)" strokeWidth="5.6" strokeLinecap="round" strokeLinejoin="round" />
          <ellipse cx="29.5" cy="53" rx="3.4" ry="2.6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.7" />
        </g>
      </g>

      {/* ================= 2. FLAG BEARER LEADING WITH INDIAN NATIONAL FLAG ================= */}
      <g className="festival-march-body">
        {/* Far Leg + Polished Boot */}
        <g className="festival-march-leg leg-b">
          <path d="M145 77 Q136 94 130 104 L123 116" fill="none" stroke="url(#patTrouserShade)" strokeWidth="7.4" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M121 115 L131 116.5 C132 117.5, 132 119.5, 130 119.5 L120 119 Z" fill="#0f172a" />
          <path d="M123 115.5 L129 116.5" stroke="#64748b" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Near High-Step March Past Leg + Crisp Boot */}
        <g className="festival-march-leg leg-a">
          <path d="M149 77 Q162 90 168 100 L174 116" fill="none" stroke="url(#patTrouser)" strokeWidth="7.8" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M150 78 Q161 90 167 100 L173 115" fill="none" stroke="#ffffff" strokeWidth="1.2" opacity="0.85" />
          <path d="M171 115 L182 116.5 C183 117.5, 183 119.5, 181 119.5 L170 119 Z" fill="#020617" />
          <path d="M174 116 L180 116.8" stroke="#94a3b8" strokeWidth="1" strokeLinecap="round" />
        </g>

        {/* Ceremonial Parade Tunic, Tricolor Sash, Medals & Belt */}
        <path
          d="M134 42 C140 39, 154 39, 158 48 L159 79 Q146 81 133 79 Z"
          fill="url(#patTunic)"
          stroke="#0f172a"
          strokeWidth="0.9"
        />
        <path d="M136 42 L156 68" stroke="#ea580c" strokeWidth="3" />
        <path d="M134 43 L154 69" stroke="#ffffff" strokeWidth="1.7" />
        <path d="M132 44 L152 70" stroke="#15803d" strokeWidth="2.6" />
        <rect x="145" y="48" width="7.5" height="2.4" rx="0.5" fill="#f97316" />
        <rect x="145" y="50.4" width="7.5" height="2.2" rx="0.5" fill="#ffffff" />
        <rect x="145" y="52.6" width="7.5" height="2.2" rx="0.5" fill="#16a34a" />
        <path d="M138 41 L152 41" stroke="url(#patBrass)" strokeWidth="2.8" strokeLinecap="round" />
        <path d="M138 42 Q143 52 141 65" fill="none" stroke="#facc15" strokeWidth="1.2" opacity="0.9" />
        <rect x="133.5" y="68" width="25" height="4.4" rx="1" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.6" />
        <rect x="146" y="67.5" width="6" height="5.4" rx="1" fill="url(#patBrass)" />
        {/* Flag Holster Cup Mounted on Belt */}
        <path d="M159 68 L165 68 L164 76 L158 76 Z" fill="#ffffff" stroke="#94a3b8" strokeWidth="0.7" />

        {/* Realistic Head Profile + Peaked Cap */}
        <rect x="143" y="34" width="5" height="6" rx="2" fill="url(#patSkin)" />
        <circle cx="146.5" cy="28" r="7.2" fill="url(#patSkin)" />
        <path d="M153.5 27.5 L155.7 29.5 L153.1 31" fill="#9c5627" />
        <path d="M139.5 24 C138.5 27, 138.5 31, 141.5 33 L143.5 27 Z" fill="#0f172a" />
        <circle cx="150.3" cy="27.2" r="1" fill="#0f172a" />
        <path d="M137.5 25 C137.5 16.5, 153.5 16, 155.5 24 L160.5 26 L137.5 25.5 Z" fill="#172554" stroke="#0f172a" strokeWidth="0.8" />
        <path d="M138 24.2 L155 24.2" stroke="url(#patBrass)" strokeWidth="2.2" />
        <path d="M152.5 24.5 L161 26.2 L154.5 26.5 Z" fill="#020617" />
        <circle cx="147" cy="20.5" r="2" fill="url(#patBrass)" />

        {/* Polished Chrome Flagstaff Anchored into Waist Holster + Brass Spear Finial & Red/Gold Cord Tassels */}
        <line x1="162" y1="73" x2="173" y2="9" stroke="#cbd5e1" strokeWidth="3.6" strokeLinecap="round" />
        <line x1="162.5" y1="73" x2="173.5" y2="9" stroke="#ffffff" strokeWidth="1.2" strokeLinecap="round" />
        <polygon points="173.5,2 170,10 177,10" fill="url(#patBrass)" stroke="#92400e" strokeWidth="0.6" />
        <circle cx="173" cy="11" r="2" fill="url(#patBrass)" />
        {/* Red & Gold Ornamental Spear Tassel */}
        <path d="M172 12 Q166 20 165 26 M172 12 Q170 21 170 27" fill="none" stroke="#dc2626" strokeWidth="1.6" strokeLinecap="round" />
        <circle cx="165" cy="27" r="1.4" fill="#facc15" />

        {/* Arms Steadying Ceremonial Flagpole in White Parade Gloves */}
        <path d="M151 47 L166 56" fill="none" stroke="url(#patTunic)" strokeWidth="5.4" strokeLinecap="round" />
        <ellipse cx="167" cy="56.5" rx="3.4" ry="2.6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.7" />
        <path d="M140 47 L168 41" fill="none" stroke="url(#patTunic)" strokeWidth="5.2" strokeLinecap="round" />
        <ellipse cx="169" cy="40.8" rx="3.4" ry="2.6" fill="#ffffff" stroke="#cbd5e1" strokeWidth="0.7" />

        {/* Gently Waving Silk Indian National Flag (Tiranga) with Gold Fringe */}
        <g className="festival-flag-wave" style={{ transformOrigin: "172px 13px" }}>
          <path d="M173 12 Q196 7 219 12 T265 11 L263 26 Q240 31 217 26 T170 27 Z" fill="#f97316" />
          <path d="M170 27 Q194 22 217 26 T263 26 L261 42 Q238 47 215 42 T168 43 Z" fill="#ffffff" />
          <path d="M168 43 Q192 38 215 42 T261 42 L259 58 Q236 63 213 58 T165 59 Z" fill="#15803d" />
          {/* 3D Cloth Fold Shading + Ceremonial Golden Border */}
          <path
            d="M173 12 Q196 7 219 12 T265 11 L259 58 Q236 63 213 58 T165 59 Z"
            fill="url(#patFlagShade)"
            stroke="#facc15"
            strokeWidth="1"
          />
          {/* Crisp Navy Blue 24-Spoke Ashoka Chakra */}
          <circle cx="216" cy="34.5" r="6.4" fill="none" stroke="#1e3a8a" strokeWidth="1.35" />
          <circle cx="216" cy="34.5" r="1.25" fill="#1e3a8a" />
          <path
            d="M216 28.2 L216 40.8 M209.7 34.5 L222.3 34.5 M211.5 30 L220.5 39 M220.5 30 L211.5 39 M212.8 28.9 L219.2 40.1 M219.2 28.9 L212.8 40.1 M210.4 31.3 L221.6 37.7 M221.6 31.3 L210.4 37.7 M210.4 37.7 L221.6 31.3 M214.2 28.4 L217.8 40.6 M217.8 28.4 L214.2 40.6"
            stroke="#1e3a8a"
            strokeWidth="0.55"
          />
        </g>
      </g>
    </svg>
  );
}

function HoliCelebrationSvg() {
  return (
    <svg
      className="festival-holi-svg"
      viewBox="0 0 285 130"
      width="238"
      height="108"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="hlGroundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.28" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="hlWhiteCloth" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ffffff" />
          <stop offset="65%" stopColor="#f1f5f9" />
          <stop offset="100%" stopColor="#cbd5e1" />
        </linearGradient>
        <linearGradient id="hlSkin" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d48d56" />
          <stop offset="65%" stopColor="#9c5627" />
          <stop offset="100%" stopColor="#733915" />
        </linearGradient>
        <linearGradient id="hlBrass" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#fef08a" />
          <stop offset="50%" stopColor="#eab308" />
          <stop offset="100%" stopColor="#b45309" />
        </linearGradient>
        <radialGradient id="hlPinkCloud" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#ec4899" stopOpacity="0.72" />
          <stop offset="65%" stopColor="#f472b6" stopOpacity="0.35" />
          <stop offset="100%" stopColor="#ec4899" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hlCyanCloud" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#06b6d4" stopOpacity="0.68" />
          <stop offset="65%" stopColor="#22d3ee" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#06b6d4" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="hlGoldCloud" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#f59e0b" stopOpacity="0.68" />
          <stop offset="65%" stopColor="#fbbf24" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Radiant Swirling Gulal Color Clouds */}
      <circle cx="88" cy="34" r="24" fill="url(#hlPinkCloud)" className="festival-holi-puff" />
      <circle cx="132" cy="40" r="20" fill="url(#hlGoldCloud)" className="festival-holi-puff" style={{ animationDelay: "0.25s" }} />
      <circle cx="222" cy="38" r="26" fill="url(#hlCyanCloud)" className="festival-holi-puff" style={{ animationDelay: "0.12s" }} />

      {/* Ground Cast Shadows */}
      <ellipse cx="64" cy="118" rx="24" ry="5" fill="url(#hlGroundShadow)" />
      <ellipse cx="164" cy="118" rx="26" ry="5" fill="url(#hlGroundShadow)" />

      {/* ================= 1. CELEBRANT TOSSING GULAL FROM BRASS THALI ================= */}
      <g className="festival-holi-walker" style={{ animationDelay: "0.08s" }}>
        {/* Moving Stride Legs */}
        <g className="festival-cow-leg leg-b">
          <path d="M59 86 Q55 98 51 112" fill="none" stroke="url(#hlSkin)" strokeWidth="4.2" strokeLinecap="round" />
          <ellipse cx="53" cy="113" rx="4.2" ry="1.9" fill="#be185d" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M67 86 Q72 98 76 112" fill="none" stroke="url(#hlSkin)" strokeWidth="4.4" strokeLinecap="round" />
          <ellipse cx="78" cy="113" rx="4.4" ry="1.9" fill="#be185d" />
        </g>

        {/* White Festive Kurti Splashed with Pink, Cyan & Marigold Colors */}
        <path d="M52 46 C58 43, 69 43, 73 51 L78 90 Q63 94 49 89 Z" fill="url(#hlWhiteCloth)" stroke="#cbd5e1" strokeWidth="0.8" />
        {/* Colorful Holi splashes on white Kurti */}
        <circle cx="57" cy="60" r="4.8" fill="#ec4899" opacity="0.65" />
        <circle cx="69" cy="74" r="5.2" fill="#06b6d4" opacity="0.6" />
        <circle cx="58" cy="80" r="4.2" fill="#f59e0b" opacity="0.68" />
        <circle cx="66" cy="57" r="3.4" fill="#8b5cf6" opacity="0.58" />

        {/* Flowing Pink Dupatta Scarf Fluttering Behind */}
        <path d="M54 47 Q38 56 30 68 Q40 70 54 57 Z" fill="#ec4899" opacity="0.88" />
        <path d="M54 47 Q66 56 76 66" fill="none" stroke="#db2777" strokeWidth="3.2" strokeLinecap="round" />

        {/* Joyful Sculpted Face + Flowing Dark Hair + Gulal Cheek */}
        <path d="M57 29 C50 32, 46 42, 52 48 C56 44, 59 38, 57 29 Z" fill="#0f172a" />
        <circle cx="64" cy="33" r="6.8" fill="url(#hlSkin)" />
        <path d="M70.8 32.5 L72.8 34.5 L70.2 35.8" fill="#9c5627" />
        <circle cx="67.5" cy="32" r="0.9" fill="#0f172a" />
        <circle cx="65.8" cy="35" r="2.2" fill="#ec4899" opacity="0.85" />
        <path d="M58 28 C61 25, 68 25, 70 29 C65 28, 61 29, 58 28 Z" fill="#0f172a" />

        {/* Left Arm holding Brass Thali Plate with Gulal Mounds */}
        <path d="M68 51 L83 56" fill="none" stroke="url(#hlSkin)" strokeWidth="3.8" strokeLinecap="round" />
        <ellipse cx="90" cy="57" rx="11" ry="3.2" fill="url(#hlBrass)" stroke="#92400e" strokeWidth="0.7" />
        <path d="M82 55.5 Q86 49 90 55.5 Z" fill="#ec4899" />
        <path d="M87 55.5 Q91 48 95 55.5 Z" fill="#facc15" />
        <path d="M92 55.5 Q96 50 99 55.5 Z" fill="#06b6d4" />

        {/* Animated Right Arm Tossing Bright Gulal Sparkles */}
        <g className="festival-holi-arm">
          <path d="M61 50 Q73 39 84 31" fill="none" stroke="url(#hlSkin)" strokeWidth="3.8" strokeLinecap="round" />
          <g className="festival-holi-puff">
            <circle cx="91" cy="24" r="3.4" fill="#ec4899" />
            <circle cx="99" cy="29" r="3" fill="#facc15" />
            <circle cx="94" cy="17" r="2.6" fill="#06b6d4" />
            <circle cx="107" cy="21" r="2.8" fill="#8b5cf6" />
            <circle cx="103" cy="35" r="2.4" fill="#10b981" />
          </g>
        </g>
      </g>

      {/* ================= 2. CELEBRANT RUNNING WITH BRASS PICHKARI SPRAY ================= */}
      <g className="festival-holi-walker" style={{ animationDelay: "0s" }}>
        {/* Running Forward Legs */}
        <g className="festival-cow-leg leg-b">
          <path d="M155 86 Q147 98 140 112" fill="none" stroke="url(#hlWhiteCloth)" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="143" cy="113" rx="4.4" ry="2" fill="#78350f" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M164 86 Q173 97 179 112" fill="none" stroke="url(#hlWhiteCloth)" strokeWidth="5.6" strokeLinecap="round" />
          <ellipse cx="182" cy="113" rx="4.6" ry="2" fill="#451a03" />
        </g>

        {/* Splashed White Kurta + Turquoise Waist Scarf */}
        <path d="M150 45 C156 42, 169 42, 173 50 L175 86 Q161 89 148 86 Z" fill="url(#hlWhiteCloth)" stroke="#cbd5e1" strokeWidth="0.8" />
        <circle cx="157" cy="57" r="5" fill="#06b6d4" opacity="0.65" />
        <circle cx="168" cy="69" r="5.4" fill="#ec4899" opacity="0.62" />
        <circle cx="156" cy="76" r="4.4" fill="#8b5cf6" opacity="0.58" />
        <circle cx="166" cy="52" r="3.6" fill="#f59e0b" opacity="0.68" />
        {/* Bright Festive Gamcha / Scarf */}
        <path d="M151 47 L172 64" stroke="#f97316" strokeWidth="3.6" strokeLinecap="round" />

        {/* Smiling Sculpted Face + Saffron Headband + Hair */}
        <circle cx="162" cy="32" r="7" fill="url(#hlSkin)" />
        <path d="M169 31.5 L171.2 33.5 L168.6 34.8" fill="#9c5627" />
        <circle cx="165.8" cy="31" r="1" fill="#0f172a" />
        <circle cx="164" cy="34.2" r="2.2" fill="#06b6d4" opacity="0.82" />
        <path d="M155 29 C155 22, 168 22, 169 29 Z" fill="#0f172a" />
        <path d="M155 28 L169.5 29" stroke="#f97316" strokeWidth="2.8" strokeLinecap="round" />
        {/* Fluttering Headband Tails */}
        <path d="M155 28 Q145 25 140 31" fill="none" stroke="#f97316" strokeWidth="2.2" strokeLinecap="round" />

        {/* Arms Aiming Gleaming Brass Pichkari Water Gun */}
        <path d="M168 50 L185 52" fill="none" stroke="url(#hlSkin)" strokeWidth="4" strokeLinecap="round" />
        <path d="M156 51 L176 55" fill="none" stroke="url(#hlSkin)" strokeWidth="4" strokeLinecap="round" />

        {/* Brass Pichkari Cylinder + Plunger + Nozzle */}
        <g transform="rotate(-10 185 52)">
          <line x1="170" y1="53" x2="180" y2="53" stroke="#b45309" strokeWidth="2.6" strokeLinecap="round" />
          <circle cx="169" cy="53" r="2.4" fill="url(#hlBrass)" />
          <rect x="179" y="48.5" width="26" height="9" rx="2.5" fill="url(#hlBrass)" stroke="#92400e" strokeWidth="0.8" />
          <rect x="182" y="50" width="20" height="2" rx="1" fill="#ffffff" opacity="0.55" />
          <polygon points="205,50.5 213,52 213,54 205,55.5" fill="#d97706" stroke="#92400e" strokeWidth="0.6" />
        </g>

        {/* Continuously Streaming Multi-Color Pichkari Splash Jets */}
        <g className="festival-holi-splash">
          <path d="M212 47 Q236 33 266 42" fill="none" stroke="#ec4899" strokeWidth="3.4" strokeLinecap="round" strokeDasharray="8 5" className="festival-holi-jet" />
          <path d="M213 48 Q238 40 272 52" fill="none" stroke="#06b6d4" strokeWidth="2.8" strokeLinecap="round" strokeDasharray="7 5" className="festival-holi-jet" />
          <path d="M213 49 Q235 48 258 61" fill="none" stroke="#facc15" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="6 5" className="festival-holi-jet" />
          <circle cx="270" cy="40" r="3.2" fill="#ec4899" />
          <circle cx="276" cy="53" r="3.4" fill="#06b6d4" />
          <circle cx="264" cy="63" r="2.8" fill="#facc15" />
          <circle cx="254" cy="34" r="2.6" fill="#8b5cf6" />
          <circle cx="278" cy="46" r="2.2" fill="#10b981" />
        </g>
      </g>
    </svg>
  );
}

function DiwaliCrackersSvg() {
  return (
    <svg
      className="festival-diwali-svg"
      viewBox="0 0 295 134"
      width="248"
      height="112"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="dwGroundShadow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#0f172a" stopOpacity="0.32" />
          <stop offset="100%" stopColor="#0f172a" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dwFireworkGold" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fef9c3" stopOpacity="0.9" />
          <stop offset="45%" stopColor="#f59e0b" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#f59e0b" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="dwFireworkRose" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor="#fbcfe8" stopOpacity="0.9" />
          <stop offset="45%" stopColor="#ec4899" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#db2777" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="dwSkin" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#d48d56" />
          <stop offset="65%" stopColor="#9c5627" />
          <stop offset="100%" stopColor="#733915" />
        </linearGradient>
        <linearGradient id="dwLehenga" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#f59e0b" />
          <stop offset="55%" stopColor="#d97706" />
          <stop offset="100%" stopColor="#92400e" />
        </linearGradient>
        <linearGradient id="dwKurta" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#8b5cf6" />
          <stop offset="55%" stopColor="#6d28d9" />
          <stop offset="100%" stopColor="#4c1d95" />
        </linearGradient>
        <linearGradient id="dwAnarCone" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#ef4444" />
          <stop offset="55%" stopColor="#b91c1c" />
          <stop offset="100%" stopColor="#7f1d1d" />
        </linearGradient>
      </defs>

      {/* ========= 1. BLOOMING AERIAL FIREWORKS / CRACKERS ========= */}
      <g className="festival-diwali-firework" transform="translate(52, 26)">
        <circle cx="0" cy="0" r="22" fill="url(#dwFireworkRose)" />
        <path
          d="M0 -18 L0 18 M-18 0 L18 0 M-13 -13 L13 13 M13 -13 L-13 13 M-7 -16 L7 16 M7 -16 L-7 16 M-16 -7 L16 7 M16 -7 L-16 7"
          stroke="#f472b6"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle cx="0" cy="-19" r="1.8" fill="#fef08a" />
        <circle cx="19" cy="0" r="1.8" fill="#fef08a" />
        <circle cx="-14" cy="-14" r="1.8" fill="#fef08a" />
        <circle cx="14" cy="14" r="1.8" fill="#fef08a" />
      </g>

      <g className="festival-diwali-firework" style={{ animationDelay: "0.35s" }} transform="translate(244, 24)">
        <circle cx="0" cy="0" r="24" fill="url(#dwFireworkGold)" />
        <path
          d="M0 -20 L0 20 M-20 0 L20 0 M-14 -14 L14 14 M14 -14 L-14 14 M-8 -18 L8 18 M8 -18 L-8 18"
          stroke="#facc15"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
        <circle cx="0" cy="-21" r="2" fill="#ffffff" />
        <circle cx="21" cy="0" r="2" fill="#ffffff" />
        <circle cx="-15" cy="-15" r="2" fill="#fb7185" />
        <circle cx="15" cy="-15" r="2" fill="#38bdf8" />
        <circle cx="-15" cy="15" r="2" fill="#fb7185" />
      </g>

      {/* Sky Rocket Launching Diagonal Up-Right */}
      <g transform="translate(256, 62) rotate(-25)">
        <path d="M0 10 L0 32" stroke="#f59e0b" strokeWidth="2.4" strokeLinecap="round" strokeDasharray="4 4" className="festival-diwali-jet" />
        <rect x="-3.5" y="-6" width="7" height="15" rx="1.5" fill="#dc2626" stroke="#facc15" strokeWidth="0.9" />
        <polygon points="0,-14 -5,-6 5,-6" fill="#facc15" />
        <circle cx="0" cy="11" r="3" fill="#fef08a" className="festival-diwali-spark" />
      </g>

      {/* Soft Cast Shadows */}
      <ellipse cx="64" cy="121" rx="25" ry="5" fill="url(#dwGroundShadow)" />
      <ellipse cx="144" cy="121" rx="24" ry="5" fill="url(#dwGroundShadow)" />
      <ellipse cx="212" cy="121" rx="18" ry="4.5" fill="url(#dwGroundShadow)" />

      {/* ================= 2. WOMAN WITH GLOWING DIYA & SPARKLER (PHULJHARI) ================= */}
      <g className="festival-holi-walker" style={{ animationDelay: "0.06s" }}>
        <g className="festival-cow-leg leg-b">
          <path d="M58 94 L53 116" stroke="url(#dwSkin)" strokeWidth="3.8" strokeLinecap="round" />
          <ellipse cx="55" cy="117" rx="4" ry="1.8" fill="#7c2d12" />
        </g>
        <g className="festival-cow-leg leg-a">
          <path d="M68 94 L73 116" stroke="url(#dwSkin)" strokeWidth="4" strokeLinecap="round" />
          <ellipse cx="75" cy="117" rx="4.2" ry="1.8" fill="#7c2d12" />
        </g>

        {/* Gold Silk Lehenga & Crimson Veil */}
        <path d="M53 56 C59 54, 69 54, 73 62 L81 98 Q64 102 47 98 Z" fill="url(#dwLehenga)" stroke="#92400e" strokeWidth="0.9" />
        <path d="M49 93 Q64 96 79 93" fill="none" stroke="#fef08a" strokeWidth="2.4" />
        <path d="M54 57 L74 75" stroke="#dc2626" strokeWidth="3" strokeLinecap="round" />

        {/* Hair Bun + Smiling Face */}
        <path d="M56 36 C51 40, 49 48, 55 51 Z" fill="#0f172a" />
        <circle cx="64" cy="41" r="6.5" fill="url(#dwSkin)" />
        <circle cx="67.5" cy="40" r="0.9" fill="#0f172a" />
        <circle cx="67" cy="37.8" r="1" fill="#dc2626" />

        {/* Left Hand Holding Lit Clay Diya (Oil Lamp) */}
        <path d="M55 61 L42 64" fill="none" stroke="url(#dwSkin)" strokeWidth="3.2" strokeLinecap="round" />
        <path d="M35 64 Q42 70 49 64 Z" fill="#b45309" stroke="#78350f" strokeWidth="0.8" />
        <path d="M42 64 Q39 58 42 54 Q45 58 42 64 Z" fill="#facc15" className="festival-diwali-spark" />

        {/* Right Raised Arm Holding Sparkling Phuljhari Cracker */}
        <path d="M70 61 L88 49" fill="none" stroke="url(#dwSkin)" strokeWidth="3.4" strokeLinecap="round" />
        <line x1="88" y1="49" x2="105" y2="38" stroke="#cbd5e1" strokeWidth="1.8" strokeLinecap="round" />
        <g className="festival-diwali-spark" transform="translate(105, 38)">
          <circle cx="0" cy="0" r="9" fill="url(#dwFireworkGold)" />
          <path d="M0 -8 L0 8 M-8 0 L8 0 M-6 -6 L6 6 M6 -6 L-6 6" stroke="#fef08a" strokeWidth="1.6" strokeLinecap="round" />
          <circle cx="0" cy="0" r="2.6" fill="#ffffff" />
        </g>
      </g>

      {/* ================= 3. YOUTH LIGHTING GROUND ANAR (FLOWERPOT CRACKER) ================= */}
      <g className="festival-holi-walker" style={{ animationDelay: "0s" }}>
        <g className="festival-cow-leg leg-a">
          <path d="M136 90 L129 116" stroke="#ffffff" strokeWidth="5.2" strokeLinecap="round" />
          <ellipse cx="132" cy="117" rx="4.4" ry="1.9" fill="#451a03" />
        </g>
        <g className="festival-cow-leg leg-b">
          <path d="M148 90 L156 116" stroke="#e2e8f0" strokeWidth="5.4" strokeLinecap="round" />
          <ellipse cx="159" cy="117" rx="4.6" ry="1.9" fill="#451a03" />
        </g>

        {/* Royal Purple Festive Kurta + Gold Borders */}
        <path d="M131 50 C138 47, 150 47, 154 55 L156 91 Q142 94 129 91 Z" fill="url(#dwKurta)" stroke="#4c1d95" strokeWidth="0.9" />
        <path d="M133 52 L152 72" stroke="#facc15" strokeWidth="2.4" strokeLinecap="round" />

        {/* Head Profile + Festive Smile */}
        <circle cx="143" cy="38" r="6.8" fill="url(#dwSkin)" />
        <path d="M149.8 37.5 L151.8 39.5 L149.3 40.8" fill="#9c5627" />
        <circle cx="146.5" cy="37" r="0.95" fill="#0f172a" />
        <path d="M136 35 C136 28, 149 28, 150 35 Z" fill="#0f172a" />

        {/* Reaching Arm with Spark Stick toward Ground Anar Fountain */}
        <path d="M151 56 L176 74" fill="none" stroke="url(#dwSkin)" strokeWidth="3.6" strokeLinecap="round" />
        <line x1="176" y1="74" x2="195" y2="82" stroke="#cbd5e1" strokeWidth="1.6" strokeLinecap="round" />
      </g>

      {/* ================= 4. ERUPTING DIWALI ANAR (FLOWERPOT CRACKER) ================= */}
      <g>
        {/* Golden Fountain Plume Shooting Upward */}
        <g className="festival-diwali-anar">
          <path d="M212 96 Q200 66 186 42" fill="none" stroke="#facc15" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="6 4" className="festival-diwali-jet" />
          <path d="M212 96 Q211 58 212 24" fill="none" stroke="#fef08a" strokeWidth="3" strokeLinecap="round" strokeDasharray="7 4" className="festival-diwali-jet" />
          <path d="M212 96 Q224 66 238 44" fill="none" stroke="#f97316" strokeWidth="2.6" strokeLinecap="round" strokeDasharray="6 4" className="festival-diwali-jet" />
          <circle cx="186" cy="40" r="2.4" fill="#fef08a" />
          <circle cx="212" cy="21" r="2.8" fill="#ffffff" />
          <circle cx="239" cy="42" r="2.4" fill="#fb7185" />
          <circle cx="198" cy="54" r="2" fill="#facc15" />
          <circle cx="226" cy="56" r="2" fill="#facc15" />
        </g>

        {/* Stripped Red & Gold Conical Anar Base */}
        <polygon points="212,95 201,118 223,118" fill="url(#dwAnarCone)" stroke="#7f1d1d" strokeWidth="0.9" />
        <path d="M206 108 L218 108 M203 114 L221 114" stroke="#facc15" strokeWidth="1.6" />
        <circle cx="212" cy="95" r="3.4" fill="#fef08a" className="festival-diwali-spark" />
      </g>
    </svg>
  );
}

const REPLAYABLE_FESTIVALS = new Set([
  "christmas",
  "new_year",
  "pongal",
  "republic_day",
  "independence_day",
  "holi",
  "diwali",
]);

/**
 * Shows the active festival wishes, with festive flyby animations for major holidays.
 */
export default function FestivalAnimations() {
  const { activeFestival } = useFestivalTheme();
  const [minimized, setMinimized] = useState(false);
  const [minimizing, setMinimizing] = useState(false);
  const [flyKey, setFlyKey] = useState(0);
  const now = new Date();
  const newYearNumber = now.getMonth() >= 10 ? now.getFullYear() + 1 : now.getFullYear();

  useEffect(() => {
    setMinimized(false);
    setMinimizing(false);
    setFlyKey((k) => k + 1);
  }, [activeFestival?.id]);

  // Auto-close the festival wishes popup after 5 seconds for all festivals
  useEffect(() => {
    if (!activeFestival?.id || minimized || minimizing) return undefined;

    const timeoutId = window.setTimeout(() => setMinimizing(true), 5_000);
    return () => window.clearTimeout(timeoutId);
  }, [activeFestival?.id, minimized, minimizing]);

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
  const rawWish = FESTIVAL_WISHES[festId] || {
    headline: activeFestival.greeting,
    subline: activeFestival.badge,
    pill: `${activeFestival.emoji} ${activeFestival.greeting}`,
  };
  const wish =
    festId === "new_year"
      ? {
          ...rawWish,
          headline: `Happy New Year ${newYearNumber}!`,
          pill: `🎆 Happy New Year ${newYearNumber}!`,
        }
      : rawWish;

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

      {/* New Year Shooting Star Fast Flyby Banner */}
      {festId === "new_year" && (
        <div key={`ny-star-${flyKey}`} className="festival-ny-star-flyby" aria-hidden="true">
          <span className="festival-ny-star-tail" />
          <span className="festival-ny-star-sparkles">✦ ✧ ★</span>
          <span className="festival-ny-star-head">
            <NewYearShootingStarSvg />
          </span>
          <span className="festival-ny-star-tag">Happy New Year {newYearNumber}!</span>
        </div>
      )}

      {/* Pongal Bullock / Cow Cart Race Flyby Banner */}
      {festId === "pongal" && (
        <div key={`pongal-cart-${flyKey}`} className="festival-pongal-flyby" aria-hidden="true">
          <span className="festival-pongal-flyby-trail">🌾✨</span>
          <span className="festival-pongal-flyby-cart">
            <PongalBullockCartSvg />
          </span>
          <span className="festival-pongal-flyby-tag">Happy Pongal!</span>
        </div>
      )}

      {/* Republic Day / Independence Day National Flag March Past Banner */}
      {(festId === "republic_day" || festId === "independence_day") && (
        <div key={`patriotic-march-${flyKey}`} className="festival-patriotic-flyby" aria-hidden="true">
          <span className="festival-patriotic-trail">🇮🇳✨</span>
          <span className="festival-patriotic-scene">
            <PatrioticMarchPastSvg />
          </span>
          <span className="festival-patriotic-tag">
            {festId === "republic_day" ? "Happy Republic Day!" : "Happy Independence Day!"}
          </span>
        </div>
      )}

      {/* Holi Color & Pichkari Parade Banner */}
      {festId === "holi" && (
        <div key={`holi-parade-${flyKey}`} className="festival-holi-flyby" aria-hidden="true">
          <span className="festival-holi-trail">🎨💦</span>
          <span className="festival-holi-scene">
            <HoliCelebrationSvg />
          </span>
          <span className="festival-holi-tag">Happy Holi!</span>
        </div>
      )}

      {/* Diwali Crackers, Fireworks & Diya Parade Banner */}
      {festId === "diwali" && (
        <div key={`diwali-parade-${flyKey}`} className="festival-diwali-flyby" aria-hidden="true">
          <span className="festival-diwali-trail">🪔✨</span>
          <span className="festival-diwali-scene">
            <DiwaliCrackersSvg />
          </span>
          <span className="festival-diwali-tag">Happy Diwali!</span>
        </div>
      )}

      {/* Animated Christmas character or festival wishes */}
      {minimized ? (
        <button
          type="button"
          className={`festival-mascot-pill festival-pill-${festId}`}
          onClick={() => {
            setMinimized(false);
            if (REPLAYABLE_FESTIVALS.has(festId)) {
              setFlyKey((k) => k + 1);
            }
          }}
          title={REPLAYABLE_FESTIVALS.has(festId) ? "Show festival greeting animation" : "Show festival wishes"}
        >
          <span>{wish.pill}</span>
        </button>
      ) : (
        <aside className={`festival-mascot-card festival-mascot-${festId}${minimizing ? " is-minimizing" : ""}`} aria-label={wish.headline}>
          <button
            type="button"
            className="festival-mascot-close"
            onClick={() => setMinimizing(true)}
            aria-label="Hide festival wishes"
            title="Hide"
          >
            <X size={13} />
          </button>

          <div
            className="festival-mascot-avatar"
            onClick={REPLAYABLE_FESTIVALS.has(festId) ? () => setFlyKey((k) => k + 1) : undefined}
            title={REPLAYABLE_FESTIVALS.has(festId) ? "Click to replay festive animation" : undefined}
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
