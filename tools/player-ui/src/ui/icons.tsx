// Our own icon set: 24×24 grid, solid glyphs with rounded corners, drawn for this player.

import type { ReactNode } from 'react';

function Svg({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <svg className={'lpx-ico' + (className ? ' ' + className : '')} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      {children}
    </svg>
  );
}

const stroke = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;

export const Play = () => (
  <Svg><path d="M7.2 4.6c0-1.2 1.3-1.9 2.3-1.3l10.4 6.9c.9.6.9 1.9 0 2.5L9.5 19.6c-1 .7-2.3-.1-2.3-1.3V4.6z" fill="currentColor" /></Svg>
);

export const Pause = () => (
  <Svg>
    <rect x="5.5" y="4" width="4.6" height="16" rx="1.6" fill="currentColor" />
    <rect x="13.9" y="4" width="4.6" height="16" rx="1.6" fill="currentColor" />
  </Svg>
);

function Jump({ forward }: { forward: boolean }) {
  // a ring open at the top with the arrow head pointing the way of the jump, the step in the middle
  return (
    <Svg>
      <path d={forward ? 'M12 4.4A7.6 7.6 0 1 0 15.8 5.4' : 'M12 4.4A7.6 7.6 0 1 1 8.2 5.4'} {...stroke} strokeWidth={1.9} />
      <path d={forward ? 'M9.6 2 12 4.4 9.6 6.8' : 'M14.4 2 12 4.4 14.4 6.8'} {...stroke} strokeWidth={1.9} />
      <text x="12" y="14.9" textAnchor="middle" className="lpx-ico__num">10</text>
    </Svg>
  );
}

export const Back10 = () => <Jump forward={false} />;
/** A held arrow: two of our play marks, one after the other, the way it runs. */
export function Run({ forward }: { forward: boolean }) {
  const one = 'M7.2 4.6c0-1.2 1.3-1.9 2.3-1.3l10.4 6.9c.9.6.9 1.9 0 2.5L9.5 19.6c-1 .7-2.3-.1-2.3-1.3V4.6z';
  return (
    <Svg>
      <g transform={forward ? undefined : 'matrix(-1 0 0 1 24 0)'} fill="currentColor">
        <path d={one} transform="translate(-3.4 3.4) scale(.75)" />
        <path d={one} transform="translate(6.6 3.4) scale(.75)" />
      </g>
    </Svg>
  );
}
export const Forward10 = () => <Jump forward />;

// ---- a touch screen: the same signs, heavier (styles.css also thickens every stroked one of the phone's rows)

/** The ring of a ten-second jump; its number is the button's own (App.tsx JumpBtn): it comes and goes by itself. */
export const Ring = ({ forward }: { forward: boolean }) => (
  <Svg>
    <g transform={forward ? undefined : 'matrix(-1 0 0 1 24 0)'}>
      <path d="M10.6 4.5a8.4 8.4 0 1 0 8.2 3" {...stroke} strokeWidth={2.7} />
      <path d="M11.4 1.9v5.2l4.4-2.6z" fill="currentColor" stroke="currentColor" strokeWidth={1.7} strokeLinejoin="round" />
    </g>
  </Svg>
);

export const PauseBold = () => (
  <Svg>
    <rect x="4.8" y="4" width="5.4" height="16" rx="1.5" fill="currentColor" />
    <rect x="13.8" y="4" width="5.4" height="16" rx="1.5" fill="currentColor" />
  </Svg>
);

export const PlayBold = () => (
  <Svg><path d="M6.2 4.5c0-1.4 1.5-2.2 2.7-1.5l11.4 7.4c1.1.7 1.1 2.4 0 3.1L8.9 21c-1.2.7-2.7-.1-2.7-1.5v-15z" fill="currentColor" /></Svg>
);

/** A line of text cut out of a solid sign. */
const cut = (x: number, y: number, w: number) => `M${x + 1} ${y}h${w - 2}a1 1 0 0 1 0 2h${2 - w}a1 1 0 0 1 0-2z`;

