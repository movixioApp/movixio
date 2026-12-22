// Movixio's look for a computer: a React + Motion layer over Lampa's pages, loaded by movixio-ui on a PC
// (src/movixio-ui.js «the desk look» sets window.mxu_desk first). It draws the top bar, the main page's hero and the
// preview on hover, and lights a poster's surface under the pointer; Lampa's pages, keys and data stay where they are.
// A failure here must never take Lampa down: each part is guarded, and without the bridge nothing starts.

import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { MotionConfig } from 'motion/react';
import css from './styles.css?inline';
import { bridge, useMotionLevel } from './bridge';
import { TopBar } from './TopBar';
import { HeroPortal } from './Hero';
import { Preview } from './Preview';
import { PageHead } from './PageHead';
import { KeysHelp } from './KeysHelp';
import { startShine } from './shine';

class Guard extends Component<{ name: string; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(e: unknown) {
    try {
      console.warn('[movixio-ui] desk', this.props.name, e instanceof Error ? e.message : e);
    } catch (x) {
      /* no console */
    }
  }

  render() {
    return this.state.failed ? null : this.props.children;
  }
}

function App() {
  const level = useMotionLevel();
  return (
    <MotionConfig reducedMotion={level === 'full' ? 'never' : 'always'} transition={level === 'off' ? { duration: 0 } : undefined}>
      <Guard name="top">
        <TopBar />
      </Guard>
      <Guard name="hero">
        <HeroPortal />
      </Guard>
      <Guard name="head">
        <PageHead />
      </Guard>
      <Guard name="preview">
        <Preview />
      </Guard>
      <Guard name="keys">
        <KeysHelp />
      </Guard>
    </MotionConfig>
  );
}

function boot() {
  if (document.getElementById('mvx-root')) return;
  const style = document.createElement('style');
  style.id = 'mvx-css';
  style.textContent = css;
  document.head.appendChild(style);
  const root = document.createElement('div');
  root.id = 'mvx-root';
  document.body.appendChild(root);
  createRoot(root).render(<App />);
  startShine();
  document.body.classList.add('mvx-ready');
}

function wait(tries: number) {
  if ((window as any).mxu_desk && document.body) {
    try {
      bridge();
      boot();
    } catch (e) {
      try {
        console.warn('[movixio-ui] desk boot', e instanceof Error ? e.message : e);
      } catch (x) {
        /* no console */
      }
    }
    return;
  }
  if (tries > 200) return; // no movixio-ui on this page
  setTimeout(() => wait(tries + 1), 100);
}

wait(0);
