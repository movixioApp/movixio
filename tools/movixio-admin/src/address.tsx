import { useState } from 'react';
import { post, type Probe } from './api';
import { duration } from './format';
import { Button, Icon, Select, Text } from './ui';

export const tmdb: [string, string][] = [['api.themoviedb.org', 'Официальный, api.themoviedb.org'], ['apitmdb.cub.black', 'Зеркало apitmdb.cub.black']];
export const pictures: [string, string][] = [['https://image.tmdb.org', 'Официальный, image.tmdb.org'], ['https://imagetmdb.com', 'Зеркало imagetmdb.com'], ['https://imagetmdb.cub.black', 'Зеркало cub.black'], ['https://nl.imagetmdb.com', 'Зеркало nl.imagetmdb.com']];

/** One of the known addresses or one's own. */
export function Address({ options, value, onChange, placeholder, label }: { options: [string, string][]; value: string; onChange: (v: string, picked: boolean) => void; placeholder: string; label: string }) {
  const known = options.some(([o]) => o === value), [own, setOwn] = useState(!known);
  return (
    <>
      <Select label={label} value={own ? 'own' : value} options={[...options, ['own', 'Свой адрес']]} onChange={x => { setOwn(x === 'own'); if (x !== 'own') onChange(x, true); }} />
      {own && <Text label="Свой адрес" value={value} onChange={x => onChange(x, false)} placeholder={placeholder} />}
    </>
  );
}

const states: Record<Probe['state'], [string, 'ok' | 'warn' | 'bad']> = {
  ok: ['открывается', 'ok'], key: ['не принял ключ', 'bad'], bad: ['отвечает с ошибкой', 'warn'], cut: ['обрывает большие картинки', 'warn'], none: ['не открывается', 'bad'],
};
export function Check({ what, value, names }: { what: 'tmdb' | 'images'; value?: string; names: [string, string][] }) {
  const [list, setList] = useState<Probe[] | null>(null), [busy, setBusy] = useState(false), [lost, setLost] = useState(false);
  const run = async () => {
    setBusy(true); setLost(false);
    try { setList(await post<Probe[]>('/settings/check', { what, value })); } catch { setLost(true); }
    setBusy(false);
  };
  const name = (id: string) => (names.find(([a]) => a === id)?.[1] ?? id).replace(/^Официальный, |^Зеркало /, '');
  return (
    <div className="check">
      <Button busy={busy} onClick={run}>{busy ? 'Проверяем' : 'Проверить с этого сервера'}</Button>
      {lost && <p className="error"><Icon name="bad" size={16} />Сервер не ответил</p>}
      {list && <ul>{list.map(p => <li key={p.id} className={states[p.state][1]}><Icon name={states[p.state][1]} size={16} /><span>{name(p.id)}</span><em>{states[p.state][0]}{p.state === 'ok' ? `, ${duration(p.ms)}` : ''}</em></li>)}</ul>}
    </div>
  );
}
