(function (global) {
  'use strict';

  const CONFIG = {
    WORKER_URL: 'https://hamidfootball.dh1847837.workers.dev',
    DEMO_MODE: false,
    SEASON: 2026,
    REFRESH_MS: 300000,
    STANDINGS_REFRESH_MS: 1800000,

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

    FORM_LENGTH: 5,
    MAX_EVENTS_RENDER: 40,
    SNOW: {
      maxParticles: 90,
      mobileParticles: 34,
      speed: 18,
      opacity: 0.72
    },

    AUDIO: {
      defaultVolume: 0.55,
      trackDuration: 18,
      fadeOutSeconds: 1.5,
      sfxVolume: 0.8
    },

    PLAYLIST: [
      { title: 'Ode to Joy — Symphony No. 9', composer: 'Ludwig van Beethoven', url: '', synth: 'ode', duration: 18 },
      { title: 'Rondo alla Turca — Piano Sonata No. 11', composer: 'Wolfgang Amadeus Mozart', url: '', synth: 'turkish', duration: 17 },
      { title: 'Eine kleine Nachtmusik — Allegro', composer: 'Wolfgang Amadeus Mozart', url: '', synth: 'nachtmusik', duration: 18 },
      { title: 'Moonlight Sonata — Adagio sostenuto', composer: 'Ludwig van Beethoven', url: '', synth: 'moonlight', duration: 19 }
    ]
  };

  global.FOOTBALL_CONFIG = CONFIG;
  global.FT = global.FT || {};
  global.FT.CONFIG = CONFIG;
})(window);
