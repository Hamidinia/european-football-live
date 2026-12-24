/* ==========================================================================
   config.js — Editable application configuration
   --------------------------------------------------------------------------
   • WORKER_URL : Cloudflare Worker origin (no trailing slash). Leave empty or
                  set DEMO_MODE=true to run entirely on built-in demo data.
   • SEASON     : API-Football season year (2026 = season 2026/27).
   • PLAYLIST   : Add real .mp3 URLs below (15–20s classical excerpts).
                  Empty url => tasteful Web Audio synthesized fallback.
   ========================================================================== */
(function (global) {
  'use strict';

  const CONFIG = {
    /* ---------- Data source ---------- */
    WORKER_URL: '',                 // e.g. 'https://europe-football-api.your-name.workers.dev'
    DEMO_MODE: true,                // true: always demo | false: try Worker, fall back to demo automatically
    SEASON: 2026,
    REFRESH_MS: 30000,              // live polling interval (matches)
    STANDINGS_REFRESH_MS: 300000,   // standings refresh interval

    /* ---------- Five major European leagues ---------- */
    LEAGUES: [
      {
        id: 'pl', apiId: 39, mark: 'PL', code: 'ENG',
        nameFa: 'لیگ برتر انگلیس', shortFa: 'لیگ برتر', nameEn: 'Premier League',
        countryFa: 'انگلستان', countryEn: 'England',
        color: '#9b7bff', color2: '#5b3df5', glow: 'rgba(139, 92, 246, .45)'
      },
      {
        id: 'laliga', apiId: 140, mark: 'LL', code: 'ESP',
        nameFa: 'لالیگا اسپانیا', shortFa: 'لالیگا', nameEn: 'La Liga',
        countryFa: 'اسپانیا', countryEn: 'Spain',
        color: '#ff7a6b', color2: '#e33b3b', glow: 'rgba(255, 107, 91, .42)'
      },
      {
        id: 'seriea', apiId: 135, mark: 'SA', code: 'ITA',
        nameFa: 'سری آ ایتالیا', shortFa: 'سری آ', nameEn: 'Serie A',
        countryFa: 'ایتالیا', countryEn: 'Italy',
        color: '#58c7ff', color2: '#1b7de0', glow: 'rgba(74, 184, 255, .42)'
      },
      {
        id: 'bundesliga', apiId: 78, mark: 'BL', code: 'GER',
        nameFa: 'بوندس‌لیگا آلمان', shortFa: 'بوندس‌لیگا', nameEn: 'Bundesliga',
        countryFa: 'آلمان', countryEn: 'Germany',
        color: '#ff5d73', color2: '#c81e3a', glow: 'rgba(255, 93, 115, .42)'
      },
      {
        id: 'ligue1', apiId: 61, mark: 'L1', code: 'FRA',
        nameFa: 'لیگ ۱ فرانسه', shortFa: 'لیگ ۱', nameEn: 'Ligue 1',
        countryFa: 'فرانسه', countryEn: 'France',
        color: '#3ee6b0', color2: '#0e9f8a', glow: 'rgba(62, 230, 176, .4)'
      }
    ],

    /* ---------- Demo / UI limits ---------- */
    FORM_LENGTH: 5,
    MAX_EVENTS_RENDER: 40,
    SNOW: {
      maxParticles: 90,       // capped automatically on small screens
      mobileParticles: 34,
      speed: 18,              // pixels per second (gentle drift)
      opacity: 0.72
    },

    /* ---------- Audio ---------- */
    AUDIO: {
      defaultVolume: 0.55,
      trackDuration: 18,      // fallback synthesized excerpt length in seconds (keep 15–20)
      fadeOutSeconds: 1.5,
      sfxVolume: 0.8
    },

    /* ---------- Classical playlist (first live-click picks one, rotates) ----------
       Replace url with a direct .mp3/.ogg link you own or that is licensed for
       public use. If a URL fails to load, the synth fallback plays automatically.
       `synth` values: 'ode' | 'turkish' | 'nachtmusik' | 'moonlight'
    ------------------------------------------------------------------------- */
    PLAYLIST: [
      {
        title: 'Ode to Joy — Symphony No. 9',
        composer: 'Ludwig van Beethoven',
        url: '',
        synth: 'ode',
        duration: 18
      },
      {
        title: 'Rondo alla Turca — Piano Sonata No. 11',
        composer: 'Wolfgang Amadeus Mozart',
        url: '',
        synth: 'turkish',
        duration: 17
      },
      {
        title: 'Eine kleine Nachtmusik — Allegro',
        composer: 'Wolfgang Amadeus Mozart',
        url: '',
        synth: 'nachtmusik',
        duration: 18
      },
      {
        title: 'Moonlight Sonata — Adagio sostenuto',
        composer: 'Ludwig van Beethoven',
        url: '',
        synth: 'moonlight',
        duration: 19
      }
    ]
  };

  global.FOOTBALL_CONFIG = CONFIG;
  global.FT = global.FT || {};
  global.FT.CONFIG = CONFIG;
})(window);
