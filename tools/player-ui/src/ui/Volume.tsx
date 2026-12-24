import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { T } from '../i18n';
import { actions } from '../lampa/bridge';
import { Volume as VolumeIcon } from './icons';
import { cls } from './util';

interface Props {
  volume: number;
  muted: boolean;
  /** Changes when the volume was set from the keyboard: the slider shows for a moment. */
  flash: number;
}

export function VolumeControl({ volume, muted, flash }: Props) {
  const rail = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState(false);
  const [peek, setPeek] = useState(false);
  const level = muted ? 0 : volume;

  useEffect(() => {
    if (!flash) return;
    setPeek(true);
    const t = setTimeout(() => setPeek(false), 1200);
    return () => clearTimeout(t);
  }, [flash]);

  const at = (y: number) => {
    const r = rail.current!.getBoundingClientRect();
    return r.height ? Math.max(0, Math.min(1, (r.bottom - y) / r.height)) : 0;
  };
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    rail.current!.setPointerCapture(e.pointerId);
    setDrag(true);
    actions.setVolume(at(e.clientY));
  };
  const move = (e: RPointerEvent<HTMLDivElement>) => { if (drag) actions.setVolume(at(e.clientY)); };
  const up = () => setDrag(false);

  return (
    <div
      className={cls('lpx-vol', (drag || peek) && 'lpx-vol--open')}
      onWheel={(e) => { e.stopPropagation(); actions.setVolume(level + (e.deltaY < 0 ? 0.05 : -0.05)); }}
    >
      <div className="lpx-vol__pop" onClick={(e) => e.stopPropagation()}>
        <div
          ref={rail}
          className="lpx-vol__rail"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
          role="slider"
          aria-label={T('Громкость')}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(level * 100)}
        >
          <div className="lpx-vol__track">
            <div className="lpx-vol__fill" style={{ transform: `scaleY(${level})` }} />
          </div>
          <div className="lpx-vol__thumb" style={{ bottom: level * 100 + '%' }} />
        </div>
      </div>
      <button
        type="button"
        tabIndex={-1}
        className="lpx-btn"
        aria-label={level === 0 ? T('Включить звук') : T('Выключить звук')}
        onMouseDown={(e) => e.preventDefault()}
        onClick={(e) => { e.stopPropagation(); actions.toggleMute(); }}
      >
        <VolumeIcon level={level} muted={muted} />
      </button>
    </div>
  );
}
