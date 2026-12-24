/* The viewer's language in our own scripts, gettext's way: the Russian text itself is the key.
 *   T('Смотреть')                                  'Watch'
 *   T('осталось {min} мин', { min: 12 })           places by name
 *   T('Готово##кнопка')                            one Russian word, two meanings: what follows ## is for the translator only
 *   Tn(5, '{n} сезон|{n} сезона|{n} сезонов')      '5 seasons': the forms by the rules of the language the text came from
 *   var LIST = [N('Да'), N('Нет')]; T(LIST[0])     texts kept in a list or a table: N() only marks them for the check
 *   MxT.num(1.5, 1)                                '1,5', in English '1.5'
 *   MxT.day(date, { year: 1 })                     '5 января 2027', 'January 5, 2027'
 * Russian needs no table: nothing is loaded for it. A text a table has not got is the English one, then the Russian.
 * The tables are /lampa-main/plugins/movixio-ui/lang/<code>.js (tools/i18n/*.json, put there by movixio-ui's build).
 * ES5 and nothing of Lampa's: it runs before everything on our page, and inside player-ui on somebody else's Lampa. */
(function (w) {
  'use strict';
  if (w.MxT) return;

  var FULL = { en: 1, uk: 1, be: 1 };  // our own translations; Lampa's other languages: its words where they fit, over English
  var tables = {};   // code -> { text: translation }
  var asked = {};    // a table is on its way
  var gone = {};     // … has not come at all
  var lampa = {};    // code -> { Lampa's name: a better word than Lampa's own } (lampa.json, comes with the table)
  var words = null;  // our text -> Lampa's name for the same words (words.json)
  var base = '/lampa-main/plugins/movixio-ui/lang/';

  function lang() {
    try { return w.localStorage.getItem('language') || 'ru'; } catch (e) { return 'ru'; }
  }

  // Which form of a plural: CLDR's rules for whole numbers (a TV of 2018 has no Intl.PluralRules)
  function slavic(n) {
    var a = n % 10, b = n % 100;
    return a === 1 && b !== 11 ? 0 : a >= 2 && a <= 4 && (b < 12 || b > 14) ? 1 : 2;
  }
  var RULES = { ru: slavic, uk: slavic, be: slavic };

  function form(code, n, count) {
    n = Math.abs(+n || 0);
    var rule = RULES[code];
    var i = rule ? (n % 1 ? 1 : rule(n)) : n === 1 ? 0 : 1; // «1,5 сезона»
    return i < count ? i : count - 1;
  }

  function files(code) {
    return code === 'ru' ? [] : FULL[code] ? [code] : ['en', 'words'];
  }

  function put(code, table, better) {
    if (code === 'words') words = table;
    else tables[code] = table;
    if (better) lampa[code] = better;
  }

  /** Lampa's own words that read wrong in this language: movixio-ui puts ours into Lampa's table. */
  function better(code) {
    need(code);
    return lampa[code] || {};
  }

  function here(name) {
    return name === 'words' ? !!words : !!tables[name];
  }

  /** Asks for the tables of a language ahead, not in the way of anything: the page's start does. */
  function want(code) {
    var list = files(code || lang());
    for (var i = 0; i < list.length; i++) {
      if (here(list[i]) || asked[list[i]]) continue;
      asked[list[i]] = true;
      var s = document.createElement('script');
      s.src = base + list[i] + '.js';
      s.async = true;
      (document.head || document.documentElement).appendChild(s);
    }
  }

  /** The same at once, when a text is to be drawn and its table is not there yet (a slow network, a language chosen a
   *  moment ago, a foreign Lampa). Without the network the text stays Russian. */
  function need(code) {
    var list = files(code);
    for (var i = 0; i < list.length; i++) {
      if (here(list[i]) || gone[list[i]]) continue;
      gone[list[i]] = true;
      try {
        var x = new XMLHttpRequest();
        x.open('GET', base + list[i] + '.js', false);
        x.send();
        if (x.status === 200) (0, eval)(x.responseText); // our own file: MxT.put('en', {…})
      } catch (e) { /* no network */ }
    }
  }

  /** Lampa's words for our text in a language we have no table for. It answers in Russian for what it has not got. */
  function lampas(key, code) {
    var name = words && words[key];
    if (!name || !w.Lampa || !w.Lampa.Lang) return '';
    var t = w.Lampa.Lang.translate(name);
    return typeof t === 'string' && t !== name && (code === 'bg' || !/[\u0400-\u04FF]/.test(t)) ? t : '';
  }

  /** [the text, the language it is in] */
  function find(key) {
    var code = lang();
    if (code !== 'ru') {
      need(code);
      if (tables[code] && typeof tables[code][key] === 'string') return [tables[code][key], code];
      var t = FULL[code] ? '' : lampas(key, code);
      if (t) return [t, code];
      if (tables.en && typeof tables.en[key] === 'string') return [tables.en[key], 'en'];
    }
    return [key.split('##')[0], 'ru'];
  }

  function fill(text, vars) {
    return vars ? text.replace(/\{(\w+)\}/g, function (m, k) { return vars[k] === undefined || vars[k] === null ? m : String(vars[k]); }) : text;
  }

  function T(key, vars) {
    return fill(find(key)[0], vars);
  }

  function N(key) {
    return key;
  }

  function Tn(n, key, vars) {
    var f = find(key);
    var forms = f[0].split('|');
    var all = { n: n };
    for (var k in vars) all[k] = vars[k];
    return fill(forms[form(f[1], n, forms.length)], all);
  }

  /** A number with the language's own decimal sign. */
  function num(value, digits) {
    var s = digits === undefined ? String(value) : (+value).toFixed(digits);
    return /^(en|zh|he)$/.test(lang()) ? s : s.replace('.', ',');
  }

  var MONTHS = [N('января'), N('февраля'), N('марта'), N('апреля'), N('мая'), N('июня'), N('июля'), N('августа'), N('сентября'), N('октября'), N('ноября'), N('декабря')];
  var DAYS = [N('вс'), N('пн'), N('вт'), N('ср'), N('чт'), N('пт'), N('сб')];

  /** A day in words: «5 января», with { year } «5 января 2027», with { week } «пн, 5 января». The three languages we
   *  write ourselves put it alike; for the others the browser knows how. English puts the day first, as Lampa does
   *  on the same pages. */
  function day(date, how) {
    var code = lang();
    how = how || {};
    if (code !== 'ru' && code !== 'uk' && code !== 'be') {
      try {
        var o = { day: 'numeric', month: 'long' };
        if (how.year) o.year = 'numeric';
        if (how.week) o.weekday = 'short';
        return date.toLocaleDateString(code === 'en' ? 'en-GB' : code, o);
      } catch (e) { /* an old browser: our own words */ }
    }
    return (how.week ? T(DAYS[date.getDay()]) + ', ' : '') + date.getDate() + ' ' + T(MONTHS[date.getMonth()]) + (how.year ? ' ' + date.getFullYear() : '');
  }

  /** What Intl is asked in: Chrome has no Belarusian. */
  function intl() {
    var code = lang();
    return code === 'be' ? ['be', 'ru'] : [code];
  }

  w.MxT = {
    T: T, Tn: Tn, N: N, num: num, day: day, lang: lang, intl: intl, form: form,
    put: put, want: want, need: need, better: better,
    base: function (url) { base = url; }
  };
})(window);
