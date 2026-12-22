// A poster's surface follows the pointer: a soft light where the pointer is (the canvas's «Блик за курсором»). One
// listener for the page, one frame at most per move, only the poster under the pointer is touched; not with the keys,
// not with reduced motion or the animations off (the CSS keeps it still there).

import { bridge } from './bridge';

let view: HTMLElement | null = null;
let queued = false;
let px = 0;
let py = 0;

function frame() {
  queued = false;
  if (!view) return;
  const r = view.getBoundingClientRect();
  if (!r.width || !r.height) return;
  view.style.setProperty('--mvx-x', Math.round(((px - r.left) / r.width) * 100) + '%');
  view.style.setProperty('--mvx-y', Math.round(((py - r.top) / r.height) * 100) + '%');
}

export function startShine() {
  document.addEventListener(
    'pointermove',
    (e) => {
      if (e.pointerType && e.pointerType !== 'mouse') return;
      const t = e.target as Element | null;
      const v = t && t.closest ? (t.closest('.card .card__view') as HTMLElement | null) : null;
      if (v !== view) {
        view = v;
        if (v && !v.querySelector(':scope > .mvx-shine')) {
          const i = document.createElement('i');
          i.className = 'mvx-shine';
          i.setAttribute('aria-hidden', 'true');
          v.appendChild(i);
        }
      }
      if (!v || bridge().keyboard()) return;
      px = e.clientX;
      py = e.clientY;
      if (!queued) {
        queued = true;
        requestAnimationFrame(frame);
      }
    },
    { passive: true },
  );
}
