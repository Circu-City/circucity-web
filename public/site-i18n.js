/* Shows the site in the visitor's language by swapping words in place.
   Only the text inside existing text nodes changes, so layout, styles and React stay as they are.
   All translations are files on this server. Nothing on the page is ever sent anywhere. */
(function () {
  if (window.siteI18n) return;
  var LANGS = { en: "English", sv: "Svenska", da: "Dansk", no: "Norsk", fi: "Suomi", de: "Deutsch", nl: "Nederlands", fr: "Français", es: "Español", it: "Italiano", pt: "Português", pl: "Polski", sw: "Kiswahili", zh: "中文", ja: "日本語", ko: "한국어" };
  var SKIP = "script,style,noscript,textarea,code,pre,svg,iframe,[contenteditable=''],[contenteditable='true'],[translate='no'],.notranslate,[data-no-translate]";
  var ATTRS = ["placeholder", "title", "aria-label", "alt"];
  var root = document.documentElement;
  var lang = "en", dict = null, patterns = [], observer = null, missed = {}, loads = {};
  var seen = new WeakMap(); // text node or element -> what we replaced, so English can be restored

  function detect() {
    try {
      var saved = localStorage.getItem("cc_lang");
      if (saved === "SE") saved = "sv";
      if (saved === "EN") saved = "en";
      if (saved && LANGS[saved]) return saved;
    } catch (e) {}
    var wanted = navigator.languages && navigator.languages.length ? navigator.languages : [navigator.language || "en"];
    var first = String(wanted[0]).toLowerCase().split("-")[0];
    if (first === "nb" || first === "nn") first = "no";
    if (first !== "en" && LANGS[first]) return first;
    return /\.se$/.test(location.hostname) ? "sv" : "en";
  }

  function look(text) {
    var hit = dict[text];
    if (hit !== undefined) return hit;
    if (missed[text]) return null;
    for (var i = 0; i < patterns.length; i++) {
      var m = patterns[i][0].exec(text);
      if (m) return patterns[i][1].replace(/\{(\d)\}/g, function (_, n) { var v = m[+n + 1]; return dict[v] || v; });
    }
    missed[text] = 1;
    return null;
  }

  function convert(raw) {
    if (!/[A-Za-z]{2}/.test(raw)) return null;
    if (raw.indexOf("\n") > -1 && raw.trim().indexOf("\n") > -1) {
      var any = false;
      var lines = raw.split("\n").map(function (l) { var c = convert(l); if (c !== null) any = true; return c === null ? l : c; });
      return any ? lines.join("\n") : null;
    }
    var core = raw.replace(/\s+/g, " ").trim();
    var out = look(core);
    if (out === null || out === core) return null;
    return raw.match(/^\s*/)[0] + out + raw.match(/\s*$/)[0];
  }

  // Server-sent parts of a page must keep their original words until React has taken them over.
  // React marks the nodes it owns. Unmarked nodes wait, and count as plain HTML after 1.2 seconds.
  var mark = null, waiting = new Map(), timer = null;
  function ready(node) {
    if (!mark) mark = Object.keys(root).concat(Object.keys(document.body)).find(function (k) { return k.indexOf("__reactFiber") === 0; }) || null;
    if (!mark || mark in node) return true;
    var up = node.parentNode;
    return node.nodeType === 3 && !!up && mark in up && up.childNodes.length === 1;
  }
  function hold(node) {
    var since = waiting.get(node);
    if (since === undefined) {
      if (ready(node)) return false;
      waiting.set(node, Date.now());
      if (!timer) timer = setInterval(retry, 40);
      return true;
    }
    if (!ready(node) && Date.now() - since < 1200) return true;
    waiting.delete(node);
    return false;
  }
  function retry() {
    waiting.forEach(function (_, node) {
      if (!node.isConnected) waiting.delete(node);
      else node.nodeType === 3 ? doText(node) : doAttrs(node);
    });
    if (!waiting.size) { clearInterval(timer); timer = null; }
  }

  function doText(node) {
    if (!/[A-Za-z]{2}/.test(node.nodeValue)) { waiting.delete(node); return; }
    if (hold(node)) return;
    var now = node.nodeValue, was = seen.get(node);
    if (was && was.out === now) return;
    var out = convert(now);
    if (out === null) { if (was) seen.delete(node); return; }
    var el = node.parentNode;
    // A choice without its own value would otherwise submit the translated word.
    if (el && el.nodeName === "OPTION" && !el.hasAttribute("value")) el.setAttribute("value", el.text);
    seen.set(node, { src: now, out: out });
    node.nodeValue = out;
  }

  function doAttrs(el) {
    if (!ATTRS.some(function (a) { return el.hasAttribute(a); })) { waiting.delete(el); return; }
    if (hold(el)) return;
    for (var i = 0; i < ATTRS.length; i++) {
      var a = ATTRS[i], now = el.getAttribute(a);
      if (!now) continue;
      var rec = seen.get(el) || {};
      if (rec[a] && rec[a].out === now) continue;
      var out = convert(now);
      if (out === null) continue;
      rec[a] = { src: now, out: out };
      seen.set(el, rec);
      el.setAttribute(a, out);
    }
  }

  function each(start, onText, onEl) {
    if (start.nodeType === 3) { if (start.parentElement && !start.parentElement.closest(SKIP)) onText(start); return; }
    if (start.nodeType !== 1 || start.closest(SKIP)) return;
    onEl(start);
    var w = document.createTreeWalker(start, 5, { acceptNode: function (n) { return n.nodeType === 1 && n.matches(SKIP) ? 2 : 1; } }), n;
    while ((n = w.nextNode())) n.nodeType === 3 ? onText(n) : onEl(n);
  }

  function watch() {
    observer = new MutationObserver(function (list) {
      for (var i = 0; i < list.length; i++) {
        var m = list[i];
        if (m.type === "characterData") each(m.target, doText, doAttrs);
        else if (m.type === "attributes") { if (!m.target.closest(SKIP)) doAttrs(m.target); }
        else for (var j = 0; j < m.addedNodes.length; j++) each(m.addedNodes[j], doText, doAttrs);
      }
    });
    observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }

  function restore() {
    if (observer) { observer.disconnect(); observer = null; }
    each(root, function (n) { var r = seen.get(n); if (r && r.out === n.nodeValue) n.nodeValue = r.src; },
      function (el) { var r = seen.get(el); if (r) for (var a in r) if (el.getAttribute(a) === r[a].out) el.setAttribute(a, r[a].src); });
    seen = new WeakMap(); missed = {}; waiting.clear();
  }

  function reveal() { root.classList.remove("cc-i18n-wait"); }

  function load(code) {
    if (!loads[code]) loads[code] = fetch("/i18n/" + code + ".js").then(function (r) { if (!r.ok) throw new Error("i18n " + r.status); return r.json(); })
      .catch(function (e) { delete loads[code]; throw e; });
    return loads[code];
  }

  function learn(data) {
    Object.assign(dict, data.d);
    patterns = patterns.concat(data.p.map(function (p) {
      return [new RegExp("^" + p[0].replace(/[.*+?^$()|[\]\\]/g, "\\$&").replace(/\{\d\}/g, "(.{1,120}?)") + "$"), p[1]];
    }));
    missed = {};
    each(root, doText, doAttrs);
  }

  function use(code) {
    lang = code;
    root.lang = code === "no" ? "nb" : code;
    if (code === "en") { restore(); reveal(); return Promise.resolve(); }
    return load(code).then(function (data) {
      if (lang !== code) return;
      restore();
      dict = Object.create(null);
      patterns = [];
      learn(data);
      watch();
      // Larger sites keep the less visited pages in a second file, so the first view is quick.
      if (data.more) load(code + ".more").then(function (rest) { if (lang === code) learn(rest); }).catch(function () {});
    }).catch(function () { /* the page simply stays in English */ }).then(reveal);
  }

  window.siteI18n = {
    langs: LANGS,
    get: function () { return lang; },
    set: function (code) {
      if (!LANGS[code] || code === lang) return;
      try { localStorage.setItem("cc_lang", code); } catch (e) {}
      use(code).then(function () { window.dispatchEvent(new Event("cc-lang")); });
    },
    // For the dashboard, which has its own saved language per account.
    follow: function (code) { if (LANGS[code] && code !== lang) use(code).then(function () { window.dispatchEvent(new Event("cc-lang")); }); },
    start: function () { return use(lang); },
  };

  lang = detect();
  if (lang !== "en") {
    load(lang).catch(function () {});
    // Avoids a flash of English. Never holds the page back for more than 0.9 seconds.
    root.classList.add("cc-i18n-wait");
    setTimeout(reveal, 900);
  }
})();
