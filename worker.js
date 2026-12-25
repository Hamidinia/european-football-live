/* ==========================================================================
   worker.js — Cloudflare Worker proxy for the European Football Tracker
   --------------------------------------------------------------------------
   Why a Worker?
     • Keeps your API-Football key secret on Cloudflare (never in frontend).
     • Adds CORS headers for GitHub Pages and caches hot responses at the edge.
     • Aggregates the five leagues and fixture events + statistics in one call.

   Deploy (dashboard): Workers & Pages → Create Worker → paste this file →
     Settings → Variables and Secrets → add secret API_FOOTBALL_KEY
     (optional vars: ALLOWED_ORIGIN, SEASON, API_FOOTBALL_HOST, *_TTL)
   Deploy (wrangler):  wrangler deploy worker.js --name europe-football-api \
                         --compatibility-date 2024-11-01
     then: wrangler secret put API_FOOTBALL_KEY

   Endpoints (GET only):
     GET /health
     GET /api/fixtures?date=YYYY-MM-DD&leagues=39,140,135,78,61&season=2026&timezone=Asia/Tehran
     GET /api/standings?league=39&season=2026
     GET /api/fixture-details?id=123456
     GET /api/team-last?team=42&league=39&season=2026&last=5
   ========================================================================== */

const ALLOWED_LEAGUES = [39, 140, 135, 78, 61]; // PL, La Liga, Serie A, Bundesliga, Ligue 1
const DEFAULT_HOST = 'v3.football.api-sports.io';

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export default {
  async fetch(request, env, ctx) {
    const cors = resolveCors(request, env);
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      if (!cors.allowed) return json({ error: 'Origin not allowed.' }, 403, cors);
      const headers = baseHeaders(cors, 0);
      headers.set('Access-Control-Allow-Methods', 'GET, OPTIONS');
      headers.set('Access-Control-Allow-Headers', 'Content-Type, Accept');
      headers.set('Access-Control-Max-Age', '86400');
      return new Response(null, { status: 204, headers });
    }

    if (!cors.allowed) return json({ error: 'Origin not allowed.' }, 403, cors);
    if (request.method !== 'GET') return json({ error: 'Method not allowed. Use GET.' }, 405, cors, { Allow: 'GET, OPTIONS' });

    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (path === '/' || path === '/health') {
        return json({
          ok: true,
          service: 'european-football-live-proxy',
          configured: Boolean(env.API_FOOTBALL_KEY),
          allowedLeagues: ALLOWED_LEAGUES,
          time: new Date().toISOString()
        }, 200, cors);
      }

      if (!path.startsWith('/api/')) throw new HttpError(404, 'Endpoint not found.');
      if (!env.API_FOOTBALL_KEY) {
        throw new HttpError(500, 'Worker is not configured: add the API_FOOTBALL_KEY secret in Cloudflare.');
      }

      if (path === '/api/fixtures') return await handleFixtures(url, env, ctx, cors);
      if (path === '/api/standings') return await handleStandings(url, env, ctx, cors);
      if (path === '/api/fixture-details') return await handleFixtureDetails(url, env, ctx, cors);
      if (path === '/api/team-last') return await handleTeamLast(url, env, ctx, cors);
      throw new HttpError(404, 'Endpoint not found.');
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 502;
      const message = (err && err.message) || 'Unexpected worker error.';
      if (status >= 500) console.error('[worker]', path, message);
      return json({ error: message, code: status }, status, cors);
    }
  }
};

/* --------------------------------------------------------------------------
   CORS + response helpers
   -------------------------------------------------------------------------- */
function resolveCors(request, env) {
  const configured = String(env.ALLOWED_ORIGIN || '*').split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  const requestOrigin = request.headers.get('Origin') || '';
  if (configured.includes('*')) return { allowed: true, header: '*' };
  if (!requestOrigin) return { allowed: true, header: null }; // non-browser clients (curl, health checks)
  if (configured.includes(requestOrigin)) return { allowed: true, header: requestOrigin };
  return { allowed: false, header: null };
}

