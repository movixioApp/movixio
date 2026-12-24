// node tools/i18n/test.mjs: the runtime (i18n.js) against CLDR (Node's own Intl) and by hand
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import vm from 'node:vm';

const src = readFileSync(new URL('./i18n.js', import.meta.url), 'utf8');

/** A page of a language: `files` are the tables its server has, `lampa` its words. */
function page(language, files = {}, lampa = null) {
  const asked = [];
  const w = { localStorage: { getItem: (k) => (k === 'language' ? language : null) } };
  w.XMLHttpRequest = function () {
    this.open = (m, u) => { this.u = u; };
    this.send = () => {
      asked.push(this.u);
      const name = /([a-z]+)\.js$/.exec(this.u)[1];
      this.status = files[name] ? 200 : 404;
      this.responseText = files[name] ? `MxT.put('${name}', ${JSON.stringify(files[name])})` : '';
    };
  };
  w.document = { head: { appendChild: (s) => asked.push('ahead ' + s.src) }, createElement: () => ({}) };
  if (lampa) w.Lampa = { Lang: { translate: (k) => lampa[k] || k } };
  w.window = w;
  vm.createContext(w);
  vm.runInContext(src, w);
  return Object.assign(w.MxT, { asked });
}

let bad = 0, all = 0;
function is(name, got, want) {
  all++;
  if (got === want) return;
  bad++;
  console.log('FAIL', name, JSON.stringify(got), '!=', JSON.stringify(want));
}

// the forms agree with CLDR for every whole number to 1200
const ru = page('ru');
for (const [code, cats] of Object.entries({ ru: ['one', 'few', 'many'], uk: ['one', 'few', 'many'], be: ['one', 'few', 'many'], en: ['one', 'other'] })) {
  const rule = new Intl.PluralRules(code);
  const off = [];
  for (let n = 0; n <= 1200; n++) if (cats[ru.form(code, n, cats.length)] !== rule.select(n)) off.push(n);
  is('plural ' + code, off.slice(0, 5).join(), '');
}

const SEASONS = '{n} сезон|{n} сезона|{n} сезонов';
is('ru: as it is', ru.T('Смотреть'), 'Смотреть');
is('ru: places', ru.T('осталось {min} мин', { min: 12 }), 'осталось 12 мин');
is('ru: a place with nothing for it', ru.T('осталось {min} мин', {}), 'осталось {min} мин');
is('ru: the note', ru.T('Готово##кнопка'), 'Готово');
is('ru: 1', ru.Tn(1, SEASONS), '1 сезон');
is('ru: 3', ru.Tn(3, SEASONS), '3 сезона');
is('ru: 11', ru.Tn(11, SEASONS), '11 сезонов');
is('ru: 1.5', ru.Tn(1.5, SEASONS), '1.5 сезона');
is('ru: number', ru.num(1.54, 1), '1,5');
is('ru: day', ru.day(new Date(2027, 0, 5)), '5 января');
is('ru: day, all of it', ru.day(new Date(2027, 0, 5), { year: 1, week: 1 }), 'вт, 5 января 2027');
ru.want();
is('ru: nothing is loaded', ru.asked.length, 0);

const EN = { 'Смотреть': 'Watch', [SEASONS]: '{n} season|{n} seasons', 'Готово##кнопка': 'Done', 'Готово': 'Ready', 'осталось {min} мин': '{min} min left' };
const en = page('en', { en: EN });
is('en', en.T('Смотреть'), 'Watch');
is('en: two meanings', en.T('Готово##кнопка') + en.T('Готово'), 'DoneReady');
is('en: 1', en.Tn(1, SEASONS), '1 season');
is('en: 21', en.Tn(21, SEASONS), '21 seasons');
is('en: place', en.T('осталось {min} мин', { min: 5 }), '5 min left');
is('en: a text it has not got', en.T('Нет такого'), 'Нет такого');
is('en: one request', en.asked.join(), '/lampa-main/plugins/movixio-ui/lang/en.js');
is('en: number', en.num(1.54, 1), '1.5');
is('en: day', en.day(new Date(2027, 0, 5), { year: 1 }), '5 January 2027');
is('en: no better words of Lampa', JSON.stringify(en.better('en')), '{}');
en.put('en', EN, { title_look: 'Watching' });
is('en: a better word of Lampa', en.better('en').title_look, 'Watching');
is('ru: Lampa is right', JSON.stringify(ru.better('ru')), '{}');

const uk = page('uk', { uk: { 'Смотреть': 'Дивитися', 'января': 'січня', [SEASONS]: '{n} сезон|{n} сезони|{n} сезонів' } });
uk.put('en', EN);
is('uk', uk.T('Смотреть'), 'Дивитися');
is('uk: its own forms', uk.Tn(5, SEASONS), '5 сезонів');
is('uk: what it has not got is English', uk.T('осталось {min} мин', { min: 5 }), '5 min left');
is('uk: day', uk.day(new Date(2027, 0, 5)), '5 січня');

const fr = page('fr', { en: EN, words: { 'Смотреть': 'title_watch', 'Готово': 'only_russian' } }, { title_watch: 'Regarder', only_russian: 'Готово' });
is('fr: Lampa\'s word', fr.T('Смотреть'), 'Regarder');
is('fr: a word Lampa has in Russian only', fr.T('Готово'), 'Ready');
is('fr: English forms', fr.Tn(1, SEASONS), '1 season');
is('fr: two requests', fr.asked.length, 2);

const cut = page('en', {});
is('no network: Russian', cut.T('Смотреть') + cut.T('Назад'), 'СмотретьНазад');
is('no network: asked once', cut.asked.length, 1);

const slow = page('en', { en: EN });
slow.want();
is('ahead', slow.asked.join(), 'ahead /lampa-main/plugins/movixio-ui/lang/en.js');
is('ahead, not there yet: at once', slow.T('Смотреть'), 'Watch');

const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '').replace(/^\s+/gm, '');
console.log(`${all - bad}/${all}`, bad ? 'BAD' : 'ok', `| ${code.length} B, ${gzipSync(code).length} B gzip`);
process.exitCode = bad ? 1 : 0;
