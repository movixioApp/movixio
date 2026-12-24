// The viewer's language (tools/i18n/i18n.js, part of movixio-ui, which loads this bundle): the Russian text itself is
// the key. A movixio-ui of an earlier build, still in the browser's cache, has none: the Russian text then.

type Vars = Record<string, string | number>;

interface I18n {
  T(text: string, vars?: Vars): string;
}

const own = (window as unknown as { MxT?: I18n }).MxT;

export function T(text: string, vars?: Vars): string {
  if (own) return own.T(text, vars);
  return text.split('##')[0].replace(/\{(\w+)\}/g, (m, k: string) => (vars && vars[k] !== undefined ? String(vars[k]) : m));
}
