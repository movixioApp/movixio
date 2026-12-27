import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import type { Hidden, Range } from './api';

// One set, 24×24, a 1.75 line: drawn here so that the panel asks no other site for anything.
const shapes = {
  overview: <><path d="M3 12h4l2.5-6 4.5 12 2.5-6H21" /></>,
  requests: <><path d="M4 7h11M4 12h16M4 17h8" /><path d="m17 4 3 3-3 3" /></>,
  films: <><rect x="3" y="4" width="18" height="16" rx="2.5" /><path d="M8 4v16M16 4v16M3 9.3h5M3 14.7h5M16 9.3h5M16 14.7h5" /></>,
  sources: <><rect x="3" y="4.5" width="18" height="15" rx="2.5" /><path d="m10 9 5 3-5 3z" /></>,
  cache: <><ellipse cx="12" cy="6" rx="8" ry="3" /><path d="M4 6v6c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12v6c0 1.7 3.6 3 8 3s8-1.3 8-3v-6" /></>,
  settings: <><path d="M4 7h9M19 7h1M4 17h1M11 17h9" /><circle cx="16" cy="7" r="2.6" /><circle cx="8" cy="17" r="2.6" /></>,
  server: <><rect x="3" y="4" width="18" height="7" rx="2" /><rect x="3" y="13" width="18" height="7" rx="2" /><path d="M7 7.5h.01M7 16.5h.01" /></>,
  exit: <><path d="M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M10 8l-4 4 4 4M6 12h9" /></>,
  ok: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  warn: <><path d="M12 4 2.8 19.5h18.4z" /><path d="M12 10v4.5M12 17h.01" /></>,
  bad: <><circle cx="12" cy="12" r="9" /><path d="M12 7.5V13M12 16.5h.01" /></>,
  down: <path d="m6 9 6 6 6-6" />,
  search: <><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></>,
  copy: <><rect x="8" y="8" width="12" height="12" rx="2" /><path d="M16 8V6a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h2" /></>,
  eye: <><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z" /><circle cx="12" cy="12" r="2.8" /></>,
};
export type IconName = keyof typeof shapes;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => (
  <svg className="icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{shapes[name]}</svg>
);

export function Button({ children, onClick, kind = 'plain', busy = false, disabled = false, type = 'button' }: {
  children: ReactNode; onClick?: () => void; kind?: 'main' | 'plain' | 'quiet' | 'danger'; busy?: boolean; disabled?: boolean; type?: 'button' | 'submit';
}) {
  return (
    <button type={type} className={`button ${kind}`} onClick={onClick} disabled={disabled || busy} aria-busy={busy}>
      {busy && <span className="spin" aria-hidden="true" />}{children}
    </button>
  );
}

/** A dangerous button asks once more in its own place. */
export function Confirm({ label, question, yes, onYes, busy = false, disabled = false, kind = 'plain' }: {
  label: string; question: string; yes: string; onYes: () => void; busy?: boolean; disabled?: boolean; kind?: 'plain' | 'main' | 'danger';
}) {
  const [asked, setAsked] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (asked) box.current?.querySelector('button')?.focus(); }, [asked]);
  if (!asked) return <Button kind={kind} busy={busy} disabled={disabled} onClick={() => setAsked(true)}>{label}</Button>;
  return (
    <div className="confirm" ref={box} role="group" aria-label={question} onKeyDown={e => { if (e.key === 'Escape') setAsked(false); }}>
      <span>{question}</span>
      <div className="buttons">
        <Button kind={kind === 'plain' ? 'danger' : kind} onClick={() => { setAsked(false); onYes(); }}>{yes}</Button>
        <Button kind="quiet" onClick={() => setAsked(false)}>Отмена</Button>
      </div>
    </div>
  );
}

export function Switch({ on, onChange, label, disabled = false }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) {
  return <button type="button" role="switch" className="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>;
}

export function Choice<T extends string>({ value, options, onChange, label }: { value: T; options: [T, string][]; onChange: (v: T) => void; label: string }) {
  return (
    <div className="choice" role="group" aria-label={label}>
      {options.map(([id, text]) => <button key={id} type="button" aria-pressed={id === value} onClick={() => onChange(id)}>{text}</button>)}
    </div>
  );
}
export const RangeChoice = ({ value, onChange }: { value: Range; onChange: (r: Range) => void }) =>
  <Choice label="За какое время" value={value} onChange={onChange} options={[['day', 'Сутки'], ['week', 'Неделя'], ['month', 'Месяц']]} />;

/** The range is the same on every page and survives a reload. */
export function useRange(): [Range, (r: Range) => void] {
  const [range, set] = useState<Range>(() => (sessionStorage.getItem('range') as Range) || 'day');
  return [range, r => { sessionStorage.setItem('range', r); set(r); }];
}

export function Select({ value, options, onChange, label, short }: { value: string; options: [string, string][]; onChange: (v: string) => void; label?: string; short?: boolean }) {
  return (
    <span className={short ? 'select short' : 'select'}>
      <select value={value} aria-label={label} onChange={e => onChange(e.target.value)}>{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}</select>
      <Icon name="down" size={16} />
    </span>
  );
}