function baseHeaders(cors, ttlSeconds) {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer'
  });
  if (cors && cors.header) headers.set('Access-Control-Allow-Origin', cors.header);
  if (!cors || cors.header !== '*') headers.set('Vary', 'Origin');
  if (ttlSeconds > 0) headers.set('Cache-Control', 'public, max-age=' + ttlSeconds);
  else headers.set('Cache-Control', 'no-store');
  return headers;
}

function json(payload, status, cors, extraHeaders) {
  const headers = baseHeaders(cors, 0);
  if (extraHeaders) Object.keys(extraHeaders).forEach(function (key) { headers.set(key, extraHeaders[key]); });
  return new Response(JSON.stringify(payload), { status: status || 200, headers: headers });
}

function jsonText(text, status, cors) {
  return new Response(text, { status: status || 200, headers: baseHeaders(cors, 0) });
}

/* --------------------------------------------------------------------------
   Validation helpers
   -------------------------------------------------------------------------- */
function parseSeason(raw, env) {
  const value = raw == null || raw === '' ? String(env.SEASON || '2026') : String(raw);
  if (!/^\d{4}$/.test(value)) throw new HttpError(400, 'Invalid season. Expected a four-digit year such as 2026.');
  const season = Number(value);
  if (season < 2010 || season > 2100) throw new HttpError(400, 'Season is out of range.');
  return season;
}

function parseLeagueList(raw, env) {
  if (raw == null || raw === '') {
    if (env.LEAGUES) return parseLeagueList(env.LEAGUES, {});
    return ALLOWED_LEAGUES.slice();
  }
  const parts = String(raw).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  if (!parts.length || parts.length > 10) throw new HttpError(400, 'Invalid leagues parameter.');
  const ids = [];
  for (const part of parts) {
    if (!/^\d+$/.test(part)) throw new HttpError(400, 'Invalid leagues parameter.');
    const id = Number(part);
    if (ALLOWED_LEAGUES.indexOf(id) === -1) throw new HttpError(400, 'League ' + id + ' is not allowed by this worker.');
    if (ids.indexOf(id) === -1) ids.push(id);
  }
  return ids;
}

function parseLeague(raw) {
  if (raw == null || !/^\d+$/.test(String(raw))) throw new HttpError(400, 'Invalid or missing league id.');
  const id = Number(raw);
  if (ALLOWED_LEAGUES.indexOf(id) === -1) throw new HttpError(400, 'League ' + id + ' is not allowed by this worker.');
  return id;
}

