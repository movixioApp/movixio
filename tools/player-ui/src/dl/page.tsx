// "Загрузки": the downloads screen (a Lampa component, so Back, the menu and the remote work as everywhere) and
// playback of downloaded files through Lampa's own player (the same UI, timeline and next episode as online).
//
// The list: what is on its way first (a row each, with its picture and what it does), then what is here by titles. A
// title: its picture from the top of the screen, the button that goes on watching, a season's episodes as rows.

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { jobActions } from './get';
import { useJobs, type Job } from './jobs';
import {
  active, command, getDl, isWebDl, localUrl, overall, saveSettings, useDl, type DlGroup, type DlItem,
} from './native';
import { placeText, T, Tn } from '../i18n';
import { pickQuality } from './quality';
import { useDlMode } from './server';
import {
  Btn, IcoCheck, IcoDownload, IcoMore, IcoOffline, IcoPause, IcoPhone, IcoPlay, IcoRetry, IcoTrash, IcoWifi, openSheet, StateIcon,
} from './ui';
import {
  bytes, dateText, episodesText, fromDevice, groupOf, isTv, minutes, presetNote, qualityTitle, speed, stateText, titleOf, tmdbImage, yearOf,
} from './util';
import { localMark } from './voice';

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
    ...localMark(it),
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

/** The page of the title in the catalogue (offline there is none to show). */
function openTitle(card: any) {
  if (!card || !card.id) return;
  try {
    Lampa.Activity.push({ url: '', component: 'full', id: card.id, method: groupOf(card).split(':')[0], card, source: card.source || 'tmdb' });
  } catch (e) { /* Lampa not ready */ }
}

