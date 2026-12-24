// "Загрузки": the downloads screen (a Lampa component, so Back, the menu and the remote work as everywhere) and
// playback of downloaded files through Lampa's own player (the same UI, timeline and next episode as online).

import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import {
  active, command, getDl, isWebDl, localUrl, overall, saveSettings, useDl, type DlGroup, type DlItem,
} from './native';
import { placeText, T, Tn } from '../i18n';
import { pickQuality } from './quality';
import { useDlMode } from './server';
import { Btn, IcoBack, IcoDownload, IcoOffline, IcoPause, IcoPhone, IcoPlay, IcoTrash, IcoWifi, openSheet, Ring, StateIcon } from './ui';
import { bytes, dateText, episodesText, fromDevice, minutes, presetNote, qualityTitle, speed, stateText, titleOf, yearOf } from './util';

declare const Lampa: any;

const COMPONENT = 'movixio_downloads';

// ------------------------------------------------------------------ playback

function playData(it: DlItem, g?: DlGroup) {
  const card = (g && g.card) || { title: it.title };
  let timeline: any;
  try { timeline = it.hash ? Lampa.Timeline.view(it.hash) : undefined; } catch (e) { timeline = undefined; }
  return {
    url: localUrl(it.file || ''),
    title: it.kind === 'episode' ? it.title + ' / ' + placeText(it.season || 0, it.episode || 0) : it.title,
    card,
    season: it.season,
    episode: it.episode,
    timeline,
    thumbnail: it.still ? localUrl(it.still) : '',
    subtitles: (it.subtitles || []).map((s) => ({ label: s.label || T('Субтитры'), url: localUrl(s.url) })),
    movixio_local: true,
  };
}

/** Play a downloaded film, or an episode with the season's other downloaded episodes as the playlist. */
export function playDownloaded(it: DlItem) {
  if (it.state !== 'done' || !it.file) return;
  const s = getDl();
  const g = s.groups[it.group];
  const first = playData(it, g);
  Lampa.Player.play(first);
  if (it.kind === 'episode') {
    const list = s.items
      .filter((x) => x.group === it.group && x.season === it.season && x.state === 'done' && x.file)
      .sort((a, b) => (a.episode || 0) - (b.episode || 0))
      .map((x) => (x.id === it.id ? first : playData(x, g)));
    if (list.length > 1) Lampa.Player.playlist(list);
  }
}

/** replace: instead of the screen on top (an offline start, where Lampa's start page cannot load). */
export function openDownloads(group?: string, replace?: boolean) {
  const a = { url: '', title: T('Загрузки'), component: COMPONENT, group: group || '', page: 1 };
  try {
    if (replace && Lampa.Activity.active()) Lampa.Activity.replace(a);
    else Lampa.Activity.push(a);
  } catch (e) { /* Lampa not ready */ }
}

export function downloadsOnTop(): boolean {
  try {
    const a = Lampa.Activity.active();
    return !!a && a.component === COMPONENT;
  } catch (e) {
    return false;
  }
}

// ------------------------------------------------------------------ pieces

function Img({ src, className }: { src?: string; className: string }) {
  const [ok, setOk] = useState(true);
  if (!src || !ok) return <div className={className + ' is-empty'} />;
  return <img className={className} src={localUrl(src)} alt="" loading="lazy" onError={() => setOk(false)} />;
}

function Bar({ value }: { value: number }) {
  return <div className="mxd-bar"><div className="mxd-bar__fill" style={{ width: Math.round(Math.max(0, Math.min(1, value)) * 100) + '%' }} /></div>;
}

function Offline() {
  return (
    <div className="mxd-offline">
      <IcoOffline />
      <span>{T('Нет подключения к интернету. Скачанное смотрится без сети.')}</span>
    </div>
  );
}