function parseDate(raw, label) {
  const value = String(raw || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw new HttpError(400, 'Invalid or missing ' + label + '. Expected YYYY-MM-DD.');
  const date = new Date(value + 'T00:00:00Z');
  if (isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) throw new HttpError(400, 'Invalid ' + label + '.');
  return value;
}

function parseTimezone(raw) {
  if (raw == null || raw === '') return undefined;
  const value = String(raw);
  if (value.length > 64 || !/^[A-Za-z0-9_+\-\/]+$/.test(value)) throw new HttpError(400, 'Invalid timezone parameter.');
  return value;
}

function parseId(raw, label) {
  const value = String(raw || '');
  if (!/^\d{1,12}$/.test(value)) throw new HttpError(400, 'Invalid or missing ' + label + '.');
  return value;
}

function parseLast(raw, fallback, max) {
  if (raw == null || raw === '') return fallback;
  if (!/^\d{1,2}$/.test(String(raw))) throw new HttpError(400, 'Invalid last parameter.');
  return Math.max(1, Math.min(Number(raw), max || 10));
}

/* --------------------------------------------------------------------------
   API-Football upstream fetch
   -------------------------------------------------------------------------- */
function hasApiErrors(errors) {
  if (!errors) return false;
  if (Array.isArray(errors)) return errors.length > 0;
  if (typeof errors === 'string') return errors.trim().length > 0;
  if (typeof errors === 'object') return Object.keys(errors).length > 0;
  return false;
}

function describeApiErrors(errors) {
  if (!errors) return '';
  if (Array.isArray(errors)) return errors.map(String).join('; ');
  if (typeof errors === 'string') return errors;
  if (typeof errors === 'object') return Object.keys(errors).map(function (k) { return k + ': ' + errors[k]; }).join('; ');
  return String(errors);
}

async function footballFetch(env, endpoint, params) {
  const host = String(env.API_FOOTBALL_HOST || DEFAULT_HOST).replace(/^https?:\/\//, '').replace(/\/+$/, '');
  const url = new URL('https://' + host + '/' + endpoint.replace(/^\/+/, ''));
  Object.keys(params || {}).forEach(function (key) {
    const value = params[key];
    if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, String(value));
  });

  const headers = { 'Accept': 'application/json', 'x-apisports-key': env.API_FOOTBALL_KEY };
  if (host.indexOf('rapidapi') !== -1) {
    headers['x-rapidapi-key'] = env.API_FOOTBALL_KEY;
    headers['x-rapidapi-host'] = host;
  }

  let response;
  try {
    response = await fetch(url.toString(), { method: 'GET', headers: headers, redirect: 'follow' });
  } catch (err) {
    throw new HttpError(502, 'Could not reach API-Football. Please try again shortly.');
  }

  const text = await response.text();
  let data;
  try { data = JSON.parse(text); } catch (err) { throw new HttpError(502, 'API-Football returned a non-JSON response (HTTP ' + response.status + ').'); }

  if (!response.ok) {
    const detail = describeApiErrors(data && data.errors) || (data && data.message) || ('HTTP ' + response.status);
    throw new HttpError(502, 'API-Football request failed: ' + String(detail).slice(0, 240));
  }
  if (hasApiErrors(data && data.errors)) {
    throw new HttpError(502, 'API-Football error: ' + describeApiErrors(data.errors).slice(0, 240));
  }
  return data;
}

/* --------------------------------------------------------------------------
   Edge cache (Cache API). Stores raw JSON text without CORS headers, then
   wraps each response with the correct CORS headers for the caller.
   -------------------------------------------------------------------------- */
function canonicalRequest(url, params) {
  const key = new URL(url.origin + url.pathname);
  Object.keys(params).sort().forEach(function (name) {
    const value = params[name];
    if (value !== undefined && value !== null && value !== '') key.searchParams.set(name, String(value));
  });
  return new Request(key.toString(), { method: 'GET' });
}

async function cachedJson(cacheRequest, ctx, ttl, loader) {
  const cache = (typeof caches !== 'undefined' && caches.default) ? caches.default : null;
  if (cache) {
    try {
      const hit = await cache.match(cacheRequest);
      if (hit) return await hit.text();
    } catch (err) { /* cache failures should never break the request */ }
  }

  const payload = await loader();
  const text = JSON.stringify(payload);

  if (cache && ttl > 0) {
    try {
      const stored = new Response(text, {
        headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=' + ttl }
      });
      ctx.waitUntil(cache.put(cacheRequest, stored));
    } catch (err) { /* ignore cache put errors */ }
  }
 async function handleFixtures(url, env, ctx, cors) {
  const date = parseDate(url.searchParams.get('date'), 'date');
  const season = parseSeason(url.searchParams.get('season'), env);
  const leagues = parseLeagueList(url.searchParams.get('leagues'), env);
  const timezone = parseTimezone(url.searchParams.get('timezone'));
  const ttl = envTtl(env, 'FIXTURES_TTL', 180);

  const cacheRequest = canonicalRequest(url, { date: date, leagues: leagues.join(','), season: season, timezone: timezone || '' });
  const text = await cachedJson(cacheRequest, ctx, ttl, async function () {
    const response = [];
    for (let i = 0; i < leagues.length; i++) {
      const leagueId = leagues[i];
      const part = await footballFetch(env, 'fixtures', { date: date, league: leagueId, season: season, timezone: timezone });
      if (part && Array.isArray(part.response)) response.push.apply(response, part.response);
      if (i < leagues.length - 1) await new Promise(function (r) { setTimeout(r, 450); });
    }
    return {
      get: 'fixtures',
      parameters: { date: date, leagues: leagues, season: season, timezone: timezone || 'UTC' },
      results: response.length,
      response: response,
      errors: []
    };
  });
  return jsonText(text, 200, cors);
}

async function handleStandings(url, env, ctx, cors) {
  const league = parseLeague(url.searchParams.get('league'));
  const season = parseSeason(url.searchParams.get('season'), env);
  const ttl = envTtl(env, 'STANDINGS_TTL', 1800);
      parameters: { date: date, leagues: leagues, season: season, timezone: timezone || 'UTC' },
      results: response.length,
      response: response,
      errors: []
    };
  });
  return jsonText(text, 200, cors);
}