export const AudioSubsBold = () => (
  <Svg>
    <path
      fill="currentColor"
      fillRule="evenodd"
      d={'M6.4 3h11.2a4 4 0 0 1 4 4v7.6a4 4 0 0 1-4 4h-4.9l-4.1 3.1c-.9.6-2 0-2-1v-2.1h-.2a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4z'
        + cut(6.3, 7.9, 4.2) + cut(12.4, 7.9, 5.3) + cut(6.3, 11.9, 6.6) + cut(14.8, 11.9, 2.9)}
    />
  </Svg>
);

export const EpisodesBold = () => (
  <Svg>
    <path
      fill="currentColor"
      fillRule="evenodd"
      d="M5.2 3h9.6a3 3 0 0 1 3 3v5.8a3 3 0 0 1-3 3H5.2a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM8.5 6.7v4.4c0 .5.5.8.9.5l3.4-2.2c.4-.3.4-.8 0-1L9.4 6.2c-.4-.3-.9 0-.9.5z"
    />
    <path d="M21.2 8.2v6.4a4 4 0 0 1-4 4H7.4" {...stroke} strokeWidth={2.4} />
  </Svg>
);

/** The whole frame or a filled screen: chevrons apart = fill it, together = back. */
export const FitBold = ({ filled }: { filled: boolean }) => (
  <Svg>
    <rect x="2.8" y="4.6" width="18.4" height="14.8" rx="3" {...stroke} strokeWidth={2.4} />
    <path d={filled ? 'm8.9 8 3.1 2.4L15.1 8M8.9 16l3.1-2.4 3.1 2.4' : 'M8.9 10.4 12 8l3.1 2.4M8.9 13.6 12 16l3.1-2.4'} {...stroke} strokeWidth={2.2} />
  </Svg>
);

export const PipBold = () => (
  <Svg>
    <rect x="2.8" y="4.6" width="18.4" height="14.8" rx="3" {...stroke} strokeWidth={2.4} />
    <rect x="11.2" y="11" width="6.8" height="5.2" rx="1.3" fill="currentColor" />
  </Svg>
);

/** Two rings as in Together below, what they share is solid: the play mark would be a dot at this weight. */
export const TogetherBold = () => (
  <Svg className="lpx-ico--together">
    <circle className="lpx-tg-a" cx="8.4" cy="12" r="6.6" {...stroke} strokeWidth={2.4} />
    <circle className="lpx-tg-b" cx="15.6" cy="12" r="6.6" {...stroke} strokeWidth={2.4} />
    <path d="M12 7.2a6.6 6.6 0 0 1 0 9.6 6.6 6.6 0 0 1 0-9.6z" fill="currentColor" />
  </Svg>
);

export const MoreBold = () => (
  <Svg>
    <circle cx="4.9" cy="12" r="2.2" fill="currentColor" />
    <circle cx="12" cy="12" r="2.2" fill="currentColor" />
    <circle cx="19.1" cy="12" r="2.2" fill="currentColor" />
  </Svg>
);

export function Volume({ level, muted }: { level: number; muted: boolean }) {
  const off = muted || level === 0;
  return (
    <Svg>
      <path d="M4 9.3c0-.7.6-1.3 1.3-1.3h2.6l4.3-3.6c.7-.6 1.8-.1 1.8.9v13.4c0 1-1.1 1.5-1.8.9L7.9 16H5.3C4.6 16 4 15.4 4 14.7V9.3z" fill="currentColor" />
      {off ? (
        <path d="m16.8 9.6 4.4 4.8m0-4.8-4.4 4.8" {...stroke} strokeWidth={1.9} />
      ) : (
        <>
          <path d="M16.6 9.2a4 4 0 0 1 0 5.6" {...stroke} strokeWidth={1.9} />
          {level > 0.5 && <path d="M19.2 6.6a7.7 7.7 0 0 1 0 10.8" {...stroke} strokeWidth={1.9} />}
        </>
      )}
    </Svg>
  );
}

export const AudioSubs = () => (
  <Svg>
    <path d="M3.5 7.5A3.5 3.5 0 0 1 7 4h10a3.5 3.5 0 0 1 3.5 3.5v7A3.5 3.5 0 0 1 17 18h-4.6l-3.9 2.9c-.6.4-1.4 0-1.4-.7V18H7a3.5 3.5 0 0 1-3.5-3.5v-7z" {...stroke} strokeWidth={1.8} />
    <path d="M7.5 10h3m2.5 0h3.5m-9 3.6h5.2m2.6 0h1.2" {...stroke} strokeWidth={1.8} />
  </Svg>
);