function Storage() {
  const s = useDl();
  const used = s.storage.used || s.items.reduce((a, x) => a + (x.state === 'done' ? x.size || 0 : x.bytes || 0), 0);
  const total = s.storage.total || 0;
  const free = s.storage.free || 0;
  return (
    <div className="mxd-storage">
      <div className="mxd-storage__text">
        <IcoPhone />
        <span>{T('Загрузки')}: <b>{bytes(used)}</b>{total ? ' · ' + T('свободно {a} из {b}', { a: bytes(free), b: bytes(total) }) : ''}</span>
      </div>
      {total > 0 && (
        <div className="mxd-storage__bar">
          <div className="mxd-storage__other" style={{ width: Math.max(0, Math.min(100, ((total - free - used) / total) * 100)) + '%' }} />
          <div className="mxd-storage__mine" style={{ width: Math.max(0.6, Math.min(100, (used / total) * 100)) + '%' }} />
        </div>
      )}
    </div>
  );
}

function itemLabel(it: DlItem): string {
  return it.kind === 'episode' ? placeText(it.season || 0, it.episode || 0) + (it.name ? ' · ' + it.name : '') : it.title;
}

function statusLine(it: DlItem): string {
  const base = stateText(it);
  if (it.state === 'downloading' && it.speed) return base + ' · ' + speed(it.speed);
  if (it.state === 'server' && it.server && it.server.eta) return base + ' · ' + T('ещё {time}', { time: minutes(it.server.eta) });
  return base;
}

function itemActions(it: DlItem) {
  openSheet((close) => (
    <div className="mxd-actions">
      <div className="mxd-actions__title">{itemLabel(it)}</div>
      <div className="mxd-actions__note">{statusLine(it)}</div>
      {it.state === 'done' && <Btn className="mxd-actions__btn" onPress={() => { close(); playDownloaded(it); }}><IcoPlay />{T('Смотреть')}</Btn>}
      {active(it) && <Btn className="mxd-actions__btn" onPress={() => { close(); command('pause', [it.id]); }}><IcoPause />{T('Приостановить')}</Btn>}
      {it.state === 'paused' && <Btn className="mxd-actions__btn" onPress={() => { close(); command('resume', [it.id]); }}><IcoDownload />{T('Продолжить')}</Btn>}
      {(it.state === 'error' || it.state === 'space') && <Btn className="mxd-actions__btn" onPress={() => { close(); command('retry', [it.id]); }}><IcoDownload />{T('Повторить')}</Btn>}
      <Btn className="mxd-actions__btn is-danger" onPress={() => { close(); command('delete', [it.id]); }}>
        <IcoTrash />{it.state === 'done' ? T('Удалить {from}', { from: fromDevice() }) : T('Отменить загрузку')}
      </Btn>
    </div>
  ));
}

function confirmDelete(title: string, ids: string[]) {
  openSheet((close) => (
    <div className="mxd-actions">
      <div className="mxd-actions__title">{title}</div>
      <div className="mxd-actions__note">{T('Файлы удалятся {from}. Смотреть онлайн можно как раньше.', { from: fromDevice() })}</div>
      <Btn className="mxd-actions__btn is-danger" onPress={() => { close(); command('delete', ids); }}><IcoTrash />{T('Удалить')}</Btn>
      <Btn className="mxd-actions__btn is-quiet" onPress={close}>{T('Отмена')}</Btn>
    </div>
  ));
}

// ------------------------------------------------------------------ list of titles

interface Title {
  group: string;
  g?: DlGroup;
  items: DlItem[];
}

function titles(items: DlItem[], groups: Record<string, DlGroup>): Title[] {
  const by = new Map<string, Title>();
  items.forEach((it) => {
    let t = by.get(it.group);
    if (!t) { t = { group: it.group, g: groups[it.group], items: [] }; by.set(it.group, t); }
    t.items.push(it);
  });
  const last = (t: Title) => Math.max(...t.items.map((x) => x.doneAt || x.added || 0));
  return Array.from(by.values()).sort((a, b) => last(b) - last(a));
}