/* --------------------------------------------------------------------------
   Route: /api/standings
   -------------------------------------------------------------------------- */
async function handleStandings(url, env, ctx, cors) {
  const league = parseLeague(url.searchParams.get('league'));
  const season = parseSeason(url.searchParams.get('season'), env);
  const ttl = envTtl(env, 'STANDINGS_TTL', 300);

  const cacheRequest = canonicalRequest(url, { league: league, season: season });
  const text = await cachedJson(cacheRequest, ctx, ttl, async function () {
    const payload = await footballFetch(env, 'standings', { league: league, season: season });
    return {
      get: 'standings',
      parameters: { league: league, season: season },
      results: payload && payload.response ? payload.response.length : 0,
      response: (payload && payload.response) || [],
      errors: []
    };
  });
  return jsonText(text, 200, cors);
}

/* --------------------------------------------------------------------------
   Route: /api/fixture-details — aggregated events + statistics
   API-Football doesn't expose shot/corner coordinates; if you have a provider
   extension, add `shots` and `corners` arrays to the returned object below
   with { team|side, player, minute, x, y, ... } and the client will use them.
   -------------------------------------------------------------------------- */
async function handleFixtureDetails(url, env, ctx, cors) {
  const fixtureId = parseId(url.searchParams.get('id'), 'fixture id');
  const ttl = envTtl(env, 'DETAILS_TTL', 25);

  const cacheRequest = canonicalRequest(url, { id: fixtureId });
  const text = await cachedJson(cacheRequest, ctx, ttl, async function () {
    const results = await Promise.allSettled([
      footballFetch(env, 'fixtures/events', { fixture: fixtureId }),
      footballFetch(env, 'fixtures/statistics', { fixture: fixtureId })
    ]);
    const eventsOk = results[0].status === 'fulfilled';
    const statsOk = results[1].status === 'fulfilled';
    if (!eventsOk && !statsOk) {
      throw new HttpError(502, 'Could not load fixture events or statistics from API-Football.');
    }
    return {
      fixtureId: Number(fixtureId),
      events: eventsOk ? (results[0].value.response || []) : [],
      statistics: statsOk ? (results[1].value.response || []) : [],
      shots: [],
      corners: [],
      partial: !eventsOk || !statsOk
    };
  });
  return jsonText(text, 200, cors);
}

/* --------------------------------------------------------------------------
   Route: /api/team-last — recent fixtures for lazy form-match popovers
   -------------------------------------------------------------------------- */
async function handleTeamLast(url, env, ctx, cors) {
  const team = parseId(url.searchParams.get('team'), 'team id');
  const leagueParam = url.searchParams.get('league');
  const league = leagueParam ? parseLeague(leagueParam) : undefined;
  const season = parseSeason(url.searchParams.get('season'), env);
  const last = parseLast(url.searchParams.get('last'), 5, 10);
  const ttl = envTtl(env, 'TEAM_LAST_TTL', 120);

  const cacheRequest = canonicalRequest(url, { team: team, league: league || '', season: season, last: last });
  const text = await cachedJson(cacheRequest, ctx, ttl, async function () {
    const payload = await footballFetch(env, 'fixtures', {
      team: team, league: league, season: season, last: last, timezone: 'UTC'
    });
    return {
      get: 'fixtures',
      parameters: { team: Number(team), league: league, season: season, last: last },
      results: payload && payload.response ? payload.response.length : 0,
      response: (payload && payload.response) || [],
      errors: []
    };
  });
  return jsonText(text, 200, cors);
}
