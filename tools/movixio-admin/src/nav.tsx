import { useEffect, useState, type MouseEvent, type ReactNode } from 'react';

const root = '/admin';
const read = () => location.pathname.slice(root.length + 1).replace(/\/$/, '') || 'overview';
const go = new EventTarget();

export function usePage() {
  const [page, setPage] = useState(read);
  useEffect(() => {
    const update = () => setPage(read());
    addEventListener('popstate', update);
    go.addEventListener('go', update);
    return () => { removeEventListener('popstate', update); go.removeEventListener('go', update); };
  }, []);
  return page;
}

export function Link({ to, children, current }: { to: string; children: ReactNode; current?: boolean }) {
  const href = to === 'overview' ? root : `${root}/${to}`;
  const click = (e: MouseEvent) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;   // a new tab stays a new tab
    e.preventDefault();
    if (location.pathname !== href) history.pushState(null, '', href);
    go.dispatchEvent(new Event('go'));
    scrollTo(0, 0);
  };
  return <a href={href} onClick={click} aria-current={current ? 'page' : undefined}>{children}</a>;
}
