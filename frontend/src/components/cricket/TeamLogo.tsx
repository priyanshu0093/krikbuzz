import type { ReactNode } from 'react';

interface TeamLogoProps {
  shortName: string;
  name: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_CLASSES = {
  sm: 'h-7 w-7 text-[10px]',
  md: 'h-9 w-9 text-xs',
  lg: 'h-11 w-11 text-sm',
};

const PALETTE = [
  'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
  'bg-sky-500/15 text-sky-400 border-sky-500/30',
  'bg-amber-500/15 text-amber-400 border-amber-500/30',
  'bg-indigo-500/15 text-indigo-400 border-indigo-500/30',
];

function pickColor(key: string): string {
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) | 0;
  }
  return PALETTE[Math.abs(hash) % PALETTE.length] ?? PALETTE[0]!;
}

type CountryCode =
  | 'IND'
  | 'AUS'
  | 'ENG'
  | 'SA'
  | 'PAK'
  | 'NZ'
  | 'SL'
  | 'WI'
  | 'BAN'
  | 'AFG'
  | 'IRE'
  | 'ZIM'
  | 'SCO'
  | 'NED'
  | 'NEP'
  | 'OMA'
  | 'UAE'
  | 'USA';

const NAME_TO_COUNTRY: Array<[RegExp, CountryCode]> = [
  [/\bindia\b/i, 'IND'],
  [/\baustralia\b/i, 'AUS'],
  [/\bengland\b/i, 'ENG'],
  [/\bsouth africa\b/i, 'SA'],
  [/\bpakistan\b/i, 'PAK'],
  [/\bnew zealand\b/i, 'NZ'],
  [/\bsri lanka\b/i, 'SL'],
  [/\bwest indies\b/i, 'WI'],
  [/\bbangladesh\b/i, 'BAN'],
  [/\bafghanistan\b/i, 'AFG'],
  [/\bireland\b/i, 'IRE'],
  [/\bzimbabwe\b/i, 'ZIM'],
  [/\bscotland\b/i, 'SCO'],
  [/\bnetherlands\b/i, 'NED'],
  [/\bnepal\b/i, 'NEP'],
  [/\boman\b/i, 'OMA'],
  [/\bunited arab emirates\b|\buae\b/i, 'UAE'],
  [/\bunited states\b|\busa\b/i, 'USA'],
];

const SHORT_TO_COUNTRY: Record<string, CountryCode> = {
  IND: 'IND',
  AUS: 'AUS',
  ENG: 'ENG',
  SA: 'SA',
  RSA: 'SA',
  PAK: 'PAK',
  NZ: 'NZ',
  SL: 'SL',
  WI: 'WI',
  WIN: 'WI',
  BAN: 'BAN',
  AFG: 'AFG',
  IRE: 'IRE',
  ZIM: 'ZIM',
  SCO: 'SCO',
  NED: 'NED',
  NEP: 'NEP',
  OMA: 'OMA',
  UAE: 'UAE',
  USA: 'USA',
};

function resolveCountryCode(shortName: string, name: string): CountryCode | null {
  for (const [pattern, code] of NAME_TO_COUNTRY) {
    if (pattern.test(name)) {
      return code;
    }
  }
  const normalizedShort = shortName.trim().toUpperCase();
  return SHORT_TO_COUNTRY[normalizedShort] ?? null;
}