function TitleRow({ t, onOpen }: { t: Title; onOpen(): void }) {
  const done = t.items.filter((x) => x.state === 'done');
  const work = t.items.filter(active);
  const tv = t.items[0].kind === 'episode';
  const size = t.items.reduce((a, x) => a + (x.state === 'done' ? x.size || 0 : 0), 0);
  const seasons = new Set(t.items.map((x) => x.season));
  const meta = tv
    ? [T('Сериал'), seasons.size > 1 ? Tn(seasons.size, '{n} сезон|{n} сезона|{n} сезонов') : '', episodesText(t.items.length)]
    : [T('Фильм'), yearOf(t.g && t.g.card)];
  let status = '';
  if (work.length) {
    const p = t.items.reduce((a, x) => a + (x.state === 'done' ? 1 : overall(x)), 0) / t.items.length;
    status = (tv ? T('Скачано {a} из {b}', { a: done.length, b: t.items.length }) : T('Скачивается')) + ' · ' + Math.round(p * 100) + '%';
  } else if (t.items.some((x) => x.state === 'error' || x.state === 'space')) status = T('Есть ошибки');
  else if (t.items.some((x) => x.state === 'paused')) status = T('На паузе');
  else if (done.length === t.items.length) status = bytes(size);
  return (
    <Btn className="mxd-title" onPress={onOpen}>
      <Img src={t.g && t.g.poster} className="mxd-title__poster" />
      <div className="mxd-title__body">
        <div className="mxd-title__name">{(t.g && titleOf(t.g.card)) || t.items[0].title}</div>
        <div className="mxd-title__meta">{meta.filter(Boolean).join(' · ')}</div>
        <div className={'mxd-title__status' + (work.length ? ' is-work' : '')}>{status}</div>
        {work.length > 0 && <Bar value={t.items.reduce((a, x) => a + (x.state === 'done' ? 1 : overall(x)), 0) / t.items.length} />}
      </div>
    </Btn>
  );
}

function Settings() {
  const s = useDl();
  const encode = useDlMode() === 'encode';
  const q = s.settings.quality;
  if (!encode && isWebDl()) return null; // nothing to set there
  return (
    <div className="mxd-settings">
      <div className="mxd-h2">{T('Настройки загрузок')}</div>
      {encode && (
        <Btn className="mxd-setting" onPress={() => { pickQuality(0, true); }}>
          <span className="mxd-setting__name">{T('Качество')}</span>
          <span className="mxd-setting__value">{q ? qualityTitle(q) + ', ' + presetNote(q) : T('Спрашивать')}</span>
        </Btn>
      )}
      {!isWebDl() && (
        <Btn className="mxd-setting" onPress={() => saveSettings({ wifiOnly: !s.settings.wifiOnly })}>
          <span className="mxd-setting__name"><IcoWifi />{T('Только по Wi‑Fi')}</span>
          <span className={'mxd-switch' + (s.settings.wifiOnly ? ' is-on' : '')} />
        </Btn>
      )}
    </div>
  );
}

/** The iPhone's home-screen app downloads only while it is open: say so while there is work. */
function KeepOpen({ items }: { items: DlItem[] }) {
  if (!isWebDl() || !items.some(active)) return null;
  return (
    <div className="mxd-hint mxd-hint--web">
      <IcoPhone />
      <span>
        {T('wakeLock' in navigator
          ? 'Загрузка идёт, пока приложение открыто: экран не гаснет до её конца. Если свернуть приложение, она продолжится при следующем открытии.'
          : 'Загрузка идёт, пока приложение открыто: не блокируйте экран до её конца. Если свернуть приложение, она продолжится при следующем открытии.')}
      </span>
    </div>
  );
}

function Empty() {
  const encode = useDlMode() === 'encode';
  return (
    <div className="mxd-empty">
      <div className="mxd-empty__ico"><IcoDownload /></div>
      <div className="mxd-empty__title">{T('Здесь будет то, что вы скачаете')}</div>
      <div className="mxd-empty__text">
        {T(encode ? 'Откройте фильм или сериал и нажмите «Скачать»: раздача, сезон, качество. Скачанное смотрится без интернета.'
          : 'Откройте фильм или сериал и нажмите «Скачать»: останется выбрать раздачу. Скачанное смотрится без интернета.')}
      </div>
    </div>
  );
}

