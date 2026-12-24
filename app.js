/* ==========================================================================
   app.js — UI renderer, tabs, match modal, interactive mini-pitch, standings
   ========================================================================== */
(function (global) {
  'use strict';

  const FT = global.FT || {};
  const CONFIG = FT.CONFIG || {};
  const LEAGUES = Array.isArray(CONFIG.LEAGUES) ? CONFIG.LEAGUES : [];
  if (!FT.API || !global.document) return;

  const $ = function (selector, root) { return (root || document).querySelector(selector); };
  const $$ = function (selector, root) { return Array.prototype.slice.call((root || document).querySelectorAll(selector)); };
  const reducedMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const P = {
    view: 'today',
    leagueFilter: 'all',
    standingsLeague: LEAGUES.length ? LEAGUES[0].id : 'pl',
    apiState: null,
    snapshot: null,
    previousSnapshot: null,
    initialized: false,
    modal: null,
    modalReq: 0,
    lastFocus: null,
    form: null,
    formReq: 0,
    formLastFocus: null,
    overlay: null,
    toastTimer: 0,
    clockTimer: 0,
    countdownTimer: 0
  };

  const OVERLAYS = {};
  let crestSeq = 0;

  /* ==========================================================================
     Generic helpers
     ========================================================================== */
  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
    });
  }
  function fa(value) {
    return String(value == null ? '' : value).replace(/[0-9]/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; });
  }
  function faDecimal(value) {
    return fa(Number(value).toFixed(2).replace(/0+$/, '').replace(/\.$/, '')).replace('.', '٫');
  }
  function formatSigned(n) {
    if (n > 0) return '+' + fa(n);
    if (n < 0) return '−' + fa(Math.abs(n));
    return fa(0);
  }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function getLeague(id) {
    return LEAGUES.find(function (l) { return l.id === id; }) || LEAGUES[0] || { id: id, nameFa: id, shortFa: id, nameEn: id, color: '#8b9bb4', color2: '#5b6b84', glow: 'rgba(139,155,180,.3)', mark: '??', code: '' };
  }
  function leagueById(id) { return LEAGUES.find(function (l) { return l.id === id; }) || null; }

  function intlFormat(value, options, locale) {
    const date = value instanceof Date ? value : new Date(value);
    if (isNaN(date.getTime())) return '—';
    try {
      return new Intl.DateTimeFormat(locale || 'fa-IR', options).format(date);
    } catch (e) {
      try {
        const fallback = new Intl.DateTimeFormat('en-GB', options).format(date);
        return fa(fallback);
      } catch (err2) { return date.toLocaleString(); }
    }
  }
  function formatTime(value) { return intlFormat(value, { hour: '2-digit', minute: '2-digit', hour12: false }); }
  function formatTimeSec(value) { return intlFormat(value, { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }); }
  function formatWeekdayDate(value) { return intlFormat(value, { weekday: 'long', day: 'numeric', month: 'long' }); }
  function formatFullDate(value) { return intlFormat(value, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); }
  function formatKickoffLong(value) { return formatWeekdayDate(value) + ' · ' + formatTime(value); }
  function localTimeZoneLabel() {
    try {
      const parts = new Intl.DateTimeFormat('fa-IR', { timeZoneName: 'short' }).formatToParts(new Date());
      const tz = parts.find(function (p) { return p.type === 'timeZoneName'; });
      if (tz && tz.value) return tz.value;
    } catch (e) { /* ignore */ }
    return '';
  }
  function seasonLabel() {
    const s = Number(CONFIG.SEASON) || 2026;
    return fa(s) + '/' + fa(String(s + 1).slice(-2));
  }
  function totalGoals(match) {
    if (!match || !match.score) return 0;
    return (Number(match.score.home) || 0) + (Number(match.score.away) || 0);
  }
  function findMatchById(id) {
    if (!P.snapshot || !id) return null;
    return P.snapshot.today.concat(P.snapshot.yesterday).find(function (m) { return String(m.id) === String(id); }) || null;
  }
  function formResultInfo(result) {
    if (result === 'W') return { key: 'w', label: 'برد', glyph: '✓' };
    if (result === 'D') return { key: 'd', label: 'مساوی', glyph: '–' };
    return { key: 'l', label: 'باخت', glyph: '×' };
  }

  /* ==========================================================================
     Inline icon set
     ========================================================================== */
  const ICONS = {
    calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M8 3v4M16 3v4M3.5 9.5h17" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/><circle cx="12" cy="14.5" r="1.6" fill="currentColor"/>',
    clock: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.5V12l3 2" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    pin: '<path d="M12 21s7-5.4 7-11a7 7 0 1 0-14 0c0 5.6 7 11 7 11z" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><circle cx="12" cy="10" r="2.4" fill="none" stroke="currentColor" stroke-width="1.7"/>',
    info: '<circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 11v5.2M12 7.8v.4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
    arrowLeft: '<path d="M19 12H5m6-6-6 6 6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    sparkle: '<path d="M12 3.5l1.9 5.3 5.4 1.9-5.4 1.9L12 18l-1.9-5.4-5.4-1.9 5.4-1.9z" fill="currentColor"/>',
    refresh: '<path d="M20 11a8 8 0 0 0-14.7-4.2M4 4.5v4h4M4 13a8 8 0 0 0 14.7 4.2M20 19.5v-4h-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    ball: '<circle cx="12" cy="12" r="8.7" fill="none" stroke="currentColor" stroke-width="1.7"/><path d="M12 7.7l3.6 2.6-1.4 4.2h-4.4L8.4 10.3z" fill="currentColor"/><path d="M8.4 10.3L5 9M15.6 10.3L19 9M13.8 14.5l2.2 3M10.2 14.5l-2.2 3" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/>',
    card: '<rect x="7" y="4" width="10" height="16" rx="2" fill="currentColor"/>',
    swap: '<path d="M7 5l-4 4 4 4M3 9h13M17 19l4-4-4-4M21 15H8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>',
    target: '<circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="1.7"/><circle cx="12" cy="12" r="4.6" fill="none" stroke="currentColor" stroke-width="1.6"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>',
    flag: '<path d="M6 21V4m0 1h11l-2.3 4L17 13H6" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>',
    chevronLeft: '<path d="M14.5 6L8.5 12l6 6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>',
    trophy: '<path d="M20 12h2a6 6 0 0 1-6 6h-1M4 12H2a6 6 0 0 0 6 6h1M7 3h10v7a5 5 0 0 1-10 0V3zM12 17v4M8 21h8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>'
  };
  function icon(name, extra) {
    return '<svg class="icon' + (extra ? ' ' + extra : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (ICONS[name] || '') + '</svg>';
  }

  /* ==========================================================================
     Colour helpers + crest renderer (inline SVG, official-inspired colours)
     ========================================================================== */
  function normalizeHex(value, fallback) {
    let hex = String(value || '').trim();
    if (/^#[0-9a-f]{3}$/i.test(hex)) hex = '#' + hex[1] + hex[1] + hex[2] + hex[2] + hex[3] + hex[3];
    if (/^#[0-9a-f]{6}$/i.test(hex)) return hex.toLowerCase();
    return fallback || '#475569';
  }
  function hexToRgb(hex) {
    const h = normalizeHex(hex).slice(1);
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16) };
  }
  function rgbToHex(rgb) {
    return '#' + [rgb.r, rgb.g, rgb.b].map(function (v) { return clamp(Math.round(v), 0, 255).toString(16).padStart(2, '0'); }).join('');
  }
  function mixHex(a, b, amount) {
    const A = hexToRgb(a), B = hexToRgb(b);
    return rgbToHex({ r: A.r + (B.r - A.r) * amount, g: A.g + (B.g - A.g) * amount, b: A.b + (B.b - A.b) * amount });
  }
  function luminance(hex) {
    const c = hexToRgb(hex);
    const lin = function (v) { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }
  function rgba(hex, alpha) {
    const c = hexToRgb(hex);
    return 'rgba(' + c.r + ',' + c.g + ',' + c.b + ',' + alpha + ')';
  }

  function crestHTML(team, extraClass) {
    const colors = (team && Array.isArray(team.colors) && team.colors.length >= 3) ? team.colors : ['#334155', '#e2e8f0', '#38bdf8'];
    const primary = normalizeHex(colors[0], '#334155');
    const secondary = normalizeHex(colors[1], '#e2e8f0');
    const accent = normalizeHex(colors[2], '#38bdf8');
    const style = (team && team.style) || 'shield';
    const uid = 'crest' + (++crestSeq);
    const shortRaw = String((team && (team.short || team.name)) || 'FC').replace(/[^A-Za-z0-9]/g, '').slice(0, 4).toUpperCase() || 'FC';
    const darkOnSecondary = luminance(secondary) > 0.5;
    const textColor = darkOnSecondary ? '#0b1220' : '#ffffff';
    const textStroke = darkOnSecondary ? 'rgba(255,255,255,.72)' : 'rgba(8,12,24,.48)';
    const fontSize = shortRaw.length >= 4 ? 11.2 : (shortRaw.length === 3 ? 13.4 : 16);
    const stroke = 'rgba(255,255,255,.46)';
    const top = mixHex(primary, '#ffffff', 0.22);
    const bottom = mixHex(primary, '#000000', 0.34);
    const grad = '<linearGradient id="' + uid + 'g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="' + top + '"/><stop offset=".52" stop-color="' + primary + '"/><stop offset="1" stop-color="' + bottom + '"/></linearGradient>';
    let shape = '';

    if (style === 'circle') {
      shape = '<defs>' + grad + '</defs>' +
        '<circle cx="32" cy="32" r="27.5" fill="url(#' + uid + 'g)" stroke="' + stroke + '" stroke-width="1.7"/>' +
        '<circle cx="32" cy="32" r="24.3" fill="none" stroke="' + secondary + '" stroke-width="1.2" stroke-dasharray="2.6 3.2" opacity=".9"/>' +
        '<circle cx="32" cy="7.4" r="1.7" fill="' + accent + '"/>';
    } else if (style === 'diamond') {
      shape = '<defs>' + grad + '</defs>' +
        '<path d="M32 3.5L60.5 32 32 60.5 3.5 32z" fill="url(#' + uid + 'g)" stroke="' + stroke + '" stroke-width="1.7" stroke-linejoin="round"/>' +
        '<path d="M32 9.4L54.6 32 32 54.6 9.4 32z" fill="none" stroke="' + secondary + '" stroke-width="1.3" opacity=".88"/>' +
        '<path d="M32 5.8l2 2-2 2-2-2z" fill="' + accent + '"/>';
    } else if (style === 'hex') {
      shape = '<defs>' + grad + '</defs>' +
        '<path d="M19 5.5h26L59.5 32 45 58.5H19L4.5 32z" fill="url(#' + uid + 'g)" stroke="' + stroke + '" stroke-width="1.7" stroke-linejoin="round"/>' +
        '<path d="M21.2 10.2h21.6L55.4 32 42.8 53.8H21.2L8.6 32z" fill="none" stroke="' + secondary + '" stroke-width="1.3" opacity=".86"/>' +
        '<rect x="26.5" y="8.6" width="11" height="2.2" rx="1.1" fill="' + accent + '"/>';
    } else if (style === 'banner') {
      const bannerPath = 'M13 6h38v43L32 60 13 49z';
      shape = '<defs>' + grad + '<clipPath id="' + uid + 'c"><path d="' + bannerPath + '"/></clipPath></defs>' +
        '<path d="' + bannerPath + '" fill="url(#' + uid + 'g)" stroke="' + stroke + '" stroke-width="1.7" stroke-linejoin="round"/>' +
        '<g clip-path="url(#' + uid + 'c)"><rect x="-8" y="42" width="80" height="7" fill="' + secondary + '" opacity=".42" transform="rotate(-8 32 45)"/></g>' +
        '<path d="M17 10h30v34L32 53 17 44z" fill="none" stroke="' + secondary + '" stroke-width="1.2" opacity=".8"/>';
    } else if (style === 'stripes') {
      const shieldPath = 'M32 4c8 4 16 6 24 6v21c0 14-11 24-24 29C19 55 8 45 8 31V10c8 0 16-2 24-6z';
      shape = '<defs>' + grad + '<clipPath id="' + uid + 'c"><path d="' + shieldPath + '"/></clipPath></defs>' +
        '<path d="' + shieldPath + '" fill="url(#' + uid + 'g)" stroke="' + stroke + '" stroke-width="1.7" stroke-linejoin="round"/>' +
        '<g clip-path="url(#' + uid + 'c)" fill="' + secondary + '" opacity=".86"><rect x="-6" y="0" width="13" height="68" transform="skewX(-10)"/><rect x="22" y="0" width="8" height="68" transform="skewX(-10)"/><rect x="40" y="0" width="10" height="68" transform="skewX(-10)"/><rect x="58" y="0" width="13" height="68" transform="skewX(-10)"/></g>' +
        '<path d="M32 8.4c7 3.2 13.6 5 20 5.4V31c0 11.6-8.9 20-20 24.6C20.9 51 12 42.6 12 31V13.8c6.4-.4 13-2.2 20-5.4z" fill="none" stroke="' + accent + '" stroke-width="1.3" opacity=".9"/>';
    } else {
      const shieldPath = 'M32 4l24 7v19c0 14-11 24-24 30C19 54 8 44 8 30V11z';
      shape = '<defs>' + grad + '<clipPath id="' + uid + 'c"><path d="' + shieldPath + '"/></clipPath></defs>' +
        '<path d="' + shieldPath + '" fill="url(#' + uid + 'g)" stroke="' + stroke + '" stroke-width="1.7" stroke-linejoin="round"/>' +
        '<g clip-path="url(#' + uid + 'c)"><rect x="35" y="-8" width="10" height="78" fill="' + secondary + '" opacity=".42" transform="rotate(24 32 32)"/></g>' +
        '<path d="M32 8.2l19.6 5.7V30c0 11.4-8.6 19.8-19.6 25C21 49.8 12.4 41.4 12.4 30V13.9z" fill="none" stroke="' + secondary + '" stroke-width="1.3" opacity=".88"/>';
    }

    const medallion = '<circle cx="32" cy="32" r="16.8" fill="' + secondary + '" stroke="' + accent + '" stroke-width="2"/>' +
      '<circle cx="32" cy="32" r="13.7" fill="none" stroke="rgba(8,12,24,.16)" stroke-width="1"/>';
    const text = '<text x="32" y="' + (shortRaw.length >= 4 ? 36.2 : 37) + '" text-anchor="middle" font-family="Vazirmatn, Arial, sans-serif" font-weight="900" font-size="' + fontSize + '" letter-spacing=".2" fill="' + textColor + '" stroke="' + textStroke + '" stroke-width="2.6" paint-order="stroke" style="paint-order:stroke">' + esc(shortRaw) + '</text>';

    const img = (team && team.crest)
      ? '<img class="crest-img" src="' + esc(team.crest) + '" alt="" loading="lazy" decoding="async" referrerpolicy="no-referrer" onerror="this.remove()">'
      : '';

    return '<span class="crest ' + (extraClass ? esc(extraClass) : '') + '" style="--crest-glow:' + rgba(primary, 0.4) + '" aria-hidden="true">' +
      '<svg class="crest-svg" viewBox="0 0 64 64" role="img" focusable="false">' + shape + medallion + text + '</svg>' + img + '</span>';
  }

  function leagueMark(league, extraClass) {
    return '<span class="league-mark ' + (extraClass ? esc(extraClass) : '') + '" style="--lc:' + esc(league.color) + ';--lc2:' + esc(league.color2) + ';--lg:rgba(8,12,24,.35)" aria-hidden="true">' + esc(league.mark || league.code || '') + '</span>';
  }

  /* ==========================================================================
     Toast + overlays
     ========================================================================== */
  function toast(message, tone) {
    const el = $('#toast');
    if (!el) return;
    clearTimeout(P.toastTimer);
    el.className = 'toast';
    el.innerHTML = '<span class="toast__dot" aria-hidden="true"></span><span>' + esc(message) + '</span>';
    // Force reflow so repeated toasts animate again
    void el.offsetWidth;
    el.classList.add('is-visible');
    if (tone) el.classList.add('toast--' + tone);
    P.toastTimer = setTimeout(function () { el.classList.remove('is-visible'); }, 4600);
  }

  function syncBodyLock() {
    document.body.classList.toggle('modal-open', !!(P.modal || P.form));
  }

  function showOverlay(name) {
    const el = OVERLAYS[name];
    if (!el) return;
    clearTimeout(el._hideTimer);
    el.classList.remove('hidden');
    el.setAttribute('aria-hidden', 'false');
    // double rAF makes the opening transition reliable after display change
    requestAnimationFrame(function () { requestAnimationFrame(function () { el.classList.add('is-open'); }); });
    P.overlay = name;
    syncBodyLock();
  }

  function hideOverlay(name) {
    const el = OVERLAYS[name];
    if (!el) return;
    el.classList.remove('is-open');
    el.setAttribute('aria-hidden', 'true');
    clearTimeout(el._hideTimer);
    el._hideTimer = setTimeout(function () {
      // Only hide if no newer open happened in the meantime
      if (!el.classList.contains('is-open')) el.classList.add('hidden');
    }, reducedMotion ? 0 : 210);
    if (P.overlay === name) P.overlay = null;
    syncBodyLock();
  }

  /* ==========================================================================
     Header, navigation, counts
     ========================================================================== */
  function updateHeaderDate() {
    const el = $('#headerDate');
    if (!el) return;
    el.textContent = intlFormat(new Date(), { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  }

  function updateHeaderStatus() {
    const badge = $('#dataStatus');
    const text = $('#dataStatusText');
    if (!badge || !text) return;
    const st = P.apiState || {};
    const live = st.mode === 'live';
    badge.classList.toggle('status-badge--live', live);
    badge.classList.toggle('status-badge--demo', !live);
    text.textContent = live ? 'زنده (متصل به API)' : 'حالت دمو (آزمایشی)';
    let title = live ? 'داده‌ها از Cloudflare Worker / API-Football دریافت می‌شوند.' : 'داده‌های نمایشی داخلی — بدون نیاز به کلید API.';
    if (st.error) title += ' آخرین خطا: ' + st.error;
    badge.title = title;
    badge.setAttribute('aria-busy', st.refreshing ? 'true' : 'false');
  }

  function updateLastUpdated() {
    const el = $('#lastUpdated');
    if (!el) return;
    const d = P.apiState && P.apiState.lastUpdated;
    if (!d) { el.textContent = ''; return; }
    el.innerHTML = '<span class="sync-dot' + (P.apiState.mode === 'live' ? ' sync-dot--live' : '') + '" aria-hidden="true"></span><span>آخرین به‌روزرسانی: ' + esc(formatTimeSec(d)) + '</span>';
  }

  function updateRefreshButton() {
    const btn = $('#refreshBtn');
    if (!btn) return;
    const busy = !!(P.apiState && P.apiState.refreshing);
    btn.classList.toggle('is-spinning', busy);
    btn.setAttribute('aria-busy', busy ? 'true' : 'false');
  }

  function updateNavCounts() {
    const snap = P.snapshot;
    const todayCount = snap ? snap.today.length : 0;
    const yesterdayCount = snap ? snap.yesterday.length : 0;
    const todayEl = $('#navCountToday'), yEl = $('#navCountYesterday');
    if (todayEl) todayEl.textContent = fa(todayCount);
    if (yEl) yEl.textContent = fa(yesterdayCount);
  }

  function syncNavTabs() {
    $$('.nav-tab').forEach(function (tab) {
      const active = tab.getAttribute('data-view') === P.view;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
    });
  }

  function switchView(view) {
    if (['today', 'yesterday', 'standings'].indexOf(view) === -1) return;
    if (P.view === view) return;
    P.view = view;
    syncNavTabs();
    const matchView = $('#matchView');
    const standingsView = $('#standingsView');
    const isStandings = view === 'standings';
    matchView.classList.toggle('hidden', isStandings);
    standingsView.classList.toggle('hidden', !isStandings);
    if (isStandings) renderStandingsView();
    else renderMatchView();
    const main = $('#main');
    if (main) {
      const top = main.getBoundingClientRect().top + global.scrollY - 140;
      if (top < global.scrollY) global.scrollTo({ top: Math.max(0, top), behavior: reducedMotion ? 'auto' : 'smooth' });
    }
  }

  /* ==========================================================================
     Match view rendering
     ========================================================================== */
  function statusChipHTML(match) {
    const league = getLeague(match.leagueId);
    if (match.status === 'live') {
      const phase = String(match.phase || 'LIVE').toUpperCase();
      const label = (phase === '1H' || phase === '2H') ? 'LIVE' : phase;
      return '<span class="status-chip status-chip--live" title="بازی در جریان است"><span class="pulse-dot" aria-hidden="true"></span><span dir="ltr">' + esc(label) + '</span></span>';
    }
    if (match.status === 'finished') {
      const phase = String(match.phase || 'FT').toUpperCase();
      const label = ['FT', 'AET', 'PEN', 'AWD', 'WO'].indexOf(phase) !== -1 ? phase : 'FT';
      return '<span class="status-chip status-chip--finished" title="پایان بازی"><span dir="ltr">' + esc(label) + '</span></span>';
    }
    return '<span class="status-chip status-chip--upcoming" title="زمان شروع به وقت محلی شما">' + icon('clock') + '<span dir="ltr">' + esc(formatTime(match.kickoff)) + '</span></span>';
  }

  function scoreboardHTML(match) {
    if (match.status === 'upcoming' || !match.score) {
      return '<div class="scoreboard__vs">VS</div>' +
        '<div class="scoreboard__sub scoreboard__sub--upcoming">' + icon('clock') + '<span>' + esc(formatTime(match.kickoff)) + ' · به وقت محلی</span></div>';
    }
    const homeScore = Number(match.score.home) || 0;
    const awayScore = Number(match.score.away) || 0;
    if (match.status === 'live') {
      const minute = match.elapsed != null ? match.elapsed : (match.phase === 'HT' ? 45 : 0);
      return '<div class="scoreboard__line"><span class="scoreboard__num">' + fa(homeScore) + '</span><span class="scoreboard__sep">:</span><span class="scoreboard__num">' + fa(awayScore) + '</span></div>' +
        '<div class="scoreboard__sub scoreboard__sub--live"><span class="pulse-dot" aria-hidden="true"></span><span dir="ltr">LIVE ' + fa(minute) + "'</span></div>";
    }
    return '<div class="scoreboard__line"><span class="scoreboard__num">' + fa(homeScore) + '</span><span class="scoreboard__sep">:</span><span class="scoreboard__num">' + fa(awayScore) + '</span></div>' +
      '<div class="scoreboard__sub scoreboard__sub--finished">پایان بازی</div>';
  }

  function matchCardHTML(match) {
    const league = getLeague(match.leagueId);
    const isLive = match.status === 'live';
    const isFinished = match.status === 'finished';
    const homeWin = isFinished && match.score && match.score.home > match.score.away;
    const awayWin = isFinished && match.score && match.score.away > match.score.home;
    const statusLine = isLive ? ('LIVE ' + (match.elapsed != null ? match.elapsed : 45) + "'") : (isFinished ? 'FT' : formatTime(match.kickoff));
    const aria = match.home.name + ' vs ' + match.away.name + ' — ' + league.nameFa + ' — ' + statusLine;
    return '<article class="match-card' + (isLive ? ' is-live' : '') + (isFinished ? ' is-finished' : '') + (match.status === 'upcoming' ? ' is-upcoming' : '') + '"' +
      ' role="button" tabindex="0" data-match-id="' + esc(match.id) + '"' +
      ' aria-label="' + esc(aria) + ' — مشاهده جزئیات" style="--lc:' + esc(league.color) + ';--lc2:' + esc(league.color2) + ';--lg:' + esc(league.glow) + '">' +
      '<span class="match-card__aura" aria-hidden="true"></span>' +
      '<header class="match-card__top">' +
        '<span class="league-tag">' + leagueMark(league) + '<span class="league-tag__name">' + esc(league.shortFa) + '</span></span>' +
        statusChipHTML(match) +
      '</header>' +
      '<div class="match-card__teams" dir="ltr">' +
        '<div class="team team--home' + (homeWin ? ' is-winner' : '') + '">' +
          '<div class="team__crest">' + crestHTML(match.home) + '</div>' +
          '<span class="team__name" dir="ltr">' + esc(match.home.name) + '</span>' +
        '</div>' +
        '<div class="scoreboard' + (isLive ? ' scoreboard--live' : '') + '">' + scoreboardHTML(match) + '</div>' +
        '<div class="team team--away' + (awayWin ? ' is-winner' : '') + '">' +
          '<div class="team__crest">' + crestHTML(match.away) + '</div>' +
          '<span class="team__name" dir="ltr">' + esc(match.away.name) + '</span>' +
        '</div>' +
      '</div>' +
      '<footer class="match-card__bottom">' +
        '<span class="match-venue" title="' + esc(match.venue || '') + '">' + icon('pin') + '<span dir="ltr">' + esc(match.venue || 'ورزشگاه نامشخص') + '</span></span>' +
        '<span class="match-details-link"><span>' + (isLive ? 'ورود به بازی زنده' : 'جزئیات بازی') + '</span>' + icon('chevronLeft') + '</span>' +
      '</footer>' +
    '</article>';
  }

  function emptyStateHTML(kind) {
    const yesterday = kind === 'yesterday';
    const filteredLeague = P.leagueFilter !== 'all';
    const title = yesterday ? 'از دیروز بازی ثبت‌شده‌ای نداریم' : 'امروز بازی‌ای برای نمایش نیست';
    const text = filteredLeague
      ? 'در لیگ انتخاب‌شده برای این بخش دیداری وجود ندارد. فیلتر «همه لیگ‌ها» را امتحان کنید.'
      : (yesterday ? 'شاید روز شلوغی بوده و همه بازی‌ها به پایان رسیده‌اند؛ فردا دوباره سر بزنید.' : 'در حال حاضر دیداری در پنج لیگ برتر اروپا برنامه‌ریزی نشده است.');
    return '<div class="empty-state">' +
      '<div class="empty-state__art" aria-hidden="true"><svg viewBox="0 0 180 130"><defs><linearGradient id="emptyGrad" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#2ecc71"/><stop offset="1" stop-color="#5b8cff"/></linearGradient></defs><ellipse cx="90" cy="112" rx="62" ry="9" fill="rgba(91,140,255,.12)"/><circle cx="90" cy="60" r="38" fill="rgba(15,23,42,.6)" stroke="url(#emptyGrad)" stroke-width="2" stroke-dasharray="5 6"/><path d="M90 38l15 11-6 18H81l-6-18z" fill="none" stroke="#e6edf3" stroke-width="2"/><path d="M81 67l-10 8M99 67l10 8M90 67v17" fill="none" stroke="#e6edf3" stroke-width="2" stroke-linecap="round"/><path d="M143 26l2.3 6.4 6.4 2.3-6.4 2.3L143 43.4l-2.3-6.4-6.4-2.3 6.4-2.3zM35 78l1.7 4.6 4.6 1.7-4.6 1.7L35 90.6l-1.7-4.6-4.6-1.7 4.6-1.7z" fill="#f1c40f" opacity=".8"/></svg></div>' +
      '<h3>' + esc(title) + '</h3><p>' + esc(text) + '</p>' +
      '<button type="button" class="btn-ghost" data-action="reset-filter">' + icon('refresh') + '<span>نمایش همه لیگ‌ها</span></button>' +
    '</div>';
  }

  function sectionHeaderHTML(id, title, subtitle, count, extra) {
    const icons = {
      live: '<span class="section-icon section-icon--live"><span class="pulse-dot"></span></span>',
      upcoming: '<span class="section-icon section-icon--upcoming">' + icon('clock') + '</span>',
      finished: '<span class="section-icon section-icon--finished">' + icon('flag') + '</span>',
      yesterday: '<span class="section-icon section-icon--yesterday">' + icon('calendar') + '</span>'
    };
    return '<header class="section-head">' +
      '<div class="section-head__title">' + (icons[id] || '') +
        '<div><h3>' + esc(title) + '</h3><p>' + esc(subtitle) + '</p></div>' +
      '</div>' +
      '<div class="section-head__side">' + (extra || '') + '<span class="section-count">' + fa(count) + ' بازی</span></div>' +
    '</header>';
  }

  function sectionEmptyHTML(id, leagueName) {
    const msgs = {
      live: 'در این لحظه بازی زنده‌ای در ' + (leagueName || 'لیگ‌های انتخابی') + ' در جریان نیست.',
      upcoming: 'بازی پیش‌رویی برای ' + (leagueName || 'لیگ‌های انتخابی') + ' باقی نمانده است.',
      finished: 'هنوز بازی‌ای در ' + (leagueName || 'لیگ‌های انتخابی') + ' به پایان نرسیده است.'
    };
    return '<div class="section-empty"><span class="section-empty__dot" aria-hidden="true"></span><span>' + esc(msgs[id] || 'موردی برای نمایش نیست.') + '</span></div>';
  }

  function renderLeaguePills() {
    const wrap = $('#leaguePills');
    if (!wrap) return;
    const focusedLeague = document.activeElement && wrap.contains(document.activeElement) ? document.activeElement.getAttribute('data-league') : null;
    const pills = [{ id: 'all', label: 'همه لیگ‌ها', mark: '۵', color: '#e6edf3', color2: '#8b9bb4' }].concat(LEAGUES.map(function (l) {
      return { id: l.id, label: l.shortFa, mark: l.mark, color: l.color, color2: l.color2, nameFa: l.nameFa };
    }));
    wrap.innerHTML = pills.map(function (p) {
      const active = P.leagueFilter === p.id;
      const mark = p.id === 'all'
        ? '<span class="pill-all-mark" aria-hidden="true">✦</span>'
        : leagueMark(getLeague(p.id), 'league-mark--xs');
      return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" class="league-pill' + (active ? ' is-active' : '') + '" data-league="' + esc(p.id) + '" title="' + esc(p.nameFa || p.label) + '" style="--lc:' + esc(p.color) + ';--lc2:' + esc(p.color2) + '">' +
        mark + '<span>' + esc(p.label) + '</span></button>';
    }).join('');
    if (focusedLeague) {
      const again = wrap.querySelector('[data-league="' + focusedLeague.replace(/"/g, '') + '"]');
      if (again) { try { again.focus({ preventScroll: true }); } catch (e) { again.focus(); } }
    }
  }

  function filteredMatches(day) {
    const all = (P.snapshot && P.snapshot[day]) || [];
    if (P.leagueFilter === 'all') return all.slice();
    return all.filter(function (m) { return m.leagueId === P.leagueFilter; });
  }

  function renderMatchView() {
    if (!P.snapshot) return;
    const isYesterday = P.view === 'yesterday';
    const titleEl = $('#matchViewTitle');
    const subtitleEl = $('#matchViewSubtitle');
    const eyebrowEl = $('#matchViewEyebrow');
    const sectionsEl = $('#matchSections');
    if (!sectionsEl) return;

    if (titleEl) titleEl.textContent = isYesterday ? 'بازی‌های دیروز' : 'مسابقات امروز';
    if (subtitleEl) subtitleEl.textContent = isYesterday
      ? 'مرور کامل نتایج به‌دست‌آمده در پنج لیگ برتر اروپا — ' + formatWeekdayDate(new Date(Date.now() - 86400000))
      : 'نتایج زنده، بازی‌های پیش‌رو و دیدارهای به پایان رسیده — ' + formatFullDate(new Date());
    if (eyebrowEl) {
      const span = eyebrowEl.querySelector('span:last-child');
      if (span) span.textContent = isYesterday ? 'Yesterday · Results Archive' : 'European Football · Live Center';
    }

    renderLeaguePills();
    const matches = filteredMatches(isYesterday ? 'yesterday' : 'today');
    const leagueName = P.leagueFilter === 'all' ? '' : getLeague(P.leagueFilter).nameFa;
    const activeLeague = P.leagueFilter === 'all' ? null : getLeague(P.leagueFilter);

    if (!matches.length) {
      sectionsEl.innerHTML = emptyStateHTML(isYesterday ? 'yesterday' : 'today');
      return;
    }

    let html = '';
    if (isYesterday) {
      const ordered = matches.slice().sort(function (a, b) {
        const la = LEAGUES.findIndex(function (l) { return l.id === a.leagueId; });
        const lb = LEAGUES.findIndex(function (l) { return l.id === b.leagueId; });
        return la - lb || new Date(a.kickoff) - new Date(b.kickoff);
      });
      html += '<section class="match-section match-section--yesterday" aria-labelledby="sec-yesterday">' +
        sectionHeaderHTML('yesterday', 'نتایج کامل دیروز', 'همه بازی‌های به پایان رسیده در پنج لیگ', ordered.length, activeLeague ? '<span class="section-filter-chip">' + leagueMark(activeLeague, 'league-mark--xs') + esc(activeLeague.shortFa) + '</span>' : '') +
        '<div class="match-grid">' + ordered.map(matchCardHTML).join('') + '</div></section>';
      sectionsEl.innerHTML = html;
      return;
    }

    const live = matches.filter(function (m) { return m.status === 'live'; }).sort(function (a, b) { return (b.elapsed || 0) - (a.elapsed || 0); });
    const upcoming = matches.filter(function (m) { return m.status === 'upcoming'; }).sort(function (a, b) { return new Date(a.kickoff) - new Date(b.kickoff); });
    const finished = matches.filter(function (m) { return m.status === 'finished'; }).sort(function (a, b) { return new Date(b.kickoff) - new Date(a.kickoff); });
    const groups = [
      { id: 'live', title: 'بازی‌های زنده', subtitle: 'همین حالا در جریان است — با کلیک روی کارت، موسیقی کلاسیک پخش می‌شود', items: live },
      { id: 'upcoming', title: 'بازی‌های آینده', subtitle: 'دیدارهای پیش‌رو به وقت محلی دستگاه شما', items: upcoming },
      { id: 'finished', title: 'بازی‌های گذشته', subtitle: 'نتایج نهایی دیدارهای امروز', items: finished }
    ];

    groups.forEach(function (group) {
      html += '<section class="match-section match-section--' + group.id + '" aria-labelledby="sec-' + group.id + '">' +
        sectionHeaderHTML(group.id, group.title, group.subtitle, group.items.length, activeLeague ? '<span class="section-filter-chip">' + leagueMark(activeLeague, 'league-mark--xs') + esc(activeLeague.shortFa) + '</span>' : '') +
        (group.items.length
          ? '<div class="match-grid">' + group.items.map(matchCardHTML).join('') + '</div>'
          : sectionEmptyHTML(group.id, leagueName)) +
      '</section>';
    });

    sectionsEl.innerHTML = html;
  }

  /* ==========================================================================
     Standings view
     ========================================================================== */
  const ZONES = {
    ucl: { label: 'لیگ قهرمانان اروپا', color: '#2ecc71' },
    uel: { label: 'لیگ اروپا', color: '#f39c12' },
    uecl: { label: 'لیگ کنفرانس', color: '#2dd4bf' },
    rel: { label: 'منطقه سقوط', color: '#e74c3c' }
  };

  function zoneForRank(rank, total) {
    if (rank >= 1 && rank <= 4) return ZONES.ucl;
    if (rank === 5) return ZONES.uel;
    if (rank === 6) return ZONES.uecl;
    if (rank > total - 3) return ZONES.rel;
    return null;
  }

  function formBadgesHTML(row) {
    const form = Array.isArray(row.form) ? row.form : [];
    if (!form.length) return '<span class="form-none">ثبت نشده</span>';
    return form.map(function (entry, idx) {
      const info = formResultInfo(entry && entry.result);
      const label = 'نتیجه بازی ' + fa(idx + 1) + ' از ' + fa(form.length) + ' بازی آخر: ' + info.label + ' — نمایش جزئیات';
      return '<button type="button" class="form-badge form-badge--' + info.key + '" data-team="' + esc(row.teamId) + '" data-index="' + idx + '" data-result="' + info.key + '" title="' + esc(info.label + ' — کلیک برای جزئیات بازی') + '" aria-label="' + esc(label) + '">' +
        '<span aria-hidden="true">' + info.glyph + '</span>' +
      '</button>';
    }).join('');
  }

  function standingsTableHTML(rows, league) {
    const isLiveTable = !!(P.snapshot && P.snapshot.standingsLive);
    if (!rows || !rows.length) {
      return '<div class="standings-card"><div class="empty-state"><h3>جدول رده‌بندی در دسترس نیست</h3><p>هنوز داده‌ای برای ' + esc(league.nameFa) + ' دریافت نشده است. کمی بعد دوباره سر بزنید.</p></div></div>';
    }

    const total = rows.length;
    const leader = rows[0];
    const bestAttack = rows.slice().sort(function (a, b) { return b.gf - a.gf || a.rank - b.rank; })[0];
    const bestDefense = rows.slice().sort(function (a, b) { return a.ga - b.ga || a.rank - b.rank; })[0];

    const bodyRows = rows.map(function (row) {
      const zone = zoneForRank(row.rank, total);
      const zoneStyle = zone ? ' style="--zone:' + zone.color + '"' : '';
      const rowClass = 'standings-row' + (zone ? (zone === ZONES.rel ? ' zone-rel' : zone === ZONES.ucl ? ' zone-ucl' : zone === ZONES.uel ? ' zone-uel' : ' zone-uecl') : '');
      return '<tr class="' + rowClass + '"' + zoneStyle + ' data-team-row="' + esc(row.teamId) + '">' +
        '<td class="col-rank"><span class="rank-num">' + fa(row.rank) + '</span>' + (zone ? '<span class="zone-pip" title="' + esc(zone.label) + '" aria-label="' + esc(zone.label) + '"></span>' : '') + '</td>' +
        '<td class="col-team"><div class="standing-team" dir="ltr">' + crestHTML(row.team, 'crest--sm') + '<span class="standing-team__name">' + esc(row.team.name) + '</span></div></td>' +
        '<td class="num-cell"><abbr title="بازی‌های انجام‌شده">' + fa(row.played) + '</abbr></td>' +
        '<td class="num-cell"><abbr title="برد">' + fa(row.won) + '</abbr></td>' +
        '<td class="num-cell"><abbr title="مساوی">' + fa(row.drawn) + '</abbr></td>' +
        '<td class="num-cell"><abbr title="باخت">' + fa(row.lost) + '</abbr></td>' +
        '<td class="goals-cell"><span dir="ltr">' + fa(row.gf) + ':' + fa(row.ga) + '</span></td>' +
        '<td class="gd-cell"><span dir="ltr" class="' + (row.gd > 0 ? 'is-pos' : row.gd < 0 ? 'is-neg' : '') + '">' + formatSigned(row.gd) + '</span></td>' +
        '<td class="pts-cell"><span class="pts-value">' + fa(row.points) + '</span></td>' +
        '<td class="form-cell"><div class="form-badges">' + formBadgesHTML(row) + '</div></td>' +
      '</tr>';
    }).join('');

    return '<div class="standings-card" style="--lc:' + esc(league.color) + ';--lc2:' + esc(league.color2) + ';--lg:' + esc(league.glow) + '">' +
      '<div class="standings-card__head">' +
        '<div class="standings-league">' + leagueMark(league, 'league-mark--lg') +
          '<div><h3>' + esc(league.nameFa) + '</h3><p><span dir="ltr">' + esc(league.nameEn) + '</span><span class="dot-sep">·</span>' + esc(league.countryFa) + '</p></div>' +
        '</div>' +
        '<div class="standings-card__meta">' +
          '<span class="meta-pill">فصل <span dir="ltr">' + seasonLabel() + '</span></span>' +
          '<span class="meta-pill meta-pill--' + (isLiveTable ? 'live' : 'demo') + '">' + (isLiveTable ? 'داده زنده API' : 'داده نمایشی') + '</span>' +
        '</div>' +
      '</div>' +

      '<div class="standings-highlights">' +
        '<div class="highlight-chip"><span class="highlight-chip__icon highlight-chip__icon--gold">' + icon('trophy') + '</span><div><small>صدرنشین</small><strong>' + crestHTML(leader.team, 'crest--xs') + '<span dir="ltr">' + esc(leader.team.name) + '</span></strong><em>' + fa(leader.points) + ' امتیاز</em></div></div>' +
        '<div class="highlight-chip"><span class="highlight-chip__icon highlight-chip__icon--attack">' + icon('ball') + '</span><div><small>قوی‌ترین خط حمله</small><strong>' + crestHTML(bestAttack.team, 'crest--xs') + '<span dir="ltr">' + esc(bestAttack.team.name) + '</span></strong><em>' + fa(bestAttack.gf) + ' گل زده</em></div></div>' +
        '<div class="highlight-chip"><span class="highlight-chip__icon highlight-chip__icon--defense">' + icon('target') + '</span><div><small>مستحکم‌ترین خط دفاع</small><strong>' + crestHTML(bestDefense.team, 'crest--xs') + '<span dir="ltr">' + esc(bestDefense.team.name) + '</span></strong><em>' + fa(bestDefense.ga) + ' گل خورده</em></div></div>' +
      '</div>' +

      '<div class="standings-help"><span>' + icon('info') + 'برای دیدن جزئیات هر بازی، روی نشان‌های فرم ۵ بازی آخر کلیک کنید.</span><span class="scroll-hint">' + icon('swap') + 'برای دیدن همه ستون‌ها جدول را افقی بکشید</span></div>' +

      '<div class="standings-scroll" tabindex="0" role="region" aria-label="جدول رده‌بندی ' + esc(league.nameFa) + ' — قابل پیمایش افقی">' +
        '<table class="standings-table" dir="rtl">' +
          '<caption class="sr-only">جدول رده‌بندی ' + esc(league.nameFa) + '، فصل ' + esc(seasonLabel()) + '</caption>' +
          '<thead><tr>' +
            '<th scope="col" class="col-rank" title="رتبه">رتبه</th>' +
            '<th scope="col" class="col-team">تیم</th>' +
            '<th scope="col" title="بازی‌های انجام‌شده"><abbr title="بازی‌های انجام‌شده">ب</abbr></th>' +
            '<th scope="col" title="برد"><abbr title="برد">پ</abbr></th>' +
            '<th scope="col" title="مساوی"><abbr title="مساوی">م</abbr></th>' +
            '<th scope="col" title="باخت"><abbr title="باخت">ش</abbr></th>' +
            '<th scope="col" title="گل زده : گل خورده">گل (ز:خ)</th>' +
            '<th scope="col" title="تفاضل گل">تفاضل</th>' +
            '<th scope="col" title="امتیاز">امتیاز</th>' +
            '<th scope="col" class="col-form" title="فرم پنج بازی آخر">فرم ۵ بازی آخر</th>' +
          '</tr></thead>' +
          '<tbody>' + bodyRows + '</tbody>' +
        '</table>' +
      '</div>' +

      '<div class="standings-legends">' +
        '<div class="zone-legend" aria-label="راهنمای مناطق جدول">' +
          '<span class="legend-title">راهنمای مناطق:</span>' +
          '<span class="legend-item"><i class="legend-pip" style="--pip:#2ecc71"></i>لیگ قهرمانان اروپا <small>(رتبه ۱ تا ۴)</small></span>' +
          '<span class="legend-item"><i class="legend-pip" style="--pip:#f39c12"></i>لیگ اروپا <small>(رتبه ۵)</small></span>' +
          '<span class="legend-item"><i class="legend-pip" style="--pip:#2dd4bf"></i>لیگ کنفرانس <small>(رتبه ۶)</small></span>' +
          '<span class="legend-item"><i class="legend-pip" style="--pip:#e74c3c"></i>منطقه سقوط <small>(سه تیم آخر)</small></span>' +
        '</div>' +
        '<div class="form-legend" aria-label="راهنمای فرم">' +
          '<span class="legend-title">راهنمای فرم:</span>' +
          '<span class="legend-item"><i class="form-badge form-badge--w form-badge--legend" aria-hidden="true">✓</i>برد</span>' +
          '<span class="legend-item"><i class="form-badge form-badge--d form-badge--legend" aria-hidden="true">–</i>مساوی</span>' +
          '<span class="legend-item"><i class="form-badge form-badge--l form-badge--legend" aria-hidden="true">×</i>باخت</span>' +
        '</div>' +
      '</div>' +
    '</div>';
  }

  function renderStandingsView() {
    const picker = $('#standingsLeaguePicker');
    const container = $('#standingsContainer');
    if (!picker || !container) return;
    if (!leagueById(P.standingsLeague) && LEAGUES.length) P.standingsLeague = LEAGUES[0].id;
    const focusedLeague = document.activeElement && picker.contains(document.activeElement) ? document.activeElement.getAttribute('data-league') : null;

    picker.innerHTML = LEAGUES.map(function (l) {
      const active = l.id === P.standingsLeague;
      return '<button type="button" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" class="league-pick' + (active ? ' is-active' : '') + '" data-league="' + esc(l.id) + '" style="--lc:' + esc(l.color) + ';--lc2:' + esc(l.color2) + '">' +
        leagueMark(l) +
        '<span class="league-pick__copy"><strong>' + esc(l.nameFa) + '</strong><small><span dir="ltr">' + esc(l.nameEn) + '</span><span class="dot-sep">·</span>' + esc(l.countryFa) + '</small></span>' +
        '<span class="league-pick__code" dir="ltr">' + esc(l.code) + '</span>' +
      '</button>';
    }).join('');
    if (focusedLeague) {
      const again = picker.querySelector('[data-league="' + focusedLeague.replace(/"/g, '') + '"]');
      if (again) { try { again.focus({ preventScroll: true }); } catch (e) { again.focus(); } }
    }

    const rows = (P.snapshot && P.snapshot.standings && P.snapshot.standings[P.standingsLeague]) || [];
    container.innerHTML = standingsTableHTML(rows, getLeague(P.standingsLeague));
  }

  /* ==========================================================================
     Match details modal
     ========================================================================== */
  const SHOT_OUTCOMES = {
    goal: { key: 'goal', label: 'گل', short: 'گل', color: '#2ecc71' },
    saved: { key: 'saved', label: 'مهار شد', short: 'مهار', color: '#f1c40f' },
    off_target: { key: 'off', label: 'بیرون از چارچوب', short: 'بیرون', color: '#ff7b7b' },
    blocked: { key: 'blocked', label: 'مسدود شد', short: 'مسدود', color: '#7fb2ff' }
  };
  const CORNER_RESULTS = {
    cleared: { key: 'cleared', label: 'دفع شد', color: '#8fb3ff' },
    shot: { key: 'shot', label: 'منجر به شوت', color: '#2ecc71' },
    danger: { key: 'danger', label: 'موقعیت خطرناک', color: '#f1c40f' },
    short: { key: 'short', label: 'کرنر کوتاه', color: '#f39c12' },
    foul: { key: 'foul', label: 'خطا', color: '#ff7b7b' }
  };
  const PHASE_FA = {
    '1H': 'نیمه اول', 'HT': 'بین دو نیمه', '2H': 'نیمه دوم', 'ET': 'وقت اضافه',
    'BT': 'استراحت وقت اضافه', 'P': 'ضربات پنالتی', 'PEN': 'ضربات پنالتی',
    'FT': 'پایان بازی', 'AET': 'پایان وقت اضافه', 'AWD': 'نتیجه اداری'
  };

  function shotInfo(outcome) { return SHOT_OUTCOMES[outcome] || SHOT_OUTCOMES.off_target; }
  function cornerInfo(result) { return CORNER_RESULTS[result] || CORNER_RESULTS.cleared; }
  function primaryColor(team) { return normalizeHex(team && team.colors && team.colors[0], '#8b9bb4'); }
  function pickArray(detail, tab) {
    if (!detail) return [];
    return tab === 'corners' ? (detail.corners || []) : (detail.shots || []);
  }
  function pickType(tab) { return tab === 'corners' ? 'corner' : 'shot'; }
  function getSelected(modal) {
    if (!modal || !modal.detail || !modal.selected) return null;
    const tab = modal.selected.type === 'corner' ? 'corners' : 'shots';
    const item = pickArray(modal.detail, tab).find(function (entry) { return entry.id === modal.selected.id; });
    return item ? { type: modal.selected.type, item: item, tab: tab } : null;
  }
  function initSelection(modal) {
    if (!modal || !modal.detail) return;
    const detail = modal.detail;
    modal.pickTab = (detail.shots && detail.shots.length) ? 'shots' : ((detail.corners && detail.corners.length) ? 'corners' : 'shots');
    const arr = pickArray(detail, modal.pickTab);
    const first = (modal.pickTab === 'shots' ? (arr.find(function (s) { return s.outcome === 'goal'; }) || arr[0]) : arr[0]) || null;
    modal.selected = first ? { type: pickType(modal.pickTab), id: first.id } : null;
  }

  function countdownText(iso) {
    const diff = new Date(iso).getTime() - Date.now();
    if (!isFinite(diff)) return '';
    if (diff <= 0) return 'به‌زودی آغاز می‌شود';
    const totalSec = Math.floor(diff / 1000);
    const days = Math.floor(totalSec / 86400);
    const hours = Math.floor((totalSec % 86400) / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    if (days > 0) return fa(days) + ' روز و ' + fa(hours) + ' ساعت تا شروع';
    if (hours > 0) return fa(hours) + ' ساعت و ' + fa(mins) + ' دقیقه تا شروع';
    return fa(mins) + ' دقیقه و ' + fa(secs) + ' ثانیه تا شروع';
  }

  function clearCountdown() {
    if (P.countdownTimer) { clearInterval(P.countdownTimer); P.countdownTimer = 0; }
  }

  function startCountdown() {
    clearCountdown();
    const modal = P.modal;
    if (!modal) return;
    const match = modal.match;
    P.countdownTimer = setInterval(function () {
      if (!P.modal || P.modal !== modal) { clearCountdown(); return; }
      $$('[data-countdown]').forEach(function (el) { el.textContent = countdownText(match.kickoff); });
    }, 1000);
  }

  function modalScoreCenterHTML(match) {
    if (match.status === 'upcoming' || !match.score) {
      return '<div class="md-score__vs">VS</div>' +
        '<div class="md-countdown" data-countdown>' + esc(countdownText(match.kickoff)) + '</div>' +
        '<div class="md-score__sub">' + icon('clock') + '<span>به وقت محلی شما</span></div>';
    }
    const h = fa(match.score.home), a = fa(match.score.away);
    if (match.status === 'live') {
      const minute = match.elapsed != null ? match.elapsed : (match.phase === 'HT' ? 45 : 0);
      return '<div class="md-score__line"><span class="md-score__num">' + h + '</span><span class="md-score__sep">:</span><span class="md-score__num">' + a + '</span></div>' +
        '<div class="md-live-line"><span class="pulse-dot" aria-hidden="true"></span><span dir="ltr">LIVE ' + fa(minute) + "'</span><span class=\"md-phase\">" + esc(PHASE_FA[String(match.phase || '').toUpperCase()] || 'در جریان') + '</span></div>';
    }
    return '<div class="md-score__line"><span class="md-score__num">' + h + '</span><span class="md-score__sep">:</span><span class="md-score__num">' + a + '</span></div>' +
      '<div class="md-live-line md-live-line--finished"><span class="md-phase">' + esc(PHASE_FA[String(match.phase || 'FT').toUpperCase()] || 'پایان بازی') + '</span></div>';
  }

  function matchModalHeroHTML(match, league) {
    const homeWin = match.status === 'finished' && match.score && match.score.home > match.score.away;
    const awayWin = match.status === 'finished' && match.score && match.score.away > match.score.home;
    return '<div class="md-hero" style="--lc:' + esc(league.color) + ';--lc2:' + esc(league.color2) + ';--lg:' + esc(league.glow) + '">' +
      '<h2 id="matchModalTitle" class="sr-only">' + esc(match.home.name) + ' vs ' + esc(match.away.name) + ' — جزئیات بازی</h2>' +
      '<div class="md-hero__mesh" aria-hidden="true"></div>' +
      '<div class="md-hero__top">' +
        '<span class="league-tag league-tag--lg">' + leagueMark(league) + '<span class="league-tag__copy"><strong>' + esc(league.nameFa) + '</strong><small><span dir="ltr">' + esc(league.nameEn) + '</span><span class="dot-sep">·</span>' + esc(league.countryFa) + '</small></span></span>' +
        statusChipHTML(match) +
      '</div>' +
      '<div class="md-score" dir="ltr">' +
        '<div class="md-team' + (homeWin ? ' is-winner' : '') + '">' +
          '<div class="md-team__crest">' + crestHTML(match.home, 'crest--modal') + '</div>' +
          '<span class="md-team__name">' + esc(match.home.name) + '</span>' +
          '<span class="md-team__role">میزبان</span>' +
        '</div>' +
        '<div class="md-score__center">' + modalScoreCenterHTML(match) + '</div>' +
        '<div class="md-team' + (awayWin ? ' is-winner' : '') + '">' +
          '<div class="md-team__crest">' + crestHTML(match.away, 'crest--modal') + '</div>' +
          '<span class="md-team__name">' + esc(match.away.name) + '</span>' +
          '<span class="md-team__role">مهمان</span>' +
        '</div>' +
      '</div>' +
      '<div class="md-info-strip">' +
        '<span>' + icon('calendar') + '<span>' + esc(formatKickoffLong(match.kickoff)) + '</span></span>' +
        '<span>' + icon('pin') + '<span dir="ltr">' + esc(match.venue || 'ورزشگاه نامشخص') + '</span></span>' +
        (match.round ? '<span>' + icon('flag') + '<span>' + esc(String(match.round)) + '</span></span>' : '') +
      '</div>' +
    '</div>';
  }

  function modalLoadingHTML() {
    return '<div class="md-loading" role="status" aria-live="polite">' +
      '<div class="md-loading__top"><span class="spinner" aria-hidden="true"></span><div><strong>در حال دریافت جزئیات بازی</strong><p>آمار، رویدادها، شوت‌ها و کرنرها از سرویس داده خوانده می‌شوند…</p></div></div>' +
      '<div class="skeleton-grid"><span class="skeleton skeleton--block"></span><span class="skeleton skeleton--block"></span><span class="skeleton skeleton--pitch"></span><span class="skeleton skeleton--list"></span></div>' +
    '</div>';
  }

  function modalErrorHTML(message) {
    return '<div class="md-error" role="alert">' +
      '<span class="md-error__icon" aria-hidden="true">!</span>' +
      '<h3>جزئیات این بازی در دسترس نیست</h3>' +
      '<p>' + esc(message || 'ارتباط با سرویس داده برقرار نشد.') + '</p>' +
      '<button type="button" class="btn-primary" data-action="retry-details">' + icon('refresh') + '<span>تلاش دوباره</span></button>' +
    '</div>';
  }

  function upcomingPreviewHTML(match, league) {
    const tz = localTimeZoneLabel();
    return '<div class="md-section md-prematch">' +
      '<div class="md-section__head"><div><h3>' + icon('clock') + 'پیش‌نمایش دیدار</h3><p class="md-section__lead">این بازی هنوز آغاز نشده است؛ به‌محض سوت شروع، آمار زنده، رویدادها و زمین تعاملی در همین پنجره نمایش داده می‌شوند.</p></div><span class="md-section__kicker">شروع نشده</span></div>' +
      '<div class="prematch-grid">' +
        '<div class="prematch-card"><span class="prematch-card__role">میزبان</span>' + crestHTML(match.home, 'crest--lg') + '<strong dir="ltr">' + esc(match.home.name) + '</strong><small>' + esc(league.nameFa) + '</small></div>' +
        '<div class="prematch-card prematch-card--time"><span class="prematch-card__role">شروع بازی</span><span class="prematch-card__clock">' + icon('clock') + '<strong>' + esc(formatTime(match.kickoff)) + '</strong></span><span class="md-countdown" data-countdown>' + esc(countdownText(match.kickoff)) + '</span><small>' + esc(formatWeekdayDate(match.kickoff)) + (tz ? ' · ' + esc(tz) : '') + '</small></div>' +
        '<div class="prematch-card"><span class="prematch-card__role">مهمان</span>' + crestHTML(match.away, 'crest--lg') + '<strong dir="ltr">' + esc(match.away.name) + '</strong><small>' + esc(league.nameFa) + '</small></div>' +
      '</div>' +
      '<div class="md-note">' + icon('info') + '<span>زمان شروع بر اساس منطقه زمانی دستگاه شما محاسبه و نمایش داده می‌شود' + (match.venue ? ' · ورزشگاه: ' + esc(match.venue) : '') + '.</span></div>' +
    '</div>';
  }

  /* ---------- Stats ---------- */
  function statsSectionHTML(match, detail) {
    const stats = detail.stats;
    const note = detail.statsApprox
      ? '<span class="md-section__kicker">آمار تقریبی از رویدادها</span>'
      : (detail.source === 'api' ? '<span class="md-section__kicker md-section__kicker--live">داده API</span>' : '<span class="md-section__kicker">داده نمایشی</span>');
    if (!stats) {
      return '<div class="md-section md-stats"><div class="md-section__head"><h3>' + icon('trophy') + 'آمار بازی</h3>' + note + '</div><div class="section-empty"><span>آمار کلی این بازی از سرویس داده دریافت نشد.</span></div></div>';
    }
    const rows = [
      { key: 'possession', label: 'مالکیت توپ (٪)' },
      { key: 'shots', label: 'شوت' },
      { key: 'shotsOnTarget', label: 'شوت در چارچوب' },
      { key: 'corners', label: 'کرنر' },
      { key: 'fouls', label: 'خطا' },
      { key: 'yellowCards', label: 'کارت زرد' },
      { key: 'redCards', label: 'کارت قرمز' }
    ];
    const rowsHTML = rows.map(function (row) {
      const pair = stats[row.key] || { home: 0, away: 0 };
      const h = Number(pair.home) || 0, a = Number(pair.away) || 0, total = h + a;
      const hp = total > 0 ? Math.round((h / total) * 100) : 0;
      const ap = total > 0 ? 100 - hp : 0;
      return '<div class="stat-row">' +
        '<span class="stat-row__val stat-row__val--home">' + fa(h) + '</span>' +
        '<div class="stat-row__mid">' +
          '<div class="stat-row__labels"><span class="stat-row__label">' + esc(row.label) + '</span>' + (total > 0 ? '<span class="stat-row__sub">' + fa(hp) + '٪ در برابر ' + fa(ap) + '٪</span>' : '') + '</div>' +
          '<div class="stat-bar' + (total === 0 ? ' is-empty' : '') + '" role="img" aria-label="' + esc(row.label + ': میزبان ' + h + '، مهمان ' + a) + '">' +
            '<span class="stat-bar__home" style="width:' + hp + '%"></span><span class="stat-bar__away" style="width:' + ap + '%"></span>' +
          '</div>' +
        '</div>' +
        '<span class="stat-row__val stat-row__val--away">' + fa(a) + '</span>' +
      '</div>';
    }).join('');
    return '<div class="md-section md-stats" style="--lc:' + esc(getLeague(match.leagueId).color) + ';--lc2:' + esc(getLeague(match.leagueId).color2) + '">' +
      '<div class="md-section__head"><h3>' + icon('trophy') + 'آمار بازی</h3>' + note + '</div>' +
      '<div class="stats-teams" dir="ltr">' +
        '<span class="stats-teams__side">' + crestHTML(match.home, 'crest--xs') + '<span dir="ltr">' + esc(match.home.name) + '</span></span>' +
        '<span class="stats-teams__mid">مقایسه آماری</span>' +
        '<span class="stats-teams__side stats-teams__side--away"><span dir="ltr">' + esc(match.away.name) + '</span>' + crestHTML(match.away, 'crest--xs') + '</span>' +
      '</div>' +
      rowsHTML +
    '</div>';
  }

  /* ---------- Timeline ---------- */
  function eventMinuteText(ev) {
    return fa(ev.minute) + (ev.extra ? '+' + fa(ev.extra) : '') + "'";
  }

  function timelineEventHTML(ev, match) {
    const team = ev.side === 'home' ? match.home : match.away;
    const teamColor = primaryColor(team);
    const minute = eventMinuteText(ev);
    const teamChip = '<span class="event-team"><i style="--tc:' + teamColor + '" aria-hidden="true"></i><span dir="ltr">' + esc(team.short) + '</span></span>';
    let iconHTML = '', main = '', metaParts = [], tag = '';

    if (ev.type === 'goal') {
      iconHTML = icon('ball');
      main = '<strong dir="ltr">' + esc(ev.player) + '</strong>';
      if (ev.assist) metaParts.push('<span>پاس گل: <span dir="ltr">' + esc(ev.assist) + '</span></span>');
      if (ev.detail === 'penalty') tag = 'گل از روی نقطه پنالتی';
      else if (ev.detail === 'own_goal') tag = 'گل به خودی';
      else if (ev.detail === 'header') tag = 'گل با ضربه سر';
      else if (ev.detail === 'free_kick') tag = 'گل از ضربه آزاد';
      else tag = 'گل';
    } else if (ev.type === 'yellow' || ev.type === 'red') {
      iconHTML = '<span class="event-card event-card--' + (ev.type === 'red' ? 'red' : 'yellow') + '" aria-hidden="true"></span>';
      main = '<strong dir="ltr">' + esc(ev.player) + '</strong>';
      tag = ev.type === 'red' ? (ev.detail === 'second_yellow' ? 'اخراج با کارت زرد دوم' : 'کارت قرمز') : 'کارت زرد';
    } else if (ev.type === 'sub') {
      iconHTML = icon('swap');
      main = '<strong class="event-sub-in" dir="ltr">↑ ' + esc(ev.playerIn) + '</strong>';
      metaParts.push('<span class="event-sub-out" dir="ltr">↓ ' + esc(ev.playerOut) + '</span>');
      tag = 'تعویض';
    } else {
      return '';
    }

    const scorePill = (ev.type === 'goal' && Array.isArray(ev.scoreAfter))
      ? '<span class="timeline-event__score" dir="ltr" title="نتیجه پس از این گل">' + fa(ev.scoreAfter[0]) + ' : ' + fa(ev.scoreAfter[1]) + '</span>'
      : '';

    return '<li class="timeline-event timeline-event--' + esc(ev.type) + ' timeline-event--' + esc(ev.side || 'home') + '" style="--tc:' + teamColor + '">' +
      '<span class="timeline-event__minute" dir="ltr">' + minute + '</span>' +
      '<span class="timeline-event__icon">' + iconHTML + '</span>' +
      '<div class="timeline-event__body">' +
        '<div class="timeline-event__head">' + main + '<span class="event-tag event-tag--' + esc(ev.type) + '">' + esc(tag) + '</span></div>' +
        '<div class="timeline-event__meta">' + teamChip + (metaParts.length ? '<span class="pick-dot">·</span>' + metaParts.join('<span class="pick-dot">·</span>') : '') + '</div>' +
      '</div>' + scorePill +
    '</li>';
  }

  function timelineSectionHTML(match, detail) {
    const events = Array.isArray(detail.events) ? detail.events : [];
    return '<div class="md-section md-timeline">' +
      '<div class="md-section__head"><div><h3>' + icon('clock') + 'رویدادنگار بازی</h3><p class="md-section__lead">گل‌ها، کارت‌ها و تعویض‌ها به ترتیب دقیقه</p></div><span class="md-section__count">' + fa(events.length) + ' رویداد</span></div>' +
      (events.length
        ? '<ol class="timeline">' + events.map(function (ev) { return timelineEventHTML(ev, match); }).join('') + '</ol>'
        : '<div class="timeline-empty">' + icon('info') + '<span>هنوز رویداد قابل‌توجهی ثبت نشده است؛ به‌محض ثبت اولین گل یا کارت، همین‌جا نمایش داده می‌شود.</span></div>') +
    '</div>';
  }

  /* ==========================================================================
     Interactive mini-pitch — shots & corners
     ========================================================================== */
  const PITCH_BOX = { x: 16, y: 18, w: 568, h: 364, cx: 300, cy: 200, goalTop: 180.4, goalBottom: 219.6 };
  const DELIVERY_FA = { inswinger: 'پیچ به داخل', outswinger: 'پیچ به بیرون' };
  const SHOT_NOTE_FA = { penalty: 'ضربه پنالتی', woodwork: 'برخورد به تیرک' };

  function faXg(value) {
    const n = Number(value);
    if (!isFinite(n)) return '—';
    return fa(n.toFixed(2)).replace('.', '٫');
  }
  function mapPitchPoint(x, y, side) {
    const nx = side === 'away' ? 100 - Number(x) : Number(x);
    return {
      x: PITCH_BOX.x + (clamp(nx, 0, 100) / 100) * PITCH_BOX.w,
      y: PITCH_BOX.y + (clamp(Number(y), 0, 100) / 100) * PITCH_BOX.h
    };
  }
  function attackGoalPoint(side, yNorm) {
    return {
      x: side === 'home' ? PITCH_BOX.x + PITCH_BOX.w + 1 : PITCH_BOX.x - 1,
      y: clamp(PITCH_BOX.cy + (Number(yNorm) - 50) * 0.52, PITCH_BOX.goalTop + 4, PITCH_BOX.goalBottom - 4)
    };
  }

  function pitchMarkingsSVG() {
    const x = PITCH_BOX.x, y = PITCH_BOX.y, w = PITCH_BOX.w, h = PITCH_BOX.h;
    const cx = PITCH_BOX.cx, cy = PITCH_BOX.cy, rx = x + w, ry = y + h;
    const boxW = 89, boxH = 216, sixW = 30, sixH = 97.6, goalW = 39.2, penSpot = 59.5, arcR = 49.5, arcDy = 39.4, cornerR = 9;
    const goalTop = cy - goalW / 2, goalBottom = cy + goalW / 2;
    const netLines = [];
    for (let i = 1; i <= 2; i++) {
      const gx1 = rx + (10 / 3) * i, gx2 = x + 12 - (12 / 3) * i;
      netLines.push('<path d="M' + gx1.toFixed(1) + ' ' + goalTop + 'v' + goalW + 'M' + gx2.toFixed(1) + ' ' + goalTop + 'v' + goalW + '"/>');
    }
    for (let j = 1; j <= 3; j++) {
      const gy = goalTop + (goalW / 4) * j;
      netLines.push('<path d="M' + rx + ' ' + gy.toFixed(1) + 'h10M' + x + ' ' + gy.toFixed(1) + 'h12"/>');
    }
    return [
      '<g class="pitch-lines" fill="none" stroke="rgba(230,240,255,.56)" stroke-width="1.5" stroke-linejoin="round">',
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '"/>',
      '<path d="M' + cx + ' ' + y + 'V' + ry + '"/>',
      '<circle cx="' + cx + '" cy="' + cy + '" r="49.5"/>',
      '<circle cx="' + cx + '" cy="' + cy + '" r="2.2" fill="rgba(230,240,255,.7)" stroke="none"/>',
      '<rect x="' + (rx - boxW) + '" y="' + (cy - boxH / 2) + '" width="' + boxW + '" height="' + boxH + '"/>',
      '<rect x="' + x + '" y="' + (cy - boxH / 2) + '" width="' + boxW + '" height="' + boxH + '"/>',
      '<rect x="' + (rx - sixW) + '" y="' + (cy - sixH / 2) + '" width="' + sixW + '" height="' + sixH + '"/>',
      '<rect x="' + x + '" y="' + (cy - sixH / 2) + '" width="' + sixW + '" height="' + sixH + '"/>',
      '<circle cx="' + (rx - penSpot) + '" cy="' + cy + '" r="2" fill="rgba(230,240,255,.7)" stroke="none"/>',
      '<circle cx="' + (x + penSpot) + '" cy="' + cy + '" r="2" fill="rgba(230,240,255,.7)" stroke="none"/>',
      '<path d="M' + (rx - boxW) + ' ' + (cy - arcDy) + 'A' + arcR + ' ' + arcR + ' 0 0 0 ' + (rx - boxW) + ' ' + (cy + arcDy) + '"/>',
      '<path d="M' + (x + boxW) + ' ' + (cy - arcDy) + 'A' + arcR + ' ' + arcR + ' 0 0 1 ' + (x + boxW) + ' ' + (cy + arcDy) + '"/>',
      '<path d="M' + x + ' ' + (y + cornerR) + 'A' + cornerR + ' ' + cornerR + ' 0 0 0 ' + (x + cornerR) + ' ' + y + '"/>',
      '<path d="M' + (rx - cornerR) + ' ' + y + 'A' + cornerR + ' ' + cornerR + ' 0 0 0 ' + rx + ' ' + (y + cornerR) + '"/>',
      '<path d="M' + x + ' ' + (ry - cornerR) + 'A' + cornerR + ' ' + cornerR + ' 0 0 1 ' + (x + cornerR) + ' ' + ry + '"/>',
      '<path d="M' + rx + ' ' + (ry - cornerR) + 'A' + cornerR + ' ' + cornerR + ' 0 0 0 ' + (rx - cornerR) + ' ' + ry + '"/>',
      '<rect x="' + rx + '" y="' + goalTop + '" width="10" height="' + goalW + '" stroke-width="1.8"/>',
      '<rect x="' + (x - 12) + '" y="' + goalTop + '" width="12" height="' + goalW + '" stroke-width="1.8"/>',
      '<g stroke-width=".7" opacity=".6">' + netLines.join('') + '</g>',
      '</g>'
    ].join('');
  }

  function arrowMarkerDefs() {
    const shot = Object.keys(SHOT_OUTCOMES).map(function (key) {
      return '<marker id="pt-arrow-' + key + '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L8 4 0 8z" fill="' + SHOT_OUTCOMES[key].color + '"/></marker>';
    }).join('');
    const corner = Object.keys(CORNER_RESULTS).map(function (key) {
      return '<marker id="pt-carrow-' + key + '" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="8" markerHeight="8" markerUnits="userSpaceOnUse" orient="auto"><path d="M0 0L7 3.5 1.5 7 2.8 3.5z" fill="' + CORNER_RESULTS[key].color + '"/></marker>';
    }).join('');
    return shot + corner;
  }

  function pitchPitchBaseSVG() {
    const x = PITCH_BOX.x, y = PITCH_BOX.y, w = PITCH_BOX.w, h = PITCH_BOX.h;
    const stripes = [];
    const bands = 10, bandW = w / bands;
    for (let i = 0; i < bands; i++) {
      if (i % 2 === 0) stripes.push('<rect x="' + (x + i * bandW).toFixed(1) + '" y="' + y + '" width="' + bandW.toFixed(1) + '" height="' + h + '" fill="rgba(255,255,255,.045)"/>');
    }
    return '<defs>' +
      '<linearGradient id="ptTurf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#113640"/><stop offset=".5" stop-color="#0f2a37"/><stop offset="1" stop-color="#0a1c2b"/></linearGradient>' +
      '<radialGradient id="ptLight" cx=".5" cy=".42" r=".68"><stop offset="0" stop-color="rgba(120,230,190,.16)"/><stop offset="1" stop-color="rgba(120,230,190,0)"/></radialGradient>' +
      '<clipPath id="ptClip"><rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3"/></clipPath>' +
      arrowMarkerDefs() +
      '</defs>' +
      '<rect x="0" y="0" width="600" height="400" rx="18" fill="#081522"/>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3" fill="url(#ptTurf)"/>' +
      '<g clip-path="url(#ptClip)">' + stripes.join('') + '</g>' +
      '<rect x="' + x + '" y="' + y + '" width="' + w + '" height="' + h + '" rx="3" fill="url(#ptLight)"/>' +
      pitchMarkingsSVG();
  }

  function pitchShotsSVG(shots, modal) {
    const selectedId = modal.selected && modal.selected.type === 'shot' ? modal.selected.id : null;
    return shots.map(function (shot) {
      if (!isFinite(Number(shot.x)) || !isFinite(Number(shot.y))) return '';
      const info = shotInfo(shot.outcome);
      const team = shot.side === 'home' ? modal.match.home : modal.match.away;
      const point = mapPitchPoint(shot.x, shot.y, shot.side);
      const goal = attackGoalPoint(shot.side, shot.y);
      const dx = goal.x - point.x, dy = goal.y - point.y;
      const len = Math.hypot(dx, dy) || 1;
      const ux = dx / len, uy = dy / len;
      const selected = shot.id === selectedId;
      const r = selected ? 10.5 : 7.6;
      const sx = point.x + ux * (r + 4), sy = point.y + uy * (r + 4);
      const ex = goal.x - ux * 4, ey = goal.y - uy * 4;
      const dash = shot.note === 'penalty' ? ' stroke-dasharray="4 4"' : '';
      const title = 'شوت ' + fa(shot.index) + ' — ' + (shot.player || '') + ' (' + team.name + ') — دقیقه ' + fa(shot.minute) + ' — ' + info.label;
      return '<g class="pitch-shot' + (selected ? ' is-selected' : '') + '" data-action="pick-pitch" data-type="shot" data-id="' + esc(shot.id) + '" style="color:' + info.color + '">' +
        '<title>' + esc(title) + '</title>' +
        '<line class="pitch-arrow pitch-arrow--shot' + (selected ? ' is-selected' : '') + '" x1="' + sx.toFixed(1) + '" y1="' + sy.toFixed(1) + '" x2="' + ex.toFixed(1) + '" y2="' + ey.toFixed(1) + '" stroke="' + info.color + '" stroke-width="' + (selected ? 3 : 1.7) + '" stroke-linecap="round" opacity="' + (selected ? '.96' : '.62') + '"' + dash + ' marker-end="url(#pt-arrow-' + info.key + ')"/>' +
        (selected ? '<circle class="pitch-ring" cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="19" fill="none" stroke="' + info.color + '" stroke-width="1.3" opacity=".55"/>' : '') +
        '<circle class="pitch-marker' + (selected ? ' is-selected' : '') + '" cx="' + point.x.toFixed(1) + '" cy="' + point.y.toFixed(1) + '" r="' + r + '" fill="' + info.color + '" stroke="#07131f" stroke-width="2.2"/>' +
        '<text x="' + point.x.toFixed(1) + '" y="' + (point.y + (selected ? 4 : 3.2)).toFixed(1) + '" text-anchor="middle" font-family="Vazirmatn, Tahoma, sans-serif" font-size="' + (selected ? 11 : 9.2) + '" font-weight="800" fill="#06131f">' + fa(shot.index) + '</text>' +
      '</g>';
    }).join('');
  }

  function pitchCornersSVG(corners, modal) {
    const selectedId = modal.selected && modal.selected.type === 'corner' ? modal.selected.id : null;
    const occurrences = {};
    const x = PITCH_BOX.x, y = PITCH_BOX.y, w = PITCH_BOX.w, h = PITCH_BOX.h;

    return corners.map(function (corner) {
      if (!isFinite(Number(corner.targetX)) || !isFinite(Number(corner.targetY))) return '';
      const info = cornerInfo(corner.result);
      const team = corner.side === 'home' ? modal.match.home : modal.match.away;
      const flip = corner.side === 'away';
      const fromTop = Number(corner.y) < 50;
      const key = corner.side + '|' + (fromTop ? 'top' : 'bottom');
      const hit = occurrences[key] || 0;
      occurrences[key] = hit + 1;

      const cornerX = flip ? x : x + w;
      const cornerY = fromTop ? y : y + h;
      const inwardX = flip ? 1 : -1, inwardY = fromTop ? 1 : -1;
      const off = hit * 15;
      const bubble = { x: cornerX + inwardX * (16 + off), y: cornerY + inwardY * (16 + off * 0.55) };
      const target = mapPitchPoint(corner.targetX, corner.targetY, corner.side);
      const mid = { x: (bubble.x + target.x) / 2, y: (bubble.y + target.y) / 2 };
      const dx = target.x - bubble.x, dy = target.y - bubble.y;
      const len = Math.hypot(dx, dy) || 1;
      let px = -dy / len, py = dx / len;
      const goalCenter = { x: flip ? x : x + w, y: PITCH_BOX.cy };
      if (px * (goalCenter.x - mid.x) + py * (goalCenter.y - mid.y) < 0) { px = -px; py = -py; }
      const bend = (corner.delivery === 'outswinger' ? -1 : 1) * (27 + Math.min(hit, 2) * 3.5);
      const ctrl = { x: clamp(mid.x + px * bend, 12, 588), y: clamp(mid.y + py * bend, 12, 388) };
      const selected = corner.id === selectedId;
      const r = selected ? 10.5 : 7.6;

      const flagPoleEnd = { x: cornerX, y: cornerY + inwardY * 17 };
      const f1 = { x: cornerX, y: cornerY + inwardY * 3.2 };
      const f2 = { x: cornerX + inwardX * 12, y: cornerY + inwardY * 8.2 };
      const f3 = { x: cornerX, y: cornerY + inwardY * 13.2 };

      const title = 'کرنر ' + fa(corner.index) + ' — ' + (corner.player || '') + ' (' + team.name + ') — دقیقه ' + fa(corner.minute) + ' — ' + info.label + ' — ' + (DELIVERY_FA[corner.delivery] || '');
      return '<g class="pitch-corner' + (selected ? ' is-selected' : '') + '" data-action="pick-pitch" data-type="corner" data-id="' + esc(corner.id) + '" style="color:' + info.color + '">' +
        '<title>' + esc(title) + '</title>' +
        '<line x1="' + cornerX + '" y1="' + cornerY + '" x2="' + flagPoleEnd.x + '" y2="' + flagPoleEnd.y.toFixed(1) + '" stroke="' + info.color + '" stroke-width="1.8" stroke-linecap="round" opacity=".9"/>' +
        '<polygon points="' + f1.x + ',' + f1.y.toFixed(1) + ' ' + f2.x.toFixed(1) + ',' + f2.y.toFixed(1) + ' ' + f3.x + ',' + f3.y.toFixed(1) + '" fill="' + info.color + '" stroke="rgba(6,19,31,.65)" stroke-width=".8" stroke-linejoin="round"/>' +
        '<path class="pitch-arrow pitch-arrow--corner' + (selected ? ' is-selected' : '') + '" d="M' + bubble.x.toFixed(1) + ' ' + bubble.y.toFixed(1) + ' Q' + ctrl.x.toFixed(1) + ' ' + ctrl.y.toFixed(1) + ' ' + target.x.toFixed(1) + ' ' + target.y.toFixed(1) + '" fill="none" stroke="' + info.color + '" stroke-width="' + (selected ? 3 : 1.8) + '" stroke-linecap="round" opacity="' + (selected ? '.98' : '.68') + '"' + (corner.delivery === 'outswinger' ? ' stroke-dasharray="6 4"' : '') + ' marker-end="url(#pt-carrow-' + info.key + ')"/>' +
        (selected ? '<circle class="pitch-ring" cx="' + bubble.x.toFixed(1) + '" cy="' + bubble.y.toFixed(1) + '" r="19" fill="none" stroke="' + info.color + '" stroke-width="1.3" opacity=".55"/>' : '') +
        '<circle cx="' + target.x.toFixed(1) + '" cy="' + target.y.toFixed(1) + '" r="5" fill="rgba(6,19,31,.6)" stroke="' + info.color + '" stroke-width="1.9"/>' +
        '<circle cx="' + target.x.toFixed(1) + '" cy="' + target.y.toFixed(1) + '" r="1.7" fill="' + info.color + '"/>' +
        '<circle class="pitch-marker' + (selected ? ' is-selected' : '') + '" cx="' + bubble.x.toFixed(1) + '" cy="' + bubble.y.toFixed(1) + '" r="' + r + '" fill="' + info.color + '" stroke="#07131f" stroke-width="2.2"/>' +
        '<text x="' + bubble.x.toFixed(1) + '" y="' + (bubble.y + (selected ? 4 : 3.2)).toFixed(1) + '" text-anchor="middle" font-family="Vazirmatn, Tahoma, sans-serif" font-size="' + (selected ? 11 : 9.2) + '" font-weight="800" fill="#06131f">' + fa(corner.index) + '</text>' +
      '</g>';
    }).join('');
  }

  function pitchSvgHTML(match, modal, tab) {
    const active = pickArray(modal.detail, tab);
    const items = tab === 'corners' ? pitchCornersSVG(active, modal) : pitchShotsSVG(active, modal);
    const label = tab === 'corners'
      ? 'زمین بازی — موقعیت کرنرها و مسیر ارسال برای ' + match.home.name + ' و ' + match.away.name
      : 'زمین بازی — موقعیت شوت‌ها و مسیر ضربه برای ' + match.home.name + ' و ' + match.away.name;
    return '<svg class="pitch-svg" viewBox="0 0 600 400" role="img" aria-label="' + esc(label) + '" preserveAspectRatio="xMidYMid meet">' +
      pitchPitchBaseSVG() + items + '</svg>';
  }

  function pitchTeamsHTML(match) {
    return '<div class="pitch-teams" dir="ltr">' +
      '<span class="pitch-teams__side" style="--tc:' + primaryColor(match.home) + '"><i aria-hidden="true"></i><span dir="ltr">' + esc(match.home.name) + '</span><small>حمله به راست →</small></span>' +
      '<span class="pitch-teams__mid">نقشه تعاملی زمین</span>' +
      '<span class="pitch-teams__side pitch-teams__side--away" style="--tc:' + primaryColor(match.away) + '"><i aria-hidden="true"></i><span dir="ltr">' + esc(match.away.name) + '</span><small>← حمله به چپ</small></span>' +
    '</div>';
  }

  function pitchLegendHTML(tab) {
    const entries = tab === 'corners'
      ? Object.keys(CORNER_RESULTS).map(function (k) { return { color: CORNER_RESULTS[k].color, label: CORNER_RESULTS[k].label }; })
      : Object.keys(SHOT_OUTCOMES).map(function (k) { return { color: SHOT_OUTCOMES[k].color, label: SHOT_OUTCOMES[k].label }; });
    return '<div class="pitch-legend" aria-label="راهنمای رنگ‌ها"><span class="pitch-legend__title">راهنما:</span>' +
      entries.map(function (e) { return '<span class="pitch-legend__item"><i style="--dot:' + e.color + '" aria-hidden="true"></i>' + e.label + '</span>'; }).join('') +
    '</div>';
  }

  function pitchFocusHTML(match, selected) {
    if (!selected) return '';
    const item = selected.item;
    const team = item.side === 'home' ? match.home : match.away;
    let badge = '', info = '', meta = [];
    if (selected.type === 'shot') {
      const out = shotInfo(item.outcome);
      badge = 'شوت ' + fa(item.index);
      info = out.label;
      meta.push('دقیقه ' + fa(item.minute) + '′');
      if (item.xg != null && isFinite(Number(item.xg))) meta.push('xG ' + faXg(item.xg));
      if (item.note && SHOT_NOTE_FA[item.note]) meta.push(SHOT_NOTE_FA[item.note]);
    } else {
      const out = cornerInfo(item.result);
      badge = 'کرنر ' + fa(item.index);
      info = out.label;
      meta.push('دقیقه ' + fa(item.minute) + '′');
      meta.push(DELIVERY_FA[item.delivery] || 'ارسال از کنار');
    }
    const color = selected.type === 'shot' ? shotInfo(item.outcome).color : cornerInfo(item.result).color;
    return '<div class="pitch-focus" style="--out:' + color + '">' +
      '<span class="pitch-focus__badge">' + badge + '</span>' +
      '<div class="pitch-focus__who">' + crestHTML(team, 'crest--xs') +
        '<div><strong dir="ltr">' + esc(item.player || 'بازیکن') + '</strong><small><span dir="ltr">' + esc(team.name) + '</span></small></div>' +
      '</div>' +
      '<div class="pitch-focus__stats"><span class="pitch-chip pitch-chip--out">' + esc(info) + '</span>' +
        meta.map(function (m) { return '<span class="pitch-chip">' + esc(m) + '</span>'; }).join('') +
      '</div>' +
    '</div>';
  }

  function pitchTabButtonHTML(tab, iconName, label, count, active) {
    return '<button type="button" class="pitch-tab' + (active ? ' is-active' : '') + '" role="tab" aria-selected="' + (active ? 'true' : 'false') + '" data-action="pitch-tab" data-tab="' + tab + '"' + (count ? '' : ' disabled') + '>' +
      icon(iconName) + '<span>' + label + '</span><b>' + fa(count) + '</b></button>';
  }

  function normalizeModalSelection(modal) {
    if (!modal || !modal.detail) return null;
    const shots = Array.isArray(modal.detail.shots) ? modal.detail.shots : [];
    const corners = Array.isArray(modal.detail.corners) ? modal.detail.corners : [];
    if (modal.pickTab === 'corners' && !corners.length && shots.length) modal.pickTab = 'shots';
    if (modal.pickTab !== 'corners' && !shots.length && corners.length) modal.pickTab = 'corners';
    const tab = modal.pickTab === 'corners' ? 'corners' : 'shots';
    const arr = tab === 'corners' ? corners : shots;
    const type = pickType(tab);
    if (arr.length && (!modal.selected || modal.selected.type !== type || !arr.some(function (e) { return e.id === modal.selected.id; }))) {
      const first = tab === 'shots' ? (arr.find(function (s) { return s.outcome === 'goal'; }) || arr[0]) : arr[0];
      modal.selected = { type: type, id: first.id };
    }
    if (!arr.length) modal.selected = null;
    return tab;
  }

  function pitchDeckHTML(modal) {
    const detail = modal.detail, match = modal.match;
    const shots = Array.isArray(detail.shots) ? detail.shots : [];
    const corners = Array.isArray(detail.corners) ? detail.corners : [];
    const tab = normalizeModalSelection(modal);
    const activeArr = pickArray(detail, tab);
    const tabsHTML = '<div class="pitch-tabs" role="tablist" aria-label="انتخاب نوع موقعیت">' +
      pitchTabButtonHTML('shots', 'target', 'شوت‌ها', shots.length, tab === 'shots' && !!activeArr.length) +
      pitchTabButtonHTML('corners', 'flag', 'کرنرها', corners.length, tab === 'corners' && !!activeArr.length) +
    '</div>';

    if (!activeArr.length) {
      const otherTab = tab === 'shots' ? 'corners' : 'shots';
      const otherCount = pickArray(detail, otherTab).length;
      const title = shots.length || corners.length ? 'در این بخش موقعیتی ثبت نشده' : 'موقعیتی برای نقشه‌کشی ثبت نشده است';
      const text = shots.length || corners.length
        ? 'برای دیدن موقعیت‌های ثبت‌شده، تب ' + (otherTab === 'corners' ? 'کرنرها' : 'شوت‌ها') + ' را انتخاب کنید.'
        : 'هنوز شوت یا کرنر قابل‌نمایشی برای این بازی در داده‌ها وجود ندارد.';
      return tabsHTML + '<div class="pitch-empty">' + icon('target') + '<h4>' + title + '</h4><p>' + text + '</p>' +
        (otherCount ? '<button type="button" class="btn-ghost" data-action="pitch-tab" data-tab="' + otherTab + '">' + (otherTab === 'corners' ? 'نمایش کرنرها' : 'نمایش شوت‌ها') + '</button>' : '') +
      '</div>';
    }

    const selected = getSelected(modal);
    const sideLabel = tab === 'corners' ? 'فهرست کرنرها' : 'فهرست شوت‌ها';
    const items = activeArr.map(function (entry) {
      const team = entry.side === 'home' ? match.home : match.away;
      const isCorner = tab === 'corners';
      const out = isCorner ? cornerInfo(entry.result) : shotInfo(entry.outcome);
      const isSelected = !!(modal.selected && modal.selected.id === entry.id);
      const metaBits = ['دقیقه ' + fa(entry.minute) + '′'];
      if (isCorner) metaBits.push(DELIVERY_FA[entry.delivery] || '');
      else if (entry.xg != null && isFinite(Number(entry.xg))) metaBits.push('xG ' + faXg(entry.xg));
      if (!isCorner && entry.note && SHOT_NOTE_FA[entry.note]) metaBits.push(SHOT_NOTE_FA[entry.note]);
      return '<button type="button" class="pitch-item' + (isSelected ? ' is-selected' : '') + '" role="option" aria-selected="' + (isSelected ? 'true' : 'false') + '" data-action="pick-pitch" data-type="' + (isCorner ? 'corner' : 'shot') + '" data-id="' + esc(entry.id) + '" style="--out:' + out.color + '">' +
        '<span class="pitch-item__num" aria-hidden="true">' + fa(entry.index) + '</span>' +
        crestHTML(team, 'crest--xs') +
        '<span class="pitch-item__main"><strong dir="ltr">' + esc(entry.player || 'بازیکن') + '</strong>' +
          '<small><span dir="ltr">' + esc(team.short) + '</span> · ' + esc(metaBits.filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="pitch-item__tag">' + esc(out.label) + '</span>' +
      '</button>';
    }).join('');

    return tabsHTML +
      '<div class="pitch-deck__body">' +
        '<div class="pitch-stage">' +
          pitchTeamsHTML(match) +
          '<div class="pitch-frame">' + pitchSvgHTML(match, modal, tab) + '</div>' +
          pitchLegendHTML(tab) +
          pitchFocusHTML(match, selected) +
        '</div>' +
        '<div class="pitch-side">' +
          '<div class="pitch-list__head"><strong>' + sideLabel + '</strong><small>' + fa(activeArr.length) + ' موقعیت · برای برجسته‌سازی انتخاب کنید</small></div>' +
          '<div class="pitch-list" role="listbox" aria-label="' + sideLabel + '">' + items + '</div>' +
        '</div>' +
      '</div>';
  }

  function pitchSectionHTML(match, detail) {
    const modal = P.modal;
    if (!modal) return '';
    const shots = Array.isArray(detail.shots) ? detail.shots : [];
    const corners = Array.isArray(detail.corners) ? detail.corners : [];
    const approx = !!(detail.approxCoordinates || detail.shotsApprox || detail.cornersApprox ||
      shots.some(function (s) { return s.approx; }) || corners.some(function (c) { return c.approx; }));
    const notice = approx
      ? '<div class="pitch-notice pitch-notice--approx">' + icon('info') + '<span><strong>مختصات تقریبی/دمو:</strong> موقعیت شوت‌ها و کرنرها به‌صورت تقریبی بازسازی شده و مختصات رسمی و دقیق ردیابی نیست' + (detail.source === 'api' ? ' (داده‌های آماری از API گرفته شده‌اند).' : ' (داده نمایشی).') + '</span></div>'
      : '<div class="pitch-notice pitch-notice--exact">' + icon('target') + '<span><strong>مختصات ثبت‌شده:</strong> موقعیت‌ها از منبع داده ارسال شده‌اند.</span></div>';
    return '<div class="md-section md-pitch-sec">' +
      '<div class="md-section__head"><div><h3>' + icon('target') + 'نقشه تعاملی شوت‌ها و کرنرها</h3>' +
        '<p class="md-section__lead">روی هر شماره در زمین یا فهرست کنار آن کلیک کنید تا موقعیت، بازیکن و نتیجه دقیق آن برجسته شود.</p></div>' +
        '<span class="md-section__count">' + fa(shots.length + corners.length) + ' موقعیت</span></div>' +
      '<div class="pitch-deck" id="pitchDeck">' + pitchDeckHTML(modal) + '</div>' +
      notice +
    '</div>';
  }

  function refreshPitchDeck(focusSelector) {
    const modal = P.modal;
    if (!modal || !modal.detail) return;
    const deck = $('#pitchDeck');
    if (!deck) return;
    deck.innerHTML = pitchDeckHTML(modal);
    const target = focusSelector ? deck.querySelector(focusSelector) : null;
    if (target && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { target.focus(); }
    }
  }

  /* ==========================================================================
     Match modal controller
     ========================================================================== */
  function renderModalHero() {
    const modal = P.modal;
    if (!modal) return;
    const slot = $('#mdHeroSlot');
    if (!slot) return;
    slot.innerHTML = matchModalHeroHTML(modal.match, getLeague(modal.match.leagueId));
  }

  function modalBodyHTML(modal) {
    if (modal.loading) return modalLoadingHTML();
    if (modal.error) return modalErrorHTML(modal.error);
    const detail = modal.detail, match = modal.match;
    if (!detail) return modalErrorHTML('داده‌ای برای نمایش این بازی دریافت نشد.');
    if (match.status === 'upcoming') return upcomingPreviewHTML(match, getLeague(match.leagueId));
    return statsSectionHTML(match, detail) + timelineSectionHTML(match, detail) + pitchSectionHTML(match, detail);
  }

  function renderModalBody() {
    const modal = P.modal;
    if (!modal) return;
    const body = $('#mdBody');
    if (body) body.innerHTML = modalBodyHTML(modal);
  }

  function loadModalDetails() {
    const modal = P.modal;
    if (!modal) return;
    const req = ++P.modalReq;
    modal.loading = true;
    modal.error = null;
    const body = $('#mdBody');
    if (body) body.innerHTML = modalLoadingHTML();

    Promise.resolve()
      .then(function () { return FT.API.getMatchDetails(modal.match); })
      .then(function (detail) {
        if (!P.modal || P.modal !== modal || req !== P.modalReq) return;
        modal.detail = detail || null;
        modal.loading = false;
        modal.error = null;
        if (modal.detail) {
          const shots = Array.isArray(modal.detail.shots) ? modal.detail.shots : [];
          const corners = Array.isArray(modal.detail.corners) ? modal.detail.corners : [];
          modal.pickTab = shots.length ? 'shots' : (corners.length ? 'corners' : 'shots');
          initSelection(modal);
        }
        renderModalBody();
      })
      .catch(function (err) {
        if (!P.modal || P.modal !== modal || req !== P.modalReq) return;
        modal.loading = false;
        modal.detail = null;
        modal.error = 'دریافت جزئیات از سرویس داده ناموفق بود: ' + ((err && err.message) || 'خطای ناشناخته');
        renderModalBody();
      });
  }

  function openMatchModal(id, trigger) {
    const match = findMatchById(id);
    if (!match) return;
    const content = $('#matchModalContent');
    if (!content) return;

    P.lastFocus = trigger || document.activeElement;
    P.modal = { match: match, detail: null, loading: true, error: null, pickTab: 'shots', selected: null };
    P.modalReq++;

    content.innerHTML = '<div id="mdHeroSlot">' + matchModalHeroHTML(match, getLeague(match.leagueId)) + '</div>' +
      '<div id="mdBody" class="md-body">' + modalLoadingHTML() + '</div>';

    showOverlay('match');
    const panel = $('#matchModal .modal-panel');
    if (panel) {
      try { panel.focus({ preventScroll: true }); } catch (e) { panel.focus(); }
    }

    if (match.status === 'live' && FT.Audio && typeof FT.Audio.playClassical === 'function') {
      try { FT.Audio.playClassical(); } catch (e) { /* audio is optional */ }
    }

    if (match.status === 'upcoming') startCountdown(); else clearCountdown();
    loadModalDetails();
  }

  function closeMatchModal() {
    if (!P.modal) return;
    clearCountdown();
    P.modal = null;
    P.modalReq++;
    hideOverlay('match');
    const target = P.lastFocus;
    P.lastFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  /* Keep an open modal in sync with polling (score / minute / FT transitions). */
  function syncOpenMatch() {
    const modal = P.modal;
    if (!modal) return;
    const latest = findMatchById(modal.match.id);
    if (!latest) return;
    const old = modal.match;
    const oldScore = old.score ? old.score.home + '-' + old.score.away : 'none';
    const newScore = latest.score ? latest.score.home + '-' + latest.score.away : 'none';
    const scoreOrStatus = oldScore !== newScore || old.status !== latest.status || old.phase !== latest.phase;
    const minuteOnly = old.elapsed !== latest.elapsed;
    if (!scoreOrStatus && !minuteOnly) return;

    modal.match = latest;
    renderModalHero();
    if (latest.status !== 'upcoming') clearCountdown();
    else startCountdown();

    if (scoreOrStatus && latest.status !== 'upcoming') loadModalDetails();
  }

  /* ==========================================================================
     Pitch interactions
     ========================================================================== */
  function setPitchTab(tab) {
    const modal = P.modal;
    if (!modal || !modal.detail) return;
    const arr = pickArray(modal.detail, tab);
    if (!arr.length) return;
    modal.pickTab = tab;
    const first = tab === 'shots' ? (arr.find(function (s) { return s.outcome === 'goal'; }) || arr[0]) : arr[0];
    modal.selected = { type: pickType(tab), id: first.id };
    refreshPitchDeck('[data-action="pitch-tab"][data-tab="' + tab + '"]');
  }

  function pickPitchItem(type, id) {
    const modal = P.modal;
    if (!modal || !modal.detail || !id) return;
    const isCorner = type === 'corner';
    const tab = isCorner ? 'corners' : 'shots';
    if (!pickArray(modal.detail, tab).some(function (entry) { return entry.id === id; })) return;
    modal.pickTab = tab;
    modal.selected = { type: isCorner ? 'corner' : 'shot', id: id };
    const safeId = global.CSS && typeof global.CSS.escape === 'function' ? global.CSS.escape(id) : id;
    refreshPitchDeck('[data-action="pick-pitch"][data-id="' + safeId + '"]');
  }

  /* ==========================================================================
     Form-match modal (standings form badges)
     ========================================================================== */
  function scorerMinuteText(goal) {
    if (goal && goal.minuteText != null) return fa(goal.minuteText) + '′';
    const minute = goal && goal.minute != null ? goal.minute : 0;
    const extra = goal && goal.extra ? '+' + fa(goal.extra) : '';
    return fa(minute) + extra + '′';
  }

  function goalsListHTML(goals) {
    const list = Array.isArray(goals) ? goals : [];
    if (!list.length) return '<li class="fm-empty-line">گلی برای این تیم ثبت نشده است.</li>';
    return list.map(function (goal) {
      return '<li class="fm-goal-line">' +
        '<span class="fm-goal-ball" aria-hidden="true">' + icon('ball') + '</span>' +
        '<strong class="fm-goal-player" dir="ltr">' + esc(goal.player || 'بازیکن') + '</strong>' +
        '<span class="fm-goal-min" dir="ltr">' + scorerMinuteText(goal) + '</span>' +
      '</li>';
    }).join('');
  }

  function cardsListHTML(cards) {
    const yellow = (cards && Array.isArray(cards.yellow)) ? cards.yellow : [];
    const red = (cards && Array.isArray(cards.red)) ? cards.red : [];
    if (!yellow.length && !red.length) return '<p class="fm-empty-line">کارتی برای این تیم ثبت نشده است.</p>';
    const row = function (card, type) {
      return '<li class="fm-card-line">' +
        '<span class="fm-card-swatch fm-card-swatch--' + type + '" aria-hidden="true"></span>' +
        '<strong dir="ltr">' + esc(card.player || 'بازیکن') + '</strong>' +
        '<span class="fm-goal-min" dir="ltr">' + scorerMinuteText(card) + '</span>' +
      '</li>';
    };
    return '<ul class="fm-card-list">' +
      yellow.map(function (c) { return row(c, 'yellow'); }).join('') +
      red.map(function (c) { return row(c, 'red'); }).join('') +
    '</ul>';
  }

  function formDetailHTML(form, detail) {
    const team = form.row.team;
    const league = getLeague(form.leagueId);
    const opponent = (detail && detail.opponent) || { name: 'حریف', short: 'OPP', colors: ['#334155', '#e2e8f0', '#38bdf8'], style: 'shield' };
    const result = formResultInfo(detail.result);
    const teamRole = detail.isHome ? 'میزبان' : 'مهمان';
    const oppRole = detail.isHome ? 'مهمان' : 'میزبان';
    const scoreFor = Number(detail.scoreFor) || 0, scoreAgainst = Number(detail.scoreAgainst) || 0;
    const scorersFor = Array.isArray(detail.scorersFor) ? detail.scorersFor : [];
    const scorersAgainst = Array.isArray(detail.scorersAgainst) ? detail.scorersAgainst : [];

    return '<div class="fm-shell fm-shell--' + result.key + '" style="--lc:' + esc(league.color) + ';--lc2:' + esc(league.color2) + ';--lg:' + esc(league.glow) + '">' +
      '<div class="fm-result fm-result--' + result.key + '" dir="ltr">' +
        '<div class="fm-result__side">' +
          '<span class="fm-role">' + teamRole + '</span>' +
          crestHTML(team, 'crest--xl') +
          '<strong dir="ltr">' + esc(team.name) + '</strong>' +
          '<small>' + (detail.isHome ? 'در خانه' : 'در زمین حریف') + '</small>' +
        '</div>' +
        '<div class="fm-result__center">' +
          '<div class="fm-result__score"><span>' + fa(scoreFor) + '</span><i>:</i><span>' + fa(scoreAgainst) + '</span></div>' +
          '<span class="fm-result__pill">' + result.glyph + ' ' + result.label + '</span>' +
        '</div>' +
        '<div class="fm-result__side fm-result__side--opp">' +
          '<span class="fm-role">' + oppRole + '</span>' +
          crestHTML(opponent, 'crest--xl') +
          '<strong dir="ltr">' + esc(opponent.name) + '</strong>' +
          '<small>' + (detail.isHome ? 'حریف مهمان' : 'میزبان بازی') + '</small>' +
        '</div>' +
      '</div>' +

      '<div class="fm-meta">' +
        '<span>' + icon('calendar') + '<span>' + esc(formatKickoffLong(detail.date)) + '</span></span>' +
        (detail.venue ? '<span>' + icon('pin') + '<span dir="ltr">' + esc(detail.venue) + '</span></span>' : '') +
        (detail.round ? '<span>' + icon('flag') + '<span>' + esc(detail.round) + '</span></span>' : '') +
      '</div>' +

      (detail.summaryFa ? '<p class="fm-summary">' + icon('sparkle') + '<span>' + esc(detail.summaryFa) + '</span></p>' : '') +

      '<div class="fm-goals-grid">' +
        '<section class="fm-panel fm-panel--for">' +
          '<header class="fm-panel__head">' +
            '<span class="fm-panel__icon fm-panel__icon--for">' + icon('ball') + '</span>' +
            '<div><h4>گل‌های زده <span dir="ltr">' + esc(team.name) + '</span></h4><small>' + fa(scorersFor.length) + ' گل</small></div>' +
            crestHTML(team, 'crest--xs') +
          '</header>' +
          '<ul class="fm-goal-list">' + goalsListHTML(scorersFor) + '</ul>' +
        '</section>' +
        '<section class="fm-panel fm-panel--against">' +
          '<header class="fm-panel__head">' +
            '<span class="fm-panel__icon fm-panel__icon--against">' + icon('ball') + '</span>' +
            '<div><h4>گل‌های خورده <span dir="ltr">' + esc(team.short) + '</span></h4><small>' + fa(scorersAgainst.length) + ' گل</small></div>' +
            crestHTML(opponent, 'crest--xs') +
          '</header>' +
          '<ul class="fm-goal-list">' + goalsListHTML(scorersAgainst) + '</ul>' +
        '</section>' +
      '</div>' +

      '<div class="fm-cards-grid">' +
        '<section class="fm-panel fm-panel--cards">' +
          '<header class="fm-panel__head"><span class="fm-panel__icon fm-panel__icon--cards">' + icon('card') + '</span><div><h4>کارت‌های <span dir="ltr">' + esc(team.short) + '</span></h4><small>در این بازی</small></div></header>' +
          cardsListHTML(detail.cardsFor) +
        '</section>' +
        '<section class="fm-panel fm-panel--cards">' +
          '<header class="fm-panel__head"><span class="fm-panel__icon fm-panel__icon--cards">' + icon('card') + '</span><div><h4>کارت‌های <span dir="ltr">' + esc(opponent.short || 'حریف') + '</span></h4><small>در این بازی</small></div></header>' +
          cardsListHTML(detail.cardsAgainst) +
        '</section>' +
      '</div>' +

      '<div class="fm-foot">' +
        '<button type="button" class="btn-primary fm-back" data-action="close-form">' + icon('chevronLeft') + '<span>بازگشت به جدول</span></button>' +
        '<small>' + (detail.source === 'api' ? 'برای این بازی، رویدادها و گل‌ها از API-Football خوانده شده‌اند.' : 'این بازی از داده‌های دموی داخلی نمایش داده می‌شود؛ برای نمایش قابلیت‌هاست.') + '</small>' +
      '</div>' +
    '</div>';
  }

  function formModalHTML(form) {
    const league = getLeague(form.leagueId);
    const row = form.row;
    const formList = Array.isArray(row.form) ? row.form : [];
    const strip = formList.map(function (entry, i) {
      const info = formResultInfo(entry && entry.result);
      const cls = 'fm-strip__slot' + (i === form.index ? ' is-current' : '') + (i > form.index ? ' is-future' : '');
      return '<span class="' + cls + '" title="بازی ' + fa(i + 1) + ' از ' + fa(formList.length) + ' — ' + info.label + '">' +
        '<span class="form-badge form-badge--' + info.key + '" aria-hidden="true">' + info.glyph + '</span>' +
        '<small>بازی ' + fa(i + 1) + '</small>' +
      '</span>';
    }).join('');

    let body = '';
    if (form.loading) {
      body = '<div class="fm-loading" role="status" aria-live="polite">' +
        '<div class="fm-loading__top"><span class="spinner" aria-hidden="true"></span><div><strong>در حال تکمیل جزئیات بازی</strong><p>جزئیات این دیدار از میان بازی‌های اخیر تیم خوانده می‌شود…</p></div></div>' +
        '<div class="fm-loading__bars"><span class="skeleton"></span><span class="skeleton"></span><span class="skeleton"></span></div>' +
      '</div>';
    } else if (form.error) {
      body = '<div class="fm-error" role="alert">' +
        '<span class="md-error__icon" aria-hidden="true">!</span>' +
        '<h3>جزئیات این بازی در دسترس نیست</h3>' +
        '<p>' + esc(form.error) + '</p>' +
        '<button type="button" class="btn-primary" data-action="retry-form">' + icon('refresh') + '<span>تلاش دوباره</span></button>' +
      '</div>';
    } else if (form.detail) {
      body = formDetailHTML(form, form.detail);
    }

    return '<div class="fm-header" style="--lc:' + esc(league.color) + ';--lc2:' + esc(league.color2) + ';--lg:' + esc(league.glow) + '">' +
      '<div class="fm-header__league">' +
        '<span class="league-tag league-tag--lg">' + leagueMark(league) + '<span class="league-tag__copy"><strong>' + esc(league.nameFa) + '</strong><small><span dir="ltr">' + esc(league.nameEn) + '</span></small></span></span>' +
        '<span class="fm-header__badge">' + icon('sparkle') + 'فرم بازی</span>' +
      '</div>' +
      '<h2 id="formModalTitle">جزئیات بازی در فرم ۵ بازی آخر</h2>' +
      '<p class="fm-header__lead">بازی <b>شماره ' + fa(form.index + 1) + '</b> از ' + fa(formList.length) + ' بازی اخیر <strong dir="ltr">' + esc(row.team.name) + '</strong> — برای دیدن بازی‌های دیگر، نشان همان بازی را در جدول انتخاب کنید.</p>' +
      '<div class="fm-strip" dir="ltr" aria-label="فرم بازی‌های اخیر تیم">' + strip + '</div>' +
    '</div>' + body;
  }

  function renderFormModal() {
    const form = P.form;
    if (!form) return;
    const content = $('#formModalContent');
    if (content) content.innerHTML = formModalHTML(form);
  }

  function loadFormDetail() {
    const form = P.form;
    if (!form) return;
    const req = ++P.formReq;
    form.loading = true;
    form.error = null;
    renderFormModal();

    Promise.resolve()
      .then(function () { return FT.API.getFormDetail(form.entry); })
      .then(function (detail) {
        if (!P.form || P.form !== form || req !== P.formReq) return;
        form.detail = detail || null;
        form.loading = false;
        form.error = detail ? null : 'جزئیات این بازی در دسترس نیست.';
        renderFormModal();
      })
      .catch(function (err) {
        if (!P.form || P.form !== form || req !== P.formReq) return;
        form.loading = false;
        form.detail = null;
        form.error = ((err && err.message) || 'خطای ناشناخته در دریافت جزئیات بازی');
        renderFormModal();
      });
  }

  function openFormModal(trigger) {
    if (!trigger || !trigger.dataset) return;
    const teamId = trigger.dataset.team;
    const index = Number(trigger.dataset.index);
    const rows = (P.snapshot && P.snapshot.standings && P.snapshot.standings[P.standingsLeague]) || [];
    const row = rows.find(function (r) { return String(r.teamId) === String(teamId) || (r.team && String(r.team.id) === String(teamId)); });
    if (!row || !Array.isArray(row.form) || !row.form[index]) {
      toast('جزئیات این بازی در فرم تیم پیدا نشد.', 'error');
      return;
    }

    P.formLastFocus = trigger;
    P.form = { leagueId: P.standingsLeague, row: row, index: index, entry: row.form[index], loading: true, detail: null, error: null };
    P.formReq++;

    renderFormModal();
    showOverlay('form');
    const panel = $('#formModal .modal-panel');
    if (panel) {
      try { panel.focus({ preventScroll: true }); } catch (e) { panel.focus(); }
    }
    loadFormDetail();
  }

  function closeFormModal() {
    if (!P.form) return;
    P.form = null;
    P.formReq++;
    hideOverlay('form');
    const target = P.formLastFocus;
    P.formLastFocus = null;
    if (target && document.contains(target) && typeof target.focus === 'function') {
      try { target.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
    }
  }

  /* ==========================================================================
     Live SFX tracking (goal swell + full-time whistle)
     ========================================================================== */
  function detectSfx(prevSnap, nextSnap) {
    if (!prevSnap || !nextSnap || !FT.Audio) return;
    const prevMap = {};
    (prevSnap.today || []).concat(prevSnap.yesterday || []).forEach(function (m) { prevMap[m.id] = m; });
    let goal = false, fullTime = false;
    (nextSnap.today || []).forEach(function (next) {
      const prev = prevMap[next.id];
      if (!prev) return;
      const ps = prev.score || { home: 0, away: 0 };
      const ns = next.score || { home: 0, away: 0 };
      if (next.status === 'live' && next.score && (ns.home + ns.away) > (ps.home + ps.away)) goal = true;
      if (prev.status === 'live' && next.status === 'finished') fullTime = true;
    });
    if (goal) { try { FT.Audio.playGoal(); } catch (e) { /* ignore */ } }
    if (fullTime) {
      try {
        if (goal) setTimeout(function () { try { FT.Audio.playWhistle(); } catch (e) { /* ignore */ } }, 1700);
        else FT.Audio.playWhistle();
      } catch (e) { /* ignore */ }
    }
  }

  /* ==========================================================================
     Refresh + API state updates
     ========================================================================== */
  function handleRefreshClick() {
    const st = FT.API.getState();
    if (st.refreshing) { toast('به‌روزرسانی در حال انجام است؛ کمی صبر کنید…', 'info'); return; }
    const result = FT.API.refresh(true);
    Promise.resolve(result).then(function () {
      const now = FT.API.getState();
      if (now.error) toast('به‌روزرسانی کامل نشد؛ نمایش داده‌های قبلی ادامه دارد. ' + now.error, 'error');
      else {
        updateHeaderDate();
        toast(now.mode === 'live' ? 'داده‌های زنده با موفقیت به‌روزرسانی شد.' : 'داده‌های دمو دوباره ساخته و به‌روزرسانی شد.', 'success');
      }
    }).catch(function (err) {
      toast('خطا در به‌روزرسانی: ' + ((err && err.message) || 'نامشخص'), 'error');
    });
  }

  function handleApiUpdate(next) {
    if (!next) return;
    const prevState = P.apiState;
    const prevSnapshot = P.snapshot;
    P.apiState = next;

    updateHeaderStatus();
    updateLastUpdated();
    updateRefreshButton();
    updateHeaderDate();

    if (next.snapshot && next.snapshot !== prevSnapshot) {
      P.snapshot = next.snapshot;
      updateNavCounts();
      if (P.view === 'standings') renderStandingsView(); else renderMatchView();
      if (prevState && prevSnapshot && prevState.mode === 'live' && next.mode === 'live') {
        detectSfx(prevSnapshot, next.snapshot);
      }
      syncOpenMatch();
    }
  }

  /* ==========================================================================
     Event delegation (clicks, keyboard, focus trap)
     ========================================================================== */
  function handleDocumentClick(event) {
    const target = event.target && event.target.closest ? event.target : null;
    if (!target) return;

    if (target.closest('#matchModalClose')) { closeMatchModal(); return; }
    if (target.closest('#formModalClose')) { closeFormModal(); return; }

    const backdrop = target.closest('.modal-backdrop');
    if (backdrop && event.target === backdrop) {
      if (backdrop.id === 'matchModal') closeMatchModal();
      else if (backdrop.id === 'formModal') closeFormModal();
      return;
    }

    const navTab = target.closest('.nav-tab[data-view]');
    if (navTab) { switchView(navTab.dataset.view); return; }

    const leaguePill = target.closest('#leaguePills [data-league]');
    if (leaguePill) {
      if (P.leagueFilter !== leaguePill.dataset.league) {
        P.leagueFilter = leaguePill.dataset.league;
        renderMatchView();
      }
      return;
    }

    const leaguePick = target.closest('#standingsLeaguePicker [data-league]');
    if (leaguePick) {
      if (P.standingsLeague !== leaguePick.dataset.league) {
        P.standingsLeague = leaguePick.dataset.league;
        renderStandingsView();
      }
      return;
    }

    const formBadge = target.closest('.form-badge[data-team]');
    if (formBadge) { openFormModal(formBadge); return; }

    const card = target.closest('.match-card[data-match-id]');
    if (card) { openMatchModal(card.dataset.matchId, card); return; }

    if (target.closest('#refreshBtn')) { handleRefreshClick(); return; }

    const actionEl = target.closest('[data-action]');
    if (!actionEl) return;
    const action = actionEl.dataset.action;
    if (action === 'retry-details') { loadModalDetails(); return; }
    if (action === 'retry-form') { loadFormDetail(); return; }
    if (action === 'close-form') { closeFormModal(); return; }
    if (action === 'close-match') { closeMatchModal(); return; }
    if (action === 'reset-filter') {
      if (P.leagueFilter !== 'all') { P.leagueFilter = 'all'; renderMatchView(); }
      return;
    }
    if (action === 'pitch-tab') { setPitchTab(actionEl.dataset.tab === 'corners' ? 'corners' : 'shots'); return; }
    if (action === 'pick-pitch') { pickPitchItem(actionEl.dataset.type, actionEl.dataset.id); return; }
  }

  const FOCUSABLE_SELECTOR = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

  function activeOverlayPanel() {
    if (P.modal) return $('#matchModal .modal-panel');
    if (P.form) return $('#formModal .modal-panel');
    return null;
  }

  function trapFocus(event, panel) {
    const focusables = $$(FOCUSABLE_SELECTOR, panel).filter(function (el) {
      return el.offsetParent !== null || el === document.activeElement;
    });
    if (!focusables.length) { event.preventDefault(); panel.focus(); return; }
    const first = focusables[0], last = focusables[focusables.length - 1];
    const active = document.activeElement;
    if (!panel.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey && (active === first || active === panel)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  function handleKeydown(event) {
    if (event.key === 'Escape' || event.key === 'Esc') {
      if (P.form) { event.preventDefault(); closeFormModal(); return; }
      if (P.modal) { event.preventDefault(); closeMatchModal(); return; }
    }

    const panel = activeOverlayPanel();
    if (event.key === 'Tab' && panel) {
      trapFocus(event, panel);
      return;
    }

    const target = event.target && event.target.closest ? event.target : null;
    if (!target) return;

    if (!panel) {
      const card = target.closest('.match-card[data-match-id]');
      if (card && (target === card || !target.closest('button, a, input'))) {
        if (event.key === 'Enter' || event.key === ' ' || event.key === 'Spacebar') {
          event.preventDefault();
          openMatchModal(card.dataset.matchId, card);
          return;
        }
      }
    }

    const tab = target.closest('[role="tablist"] [role="tab"]');
    if (tab && ['ArrowLeft', 'ArrowRight', 'Home', 'End'].indexOf(event.key) !== -1) {
      const list = tab.closest('[role="tablist"]');
      const tabs = $$('[role="tab"]', list).filter(function (el) { return !el.disabled; });
      if (tabs.length < 2) return;
      const current = tabs.indexOf(tab);
      let nextIndex = current;
      if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      else {
        // RTL tab strips: visually left is "next"; LTR strips follow the opposite.
        const isRtl = !list.closest('[dir="ltr"]') && !list.hasAttribute('dir');
        const step = event.key === 'ArrowLeft' ? (isRtl ? 1 : -1) : (isRtl ? -1 : 1);
        nextIndex = (current + step + tabs.length) % tabs.length;
      }
      if (nextIndex !== current) {
        event.preventDefault();
        tabs[nextIndex].focus();
        tabs[nextIndex].click();
      }
    }
  }

  function handleClassicalEvent(event) {
    const detail = (event && event.detail) || {};
    const title = detail.title || 'اثر کلاسیک';
    const composer = detail.composer ? ' — ' + detail.composer : '';
    toast('♪ پخش موسیقی کلاسیک: ' + title + composer, 'music');
  }

  /* ==========================================================================
     Boot
     ========================================================================== */
  function initApp() {
    OVERLAYS.match = $('#matchModal');
    OVERLAYS.form = $('#formModal');

    document.addEventListener('click', handleDocumentClick);
    document.addEventListener('keydown', handleKeydown);
    global.addEventListener('ft:classical', handleClassicalEvent);

    updateHeaderDate();
    P.clockTimer = setInterval(updateHeaderDate, 60000);

    const initial = FT.API.init(handleApiUpdate);
    handleApiUpdate(initial);
  }

  FT.App = {
    switchView: switchView,
    openMatchModal: openMatchModal,
    closeMatchModal: closeMatchModal,
    openFormModal: openFormModal,
    closeFormModal: closeFormModal,
    refresh: handleRefreshClick
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initApp, { once: true });
  else initApp();
})(window);