function renderFlagSvg(code: CountryCode): ReactNode {
  switch (code) {
    case 'IND':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="10.67" y="0" fill="#FF9933" />
          <rect width="32" height="10.67" y="10.67" fill="#FFFFFF" />
          <rect width="32" height="10.67" y="21.33" fill="#138808" />
          <circle cx="16" cy="16" r="4.1" fill="none" stroke="#000080" strokeWidth="1.1" />
          <circle cx="16" cy="16" r="1.1" fill="#000080" />
        </svg>
      );
    case 'AUS':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#012169" />
          <rect width="16" height="14" fill="#012169" />
          <path d="M0 0 L16 14 M16 0 L0 14" stroke="#FFFFFF" strokeWidth="2.4" />
          <path d="M0 0 L16 14 M16 0 L0 14" stroke="#C8102E" strokeWidth="1.1" />
          <path d="M8 0 V14 M0 7 H16" stroke="#FFFFFF" strokeWidth="3.6" />
          <path d="M8 0 V14 M0 7 H16" stroke="#C8102E" strokeWidth="2" />
          <circle cx="8" cy="23" r="2.2" fill="#FFFFFF" />
          <circle cx="24" cy="9" r="1.3" fill="#FFFFFF" />
          <circle cx="21" cy="16" r="1.3" fill="#FFFFFF" />
          <circle cx="26" cy="18" r="1.3" fill="#FFFFFF" />
          <circle cx="23" cy="24" r="1.5" fill="#FFFFFF" />
        </svg>
      );
    case 'ENG':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFFFFF" />
          <rect x="13" y="0" width="6" height="32" fill="#CE1124" />
          <rect x="0" y="13" width="32" height="6" fill="#CE1124" />
        </svg>
      );
    case 'SA':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="16" y="0" fill="#E03C31" />
          <rect width="32" height="16" y="16" fill="#001489" />
          <path d="M0 0 L16 16 L0 32 Z" fill="#007749" />
          <path d="M12 13 H32 V19 H12 Z" fill="#FFFFFF" />
          <path d="M0 0 L14 14 H32 V18 H14 L0 32 Z" fill="#007749" />
          <path d="M0 4 L12 16 L0 28 Z" fill="#FFB81C" />
          <path d="M0 6.5 L9.5 16 L0 25.5 Z" fill="#000000" />
        </svg>
      );
    case 'PAK':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#01411C" />
          <rect width="8.5" height="32" x="0" fill="#FFFFFF" />
          <circle cx="20.5" cy="16" r="6.2" fill="#FFFFFF" />
          <circle cx="22.3" cy="14.7" r="5.1" fill="#01411C" />
          <polygon points="23.5,11.8 24.4,13.9 26.7,14.1 24.9,15.6 25.5,17.8 23.5,16.6 21.6,17.8 22.1,15.6 20.4,14.1 22.7,13.9" fill="#FFFFFF" />
        </svg>
      );
    case 'NZ':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#00247D" />
          <path d="M0 0 L15 13 M15 0 L0 13" stroke="#FFFFFF" strokeWidth="2.2" />
          <path d="M0 0 L15 13 M15 0 L0 13" stroke="#CC142B" strokeWidth="1" />
          <path d="M7.5 0 V13 M0 6.5 H15" stroke="#FFFFFF" strokeWidth="3.4" />
          <path d="M7.5 0 V13 M0 6.5 H15" stroke="#CC142B" strokeWidth="1.8" />
          <circle cx="24" cy="8.5" r="1.7" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="20.5" cy="15.5" r="1.6" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="26.5" cy="15.5" r="1.6" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
          <circle cx="24" cy="24" r="1.9" fill="#CC142B" stroke="#FFFFFF" strokeWidth="0.6" />
        </svg>
      );
    case 'SL':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFBE29" />
          <rect x="2" y="2" width="5" height="28" fill="#00534E" />
          <rect x="7" y="2" width="5" height="28" fill="#EB7400" />
          <rect x="13.5" y="2.5" width="16" height="27" fill="#8D153A" />
          <circle cx="21.5" cy="16" r="5" fill="#FFBE29" />
          <circle cx="21.5" cy="16" r="2.7" fill="#8D153A" />
        </svg>
      );
    case 'WI':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#7B1626" />
          <circle cx="16" cy="16" r="12" fill="none" stroke="#F4C542" strokeWidth="1.4" />
          <rect x="14.7" y="13" width="2.6" height="10" rx="1" fill="#F4C542" />
          <path d="M16 13 C12 9, 8 11, 7 14 C10 13, 13 13, 16 13 Z" fill="#1FA85B" />
          <path d="M16 13 C20 9, 24 11, 25 14 C22 13, 19 13, 16 13 Z" fill="#1FA85B" />
          <path d="M16 13 C14 8, 18 8, 16 13 Z" fill="#1FA85B" />
          <circle cx="16" cy="16" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'BAN':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#006A4E" />
          <circle cx="14.5" cy="16" r="7.2" fill="#F42A41" />
        </svg>
      );
    case 'AFG':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="10.67" height="32" x="0" fill="#111111" />
          <rect width="10.67" height="32" x="10.67" fill="#BF0000" />
          <rect width="10.67" height="32" x="21.33" fill="#009900" />
          <circle cx="16" cy="16" r="3.8" fill="none" stroke="#FFFFFF" strokeWidth="1.2" />
        </svg>
      );
    case 'IRE':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="10.67" height="32" x="0" fill="#169B62" />
          <rect width="10.67" height="32" x="10.67" fill="#FFFFFF" />
          <rect width="10.67" height="32" x="21.33" fill="#FF883E" />
        </svg>
      );
    case 'ZIM':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="4.6" y="0" fill="#006400" />
          <rect width="32" height="4.6" y="4.6" fill="#FFD200" />
          <rect width="32" height="4.6" y="9.2" fill="#D40000" />
          <rect width="32" height="4.6" y="13.8" fill="#111111" />
          <rect width="32" height="4.6" y="18.4" fill="#D40000" />
          <rect width="32" height="4.6" y="23" fill="#FFD200" />
          <rect width="32" height="4.6" y="27.4" fill="#006400" />
          <polygon points="0,0 14,16 0,32" fill="#FFFFFF" />
          <circle cx="5.2" cy="16" r="2.5" fill="#D40000" />
        </svg>
      );
    case 'SCO':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#005EB8" />
          <path d="M0 0 L32 32 M32 0 L0 32" stroke="#FFFFFF" strokeWidth="5.2" />
        </svg>
      );
    case 'NED':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="10.67" y="0" fill="#AE1C28" />
          <rect width="32" height="10.67" y="10.67" fill="#FFFFFF" />
          <rect width="32" height="10.67" y="21.33" fill="#21468B" />
        </svg>
      );
    case 'NEP':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#003893" />
          <polygon points="6,3 25,14 14,14 26,28 6,28" fill="#DC143C" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="12.5" cy="21" r="2.2" fill="#FFFFFF" />
        </svg>
      );
    case 'OMA':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="10.67" y="0" fill="#FFFFFF" />
          <rect width="32" height="10.67" y="10.67" fill="#DB161B" />
          <rect width="32" height="10.67" y="21.33" fill="#008000" />
          <rect width="9" height="32" x="0" fill="#DB161B" />
        </svg>
      );
    case 'UAE':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="10.67" y="0" fill="#00732F" />
          <rect width="32" height="10.67" y="10.67" fill="#FFFFFF" />
          <rect width="32" height="10.67" y="21.33" fill="#111111" />
          <rect width="8.5" height="32" x="0" fill="#FF0000" />
        </svg>
      );
    case 'USA':
      return (
        <svg viewBox="0 0 32 32" className="h-full w-full" aria-hidden="true">
          <rect width="32" height="32" fill="#FFFFFF" />
          <rect width="32" height="4.5" y="0" fill="#B22234" />
          <rect width="32" height="4.5" y="9" fill="#B22234" />
          <rect width="32" height="4.5" y="18" fill="#B22234" />
          <rect width="32" height="5" y="27" fill="#B22234" />
          <rect width="15" height="16" x="0" y="0" fill="#3C3B6E" />
          <circle cx="4.5" cy="5" r="1.1" fill="#FFFFFF" />
          <circle cx="10" cy="5" r="1.1" fill="#FFFFFF" />
          <circle cx="7.2" cy="8.5" r="1.1" fill="#FFFFFF" />
          <circle cx="4.5" cy="12" r="1.1" fill="#FFFFFF" />
          <circle cx="10" cy="12" r="1.1" fill="#FFFFFF" />
        </svg>
      );
  }
}

export function TeamLogo({ shortName, name, size = 'md' }: TeamLogoProps) {
  const countryCode = resolveCountryCode(shortName, name);

  if (countryCode) {
    return (
      <div
        role="img"
        aria-label={`${name} flag`}
        className={`${SIZE_CLASSES[size]} shrink-0 rounded-full overflow-hidden border border-white/15 shadow-sm select-none bg-bg-elevated`}
      >
        {renderFlagSvg(countryCode)}
      </div>
    );
  }

  const code = shortName.slice(0, 3).toUpperCase();
  return (
    <div
      role="img"
      aria-label={`${name} crest`}
      className={`${SIZE_CLASSES[size]} shrink-0 rounded-full border font-display font-bold flex items-center justify-center tracking-tight select-none ${pickColor(code)}`}
    >
      {code}
    </div>
  );
}
