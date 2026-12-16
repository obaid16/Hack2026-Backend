'use client';

import Image from 'next/image';

export function ExportMateLogo({ variant = 'light', collapsed = false, className = '' }) {
  if (variant === 'light' && !collapsed) {
    return (
      <div className={`inline-flex items-center ${className}`}>
        <Image
          src="/brand/exportmate-logo.png"
          alt="ExportMate AI — AI-Powered Export Operations"
          width={210}
          height={64}
          className="h-11 w-auto object-contain"
          priority
        />
      </div>
    );
  }

  return (
    <div className={`inline-flex items-center gap-2.5 ${className}`}>
      <svg
        viewBox="0 0 48 48"
        className="h-9 w-9 shrink-0"
        fill="none"
        aria-hidden="true"
      >
        <rect
          width="48"
          height="48"
          rx="11"
          fill={variant === 'dark' ? '#102B50' : '#082B4C'}
        />
        {/* Crisp stylized E + Maritime hull + Teal flight arc */}
        <path
          d="M11 14H28V18.5H16V22.5H25V26.5H16V31.5H29V36H11V14Z"
          fill="#FFFFFF"
          fillOpacity="0.92"
        />
        <path
          d="M7 33C15 31 24 23 33 13"
          stroke="#08B6A5"
          strokeWidth="3"
          strokeLinecap="round"
        />
        <path
          d="M32 10L39 11L36 17L34 14L32 10Z"
          fill="#08B6A5"
        />
        <path
          d="M15 36.5C21 38.5 29 38.5 36 35.5"
          stroke="#08B6A5"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>

      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div className="flex items-baseline gap-1 text-[16px] font-bold tracking-tight">
            <span className={variant === 'dark' ? 'text-white' : 'text-[#082B4C]'}>
              ExportMate
            </span>
            <span className="text-[#08B6A5]">AI</span>
          </div>
          <p
            className={`truncate text-[9px] font-semibold uppercase tracking-[0.14em] ${
              variant === 'dark' ? 'text-slate-300' : 'text-[#718096]'
            }`}
          >
            Export Operations
          </p>
        </div>
      )}
    </div>
  );
}

export function MaritimeHeroArtwork({ className = '' }) {
  return (
    <svg
      viewBox="0 0 420 220"
      className={className}
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#082B4C" stopOpacity="0.12" />
          <stop offset="100%" stopColor="#08B6A5" stopOpacity="0.18" />
        </linearGradient>
        <linearGradient id="waveGrad" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#08B6A5" stopOpacity="0.85" />
          <stop offset="100%" stopColor="#078F85" stopOpacity="0.95" />
        </linearGradient>
      </defs>

      <rect width="420" height="220" rx="16" fill="url(#skyGrad)" />

      {/* Ascending airplane + route trail */}
      <path
        d="M36 66C115 56 190 42 290 26"
        stroke="#08B6A5"
        strokeWidth="2"
        strokeDasharray="5 5"
      />
      <path
        d="M294 22L312 18L304 29L299 26L294 22Z"
        fill="#082B4C"
      />

      {/* Port gantry cranes */}
      <g opacity="0.85">
        <path d="M295 162V72H370M338 72V162M295 104H370" stroke="#102B50" strokeWidth="3.5" />
        <path d="M242 162V86H286V162" stroke="#082B4C" strokeWidth="2.5" opacity="0.7" />
      </g>

      {/* Container stacks on vessel */}
      <rect x="112" y="128" width="32" height="14" rx="2" fill="#08B6A5" />
      <rect x="148" y="128" width="32" height="14" rx="2" fill="#082B4C" />
      <rect x="184" y="128" width="32" height="14" rx="2" fill="#078F85" />
      <rect x="126" y="112" width="32" height="14" rx="2" fill="#102B50" />
      <rect x="162" y="112" width="32" height="14" rx="2" fill="#08B6A5" />

      {/* Bridge */}
      <path d="M218 112H242V142H218V112Z" fill="#082B4C" />
      <rect x="223" y="118" width="14" height="5" rx="1" fill="#DDF7F2" />

      {/* Ship hull */}
      <path
        d="M78 142H260L246 172H94L78 142Z"
        fill="#061D35"
      />

      {/* Ocean waves */}
      <path
        d="M0 176C45 164 85 186 135 174C185 162 230 186 285 174C340 162 375 184 420 172V220H0V176Z"
        fill="url(#waveGrad)"
      />
      <path
        d="M0 190C60 180 120 202 185 188C250 174 325 202 420 188V220H0V190Z"
        fill="#082B4C"
        fillOpacity="0.9"
      />
    </svg>
  );
}