function ListView({ onOpen }: { onOpen(group: string): void }) {
  const s = useDl();
  const list = useMemo(() => titles(s.items, s.groups), [s.items, s.groups]);
  const working = s.items.filter(active);
  const paused = s.items.filter((x) => x.state === 'paused');
  return (
    <div className="mxd-page">
      {!s.online && <Offline />}
      <div className="mxd-page__head">
        <div className="mxd-h1">{T('Загрузки')}</div>
        {(working.length > 0 || paused.length > 0) && (
          <Btn className="mxd-chip" onPress={() => command(working.length ? 'pauseAll' : 'resumeAll')}>
            {working.length ? <><IcoPause />{T('Пауза')}</> : <><IcoDownload />{T('Продолжить')}</>}
          </Btn>
        )}
      </div>
      <Storage />
      <KeepOpen items={s.items} />
      {s.settings.wifiOnly && s.items.some((x) => x.state === 'wifi') && (
        <div className="mxd-hint"><IcoWifi />{T('Загрузка продолжится после подключения к Wi‑Fi.')}</div>
      )}
      {list.length ? list.map((t) => <TitleRow key={t.group} t={t} onOpen={() => onOpen(t.group)} />) : <Empty />}
      <Settings />
    </div>
  );
}

// ------------------------------------------------------------------ one title

function EpisodeRow({ it }: { it: DlItem }) {
  const watched = useMemo(() => {
    try { return it.hash ? Lampa.Timeline.view(it.hash) : null; } catch (e) { return null; }
  }, [it.hash, it.state]);
  const pct = watched && watched.percent ? watched.percent : 0;
  return (
    <div className="mxd-ep">
      <Btn className="mxd-ep__main" onPress={() => (it.state === 'done' ? playDownloaded(it) : itemActions(it))}>
        <div className="mxd-ep__still">
          <Img src={it.still} className="mxd-ep__img" />
          {it.runtime ? <span className="mxd-ep__time">{T('{m} мин', { m: it.runtime })}</span> : null}
          {pct > 0 && <span className="mxd-ep__watched"><span style={{ width: pct + '%' }} /></span>}
        </div>
        <div className="mxd-ep__body">
          <div className="mxd-ep__name">{it.episode}. {it.name || T('Серия {n}', { n: it.episode || 0 })}</div>
          <div className="mxd-ep__meta">
            {[dateText(it.airDate), it.state === 'done' && it.size ? bytes(it.size) : ''].filter(Boolean).join(' · ')}
          </div>
          {it.state !== 'done' && <div className={'mxd-ep__status is-' + it.state}>{statusLine(it)}</div>}
          {it.state !== 'done' && (active(it) || it.state === 'paused') && <Bar value={overall(it)} />}
        </div>
      </Btn>
      <Btn className="mxd-ep__state" label={T('Действия')} onPress={() => itemActions(it)}><StateIcon item={it} /></Btn>
      {it.overview && <div className="mxd-ep__overview">{it.overview}</div>}
    </div>
  );
}

function watchedPct(it: DlItem): number {
  try {
    const t = it.hash ? Lampa.Timeline.view(it.hash) : null;
    return t && t.percent ? t.percent : 0;
  } catch (e) {
    return 0;
  }
}

/** What "▶" plays: the episode being watched, else the first downloaded one not watched yet (in order). */
function nextEpisode(items: DlItem[]): { it: DlItem; resume: boolean } | null {
  const done = items
    .filter((x) => x.state === 'done' && x.file)
    .sort((a, b) => (a.season || 0) - (b.season || 0) || (a.episode || 0) - (b.episode || 0));
  if (!done.length) return null;
  let last = -1;
  done.forEach((x, i) => { if (watchedPct(x) > 0) last = i; });
  if (last >= 0 && watchedPct(done[last]) < 90) return { it: done[last], resume: true };
  const next = done.slice(last + 1).find((x) => watchedPct(x) < 90) || done.find((x) => watchedPct(x) < 90) || done[0];
  return { it: next, resume: false };
}

