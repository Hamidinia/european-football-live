/* ==========================================================================
   api.js — Data layer: Cloudflare Worker (API-Football) + seamless demo fallback
   --------------------------------------------------------------------------
   Public surface (window.FT.API):
     init(onUpdate)            -> state (synchronous; starts live bootstrap if configured)
     refresh(manual)           -> Promise<void>
     getMatchDetails(match)    -> Promise<details> | details (demo)
     getFormDetail(entry)      -> Promise<form entry>
     state                     -> live/demo status, snapshot, timestamps
   ========================================================================== */
(function (global) {
  'use strict';

  const FT = global.FT = global.FT || {};
  const CONFIG = FT.CONFIG;
  const DAY = 86400000;

  const LIVE_PHASES = ['1H', 'HT', '2H', 'ET', 'BT', 'P', 'LIVE', 'SUSP', 'INT'];
  const FINISHED_PHASES = ['FT', 'AET', 'PEN', 'AWD', 'WO'];

  const state = {
    mode: 'demo',                 // 'demo' | 'live'
    snapshot: null,               // { today, yesterday, standings, generatedAt, standingsLive }
    lastUpdated: null,
    error: null,
    refreshing: false,
    consecutiveFailures: 0,
    liveConfigured: false,
    workerUrl: '',
    initialized: false,
    timerId: null
  };

  const listeners = new Set();
  const detailCache = new Map();
  const formDetailCache = new Map();
  const knownIndex = {};

  /* --------------------------------------------------------------------------
     Small utilities
     -------------------------------------------------------------------------- */
  function hashStr(str) {
    let h = 2166136261;
    str = String(str);
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return h >>> 0;
  }
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function randInt(rng, min, max) { return Math.floor(rng() * (max - min + 1)) + min; }
  function randRange(rng, min, max) { return min + rng() * (max - min); }
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function pick(arr, rng) { return arr[Math.floor(rng() * arr.length)]; }
  function round1(v) { return Math.round(v * 10) / 10; }
  function faDigits(value) { return String(value).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
  function dayKeyLocal(date) {
    return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0') + '-' + String(date.getDate()).padStart(2, '0');
  }
  function normalizeName(name) {
    return String(name || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '');
  }
  function leagueById(id) {
    return CONFIG.LEAGUES.find(function (l) { return l.id === id; }) || null;
  }
  function leagueByApiId(apiId) {
    return CONFIG.LEAGUES.find(function (l) { return String(l.apiId) === String(apiId); }) || null;
  }

  /* --------------------------------------------------------------------------
     Team normalisation (known demo clubs keep their colours/style/squad;
     unknown clubs receive deterministic colours + crest style + synthetic squad)
     -------------------------------------------------------------------------- */
  const FALLBACK_PALETTES = [
    ['#E63946', '#FFFFFF', '#1D3557', 'shield'], ['#2A9D8F', '#FFFFFF', '#E9C46A', 'circle'],
    ['#457B9D', '#F1FAEE', '#E63946', 'shield'], ['#F4A261', '#1D3557', '#FFFFFF', 'diamond'],
    ['#8338EC', '#FFFFFF', '#FFBE0B', 'circle'], ['#3A86FF', '#FFFFFF', '#FF006E', 'stripes'],
    ['#FFBE0B', '#1D3557', '#FB5607', 'hex'], ['#06D6A0', '#073B4C', '#FFFFFF', 'banner'],
    ['#EF476F', '#FFFFFF', '#118AB2', 'stripes'], ['#118AB2', '#FFFFFF', '#FFD166', 'circle'],
    ['#6A4C93', '#FFD166', '#FFFFFF', 'shield'], ['#D90429', '#FFFFFF', '#2B2D42', 'stripes'],
    ['#00B4D8', '#03045E', '#FFFFFF', 'circle'], ['#588157', '#FFFFFF', '#DAD7CD', 'shield'],
    ['#9B2226', '#FFFFFF', '#EE9B00', 'banner'], ['#5E60CE', '#FFFFFF', '#64DFDF', 'hex']
  ];
  const FIRST_NAMES = ['Luca', 'Marco', 'Daniel', 'Oliver', 'Mateo', 'Adrian', 'Nicolas', 'Tomas', 'Felix', 'Jonas', 'Rafael', 'Diego', 'Bruno', 'Hugo', 'Theo', 'Ivan', 'Milan', 'Leon', 'Oscar', 'Julian', 'Andre', 'Karim', 'Sami', 'Elias'];
  const LAST_NAMES = ['Costa', 'Silva', 'Moreau', 'Fischer', 'Keller', 'Navarro', 'Romero', 'Bianchi', 'Rossi', 'Conti', 'Muller', 'Schmidt', 'Weber', 'Lambert', 'Girard', 'Mendes', 'Torres', 'Vega', 'Sorensen', 'Lindqvist', 'Petrov', 'Kovac', 'Haddad', 'Bakker'];

  const API_ALIASES = {
    '1fckoln': 'koe', 'fccologne': 'koe', 'koln': 'koe', 'cologne': 'koe',
    'bayernmunchen': 'fcb', 'bayernmunich': 'fcb', 'fCBayernMunchen': 'fcb', 'fCBayernMunich': 'fcb',
    'borussiadortmund': 'bvb', 'dortmund': 'bvb', 'bvb09': 'bvb',
    'bayer04leverkusen': 'b04', 'bayerleverkusen': 'b04', 'leverkusen': 'b04',
    'rbleipzig': 'rbl', 'leipzig': 'rbl',
    'eintrachtfrankfurt': 'sge', 'frankfurt': 'sge',
    'borussiamonchengladbach': 'bmg', 'borussiamgladbach': 'bmg', 'monchengladbach': 'bmg', 'gladbach': 'bmg',
    'vfbStuttgart': 'vfb', 'stuttgart': 'vfb',
    'svwerderbremen': 'wer', 'werderbremen': 'wer', 'bremen': 'wer',
    'scfreiburg': 'scf', 'freiburg': 'scf',
    '1fcunionberlin': 'fcu', 'fcunionberlin': 'fcu', 'unionberlin': 'fcu', 'union': 'fcu',
    '1fsvmainz05': 'm05', 'mainz05': 'm05', 'mainz': 'm05',
    'fcaugsburg': 'aug', 'augsburg': 'aug',
    'tsghoffenheim': 'tsg', 'hoffenheim': 'tsg',
    'vflwolfsburg': 'wob', 'wolfsburg': 'wob',
    'fcstpauli': 'fcp', 'stpauli': 'fcp', 'stpaul': 'fcp',
    'hamburgersv': 'hsv', 'hamburger': 'hsv', 'hsv': 'hsv',
    '1fcheidenheim': 'fch', 'heidenheim': 'fch',
    'leverkusen': 'b04',
    /* England */
    'manchestercity': 'mci', 'manchesterunited': 'mun', 'manchesterutd': 'mun', 'manutd': 'mun', 'mancity': 'mci',
    'wolverhamptonwanderers': 'wol', 'wolverhampton': 'wol', 'wolves': 'wol',
    'brightonhovealbion': 'bha', 'brightonandhovealbion': 'bha', 'brighton': 'bha',
    'tottenhamhotspur': 'tot', 'tottenham': 'tot', 'spurs': 'tot',
    'westhamunited': 'whu', 'westham': 'whu', 'newcastleunited': 'new', 'newcastle': 'new',
    'nottinghamforest': 'nfo', 'nottmforest': 'nfo', 'leedsunited': 'lee', 'leeds': 'lee',
    'crystalpalace': 'cry', 'astonvilla': 'avl', 'afcbouremouth': 'bou', 'bournemouth': 'bou',
    'arsenal': 'ars', 'chelsea': 'che', 'liverpool': 'liv', 'everton': 'eve', 'fulham': 'ful',
    'burnley': 'bur', 'brentford': 'bre', 'sunderland': 'sun',
    /* Spain */
    'atleticomadrid': 'atm', 'atleticodemadrid': 'atm', 'atletico': 'atm',
    'athleticbilbao': 'ath', 'athleticclub': 'ath', 'athletic': 'ath',
    'realbetis': 'bet', 'betis': 'bet', 'realmadrid': 'rma', 'realsociedad': 'rso',
    'realmallorca': 'mll', 'mallorca': 'mll', 'rayovallecano': 'ray', 'rayo': 'ray',
    'rceltavigo': 'cel', 'celta': 'cel', 'celtaVigo': 'cel', 'deportivoalaves': 'ala', 'alaves': 'ala',
    'fcbarcelona': 'bar', 'barcelona': 'bar', 'barca': 'bar',
    'rcdespanyol': 'esp', 'espanyol': 'esp', 'espanyoldebarcelona': 'esp',
    'girona': 'gir', 'elche': 'elc', 'osasuna': 'osa', 'sevilla': 'sev', 'valencia': 'val',
    'villarreal': 'vil', 'realoviedo': 'ovi', 'levante': 'lev', 'getafe': 'get', 'parma': 'par' /* Serie A, harmless */,
    /* Italy */
    'internazionale': 'int', 'intermilan': 'int', 'inter': 'int', 'fcinternazionale': 'int', 'internazionalemilano': 'int',
    'acmilan': 'mil', 'milan': 'mil', 'juventus': 'juv', 'juve': 'juv',
    'asroma': 'rom', 'roma': 'rom', 'ssclazio': 'laz', 'lazio': 'laz',
    'napoli': 'nap', 'sscnapoli': 'nap', 'acffiorentina': 'fio', 'fiorentina': 'fio',
    'atalanta': 'ata', 'bologna': 'bol', 'cagliari': 'cag', 'como': 'com', 'cremonese': 'cre',
    'genoa': 'gen', 'hellasverona': 'ver', 'verona': 'ver', 'lecce': 'lec', 'pisa': 'pis',
    'sassuolo': 'sas', 'torino': 'tor', 'udinese': 'udi',
    /* France */
    'parissaintgermain': 'psg', 'parissaintgermainfc': 'psg', 'psg': 'psg',
    'olympiquedemarseille': 'mar', 'marseille': 'mar', 'om': 'mar',
    'olympiquelyonnais': 'lyo', 'lyon': 'lyo', 'asmonaco': 'mon', 'monaco': 'mon',
    'losc': 'lil', 'losclille': 'lil', 'lille': 'lil', 'ogcnice': 'nic', 'nice': 'nic',
    'staderennais': 'ren', 'rennes': 'ren', 'rcstrasbourg': 'str', 'strasbourg': 'str', 'rcstrasbourgalsace': 'str',
    'racingclubdelens': 'len', 'lens': 'len', 'toulousefc': 'tfc', 'toulouse': 'tfc',
    'stadebrestois': 'bre', 'stadebrestois29': 'bre', 'brest': 'bre',
    'scoangers': 'ang', 'angers': 'ang', 'ajauxerre': 'aux', 'auxerre': 'aux',
    'lehavreac': 'hav', 'lehavre': 'hav', 'fclorient': 'lor', 'lorient': 'lor',
    'fcnantes': 'nan', 'nantes': 'nan', 'fcmetz': 'met', 'metz': 'met', 'parisfc': 'pfc'
  };

  /* Normalise alias keys (some literal keys above include capitals) */
  const ALIASES = {};
  Object.keys(API_ALIASES).forEach(function (key) { ALIASES[normalizeName(key)] = API_ALIASES[key]; });

  Object.keys(FT.DEMO.TEAMS).forEach(function (leagueId) {
    knownIndex[leagueId] = {};
    FT.DEMO.TEAMS[leagueId].forEach(function (team) {
      knownIndex[leagueId][normalizeName(team.name)] = team;
      const shortKey = normalizeName(team.short);
      if (shortKey && !knownIndex[leagueId][shortKey]) knownIndex[leagueId][shortKey] = team;
    });
  });

  function makeShort(name) {
    const skip = { fc: 1, afc: 1, cf: 1, sc: 1, ac: 1, as: 1, ssc: 1, ss: 1, rc: 1, ogc: 1, aj: 1, sco: 1, vfl: 1, vfb: 1, tsg: 1, rbl: 1, bvb: 1, sv: 1, fsv: 1, losc: 1, stade: 1, club: 1, de: 1, the: 1, 1: 1 };
    const words = String(name).replace(/[^A-Za-z0-9 ]/g, ' ').split(/\s+/).filter(function (w) { return w && !skip[w.toLowerCase()]; });
    let code = '';
    if (words.length >= 3) code = words[0][0] + words[1][0] + words[2][0];
    else if (words.length === 2) code = words[0].slice(0, 2) + words[1][0];
    else code = (words[0] || String(name)).slice(0, 3);
    return code.toUpperCase();
  }

  function syntheticSquad(seed) {
    const rng = mulberry32(seed);
    const squad = [];
    for (let i = 0; i < 5; i++) squad.push(pick(FIRST_NAMES, rng) + ' ' + pick(LAST_NAMES, rng));
    return squad;
  }

  function normalizeTeam(raw, leagueId) {
    raw = raw || {};
    const name = raw.name || 'Unknown Club';
    const leagueIdx = knownIndex[leagueId] || {};
    const key = normalizeName(name);
    const known = leagueIdx[key] || (ALIASES[key] ? FT.DEMO.TEAM_MAP[leagueId] && FT.DEMO.TEAM_MAP[leagueId][ALIASES[key]] : null);

    if (known) {
      return {
        id: known.id, apiId: raw.id != null ? raw.id : known.id, name: known.name, short: known.short,
        colors: known.colors.slice(), style: known.style, players: known.players.slice(),
        crest: raw.logo || null, leagueId: leagueId, synthetic: false
      };
    }

    const seed = hashStr(key || name);
    const palette = FALLBACK_PALETTES[seed % FALLBACK_PALETTES.length];
    return {
      id: raw.id != null ? 'api-' + raw.id : 'api-' + seed,
      apiId: raw.id != null ? raw.id : null,
      name: name, short: makeShort(name),
      colors: [palette[0], palette[1], palette[2]], style: palette[3],
      players: syntheticSquad(seed), crest: raw.logo || null, leagueId: leagueId, synthetic: true
    };
  }

  /* --------------------------------------------------------------------------
     Normalise API-Football fixtures into the app's canonical match shape
     -------------------------------------------------------------------------- */
  function normalizeFixtureStatus(short) {
    const s = String(short || '').toUpperCase();
    if (FINISHED_PHASES.indexOf(s) !== -1) return 'finished';
    if (LIVE_PHASES.indexOf(s) !== -1) return 'live';
    if (['NS', 'TBD'].indexOf(s) !== -1) return 'upcoming';
    return null; // PST, CANC, ABD, SUSP etc. are hidden from the three primary groups
  }

  function normalizeFixture(raw, forcedDay) {
    if (!raw || !raw.fixture || !raw.teams || !raw.league) return null;
    const league = leagueByApiId(raw.league.id);
    if (!league) return null;
    const status = normalizeFixtureStatus(raw.fixture.status && raw.fixture.status.short);
    if (!status) return null;

    const home = normalizeTeam(raw.teams.home, league.id);
    const away = normalizeTeam(raw.teams.away, league.id);
    const goals = raw.goals || {};
    let score = null;
    if (status !== 'upcoming') {
      score = {
        home: goals.home != null ? Number(goals.home) : 0,
        away: goals.away != null ? Number(goals.away) : 0
      };
    }
    const short = String((raw.fixture.status && raw.fixture.status.short) || (status === 'upcoming' ? 'NS' : 'FT')).toUpperCase();
    const elapsed = raw.fixture.status && raw.fixture.status.elapsed != null ? Number(raw.fixture.status.elapsed) : (status === 'finished' ? 90 : (short === 'HT' ? 45 : 0));

    return {
      id: 'api-' + raw.fixture.id,
      fixtureId: raw.fixture.id,
      leagueId: league.id,
      home: home, away: away,
      kickoff: raw.fixture.date,
      status: status,
      phase: short,
      elapsed: elapsed,
      score: score,
      venue: (raw.fixture.venue && raw.fixture.venue.name) || '',
      venueCity: (raw.fixture.venue && raw.fixture.venue.city) || '',
      round: (raw.league.round || '').replace(/Regular Season\s*-?\s*/i, ''),
      day: forcedDay || null,
      isDemo: false,
      source: 'api'
    };
  }

  function extractResponse(payload) {
    if (Array.isArray(payload)) return payload;
    if (payload && Array.isArray(payload.response)) return payload.response;
    if (payload && Array.isArray(payload.matches)) return payload.matches;
    return [];
  }

  function normalizeFixtureList(payload, forcedDay) {
    return extractResponse(payload).map(function (raw) { return normalizeFixture(raw, forcedDay); }).filter(Boolean);
  }

  /* --------------------------------------------------------------------------
     Standings normalisation (form entries are hydrated lazily in live mode)
     -------------------------------------------------------------------------- */
  function normalizeStandings(payload, leagueId) {
    const league = leagueById(leagueId);
    const response = extractResponse(payload);
    const leagueNode = response[0] && response[0].league;
    if (!league || !leagueNode) return [];
    let groups = leagueNode.standings || [];
    let rawRows = [];
    if (Array.isArray(groups) && groups.length) rawRows = Array.isArray(groups[0]) ? groups[0] : groups;
    if (!rawRows.length) return [];

    return rawRows.map(function (row, i) {
      const teamRaw = row.team || {};
      const team = normalizeTeam(teamRaw, leagueId);
      const all = row.all || {};
      const gf = (all.goals && all.goals.for) || 0, ga = (all.goals && all.goals.against) || 0;
      const formString = String(row.form || '').toUpperCase().replace(/[^WDL]/g, '');
      const form = formString.split('').map(function (r, idx) {
        return {
          result: r, pending: true, leagueId: leagueId, leagueApiId: league.apiId,
          teamId: team.id, teamApiId: team.apiId, teamName: team.name,
          formIndex: idx, formString: formString, formLength: formString.length
        };
      });
      return {
        rank: Number(row.rank) || i + 1,
        team: team, teamId: team.id, leagueId: leagueId,
        played: Number(all.played) || 0, won: Number(all.win) || 0,
        drawn: Number(all.draw) || 0, lost: Number(all.lose) || 0,
        gf: Number(gf), ga: Number(ga), gd: Number(row.goalsDiff != null ? row.goalsDiff : gf - ga),
        points: Number(row.points) || 0,
        form: form
      };
    });
  }

  /* --------------------------------------------------------------------------
     Fetch wrapper
     -------------------------------------------------------------------------- */
  function apiUrl(path, params) {
    const url = new URL(state.workerUrl.replace(/\/+$/, '') + path);
    if (params) Object.keys(params).forEach(function (key) {
      if (params[key] !== undefined && params[key] !== null && params[key] !== '') url.searchParams.set(key, params[key]);
    });
    return url.toString();
  }

  async function fetchJson(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(function () { controller.abort(); }, timeoutMs || 14000);
    try {
      const response = await fetch(url, {
        method: 'GET',
        mode: 'cors',
        cache: 'no-store',
        headers: { 'Accept': 'application/json' },
        signal: controller.signal
      });
      if (!response.ok) {
        let message = 'HTTP ' + response.status;
        try {
          const body = await response.json();
          if (body && body.error) message += ' — ' + body.error;
          if (body && body.message) message += ' — ' + body.message;
        } catch (ignore) { /* not JSON */ }
        throw new Error(message);
      }
      return await response.json();
    } catch (err) {
      if (err && err.name === 'AbortError') throw new Error('درخواست به سرویس داده بیش از حد طول کشید.');
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /* --------------------------------------------------------------------------
     Match detail normalisation (API-Football events/statistics)
     If the provider supplies no shot/corner coordinates (API-Football does
     not), realistic approximate shots/corners are generated from aggregate
     stats + real goal events and flagged with approxCoordinates=true.
     -------------------------------------------------------------------------- */
  function toNumber(value) {
    if (value == null) return 0;
    const n = parseFloat(String(value).replace('%', '').replace(',', '.'));
    return isNaN(n) ? 0 : n;
  }

  function statsMap(node) {
    const map = {};
    const list = (node && node.statistics) || [];
    list.forEach(function (item) {
      if (item && item.type) map[String(item.type).toLowerCase()] = item.value;
    });
    return map;
  }

  function statValue(map, keys) {
    for (let i = 0; i < keys.length; i++) {
      if (map[keys[i]] !== undefined && map[keys[i]] !== null) return toNumber(map[keys[i]]);
    }
    return null;
  }

  function normalizeApiStatistics(rawStats, match, events) {
    if (!Array.isArray(rawStats) || rawStats.length < 2) return null;
    let homeNode = rawStats.find(function (n) { return n && n.team && String(n.team.id) === String(match.home.apiId); });
    let awayNode = rawStats.find(function (n) { return n && n.team && String(n.team.id) === String(match.away.apiId); });
    if (!homeNode || !awayNode) { homeNode = rawStats[0]; awayNode = rawStats[1]; }
    const h = statsMap(homeNode), a = statsMap(awayNode);

    const score = match.score || { home: 0, away: 0 };
    let possessionHome = statValue(h, ['ball possession', 'possession']);
    let possessionAway = statValue(a, ['ball possession', 'possession']);
    if (possessionHome == null || possessionAway == null || (possessionHome === 0 && possessionAway === 0)) {
      possessionHome = 50; possessionAway = 50;
    } else {
      const total = possessionHome + possessionAway;
      possessionHome = Math.round((possessionHome / total) * 100);
      possessionAway = 100 - possessionHome;
    }

    function side(map, oppMap, goals, oppGoals) {
      const yellowEvents = events ? events.filter(function (e) { return e.type === 'yellow'; }) : [];
      const redEvents = events ? events.filter(function (e) { return e.type === 'red'; }) : [];
      let shots = statValue(map, ['total shots', 'shots']);
      let onTarget = statValue(map, ['shots on goal', 'shots on target']);
      const corners = statValue(map, ['corner kicks', 'corners']);
      const fouls = statValue(map, ['fouls']);
      let yellow = statValue(map, ['yellow cards']);
      let red = statValue(map, ['red cards']);
      let saves = statValue(map, ['goalkeeper saves', 'saves']);
      if (shots == null) shots = Math.max(goals, onTarget || 0);
      if (onTarget == null) onTarget = Math.min(shots, goals);
      shots = Math.max(shots, onTarget, goals);
      onTarget = clamp(onTarget, goals, shots);
      if (yellow == null) yellow = yellowEvents.length;
      if (red == null) red = redEvents.length;
      const oppOnTarget = statValue(oppMap, ['shots on goal', 'shots on target']);
      if (saves == null) saves = Math.max(0, (oppOnTarget != null ? oppOnTarget : oppGoals) - oppGoals);
      return {
        shots: Math.round(shots), onTarget: Math.round(onTarget),
        corners: Math.max(0, Math.round(corners || 0)), fouls: Math.max(0, Math.round(fouls || 0)),
        yellow: Math.max(0, Math.round(yellow)), red: Math.max(0, Math.round(red)),
        saves: Math.max(0, Math.round(saves))
      };
    }
    const hs = side(h, a, score.home, score.away);
    const as = side(a, h, score.away, score.home);

    return {
      possession: { home: possessionHome, away: possessionAway },
      shots: { home: hs.shots, away: as.shots },
      shotsOnTarget: { home: hs.onTarget, away: as.onTarget },
      corners: { home: hs.corners, away: as.corners },
      fouls: { home: hs.fouls, away: as.fouls },
      yellowCards: { home: hs.yellow, away: as.yellow },
      redCards: { home: hs.red, away: as.red },
      saves: { home: hs.saves, away: as.saves }
    };
  }

  function normalizeApiEvents(rawEvents, match) {
    if (!Array.isArray(rawEvents)) return [];
    const out = [];
    rawEvents.forEach(function (ev) {
      if (!ev || !ev.time) return;
      const teamId = ev.team && ev.team.id;
      let side = null;
      if (String(teamId) === String(match.home.apiId)) side = 'home';
      else if (String(teamId) === String(match.away.apiId)) side = 'away';
      if (!side) return;

      const minute = Number(ev.time.elapsed) || 0;
      const extra = ev.time.extra != null && Number(ev.time.extra) > 0 ? Number(ev.time.extra) : null;
      const team = side === 'home' ? match.home : match.away;
      const type = String(ev.type || '').toLowerCase();
      const detail = String(ev.detail || '').toLowerCase();
      const playerName = (ev.player && ev.player.name) || 'Unknown Player';
      const base = { side: side, teamId: team.id, minute: minute, extra: extra };

      if (type === 'goal') {
        if (detail.indexOf('missed') !== -1) return;
        let d = 'goal';
        if (detail.indexOf('own goal') !== -1) d = 'own_goal';
        else if (detail.indexOf('penalty') !== -1) d = 'penalty';
        else if (detail.indexOf('header') !== -1) d = 'header';
        else if (detail.indexOf('free') !== -1) d = 'free_kick';
        out.push(Object.assign({}, base, {
          type: 'goal', detail: d, player: playerName,
          assist: ev.assist && ev.assist.name ? ev.assist.name : null, scoreAfter: null
        }));
      } else if (type === 'card') {
        let t = 'yellow', d = 'yellow';
        if (detail.indexOf('second yellow') !== -1) { t = 'red'; d = 'second_yellow'; }
        else if (detail.indexOf('red') !== -1) { t = 'red'; d = 'red'; }
        out.push(Object.assign({}, base, { type: t, detail: d, player: playerName }));
      } else if (type === 'subst' || type === 'substitution') {
        out.push(Object.assign({}, base, {
          type: 'sub', detail: 'sub', playerIn: playerName,
          playerOut: (ev.assist && ev.assist.name) || 'Unknown Player'
        }));
      }
    });

    /* Goals with running score, then chronological ordering of everything */
    let rh = 0, ra = 0;
    out.filter(function (e) { return e.type === 'goal'; })
      .sort(function (a, b) { return (a.minute + (a.extra || 0) / 100) - (b.minute + (b.extra || 0) / 100); })
      .forEach(function (g) { if (g.side === 'home') rh++; else ra++; g.scoreAfter = [rh, ra]; });
    const order = { goal: 0, red: 1, yellow: 2, sub: 3 };
    out.sort(function (a, b) {
      const ta = a.minute + (a.extra || 0) / 100, tb = b.minute + (b.extra || 0) / 100;
      return ta - tb || order[a.type] - order[b.type];
    });
    return out;
  }

  function scorerWeighted(team, rng) {
    const weights = [0.31, 0.26, 0.21, 0.14, 0.08];
    let roll = rng(), acc = 0;
    for (let i = 0; i < weights.length; i++) {
      acc += weights[i];
      if (roll <= acc) return team.players[Math.min(i, team.players.length - 1)];
    }
    return team.players[0];
  }

  function normalizeProvidedShots(rawShots, match, rng) {
    if (!Array.isArray(rawShots) || !rawShots.length) return null;
    const valid = rawShots.every(function (s) { return s && isFinite(Number(s.x)) && isFinite(Number(s.y)); });
    if (!valid) return null;
    const mapped = rawShots.map(function (s) {
      let side = s.side === 'away' || s.side === 'home' ? s.side : (String(s.team) === String(match.away.apiId) ? 'away' : 'home');
      const outcome = ['goal', 'saved', 'blocked', 'off_target'].indexOf(s.outcome) !== -1 ? s.outcome : 'off_target';
      return {
        side: side, teamId: side === 'home' ? match.home.id : match.away.id,
        player: s.player || scorerWeighted(side === 'home' ? match.home : match.away, rng),
        minute: Number(s.minute) || 0, outcome: outcome,
        x: clamp(Number(s.x), 0, 100), y: clamp(Number(s.y), 0, 100),
        xg: s.xg != null ? Number(s.xg) : null, note: s.note || null, approx: false
      };
    }).sort(function (a, b) { return a.minute - b.minute; });
    mapped.forEach(function (s, i) { s.index = i + 1; s.id = 'shot-' + (i + 1); });
    return mapped;
  }

  function normalizeProvidedCorners(rawCorners, match, rng) {
    if (!Array.isArray(rawCorners) || !rawCorners.length) return null;
    const valid = rawCorners.every(function (c) { return c && isFinite(Number(c.x)) && isFinite(Number(c.y)); });
    if (!valid) return null;
    const mapped = rawCorners.map(function (c) {
      const side = c.side === 'away' || c.side === 'home' ? c.side : (String(c.team) === String(match.away.apiId) ? 'away' : 'home');
      return {
        side: side, teamId: side === 'home' ? match.home.id : match.away.id,
        player: c.player || scorerWeighted(side === 'home' ? match.home : match.away, rng),
        minute: Number(c.minute) || 0,
        x: clamp(Number(c.x), 0, 100), y: clamp(Number(c.y), 0, 100),
        targetX: c.targetX != null ? clamp(Number(c.targetX), 0, 100) : 80,
        targetY: c.targetY != null ? clamp(Number(c.targetY), 0, 100) : 50,
        delivery: c.delivery || 'inswinger', result: c.result || 'cleared', approx: false
      };
    }).sort(function (a, b) { return a.minute - b.minute; });
    mapped.forEach(function (c, i) { c.index = i + 1; c.id = 'corner-' + (i + 1); });
    return mapped;
  }

  function buildApproxShotAndCorners(match, stats, events, rng) {
    const home = match.home, away = match.away;
    const score = match.score || { home: 0, away: 0 };
    const goalEvents = (events || []).filter(function (e) { return e.type === 'goal'; });
    const shots = [];

    function milestoneOutcome(outcome) {
      if (outcome === 'goal') return { x: round1(randRange(rng, 76, 92)), y: round1(randRange(rng, 38, 62)), xg: round1(randRange(rng, 0.18, 0.66)) };
      if (outcome === 'saved') return { x: round1(randRange(rng, 68, 91)), y: round1(randRange(rng, 27, 73)), xg: round1(randRange(rng, 0.06, 0.36)) };
      if (outcome === 'blocked') return { x: round1(randRange(rng, 42, 74)), y: round1(randRange(rng, 24, 76)), xg: round1(randRange(rng, 0.03, 0.16)) };
      return { x: round1(randRange(rng, 58, 89)), y: round1(randRange(rng, 15, 85)), xg: round1(randRange(rng, 0.02, 0.14)) };
    }

    ['home', 'away'].forEach(function (side) {
      const team = side === 'home' ? home : away;
      const goals = Number(score[side]) || 0;
      const sideGoals = goalEvents.filter(function (e) { return e.side === side && e.type === 'goal'; });
      sideGoals.slice(0, goals).forEach(function (g) {
        const coords = milestoneOutcome('goal');
        shots.push({
          side: side, teamId: team.id, player: g.player, minute: g.minute,
          outcome: 'goal', x: g.detail === 'penalty' ? 86 : coords.x, y: g.detail === 'penalty' ? 50 : coords.y,
          xg: coords.xg, note: g.detail === 'penalty' ? 'penalty' : null, approx: true
        });
      });
      for (let i = sideGoals.length; i < goals; i++) {
        const coords = milestoneOutcome('goal');
        shots.push({
          side: side, teamId: team.id, player: scorerWeighted(team, rng),
          minute: randInt(rng, 1, 90), outcome: 'goal', x: coords.x, y: coords.y, xg: coords.xg, note: null, approx: true
        });
      }
      if (!stats) return;
      const total = stats.shots[side];
      const onTarget = clamp(stats.shotsOnTarget[side], goals, total);
      const nonGoalOnTarget = Math.max(0, onTarget - Math.max(0, goals - sideGoals.length));
      const remaining = Math.max(0, total - onTarget);
      const blocked = Math.round(remaining * randRange(rng, 0.3, 0.5));
      const off = remaining - blocked;
      const labels = [['saved', nonGoalOnTarget], ['blocked', blocked], ['off_target', off]];
      labels.forEach(function (pair) {
        for (let i = 0; i < pair[1]; i++) {
          const coords = milestoneOutcome(pair[0]);
          shots.push({
            side: side, teamId: team.id, player: scorerWeighted(team, rng),
            minute: randInt(rng, 1, 89), outcome: pair[0], x: coords.x, y: coords.y, xg: coords.xg, note: null,
            approx: true, extraFallback: true
          });
        }
      });
    });

    /* If there were more goal events than the final score (rare data issue), trim non-goal extras. */
    const expectedShots = stats ? stats.shots.home + stats.shots.away : null;
    const trimmed = expectedShots != null && shots.length > expectedShots
      ? shots.filter(function (s, i) { return s.outcome === 'goal' || i < expectedShots; })
      : shots;

    trimmed.sort(function (a, b) { return a.minute - b.minute || (a.side === b.side ? 0 : (a.side === 'home' ? -1 : 1)); });
    trimmed.forEach(function (s, i) { s.index = i + 1; s.id = 'shot-' + (i + 1); });

    const corners = [];
    if (stats) {
      ['home', 'away'].forEach(function (side) {
        const team = side === 'home' ? home : away;
        for (let i = 0; i < stats.corners[side]; i++) {
          const fromTop = rng() < 0.5;
          const roll = rng();
          const result = roll < 0.32 ? 'cleared' : roll < 0.56 ? 'shot' : roll < 0.72 ? 'danger' : roll < 0.87 ? 'short' : 'foul';
          const pool = team.players.length > 2 ? team.players.slice(2) : team.players;
          corners.push({
            side: side, teamId: team.id, player: pool[Math.floor(rng() * pool.length)],
            minute: randInt(rng, 1, 89),
            x: 98.4, y: fromTop ? 2.4 : 97.6,
            targetX: round1(randRange(rng, 71, 86)), targetY: round1(randRange(rng, 29, 71)),
            delivery: rng() < 0.5 ? 'inswinger' : 'outswinger', result: result, approx: true
          });
        }
      });
    }
    corners.sort(function (a, b) { return a.minute - b.minute || (a.side === b.side ? 0 : (a.side === 'home' ? -1 : 1)); });
    corners.forEach(function (c, i) { c.index = i + 1; c.id = 'corner-' + (i + 1); });
    return { shots: trimmed, corners: corners };
  }

  function normalizeDetails(raw, match) {
    const payload = raw && (raw.events || raw.statistics || raw.response) ? (raw.events || raw.statistics ? raw : (raw.response || raw)) : (raw || {});
    const events = normalizeApiEvents(payload.events || [], match);
    const stats = normalizeApiStatistics(payload.statistics || payload.stats || [], match, events);
    const rng = mulberry32(hashStr(match.id + '|approx-details-v2'));

    const providedShots = normalizeProvidedShots(payload.shots, match, rng);
    const providedCorners = normalizeProvidedCorners(payload.corners, match, rng);
    let shots = providedShots, corners = providedCorners;

    if (!shots || !corners) {
      const approx = buildApproxShotAndCorners(match, stats, events, rng);
      if (!shots) shots = approx.shots;
      if (!corners) corners = approx.corners;
    }

    return {
      source: 'api',
      approxCoordinates: !(providedShots && providedCorners),
      shotsApprox: !providedShots,
      cornersApprox: !providedCorners,
      events: events,
      stats: stats,
      shots: shots,
      corners: corners
    };
  }

  function getMatchDetails(match) {
    if (!match) return Promise.resolve(null);
    if (match.isDemo) return Promise.resolve(FT.DEMO.getMatchDetails(match));
    if (detailCache.has(match.id)) return Promise.resolve(detailCache.get(match.id));
    if (match.status === 'upcoming') {
      return Promise.resolve({ source: 'api', approxCoordinates: false, events: [], stats: null, shots: [], corners: [] });
    }
    return fetchJson(apiUrl('/api/fixture-details', { id: match.fixtureId || match.id, league: (leagueById(match.leagueId) || {}).apiId }), 14000)
      .then(function (raw) {
        const detail = normalizeDetails(raw, match);
        detailCache.set(match.id, detail);
        return detail;
      });
  }

  /* --------------------------------------------------------------------------
     Lazy form-match details for live mode.
     API-Football standings only expose a "WWDLW" form string, so when a live
     form badge is clicked we fetch that team's last fixtures + the selected
     fixture's events, then hydrate the exact match for the popover.
     -------------------------------------------------------------------------- */
  function teamResultFromFixture(fx, teamApiId) {
    const isHome = String(fx.home.apiId) === String(teamApiId);
    const gf = fx.score ? fx.score[isHome ? 'home' : 'away'] : 0;
    const ga = fx.score ? fx.score[isHome ? 'away' : 'home'] : 0;
    return { isHome: isHome, gf: gf, ga: ga, result: gf > ga ? 'W' : gf < ga ? 'L' : 'D' };
  }

  function getFormDetail(entry) {
    if (!entry) return Promise.reject(new Error('اطلاعات فرم نامعتبر است.'));
    if (!entry.pending) return Promise.resolve(entry);
    const cacheKey = [entry.leagueApiId, entry.teamApiId, entry.formIndex, entry.formString].join(':');
    if (formDetailCache.has(cacheKey)) return Promise.resolve(formDetailCache.get(cacheKey));

    const league = leagueById(entry.leagueId);
    return fetchJson(apiUrl('/api/team-last', {
      team: entry.teamApiId, league: league ? league.apiId : '', season: CONFIG.SEASON, last: Math.max(5, entry.formLength || 5) + 1
    }), 14000).then(function (payload) {
      const fixtures = normalizeFixtureList(payload)
        .filter(function (f) { return f.status === 'finished'; })
        .sort(function (a, b) { return new Date(a.kickoff) - new Date(b.kickoff); });
      if (!fixtures.length) throw new Error('بازی‌های اخیر این تیم در دسترس نیست.');

      const take = Math.max(5, entry.formLength || 5);
      const last = fixtures.slice(-take);
      const asc = last.map(function (fx) { return teamResultFromFixture(fx, entry.teamApiId).result; }).join('');
      const desc = asc.split('').reverse().join('');
      let ordered = last;
      if (entry.formString) {
        if (desc === entry.formString && asc !== entry.formString) ordered = last.slice().reverse();
        else if (asc !== entry.formString && desc !== entry.formString) {
          if (asc.slice(-entry.formString.length) === entry.formString) ordered = last;
          else if (desc.slice(0, entry.formString.length) === entry.formString) ordered = last.slice().reverse();
        }
      }
      const chosen = ordered[entry.formIndex] || ordered[ordered.length - 1];
      if (!chosen) throw new Error('بازی موردنظر در میان بازی‌های اخیر پیدا نشد.');

      const info = teamResultFromFixture(chosen, entry.teamApiId);
      const team = info.isHome ? chosen.home : chosen.away;
      const opponent = info.isHome ? chosen.away : chosen.home;
      const mySide = info.isHome ? 'home' : 'away';

      return fetchJson(apiUrl('/api/fixture-details', { id: chosen.fixtureId, league: league ? league.apiId : '' }), 14000)
        .catch(function () { return { events: [] }; })
        .then(function (raw) {
          const rawEvents = raw && (raw.events || (raw.response && raw.response.events)) || [];
          const events = normalizeApiEvents(rawEvents, chosen);
          const myEvents = events.filter(function (e) { return e.side === mySide; });
          const oppEvents = events.filter(function (e) { return e.side !== mySide; });
          const minuteText = function (e) { return e.minute + (e.extra ? '+' + e.extra : ''); };
          const mapGoals = function (list) { return list.filter(function (e) { return e.type === 'goal'; }).map(function (e) { return { player: e.player, minute: e.minute, extra: e.extra, minuteText: minuteText(e) }; }); };
          const cardsOf = function (list, type) { return list.filter(function (e) { return e.type === type; }).map(function (e) { return { player: e.player, minute: e.minute, extra: e.extra, minuteText: minuteText(e) }; }); };

          const venueFa = info.isHome ? 'در خانه' : 'در زمین حریف';
          let summaryFa;
          if (info.result === 'W') summaryFa = team.name + ' ' + venueFa + ' با نتیجه ' + faDigits(info.gf) + ' بر ' + faDigits(info.ga) + ' مقابل ' + opponent.name + ' به برتری رسید.';
          else if (info.result === 'D') summaryFa = team.name + ' ' + venueFa + ' به تساوی ' + faDigits(info.gf) + ' بر ' + faDigits(info.ga) + ' مقابل ' + opponent.name + ' رضایت داد.';
          else summaryFa = team.name + ' ' + venueFa + ' با نتیجه ' + faDigits(info.gf) + ' بر ' + faDigits(info.ga) + ' مغلوب ' + opponent.name + ' شد.';

          const detail = {
            result: info.result, opponent: { id: opponent.id, name: opponent.name, short: opponent.short, colors: opponent.colors, style: opponent.style },
            scoreFor: info.gf, scoreAgainst: info.ga, isHome: info.isHome, date: chosen.kickoff,
            scorersFor: mapGoals(myEvents), scorersAgainst: mapGoals(oppEvents),
            cardsFor: { yellow: cardsOf(myEvents, 'yellow'), red: cardsOf(myEvents, 'red') },
            cardsAgainst: { yellow: cardsOf(oppEvents, 'yellow'), red: cardsOf(oppEvents, 'red') },
            summaryFa: summaryFa, venue: chosen.venue || '', round: chosen.round || '',
            pending: false, source: 'api'
          };
          formDetailCache.set(cacheKey, detail);
          return detail;
        });
    });
  }

  /* --------------------------------------------------------------------------
     Live data refresh + smart polling
     -------------------------------------------------------------------------- */
  function leagueParam() { return CONFIG.LEAGUES.map(function (l) { return l.apiId; }).join(','); }
  function userTimezone() {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; }
  }
  function hasLiveMatch(snapshot) {
    return !!(snapshot && Array.isArray(snapshot.today) && snapshot.today.some(function (m) { return m.status === 'live'; }));
  }
  function publicState() {
    return {
      mode: state.mode, snapshot: state.snapshot, lastUpdated: state.lastUpdated,
      error: state.error, refreshing: state.refreshing, liveConfigured: state.liveConfigured,
      consecutiveFailures: state.consecutiveFailures
    };
  }
  function emit() {
    const snapshot = publicState();
    listeners.forEach(function (fn) { try { fn(snapshot); } catch (e) { console.error('[FT.API] listener error', e); } });
  }

  function scheduleNext() {
    clearTimeout(state.timerId);
    if (!state.liveConfigured) return;
    const fast = state.mode === 'live' && hasLiveMatch(state.snapshot);
    const delay = fast ? CONFIG.REFRESH_MS : Math.max(CONFIG.REFRESH_MS * 4, 120000);
    state.timerId = setTimeout(async function () {
      if (!document.hidden) await refresh(false);
      scheduleNext();
    }, delay);
  }

  async function refresh(manual) {
    const isManual = manual === true;
    if (state.refreshing) return;

    if (!state.liveConfigured) {
      if (isManual) {
        state.snapshot = FT.DEMO.build(new Date());
        state.lastUpdated = new Date();
        state.error = null;
        state.mode = 'demo';
        emit();
      }
      return;
    }

    state.refreshing = true;
    if (isManual) emit();

    const now = new Date();
    const tz = userTimezone();
    const needFull = isManual || state.mode !== 'live' || !state.snapshot || !state.snapshot.standingsLive;

    try {
      const todayReq = fetchJson(apiUrl('/api/fixtures', {
        date: dayKeyLocal(now), timezone: tz, leagues: leagueParam(), season: CONFIG.SEASON
      }));
      const yesterdayReq = needFull ? fetchJson(apiUrl('/api/fixtures', {
        date: dayKeyLocal(new Date(now.getTime() - DAY)), timezone: tz, leagues: leagueParam(), season: CONFIG.SEASON
      })) : Promise.resolve(null);
      const standingsReq = needFull ? Promise.all(CONFIG.LEAGUES.map(function (l) {
        return fetchJson(apiUrl('/api/standings', { league: l.apiId, season: CONFIG.SEASON }));
      })) : Promise.resolve(null);

      const results = await Promise.all([todayReq, yesterdayReq, standingsReq]);
      const today = normalizeFixtureList(results[0], 'today');
      const yesterday = needFull ? normalizeFixtureList(results[1], 'yesterday').filter(function (m) { return m.status === 'finished'; }) : state.snapshot.yesterday;

      let standings = state.snapshot ? state.snapshot.standings : null;
      let standingsLive = state.snapshot ? !!state.snapshot.standingsLive : false;
      if (needFull) {
        const nextStandings = {};
        CONFIG.LEAGUES.forEach(function (l, i) { nextStandings[l.id] = normalizeStandings(results[2][i], l.id); });
        if (CONFIG.LEAGUES.some(function (l) { return !nextStandings[l.id] || !nextStandings[l.id].length; })) {
          throw new Error('پاسخ جدول لیگ‌ها از سرویس داده نامعتبر بود.');
        }
        standings = nextStandings;
        standingsLive = true;
        formDetailCache.clear();
      }

      state.snapshot = {
        today: today, yesterday: yesterday, standings: standings,
        standingsLive: standingsLive, generatedAt: new Date().toISOString()
      };
      state.mode = 'live';
      state.error = null;
      state.consecutiveFailures = 0;
      state.lastUpdated = new Date();
      detailCache.clear();
    } catch (err) {
      console.warn('[FT.API] Live data request failed:', err);
      state.consecutiveFailures++;
      state.error = (err && err.message) || 'خطای ناشناخته در دریافت داده';
      if (state.mode === 'live' && state.consecutiveFailures >= 3) {
        state.mode = 'demo';
        state.snapshot = FT.DEMO.build(new Date());
        state.lastUpdated = new Date();
        detailCache.clear();
        formDetailCache.clear();
      } else if (state.mode !== 'live' && !state.snapshot) {
        state.snapshot = FT.DEMO.build(new Date());
        state.lastUpdated = new Date();
      }
    } finally {
      state.refreshing = false;
      emit();
    }
  }

  function init(onUpdate) {
    if (typeof onUpdate === 'function') listeners.add(onUpdate);
    if (state.initialized) return publicState();
    state.initialized = true;

    let params;
    try { params = new URLSearchParams(global.location.search || ''); } catch (e) { params = new URLSearchParams(''); }
    const forceDemo = params.get('demo') === '1';
    const forceLive = params.get('live') === '1';
    const queryWorker = params.get('worker');
    const worker = String(queryWorker || CONFIG.WORKER_URL || '').trim().replace(/\/+$/, '');
    state.workerUrl = worker;
    state.liveConfigured = !!worker && (forceLive || !CONFIG.DEMO_MODE) && !forceDemo;

    state.mode = 'demo';
    state.snapshot = FT.DEMO.build(new Date());
    state.lastUpdated = new Date();

    if (state.liveConfigured) {
      setTimeout(function () { refresh(false).then(scheduleNext); }, 0);
      document.addEventListener('visibilitychange', function () {
        if (!document.hidden) refresh(false).then(scheduleNext);
      });
      global.addEventListener('online', function () { refresh(false).then(scheduleNext); });
    }
    return publicState();
  }

  FT.API = {
    init: init,
    refresh: refresh,
    getMatchDetails: getMatchDetails,
    getFormDetail: getFormDetail,
    getState: publicState,
    getSnapshot: function () { return state.snapshot; },
    isLiveConfigured: function () { return state.liveConfigured; },
    /* exposed for diagnostics / tests */
    _internals: {
      normalizeFixture: normalizeFixture, normalizeFixtureList: normalizeFixtureList,
      normalizeStandings: normalizeStandings, normalizeApiEvents: normalizeApiEvents,
      normalizeApiStatistics: normalizeApiStatistics, normalizeDetails: normalizeDetails,
      normalizeTeam: normalizeTeam
    }
  };
})(window);
