"use client";

import { useId } from "react";

interface SpeakerSilhouetteProps {
  accent: string;
}

/**
 * A deliberately graphic speaker silhouette for the Billboard study.
 * It exists so the oversized word can sit *behind* a foreground subject
 * without shipping any stock footage or pretending to be real output.
 */
export function SpeakerSilhouette({ accent }: SpeakerSilhouetteProps) {
  const uid = useId().replace(/[:]/g, "");

  return (
    <svg
      viewBox="0 0 360 640"
      preserveAspectRatio="xMidYMax slice"
      className="pointer-events-none absolute inset-0 z-20 h-full w-full"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={`${uid}-skin`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#4a2e21" />
          <stop offset="0.55" stopColor="#2a1912" />
          <stop offset="1" stopColor="#170d0a" />
        </linearGradient>
        <linearGradient id={`${uid}-shirt`} x1="0" y1="0" x2="0.8" y2="1">
          <stop offset="0" stopColor="#2b2420" />
          <stop offset="0.5" stopColor="#181310" />
          <stop offset="1" stopColor="#0d0908" />
        </linearGradient>
        <linearGradient id={`${uid}-hair`} x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0" stopColor="#1d1411" />
          <stop offset="1" stopColor="#0b0706" />
        </linearGradient>
        <linearGradient id={`${uid}-rim`} x1="0" y1="0" x2="1" y2="0.3">
          <stop offset="0" stopColor={accent} stopOpacity="0.95" />
          <stop offset="0.55" stopColor={accent} stopOpacity="0.35" />
          <stop offset="1" stopColor={accent} stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${uid}-mic`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#2f2b28" />
          <stop offset="0.45" stopColor="#131110" />
          <stop offset="1" stopColor="#070606" />
        </linearGradient>
        <radialGradient id={`${uid}-shadow`} cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#000000" stopOpacity="0.55" />
          <stop offset="1" stopColor="#000000" stopOpacity="0" />
        </radialGradient>
      </defs>

      {/* Soft contact shadow behind the shoulders */}
      <ellipse cx="180" cy="566" rx="190" ry="120" fill={`url(#${uid}-shadow)`} />

      {/* Microphone stand (behind torso edge) */}
      <rect x="262" y="452" width="9" height="190" rx="4.5" fill="#0a0909" />
      <rect x="252" y="634" width="29" height="10" rx="5" fill="#0a0909" />

      {/* Shoulders & torso */}
      <path
        d="M 2 640 C 12 548 74 512 138 492 L 150 456 H 210 L 222 492 C 286 512 348 548 358 640 Z"
        fill={`url(#${uid}-shirt)`}
      />
      {/* Jacket seam + collar */}
      <path d="M 150 456 L 180 506 L 210 456 L 196 450 H 164 Z" fill="#0c0908" />
      <path
        d="M 154 458 L 180 502 L 206 458"
        fill="none"
        stroke="#3a312b"
        strokeWidth="2"
        strokeLinejoin="round"
        opacity="0.7"
      />
      <path d="M 148 494 C 142 548 140 598 142 640" fill="none" stroke="#312923" strokeWidth="2" opacity="0.55" />
      <path d="M 214 494 C 220 548 222 598 220 640" fill="none" stroke="#312923" strokeWidth="2" opacity="0.45" />

      {/* Neck */}
      <path d="M 153 398 H 207 V 446 C 207 466 194 476 180 476 C 166 476 153 466 153 446 Z" fill={`url(#${uid}-skin)`} />
      <path d="M 153 420 C 166 436 194 436 207 420 V 446 C 207 466 194 476 180 476 C 166 476 153 466 153 446 Z" fill="#150c09" opacity="0.55" />

      {/* Ears */}
      <ellipse cx="121" cy="344" rx="9" ry="17" fill="#2b1a13" />
      <ellipse cx="239" cy="344" rx="9" ry="17" fill="#22140f" />

      {/* Head */}
      <ellipse cx="180" cy="334" rx="57" ry="72" fill={`url(#${uid}-skin)`} />
      {/* Hair */}
      <path
        d="M 120 344 C 111 282 140 246 180 246 C 222 246 251 282 240 346 C 236 314 224 288 180 288 C 143 288 127 308 120 344 Z"
        fill={`url(#${uid}-hair)`}
      />
      <path d="M 122 338 C 118 352 120 368 128 378 L 130 340 Z" fill="#150e0b" />
      <path d="M 238 338 C 242 352 240 368 232 378 L 230 340 Z" fill="#150e0b" />

      {/* Rim light from the left */}
      <path
        d="M 126 324 C 122 350 132 382 154 402"
        fill="none"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="5"
        strokeLinecap="round"
        opacity="0.8"
      />
      <path
        d="M 133 286 C 150 260 178 256 200 262"
        fill="none"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="4"
        strokeLinecap="round"
        opacity="0.65"
      />
      <path
        d="M 26 616 C 46 554 92 522 140 504"
        fill="none"
        stroke={`url(#${uid}-rim)`}
        strokeWidth="4"
        strokeLinecap="round"
        opacity="0.5"
      />

      {/* Subtle face shading — kept abstract, no uncanny features */}
      <path d="M 180 288 C 160 300 146 322 144 350 C 156 334 170 322 180 318 Z" fill="#ffffff" opacity="0.045" />
      <ellipse cx="204" cy="364" rx="22" ry="30" fill="#000000" opacity="0.16" />

      {/* Microphone */}
      <rect x="248" y="380" width="40" height="106" rx="20" fill={`url(#${uid}-mic)`} />
      <rect x="248" y="380" width="40" height="106" rx="20" fill="none" stroke="#3b3531" strokeWidth="1.5" />
      {[396, 407, 418, 429].map((y) => (
        <line key={y} x1="257" y1={y} x2="279" y2={y} stroke="#4a433d" strokeWidth="1.6" opacity="0.7" />
      ))}
      <rect x="248" y="462" width="40" height="5" fill={accent} opacity="0.85" />
      <rect x="256" y="486" width="24" height="9" rx="4.5" fill="#0b0a0a" />
    </svg>
  );
}
