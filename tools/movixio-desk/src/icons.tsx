// The canvas's line icons (24 grid, currentColor), drawn for Movixio.

const stroke = { fill: 'none', stroke: 'currentColor', strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const };

export const Play = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M7 4.8v14.4a1 1 0 0 0 1.5.86l11.5-7.2a1 1 0 0 0 0-1.72L8.5 3.94A1 1 0 0 0 7 4.8z" fill="currentColor" />
  </svg>
);

export const Plus = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2.2">
    <path d="M12 5v14M5 12h14" />
  </svg>
);

export const Check = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2.4">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

export const Trailer = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <rect x="3.5" y="5" width="17" height="14" rx="3" />
    <path d="m10.5 9.3 4.2 2.7-4.2 2.7z" fill="currentColor" />
  </svg>
);

// a thumb up; «Не моё» is the same thumb upside down
const thumb = 'M7.5 10.6 11 4.4c.5-.9 1.6-1.2 2.4-.7.8.4 1.1 1.3.9 2.1l-.9 3.6h4.9a2 2 0 0 1 2 2.4l-1.4 6.6a2 2 0 0 1-2 1.6H7.5zM3.5 11.5c0-.5.4-.9.9-.9h3.1v9.4H4.4a.9.9 0 0 1-.9-.9z';

export const ThumbUp = ({ on }: { on?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <path d={thumb} fill={on ? 'currentColor' : 'none'} />
  </svg>
);

export const ThumbDown = ({ on }: { on?: boolean }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9" style={{ transform: 'scaleY(-1)' }}>
    <path d={thumb} fill={on ? 'currentColor' : 'none'} />
  </svg>
);

export const Info = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2.2">
    <path d="M6.5 9.5 12 15l5.5-5.5" />
  </svg>
);

export const Search = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2">
    <circle cx="11" cy="11" r="6.5" />
    <path d="m20 20-4.2-4.2" />
  </svg>
);

export const Together = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <circle cx="9" cy="8.5" r="3.2" />
    <path d="M3 19.5c.8-3 3.2-4.8 6-4.8s5.2 1.8 6 4.8" />
    <path d="M15.5 5.6a3.2 3.2 0 0 1 0 6" />
    <path d="M17.5 14.9c1.8.6 3 2.2 3.5 4.6" />
  </svg>
);

export const User = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.8">
    <circle cx="12" cy="8.5" r="3.8" />
    <path d="M4.5 20.5c1.2-3.6 4-5.5 7.5-5.5s6.3 1.9 7.5 5.5" />
  </svg>
);

export const Gear = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.8">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
  </svg>
);

export const Star = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <path d="M12 2.5l2.9 5.9 6.5.9-4.7 4.6 1.1 6.4L12 17.3l-5.8 3 1.1-6.4-4.7-4.6 6.5-.9z" fill="currentColor" />
  </svg>
);

export const Bell = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.8">
    <path d="M6.2 16.5V11a5.8 5.8 0 0 1 11.6 0v5.5l1.6 2H4.6z" />
    <path d="M10 20.5a2.2 2.2 0 0 0 4 0" />
  </svg>
);

export const Chevron = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2.2">
    <path d="m7 10 5 5 5-5" />
  </svg>
);

export const SortIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2">
    <path d="M4 7h16M7 12h10M10 17h4" />
  </svg>
);

export const Close = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2.2">
    <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
  </svg>
);

export const Clock = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <circle cx="12" cy="12" r="8.5" />
    <path d="M12 7.5V12l3 2" />
  </svg>
);

export const Shield = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <path d="M12 3.5 5 6.3v5.2c0 4.3 3 7.6 7 9 4-1.4 7-4.7 7-9V6.3z" />
    <path d="m9 12 2.2 2.2L15.5 10" />
  </svg>
);

export const Bookmark = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <path d="M7 3.5h10a1 1 0 0 1 1 1v16l-6-4-6 4v-16a1 1 0 0 1 1-1z" />
  </svg>
);

export const Login = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.9">
    <path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4" />
    <path d="M10 16.5 14.5 12 10 7.5M14.5 12H4" />
  </svg>
);

export const Reset = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2">
    <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3" />
    <path d="M4.5 4.5v4h4" />
  </svg>
);

export const ArrowLeft = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="2.2">
    <path d="M14.5 5.5L8 12l6.5 6.5" />
  </svg>
);

export const Keyboard = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" {...stroke} strokeWidth="1.8">
    <rect x="2.5" y="6" width="19" height="12" rx="2.5" />
    <path d="M6.5 10h.01M10 10h.01M13.5 10h.01M17 10h.01M6.5 13.5h.01M17 13.5h.01M9.5 14h5" strokeWidth="2.2" />
  </svg>
);