// A gear generated from its numbers: 8 teeth on a ring, a hole in the middle.
const GEAR = (() => {
  const teeth = 8, r1 = 7.4, r2 = 10, hole = 3.1, c = 12;
  const pts: string[] = [];
  for (let i = 0; i < teeth; i++) {
    const a = (i / teeth) * Math.PI * 2;
    const w = (Math.PI / teeth) * 0.5;
    const seq: [number, number][] = [[a - w * 1.25, r1], [a - w * 0.7, r2], [a + w * 0.7, r2], [a + w * 1.25, r1]];
    seq.forEach(([ang, r]) => pts.push((c + r * Math.cos(ang)).toFixed(2) + ' ' + (c + r * Math.sin(ang)).toFixed(2)));
  }
  const ring = 'M' + pts.join('L') + 'Z';
  const h = `M${c - hole} ${c}a${hole} ${hole} 0 1 0 ${hole * 2} 0a${hole} ${hole} 0 1 0 ${-hole * 2} 0Z`;
  return ring + h;
})();

export const Settings = () => (
  <Svg><path d={GEAR} fill="currentColor" fillRule="evenodd" stroke="currentColor" strokeWidth={1.2} strokeLinejoin="round" /></Svg>
);

export const Pip = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="2.6" {...stroke} strokeWidth={1.8} />
    <rect x="12" y="11.5" width="6.5" height="5" rx="1.2" fill="currentColor" />
  </Svg>
);

export const Fullscreen = ({ exit }: { exit?: boolean }) => (
  <Svg>
    {exit ? (
      <path d="M9 4v3.2A1.8 1.8 0 0 1 7.2 9H4m11-5v3.2A1.8 1.8 0 0 0 16.8 9H20M9 20v-3.2A1.8 1.8 0 0 0 7.2 15H4m11 5v-3.2a1.8 1.8 0 0 1 1.8-1.8H20" {...stroke} strokeWidth={2} />
    ) : (
      <path d="M4 9V6.2A2.2 2.2 0 0 1 6.2 4H9m6 0h2.8A2.2 2.2 0 0 1 20 6.2V9M4 15v2.8A2.2 2.2 0 0 0 6.2 20H9m6 0h2.8a2.2 2.2 0 0 0 2.2-2.2V15" {...stroke} strokeWidth={2} />
    )}
  </Svg>
);

export const Close = () => (
  <Svg><path d="m6 6 12 12M18 6 6 18" {...stroke} strokeWidth={2.1} /></Svg>
);

export const NextEpisode = () => (
  <Svg>
    <path d="M5 6.1c0-1 1.1-1.6 1.9-1l8.3 5.9c.7.5.7 1.5 0 2L6.9 18.9c-.8.6-1.9 0-1.9-1V6.1z" fill="currentColor" />
    <rect x="16.8" y="4.8" width="2.6" height="14.4" rx="1.1" fill="currentColor" />
  </Svg>
);

export const Episodes = () => (
  <Svg>
    <rect x="3" y="4" width="13" height="9" rx="2" {...stroke} strokeWidth={1.8} />
    <path d="M19.5 7v7.5a2.5 2.5 0 0 1-2.5 2.5H7M3.5 20h13" {...stroke} strokeWidth={1.8} />
  </Svg>
);

export const Check = () => (
  <Svg><path d="m5 12.5 4.5 4.5L19 7.5" {...stroke} strokeWidth={2.2} /></Svg>
);

export const ChevronRight = () => (
  <Svg><path d="m9.5 6 6 6-6 6" {...stroke} strokeWidth={2} /></Svg>
);

export const ChevronLeft = () => (
  <Svg><path d="m14.5 6-6 6 6 6" {...stroke} strokeWidth={2} /></Svg>
);

export const Quality = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="3" {...stroke} strokeWidth={1.8} />
    <path d="M7 9.2v5.6m0-2.8h3.2m0-2.8v5.6M13.4 9.2v5.6h1.6a2.8 2.8 0 0 0 0-5.6h-1.6z" {...stroke} strokeWidth={1.7} />
  </Svg>
);