function ContinueButton({ items }: { items: DlItem[] }) {
  const n = nextEpisode(items);
  if (!n) return null;
  const what = placeText(n.it.season || 0, n.it.episode || 0);
  return (
    <div className="mxd-film">
      <Btn className="mxd-play" onPress={() => playDownloaded(n.it)}><IcoPlay />{n.resume ? T('Продолжить') + ' · ' + what : what}</Btn>
    </div>
  );
}

function GroupView({ group }: { group: string }) {
  const s = useDl();
  const g = s.groups[group];
  const items = s.items.filter((x) => x.group === group);
  const seasons = Array.from(new Set(items.map((x) => x.season || 0))).sort((a, b) => a - b);
  const [season, setSeason] = useState<number>(seasons[0] || 0);
  const tv = items.length > 0 && items[0].kind === 'episode';
  const card = (g && g.card) || {};
  if (!items.length) {
    return <div className="mxd-page"><Empty /></div>;
  }
  const cur = seasons.indexOf(season) >= 0 ? season : seasons[0];
  const eps = items.filter((x) => (x.season || 0) === cur).sort((a, b) => (a.episode || 0) - (b.episode || 0));
  const sMeta = g && g.seasons && g.seasons[String(cur)];
  const size = eps.reduce((a, x) => a + (x.state === 'done' ? x.size || 0 : 0), 0);
  const film = !tv ? items[0] : null;
  const genres = Array.isArray(card.genres) ? card.genres.map((x: any) => x.name).slice(0, 2).join(', ') : '';
  const meta = [yearOf(card), tv ? T('сериал') : T('фильм'), genres, card.vote_average ? '★ ' + Number(card.vote_average).toFixed(1) : '']
    .filter(Boolean).join(' · ');
  return (
    <div className="mxd-page mxd-page--title">
      {!s.online && <Offline />}
      <div className="mxd-hero">
        <Img src={(g && g.backdrop) || (g && g.poster)} className="mxd-hero__img" />
        <div className="mxd-hero__shade" />
        <div className="mxd-hero__body">
          {g && g.logo ? <Img src={g.logo} className="mxd-hero__logo" /> : <div className="mxd-hero__title">{titleOf(card) || items[0].title}</div>}
          <div className="mxd-hero__meta">{meta}</div>
        </div>
      </div>
      {film && (
        <div className="mxd-film">
          {film.state === 'done'
            ? <Btn className="mxd-play" onPress={() => playDownloaded(film)}><IcoPlay />{T('Смотреть')}</Btn>
            : <Btn className="mxd-play is-wait" onPress={() => itemActions(film)}><StateIcon item={film} />{statusLine(film)}</Btn>}
          <Btn className="mxd-round" label={T('Удалить')} onPress={() => confirmDelete(T('Удалить «{name}»?', { name: film.title }), [film.id])}><IcoTrash /></Btn>
        </div>
      )}
      {tv && <ContinueButton items={items} />}
      <KeepOpen items={items} />
      {card.overview && <div className="mxd-overview">{card.overview}</div>}
      {tv && (
        <>
          {seasons.length > 1 && (
            <div className="mxd-chips">
              {seasons.map((n) => (
                <Btn key={n} className={'mxd-chip' + (n === cur ? ' is-on' : '')} onPress={() => setSeason(n)}>{placeText(n, 0)}</Btn>
              ))}
            </div>
          )}
          <div className="mxd-season-head">
            <div>
              <div className="mxd-h2">{(sMeta && sMeta.name) || placeText(cur, 0)}</div>
              <div className="mxd-season-head__note">{episodesText(eps.length) + (size ? ' · ' + bytes(size) : '')}</div>
            </div>
            <Btn className="mxd-round" label={T('Удалить сезон')} onPress={() => confirmDelete(T('Удалить {n} сезон {from}?', { n: cur, from: fromDevice() }), eps.map((x) => x.id))}><IcoTrash /></Btn>
          </div>
          {sMeta && sMeta.overview && <div className="mxd-overview mxd-overview--season">{sMeta.overview}</div>}
          <div className="mxd-eps">{eps.map((it) => <EpisodeRow key={it.id} it={it} />)}</div>
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------------ the Lampa component

function Screen({ group, onReady }: { group: string; onReady(el: HTMLElement): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const s = useDl();
  useEffect(() => { if (ref.current) onReady(ref.current); }, [group, s.ready, s.items.length]);
  return (
    <div ref={ref} className="mxd-root">
      {group ? <GroupView group={group} /> : <ListView onOpen={(g) => openDownloads(g)} />}
    </div>
  );
}

function component(this: any, object: any) {
  const html = document.createElement('div');
  html.className = 'mxd-activity';
  let root: Root | null = null;
  let last: HTMLElement | null = null;
  let body: HTMLElement | null = null;

  const focusable = () => body;
  const screenIsOurs = () => {
    try { return Lampa.Controller.enabled().name === 'content' && Lampa.Activity.active().activity === this.activity; } catch (e) { return false; }
  };

  this.create = () => {
    root = createRoot(html);
    root.render(<Screen group={object.group || ''} onReady={(el) => {
      body = el;
      // new rows: Lampa's remote navigation and its click → hover:enter must know them. The first render comes after
      // start() (React draws later), so the first focus is given here: the main thing on the screen, not the chips.
      if (this.started && screenIsOurs()) {
        try {
          Lampa.Controller.collectionSet(el);
          const first = el.querySelector('.mxd-play, .mxd-title, .mxd-ep__main') as HTMLElement | null;
          Lampa.Controller.collectionFocus(last && last.isConnected ? last : first || false, el);
        } catch (e) { /* no controller */ }
      }
    }} />);
    setTimeout(() => {
      try { this.activity.loader(false); this.activity.toggle(); } catch (e) { /* older Lampa */ }
    }, 0);
    return html;
  };

  this.start = () => {
    this.started = true;
    const nav = (window as any).Navigator;
    Lampa.Controller.add('content', {
      link: this,
      toggle: () => {
        const el = focusable();
        if (!el) return;
        Lampa.Controller.collectionSet(el);
        Lampa.Controller.collectionFocus(last && last.isConnected ? last : false, el);
      },
      left: () => { if (nav.canmove('left')) nav.move('left'); else Lampa.Controller.toggle('menu'); },
      right: () => nav.move('right'),
      up: () => { if (nav.canmove('up')) nav.move('up'); else Lampa.Controller.toggle('head'); },
      down: () => nav.move('down'),
      back: () => Lampa.Activity.backward(),
    });
    Lampa.Controller.toggle('content');
  };

  // remember the focused row, keep it on screen (remote)
  html.addEventListener('focusin', () => { /* no-op: Lampa does not move DOM focus */ });
  const track = new MutationObserver(() => {
    const f = html.querySelector('.selector.focus') as HTMLElement | null;
    if (f && f !== last) {
      last = f;
      try { f.scrollIntoView({ block: 'nearest' }); } catch (e) { /* old engine */ }
    }
  });
  track.observe(html, { subtree: true, attributes: true, attributeFilter: ['class'] });

  this.pause = () => { /* nothing runs */ };
  this.stop = () => { /* nothing runs */ };
  this.render = () => html;
  this.destroy = () => {
    track.disconnect();
    if (root) root.unmount();
    root = null;
    html.remove();
  };
}

export function registerPage() {
  try { Lampa.Component.add(COMPONENT, component); } catch (e) { /* Lampa too old */ }
}

/** The "online → offline" switch for the player: a downloaded episode plays from the phone. */
export function localFor(key: string): DlItem | undefined {
  return getDl().items.find((x) => x.key === key && x.state === 'done' && !!x.file);
}

void IcoBack;
void Ring;
