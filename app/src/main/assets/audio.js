// Studio-grade Web Audio engine for Cheerful Pasca:
// Lookahead zero-dropout scheduler, 3-band mastering EQ, stereo reverb/delay, brickwall soft-limiter,
// smooth anti-click envelopes, and cached-parameter vehicle/SFX buses.
(function () {
  const MAX_CAR_V = 300;
  const MAX_BIKE_V = 480;

  let ctx = null;
  let mixBus = null;
  let musicGain = null;
  let musicDelayIn = null;
  let musicReverbIn = null;
  let engineBus = null;
  let sfxBus = null;
  let sirenGain = null;
  let sirenOsc = null;
  let screechGain = null;
  let windGain = null;

  // Dual-oscillator car & bike voices
  let engOsc1 = null;
  let engOsc2 = null;
  let engSub = null;
  let engFilter = null;
  let engPostFilter = null;
  let engGain = null;
  let turboOsc = null;
  let turboGain = null;

  // Cached noise buffers
  let noiseBuf = null;
  let hasPanner = false;

  // State
  let unlocked = false;
  let musicOn = true;
  let seqTimer = null;
  let nextNoteTime = 0;
  let stepIdx = 0;
  let currentRpm = 0.12;
  let currentGear = 1;
  let lastGear = 1;
  let shiftCutTimer = 0;
  let lastRideKind = null;
  let musicActiveIntensity = 0;
  let sidechainDuck = 1.0;

  // Cached parameter values (avoid 60 Hz setTargetAtTime churn that causes pumping/crackles)
  const lastP = {
    music: -1,
    engineBus: -1,
    engGain: -1,
    engFilter: -1,
    engPost: -1,
    eng1: -1,
    eng2: -1,
    engSub: -1,
    turboHz: -1,
    turboG: -1,
    sirenHz: -1,
    sirenG: -1,
    screech: -1,
    wind: -1,
  };

  function setSmooth(param, key, value, tc, eps) {
    if (!param || !ctx) return;
    if (Math.abs(lastP[key] - value) < eps) return;
    lastP[key] = value;
    try {
      param.setTargetAtTime(value, ctx.currentTime, tc);
    } catch (e) {}
  }

  function resetParamCache() {
    for (const k in lastP) lastP[k] = -1;
  }

  // High-energy Action-City Synthwave soundtrack at 124 BPM
  const STEP_SEC = 60 / 124 / 4; // ~0.12097s per 16th note
  const SCHED_INTERVAL_MS = 28; // check ~35×/sec
  const LOOKAHEAD_SEC = 0.22; // 220ms buffer -> rock solid even on slow WebGL frames!

  // Iconic minor action progression: Am - F - C - G
  const BASS_ROOT = [110.0, 87.31, 130.81, 98.0];
  const BASS_PAT = [1, 0, 1, 2, 1, 0, 1, 0, 1, 0, 1, 2, 3, 2, 1, 0];
  const CHORDS = [
    [220.0, 261.63, 329.63, 392.0], // Am7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [130.81, 196.0, 261.63, 329.63], // Cadd9
    [196.0, 246.94, 293.66, 392.0], // G6
  ];
  const ARP = [
    [440.0, 523.25, 659.25, 880.0],
    [349.23, 440.0, 523.25, 698.46],
    [523.25, 659.25, 783.99, 1046.5],
    [392.0, 493.88, 587.33, 783.99],
  ];
  const LEAD = [
    659.25, 0, 659.25, 783.99, 880.0, 0, 659.25, 0,
    523.25, 0, 659.25, 698.46, 0, 659.25, 523.25, 0,
    783.99, 0, 659.25, 0, 523.25, 587.33, 659.25, 0,
    587.33, 0, 493.88, 0, 392.0, 0, 493.88, 587.33,
    880.0, 0, 783.99, 659.25, 783.99, 0, 880.0, 0,
    1046.5, 0, 880.0, 0, 698.46, 0, 880.0, 783.99,
    659.25, 0, 783.99, 0, 1046.5, 0, 880.0, 783.99,
    783.99, 0, 587.33, 0, 493.88, 587.33, 659.25, 0,
  ];

  function createNoiseBuffer(audioCtx) {
    const len = Math.floor(audioCtx.sampleRate * 1.6);
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    // Gentle pink-tinted white noise sounds far warmer and less harsh on phone speakers
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + w * 0.029;
      b1 = 0.985 * b1 + w * 0.032;
      b2 = 0.950 * b2 + w * 0.048;
      d[i] = Math.max(-1, Math.min(1, w * 0.58 + (b0 + b1 + b2) * 1.4));
    }
    return buf;
  }

  function createReverbIR(audioCtx) {
    const dur = 1.35;
    const len = Math.floor(audioCtx.sampleRate * dur);
    const buf = audioCtx.createBuffer(2, len, audioCtx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      let lp = 0;
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, 2.8);
        const fade = i < 400 ? i / 400 : 1; // soft pre-delay rise
        lp = lp * 0.62 + (Math.random() * 2 - 1) * 0.38;
        d[i] = lp * env * fade * 0.65;
      }
    }
    return buf;
  }

  function createSoftClipCurve() {
    const n = 512;
    const curve = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = (i * 2) / n - 1;
      curve[i] = Math.tanh(x * 1.35) / Math.tanh(1.35);
    }
    return curve;
  }

  function autoClean(src, nodes) {
    src.onended = () => {
      for (let i = 0; i < nodes.length; i++) {
        try { nodes[i].disconnect(); } catch (e) {}
      }
    };
  }

  function panConnect(node, target, pan) {
    if (hasPanner && Math.abs(pan) > 0.01) {
      const p = ctx.createStereoPanner();
      p.pan.value = Math.max(-1, Math.min(1, pan));
      node.connect(p).connect(target);
      return p;
    }
    node.connect(target);
    return null;
  }

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') {
        ctx.resume().then(() => {
          if (ctx) nextNoteTime = ctx.currentTime + 0.06;
        }).catch(() => {});
      }
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      try {
        // Larger playback buffer completely prevents Android WebView crackles & underruns
        ctx = new AC({ latencyHint: 'playback' });
      } catch (e) {
        ctx = new AC();
      }
      hasPanner = typeof ctx.createStereoPanner === 'function';
      noiseBuf = createNoiseBuffer(ctx);
      resetParamCache();

      // ----- Studio 3-Band Mastering Chain -----
      mixBus = ctx.createGain();
      mixBus.gain.value = 1.0;

      const hpSub = ctx.createBiquadFilter();
      hpSub.type = 'highpass';
      hpSub.frequency.value = 34; // cuts muddy sub-bass rumble that wastes speaker headroom
      hpSub.Q.value = 0.7;

      const lowShelf = ctx.createBiquadFilter();
      lowShelf.type = 'lowshelf';
      lowShelf.frequency.value = 115;
      lowShelf.gain.value = 2.6; // warm punchy low end

      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 2850;
      presence.Q.value = 0.9;
      presence.gain.value = 1.6; // crisp melody & engine clarity

      const airShelf = ctx.createBiquadFilter();
      airShelf.type = 'highshelf';
      airShelf.frequency.value = 9200;
      airShelf.gain.value = 1.8; // silky studio shimmer

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.knee.value = 24;
      comp.ratio.value = 2.6; // transparent glue, zero pumping!
      comp.attack.value = 0.014;
      comp.release.value = 0.19;

      const limiter = ctx.createWaveShaper();
      limiter.curve = createSoftClipCurve();
      limiter.oversample = 'none';

      const outGain = ctx.createGain();
      outGain.gain.value = 0.88;

      mixBus
        .connect(hpSub)
        .connect(lowShelf)
        .connect(presence)
        .connect(airShelf)
        .connect(comp)
        .connect(limiter)
        .connect(outGain)
        .connect(ctx.destination);

      // ----- Music Bus + Stereo Delay & Lush Reverb -----
      musicGain = ctx.createGain();
      musicGain.gain.value = musicOn ? 0.34 : 0;
      musicGain.connect(mixBus);

      // Warm dotted-8th feedback delay
      musicDelayIn = ctx.createGain();
      musicDelayIn.gain.value = 0.28;
      const dlyL = ctx.createDelay(1.0);
      dlyL.delayTime.value = STEP_SEC * 3;
      const dlyF = ctx.createBiquadFilter();
      dlyF.type = 'lowpass';
      dlyF.frequency.value = 2500;
      const dlyFb = ctx.createGain();
      dlyFb.gain.value = 0.3;
      musicDelayIn.connect(dlyL).connect(dlyF);
      dlyF.connect(dlyFb).connect(dlyL);
      panConnect(dlyF, musicGain, 0.26);

      // Smooth stereo room/hall reverb send
      musicReverbIn = ctx.createGain();
      musicReverbIn.gain.value = 0.22;
      const conv = ctx.createConvolver();
      conv.buffer = createReverbIR(ctx);
      const revHp = ctx.createBiquadFilter();
      revHp.type = 'highpass';
      revHp.frequency.value = 220;
      musicReverbIn.connect(revHp).connect(conv).connect(musicGain);

      // ----- SFX & Engine Buses -----
      sfxBus = ctx.createGain();
      sfxBus.gain.value = 0.92;
      sfxBus.connect(mixBus);

      engineBus = ctx.createGain();
      engineBus.gain.value = 0;

      // Engine harmonic synth chain + gentle post-filter to remove harsh digital aliasing
      engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 2.6;

      engPostFilter = ctx.createBiquadFilter();
      engPostFilter.type = 'lowpass';
      engPostFilter.frequency.value = 2600;
      engPostFilter.Q.value = 0.6;

      engGain = ctx.createGain();
      engGain.gain.value = 0.2;

      engOsc1 = ctx.createOscillator();
      engOsc2 = ctx.createOscillator();
      engSub = ctx.createOscillator();
      engOsc1.type = 'sawtooth';
      engOsc2.type = 'sawtooth';
      engSub.type = 'triangle';
      engOsc1.frequency.value = 60;
      engOsc2.frequency.value = 90;
      engSub.frequency.value = 30;

      const osc1G = ctx.createGain(); osc1G.gain.value = 0.4;
      const osc2G = ctx.createGain(); osc2G.gain.value = 0.22;
      const subG = ctx.createGain(); subG.gain.value = 0.42;

      engOsc1.connect(osc1G).connect(engFilter);
      engOsc2.connect(osc2G).connect(engFilter);
      engSub.connect(subG).connect(engFilter);
      engFilter.connect(engPostFilter).connect(engGain).connect(engineBus);
      engineBus.connect(mixBus);

      // Turbo / high-RPM whine layer
      turboOsc = ctx.createOscillator();
      turboOsc.type = 'sine';
      turboOsc.frequency.value = 700;
      turboGain = ctx.createGain();
      turboGain.gain.value = 0;
      turboOsc.connect(turboGain).connect(engineBus);

      // Tire screech (bandpass noise)
      const scSrc = ctx.createBufferSource();
      scSrc.buffer = noiseBuf;
      scSrc.loop = true;
      const scFilter = ctx.createBiquadFilter();
      scFilter.type = 'bandpass';
      scFilter.frequency.value = 1800;
      scFilter.Q.value = 8;
      screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      scSrc.connect(scFilter).connect(screechGain).connect(sfxBus);

      // Wind rush at high speed
      const wSrc = ctx.createBufferSource();
      wSrc.buffer = noiseBuf;
      wSrc.loop = true;
      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.frequency.value = 480;
      wFilter.Q.value = 0.85;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      wSrc.connect(wFilter).connect(windGain).connect(sfxBus);

      // Police siren
      sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'triangle';
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 880;
      sirenFilter.Q.value = 2;
      sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenOsc.connect(sirenFilter).connect(sirenGain).connect(sfxBus);

      engOsc1.start();
      engOsc2.start();
      engSub.start();
      turboOsc.start();
      scSrc.start();
      wSrc.start();
      sirenOsc.start();

      unlocked = true;
      nextNoteTime = ctx.currentTime + 0.08;
      startMusicLoop();
      return true;
    } catch (e) {
      return false;
    }
  }

  // ----- Studio Zero-Click Drum & Synth Voices (auto-disconnected on end) -----
  function kick(t) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(158, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.095);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.76, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.27);
    o.connect(g).connect(musicGain);
    autoClean(o, [o, g]);
    o.start(t);
    o.stop(t + 0.29);
  }

  function snare(t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1750;
    f.Q.value = 0.78;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.36, t + 0.003);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.16);
    src.connect(f).connect(g).connect(musicGain);
    if (musicReverbIn) g.connect(musicReverbIn);
    autoClean(src, [src, f, g]);
    src.start(t);
    src.stop(t + 0.18);

    const b = ctx.createOscillator();
    const bg = ctx.createGain();
    b.type = 'triangle';
    b.frequency.setValueAtTime(195, t);
    b.frequency.exponentialRampToValueAtTime(102, t + 0.07);
    bg.gain.setValueAtTime(0.0001, t);
    bg.gain.linearRampToValueAtTime(0.22, t + 0.003);
    bg.gain.exponentialRampToValueAtTime(0.0008, t + 0.085);
    b.connect(bg).connect(musicGain);
    autoClean(b, [b, bg]);
    b.start(t);
    b.stop(t + 0.095);
  }

  function hat(t, open, accent) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = open ? 6600 : 8000;
    const g = ctx.createGain();
    const amp = open ? 0.13 : accent ? 0.085 : 0.048;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(amp, t + 0.002);
    g.gain.exponentialRampToValueAtTime(0.0008, t + (open ? 0.15 : 0.04));
    src.connect(f).connect(g);
    const panN = panConnect(g, musicGain, open ? -0.24 : 0.22);
    autoClean(src, panN ? [src, f, g, panN] : [src, f, g]);
    src.start(t);
    src.stop(t + (open ? 0.17 : 0.05));
  }

  function bassNote(t, freq, octBoost) {
    const o1 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    sub.type = 'sine';
    o1.frequency.setValueAtTime(freq, t);
    sub.frequency.setValueAtTime(freq * 0.5, t);
    f.type = 'lowpass';
    f.Q.value = 2.6;
    f.frequency.setValueAtTime(octBoost ? 920 : 620, t);
    f.frequency.exponentialRampToValueAtTime(155, t + 0.15);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.28, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.175);
    o1.connect(f);
    sub.connect(f);
    f.connect(g).connect(musicGain);
    autoClean(o1, [o1, sub, f, g]);
    o1.start(t); sub.start(t);
    o1.stop(t + 0.19); sub.stop(t + 0.19);
  }

  function padChord(t, notes) {
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = i % 2 === 0 ? 'triangle' : 'sawtooth';
      o.frequency.setValueAtTime(freq * (i % 2 === 0 ? 0.9985 : 1.0015), t);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1180, t);
      f.frequency.exponentialRampToValueAtTime(480, t + 1.65);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(i % 2 === 0 ? 0.048 : 0.028, t + 0.14);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 1.85);
      o.connect(f).connect(g);
      const panN = panConnect(g, musicGain, (i - 1.5) * 0.34);
      if (musicReverbIn) g.connect(musicReverbIn);
      autoClean(o, panN ? [o, f, g, panN] : [o, f, g]);
      o.start(t);
      o.stop(t + 1.9);
    });
  }

  function arpNote(t, freq, idx) {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass';
    f.frequency.value = 2600;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.072, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.105);
    o.connect(f).connect(g);
    const pan = ((idx % 4) - 1.5) * 0.32;
    const panN = panConnect(g, musicGain, pan);
    if (musicDelayIn) g.connect(musicDelayIn);
    autoClean(o, panN ? [o, f, g, panN] : [o, f, g]);
    o.start(t);
    o.stop(t + 0.12);
  }

  function leadNote(t, freq) {
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 1.0045, t);
    f.type = 'lowpass';
    f.Q.value = 1.4;
    f.frequency.setValueAtTime(2950, t);
    f.frequency.exponentialRampToValueAtTime(1150, t + 0.25);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.088, t + 0.016);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.29);
    o1.connect(f);
    o2.connect(f);
    f.connect(g);
    const panN = panConnect(g, musicGain, -0.14);
    if (musicDelayIn) g.connect(musicDelayIn);
    if (musicReverbIn) g.connect(musicReverbIn);
    autoClean(o1, panN ? [o1, o2, f, g, panN] : [o1, o2, f, g]);
    o1.start(t); o2.start(t);
    o1.stop(t + 0.31); o2.stop(t + 0.31);
  }

  function scheduleStep(idx, t) {
    const s16 = idx % 16;
    const bar = (idx >> 4) % 4;
    const bar8 = (idx >> 4) % 8;

    if (s16 === 0 || s16 === 4 || s16 === 8 || s16 === 12) kick(t);
    if (s16 === 4 || s16 === 12) snare(t);
    if (s16 === 2 || s16 === 6 || s16 === 10 || s16 === 14) hat(t, true, true);
    else if (s16 % 2 === 1 && (musicActiveIntensity > 0.2 || bar8 >= 2)) hat(t, false, false);

    const pat = BASS_PAT[s16];
    if (pat > 0) {
      const root = BASS_ROOT[bar];
      const mult = pat === 2 ? 2.0 : pat === 3 ? 1.5 : 1.0;
      bassNote(t, root * mult, pat === 2);
    }

    if (s16 === 0) padChord(t, CHORDS[bar]);

    if ((bar8 >= 2 && bar8 <= 3) || bar8 >= 6 || musicActiveIntensity > 0.35) {
      const notes = ARP[bar];
      arpNote(t, notes[s16 % 4], s16);
    }

    if (s16 % 2 === 0) {
      const lIdx = ((bar8 * 8) + (s16 >> 1)) % LEAD.length;
      const lFreq = LEAD[lIdx];
      if (lFreq > 0) leadNote(t, lFreq);
    }
  }

  // True rock-solid lookahead scheduler — ZERO missed notes or frame-drop audio cuts!
  function scheduler() {
    if (!ctx || !musicOn || ctx.state !== 'running') return;
    const now = ctx.currentTime;
    // Recover gracefully if tab was backgrounded or paused
    if (nextNoteTime < now - 0.06 || nextNoteTime > now + 1.0) {
      nextNoteTime = now + 0.05;
    }
    let guard = 0;
    while (nextNoteTime < now + LOOKAHEAD_SEC && guard++ < 8) {
      scheduleStep(stepIdx, nextNoteTime);
      nextNoteTime += STEP_SEC;
      stepIdx++;
    }
  }

  function startMusicLoop() {
    if (seqTimer) return;
    seqTimer = setInterval(scheduler, SCHED_INTERVAL_MS);
    scheduler();
  }

  function exhaustPop() {
    if (!ctx || !noiseBuf || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 340;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(0.18, t + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.08);
    src.connect(f).connect(g).connect(engineBus);
    autoClean(src, [src, f, g]);
    src.start(t);
    src.stop(t + 0.09);
  }

  window.PascaAudio = {
    unlock: ensure,
    getContext: () => ctx,
    setMusic: function (on) {
      musicOn = !!on;
      if (ctx && musicGain) {
        if (musicOn) nextNoteTime = ctx.currentTime + 0.05;
        setSmooth(musicGain.gain, 'music', musicOn ? (musicActiveIntensity > 0.35 ? 0.25 : 0.34) : 0, 0.08, 0.005);
      }
      if (musicOn && !unlocked) ensure();
    },
    isMusicOn: () => musicOn,
    pause: function (paused) {
      if (!ctx) return;
      if (paused) {
        ctx.suspend().catch(() => {});
      } else {
        ctx.resume().then(() => {
          if (ctx) nextNoteTime = ctx.currentTime + 0.06;
        }).catch(() => {});
      }
    },
    getMetrics: function () {
      return { rpm: currentRpm, gear: currentGear };
    },
    gunshot: function () {
      if (!ensure() || !ctx || !noiseBuf) return;
      const t = ctx.currentTime;
      // Crisp filtered crack
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.setValueAtTime(1900, t);
      f.frequency.exponentialRampToValueAtTime(420, t + 0.16);
      f.Q.value = 0.7;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.46, t + 0.003);
      g.gain.exponentialRampToValueAtTime(0.0008, t + 0.2);
      src.connect(f).connect(g).connect(sfxBus);
      autoClean(src, [src, f, g]);
      src.start(t);
      src.stop(t + 0.22);
      // Punchy sub thump
      const o = ctx.createOscillator();
      const og = ctx.createGain();
      o.type = 'sine';
      o.frequency.setValueAtTime(185, t);
      o.frequency.exponentialRampToValueAtTime(48, t + 0.09);
      og.gain.setValueAtTime(0.0001, t);
      og.gain.linearRampToValueAtTime(0.32, t + 0.002);
      og.gain.exponentialRampToValueAtTime(0.0008, t + 0.11);
      o.connect(og).connect(sfxBus);
      autoClean(o, [o, og]);
      o.start(t);
      o.stop(t + 0.12);
    },
    horn: function (isBike) {
      if (!ensure() || !ctx) return;
      const t = ctx.currentTime;
      const freqs = isBike ? [680, 910] : [410, 515];
      freqs.forEach((hz) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        const f = ctx.createBiquadFilter();
        o.type = isBike ? 'triangle' : 'sawtooth';
        o.frequency.setValueAtTime(hz, t);
        f.type = 'lowpass';
        f.frequency.value = isBike ? 1750 : 1150;
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.095, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.28);
        o.connect(f).connect(g).connect(sfxBus);
        autoClean(o, [o, f, g]);
        o.start(t);
        o.stop(t + 0.3);
      });
    },
    punch: function (hit) {
      if (!ensure() || !ctx || !noiseBuf) return;
      const t = ctx.currentTime;
      if (hit) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(165, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.36, t + 0.004);
        g.gain.exponentialRampToValueAtTime(0.0008, t + 0.14);
        o.connect(g).connect(sfxBus);
        autoClean(o, [o, g]);
        o.start(t);
        o.stop(t + 0.15);
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = hit ? 650 : 1200;
      f.Q.value = 1.5;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.0001, t);
      ng.gain.linearRampToValueAtTime(hit ? 0.26 : 0.12, t + 0.004);
      ng.gain.exponentialRampToValueAtTime(0.0008, t + (hit ? 0.11 : 0.08));
      src.connect(f).connect(ng).connect(sfxBus);
      autoClean(src, [src, f, ng]);
      src.start(t);
      src.stop(t + 0.12);
    },
    update: function (ride, dt, throttle, braking, steering, heat) {
      if (!ctx || ctx.state !== 'running') return;

      // Police siren wail
      if (heat > 0) {
        const phase = (Date.now() % 1100) / 1100;
        const sirenHz = 660 + Math.sin(phase * Math.PI * 2) * 260;
        setSmooth(sirenOsc.frequency, 'sirenHz', sirenHz, 0.04, 6);
        setSmooth(sirenGain.gain, 'sirenG', 0.05, 0.08, 0.003);
      } else {
        setSmooth(sirenGain.gain, 'sirenG', 0, 0.08, 0.002);
      }

      if (!ride) {
        setSmooth(engineBus.gain, 'engineBus', 0, 0.09, 0.005);
        setSmooth(screechGain.gain, 'screech', 0, 0.05, 0.003);
        setSmooth(windGain.gain, 'wind', 0, 0.08, 0.003);
        musicActiveIntensity = heat > 0 ? 0.65 : 0;
        sidechainDuck = 0.34;
        if (musicOn && musicGain) setSmooth(musicGain.gain, 'music', sidechainDuck, 0.2, 0.008);
        currentRpm = 0;
        currentGear = 0;
        lastRideKind = null;
        return;
      }

      const isBike = !!ride.isBike;
      const isBus = !!ride.isBus || !!ride.bus || ride.col === '#8ecae6';
      const isAuto = ride.col === '#f4a261';
      const carType = ride.carType ?? 0;
      const kind = isBike ? 'bike' : isBus ? 'bus' : isAuto ? 'auto' : ('car' + carType);

      if (kind !== lastRideKind) {
        lastRideKind = kind;
        if (isBike) {
          engOsc1.type = 'sawtooth';
          engOsc2.type = 'triangle';
          engSub.type = 'sawtooth';
          engFilter.Q.value = 3.2;
          setSmooth(engPostFilter.frequency, 'engPost', 3600, 0.05, 20);
        } else if (isBus) {
          engOsc1.type = 'triangle';
          engOsc2.type = 'sawtooth';
          engSub.type = 'sine';
          engFilter.Q.value = 1.6;
          setSmooth(engPostFilter.frequency, 'engPost', 1800, 0.05, 20);
        } else if (isAuto) {
          engOsc1.type = 'triangle';
          engOsc2.type = 'square';
          engSub.type = 'triangle';
          engFilter.Q.value = 2.4;
          setSmooth(engPostFilter.frequency, 'engPost', 2200, 0.05, 20);
        } else if (carType === 0) {
          // 1970 Buick GSX V8
          engOsc1.type = 'sawtooth';
          engOsc2.type = 'square';
          engSub.type = 'triangle';
          engFilter.Q.value = 2.4;
          setSmooth(engPostFilter.frequency, 'engPost', 2400, 0.05, 20);
        } else if (carType === 1) {
          // Toyota Fortuner SUV
          engOsc1.type = 'triangle';
          engOsc2.type = 'sawtooth';
          engSub.type = 'sine';
          engFilter.Q.value = 1.9;
          setSmooth(engPostFilter.frequency, 'engPost', 2100, 0.05, 20);
        } else {
          // Suzuki Swift
          engOsc1.type = 'sawtooth';
          engOsc2.type = 'triangle';
          engSub.type = 'triangle';
          engFilter.Q.value = 2.2;
          setSmooth(engPostFilter.frequency, 'engPost', 2600, 0.05, 20);
        }
      }

      const speed = Math.abs(ride.v || 0);
      const maxV = isBike ? MAX_BIKE_V : isBus ? 220 : MAX_CAR_V;
      const speedRatio = Math.min(1.15, speed / maxV);

      const gears = isBike ? 6 : isBus ? 4 : 5;
      if (speed < 4) currentGear = throttle ? 1 : 0;
      else if ((ride.v || 0) < -4) currentGear = -1;
      else currentGear = Math.min(gears, Math.max(1, 1 + Math.floor(speedRatio * gears * 0.96)));

      if (currentGear !== lastGear && lastGear > 0 && currentGear > 0 && speed > 45) {
        shiftCutTimer = 0.08;
        if (currentGear < lastGear || (isBike && !throttle)) exhaustPop();
      }
      lastGear = currentGear;
      if (shiftCutTimer > 0) shiftCutTimer = Math.max(0, shiftCutTimer - dt);

      const gearBand = 1 / gears;
      const targetRpm = speed < 4
        ? (throttle ? (isBike ? 0.52 : 0.36) : 0.14)
        : Math.min(1.0, Math.max(0.24, ((speedRatio % gearBand) / gearBand) * 0.72 + 0.25 + (throttle ? 0.14 : -0.06)));
      currentRpm += (targetRpm - currentRpm) * Math.min(1, dt * (isBike ? 11 : 7));

      let baseHz, secondRatio, filterHz, vol, turboHz, turboVol;
      if (isBike) {
        baseHz = 112 + currentRpm * 285;
        secondRatio = 1.996;
        filterHz = 600 + currentRpm * 2550 + (throttle ? 420 : 0);
        vol = (throttle ? 0.2 : 0.1) * (shiftCutTimer > 0 ? 0.45 : 1);
        turboHz = 1100 + currentRpm * 1350;
        turboVol = currentRpm > 0.65 ? (currentRpm - 0.65) * 0.045 : 0;
      } else if (isBus) {
        baseHz = 36 + currentRpm * 52;
        secondRatio = 1.5;
        filterHz = 210 + currentRpm * 420;
        vol = throttle ? 0.2 : 0.11;
        turboHz = 420 + currentRpm * 520;
        turboVol = throttle && currentRpm > 0.55 ? (currentRpm - 0.55) * 0.032 : 0;
      } else if (isAuto) {
        baseHz = 72 + currentRpm * 116;
        secondRatio = 1.49;
        filterHz = 400 + currentRpm * 860;
        vol = throttle ? 0.17 : 0.095;
        turboHz = 0; turboVol = 0;
      } else if (carType === 0) {
        baseHz = 42 + currentRpm * 106;
        secondRatio = 1.498;
        filterHz = 270 + currentRpm * 1280 + (throttle ? 360 : 0);
        vol = (throttle ? 0.24 : 0.13) * (shiftCutTimer > 0 ? 0.48 : 1);
        turboHz = 0; turboVol = 0;
      } else if (carType === 1) {
        baseHz = 46 + currentRpm * 86;
        secondRatio = 1.335;
        filterHz = 240 + currentRpm * 820 + (throttle ? 240 : 0);
        vol = (throttle ? 0.21 : 0.11) * (shiftCutTimer > 0 ? 0.55 : 1);
        turboHz = 720 + currentRpm * 1300;
        turboVol = throttle && currentRpm > 0.42 ? (currentRpm - 0.42) * 0.05 : 0;
      } else {
        baseHz = 62 + currentRpm * 132;
        secondRatio = 1.502;
        filterHz = 350 + currentRpm * 1480 + (throttle ? 280 : 0);
        vol = (throttle ? 0.19 : 0.095) * (shiftCutTimer > 0 ? 0.52 : 1);
        turboHz = 620 + currentRpm * 880;
        turboVol = throttle && currentRpm > 0.72 ? (currentRpm - 0.72) * 0.022 : 0;
      }

      const limiter = currentRpm > 0.94 && throttle ? (Math.sin(Date.now() * 0.085) > 0 ? 0.95 : 1.015) : 1;
      setSmooth(engOsc1.frequency, 'eng1', baseHz * limiter, 0.03, 0.6);
      setSmooth(engOsc2.frequency, 'eng2', baseHz * secondRatio * limiter, 0.03, 0.9);
      setSmooth(engSub.frequency, 'engSub', baseHz * 0.5, 0.035, 0.4);
      setSmooth(engFilter.frequency, 'engFilter', filterHz, 0.045, 10);
      setSmooth(engGain.gain, 'engGain', vol, 0.045, 0.005);
      setSmooth(engineBus.gain, 'engineBus', 1.0, 0.07, 0.01);

      if (turboVol > 0) {
        setSmooth(turboOsc.frequency, 'turboHz', turboHz, 0.05, 8);
        setSmooth(turboGain.gain, 'turboG', turboVol, 0.06, 0.003);
      } else {
        setSmooth(turboGain.gain, 'turboG', 0, 0.06, 0.002);
      }

      const drifting = (braking && speed > 75) || (Math.abs(steering) > 0.6 && speed > (isBike ? 220 : 175));
      setSmooth(screechGain.gain, 'screech', drifting ? Math.min(0.095, speed / 2000) : 0, 0.05, 0.004);

      const windLevel = speed > 90 ? Math.min(isBike ? 0.085 : 0.035, (speed - 90) / (isBike ? 3000 : 4800)) : 0;
      setSmooth(windGain.gain, 'wind', windLevel, 0.09, 0.003);

      // Gentle dynamic music balance so music stays lush, rich & loud without clipping engines
      musicActiveIntensity = Math.min(1, speedRatio + (heat > 0 ? 0.45 : 0));
      sidechainDuck = throttle ? 0.25 : speed > 40 ? 0.29 : 0.34;
      if (musicOn && musicGain) {
        setSmooth(musicGain.gain, 'music', sidechainDuck, 0.24, 0.008);
      }
    },
  };
})();