export function itemActions(it: DlItem) {
  const g = getDl().groups[it.group];
  openSheet((close) => (
    <div className="mxd-actions">
      <div className="mxd-actions__title">{itemLabel(it)}</div>
      <div className="mxd-actions__note">{[statusLine(it), it.voice].filter(Boolean).join(' · ')}</div>
      {it.state === 'done' && <Btn className="mxd-actions__btn" onPress={() => { close(); playDownloaded(it); }}><IcoPlay />{T('Смотреть')}</Btn>}
      {active(it) && <Btn className="mxd-actions__btn" onPress={() => { close(); command('pause', [it.id]); }}><IcoPause />{T('Приостановить')}</Btn>}
      {it.state === 'paused' && <Btn className="mxd-actions__btn" onPress={() => { close(); command('resume', [it.id]); }}><IcoDownload />{T('Продолжить')}</Btn>}
      {(it.state === 'error' || it.state === 'space') && <Btn className="mxd-actions__btn" onPress={() => { close(); command('retry', [it.id]); }}><IcoRetry />{T('Повторить')}</Btn>}
      {!downloadsOnTop() && <Btn className="mxd-actions__btn" onPress={() => { close(); openDownloads(it.group); }}><IcoPhone />{T('Открыть в загрузках')}</Btn>}
      {downloadsOnTop() && getDl().online && g && g.card && <Btn className="mxd-actions__btn" onPress={() => { close(); openTitle(g.card); }}><IcoMore />{T('Страница фильма или сериала')}</Btn>}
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
  const tv = t.items[0].kind === 'episode';
  const size = done.reduce((a, x) => a + (x.size || 0), 0);
  const seasons = Array.from(new Set(done.map((x) => x.season || 0))).sort((a, b) => a - b);
  const meta = tv
    ? [seasons.length === 1 ? placeText(seasons[0], 0) : Tn(seasons.length, '{n} сезон|{n} сезона|{n} сезонов'), episodesText(done.length)]
    : [yearOf(t.g && t.g.card) || T('Фильм')];
  const next = nextEpisode(t.items);
  const pct = next && next.resume ? watchedPct(next.it) : 0;
  const seen = done.every((x) => watchedPct(x) >= 90);
  return (
    <Btn className="mxd-title" onPress={onOpen}>
      <Img src={t.g && t.g.poster} className="mxd-title__poster" />
      <div className="mxd-title__body">
        <div className="mxd-title__name">{(t.g && titleOf(t.g.card)) || t.items[0].title}</div>
        <div className="mxd-title__meta">{meta.concat(size ? bytes(size) : '').filter(Boolean).join(' · ')}</div>
        {pct > 0 ? (
          <>
            <div className="mxd-title__status is-work">{T('Продолжить') + (tv ? ' · ' + placeText(next!.it.season || 0, next!.it.episode || 0) : '')}</div>
            <Bar value={pct / 100} />
          </>
        ) : seen ? <div className="mxd-title__status">{T('Просмотрено')}</div> : null}
      </div>
    </Btn>
  );
}

/** A download on its way: its picture, what it is, how far it is; a press asks what to do with it. */
function WorkRow({ it, g }: { it: DlItem; g?: DlGroup }) {
  const stop = it.state === 'error' || it.state === 'space';
  return (
    <div className="mxd-work">
      <Btn className="mxd-work__main" onPress={() => itemActions(it)}>
        <div className="mxd-ep__still"><Img src={it.still || (g && g.backdrop) || (g && g.poster)} className="mxd-ep__img" /></div>
        <div className="mxd-ep__body">
          <div className="mxd-ep__name">{it.title}</div>
          {it.kind === 'episode' && <div className="mxd-ep__meta">{placeText(it.season || 0, it.episode || 0)}</div>}
          <div className={'mxd-ep__status is-' + it.state}>{statusLine(it)}</div>
          {!stop && <Bar value={overall(it)} />}
        </div>
      </Btn>
      {/* the round button does the one thing it shows */}
      <Btn className="mxd-ep__state" label={active(it) ? T('Приостановить') : stop ? T('Повторить') : T('Продолжить')}
        onPress={() => command(active(it) ? 'pause' : stop ? 'retry' : 'resume', [it.id])}>
        <span className="mxd-act">{active(it) ? <IcoPause /> : stop ? <IcoRetry /> : <IcoDownload />}</span>
      </Btn>
    </div>
  );
}

function JobRow({ j }: { j: Job }) {
  const still = tmdbImage(j.card.backdrop_path || j.card.poster_path, 'w300');
  const what = j.season ? (j.eps.length > 1 ? placeText(j.season, 0) + ' · ' + episodesText(j.eps.length) : placeText(j.season, j.eps[0])) : '';
  return (
    <div className="mxd-work">
      <Btn className="mxd-work__main" onPress={() => jobActions(j)}>
        <div className="mxd-ep__still"><Img src={still} className="mxd-ep__img" /></div>
        <div className="mxd-ep__body">
          <div className="mxd-ep__name">{titleOf(j.card)}</div>
          {what && <div className="mxd-ep__meta">{what}</div>}
          <div className={'mxd-ep__status is-' + (j.state === 'fail' ? 'error' : 'queued')}>{j.step || T('Ищем раздачу…')}</div>
          {j.state !== 'fail' && <div className="mxd-bar is-find"><div className="mxd-bar__fill" /></div>}
        </div>
      </Btn>
      <Btn className="mxd-ep__state" label={T('Действия')} onPress={() => jobActions(j)}><span className="mxd-act"><IcoMore /></span></Btn>
    </div>
  );
}

const WORK_ROWS = 4; // on their way: more are behind «Показать все»

function Work({ items, groups, jobs }: { items: DlItem[]; groups: Record<string, DlGroup>; jobs: Job[] }) {
  const [whole, setWhole] = useState(false);
  const rank = (x: DlItem) => (x.state === 'downloading' ? 0 : x.state === 'server' ? 1 : x.state === 'error' || x.state === 'space' ? 2 : x.state === 'paused' ? 4 : 3);
  const list = items.map((x, i) => ({ x, i })).sort((a, b) => rank(a.x) - rank(b.x) || a.i - b.i).map((a) => a.x);
  const working = items.some(active);
  const paused = items.some((x) => x.state === 'paused');
  const rows = whole ? list : list.slice(0, Math.max(1, WORK_ROWS - jobs.length));
  const p = items.length ? items.reduce((a, x) => a + overall(x), 0) / items.length : 0;
  if (!items.length && !jobs.length) return null;
  return (
    <div className="mxd-block">
      <div className="mxd-block__head">
        <div className="mxd-h2">{working || jobs.length ? T('Скачивается') : T('Не закончено')}</div>
        {items.length > 1 && <div className="mxd-block__note">{Math.round(p * 100) + '%'}</div>}
        {(working || paused) && (
          <Btn className="mxd-chip" onPress={() => command(working ? 'pauseAll' : 'resumeAll')}>
            {working ? <><IcoPause />{items.length > 1 ? T('Остановить все') : T('Пауза')}</> : <><IcoDownload />{T('Продолжить')}</>}
          </Btn>
        )}
      </div>
      {jobs.map((j) => <JobRow key={'j' + j.id} j={j} />)}
      {rows.map((it) => <WorkRow key={it.id} it={it} g={groups[it.group]} />)}
      {rows.length < list.length && (
        <Btn className="mxd-more" onPress={() => setWhole(true)}>{Tn(list.length - rows.length, 'Ещё {n} в очереди|Ещё {n} в очереди|Ещё {n} в очереди')}</Btn>
      )}
    </div>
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
  return (
    <div className="mxd-empty">
      <div className="mxd-empty__ico"><IcoDownload /></div>
      <div className="mxd-empty__title">{T('Здесь будет то, что вы скачаете')}</div>
      <div className="mxd-empty__text">
        {T('Откройте фильм или сериал и нажмите «Скачать». Останется выбрать озвучку и качество. Скачанное смотрится без интернета.')}
      </div>
    </div>
  );
}

function ListView({ onOpen }: { onOpen(group: string): void }) {
  const s = useDl();
  const jobs = useJobs();
  const here = useMemo(() => titles(s.items.filter((x) => x.state === 'done'), s.groups), [s.items, s.groups]);
  const rest = s.items.filter((x) => x.state !== 'done');
  const nothing = !s.items.length && !jobs.length;
  return (
    <div className="mxd-page">
      {!s.online && <Offline />}
      <div className="mxd-page__head"><div className="mxd-h1">{T('Загрузки')}</div></div>
      {!nothing && <Storage />}
      <KeepOpen items={s.items} />
      {s.settings.wifiOnly && s.items.some((x) => x.state === 'wifi') && (
        <div className="mxd-hint"><IcoWifi />{T('Загрузка продолжится после подключения к Wi‑Fi.')}</div>
      )}
      <Work items={rest} groups={s.groups} jobs={jobs} />
      {here.length > 0 && (
        <div className="mxd-block">
          {(rest.length > 0 || jobs.length > 0) && <div className="mxd-block__head"><div className="mxd-h2">{T('Можно смотреть без интернета')}</div></div>}
          <div className="mxd-titles">{here.map((t) => <TitleRow key={t.group} t={t} onOpen={() => onOpen(t.group)} />)}</div>
        </div>
      )}
      {nothing && <Empty />}
      <Settings />
    </div>
  );
}

// ------------------------------------------------------------------ one title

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

function EpisodeRow({ it, next }: { it: DlItem; next: string }) {
  const done = it.state === 'done';
  const pct = watchedPct(it);
  const seen = pct >= 90;
  const sub = done ? [it.runtime ? T('{m} мин', { m: it.runtime }) : '', it.size ? bytes(it.size) : '', dateText(it.airDate)].filter(Boolean).slice(0, 2).join(' · ') : '';
  return (
    <div className={'mxd-ep' + (seen && !next ? ' is-seen' : '')}>
      <Btn className="mxd-ep__main" onPress={() => (done ? playDownloaded(it) : itemActions(it))}>
        <div className="mxd-ep__still">
          <Img src={it.still} className="mxd-ep__img" />
          {done && <span className="mxd-ep__go"><IcoPlay /></span>}
          {seen && <span className="mxd-ep__seen"><IcoCheck /></span>}
          {pct > 0 && !seen && <span className="mxd-ep__watched"><span style={{ width: pct + '%' }} /></span>}
        </div>
        <div className="mxd-ep__body">
          {next && <div className="mxd-ep__next">{next}</div>}
          <div className="mxd-ep__name">{it.episode}. {it.name || T('Серия {n}', { n: it.episode || 0 })}</div>
          {sub && <div className="mxd-ep__meta">{sub}</div>}
          {!done && <div className={'mxd-ep__status is-' + it.state}>{statusLine(it)}</div>}
          {!done && (active(it) || it.state === 'paused') && <Bar value={overall(it)} />}
        </div>
      </Btn>
      <Btn className="mxd-ep__state" label={T('Действия')} onPress={() => itemActions(it)}>
        {done ? <span className="mxd-act"><IcoMore /></span> : <StateIcon item={it} />}
      </Btn>
      {it.overview && <Cut className="mxd-ep__overview" text={it.overview} still={isTv()} />}
    </div>
  );
}

/** More of the same series: the sheet of its season (get.tsx), where there is one and the net. */
function moreOf(card: any, season: number): (() => void) | null {
  const g = (window as any).MovixioGet;
  return g && g.seasons() && card && card.id && getDl().online ? () => g.season(card, season) : null;
}

function GroupView({ group }: { group: string }) {
  const s = useDl();
  const jobs = useJobs().filter((j) => groupOf(j.card) === group);
  const g = s.groups[group];
  const items = s.items.filter((x) => x.group === group);
  const seasons = Array.from(new Set(items.map((x) => x.season || 0))).sort((a, b) => a - b);
  const next = nextEpisode(items);
  // the season one is in, else the one that is being downloaded
  const work = items.find(active);
  const [season, setSeason] = useState<number>(() => (next && (next.resume || watchedPct(next.it) < 90) ? next.it.season : work && work.season) || seasons[0] || 0);
  const chips = useRef<HTMLDivElement>(null);
  const tv = items.length > 0 && items[0].kind === 'episode';
  const card = (g && g.card) || {};
  const cur = seasons.indexOf(season) >= 0 ? season : seasons[0];
  useEffect(() => {
    const on = chips.current && chips.current.querySelector('.is-on') as HTMLElement | null;
    if (on && chips.current) chips.current.scrollLeft = on.offsetLeft - chips.current.clientWidth / 2 + on.offsetWidth / 2;
  }, [cur]);
  // the last of it was deleted here: nothing to look at any more
  const had = useRef(false);
  useEffect(() => {
    if (items.length) had.current = true;
    else if (had.current && !jobs.length) {
      had.current = false;
      try {
        const a = Lampa.Activity.active(); // deleted from the title's own page: this one lies under it
        if (a && a.component === COMPONENT && a.group === group) Lampa.Activity.backward();
      } catch (e) { /* the empty page stays */ }
    }
  }, [items.length, jobs.length]);
  if (!items.length) {
    return <div className="mxd-page">{jobs.length ? <Work items={[]} groups={s.groups} jobs={jobs} /> : <Empty />}</div>;
  }
  const eps = items.filter((x) => (x.season || 0) === cur).sort((a, b) => (a.episode || 0) - (b.episode || 0));
  const sMeta = g && g.seasons && g.seasons[String(cur)];
  const size = eps.reduce((a, x) => a + (x.state === 'done' ? x.size || 0 : 0), 0);
  const film = !tv ? items[0] : null;
  const genres = Array.isArray(card.genres) ? card.genres.map((x: any) => x.name).slice(0, 2).join(', ') : '';
  const meta = [yearOf(card), genres, card.vote_average ? '★ ' + Number(card.vote_average).toFixed(1) : ''].filter(Boolean).join(' · ');
  const more = tv ? moreOf(card, cur) : null;
  const filmPct = film ? watchedPct(film) : 0;
  const what = next && tv ? placeText(next.it.season || 0, next.it.episode || 0) : '';
  return (
    <div className="mxd-page mxd-page--title">
      <div className="mxd-hero">
        <Img src={(g && g.backdrop) || (g && g.poster)} className="mxd-hero__img" />
        <div className="mxd-hero__shade" />
        <div className="mxd-hero__body">
          {g && g.logo ? <Img src={g.logo} className="mxd-hero__logo" /> : <div className="mxd-hero__title">{titleOf(card) || items[0].title}</div>}
          <div className="mxd-hero__meta">{meta}</div>
        </div>
      </div>
      {!s.online && <Offline />}
      <div className="mxd-film">
        {film && film.state !== 'done'
          ? <Btn className="mxd-play is-wait" onPress={() => itemActions(film)}><StateIcon item={film} />{statusLine(film)}</Btn>
          : film ? <Btn className="mxd-play" onPress={() => playDownloaded(film)}><IcoPlay />{filmPct > 0 && filmPct < 90 ? T('Продолжить') : T('Смотреть')}</Btn>
            : next ? <Btn className="mxd-play" onPress={() => playDownloaded(next.it)}><IcoPlay /><span className="mxd-play__text">{(next.resume ? T('Продолжить') : T('Смотреть')) + ' · ' + what}</span></Btn>
              : <div className="mxd-film__note">{T('Первая серия ещё скачивается')}</div>}
        {film && <Btn className="mxd-round" label={T('Удалить')} onPress={() => confirmDelete(T('Удалить «{name}»?', { name: film.title }), [film.id])}><IcoTrash /></Btn>}
      </div>
      <KeepOpen items={items} />
      {card.overview && <Cut className="mxd-overview" text={card.overview} />}
      {tv && (
        <>
          {seasons.length > 1 && (
            <div ref={chips} className="mxd-chips mxd-chips--seasons">
              {seasons.map((n) => (
                <Btn key={n} className={'mxd-chip' + (n === cur ? ' is-on' : '')} onPress={() => setSeason(n)}>{placeText(n, 0)}</Btn>
              ))}
            </div>
          )}
          <div className="mxd-season-head">
            <div className="mxd-season-head__text">
              <div className="mxd-h2">{(sMeta && sMeta.name) || placeText(cur, 0)}</div>
              <div className="mxd-season-head__note">{(sMeta && sMeta.count && sMeta.count > eps.length ? T('{a} из {b}', { a: eps.length, b: episodesText(sMeta.count) }) : episodesText(eps.length)) + (size ? ' · ' + bytes(size) : '')}</div>
            </div>
            {more && (!sMeta || !sMeta.count || sMeta.count > eps.length) && <Btn className="mxd-chip" onPress={more}><IcoDownload />{T('Докачать')}</Btn>}
            <Btn className="mxd-round" label={T('Удалить сезон')} onPress={() => confirmDelete(T('Удалить {n} сезон {from}?', { n: cur, from: fromDevice() }), eps.map((x) => x.id))}><IcoTrash /></Btn>
          </div>
          {jobs.filter((j) => j.season === cur).map((j) => <JobRow key={'j' + j.id} j={j} />)}
          <div className="mxd-eps">
            {eps.map((it) => <EpisodeRow key={it.id} it={it} next={next && next.it.id === it.id ? (next.resume ? T('Продолжить') : watchedPct(it) < 90 && eps.some((x) => watchedPct(x) > 0) ? T('Следующая') : '') : ''} />)}
          </div>
        </>
      )}
    </div>
  );
}

/** A text cut after some lines (--mxd-cut): where it did not fit, «Ещё» at the end of the last line opens the rest in
 *  place, «Свернуть» after it closes it; a press on the text does the same. still: only the cut text (an episode's row on
 *  a TV: one more stop of the remote in each of them). */
function Cut({ text, className, still }: { text: string; className: string; still?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [line, setLine] = useState(''); // the height of a line where the text is longer than its place
  const [open, setOpen] = useState(false);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || open || still) return undefined;
    const look = () => {
      if (el.clientHeight) setLine(el.scrollHeight - el.clientHeight > 4 ? getComputedStyle(el).lineHeight : '');
    };
    look();
    if (typeof ResizeObserver !== 'function') return undefined;
    const eye = new ResizeObserver(look);
    eye.observe(el);
    return () => eye.disconnect();
  }, [text, open, still]);
  const turn = () => setOpen(!open);
  return (
    <div className={'mxd-cut ' + className + (line ? ' is-long' : '') + (open ? ' is-open' : '')}
      style={line ? { ['--line' as any]: line } : undefined} onClick={line ? turn : undefined}>
      <span className="mxd-cut__text" ref={ref}>{text}</span>
      {line && <Btn className="mxd-cut__more" onPress={turn}>{open ? T('Свернуть') : T('Ещё')}</Btn>}
    </div>
  );
}

// ------------------------------------------------------------------ the Lampa component

function Screen({ group, onReady }: { group: string; onReady(el: HTMLElement): void }) {
  const ref = useRef<HTMLDivElement>(null);
  const s = useDl();
  const own = group ? s.groups[group] : undefined;
  const item = group ? s.items.find((x) => x.group === group) : undefined;
  useEffect(() => { if (ref.current) onReady(ref.current); }, [group, s.ready, s.items.length]);
  return (
    <div ref={ref} className={'mxd-root' + (item ? ' is-title' : '')} data-name={item ? (own && titleOf(own.card)) || item.title : undefined}>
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

