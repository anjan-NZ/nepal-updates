(function () {
  'use strict';

  // 'circ' is not a category: it lists items typed "circular" (IRD सूचना, NRB circulars, any परिपत्र) from every category
  var CATS = [['all', 'All'], ['tax', 'Tax'], ['circ', 'Circulars'], ['law', 'Law'], ['company', 'Company'], ['bank', 'Banking'], ['ins', 'Insurance (NIA)'], ['audit', 'Audit'], ['case', 'Case law'], ['student', 'Students']];
  var CA_RE = /vat|tds|tax|rate|finance act|income tax|excise|companies act|company act|nfrs|nsa|audit|udin|directive|circular|procurement|amendment|ordinance|aml|beneficial|कर|आयकर|मूल्य अभिवृद्धि|आर्थिक ऐन|कम्पनी ऐन|खरिद|संशोधन|अध्यादेश|ऐन|नियमावली|निर्देशन|परिपत्र|निर्देशिका/i;
  var PAGE = 20, PIN = 'FDI';  // PIN: tag chip always shown first

  var $ = function (id) { return document.getElementById(id); };
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function btn(cls, text) { var b = el('button', cls, text); b.type = 'button'; return b; }
  function safeUrl(u) {
    try { var p = new URL(u); return (p.protocol === 'https:' || p.protocol === 'http:') ? p.href : ''; } catch (e) { return ''; }
  }
  function store(k, v) {
    try {
      if (v === undefined) return localStorage.getItem(k);
      localStorage.setItem(k, v);
    } catch (e) { /* storage blocked: setting only lasts for this visit */ }
    return null;
  }
  function loadArr(k) {
    try { var a = JSON.parse(store(k) || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
  }

  // ---- responsive layout ----
  var desktop = window.matchMedia('(min-width: 1100px)');
  var wideDesktop = window.matchMedia('(min-width: 1400px)');
  var reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  var side = $('side'), nav = document.querySelector('.nbar');
  var mast = document.querySelector('.mast'), mastGrid = mast.querySelector('.wrap');
  var mastSlot = mast.parentNode, mastSentinel = document.querySelector('.mast-sentinel');
  var mastName = mast.querySelector('.mast-name'), mastDetails = mast.querySelector('.mast-details');
  var mastDeadlines = mast.querySelector('.mast-deadlines'), duesMini = mast.querySelector('.dues-mini');
  var livePill = $('live-pill'), mastMeta = livePill.parentNode;
  var navControls = nav.querySelector('.nbar-r'), navRow = navControls.parentNode;
  var search = $('q'), searchPlaceholder = search.placeholder;
  var sideControls = ['cmp', 'tabs', 'tags', 'dens', 'sourceStatus'].map(function (id) {
    var node = $(id);
    return { node: node, parent: node.parentNode, next: node.nextSibling };
  });

  function setCompactHeader(compact) {
    if (mast.classList.contains('is-compact') === compact) return;
    // Keep the expanded masthead's footprint while its sticky surface shrinks.
    if (compact) {
      mastSlot.style.setProperty('--mast-flow-height', mastSlot.getBoundingClientRect().height + 'px');
    } else if (!desktop.matches || reducedMotion.matches) {
      mastSlot.style.removeProperty('--mast-flow-height');
    }
    var focused = document.activeElement;
    if ((compact && mastDetails.contains(focused)) || (!compact && focused === duesMini)) {
      mastName.focus({ preventScroll: true });
    }
    mastDetails.inert = compact;
    duesMini.inert = !compact;
    mast.classList.toggle('is-compact', compact);
  }

  // The sentinel never moves with the header. Separate thresholds leave an 8px buffer.
  var collapseHeader = new IntersectionObserver(function (entries) {
    if (desktop.matches && !entries[0].isIntersecting && entries[0].boundingClientRect.bottom < 0) {
      setCompactHeader(true);
    }
  }, { rootMargin: '39px 0px 0px' });
  var expandHeader = new IntersectionObserver(function (entries) {
    if (desktop.matches && entries[0].isIntersecting) setCompactHeader(false);
  }, { rootMargin: '31px 0px 0px' });

  function releaseMastHeight() {
    if (!mast.classList.contains('is-compact')) mastSlot.style.removeProperty('--mast-flow-height');
  }
  mastGrid.addEventListener('transitionend', function (event) {
    if (event.target === mastGrid && event.propertyName === 'grid-template-rows') releaseMastHeight();
  });
  reducedMotion.addEventListener('change', releaseMastHeight);
  duesMini.addEventListener('click', function () { window.scrollTo(0, 0); });

  function placeResponsiveControls() {
    var focused = document.activeElement;
    sideControls.forEach(function (control) {
      if (desktop.matches) side.appendChild(control.node);
      else if (control.node.parentNode === side) control.parent.insertBefore(control.node, control.next);
    });
    if (desktop.matches) {
      mastName.tabIndex = -1;
      mastGrid.insertBefore(navControls, mastDeadlines);
      mastDeadlines.appendChild(livePill);
      collapseHeader.observe(mastSentinel);
      expandHeader.observe(mastSentinel);
    } else {
      if (navControls.parentNode !== navRow) navRow.appendChild(navControls);
      if (livePill.parentNode !== mastMeta) mastMeta.appendChild(livePill);
      collapseHeader.disconnect();
      expandHeader.disconnect();
      setCompactHeader(false);
      releaseMastHeight();
      mastName.removeAttribute('tabindex');
    }
    search.placeholder = desktop.matches ? 'Search or ask…' : searchPlaceholder;
    if (focused && focused !== duesMini && document.activeElement !== focused) focused.focus();
  }

  desktop.addEventListener('change', function () {
    placeResponsiveControls();
    if (loaded) keepFocus(drawTabs);
  });
  wideDesktop.addEventListener('change', drawRail);
  placeResponsiveControls();

  // ---- state ----
  var items = [], rows = [], shown = 0, lastDay = '', gid = 0, dayCount = {}, loaded = false, updated = 0;
  var cat = 'all', tag = null, q = '', caOnly = true, view = 'latest', rFrom = 0, rTo = 0, aiSet = null;
  var tagsExpanded = false;
  var lang = store('lang') === 'en' ? 'en' : 'np';  // Nepali (original) titles by default
  var density = store('density') === 'compact' ? 'compact' : 'comfy';
  var savedArr = loadArr('saved'), saved = {}, readArr = loadArr('read'), readSet = {};
  savedArr.forEach(function (id) { saved[id] = 1; });
  readArr.forEach(function (id) { readSet[id] = 1; });
  var baseline = 0;  // items first seen after this moment count as new

  function isIns(i) { return i.source === 'Insurance Authority'; }
  function setCategoryColor(node, key) {
    node.dataset.categoryColor = key;
  }
  function itemColorKey(i) {
    if (isIns(i)) return 'ins';
    return i.cat === 'circ' ? 'all' : i.cat;
  }
  function inCat(i, c) {
    if (c === 'circ') return i.type === 'circular' && i.cat !== 'case';
    if (c === 'ins') return isIns(i);
    if (c === 'bank') return i.cat === 'bank' && !isIns(i);
    return i.cat === c;
  }
  function caScore(i) { return typeof i.ca === 'number' ? i.ca : (CA_RE.test(i.title + ' ' + (i.summary || '')) ? 2 : 1); }
  function plain(i) { return i.cat !== 'case' && i.cat !== 'student'; }

  // ---- dates: AD and Bikram Sambat ----
  var BS0 = 2070, BS_ANCHOR = Date.UTC(2013, 3, 14) / 1000;
  var BS_T = ["313131323131293030293030","313132313131302930293030","313231323130302930293030","313231323130303029293031","313131323131302930293030","313132313131302930293030","313231323130303029293030","313231323130303029302931","313131323131302930293030","313132313131302930293030","313231323130303029293030","313231323130303029302931","313132313131302930293030","313132313131302930293030","313231323130303029293031","303231323130303029302931","313132313131302930293030","313132313131303029303030","303132323031303029303030","303231323130303029303030","303231323130303029303030"];
  var BS_LEN = [31, 31, 32, 32, 31, 30, 30, 29, 30, 29, 30, 30];  // rough lengths, only for years outside the table
  var BS_YLEN = BS_T.map(function (r) { var n = 0; for (var k = 0; k < 12; k++) n += +r.substr(k * 2, 2); return n; });
  function inTable(y) { return y >= BS0 && y < BS0 + BS_T.length; }
  function bsLen(y, m) { return inTable(y) ? +BS_T[y - BS0].substr((m - 1) * 2, 2) : BS_LEN[m - 1]; }
  function bsTs(y, mo, d) {
    if (inTable(y)) {
      var n = d - 1, k;
      for (k = BS0; k < y; k++) n += BS_YLEN[k - BS0];
      for (k = 1; k < mo; k++) n += bsLen(y, k);
      return BS_ANCHOR + n * 86400;
    }
    var days = d - 1;
    for (var j = 0; j < mo - 1; j++) days += BS_LEN[j];
    return Date.UTC(y - 57, 3, 14 + days) / 1000;
  }
  function tsBs(t) {
    var days = Math.floor((t - BS_ANCHOR) / 86400);
    var total = 0; BS_YLEN.forEach(function (n) { total += n; });
    if (days >= 0 && days < total) {
      var y = BS0;
      while (days >= BS_YLEN[y - BS0]) { days -= BS_YLEN[y - BS0]; y++; }
      var mo = 1;
      while (days >= bsLen(y, mo)) { days -= bsLen(y, mo); mo++; }
      return [y, mo, days + 1];
    }
    var y2 = new Date(t * 1000).getUTCFullYear() + 57;
    if (bsTs(y2, 1, 1) > t) y2--;
    var dd = Math.floor((t - bsTs(y2, 1, 1)) / 86400), m2 = 0;
    while (m2 < 11 && dd >= BS_LEN[m2]) { dd -= BS_LEN[m2]; m2++; }
    return [y2, m2 + 1, dd + 1];
  }
  var MONTHS = ['Baisakh', 'Jestha', 'Asar', 'Shrawan', 'Bhadra', 'Ashwin', 'Kartik', 'Mangsir', 'Poush', 'Magh', 'Falgun', 'Chaitra'];
  var MONTHS_NE = ['बैशाख', 'जेठ', 'असार', 'साउन', 'भदौ', 'असोज', 'कात्तिक', 'मंसिर', 'पुस', 'माघ', 'फागुन', 'चैत'];
  var MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var WDAY = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  function neDigits(n) { return String(n).replace(/\d/g, function (d) { return '०१२३४५६७८९'[d]; }); }
  function bsText(b, withYear) { return neDigits(b[2]) + ' ' + MONTHS_NE[b[1] - 1] + (withYear ? ' ' + neDigits(b[0]) : ''); }
  // end of date code

  function isoTs(p) {
    p = String(p || '').replace(/[०-९]/g, function (d) { return '०१२३४५६७८९'.indexOf(d); });
    var m = /^(\d{4})[-\/.।](\d{1,2})[-\/.।](\d{1,2})/.exec(p);
    if (!m) return 0;
    var y = +m[1], mo = +m[2], d = +m[3], t;
    if (mo < 1 || mo > 12 || d < 1 || d > 32) return 0;
    if (y >= 2060 && y <= 2110) t = bsTs(y, mo, d);
    else if (y >= 1990 && y <= new Date().getFullYear() + 1) t = Date.UTC(y, mo - 1, d) / 1000;
    else return 0;
    return t > Date.now() / 1000 + 86400 ? 0 : t;
  }
  function ts(i) { return isoTs(i.pub) || i.first_seen; }
  function ago(t) {
    var s = Date.now() / 1000 - t;
    if (s < 90) return 'just now';
    if (s < 3600) return Math.round(s / 60) + 'm ago';
    if (s < 86400) return Math.round(s / 3600) + 'h ago';
    var d = Math.round(s / 86400);
    return d < 45 ? d + 'd ago' : Math.round(d / 30) + 'mo ago';
  }
  function utcDay(y, m, d) { return Date.UTC(y, m, d) / 1000; }
  function todayTs() { var n = new Date(); return utcDay(n.getFullYear(), n.getMonth(), n.getDate()); }
  // calendar day of an item as a UTC day-start: dated notices by their date, others by the local day first seen
  function dayOf(i) {
    if (isoTs(i.pub)) return isoTs(i.pub);
    var d = new Date(i.first_seen * 1000);
    return utcDay(d.getFullYear(), d.getMonth(), d.getDate());
  }
  function adText(t) { var d = new Date(t * 1000); return d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + d.getUTCFullYear(); }
  function dayLabel(t) {
    var td = todayTs();
    var base = t === td ? 'Today' : t === td - 86400 ? 'Yesterday' : adText(t);
    return base + ' · ' + bsText(tsBs(t), false);
  }
  function dateText(i) { return (i.pub ? i.pub + ' · ' : isoTs(i.pub) ? '' : 'first seen ') + ago(ts(i)); }

  var DUES = [
    { k: 'tds', label: 'TDS return + deposit', law: 'Income Tax Act 2058, s.90(1)-(2)', day: 25, on: true },
    { k: 'vat', label: 'VAT return + payment (monthly filers)', law: 'VAT Act 2052, s.18(1), s.19(1)', day: 25, on: true },
    { k: 'ssf', label: 'SSF contribution deposit', law: '', day: 25, on: true }
  ];
  var dueGroups = [];

  function monthlyDues(now) {
    var nepal = new Date(now + (5 * 60 + 45) * 60000);
    var today = utcDay(nepal.getUTCFullYear(), nepal.getUTCMonth(), nepal.getUTCDate());
    var bs = tsBs(today), byDate = new Map();
    DUES.filter(function (entry) { return entry.on === true; }).forEach(function (entry) {
      var year = bs[0], month = bs[1] + (bs[2] > entry.day ? 1 : 0);
      if (month > 12) { month = 1; year++; }
      var due = bsTs(year, month, entry.day);
      if (!byDate.has(due)) {
        byDate.set(due, {
          due: due, bs: [year, month, entry.day], covered: MONTHS[(month + 10) % 12],
          days: (due - today) / 86400, entries: []
        });
      }
      byDate.get(due).entries.push(entry);
    });
    return Array.from(byDate.values()).sort(function (a, b) { return a.due - b.due; });
  }

  function dueName(group) {
    return group.entries.map(function (entry) { return entry.k.toUpperCase(); }).join(' & ');
  }

  function dueTiming(days) {
    return days === 0 ? 'Due today' : days === 1 ? 'tomorrow' : 'in ' + days + ' days';
  }

  function duePill(group) {
    return el('span', 'dues-pill' + (group.days <= 3 ? ' dues-soon' : ''), dueTiming(group.days));
  }

  function dueDate(group, withYear) {
    var date = el('span', 'dues-bs', bsText(group.bs, withYear));
    date.lang = 'ne';
    return date;
  }

  function dueRow(group, showLaw) {
    var row = el('li', 'dues-row'), copy = el('div');
    var label = group.entries.length === 1 ? group.entries[0].label : dueName(group);
    copy.appendChild(el('p', 'dues-label', label));
    if (showLaw) {
      var laws = group.entries.map(function (entry) { return entry.law; }).filter(Boolean).join('; ');
      copy.appendChild(el('p', 'dues-law', ['for ' + group.covered, laws].filter(Boolean).join(' · ')));
    }
    var dates = el('div', 'dues-dates');
    dates.append(dueDate(group, true), el('span', 'dues-ad', adText(group.due)));
    row.append(copy, dates, duePill(group));
    return row;
  }

  function drawDues() {
    dueGroups = monthlyDues(Date.now());
    var list = $('dues-list'), line = $('dues-line'), next = dueGroups[0];
    list.replaceChildren();
    dueGroups.forEach(function (group) { list.appendChild(dueRow(group, true)); });
    $('dues').hidden = line.hidden = duesMini.hidden = !next;
    line.replaceChildren();
    if (next) {
      line.append('Next due: ' + dueName(next) + ' · ', dueDate(next, false), ' ', duePill(next));
      var summary = dueTiming(next.days) + ' · ' + dueName(next);
      duesMini.textContent = '• ' + summary;
      duesMini.setAttribute('aria-label', summary + '. Show due dates at the top');
      duesMini.classList.toggle('dues-soon', next.days <= 3);
    }
    drawRail();
  }

  // ---- unread ----
  function isNew(i) { return plain(i) && i.first_seen > baseline && !readSet[i.id]; }
  function unreadCount() { return items.filter(isNew).length; }
  function markRead(id) {
    if (readSet[id]) return;
    readSet[id] = 1; readArr.push(id);
    if (readArr.length > 3000) { var cut = readArr.splice(0, readArr.length - 3000); cut.forEach(function (x) { delete readSet[x]; }); }
    store('read', JSON.stringify(readArr));
    Array.prototype.forEach.call(document.querySelectorAll('.ent'), function (e) {
      if (e.getAttribute('data-id') !== id) return;
      var d = e.querySelector('.udot'), b = e.querySelector('.b-new');
      if (d) d.remove();
      if (b) b.remove();
    });
    drawEdition();
    drawRail();
  }
  function markAllRead() {
    var ids = items.filter(isNew).map(function (i) { return i.id; });
    if (!ids.length) { toast('Nothing unread'); return; }
    ids.forEach(function (id) { readSet[id] = 1; readArr.push(id); });
    if (readArr.length > 3000) readArr = readArr.slice(-3000);
    store('read', JSON.stringify(readArr));
    drawEdition(); apply();
    drawRail();
    toast('Marked ' + ids.length + ' as read', function () {
      ids.forEach(function (id) { delete readSet[id]; });
      readArr = readArr.filter(function (id) { return readSet[id]; });
      store('read', JSON.stringify(readArr));
      drawEdition(); apply();
      drawRail();
    });
  }
  (function () {
    var now = Math.floor(Date.now() / 1000), lv = +store('lastVisit') || 0, pv = +store('prevVisit') || 0;
    // a reload within half an hour is the same visit; keep the old baseline so the markers do not vanish
    baseline = lv && now - lv < 1800 ? pv : lv;
    store('prevVisit', String(baseline)); store('lastVisit', String(now));
    if (!baseline) baseline = now - 3 * 86400;
  })();

  // ---- saved ----
  function savedCount() { return loaded ? items.filter(function (i) { return saved[i.id]; }).length : savedArr.length; }
  function focusTitle(id) {
    if (!id) return;
    var all = document.querySelectorAll('#list .ent');
    for (var n = 0; n < all.length; n++) if (all[n].getAttribute('data-id') === id) { var t = all[n].querySelector('.ent-t'); if (t) t.focus(); return; }
  }
  function toggleSave(i) {
    var nextId = null;
    if (view === 'saved' && saved[i.id]) {
      var a = document.activeElement, en = a && a.closest ? a.closest('.ent') : null, nx = en && en.nextElementSibling;
      while (nx && !nx.classList.contains('ent')) nx = nx.nextElementSibling;
      nextId = nx ? nx.getAttribute('data-id') : null;
    }
    if (saved[i.id]) { delete saved[i.id]; savedArr = savedArr.filter(function (x) { return x !== i.id; }); }
    else { saved[i.id] = 1; savedArr.push(i.id); }
    store('saved', JSON.stringify(savedArr));
    if (view === 'saved') { apply(); focusTitle(nextId); }
    syncStars();
    drawRail();
    return !!saved[i.id];
  }
  function syncStars() {
    Array.prototype.forEach.call(document.querySelectorAll('.star'), function (b) { starState(b, !!saved[b.getAttribute('data-id')]); });
    var n = savedCount();
    $('savedN').textContent = n ? ' ' + n : '';
    if (cur) {
      var b2 = $('ndSave');
      if (b2) b2.textContent = saved[cur.id] ? '★ Saved' : '☆ Save';
    }
  }
  function starState(b, on) {
    b.textContent = on ? '★' : '☆';
    b.setAttribute('aria-pressed', on ? 'true' : 'false');
  }

  // ---- toast ----
  var toastTimer, toastEl = $('toast');
  if (toastEl.showPopover) toastEl.setAttribute('popover', 'manual');  // sits above open dialogs
  function toast(msg, undo) {
    clearTimeout(toastTimer);
    $('toastT').textContent = msg;
    var u = $('toastU');
    u.hidden = !undo;
    u.onclick = function () { hideToast(); if (undo) undo(); };
    toastEl.hidden = false;
    try { if (toastEl.showPopover && !toastEl.matches(':popover-open')) toastEl.showPopover(); } catch (e) { /* plain fixed box */ }
    toastTimer = setTimeout(hideToast, 5000);
  }
  function hideToast() {
    clearTimeout(toastTimer);
    try { if (toastEl.hidePopover && toastEl.matches(':popover-open')) toastEl.hidePopover(); } catch (e) { /* ignore */ }
    toastEl.hidden = true;
  }

  // ---- text helpers ----
  function hi(node, text) {
    var words = q ? q.split(/\s+/).filter(Boolean) : [];
    if (!words.length) { node.textContent = text; return; }
    var re = new RegExp('(' + words.map(function (w) { return w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')', 'gi');
    text.split(re).forEach(function (p, k) {
      if (k % 2) node.appendChild(el('mark', null, p));
      else if (p) node.appendChild(document.createTextNode(p));
    });
  }
  function link(cls, href, label) {
    var a = el('a', cls, label);
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer nofollow';
    return a;
  }
  function displayTitle(title) {
    return (title || '').replace(/[\s\p{P}\p{S}]*(?<![\p{L}\p{M}\p{N}\p{Pc}])NEW[\s\p{P}\p{S}]*$/u, '');
  }
  function titles(i) {
    var np = displayTitle(i.title), en = displayTitle(i.title_en);
    var useEn = !!en && (!np || (lang === 'en' && en !== np));
    var other = useEn ? np : en;
    return { main: useEn ? en : np, mainNe: !useEn, other: np === en ? '' : other, otherNe: useEn };
  }

  // ---- deadlines pulled from the summary text ----
  var NUMW = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, fifteen: 15, twenty: 20, thirty: 30 };
  var DL_DAYS = /within\s+(\d+|one|two|three|four|five|six|seven|eight|nine|ten|fifteen|twenty|thirty)\s+(working\s+|business\s+)?days?/i;
  var DL_DATE = /(?:by|before|until|no later than|deadline(?: is| of)?)\s+((?:\d{1,2}\s+)?(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|Baisakh|Jestha|Asar|Shrawan|Bhadra|Ashwin|Asoj|Kartik|Mangsir|Poush|Magh|Falgun|Chaitra)\w*\.?\s*(?:\d{1,2},?\s*)?\d{4}|\d{4}[-\/.]\d{1,2}[-\/.]\d{1,2})/i;
  var DL_NE = /([०-९\d]+)\s*(?:कार्य\s*)?दिन\s*भित्र/;
  function deadline(i) {
    if (!plain(i) || caScore(i) < 2 || Date.now() / 1000 - ts(i) > 120 * 86400) return '';
    var en = (i.summary || '') + ' ' + (i.title_en || ''), m = DL_DAYS.exec(en);
    if (m) {
      var n = /^\d+$/.test(m[1]) ? +m[1] : NUMW[m[1].toLowerCase()];
      return 'Within ' + n + ' ' + (m[2] ? 'working ' : '') + (n === 1 ? 'day' : 'days');
    }
    m = DL_DATE.exec(en);
    if (m) return 'Due ' + m[1].trim();
    m = DL_NE.exec((i.title || '') + ' ' + (i.summary || ''));
    if (m) return 'Within ' + m[1] + ' days';
    return '';
  }
  function dlChip(i) {
    var t = deadline(i);
    if (!t) return null;
    var c = el('span', 'dl', '⏳ ' + t);
    c.title = 'Picked from the AI summary; check the notice';
    return c;
  }

  // ---- filtering ----
  function pool() { return caOnly ? items.filter(function (i) { return caScore(i) >= 2; }) : items; }
  function textOk(i) {
    if (!q) return true;
    var h = ((i.title || '') + ' ' + (i.title_en || '') + ' ' + (i.summary || '') + ' ' + (i.tags || []).join(' ') + ' ' + (i.source || '') + ' ' + (i.pub || '') +
      (i.type === 'circular' ? ' circular परिपत्र' : '')).toLowerCase();
    return q.toLowerCase().split(/\s+/).every(function (w) { return h.indexOf(w) >= 0; });
  }
  function ok(i) {
    if (aiSet) return aiSet.has(i);
    if (view === 'saved') return !!saved[i.id] && textOk(i);
    if (caOnly && caScore(i) < 2 && tag !== PIN) return false;  // the FDI chip shows every FDI item, not just the CA-scored ones
    if (cat !== 'all' && !inCat(i, cat)) return false;
    if (cat === 'all' && ((i.cat === 'case' && !q) || i.cat === 'student')) return false;
    if (tag && (i.tags || []).indexOf(tag) < 0) return false;
    if (rFrom || rTo) {
      var t = ts(i), lo = rFrom || rTo, hi2 = rTo || rFrom;
      if (t < lo || t >= hi2 + 86400) return false;
    }
    return textOk(i);
  }

  // same source + same title (trimmed, whitespace collapsed) -> one entry; the older ones go in a "+N more" list. Case law is never grouped
  function gkey(i) { return i.cat === 'case' ? '' : String(i.title || '').replace(/\s+/g, ' ').trim(); }
  function groupRows(list) {
    var first = {}, out = [];
    list.forEach(function (i) {
      var k = gkey(i);
      if (!k) { out.push({ i: i, rest: [] }); return; }
      k = i.source + '|' + k;
      if (first[k]) first[k].rest.push(i);  // list is newest first, so the first of a group is its newest
      else { first[k] = { i: i, rest: [] }; out.push(first[k]); }
    });
    return out;
  }
  function dayKey(i) { return i.cat === 'case' ? (i.volume || 'Case law') : dayLabel(dayOf(i)); }

  // ---- keep keyboard focus across redraws ----
  function keepFocus(fn) {
    var a = document.activeElement, k = a && a.getAttribute ? a.getAttribute('data-k') : null;
    fn();
    if (!k) return;
    var all = document.querySelectorAll('[data-k]');
    for (var n = 0; n < all.length; n++) if (all[n].getAttribute('data-k') === k) { all[n].focus(); return; }
  }
  function keyed(b, k) { b.setAttribute('data-k', k); return b; }

  // ---- tabs, tag chips, active filters ----
  function drawTabs() {
    var t = $('tabs'), p = pool();
    t.textContent = '';
    CATS.forEach(function (c) {
      var n = p.filter(function (i) { return c[0] === 'all' ? plain(i) : inCat(i, c[0]); }).length;
      if (c[0] !== 'all' && c[0] !== 'case' && !n) return;
      var on = cat === c[0] && view === 'latest';
      var b = keyed(btn('tab' + (c[0] === 'student' ? ' stu' : ''), c[1]), 'tab:' + c[0]);
      setCategoryColor(b, c[0]);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      b.appendChild(el('small', null, String(n)));
      b.addEventListener('click', function () { cat = c[0]; tag = null; view = 'latest'; aiSet = null; apply(); });
      t.appendChild(b);
    });
    var g = $('tags'), m = {};
    g.textContent = '';
    if (view === 'saved') return;
    p.forEach(function (i) {
      if (cat !== 'all' && !inCat(i, cat)) return;
      (i.tags || []).forEach(function (v) { if (v) m[v] = (m[v] || 0) + 1; });
    });
    var top = Object.keys(m).filter(function (v) { return v !== PIN; }).sort(function (a, b) { return m[b] - m[a]; });
    if (!desktop.matches) top = top.slice(0, 13);
    if (items.some(function (i) { return (i.tags || []).indexOf(PIN) >= 0; })) top.unshift(PIN);  // FDI is pinned first, even when few items carry it
    var hasMore = desktop.matches && top.length > 10;
    var visible = hasMore && !tagsExpanded ? top.slice(0, 10) : top;
    visible.forEach(function (v) {
      var b = keyed(btn('chip', v), 'chip:' + v);
      b.setAttribute('aria-pressed', tag === v ? 'true' : 'false');
      b.addEventListener('click', function () { tag = tag === v ? null : v; aiSet = null; apply(); });
      g.appendChild(b);
    });
    if (hasMore) {
      var moreTags = keyed(btn('lk tags-more', tagsExpanded ? 'Fewer tags' : 'More tags (' + (top.length - 10) + ')'), 'tags-more');
      moreTags.setAttribute('aria-expanded', String(tagsExpanded));
      moreTags.addEventListener('click', function () { tagsExpanded = !tagsExpanded; keepFocus(drawTabs); });
      g.appendChild(moreTags);
    }
  }
  function catName(id) { for (var k = 0; k < CATS.length; k++) if (CATS[k][0] === id) return CATS[k][1]; return id; }
  function drawActive() {
    var box = $('active'), list = [];
    box.textContent = '';
    if (aiSet) list.push(['ai', 'AI: ' + aiSet.size + ' post' + (aiSet.size === 1 ? '' : 's'), function () { aiSet = null; }]);
    if (view === 'latest' && !aiSet) {
      if (cat !== 'all') list.push(['cat', 'Category: ' + catName(cat), function () { cat = 'all'; tag = null; }]);
      if (tag) list.push(['tag', 'Tag: ' + tag, function () { tag = null; }]);
      if (rFrom || rTo) list.push(['date', 'Date: ' + $('dLbl').textContent, function () { rFrom = rTo = 0; drawDates(); }]);
      if (!caOnly) list.push(['ca', 'For CAs off', function () { setCa(true); }]);
    }
    if (q) list.push(['q', 'Search: ' + q.slice(0, 30), function () { q = ''; $('q').value = ''; }]);
    if (!list.length) { box.hidden = true; return; }
    list.forEach(function (f) {
      var b = keyed(btn('fchip', f[1] + ' ✕'), 'f:' + f[0]);
      b.setAttribute('aria-label', 'Remove filter: ' + f[1]);
      b.addEventListener('click', function () { f[2](); apply(); });
      box.appendChild(b);
    });
    var all = keyed(btn('lk', 'Clear all'), 'f:all');
    all.addEventListener('click', function () {
      cat = 'all'; tag = null; q = ''; $('q').value = ''; rFrom = rTo = 0; aiSet = null; setCa(true); drawDates(); apply();
    });
    box.appendChild(all);
    box.hidden = false;
  }
  function setCa(v) {
    caOnly = v;
    var b = $('ca');
    b.classList.toggle('on', v);
    b.setAttribute('aria-pressed', v ? 'true' : 'false');
  }

  // ---- edition line ----
  function drawEdition() {
    var box = $('edition'), now = new Date(), t = Date.now() / 1000;
    box.textContent = '';
    var bs = tsBs(utcDay(now.getFullYear(), now.getMonth(), now.getDate()));
    var parts = [WDAY[now.getDay()] + ' ' + now.getDate() + ' ' + MON[now.getMonth()] + ' ' + now.getFullYear()];
    var ne = el('span', null, bsText(bs, true) );
    ne.lang = 'ne';
    box.appendChild(document.createTextNode(parts[0] + ' · '));
    box.appendChild(ne);
    if (loaded) {
      var nw = items.filter(function (i) { return plain(i) && t - i.first_seen < 7 * 86400; }).length;
      var key = items.filter(function (i) { return i.ca === 3 && t - ts(i) < 7 * 86400; }).length;
      var un = unreadCount();
      box.appendChild(document.createTextNode(' · ' + nw + ' new this week · ' + key + ' key'));
      if (un) {
        box.appendChild(document.createTextNode(' · ' + un + ' unread · '));
        var mb = btn('lk', 'Mark all read');
        mb.addEventListener('click', markAllRead);
        box.appendChild(mb);
      }
      if (updated) {
        box.appendChild(document.createTextNode(' · '));
        var a = el('a', null, 'checked ' + ago(updated));
        a.href = 'status.html';
        box.appendChild(a);
      }
    }
  }

  // ---- list ----
  function readOnOpen(a, id) {
    var f = function () { markRead(id); };
    a.addEventListener('click', f); a.addEventListener('auxclick', f);
    return a;
  }
  function groupBox(rest) {
    var ul = el('ul', 'grplist');
    ul.hidden = true;
    ul.id = 'g' + (++gid);
    rest.forEach(function (r) {
      var li = el('li'), u = safeUrl(r.url);
      li.appendChild(el('span', null, dateText(r)));
      if (u) li.appendChild(readOnOpen(link(null, u, 'Official notice ↗'), r.id));
      ul.appendChild(li);
    });
    return ul;
  }

  function srcLine(i, withNew) {
    var s = el('div', 'src');
    if (withNew && isNew(i)) { var d = el('span', 'udot'); d.setAttribute('aria-hidden', 'true'); s.appendChild(d); }
    s.appendChild(el('span', 'src-n', i.source));
    s.appendChild(el('span', 'src-d', i.cat === 'case'
      ? [i.kind, i.pub && 'decided ' + i.pub, i.case_no].filter(Boolean).join(' · ')
      : dateText(i)));
    if (i.ca === 3) s.appendChild(el('span', 'b b-key', 'KEY'));
    if (i.type === 'circular') s.appendChild(el('span', 'b b-circ', 'Circular'));
    if (withNew && isNew(i)) s.appendChild(el('span', 'b b-new', 'New'));
    return s;
  }

  function noticeLink(a, i) {
    a.href = '#n=' + i.id;
    a.addEventListener('click', function (e) {
      if (e.button || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      openSheet(i, true);
    });
    return a;
  }

  function drawRail() {
    if (!wideDesktop.matches) return;
    var now = Date.now() / 1000;
    var key = items.filter(function (i) { return i.ca === 3 && ts(i) <= now && ts(i) >= now - 30 * 86400; });
    var week = key.filter(function (i) { return ts(i) >= now - 7 * 86400; });
    var deadlines = [];
    for (var n = 0; n < items.length && deadlines.length < 6; n++) {
      var due = deadline(items[n]);
      if (due) deadlines.push({ item: items[n], due: due });
    }
    function railSection(label, notices, empty, pinned) {
      var section = el('section');
      section.appendChild(el('h3', null, label));
      if (pinned && pinned.length) {
        var pinnedList = el('ul', 'dues-list rail-dues');
        pinned.forEach(function (group) { pinnedList.appendChild(dueRow(group, false)); });
        section.appendChild(pinnedList);
      }
      if (!notices.length) {
        if (empty) section.appendChild(el('p', 'rail-empty', empty));
        return section;
      }
      var list = el('ul', 'rail-list');
      notices.slice(0, 6).forEach(function (notice) {
        var i = notice.item, row = el('li'), source = el('div', 'src'), tt = titles(i);
        setCategoryColor(row, itemColorKey(i));
        if (isNew(i)) { var dot = el('span', 'udot'); dot.setAttribute('aria-hidden', 'true'); source.appendChild(dot); }
        source.appendChild(el('span', 'src-n', i.source));
        var a = noticeLink(keyed(el('a', 'rail-title', tt.main), 'rail:' + label + ':' + i.id), i);
        a.lang = tt.mainNe ? 'ne' : 'en';
        row.append(source, a);
        if (notice.due) row.appendChild(el('p', 'rail-deadline', notice.due));
        list.appendChild(row);
      });
      section.appendChild(list);
      return section;
    }
    function pick(notices) {
      return notices.slice(0, 6).map(function (i) { return { item: i }; });
    }
    var rail = $('rail');
    keepFocus(function () {
      var deadlineSection = railSection('Deadlines', deadlines, null, null);
      if (loaded) {
        rail.replaceChildren(
          railSection('Key this week', pick(week.length ? week : key)),
          deadlineSection,
          railSection('Saved', pick(items.filter(function (i) { return saved[i.id]; })), 'Tap ☆ to keep notices here.')
        );
      } else if (dueGroups.length) {
        rail.replaceChildren(deadlineSection);
      }
    });
  }

  function entry(i, rest) {
    var c = el('article', 'ent');
    setCategoryColor(c, itemColorKey(i));
    c.setAttribute('data-id', i.id);
    var s = srcLine(i, true);
    var st = btn('star');
    st.setAttribute('data-id', i.id);
    st.setAttribute('aria-label', 'Save notice');
    starState(st, !!saved[i.id]);
    st.addEventListener('click', function () { toggleSave(i); });
    s.appendChild(st);
    c.appendChild(s);

    var href = safeUrl(i.url), tt = titles(i);
    var title = noticeLink(keyed(el('a', 'ent-t'), 't:' + i.id), i);
    if (tt.mainNe) title.lang = 'ne';
    hi(title, tt.main);
    c.appendChild(title);
    if (tt.other) {
      var o = el('p', 'ent-o');
      if (tt.otherNe) o.lang = 'ne';
      hi(o, tt.other);
      c.appendChild(o);
    }
    if (i.summary) {
      var sm = el('p', 'ent-s');
      sm.appendChild(el('span', 'ai-l', 'AI ·'));
      var sp = el('span'); hi(sp, i.summary); sm.appendChild(sp);
      c.appendChild(sm);
    }
    if (i.why && i.cat !== 'case' && caScore(i) >= 2) c.appendChild(el('p', 'ent-w', '→ ' + i.why));
    var chip = dlChip(i);
    if (chip) c.appendChild(chip);
    if (i.tags && i.tags.length) {
      var g = el('div', 'ent-g');
      i.tags.forEach(function (x) {
        var t = btn('tg', '#' + x);
        t.addEventListener('click', function () { tag = x; view = 'latest'; aiSet = null; apply(); window.scrollTo(0, 0); });
        g.appendChild(t);
      });
      c.appendChild(g);
    }
    var a = el('div', 'ent-a'), pdf = safeUrl(i.pdf);
    function opened() { markRead(i.id); }
    if (href) { var l1 = link(null, href, 'Official notice ↗'); l1.addEventListener('click', opened); l1.addEventListener('auxclick', opened); a.appendChild(l1); }
    if (pdf && pdf !== href) { var l2 = link(null, pdf, 'PDF'); l2.addEventListener('click', opened); l2.addEventListener('auxclick', opened); a.appendChild(l2); }
    var ask = btn(null, 'Ask AI');
    ask.addEventListener('click', function () { openSheet(i, true); $('ndQ').focus(); });
    a.appendChild(ask);
    var sh = btn(null, 'Share');
    sh.addEventListener('click', function () { share(i); });
    a.appendChild(sh);
    var ul = null;
    if (rest && rest.length) {
      var mb = btn(null, '+' + rest.length + ' more');
      ul = groupBox(rest);
      mb.setAttribute('aria-expanded', 'false');
      mb.setAttribute('aria-controls', ul.id);
      mb.addEventListener('click', function () {
        var open = ul.hidden;
        ul.hidden = !open;
        mb.setAttribute('aria-expanded', open ? 'true' : 'false');
        mb.textContent = open ? 'Hide' : '+' + rest.length + ' more';
      });
      a.appendChild(mb);
    }
    c.appendChild(a);
    if (ul) c.appendChild(ul);
    return c;
  }

  function more() {
    var list = $('list'), end = Math.min(rows.length, shown + PAGE);
    var entries = shown ? list.lastElementChild : el('div', 'entries');
    for (; shown < end; shown++) {
      var g = rows[shown], dk = dayKey(g.i);
      if (shown === 0 || dk !== lastDay) {
        var h = el('h2', 'sec');
        h.appendChild(el('span', 'sec-l', dk));
        h.appendChild(el('span', 'sec-c', dayCount[dk] + (dayCount[dk] === 1 ? ' notice' : ' notices')));
        if (shown === 0) list.append(h, entries);
        else entries.appendChild(h);
        lastDay = dk;
      }
      entries.appendChild(entry(g.i, g.rest));
    }
    $('more').hidden = shown >= rows.length;
  }

  function apply() {
    keepFocus(function () {
      drawTabs();
      drawActive();
      var flat = items.filter(ok);
      rows = groupRows(flat);
      dayCount = {};
      rows.forEach(function (g) { var k = dayKey(g.i); dayCount[k] = (dayCount[k] || 0) + 1; });
      shown = 0; lastDay = '';
      $('list').textContent = '';
      $('more').hidden = true;
      $('meta').textContent = (aiSet ? 'AI-picked notices · ' : view === 'saved' ? 'Saved notices · ' : cat === 'student' ? 'Notices from TU and ICAN for students: exams, results, forms, scholarships · ' : '') +
        rows.length + ' notice' + (rows.length === 1 ? '' : 's');
      Array.prototype.forEach.call($('view').querySelectorAll('button'), function (b) {
        var on = b.getAttribute('data-v') === view;
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
      syncStars();
      if (!rows.length) {
        var e = el('div', 'empty'), ranged = rFrom || rTo;
        if (view === 'saved' && !q) {
          e.appendChild(el('b', null, 'Nothing saved yet'));
          e.appendChild(document.createTextNode('Nothing saved yet. Tap ☆ on a notice to keep it here (this browser only).'));
        } else {
          e.appendChild(el('b', null, q ? 'No matches' : ranged ? 'Nothing in this date range' : 'Nothing here yet'));
          e.appendChild(document.createTextNode(q ? 'Try fewer or different words.' : ranged ? 'Widen or clear the dates.' : caOnly ? 'Nothing CA-relevant here. Switch off "For CAs" to see everything.' : 'New items appear after the next check.'));
        }
        $('list').appendChild(e);
      } else more();
    });
    writeHash();
  }

  // ---- links: filters and opened notice live in the address ----
  var pushed = false;
  function parseHash() {
    var h = location.hash.replace(/^#/, '');
    if (/^students?$/i.test(h)) return { cat: 'student' };
    if (/^circulars?$/i.test(h)) return { cat: 'circ' };
    if (/^(insurance|nia)$/i.test(h)) return { cat: 'ins' };
    if (h.indexOf('=') < 0) return {};
    var sp;
    try { sp = new URLSearchParams(h); } catch (e) { return {}; }
    return { cat: sp.get('cat'), tag: sp.get('tag'), q: sp.get('q'), from: sp.get('from'), to: sp.get('to'), view: sp.get('view'), all: sp.get('all') === '1', n: sp.get('n') };
  }
  function isoDay(s) { var m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(s || ''); return m ? utcDay(+m[1], +m[2] - 1, +m[3]) : 0; }
  function setParams(p) {
    cat = 'all';
    CATS.forEach(function (c) { if (p.cat === c[0]) cat = c[0]; });
    tag = p.tag ? p.tag.slice(0, 60) : null;
    q = (p.q || '').slice(0, 120);
    $('q').value = q;
    rFrom = isoDay(p.from); rTo = isoDay(p.to);
    view = p.view === 'saved' ? 'saved' : 'latest';
    aiSet = null;
    setCa(!p.all);
    drawDates();
  }
  function writeHash() {
    if ($('nd').open) return;
    var sp = new URLSearchParams();
    if (cat !== 'all') sp.set('cat', cat);
    if (tag) sp.set('tag', tag);
    if (q) sp.set('q', q);
    if (rFrom) sp.set('from', new Date(rFrom * 1000).toISOString().slice(0, 10));
    if (rTo) sp.set('to', new Date(rTo * 1000).toISOString().slice(0, 10));
    if (view === 'saved') sp.set('view', 'saved');
    if (!caOnly) sp.set('all', '1');
    var s = sp.toString();
    try { history.replaceState(null, '', location.pathname + location.search + (s ? '#' + s : '')); } catch (e) { /* ignore */ }
  }
  function byId(id) { for (var k = 0; k < items.length; k++) if (items[k].id === id) return items[k]; return null; }
  function openFromHash(p) {
    if (!p.n) return;
    var i = byId(p.n);
    if (!i) { toast('That notice is no longer in the feed'); return; }
    if (caOnly && caScore(i) < 2 && tag !== PIN) { setCa(false); apply(); }
    openSheet(i, false);
  }
  window.addEventListener('hashchange', function () {
    if (!loaded) return;
    var p = parseHash(), nd = $('nd');
    if (nd.open) {
      if (cur && p.n === cur.id) return;
      pushed = false;
      nd.close();
      if (!p.n) return;  // Back from the sheet: list state stays as it was
      openFromHash(p);
      return;
    }
    setParams(p);
    apply();
    openFromHash(p);
  });

  // ---- share ----
  function deepLink(i) { return location.origin + location.pathname + '#n=' + i.id; }
  function copyText(t, msg) {
    var done = function () { toast(msg); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, function () { toast('Could not copy'); });
    else toast('Could not copy');
  }
  function share(i) {
    var tt = titles(i), href = safeUrl(i.url);
    var text = tt.main + '\n' + i.source + ' · ' + (i.pub || adText(ts(i))) + (href ? '\nOfficial: ' + href : '');
    if (navigator.share) {
      navigator.share({ title: tt.main, text: text, url: deepLink(i) }).catch(function () { /* cancelled */ });
    } else copyText(text + '\n' + deepLink(i), 'Link copied');
  }

  // ---- Questions: use the visitor's key with their selected provider ----
  var PROV = {
    gemini: { model: 'gemini-flash-lite-latest', help: 'Free key: aistudio.google.com/apikey (sign in with Google, "Create API key").' },
    groq: { model: 'llama-3.3-70b-versatile', help: 'Key from console.groq.com/keys.' },
    openrouter: { model: 'meta-llama/llama-3.3-70b-instruct:free', help: 'Key from openrouter.ai/keys. Models ending in ":free" cost nothing.' }
  };
  var SYS = 'You answer questions about official Nepali notices (tax, law, company, banking, audit) for an accountant. ' +
    'Use only the notice data given. If the answer is not in it, say so and suggest opening the official source. ' +
    'Do not invent section numbers, rates or dates. Reply in the language of the question (English or Nepali), ' +
    'in short plain sentences. End with: "Check the official source before relying on this."';
  // short names people type -> the full name the notices use
  var ALIAS = { salico: 'sagarmatha lumbini', nlic: 'nepal life', slic: 'surya life', nrb: 'rastra bank', ird: 'inland revenue' };
  // In list mode, matched post numbers filter the feed.
  var SYS_LIST = SYS.replace(/ End with: .*$/, '') +
    ' The data is a numbered list of notices (field n). Reply with ONLY a JSON object, no other text: ' +
    '{"filter": true or false, "match": [n, ...], "answer": "short reply"}. ' +
    'Set filter true when the user asks to list, show, filter or see only the notices about some topic, company or organisation; ' +
    'then match must hold the n of EVERY notice whose title, summary or tags clearly mention or concern it (spelling variants, abbreviations and Nepali/English names count; for example SALICO is Sagarmatha Lumbini Insurance Co. Ltd.). ' +
    'For any other question set filter false, match [], and put the reply in answer. End answer with: "Check the official source before relying on this."';

  function aiCfg() {
    var raw = null;
    try { raw = sessionStorage.getItem('ai') || localStorage.getItem('ai'); } catch (e) { /* blocked */ }
    try { return raw ? JSON.parse(raw) : null; } catch (e) { return null; }
  }
  var memCfg = aiCfg();
  function drawAiState() { $('aiState').textContent = memCfg ? '(saved)' : '(none)'; }
  function aiSave(cfg, remember) {
    try {
      localStorage.removeItem('ai'); sessionStorage.removeItem('ai');
      if (cfg) (remember ? localStorage : sessionStorage).setItem('ai', JSON.stringify(cfg));
    } catch (e) { /* not saved: works until reload */ }
    memCfg = cfg;
    drawAiState();
  }
  drawAiState();

  function slimItem(i) {
    return { source: i.source, date: i.pub || '', title: i.title, title_en: i.title_en || '', summary: i.summary || '',
      why: i.why || '', tags: i.tags || [], url: i.url, pdf: i.pdf || '' };
  }

  function callAI(question, context, sys, maxTok) {
    var cfg = memCfg;
    if (!cfg || !cfg.k) return Promise.reject(new Error('nokey'));
    sys = sys || SYS; maxTok = maxTok || 700;
    var model = cfg.m || PROV[cfg.p].model;
    var user = 'Notice data (JSON):\n' + JSON.stringify(context) + '\n\nQuestion: ' + question;
    var req;
    if (cfg.p === 'gemini') {
      req = fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': cfg.k },
        body: JSON.stringify({ systemInstruction: { parts: [{ text: sys }] }, contents: [{ role: 'user', parts: [{ text: user }] }],
          generationConfig: { temperature: 0.2, maxOutputTokens: maxTok } })
      });
    } else {
      req = fetch(cfg.p === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + cfg.k },
        body: JSON.stringify({ model: model, temperature: 0.2, max_tokens: maxTok,
          messages: [{ role: 'system', content: sys }, { role: 'user', content: user }] })
      });
    }
    return req.then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok) {
          var m = r.status === 401 || r.status === 403 ? 'The key was rejected. Check it in Settings, Ask AI.'
            : r.status === 429 ? 'Rate limit reached for this key. Wait a minute and try again.'
            : r.status === 404 ? 'Model not found. Clear the Model box in the AI key settings to use the default.'
            : 'The AI service returned an error (' + r.status + ').';
          throw new Error(m);
        }
        var t = cfg.p === 'gemini'
          ? (((d.candidates || [])[0] || {}).content || { parts: [] }).parts.map(function (p) { return p.text || ''; }).join('')
          : (((d.choices || [])[0] || {}).message || {}).content;
        if (!t) throw new Error('The AI returned an empty answer. Try asking differently.');
        return String(t).replace(/\*\*(.+?)\*\*/g, '$1').replace(/^#+\s*/gm, '').trim();
      });
    });
  }
  function aiError(e) {
    return e.message === 'nokey' ? 'Add your AI key first (Settings, Ask AI).' :
      (e instanceof TypeError ? 'Could not reach the AI service. Check your connection.' : e.message);
  }

  // key dialog; a question asked before a key exists is remembered and run once the key is saved
  var dlg = $('aiDlg'), pending = null;
  function needKey(run) { pending = run; openDlg(); }
  function openDlg() {
    var cfg = memCfg || { p: 'gemini', k: '', m: '' };
    $('aiProv').value = PROV[cfg.p] ? cfg.p : 'gemini';
    $('aiKey').value = cfg.k || '';
    $('aiModel').value = cfg.m || '';
    var remembered = false;
    try { remembered = !!localStorage.getItem('ai'); } catch (e) { /* blocked */ }
    $('aiRemember').checked = remembered;
    drawHelp();
    if (!dlg.open) dlg.showModal();
  }
  function drawHelp() {
    var p = PROV[$('aiProv').value];
    $('aiModel').placeholder = 'Default: ' + p.model;
    $('aiHelp').textContent = p.help;
  }
  $('aiProv').addEventListener('change', drawHelp);
  $('aiBtn').addEventListener('click', function () { pending = null; openDlg(); });
  $('aiCancel').addEventListener('click', function () { dlg.close(); });
  $('aiClear').addEventListener('click', function () { aiSave(null); $('aiKey').value = ''; dlg.close(); });
  dlg.addEventListener('close', function () { pending = null; });
  $('aiForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var k = $('aiKey').value.trim();
    if (!k) { $('aiKey').focus(); return; }
    aiSave({ p: $('aiProv').value, k: k.slice(0, 300), m: $('aiModel').value.trim().slice(0, 100) }, $('aiRemember').checked);
    var run = pending;
    pending = null;
    dlg.close();
    if (run) run();
  });

  // ask about the listed posts (composer)
  var hitSet = null;
  function closeAnswer() { $('ans').hidden = true; hitSet = null; $('ansApply').hidden = true; }
  function askList(qq) {
    if (!memCfg) { needKey(function () { askList(qq); }); return; }
    // the typed words are the question, not a search: show the filtered list and ask over it
    clearTimeout(timer);
    if (q) { q = ''; apply(); }
    var keep = aiSet; aiSet = null;
    var all = items.filter(ok);
    aiSet = keep;
    var out = $('ansT'), go = $('askGo');
    $('ans').hidden = false; $('ansApply').hidden = true; hitSet = null;
    if (!all.length) {
      out.className = 'ans-t'; out.textContent = 'No posts are listed with the current filters. Widen the filters and ask again.';
      $('ansScope').textContent = '';
      return;
    }
    // posts that mention the question's words go first, so older matches are not cut off by the newest-100 window
    var words = qq.toLowerCase().split(/[^a-z0-9ऀ-ॿ]+/).filter(function (w) { return w.length >= 3; });
    words.slice().forEach(function (w) { if (ALIAS[w]) words.push(ALIAS[w]); });
    function hay(i) { return ((i.title || '') + ' ' + (i.title_en || '') + ' ' + (i.summary || '') + ' ' + (i.tags || []).join(' ')).toLowerCase(); }
    var hs = all.map(hay);
    // a word found in more than 8% of posts ("the", "list", "about") says nothing; rarer words weigh more
    var wt = words.map(function (w) {
      var n = hs.filter(function (h) { return h.indexOf(w) >= 0; }).length;
      return n && n <= all.length * 0.08 ? 1 / n : 0;
    });
    var sc = all.map(function (i, k) { return wt.reduce(function (s, x, j) { return s + (x && hs[k].indexOf(words[j]) >= 0 ? x : 0); }, 0); });
    var hits = all.filter(function (i, k) { return sc[k] > 0; }).sort(function (a, b) { return sc[all.indexOf(b)] - sc[all.indexOf(a)]; }).slice(0, 60);
    var cand = hits.concat(all.filter(function (i) { return hits.indexOf(i) < 0; })).slice(0, 100);
    var ctx = cand.map(function (i, n) {
      return { n: n, source: i.source, date: i.pub || '', title: i.title, title_en: i.title_en || '',
        summary: (i.summary || '').slice(0, 240), tags: i.tags || [] };
    });
    $('ansScope').textContent = '· looked at ' + cand.length + ' of ' + all.length + ' listed posts';
    out.className = 'ans-t wait'; out.textContent = 'Thinking…';
    go.disabled = true;
    callAI(qq, ctx, SYS_LIST, 1200).then(function (t) {
      out.className = 'ans-t';
      var r = null;
      try { r = JSON.parse((/\{[\s\S]*\}/.exec(t) || [''])[0]); } catch (x) { /* not JSON: show text as is */ }
      if (!r || typeof r !== 'object') { out.textContent = t; return; }
      out.textContent = String(r.answer || '').trim() || 'Done.';
      var hit = [], seen = Object.create(null);
      if (Array.isArray(r.match)) r.match.forEach(function (n) {
        if (typeof n === 'number' && n % 1 === 0 && n >= 0 && n < cand.length && !seen[n]) { seen[n] = 1; hit.push(cand[n]); }
      });
      if (r.filter === true && hit.length) {
        hitSet = hit;
        var a = $('ansApply');
        a.textContent = 'Show these ' + hit.length + ' post' + (hit.length === 1 ? '' : 's');
        a.hidden = false;
      } else if (r.filter === true) {
        out.textContent = 'No matching posts found among the ' + cand.length + ' looked at. ' + String(r.answer || '').trim();
      }
    }, function (e) { out.className = 'ans-t err'; out.textContent = aiError(e); }).then(function () { go.disabled = false; });
  }
  $('ansApply').addEventListener('click', function () {
    if (!hitSet) return;
    aiSet = new Set(hitSet);
    closeAnswer();
    apply();
  });
  $('ansClose').addEventListener('click', closeAnswer);
  $('cmp').addEventListener('submit', function (e) {
    e.preventDefault();
    var qq = $('q').value.trim();
    if (!qq) { $('q').focus(); return; }
    askList(qq);
  });

  // ---- detail sheet ----
  var cur = null, nd = $('nd');
  function sugg(text, ne) {
    var b = btn('chip-t', text);
    if (ne) b.lang = 'ne';
    b.addEventListener('click', function () { $('ndQ').value = text; askOne(text); });
    return b;
  }
  function openSheet(i, push) {
    cur = i; askTok++;
    setCategoryColor(nd, itemColorKey(i));
    $('ndAsk').querySelector('.ask-go').disabled = false;
    var tt = titles(i), href = safeUrl(i.url), pdf = safeUrl(i.pdf);
    var s = $('ndSrc'); s.textContent = '';
    var sl = srcLine(i, false);
    while (sl.firstChild) s.appendChild(sl.firstChild);
    var t = $('ndTitle'); t.textContent = tt.main; t.lang = tt.mainNe ? 'ne' : 'en';
    var o = $('ndOther'); o.hidden = !tt.other; o.textContent = tt.other || ''; o.lang = tt.otherNe ? 'ne' : 'en';
    var dl = $('ndDl'); dl.textContent = '';
    var chip = dlChip(i);
    dl.hidden = !chip;
    if (chip) dl.appendChild(chip);
    function sec(id, txt) { $(id + 'S').hidden = !txt; $(id).textContent = txt || ''; }
    sec('ndSum', i.summary);
    sec('ndWhy', i.why && i.cat !== 'case' && caScore(i) >= 2 ? i.why : '');
    sec('ndActs', i.acts && i.acts.length ? i.acts.join(' · ') : '');

    var tg = $('ndTags'); tg.textContent = '';
    (i.tags || []).forEach(function (x) {
      var b = btn('chip', '#' + x);
      b.addEventListener('click', function () { pushed = false; nd.close(); cat = 'all'; tag = x; view = 'latest'; aiSet = null; apply(); window.scrollTo(0, 0); });
      tg.appendChild(b);
    });
    var mo = $('ndMore'); mo.textContent = '';
    var older = items.filter(function (x) { return x !== i && x.cat !== 'case' && x.source === i.source && gkey(x) === gkey(i) && ts(x) <= ts(i); });
    if (older.length) {
      mo.appendChild(el('h3', null, older.length + ' earlier cop' + (older.length === 1 ? 'y' : 'ies')));
      var ul = el('ul', 'grplist');
      older.forEach(function (r) {
        var li = el('li'), u = safeUrl(r.url);
        li.appendChild(el('span', null, dateText(r)));
        if (u) li.appendChild(readOnOpen(link(null, u, 'Official notice ↗'), r.id));
        ul.appendChild(li);
      });
      mo.appendChild(ul);
    }
    var bx = $('ndBtns'); bx.textContent = '';
    function opened() { markRead(i.id); }
    if (href) { var a1 = link('btn primary', href, 'Official notice ↗'); a1.addEventListener('click', opened); a1.addEventListener('auxclick', opened); bx.appendChild(a1); }
    if (pdf && pdf !== href) { var a2 = link('btn', pdf, 'PDF'); a2.addEventListener('click', opened); a2.addEventListener('auxclick', opened); bx.appendChild(a2); }
    var sv = btn('btn', saved[i.id] ? '★ Saved' : '☆ Save'); sv.id = 'ndSave';
    sv.addEventListener('click', function () { toggleSave(i); });
    bx.appendChild(sv);
    var sh = btn('btn', 'Share'); sh.addEventListener('click', function () { share(i); }); bx.appendChild(sh);
    var cp = btn('btn', 'Copy link'); cp.addEventListener('click', function () { copyText(deepLink(i), 'Link copied'); }); bx.appendChild(cp);

    var sg = $('ndSugg'); sg.textContent = '';
    sg.appendChild(sugg('Explain the impact', false));
    sg.appendChild(sugg('Who must comply and by when?', false));
    sg.appendChild(sugg('नेपालीमा छोटकरीमा बुझाउनुहोस्', true));
    $('ndQ').value = '';
    var an = $('ndAns'); an.hidden = true; an.textContent = '';
    nd.querySelector('.sheet-in').scrollTop = 0;

    if (push) { try { history.pushState(null, '', '#n=' + i.id); pushed = true; } catch (e) { pushed = false; } }
    else {
      pushed = false;
      try { history.replaceState(null, '', '#n=' + i.id); } catch (e) { /* ignore */ }
    }
    markRead(i.id);
    if (!nd.open) nd.showModal();
  }
  nd.addEventListener('close', function () {
    if (nd.open) return;  // a newer notice was opened meanwhile
    cur = null; askTok++;
    if (pushed) { pushed = false; history.back(); } else writeHash();
  });
  $('ndClose').addEventListener('click', function () { nd.close(); });
  var askTok = 0;
  function askOne(qq) {
    if (!cur) return;
    var i = cur;
    if (!memCfg) { needKey(function () { askOne(qq); }); return; }
    var out = $('ndAns'), go = $('ndAsk').querySelector('.ask-go');
    out.hidden = false; out.className = 'ans-t wait'; out.textContent = 'Thinking…';
    go.disabled = true;
    var tok = ++askTok;
    var live = function () { return tok === askTok && cur === i; };  // sheet still on this notice and no newer question
    callAI(qq, slimItem(i)).then(function (t) { if (live()) { out.className = 'ans-t'; out.textContent = t; } },
      function (e) { if (live()) { out.className = 'ans-t err'; out.textContent = aiError(e); } }).then(function () { if (tok === askTok) go.disabled = false; });
  }
  $('ndAsk').addEventListener('submit', function (e) {
    e.preventDefault();
    var qq = $('ndQ').value.trim();
    if (qq) askOne(qq);
  });

  // ---- settings ----
  var setDlg = $('setDlg');
  function openSettings() { if (!setDlg.open) setDlg.showModal(); }
  $('setBtn').addEventListener('click', openSettings);
  $('setClose').addEventListener('click', function () { setDlg.close(); });
  $('markAll').addEventListener('click', function () { setDlg.close(); markAllRead(); });
  [nd, setDlg, dlg].forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d) d.close(); });  // click on the backdrop
  });

  // ---- date filter: one date = that day; add "To" for a range. AD (native input) or BS (year/month/day selects); stored as UTC day-start seconds ----
  var cal = 'ad';
  function opt(sel, v, label) { var o = el('option', null, label); o.value = v; sel.appendChild(o); }
  function mkPicker(box, t, label, onChange) {
    box.textContent = '';
    if (cal === 'ad') {
      var inp = el('input'); inp.type = 'date'; inp.setAttribute('aria-label', label + ' (AD)');
      if (t) inp.value = new Date(t * 1000).toISOString().slice(0, 10);
      inp.addEventListener('change', function () { onChange(isoDay(inp.value)); });
      box.appendChild(inp);
      return;
    }
    var cu = tsBs(Date.now() / 1000), v = t ? tsBs(t) : ['', '', ''];
    var sy = el('select'), sm = el('select'), sd = el('select');
    sy.setAttribute('aria-label', label + ' year (BS)'); sm.setAttribute('aria-label', label + ' month (BS)'); sd.setAttribute('aria-label', label + ' day (BS)');
    opt(sy, '', 'Year'); for (var y = cu[0]; y >= BS0; y--) opt(sy, y, y);
    opt(sm, '', 'Month'); MONTHS.forEach(function (n, k) { opt(sm, k + 1, n); });
    function days() {
      var keep = sd.value, n = sm.value ? bsLen(+sy.value || cu[0], +sm.value) : 32;
      sd.textContent = ''; opt(sd, '', 'Day');
      for (var d = 1; d <= n; d++) opt(sd, d, d);
      sd.value = keep && +keep <= n ? keep : '';
    }
    sy.value = v[0]; sm.value = v[1]; days(); sd.value = v[2];
    function fire() { onChange(sy.value && sm.value && sd.value ? bsTs(+sy.value, +sm.value, +sd.value) : 0); }
    sm.addEventListener('change', function () { days(); fire(); });
    sy.addEventListener('change', function () { days(); fire(); });
    sd.addEventListener('change', fire);
    box.appendChild(sy); box.appendChild(sm); box.appendChild(sd);
  }
  function fmtDay(t) {
    if (cal === 'bs') { var b = tsBs(t); return b[2] + ' ' + MONTHS[b[1] - 1] + ' ' + b[0]; }
    return adText(t);
  }
  function drawLabel() {
    var lo = rFrom || rTo, hi2 = rTo || rFrom;
    $('dLbl').textContent = !lo ? 'Any date' : lo === hi2 ? fmtDay(lo) : fmtDay(lo) + ' – ' + fmtDay(hi2);
    $('dBtn').classList.toggle('on', !!lo);
  }
  function drawDates() {
    mkPicker($('dFrom'), rFrom, 'Date', function (t) { rFrom = t; rangeChanged(); });
    mkPicker($('dTo'), rTo, 'To', function (t) { rTo = t; rangeChanged(); });
    drawLabel();
    Array.prototype.forEach.call($('cal').querySelectorAll('button'), function (b) {
      var on = b.getAttribute('data-c') === cal;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  function rangeChanged() {
    if (rFrom && rTo && rFrom > rTo) { var s = rFrom; rFrom = rTo; rTo = s; drawDates(); }
    else drawLabel();
    apply();
  }
  $('dBtn').addEventListener('click', function () {
    var open = $('dPanel').hidden;
    $('dPanel').hidden = !open;
    this.setAttribute('aria-expanded', open ? 'true' : 'false');
  });
  $('cal').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || b.getAttribute('data-c') === cal) return;
    cal = b.getAttribute('data-c');
    drawDates();
    drawActive();
  });
  $('dPre').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b) return;
    var n = +b.getAttribute('data-p');
    rTo = todayTs(); rFrom = rTo - (n - 1) * 86400;
    drawDates();
    apply();
  });
  drawDates();

  // ---- controls ----
  var timer;
  $('q').addEventListener('input', function (e) {
    clearTimeout(timer);
    var v = e.target.value.trim().slice(0, 120);
    timer = setTimeout(function () { q = v; apply(); }, 150);
  });
  $('q').addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (this.value || q || !$('ans').hidden)) {
      e.preventDefault();
      clearTimeout(timer);
      this.value = ''; closeAnswer();
      if (q) { q = ''; apply(); }
    }
  });
  $('ca').addEventListener('click', function () { setCa(!caOnly); apply(); });
  $('more').addEventListener('click', more);
  function segGroup(id, attr, get, set) {
    var box = $(id);
    function draw() {
      Array.prototype.forEach.call(box.querySelectorAll('button'), function (b) {
        var on = b.getAttribute(attr) === get();
        b.classList.toggle('on', on);
        b.setAttribute('aria-pressed', on ? 'true' : 'false');
      });
    }
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button');
      if (!b || b.getAttribute(attr) === get()) return;
      set(b.getAttribute(attr));
      draw();
    });
    draw();
  }
  segGroup('lang', 'data-l', function () { return lang; }, function (v) {
    lang = v; store('lang', lang);
    if (items.length) apply();
    drawRail();
  });
  segGroup('dens', 'data-d', function () { return density; }, function (v) {
    density = v; store('density', density);
    document.body.classList.toggle('compact', density === 'compact');
  });
  document.body.classList.toggle('compact', density === 'compact');
  $('view').addEventListener('click', function (e) {
    var b = e.target.closest('button');
    if (!b || b.getAttribute('data-v') === view) return;
    view = b.getAttribute('data-v');
    apply();
  });

  // ---- keyboard ----
  document.addEventListener('keydown', function (e) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return;
    var a = document.activeElement, tn = a && a.tagName;
    if (tn === 'INPUT' || tn === 'TEXTAREA' || tn === 'SELECT' || (a && a.isContentEditable)) return;
    if (document.querySelector('dialog[open]')) return;
    var k = e.key;
    if (k === '/') { e.preventDefault(); $('q').focus(); }
    else if (k === '?') { e.preventDefault(); openSettings(); }
    else if (k === 'j' || k === 'k') {
      var ts2 = document.querySelectorAll('#list .ent-t'), at = -1, n;
      for (n = 0; n < ts2.length; n++) if (ts2[n] === a) at = n;
      if (!ts2.length) return;
      var to = k === 'j' ? Math.min(ts2.length - 1, at + 1) : Math.max(0, at < 0 ? 0 : at - 1);
      e.preventDefault();
      ts2[to].focus();
      ts2[to].scrollIntoView({ block: 'nearest' });
      if (k === 'j' && to === ts2.length - 1 && !$('more').hidden) more();
    } else if (k === 's') {
      var ent = a && a.closest ? a.closest('.ent') : null, it = ent && byId(ent.getAttribute('data-id'));
      if (it) { e.preventDefault(); toggleSave(it); }
    }
  });

  var LIVE_URL = 'wss://nepal-updates-live.anjan-general-acc.workers.dev/ws';
  function live() {
    if (typeof WebSocket === 'undefined') return;
    var socket, retryTimer, hiddenTimer, failures = 0;

    function retry() {
      livePill.hidden = true;
      failures++;
      if (failures >= 8) return;
      retryTimer = setTimeout(function () {
        retryTimer = null;
        connect();
      }, Math.min(5000 * Math.pow(2, failures - 1), 120000));
    }

    function connect() {
      if (socket || retryTimer || document.hidden || failures >= 8) return;
      var ws;
      try { ws = new WebSocket(LIVE_URL); } catch (e) { retry(); return; }
      socket = ws;
      ws.addEventListener('message', function (e) {
        if (socket !== ws || typeof e.data !== 'string') return;
        var data;
        try { data = JSON.parse(e.data); } catch (err) { return; }
        if (!data || !Number.isInteger(data.n) || data.n < 0 || data.n > 100000 || Object.keys(data).length !== 1) return;
        failures = 0;
        livePill.textContent = data.n >= 2 ? data.n + ' reading now' : '';
        livePill.hidden = data.n < 2;
      });
      ws.addEventListener('error', function () {
        if (socket === ws) livePill.hidden = true;
      });
      ws.addEventListener('close', function () {
        if (socket !== ws) return;
        socket = null;
        retry();
      });
    }

    document.addEventListener('visibilitychange', function () {
      clearTimeout(hiddenTimer);
      if (!document.hidden) { connect(); return; }
      hiddenTimer = setTimeout(function () {
        clearTimeout(retryTimer);
        retryTimer = null;
        var ws = socket;
        socket = null;
        livePill.hidden = true;
        if (ws) ws.close();
      }, 60000);
    });
    connect();
  }

  // ---- load ----
  drawEdition();
  drawDues();
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') drawDues();
  });
  var first = parseHash();
  if (first.cat || first.tag || first.q || first.from || first.to || first.view || first.all) setParams(first);
  fetch('feed.json', { credentials: 'omit', referrerPolicy: 'no-referrer' })
    .then(function (r) { if (!r.ok) throw new Error(); return r.json(); })
    .then(function (d) {
      items = Array.isArray(d.items) ? d.items : [];
      items.sort(function (a, b) { return ts(b) - ts(a); });
      updated = typeof d.updated === 'number' ? d.updated : 0;
      loaded = true;
      drawEdition();
      apply();
      drawRail();
      openFromHash(first);
      live();
    })
    .catch(function () {
      $('list').textContent = '';
      var e = el('div', 'empty');
      e.appendChild(el('b', null, 'Could not load updates'));
      e.appendChild(document.createTextNode('Please try again in a few minutes.'));
      $('list').appendChild(e);
    });
})();
