/* Shows the real "forms sent" figure from GIC Collect in place of the static "More than 1 million".
 * Source: assets/data/collect-counter.json  {"formsSent": N, "since": "2024-01", "asOf": "YYYY-MM-DD"}
 * (updated weekly; N = records sent since January 2024, never "this year" or "since 2019").
 *
 * The static sentence in the HTML is the fallback and is left alone if anything is off: JavaScript or
 * fetch unavailable, file missing or malformed, value below 1,000,000, since not 2024-01, or asOf older
 * than 30 days or in the future. It only edits text, so there is no animation and no layout script.
 * Same-origin file and external script, no inline code or eval: fine under script-src/connect-src 'self'.
 */
(function () {
  'use strict';
  if (!window.fetch || !document.createTreeWalker || !window.Intl) return;

  var MIN = 1000000;       // below this the static "More than 1 million" is still the honest claim
  var MAX_AGE_DAYS = 30;   // older than this: keep the static sentence
  var DAY = 86400000;

  var script = document.currentScript;
  var url;
  try { url = new URL('data/collect-counter.json', script && script.src ? script.src : location.href).href; } catch (e) { return; }

  function valid(d) {
    if (!d || typeof d !== 'object') return null;
    if (typeof d.formsSent !== 'number' || !isFinite(d.formsSent) || Math.floor(d.formsSent) !== d.formsSent) return null;
    if (d.formsSent < MIN || d.formsSent > 1e10) return null;
    if (d.since !== '2024-01') return null;
    if (typeof d.asOf !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.asOf)) return null;
    var t = Date.parse(d.asOf + 'T00:00:00Z');
    if (isNaN(t)) return null;
    var age = (Date.now() - t) / DAY;
    if (age > MAX_AGE_DAYS || age < -2) return null;
    return { n: d.formsSent, t: t };
  }

  function fmt(locale, opts, value) {
    try { return new Intl.NumberFormat(locale).format(value); } catch (e) { return String(value); }
  }
  function dateText(locale, t) {
    try { return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(t)); } catch (e) { return null; }
  }

  // [pattern, locale, build(match, number, date)]. Only the number phrase changes; the rest of the sentence stays.
  var RULES = [
    { re: /[Mm]ore than 1 million (forms sent (?:from GIC Collect )?since January 2024)/, locale: 'en-GB', num: 'en-US',
      out: function (m, n, d) { return n + ' ' + m[1] + ' (updated ' + d + ')'; } },
    { re: /Más de 1 millón de (formularios enviados desde GIC Collect desde enero de 2024)/, locale: 'es-MX', num: 'es-MX',
      out: function (m, n, d) { return n + ' ' + m[1] + ' (actualizado el ' + d + ')'; } }
  ];

  function apply(v) {
    var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
      acceptNode: function (node) {
        var p = node.parentNode && node.parentNode.nodeName;
        if (p === 'SCRIPT' || p === 'STYLE' || p === 'NOSCRIPT' || p === 'TEXTAREA') return NodeFilter.FILTER_REJECT;
        return /million|millón/.test(node.nodeValue) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT;
      }
    });
    var nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    nodes.forEach(function (node) {
      RULES.forEach(function (r) {
        var m = r.re.exec(node.nodeValue);
        if (!m) return;
        var d = dateText(r.locale, v.t);
        if (!d) return;
        node.nodeValue = node.nodeValue.replace(r.re, r.out(m, fmt(r.num, null, v.n), d));
      });
    });
  }

  function run() {
    fetch(url, { credentials: 'omit' })
      .then(function (res) { return res.ok ? res.json() : null; })
      .then(function (d) { var v = valid(d); if (v) apply(v); })
      .catch(function () { /* keep the static sentence */ });
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run();
})();
