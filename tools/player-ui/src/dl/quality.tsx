// "В каком качестве скачивать?": asked once, remembered in the app (changeable in Settings → Movixio). A server that
// does not re-encode video (server.ts) has nothing to ask about: the file is the source's own.

import { T } from '../i18n';
import { getDl, saveSettings, srcQuality, type Quality } from './native';
import { canEncode } from './server';
import { Btn, openSheet, rememberFocus } from './ui';
import { bytes, estimate, isTv, qualityNote, qualityTitle } from './util';

declare const Lampa: any;

/** The qualities this device downloads in, best first ("Исходное" needs the app from 1.0.5, or the iPhone's web app). */
export function qualities(): Quality[] {
  return srcQuality() ? ['src', 'max', 'opt', 'min'] : ['max', 'opt', 'min'];
}

/** The remembered quality when this device has it. Nothing to choose from: the source as it is (an app before 1.0.5
 *  does not know that word: its "max" is the same copy). */
export function savedQuality(): Quality | '' {
  if (!canEncode()) return srcQuality() ? 'src' : 'max';
  const q = getDl().settings.quality;
  return q && qualities().indexOf(q) >= 0 ? q : '';
}

function note(q: Quality, sec: number, srcMax: number, size: number): string {
  const known = sec > 0 || (q === 'src' && size > 0);
  return qualityNote(q, srcMax) + (known ? ' · ≈ ' + bytes(estimate(q, sec, srcMax, size)) : '');
}

/** The remembered quality, or the user's pick (then remembered). null: cancelled. sec: total length, for sizes;
 *  srcMax: the best height the source has (0: not known), so a 720p source is not promised 1080p; size: what the
 *  source files weigh (0: not known). */
export function ensureQuality(sec: number, srcMax = 0, size = 0): Promise<Quality | null> {
  const saved = savedQuality();
  if (saved) return Promise.resolve(saved);
  return pickQuality(sec, true, srcMax, size);
}

export function pickQuality(sec: number, remember: boolean, srcMax = 0, size = 0): Promise<Quality | null> {
  return new Promise((resolve) => {
    let picked: Quality | null = null;
    const done = () => {
      if (picked && remember) saveSettings({ quality: picked });
      resolve(picked);
    };
    if (isTv()) {
      let enabled = '';
      try { enabled = Lampa.Controller.enabled().name; } catch (e) { /* none */ }
      const restore = rememberFocus();
      const back = () => { Lampa.Controller.toggle(enabled); restore(); };
      Lampa.Select.show({
        title: T('Качество загрузки'),
        items: qualities().map((q) => ({ title: qualityTitle(q), subtitle: note(q, sec, srcMax, size), q })),
        onSelect: (a: any) => { picked = a.q; back(); done(); },
        onBack: () => { back(); done(); },
      });
      return;
    }
    const current = getDl().settings.quality;
    openSheet((close) => (
      <div className="mxd-q">
        <div className="mxd-q__title">{T('В каком качестве скачивать?')}</div>
        <div className="mxd-q__text">
          {remember
            ? T('Запомним выбор для следующих загрузок, поменять его можно в настройках, раздел Movixio.')
            : T('Для следующих загрузок.')}
        </div>
        <div className="mxd-q__list">
          {qualities().map((q) => (
            <Btn key={q} className={'mxd-q__opt' + (q === current ? ' is-current' : '')} onPress={() => { picked = q; close(); }}>
              <span className="mxd-q__name">{qualityTitle(q)}</span>
              <span className="mxd-q__note">{note(q, sec, srcMax, size)}</span>
            </Btn>
          ))}
        </div>
        <Btn className="mxd-q__cancel" onPress={close}>{T('Отмена')}</Btn>
      </div>
    ), done);
  });
}
