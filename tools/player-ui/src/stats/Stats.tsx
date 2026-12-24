import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { cls } from '../ui/util';
import { asText, Collector, HISTORY, type Section, type Spark } from './collect';

// i18n-off: figures for a developer, in Russian only

const H = 28;
const PAD = 2;

function fmt(v: number, digits: number): string {
  return (isFinite(v) ? v : 0).toFixed(digits).replace('.', ',');
}

/** A minute of one measure, newest at the right; the scale starts at zero and its top is printed beside it. */
function Sparkline({ sp }: { sp: Spark }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(240);
  const [hover, setHover] = useState<number | null>(null);

  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    const measure = () => setW(Math.max(60, Math.round(el.clientWidth)));
    measure();
    const RO = (window as any).ResizeObserver;
    if (!RO) return undefined;
    const ro = new RO(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const vals = sp.values;
  const max = Math.max(sp.floor, ...vals);
  const lead = HISTORY - vals.length;
  const x = (i: number) => PAD + ((i + lead) / (HISTORY - 1)) * (w - PAD * 2);
  const y = (v: number) => H - PAD - (v / max) * (H - PAD * 2 - 2);
  const pts = vals.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1));
  const line = pts.length > 1 ? 'M' + pts.join('L') : '';
  const area = line ? line + 'L' + x(vals.length - 1).toFixed(1) + ',' + (H - PAD) + 'L' + x(0).toFixed(1) + ',' + (H - PAD) + 'Z' : '';
  const last = vals.length ? vals[vals.length - 1] : 0;
  const shown = hover !== null && hover >= 0 && hover < vals.length ? hover : null;

  const move = (e: RPointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const i = Math.round(((e.clientX - r.left - PAD) / Math.max(1, r.width - PAD * 2)) * (HISTORY - 1)) - lead;
    setHover(Math.max(0, Math.min(vals.length - 1, i)));
  };

  return (
    <div className="lpx-spark" ref={box}>
      <div className="lpx-spark__label">
        {shown !== null ? (
          <>
            <span>{sp.label}, {vals.length - 1 - shown === 0 ? 'сейчас' : (vals.length - 1 - shown) + ' с назад'}</span>
            <span><b>{fmt(vals[shown], sp.digits)}</b> {sp.unit}</span>
          </>
        ) : (
          <>
            <span>{sp.label} за минуту</span>
            <span><b>{fmt(last, sp.digits)}</b> {sp.unit} · макс {fmt(Math.max(0, ...vals), sp.digits)}</span>
          </>
        )}
      </div>
      <svg
        width={w}
        height={H}
        viewBox={'0 0 ' + w + ' ' + H}
        role="img"
        aria-label={sp.label + ': сейчас ' + fmt(last, sp.digits) + ' ' + sp.unit}
        onPointerMove={move}
        onPointerLeave={() => setHover(null)}
      >
        <line className="lpx-spark__base" x1={PAD} x2={w - PAD} y1={H - PAD} y2={H - PAD} />
        {area && <path className="lpx-spark__area" d={area} />}
        {line && <path className="lpx-spark__line" d={line} />}
        {shown !== null && <line className="lpx-spark__cross" x1={x(shown)} x2={x(shown)} y1={0} y2={H} />}
        {vals.length > 0 && <circle className="lpx-spark__dot" cx={x(shown !== null ? shown : vals.length - 1)} cy={y(shown !== null ? vals[shown] : last)} r={3} />}
      </svg>
    </div>
  );
}

function copyText(text: string): Promise<boolean> {
  const fallback = () => {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    let ok = false;
    try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
    document.body.removeChild(ta);
    return ok;
  };
  try {
    if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text).then(() => true, () => fallback());
  } catch (e) { /* no clipboard api */ }
  return Promise.resolve(fallback());
}

const phoneNow = () => Math.min(window.innerWidth, window.innerHeight) <= 600 &&
  !!(window.matchMedia && window.matchMedia('(pointer: coarse)').matches);

/** "Статистика для разработчиков" over the video: what plays, the stream, the torrent behind it and the device. */
export function StatsPanel({ tv, onClose }: { tv: boolean; onClose(): void }) {
  const [sections, setSections] = useState<Section[]>([]);
  const [copied, setCopied] = useState<'' | 'ok' | 'fail'>('');
  // a TV box may report a coarse pointer and a small CSS viewport too: it keeps the TV layout
  const [phone] = useState(() => !tv && phoneNow());

  useEffect(() => {
    const c = new Collector(setSections, tv);
    c.start();
    return () => c.stop();
  }, []);

  useEffect(() => {
    if (!copied) return undefined;
    const t = window.setTimeout(() => setCopied(''), 1600);
    return () => window.clearTimeout(t);
  }, [copied]);

  const copy = () => { copyText(asText(sections)).then((ok) => setCopied(ok ? 'ok' : 'fail')); };

  return (
    <div
      className={cls('lpx-stats', tv && 'lpx-stats--tv', phone && 'lpx-stats--phone')}
      role="region"
      aria-label="Статистика для разработчиков"
      onClick={(e) => e.stopPropagation()}
      onWheel={(e) => e.stopPropagation()}
    >
      <div className="lpx-stats__head">
        <span className="lpx-stats__title">Статистика для разработчиков</span>
        {!tv && (
          <button type="button" tabIndex={-1} className="lpx-stats__btn" onClick={copy}>
            {copied === 'ok' ? 'Скопировано' : copied === 'fail' ? 'Не вышло' : 'Копировать'}
          </button>
        )}
        {!tv && <button type="button" tabIndex={-1} className="lpx-stats__btn lpx-stats__x" aria-label="Закрыть статистику" onClick={onClose}>×</button>}
      </div>
      <div className="lpx-stats__body">
        {sections.map((s) => (
          <section key={s.id} className="lpx-stats__sec">
            <div className="lpx-stats__h">{s.title}</div>
            <dl className="lpx-stats__rows">
              {s.rows.map((r, i) => (
                <div key={i} className="lpx-stats__row">
                  <dt>{r.k}</dt>
                  <dd>
                    {r.tone && <span className={'lpx-stats__flag lpx-stats__flag--' + r.tone} title={r.tone === 'bad' ? 'плохо' : 'внимание'}>▲</span>}
                    {r.v}
                  </dd>
                </div>
              ))}
            </dl>
            {s.sparks.map((sp) => <Sparkline key={sp.id} sp={sp} />)}
          </section>
        ))}
        {tv && <div className="lpx-stats__hint">Выключить: Настройки → Статистика для разработчиков</div>}
      </div>
    </div>
  );
}