/** Name and explanation on the left, the control on the right, what is wrong under it. */
export function Row({ title, note, error, children, wide = false }: { title: string; note?: ReactNode; error?: string; children?: ReactNode; wide?: boolean }) {
  return (
    <div className={`row${wide ? ' wide' : ''}`}>
      <div className="about"><h3>{title}</h3>{note && <p>{note}</p>}</div>
      <div className="control">{children}{error && <p className="error" role="alert"><Icon name="bad" size={16} />{error}</p>}</div>
    </div>
  );
}

export function Text({ value, onChange, label, placeholder, invalid = false }: { value: string; onChange: (v: string) => void; label: string; placeholder?: string; invalid?: boolean }) {
  return <input className="text" type="text" value={value} aria-label={label} aria-invalid={invalid} placeholder={placeholder} spellCheck={false} autoCapitalize="off" autoComplete="off" onChange={e => onChange(e.target.value)} />;
}

/** A stored key is never shown: only that it is there, and how it ends. */
export function Secret({ saved, value, onChange, label, empty, invalid = false, clear }: {
  saved: Hidden; value: string | undefined; onChange: (v: string | undefined) => void; label: string; empty: string; invalid?: boolean; clear?: string;
}) {
  const [shown, setShown] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  if (saved.set && value === undefined) {
    return (
      <div className="saved">
        <span>Сохранён{saved.tail ? <>, в конце <code>{saved.tail}</code></> : ''}</span>
        <Button kind="quiet" onClick={() => { onChange(''); setTimeout(() => input.current?.focus()); }}>Заменить</Button>
      </div>
    );
  }
  return (
    <div className="secret">
      <span className="with-eye">
        <input ref={input} className="text" type={shown ? 'text' : 'password'} value={value ?? ''} aria-label={label} aria-invalid={invalid} placeholder={saved.set && clear ? clear : empty}
          spellCheck={false} autoComplete="new-password" onChange={e => onChange(e.target.value || (saved.set ? '' : undefined))} />
        <button type="button" className="eye" aria-label={shown ? 'Скрыть' : 'Показать'} aria-pressed={shown} onClick={() => setShown(!shown)}><Icon name="eye" size={18} /></button>
      </span>
      {saved.set && <Button kind="quiet" onClick={() => onChange(undefined)}>Оставить прежний</Button>}
    </div>
  );
}

export function Command({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(text); }
    catch {   // no clipboard without https
      const area = document.createElement('textarea');
      area.value = text; document.body.append(area); area.select(); document.execCommand('copy'); area.remove();
    }
    setDone(true); setTimeout(() => setDone(false), 1800);
  };
  return <span className="command"><code>{text}</code><button type="button" onClick={copy} aria-label="Скопировать команду"><Icon name={done ? 'ok' : 'copy'} size={18} /></button></span>;
}

export function Notice({ level, children, action }: { level: 'ok' | 'warn' | 'bad'; children: ReactNode; action?: ReactNode }) {
  return <div className={`notice ${level}`} role={level === 'ok' ? 'status' : 'alert'}><Icon name={level} /><div>{children}</div>{action}</div>;
}

/** What came of an action, at the bottom of the screen: the button may be far from the top of the page. */
export function useToast(): [ReactNode, (level: 'ok' | 'bad', text: string) => void] {
  const [now, set] = useState<{ level: 'ok' | 'bad'; text: string } | null>(null), [up, setUp] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => clearTimeout(timer.current), []);
  const say = (level: 'ok' | 'bad', text: string) => {
    clearTimeout(timer.current); set({ level, text }); setUp(true);
    timer.current = window.setTimeout(() => setUp(false), level === 'ok' ? 3000 : 9000);
  };
  return [<div className={`toast ${now?.level ?? ''}${up ? ' up' : ''}`} role="status">{now && <><Icon name={now.level} /><span>{now.text}</span></>}</div>, say];
}

export const Bone = ({ w = '100%', h = 16 }: { w?: number | string; h?: number }) => <span className="bone" style={{ width: w, height: h }} />;

export function Loading({ lost, rows = 4 }: { lost: boolean; rows?: number }) {
  if (lost) return <Notice level="bad">Сервер не ответил. Повторяем каждые несколько секунд.</Notice>;
  return <div className="bones" role="status" aria-label="Загрузка">{Array.from({ length: rows }, (_, i) => <Bone key={i} h={i ? 56 : 34} w={i ? '100%' : '55%'} />)}</div>;
}

/** A hand-made «open» row: the summary is a button, so it works from the keyboard. */
export function Fold({ head, children, label }: { head: ReactNode; children: ReactNode; label: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <button type="button" className="fold" aria-expanded={open} aria-controls={id} aria-label={label} onClick={() => setOpen(!open)}>{head}<Icon name="down" size={18} /></button>
      {open && <div id={id} className="unfolded">{children}</div>}
    </>
  );
}
