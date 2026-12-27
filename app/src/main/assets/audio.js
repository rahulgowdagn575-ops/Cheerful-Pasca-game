// Procedural Web Audio engine sounds (car, sports bike, bus/auto), tire screech, police siren, and looping background music
(function () {
  const MAX_CAR_V = 300;
  const MAX_BIKE_V = 480;

  let ctx = null;
  let masterGain = null;
  let musicGain = null;
  let engineBus = null;
  let sirenGain = null;
  let sirenOsc = null;
  let screechGain = null;
  let windGain = null;

  // Dual-oscillator car & bike voices
  let engOsc1 = null;
  let engOsc2 = null;
  let engSub = null;
  let engFilter = null;
  let engGain = null;
  let turboOsc = null;
  let turboGain = null;

  // State
  let unlocked = false;
  let musicOn = true;
  let seqTimer = null;
  let stepIdx = 0;
  let currentRpm = 0.12;
  let currentGear = 1;
  let lastGear = 1;
  let shiftCutTimer = 0;
  let lastRideKind = null;

  // High-energy Action-City Synthwave soundtrack at 124 BPM (16th-note step = ~121ms)
  const STEP_MS = 60000 / 124 / 4;
  // Iconic minor action progression: Am - F - C - G (bass in Hz)
  const BASS_ROOT = [110.0, 87.31, 130.81, 98.0];
  // 16th-note driving octave bass pattern (0=rest, 1=root, 2=octave, 3=fifth)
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
  // 8-bar soaring anthem lead (128 16th steps? We trigger on 8th-note steps -> 64 steps!)
  const LEAD = [
    // Bar 1 (Am)
    659.25, 0, 659.25, 783.99, 880.0, 0, 659.25, 0,
    // Bar 2 (F)
    523.25, 0, 659.25, 698.46, 0, 659.25, 523.25, 0,
    // Bar 3 (C)
    783.99, 0, 659.25, 0, 523.25, 587.33, 659.25, 0,
    // Bar 4 (G)
    587.33, 0, 493.88, 0, 392.0, 0, 493.88, 587.33,
    // Bar 5 (Am - lift higher!)
    880.0, 0, 783.99, 659.25, 783.99, 0, 880.0, 0,
    // Bar 6 (F)
    1046.5, 0, 880.0, 0, 698.46, 0, 880.0, 783.99,
    // Bar 7 (C)
    659.25, 0, 783.99, 0, 1046.5, 0, 880.0, 783.99,
    // Bar 8 (G turnaround)
    783.99, 0, 587.33, 0, 493.88, 587.33, 659.25, 0,
  ];
  let musicDelayIn = null;
  let musicActiveIntensity = 0;

  function createNoiseBuffer(audioCtx) {
    const len = audioCtx.sampleRate * 1.5;
    const buf = audioCtx.createBuffer(1, len, audioCtx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  let noiseBuf = null;

  function ensure() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
      return true;
    }
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      noiseBuf = createNoiseBuffer(ctx);

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 3.5;
      comp.attack.value = 0.006;
      comp.release.value = 0.14;

      masterGain = ctx.createGain();
      masterGain.gain.value = 0.9;
      masterGain.connect(comp).connect(ctx.destination);

      musicGain = ctx.createGain();
      musicGain.gain.value = musicOn ? 0.25 : 0;
      musicGain.connect(masterGain);

      // Subtle dotted-8th feedback delay bus for lush studio synth depth
      musicDelayIn = ctx.createGain();
      musicDelayIn.gain.value = 0.36;
      const dly = ctx.createDelay(1.0);
      dly.delayTime.value = (STEP_MS * 3) / 1000;
      const dlyFilter = ctx.createBiquadFilter();
      dlyFilter.type = 'lowpass';
      dlyFilter.frequency.value = 2600;
      const dlyFb = ctx.createGain();
      dlyFb.gain.value = 0.34;
      musicDelayIn.connect(dly).connect(dlyFilter);
      dlyFilter.connect(dlyFb).connect(dly);
      dlyFilter.connect(musicGain);

      engineBus = ctx.createGain();
      engineBus.gain.value = 0;
      engineBus.connect(masterGain);

      // Engine harmonic synth chain
      engFilter = ctx.createBiquadFilter();
      engFilter.type = 'lowpass';
      engFilter.frequency.value = 420;
      engFilter.Q.value = 3.2;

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

      const osc1G = ctx.createGain(); osc1G.gain.value = 0.42;
      const osc2G = ctx.createGain(); osc2G.gain.value = 0.24;
      const subG = ctx.createGain(); subG.gain.value = 0.4;

      engOsc1.connect(osc1G).connect(engFilter);
      engOsc2.connect(osc2G).connect(engFilter);
      engSub.connect(subG).connect(engFilter);
      engFilter.connect(engGain).connect(engineBus);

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
      scFilter.frequency.value = 1850;
      scFilter.Q.value = 9;
      screechGain = ctx.createGain();
      screechGain.gain.value = 0;
      scSrc.connect(scFilter).connect(screechGain).connect(masterGain);

      // Wind rush at high speed (especially sports bike!)
      const wSrc = ctx.createBufferSource();
      wSrc.buffer = noiseBuf;
      wSrc.loop = true;
      const wFilter = ctx.createBiquadFilter();
      wFilter.type = 'bandpass';
      wFilter.frequency.value = 520;
      wFilter.Q.value = 0.9;
      windGain = ctx.createGain();
      windGain.gain.value = 0;
      wSrc.connect(wFilter).connect(windGain).connect(masterGain);

      // Police siren
      sirenOsc = ctx.createOscillator();
      sirenOsc.type = 'triangle';
      const sirenFilter = ctx.createBiquadFilter();
      sirenFilter.type = 'bandpass';
      sirenFilter.frequency.value = 900;
      sirenFilter.Q.value = 2;
      sirenGain = ctx.createGain();
      sirenGain.gain.value = 0;
      sirenOsc.connect(sirenFilter).connect(sirenGain).connect(masterGain);

      engOsc1.start();
      engOsc2.start();
      engSub.start();
      turboOsc.start();
      scSrc.start();
      wSrc.start();
      sirenOsc.start();

      unlocked = true;
      startMusicLoop();
      return true;
    } catch (e) {
      return false;
    }
  }

  function kick(t) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(165, t);
    o.frequency.exponentialRampToValueAtTime(40, t + 0.1);
    g.gain.setValueAtTime(0.82, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
    o.connect(g).connect(musicGain);
    o.start(t);
    o.stop(t + 0.26);
    // Punchy beater click
    const ck = ctx.createOscillator();
    const cg = ctx.createGain();
    ck.type = 'triangle';
    ck.frequency.setValueAtTime(420, t);
    ck.frequency.exponentialRampToValueAtTime(90, t + 0.025);
    cg.gain.setValueAtTime(0.28, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    ck.connect(cg).connect(musicGain);
    ck.start(t);
    ck.stop(t + 0.035);
  }

  function snare(t) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'bandpass';
    f.frequency.value = 1850;
    f.Q.value = 0.85;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.42, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    src.connect(f).connect(g).connect(musicGain);
    src.start(t);
    src.stop(t + 0.16);
    // Body thump
    const b = ctx.createOscillator();
    const bg = ctx.createGain();
    b.type = 'triangle';
    b.frequency.setValueAtTime(210, t);
    b.frequency.exponentialRampToValueAtTime(110, t + 0.08);
    bg.gain.setValueAtTime(0.24, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    b.connect(bg).connect(musicGain);
    b.start(t);
    b.stop(t + 0.1);
  }

  function hat(t, open, accent) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = open ? 6800 : 8200;
    const g = ctx.createGain();
    const amp = open ? 0.17 : accent ? 0.11 : 0.055;
    g.gain.setValueAtTime(amp, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + (open ? 0.16 : 0.04));
    src.connect(f).connect(g).connect(musicGain);
    src.start(t);
    src.stop(t + (open ? 0.18 : 0.05));
  }

  function bassNote(t, freq, octBoost) {
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const sub = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'sawtooth';
    sub.type = 'sine';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 1.004, t);
    sub.frequency.setValueAtTime(freq * 0.5, t);
    f.type = 'lowpass';
    f.Q.value = 3.2;
    f.frequency.setValueAtTime(octBoost ? 980 : 680, t);
    f.frequency.exponentialRampToValueAtTime(160, t + 0.14);
    g.gain.setValueAtTime(0.28, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.17);
    o1.connect(f);
    o2.connect(f);
    sub.connect(f);
    f.connect(g).connect(musicGain);
    o1.start(t); o2.start(t); sub.start(t);
    o1.stop(t + 0.18); o2.stop(t + 0.18); sub.stop(t + 0.18);
  }

  function padChord(t, notes) {
    notes.forEach((freq, i) => {
      const o = ctx.createOscillator();
      const f = ctx.createBiquadFilter();
      const g = ctx.createGain();
      o.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      o.frequency.setValueAtTime(freq * (i % 2 === 0 ? 0.998 : 1.002), t);
      f.type = 'lowpass';
      f.frequency.setValueAtTime(1350, t);
      f.frequency.exponentialRampToValueAtTime(520, t + 1.55);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.055, t + 0.08);
      g.gain.exponentialRampToValueAtTime(0.001, t + 1.75);
      o.connect(f).connect(g).connect(musicGain);
      o.start(t);
      o.stop(t + 1.8);
    });
  }

  function arpNote(t, freq) {
    const o = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o.type = 'square';
    o.frequency.setValueAtTime(freq, t);
    f.type = 'lowpass';
    f.frequency.value = 2400;
    g.gain.setValueAtTime(0.055, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.095);
    o.connect(f).connect(g);
    g.connect(musicGain);
    if (musicDelayIn) g.connect(musicDelayIn);
    o.start(t);
    o.stop(t + 0.11);
  }

  function leadNote(t, freq) {
    const o1 = ctx.createOscillator();
    const o2 = ctx.createOscillator();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    o1.type = 'sawtooth';
    o2.type = 'triangle';
    o1.frequency.setValueAtTime(freq, t);
    o2.frequency.setValueAtTime(freq * 1.006, t);
    f.type = 'lowpass';
    f.Q.value = 1.8;
    f.frequency.setValueAtTime(3200, t);
    f.frequency.exponentialRampToValueAtTime(1100, t + 0.24);
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(0.115, t + 0.015);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
    o1.connect(f);
    o2.connect(f);
    f.connect(g);
    g.connect(musicGain);
    if (musicDelayIn) g.connect(musicDelayIn);
    o1.start(t); o2.start(t);
    o1.stop(t + 0.3); o2.stop(t + 0.3);
  }

  function musicTick() {
    if (!ctx || !musicOn || ctx.state !== 'running') return;
    const t = ctx.currentTime + 0.025;
    const s16 = stepIdx % 16;
    const bar = (stepIdx >> 4) % 4;
    const bar8 = (stepIdx >> 4) % 8;

    // 4-on-the-floor action kick + snare clap on 2 & 4 + energetic hats
    if (s16 === 0 || s16 === 4 || s16 === 8 || s16 === 12) kick(t);
    if (s16 === 4 || s16 === 12) snare(t);
    if (s16 === 2 || s16 === 6 || s16 === 10 || s16 === 14) hat(t, true, true);
    else if (s16 % 2 === 1 && (musicActiveIntensity > 0.2 || bar8 >= 2)) hat(t, false, false);

    // Driving resonant synth bass
    const pat = BASS_PAT[s16];
    if (pat > 0) {
      const root = BASS_ROOT[bar];
      const mult = pat === 2 ? 2.0 : pat === 3 ? 1.5 : 1.0;
      bassNote(t, root * mult, pat === 2);
    }

    // Lush wide synth pad on start of every bar
    if (s16 === 0) padChord(t, CHORDS[bar]);

    // Shimmering 16th-note arpeggio (peaks on bars 3-4, 7-8, or whenever driving fast!)
    if ((bar8 >= 2 && bar8 <= 3) || bar8 >= 6 || musicActiveIntensity > 0.35) {
      const notes = ARP[bar];
      arpNote(t, notes[s16 % 4]);
    }

    // Catchy soaring lead hook (8th-note steps across 8 bars = 64 eighth notes)
    if (s16 % 2 === 0) {
      const lIdx = ((bar8 * 8) + (s16 >> 1)) % LEAD.length;
      const lFreq = LEAD[lIdx];
      if (lFreq > 0) leadNote(t, lFreq);
    }

    stepIdx++;
  }

  function startMusicLoop() {
    if (seqTimer) return;
    seqTimer = setInterval(musicTick, STEP_MS);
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
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    src.connect(f).connect(g).connect(engineBus);
    src.start(t);
    src.stop(t + 0.085);
  }

  window.PascaAudio = {
    unlock: ensure,
    getContext: () => ctx,
    setMusic: function (on) {
      musicOn = !!on;
      if (musicGain && ctx) {
        musicGain.gain.setTargetAtTime(musicOn ? (musicActiveIntensity > 0.35 ? 0.18 : 0.25) : 0, ctx.currentTime, 0.08);
      }
      if (musicOn && !unlocked) ensure();
    },
    isMusicOn: () => musicOn,
    pause: function (paused) {
      if (!ctx) return;
      if (paused) ctx.suspend().catch(() => {});
      else ctx.resume().catch(() => {});
    },
    getMetrics: function () {
      return { rpm: currentRpm, gear: currentGear };
    },
    horn: function (isBike) {
      if (!ensure() || !ctx) return;
      const t = ctx.currentTime;
      const freqs = isBike ? [680, 910] : [410, 515];
      freqs.forEach((hz) => {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = isBike ? 'triangle' : 'sawtooth';
        o.frequency.setValueAtTime(hz, t);
        const f = ctx.createBiquadFilter();
        f.type = 'lowpass';
        f.frequency.value = isBike ? 1800 : 1200;
        g.gain.setValueAtTime(0.09, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.28);
        o.connect(f).connect(g).connect(masterGain);
        o.start(t);
        o.stop(t + 0.3);
      });
    },
    punch: function (hit) {
      if (!ensure() || !ctx) return;
      const t = ctx.currentTime;
      if (hit) {
        const o = ctx.createOscillator();
        const g = ctx.createGain();
        o.type = 'sine';
        o.frequency.setValueAtTime(165, t);
        o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
        g.gain.setValueAtTime(0.38, t);
        g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
        o.connect(g).connect(masterGain);
        o.start(t);
        o.stop(t + 0.15);
      }
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = hit ? 650 : 1200;
      f.Q.value = 1.6;
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(hit ? 0.28 : 0.12, t);
      ng.gain.exponentialRampToValueAtTime(0.001, t + (hit ? 0.1 : 0.08));
      src.connect(f).connect(ng).connect(masterGain);
      src.start(t);
      src.stop(t + 0.11);
    },
    update: function (ride, dt, throttle, braking, steering, heat) {
      if (!ctx || ctx.state !== 'running') return;
      const now = ctx.currentTime;

      // Police siren wail
      if (heat > 0) {
        const phase = (Date.now() % 1100) / 1100;
        const sirenHz = 660 + Math.sin(phase * Math.PI * 2) * 260;
        sirenOsc.frequency.setTargetAtTime(sirenHz, now, 0.03);
        sirenGain.gain.setTargetAtTime(0.055, now, 0.08);
      } else {
        sirenGain.gain.setTargetAtTime(0, now, 0.08);
      }

      if (!ride) {
        engineBus.gain.setTargetAtTime(0, now, 0.09);
        screechGain.gain.setTargetAtTime(0, now, 0.05);
        windGain.gain.setTargetAtTime(0, now, 0.08);
        musicActiveIntensity = heat > 0 ? 0.65 : 0;
        if (musicOn && musicGain) musicGain.gain.setTargetAtTime(0.25, now, 0.18);
        currentRpm = 0;
        currentGear = 0;
        lastRideKind = null;
        return;
      }

      const isBike = !!ride.isBike;
      const isBus = !!ride.isBus || !!ride.bus || ride.col === '#8ecae6';
      const isAuto = ride.col === '#f4a261';
      const carType = ride.carType ?? 0; // 0: 1970 Buick GSX, 1: Toyota Fortuner, 2: Suzuki Swift
      const kind = isBike ? 'bike' : isBus ? 'bus' : isAuto ? 'auto' : ('car' + carType);

      if (kind !== lastRideKind) {
        lastRideKind = kind;
        if (isBike) {
          // Screaming inline-4 sports bike harmonics
          engOsc1.type = 'sawtooth';
          engOsc2.type = 'square';
          engSub.type = 'sawtooth';
          engFilter.Q.value = 4.6;
        } else if (isBus) {
          // Deep chugging diesel bus
          engOsc1.type = 'triangle';
          engOsc2.type = 'sawtooth';
          engSub.type = 'sine';
          engFilter.Q.value = 1.8;
        } else if (isAuto) {
          // Buzzy 3-wheeler auto
          engOsc1.type = 'square';
          engOsc2.type = 'triangle';
          engSub.type = 'triangle';
          engFilter.Q.value = 3.0;
        } else if (carType === 0) {
          // 1970 Buick GSX — deep classic V8 muscle rumble
          engOsc1.type = 'sawtooth';
          engOsc2.type = 'square';
          engSub.type = 'sawtooth';
          engFilter.Q.value = 3.1;
        } else if (carType === 1) {
          // Toyota Fortuner — torquey turbo-diesel SUV thrum
          engOsc1.type = 'triangle';
          engOsc2.type = 'sawtooth';
          engSub.type = 'sine';
          engFilter.Q.value = 2.1;
        } else {
          // Suzuki Swift — crisp zippy 4-cylinder hatch
          engOsc1.type = 'sawtooth';
          engOsc2.type = 'triangle';
          engSub.type = 'triangle';
          engFilter.Q.value = 2.8;
        }
      }

      const speed = Math.abs(ride.v || 0);
      const maxV = isBike ? MAX_BIKE_V : isBus ? 220 : MAX_CAR_V;
      const speedRatio = Math.min(1.15, speed / maxV);

      // Compute realistic gear selection & RPM
      const gears = isBike ? 6 : isBus ? 4 : 5;
      if (speed < 4) {
        currentGear = throttle ? 1 : 0;
      } else if ((ride.v || 0) < -4) {
        currentGear = -1;
      } else {
        const gFloat = Math.min(gears, Math.max(1, 1 + Math.floor(speedRatio * gears * 0.96)));
        currentGear = gFloat;
      }

      if (currentGear !== lastGear && lastGear > 0 && currentGear > 0 && speed > 45) {
        shiftCutTimer = 0.085;
        if (currentGear < lastGear || (isBike && !throttle)) exhaustPop();
      }
      lastGear = currentGear;

      if (shiftCutTimer > 0) shiftCutTimer = Math.max(0, shiftCutTimer - dt);

      const gearBand = 1 / gears;
      const targetRpm = speed < 4
        ? (throttle ? (isBike ? 0.52 : 0.36) : 0.14)
        : Math.min(1.0, Math.max(0.24, ((speedRatio % gearBand) / gearBand) * 0.72 + 0.25 + (throttle ? 0.14 : -0.06)));
      currentRpm += (targetRpm - currentRpm) * Math.min(1, dt * (isBike ? 11 : 7));

      // Pitch & timbre per vehicle class
      let baseHz, secondRatio, filterHz, vol, turboHz, turboVol;
      if (isBike) {
        // High-revving superbike (110 Hz idle -> 420 Hz redline shriek!)
        baseHz = 112 + currentRpm * 295;
        secondRatio = 1.996; // screaming octave-ish inline-4 edge
        filterHz = 620 + currentRpm * 2650 + (throttle ? 480 : 0);
        vol = (throttle ? 0.22 : 0.11) * (shiftCutTimer > 0 ? 0.45 : 1);
        turboHz = 1100 + currentRpm * 1400;
        turboVol = currentRpm > 0.65 ? (currentRpm - 0.65) * 0.05 : 0;
      } else if (isBus) {
        baseHz = 36 + currentRpm * 52;
        secondRatio = 1.5;
        filterHz = 210 + currentRpm * 420;
        vol = throttle ? 0.22 : 0.12;
        turboHz = 420 + currentRpm * 520;
        turboVol = throttle && currentRpm > 0.55 ? (currentRpm - 0.55) * 0.035 : 0;
      } else if (isAuto) {
        baseHz = 72 + currentRpm * 118;
        secondRatio = 1.49;
        filterHz = 420 + currentRpm * 900;
        vol = throttle ? 0.18 : 0.1;
        turboHz = 0;
        turboVol = 0;
      } else if (carType === 0) {
        // 1970 Buick GSX — deep V8 muscle rumble (42 Hz idle -> 148 Hz thunder)
        baseHz = 42 + currentRpm * 106;
        secondRatio = 1.498;
        filterHz = 280 + currentRpm * 1350 + (throttle ? 400 : 0);
        vol = (throttle ? 0.27 : 0.14) * (shiftCutTimer > 0 ? 0.48 : 1);
        turboHz = 0;
        turboVol = 0;
      } else if (carType === 1) {
        // Toyota Fortuner — turbo-diesel SUV (46 Hz idle -> 132 Hz pull + turbo spool)
        baseHz = 46 + currentRpm * 86;
        secondRatio = 1.335;
        filterHz = 250 + currentRpm * 860 + (throttle ? 260 : 0);
        vol = (throttle ? 0.24 : 0.12) * (shiftCutTimer > 0 ? 0.55 : 1);
        turboHz = 720 + currentRpm * 1350;
        turboVol = throttle && currentRpm > 0.42 ? (currentRpm - 0.42) * 0.055 : 0;
      } else {
        // Suzuki Swift — crisp modern 4-cyl hatch (62 Hz idle -> 196 Hz rev)
        baseHz = 62 + currentRpm * 134;
        secondRatio = 1.502;
        filterHz = 360 + currentRpm * 1550 + (throttle ? 320 : 0);
        vol = (throttle ? 0.21 : 0.1) * (shiftCutTimer > 0 ? 0.52 : 1);
        turboHz = 620 + currentRpm * 900;
        turboVol = throttle && currentRpm > 0.72 ? (currentRpm - 0.72) * 0.025 : 0;
      }

      // Add subtle rev-limiter flutter near top RPM
      const limiter = currentRpm > 0.94 && throttle ? (Math.sin(Date.now() * 0.085) > 0 ? 0.94 : 1.02) : 1;
      engOsc1.frequency.setTargetAtTime(baseHz * limiter, now, 0.025);
      engOsc2.frequency.setTargetAtTime(baseHz * secondRatio * limiter, now, 0.025);
      engSub.frequency.setTargetAtTime(baseHz * 0.5, now, 0.03);
      engFilter.frequency.setTargetAtTime(filterHz, now, 0.04);
      engGain.gain.setTargetAtTime(vol, now, 0.04);
      engineBus.gain.setTargetAtTime(1.0, now, 0.06);

      if (turboVol > 0) {
        turboOsc.frequency.setTargetAtTime(turboHz, now, 0.04);
        turboGain.gain.setTargetAtTime(turboVol, now, 0.05);
      } else {
        turboGain.gain.setTargetAtTime(0, now, 0.06);
      }

      // Tire screech on hard brake or tight high-speed turn
      const drifting = (braking && speed > 75) || (Math.abs(steering) > 0.6 && speed > (isBike ? 220 : 175));
      screechGain.gain.setTargetAtTime(drifting ? Math.min(0.11, speed / 1800) : 0, now, 0.04);

      // Wind rush at higher speed (stronger on open sports bike!)
      const windLevel = speed > 90 ? Math.min(isBike ? 0.1 : 0.04, (speed - 90) / (isBike ? 2800 : 4500)) : 0;
      windGain.gain.setTargetAtTime(windLevel, now, 0.08);

      // Dynamic music intensity & subtle ducking so engines roar cleanly through the soundtrack
      musicActiveIntensity = Math.min(1, speedRatio + (heat > 0 ? 0.45 : 0));
      if (musicOn && musicGain) {
        const targetMusic = throttle ? 0.17 : speed > 40 ? 0.2 : 0.24;
        musicGain.gain.setTargetAtTime(targetMusic, now, 0.18);
      }
    },
  };
})();
