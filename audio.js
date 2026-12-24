/* ==========================================================================
   audio.js — Classical excerpt engine + SFX (Web Audio API / HTMLAudioElement)
   --------------------------------------------------------------------------
   • Clicking a LIVE match calls playClassical(): a 15–20 second Mozart or
     Beethoven excerpt. Closing the modal never stops it — only the excerpt's
     own duration, the mute button, or volume = 0 does.
   • Playlist lives in config.js (PLAYLIST). Entries with a real .mp3 URL use
     HTMLAudioElement; empty/failed URLs fall back to a synthesized motif.
   • Goal & full-time whistle SFX are synthesized and routed through the same
     master volume.
   ========================================================================== */
(function (global) {
  'use strict';

  const FT = global.FT = global.FT || {};
  const CONFIG = FT.CONFIG || {};
  const AUDIO_CFG = CONFIG.AUDIO || {};
  const STORAGE_KEY = 'ft.audio.v1';

  const state = {
    ctx: null,
    master: null,
    compressor: null,
    volume: clamp(Number(AUDIO_CFG.defaultVolume) || 0.55, 0, 1),
    muted: false,
    lastNonZeroVolume: 0.55,
    playlistIndex: 0,
    active: null,           // current classical playback controller
    ui: { btn: null, slider: null, label: null }
  };

  /* --------------------------------------------------------------------------
     Tiny helpers
     -------------------------------------------------------------------------- */
  function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
  function faDigits(value) { return String(value).replace(/\d/g, function (d) { return '۰۱۲۳۴۵۶۷۸۹'[d]; }); }
  function isAudible() { return !state.muted && state.volume > 0.001; }
  function trackDuration(entry) {
    const fallback = Number(AUDIO_CFG.trackDuration) || 18;
    return clamp(Number(entry && entry.duration) || fallback, 15, 20);
  }
  function fadeDuration() { return clamp(Number(AUDIO_CFG.fadeOutSeconds) || 1.5, 0.4, 3); }

  const NOTE_INDEX = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  function noteToFreq(note) {
    const m = /^([A-G]#?)(-?\d)$/.exec(String(note));
    if (!m) return 440;
    const midi = 12 * (parseInt(m[2], 10) + 1) + NOTE_INDEX[m[1]];
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  /* --------------------------------------------------------------------------
     Persistence + UI (mute button, volume slider, percentage label)
     -------------------------------------------------------------------------- */
  function loadPrefs() {
    try {
      const raw = global.localStorage && global.localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (typeof saved.volume === 'number' && isFinite(saved.volume)) {
        state.volume = clamp(saved.volume, 0, 1);
        if (state.volume > 0.001) state.lastNonZeroVolume = state.volume;
      }
      if (typeof saved.muted === 'boolean') state.muted = saved.muted;
    } catch (e) { /* storage unavailable / privacy mode */ }
  }

  function savePrefs() {
    try {
      if (global.localStorage) global.localStorage.setItem(STORAGE_KEY, JSON.stringify({ volume: state.volume, muted: state.muted }));
    } catch (e) { /* ignore */ }
  }

  function updateUI() {
    const ui = state.ui;
    const effectivelyMuted = !isAudible();
    if (ui.btn) {
      ui.btn.classList.toggle('is-muted', effectivelyMuted);
      ui.btn.setAttribute('aria-pressed', effectivelyMuted ? 'true' : 'false');
      ui.btn.setAttribute('aria-label', effectivelyMuted ? 'وصل صدا' : 'قطع صدا');
      ui.btn.title = effectivelyMuted ? 'وصل صدا' : 'قطع صدا';
    }
    const percent = Math.round(state.volume * 100);
    if (ui.slider && document.activeElement !== ui.slider) ui.slider.value = String(percent);
    if (ui.label) ui.label.textContent = faDigits(percent) + '٪';
  }

  function applyMasterGain(smooth) {
    if (!state.ctx || !state.master) return;
    const target = state.muted ? 0 : state.volume;
    const now = state.ctx.currentTime;
    try {
      state.master.gain.cancelScheduledValues(now);
      state.master.gain.setTargetAtTime(target, now, smooth === false ? 0.005 : 0.02);
    } catch (e) { state.master.gain.value = target; }
  }

  function bindUI() {
    const btn = document.getElementById('audioMuteBtn');
    const slider = document.getElementById('volumeSlider');
    const label = document.getElementById('volumeValue');
    state.ui = { btn: btn, slider: slider, label: label };

    if (btn) {
      btn.addEventListener('click', function () {
        unlock();
        toggleMute();
      });
    }
    if (slider) {
      slider.value = String(Math.round(state.volume * 100));
      slider.addEventListener('input', function () {
        unlock();
        setVolume(clamp(Number(slider.value) / 100, 0, 1));
      });
    }
    updateUI();
  }

  function setVolume(value) {
    const v = clamp(Number(value) || 0, 0, 1);
    state.volume = v;
    if (v > 0.001) {
      state.lastNonZeroVolume = v;
      if (state.muted) state.muted = false; // dragging the slider up un-mutes naturally
    }
    if (v <= 0.001) stopActive(0.05);       // volume 0 may stop the classical excerpt
    if (state.active && state.active.kind === 'mp3' && state.active.el && isAudible()) {
      try { state.active.el.muted = false; state.active.syncVolume(); } catch (e) { /* ignore */ }
    }
    applyMasterGain();
    updateUI();
    savePrefs();
  }

  function toggleMute() {
    const effectivelyMuted = !isAudible();
    if (effectivelyMuted) {
      state.muted = false;
      if (state.volume <= 0.001) state.volume = clamp(state.lastNonZeroVolume || 0.55, 0.05, 1);
      applyMasterGain();
      updateUI();
      savePrefs();
    } else {
      state.muted = true;
      stopActive(0.08);                     // explicit mute stops the excerpt
      applyMasterGain();
      updateUI();
      savePrefs();
    }
  }

  /* --------------------------------------------------------------------------
     AudioContext + master chain (created lazily, resumed on user gestures)
     -------------------------------------------------------------------------- */
  function ensureAudio() {
    if (state.ctx) {
      if (state.ctx.state === 'suspended') {
        try { state.ctx.resume().catch(function () {}); } catch (e) { /* ignore */ }
      }
      return state.ctx;
    }
    const AC = global.AudioContext || global.webkitAudioContext;
    if (!AC) return null;
    try {
      const ctx = new AC({ latencyHint: 'interactive' });
      const master = ctx.createGain();
      master.gain.value = state.muted ? 0 : state.volume;
      const compressor = ctx.createDynamicsCompressor();
      compressor.threshold.value = -16;
      compressor.knee.value = 18;
      compressor.ratio.value = 3.2;
      compressor.attack.value = 0.006;
      compressor.release.value = 0.25;
      master.connect(compressor);
      compressor.connect(ctx.destination);
      state.ctx = ctx;
      state.master = master;
      state.compressor = compressor;
      return ctx;
    } catch (e) {
      return null;
    }
  }

  function unlock() {
    const ctx = ensureAudio();
    if (ctx && ctx.state === 'suspended') {
      try { ctx.resume().catch(function () {}); } catch (e) { /* ignore */ }
    }
  }

  function installUnlockListeners() {
    ['pointerdown', 'keydown', 'touchstart'].forEach(function (evt) {
      global.addEventListener(evt, unlock, { passive: true, capture: true });
    });
    ['pointerdown', 'keydown'].forEach(function (evt) {
      document.addEventListener(evt, unlock, { passive: true, capture: true });
    });
  }

  /* --------------------------------------------------------------------------
     Active playback management
     -------------------------------------------------------------------------- */
  function stopActive(fadeMs) {
    const active = state.active;
    if (!active) return;
    state.active = null;
    try { active.stop(typeof fadeMs === 'number' ? fadeMs : 0); } catch (e) { /* ignore */ }
  }

  function announceTrack(entry, isSynth) {
    try {
      global.dispatchEvent(new CustomEvent('ft:classical', {
        detail: { title: entry.title || 'Classical excerpt', composer: entry.composer || '', synth: isSynth }
      }));
    } catch (e) { /* older browsers */ }
  }

  /* --------------------------------------------------------------------------
     Public: playClassical — 15–20s excerpt, independent of any modal
     -------------------------------------------------------------------------- */
  function playClassical() {
    unlock();
    if (!isAudible()) return;
    const playlist = Array.isArray(CONFIG.PLAYLIST) ? CONFIG.PLAYLIST : [];
    if (!playlist.length) return;

    const entry = playlist[state.playlistIndex % playlist.length];
    state.playlistIndex = (state.playlistIndex + 1) % playlist.length;

    stopActive(180); // a new live click replaces a previous excerpt gently
    const duration = trackDuration(entry);

    if (entry.url) playMp3(entry, duration);
    else playSynth(entry, duration);
  }

  /* --------------------------------------------------------------------------
     MP3 path (external URL from config.js) with smooth end fade + fallback
     -------------------------------------------------------------------------- */
  function playMp3(entry, duration) {
    const fadeSec = fadeDuration();
    const el = new Audio();
    el.preload = 'auto';
    el.volume = clamp(state.volume, 0, 1);
    el.muted = state.muted;

    let cancelled = false, started = false, finished = false, usingFallback = false;
    const timers = [];
    const intervalMs = 60;

    function clearTimers() { timers.forEach(function (id) { clearTimeout(id); clearInterval(id); }); timers.length = 0; }

    const controller = {
      kind: 'mp3', el: el, fadeFactor: 1,
      syncVolume: function () { el.volume = clamp(state.volume * controller.fadeFactor, 0, 1); el.muted = state.muted; },
      stop: function (fadeMs) {
        cancelled = true;
        clearTimers();
        const ms = Math.max(0, Number(fadeMs) || 0);
        if (ms <= 20) { teardown(); return; }
        const from = controller.fadeFactor, startedAt = Date.now();
        const id = setInterval(function () {
          const t = clamp((Date.now() - startedAt) / ms, 0, 1);
          controller.fadeFactor = from * (1 - t);
          controller.syncVolume();
          if (t >= 1) { clearInterval(id); teardown(); }
        }, 30);
        timers.push(id);
      }
    };

    function teardown() {
      clearTimers();
      try { el.pause(); } catch (e) { /* ignore */ }
      try { el.removeAttribute('src'); el.load(); } catch (e) { /* ignore */ }
    }

    state.active = controller;

    function beginPlayback() {
      if (cancelled || started) return;
      started = true;
      let playPromise;
      try { playPromise = el.play(); } catch (e) { playPromise = Promise.reject(e); }
      Promise.resolve(playPromise).then(function () {
        if (cancelled) { teardown(); return; }
        const durationMs = duration * 1000;
        const fadeMs = fadeSec * 1000;
        timers.push(setTimeout(startFade, Math.max(0, durationMs - fadeMs)));
        timers.push(setTimeout(function () {
          if (cancelled) return;
          finished = true;
          if (state.active === controller) state.active = null;
          teardown();
        }, durationMs));
      }).catch(function () {
        if (cancelled || finished) return;
        failedToFallback();
      });
    }

    function failedToFallback() {
      if (cancelled || usingFallback) return;
      usingFallback = true;
      clearTimers();
      try { el.pause(); } catch (e) { /* ignore */ }
      if (state.active === controller) state.active = null;
      if (!isAudible()) return;
      // Re-use the fallback synth only if no newer track has replaced this one
      if (state.active) return;
      playSynth(entry, duration);
    }

    function startFade() {
      if (cancelled) return;
      const fadeMs = fadeSec * 1000;
      const fadeStart = Date.now();
      const id = setInterval(function () {
        if (cancelled) { clearInterval(id); return; }
        const t = clamp((Date.now() - fadeStart) / fadeMs, 0, 1);
        controller.fadeFactor = 1 - t;
        controller.syncVolume();
        if (t >= 1) clearInterval(id);
      }, intervalMs);
      timers.push(id);
    }

    el.addEventListener('canplay', beginPlayback, { once: true });
    el.addEventListener('loadedmetadata', beginPlayback, { once: true });
    el.addEventListener('error', function () {
      if (!started && !cancelled) failedToFallback();
    }, { once: true });
    // If metadata takes too long, try play() anyway; failures fall back to synth.
    timers.push(setTimeout(beginPlayback, 3600));

    try { el.src = entry.url; el.load(); } catch (e) { failedToFallback(); }
  }

  /* --------------------------------------------------------------------------
     Synth fallback scores (public-domain motifs, arranged gently)
     Each melody item = [note, beats]; '-' means a short rest.
     -------------------------------------------------------------------------- */
  const CHORDS = {
    C: ['C3', 'G3', 'E4'],
    G: ['G2', 'D3', 'B3'],
    D: ['D3', 'A3', 'F#4'],
    Am: ['A2', 'E3', 'C4'],
    E: ['E2', 'B2', 'G#3']
  };

  const SYNTHS = {
    /* Beethoven — Ode to Joy (C major) */
    ode: {
      tempo: 0.60, beats: 8, bright: false, velocity: 0.95,
      melody: [
        ['E4', 0.5], ['E4', 0.5], ['F4', 0.5], ['G4', 0.5],
        ['G4', 0.5], ['F4', 0.5], ['E4', 0.5], ['D4', 0.5],
        ['C4', 0.5], ['C4', 0.5], ['D4', 0.5], ['E4', 0.75], ['E4', 0.25],
        ['D4', 0.5], ['D4', 1.0]
      ],
      chords: [['C', 2], ['G', 2], ['C', 2], ['G', 1], ['C', 1]]
    },
    /* Mozart — Rondo alla Turca motif (A minor) */
    turkish: {
      tempo: 0.52, beats: 6, bright: true, velocity: 0.92,
      melody: [
        ['B4', 0.25], ['A4', 0.25], ['G#4', 0.25], ['A4', 0.25],
        ['C5', 0.5], ['D5', 0.25], ['C5', 0.25], ['B4', 0.25], ['C5', 0.25],
        ['E5', 0.5], ['F5', 0.25], ['E5', 0.25], ['D#5', 0.25], ['E5', 0.25],
        ['B4', 0.25], ['A4', 0.25], ['G#4', 0.25], ['A4', 0.25],
        ['B4', 0.25], ['E5', 0.25], ['A4', 0.5]
      ],
      chords: [['Am', 2], ['E', 1], ['Am', 1], ['E', 1], ['Am', 1]]
    },
    /* Mozart — Eine kleine Nachtmusik opening (G major) */
    nachtmusik: {
      tempo: 0.46, beats: 8, bright: false, velocity: 0.95,
      melody: [
        ['G4', 0.5], ['D4', 0.5], ['G4', 0.5], ['D4', 0.5],
        ['G4', 0.25], ['B4', 0.25], ['D5', 0.5], ['C5', 0.25], ['A4', 0.25], ['B4', 0.5],
        ['C5', 0.25], ['A4', 0.25], ['B4', 0.25], ['C5', 0.25], ['D5', 0.5], ['G5', 0.5],
        ['F#5', 0.25], ['G5', 0.25], ['D5', 0.25], ['B4', 0.25], ['G4', 1.0]
      ],
      chords: [['G', 2], ['G', 1], ['D', 1], ['C', 1], ['D', 1], ['D', 1], ['G', 1]]
    }
  };

  /* Beethoven — Moonlight Sonata (Op. 27 No. 2) triplet arpeggio adaptation */
  const MOONLIGHT_BARS = [
    { arp: ['G#3', 'C#4', 'E4'], bass: 'C#3', melody: [['G#4', 0], ['G#4', 6]] },
    { arp: ['G#3', 'C#4', 'E4'], bass: 'C#3', melody: [['G#4', 0], ['A4', 6]] },
    { arp: ['A3', 'C#4', 'E4'], bass: 'A2', melody: [['A4', 0], ['G#4', 6]] },
    { arp: ['G#3', 'C4', 'D#4'], bass: 'G#2', melody: [['G#4', 0], ['G#4', 6]] },
    { arp: ['G#3', 'C#4', 'E4'], bass: 'C#3', melody: [['G#4', 0], ['G#4', 6]] },
    { arp: ['G#3', 'C#4', 'E4'], bass: 'C#3', melody: [['G#4', 0], ['G#4', 6]] }
  ];

  /* --------------------------------------------------------------------------
     Synth fallback player (Web Audio). Schedules the whole excerpt up-front
     and fades its output bus over the final 1.5 seconds.
     -------------------------------------------------------------------------- */
  function playSynth(entry, duration) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const fadeSec = fadeDuration();
    const startAt = ctx.currentTime + 0.07;
    const endAt = startAt + duration;
    const fadeStart = Math.max(ctx.currentTime, endAt - fadeSec);
    const patternKey = entry.synth || entry.synthKey || 'ode';
    const pattern = SYNTHS[patternKey] || null;

    /* Output bus: all dry + wet signal passes through it, so fading it is clean */
    const out = ctx.createGain();
    out.gain.setValueAtTime(1, startAt);
    out.gain.setValueAtTime(1, fadeStart);
    out.gain.linearRampToValueAtTime(0.0001, endAt);
    out.connect(state.master);

    const extras = [];
    const sources = [];

    /* Soft feedback-delay "hall" for a mysterious twilight ambience */
    let delayInput = null;
    try {
      delayInput = ctx.createDelay(1.0);
      delayInput.delayTime.value = patternKey === 'turkish' ? 0.24 : 0.32;
      const feedback = ctx.createGain(); feedback.gain.value = 0.24;
      const damp = ctx.createBiquadFilter(); damp.type = 'lowpass'; damp.frequency.value = 2100;
      const wet = ctx.createGain(); wet.gain.value = 0.2;
      delayInput.connect(damp); damp.connect(feedback); feedback.connect(delayInput);
      damp.connect(wet); wet.connect(out);
      extras.push(delayInput, feedback, damp, wet);
    } catch (e) { delayInput = null; }

    function connectVoice(gainNode, sendAmount) {
      gainNode.connect(out);
      if (!delayInput) return;
      if (sendAmount === undefined || sendAmount >= 0.99) { gainNode.connect(delayInput); return; }
      const send = ctx.createGain(); send.gain.value = sendAmount;
      gainNode.connect(send); send.connect(delayInput); extras.push(send);
    }

    function scheduleLead(note, when, durSec, velocity, bright, opts) {
      opts = opts || {};
      const freq = noteToFreq(note);
      const peak = (opts.peak !== undefined ? opts.peak : 0.105) * (velocity === undefined ? 1 : velocity);
      const ring = opts.ring !== undefined ? opts.ring : (bright ? Math.max(0.18, durSec * 0.95) : Math.max(0.42, durSec * 1.75 + 0.25));
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, when);
      g.gain.linearRampToValueAtTime(peak, when + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, when + ring);

      const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = freq;
      const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2.003;
      const g2 = ctx.createGain(); g2.gain.value = bright ? 0.24 : 0.18;
      o1.connect(g); o2.connect(g2); g2.connect(g);
      sources.push(o1, o2);
      o1.start(when); o2.start(when);
      o1.stop(when + ring + 0.05); o2.stop(when + ring + 0.05);

      if (bright) {
        const o3 = ctx.createOscillator(); o3.type = 'sine'; o3.frequency.value = freq * 3.0;
        const g3 = ctx.createGain(); g3.gain.value = 0.06;
        o3.connect(g3); g3.connect(g); sources.push(o3);
        o3.start(when); o3.stop(when + ring + 0.05);
      }
      connectVoice(g, 0.85);
    }

    function schedulePad(notes, when, durSec, level) {
      const len = Math.max(0.35, durSec);
      notes.forEach(function (note, i) {
        const freq = noteToFreq(note);
        const peak = (level !== undefined ? level : 0.03) / (1 + i * 0.3);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, when);
        g.gain.linearRampToValueAtTime(peak, when + 0.26);
        g.gain.setValueAtTime(peak, when + Math.max(0.3, len - 0.22));
        g.gain.linearRampToValueAtTime(0.0001, when + len + 0.28);
        const o = ctx.createOscillator(); o.type = i === 0 ? 'sine' : 'triangle'; o.frequency.value = freq;
        o.connect(g);
        connectVoice(g, 0.5);
        sources.push(o); o.start(when); o.stop(when + len + 0.32);
      });
    }

    function schedulePattern(pat) {
      const tempo = pat.tempo;
      const cycleLen = pat.beats * tempo;
      let cycle = 0;
      while (startAt + cycle * cycleLen < endAt - 0.25 && cycle < 14) {
        const base = startAt + cycle * cycleLen;

        let cursor = base;
        pat.chords.forEach(function (chord) {
          const chordNotes = CHORDS[chord[0]] || CHORDS.C;
          const chordDur = chord[1] * tempo;
          if (cursor < endAt - 0.2) schedulePad(chordNotes, cursor, chordDur, 0.031);
          cursor += chordDur;
        });

        cursor = base;
        pat.melody.forEach(function (item) {
          const note = item[0], beats = item[1];
          const durSec = beats * tempo;
          if (note !== '-' && cursor < endAt - 0.2) {
            scheduleLead(note, cursor, durSec, pat.velocity || 1, !!pat.bright);
          }
          cursor += durSec;
        });
        cycle++;
      }
    }

    function scheduleMoonlight() {
      const step = 0.27;
      const barLen = step * 12;
      let barIndex = 0;
      while (startAt + barIndex * barLen < endAt - 0.25 && barIndex < 10) {
        const bar = MOONLIGHT_BARS[barIndex % MOONLIGHT_BARS.length];
        const barStart = startAt + barIndex * barLen;

        for (let s = 0; s < 12; s++) {
          const when = barStart + s * step;
          if (when >= endAt - 0.18) break;
          const accent = s % 3 === 0 ? 0.95 : 0.72;
          scheduleLead(bar.arp[s % bar.arp.length], when, step, accent, false, { peak: 0.052, ring: 0.9 });
        }
        bar.melody.forEach(function (m) {
          const when = barStart + m[1] * step;
          if (when < endAt - 0.3) scheduleLead(m[0], when, 0.6, 0.72, false, { peak: 0.072, ring: 2.15 });
        });
        schedulePad([bar.bass], barStart, Math.min(barLen, Math.max(0.5, endAt - barStart)), 0.05);
        barIndex++;
      }
    }

    if (pattern) schedulePattern(pattern);
    else scheduleMoonlight();

    let cleaned = false;
    function cleanup() {
      if (cleaned) return;
      cleaned = true;
      clearTimeout(naturalTimer);
      sources.forEach(function (src) {
        try { src.stop(); } catch (e) { /* already stopped */ }
        try { src.disconnect(); } catch (e) { /* ignore */ }
      });
      try { out.disconnect(); } catch (e) { /* ignore */ }
      extras.forEach(function (node) { try { node.disconnect(); } catch (e) { /* ignore */ } });
    }

    const naturalTimer = setTimeout(cleanup, duration * 1000 + 180);
    const controller = {
      kind: 'synth',
      stop: function (fadeMs) {
        const ms = Math.max(0, Number(fadeMs) || 0);
        const now = ctx.currentTime;
        try {
          out.gain.cancelScheduledValues(now);
          if (ms <= 25) out.gain.setValueAtTime(0.0001, now);
          else out.gain.setTargetAtTime(0.0001, now, ms / 3200);
        } catch (e) { /* ignore */ }
        setTimeout(cleanup, Math.max(30, ms + 140));
      }
    };
    state.active = controller;
    announceTrack(entry, true);
  }

  /* --------------------------------------------------------------------------
     Sound effects — distinct Goal celebration & Full-Time whistle
     -------------------------------------------------------------------------- */
  function makeNoiseBuffer(ctx, seconds) {
    const length = Math.max(1, Math.floor(ctx.sampleRate * seconds));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  function sfxTone(ctx, freq, when, dur, peak, type) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.linearRampToValueAtTime(peak, when + 0.018);
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    g.connect(state.master);

    const o1 = ctx.createOscillator(); o1.type = type || 'triangle'; o1.frequency.value = freq;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = freq * 2;
    const g2 = ctx.createGain(); g2.gain.value = 0.16;
    o1.connect(g); o2.connect(g2); g2.connect(g);
    o1.start(when); o2.start(when);
    o1.stop(when + dur + 0.05); o2.stop(when + dur + 0.05);
  }

  /* Rising C-major motif + soft crowd swell. Triggered when a live score rises. */
  function playGoal() {
    unlock();
    if (!isAudible()) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime + 0.03;

    try {
      const noise = ctx.createBufferSource();
      noise.buffer = makeNoiseBuffer(ctx, 1.9);
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass'; bp.Q.value = 0.7;
      bp.frequency.setValueAtTime(380, t);
      bp.frequency.linearRampToValueAtTime(880, t + 0.45);
      bp.frequency.linearRampToValueAtTime(640, t + 1.7);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(0.085, t + 0.24);
      ng.gain.setValueAtTime(0.075, t + 0.85);
      ng.gain.exponentialRampToValueAtTime(0.0001, t + 1.85);
      noise.connect(bp); bp.connect(ng); ng.connect(state.master);
      noise.start(t); noise.stop(t + 1.9);
    } catch (e) { /* noise is optional */ }

    const motif = [
      ['G4', 0.00, 0.55, 0.055], ['C5', 0.12, 0.55, 0.06],
      ['E5', 0.24, 0.62, 0.064], ['G5', 0.37, 0.72, 0.068], ['C6', 0.53, 1.05, 0.074]
    ];
    motif.forEach(function (item) { sfxTone(ctx, noteToFreq(item[0]), t + item[1], item[2], item[3], 'triangle'); });
    sfxTone(ctx, noteToFreq('C3'), t + 0.53, 0.8, 0.045, 'sine');
    sfxTone(ctx, noteToFreq('G3'), t + 0.53, 0.65, 0.03, 'sine');
  }

  /* Three-burst referee whistle. Triggered when a live match transitions to FT. */
  function playWhistle() {
    unlock();
    if (!isAudible()) return;
    const ctx = ensureAudio();
    if (!ctx) return;
    const t = ctx.currentTime + 0.03;
    const bursts = [[0, 0.34], [0.44, 0.34], [0.92, 0.82]];

    bursts.forEach(function (burst) {
      const when = t + burst[0], len = burst[1];
      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, when);
      env.gain.linearRampToValueAtTime(0.075, when + 0.025);
      env.gain.setValueAtTime(0.075, when + len - 0.07);
      env.gain.exponentialRampToValueAtTime(0.0001, when + len);
      env.connect(state.master);

      /* Fast trill (pea whistle character) */
      const lfo = ctx.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 36;
      const lfoGain = ctx.createGain(); lfoGain.gain.value = 0.016;
      lfo.connect(lfoGain); lfoGain.connect(env.gain);
      lfo.start(when); lfo.stop(when + len + 0.03);

      [[2480, 0.42], [2560, 0.42], [3310, 0.2]].forEach(function (tone) {
        const o = ctx.createOscillator(); o.type = 'sine';
        o.frequency.setValueAtTime(tone[0] * 0.975, when);
        o.frequency.linearRampToValueAtTime(tone[0], when + 0.035);
        const g = ctx.createGain(); g.gain.value = tone[1];
        o.connect(g); g.connect(env);
        o.start(when); o.stop(when + len + 0.05);
      });

      const breath = ctx.createBufferSource();
      breath.buffer = makeNoiseBuffer(ctx, len + 0.05);
      const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 1.6;
      const bg = ctx.createGain(); bg.gain.value = 0.028;
      breath.connect(bp); bp.connect(bg); bg.connect(env);
      breath.start(when); breath.stop(when + len + 0.03);
    });
  }

  /* --------------------------------------------------------------------------
     Boot + public API
     -------------------------------------------------------------------------- */
  function boot() {
    loadPrefs();
    bindUI();
    installUnlockListeners();
  }

  FT.Audio = {
    unlock: unlock,
    playClassical: playClassical,
    stopClassical: function () { stopActive(140); },
    playGoal: playGoal,
    playWhistle: playWhistle,
    toggleMute: toggleMute,
    setVolume: setVolume,
    getVolume: function () { return state.volume; },
    isMuted: function () { return !isAudible(); },
    getState: function () {
      const active = state.active;
      return { volume: state.volume, muted: state.muted, audible: isAudible(), activeKind: active ? active.kind : null };
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})(window);