export const Speed = () => (
  <Svg>
    <path d="M4.6 17.5a8.5 8.5 0 1 1 14.8 0" {...stroke} strokeWidth={1.9} />
    <path d="m12 13.5 3.6-4.2" {...stroke} strokeWidth={2.1} />
    <circle cx="12" cy="13.5" r="1.6" fill="currentColor" />
  </Svg>
);

export const Size = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="2.6" {...stroke} strokeWidth={1.8} />
    <path d="M7 12.5V9.4h3.1M17 11.5v3.1h-3.1" {...stroke} strokeWidth={1.8} />
  </Svg>
);

/** The frame with its black bars above and below. */
export const Bars = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="2.6" {...stroke} strokeWidth={1.8} />
    <path d="M3.9 8.6h16.2M3.9 15.4h16.2" {...stroke} strokeWidth={1.8} />
  </Svg>
);

/** Developer statistics: a line chart in a frame. */
export const Stats = () => (
  <Svg>
    <rect x="3" y="5" width="18" height="14" rx="3" {...stroke} strokeWidth={1.8} />
    <path d="m6.6 14.6 2.7-3.1 2.6 2.3 2.9-4.1 2.6 2.8" {...stroke} strokeWidth={1.7} />
  </Svg>
);

export const Flow = () => (
  <Svg>
    <path d="M4 7h11m0 0-3-3m3 3-3 3M20 17H9m0 0 3-3m-3 3 3 3" {...stroke} strokeWidth={1.9} />
  </Svg>
);

export const More = () => (
  <Svg>
    <circle cx="6" cy="12" r="1.8" fill="currentColor" />
    <circle cx="12" cy="12" r="1.8" fill="currentColor" />
    <circle cx="18" cy="12" r="1.8" fill="currentColor" />
  </Svg>
);

export const Spinner = () => (
  <svg className="lpx-spinner" viewBox="0 0 48 48" aria-hidden="true">
    <circle className="lpx-spinner__track" cx="24" cy="24" r="20" />
    <circle className="lpx-spinner__arc" cx="24" cy="24" r="20" />
  </svg>
);

/**
 * Casting: a screen open at its lower left corner, the signal coming out of that corner. Connected = the screen
 * filled; connecting = the waves light up one after another (CSS).
 */
export const Cast = ({ on }: { on?: boolean }) => (
  <Svg className="lpx-ico--cast">
    <path d="M3.5 9.5v-3A2.5 2.5 0 0 1 6 4h12a2.5 2.5 0 0 1 2.5 2.5v11A2.5 2.5 0 0 1 18 20h-4.2" {...stroke} strokeWidth={1.8} />
    {on && <path d="M7 10.1V8.5a1 1 0 0 1 1-1h8.5a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1h-3.1A10.5 10.5 0 0 0 7 10.1z" fill="currentColor" />}
    <path className="lpx-cast-w3" d="M3.5 12.5a7.5 7.5 0 0 1 7.5 7.5" {...stroke} strokeWidth={1.8} />
    <path className="lpx-cast-w2" d="M3.5 16a4 4 0 0 1 4 4" {...stroke} strokeWidth={1.8} />
    <circle className="lpx-cast-w1" cx="4.4" cy="19.1" r="1.25" fill="currentColor" />
  </Svg>
);

/**
 * Watch Together: two rings - two people - and in the lens where they overlap, the play mark both are watching.
 * In a room the lens fills; while the room is being made the rings breathe in turn (CSS).
 */
export const Together = ({ on }: { on?: boolean }) => (
  <Svg className="lpx-ico--together">
    {on && <path d="M12 6.9a6.6 6.6 0 0 1 0 10.2 6.6 6.6 0 0 1 0-10.2z" fill="currentColor" opacity={0.28} />}
    <circle className="lpx-tg-a" cx="8.7" cy="12" r="6.6" {...stroke} strokeWidth={1.8} />
    <circle className="lpx-tg-b" cx="15.3" cy="12" r="6.6" {...stroke} strokeWidth={1.8} />
    <path d="M10.6 10.1c0-.5.6-.8 1-.5l2.6 1.9c.3.2.3.7 0 1l-2.6 1.9c-.4.3-1 0-1-.5v-3.8z" fill="currentColor" />
  </Svg>
);
