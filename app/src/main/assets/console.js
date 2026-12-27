// Realistic Cockpit Console Controller: draggable leather steering wheel, metallic pedals, SVG analog tachometer & shift LEDs
(function () {
  window.WHEEL_STEER = null;

  function makeEl(html) {
    const t = document.createElement('template');
    t.innerHTML = html.trim();
    return t.content.firstElementChild;
  }

  function initConsole() {
    const p = document.getElementById('p');
    if (!p || document.getElementById('wheel-pad')) return;

    // 1. Upgrade Speedometer into Analog SVG Tachometer + Shift Lights + Digital Readout
    const sp = document.getElementById('speedo');
    if (sp) {
      let ticks = '';
      for (let i = 0; i <= 16; i++) {
        const ang = (-135 + (i / 16) * 270) * (Math.PI / 180);
        const r1 = i % 4 === 0 ? 44 : 47;
        const r2 = 53;
        const x1 = 64 + Math.sin(ang) * r1;
        const y1 = 60 - Math.cos(ang) * r1;
        const x2 = 64 + Math.sin(ang) * r2;
        const y2 = 60 - Math.cos(ang) * r2;
        const col = i >= 13 ? '#ff3d47' : i >= 10 ? '#fbbf24' : '#e2e8f0';
        const sw = i % 4 === 0 ? 2.2 : 1.1;
        ticks += `<line x1="${x1.toFixed(1)}" y1="${y1.toFixed(1)}" x2="${x2.toFixed(1)}" y2="${y2.toFixed(1)}" stroke="${col}" stroke-width="${sw}" stroke-linecap="round"/>`;
      }
      sp.innerHTML = `
        <div id="sp-shift-leds">
          <span></span><span></span><span></span><span></span><span></span><span></span><span></span>
        </div>
        <div id="sp-dial">
          <svg id="sp-svg" viewBox="0 0 128 76" aria-hidden="true">
            <defs>
              <linearGradient id="rpmGrad" x1="0%" y1="100%" x2="100%" y2="0%">
                <stop offset="0%" stop-color="#22c55e"/>
                <stop offset="65%" stop-color="#fbbf24"/>
                <stop offset="100%" stop-color="#ff3d47"/>
              </linearGradient>
            </defs>
            <path d="M 20 69 A 48 48 0 1 1 108 69" fill="none" stroke="rgba(255,255,255,0.12)" stroke-width="6" stroke-linecap="round"/>
            <path id="sp-arc" d="M 20 69 A 48 48 0 1 1 108 69" fill="none" stroke="url(#rpmGrad)" stroke-width="6" stroke-linecap="round" stroke-dasharray="224" stroke-dashoffset="224"/>
            ${ticks}
            <g id="sp-needle" transform="rotate(-122 64 60)">
              <polygon points="62.2,62 64,11 65.8,62" fill="#ff4d4f"/>
              <circle cx="64" cy="60" r="4.5" fill="#e2e8f0"/>
              <circle cx="64" cy="60" r="2" fill="#0f172a"/>
            </g>
          </svg>
          <div id="sp-center">
            <span id="sp-val">0</span>
            <span id="sp-unit">km/h</span>
          </div>
        </div>
        <div id="sp-footer">
          <span id="sp-kind">CAR</span>
          <div id="sp-lights">
            <span class="sp-dot head-on" id="dot-head" title="Headlights"></span>
            <span class="sp-dot" id="dot-siren" title="Alert"></span>
          </div>
          <span id="sp-gear">N</span>
        </div>`;
    }

    // 2. Build Leather-Wrapped 3D Steering Wheel (driving) + Thumbstick (walking)
    const wheelPad = makeEl(`
      <div id="wheel-pad" aria-label="Steering wheel">
        <svg id="wheel-ring" viewBox="0 0 120 120" aria-hidden="true">
          <defs>
            <linearGradient id="spokeMet" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stop-color="#e2e8f0"/>
              <stop offset="45%" stop-color="#64748b"/>
              <stop offset="100%" stop-color="#1e293b"/>
            </linearGradient>
            <radialGradient id="hornPad" cx="42%" cy="34%" r="70%">
              <stop offset="0%" stop-color="#334155"/>
              <stop offset="70%" stop-color="#0f172a"/>
              <stop offset="100%" stop-color="#020617"/>
            </radialGradient>
          </defs>
          <!-- Outer stitched leather rim -->
          <circle cx="60" cy="60" r="50" fill="none" stroke="#111827" stroke-width="14"/>
          <circle cx="60" cy="60" r="50" fill="none" stroke="#263042" stroke-width="11"/>
          <circle cx="60" cy="60" r="50" fill="none" stroke="rgba(255,255,255,0.16)" stroke-width="2" stroke-dasharray="10 140"/>
          <!-- Red racing 12 o'clock center stripe -->
          <path d="M 55.5 5 A 55 55 0 0 1 64.5 5 L 64.5 17 A 43 43 0 0 0 55.5 17 Z" fill="#ef4444"/>
          <!-- Brushed aluminum 3 spokes -->
          <polygon points="15,52 44,54 44,66 15,68" fill="url(#spokeMet)"/>
          <polygon points="105,52 76,54 76,66 105,68" fill="url(#spokeMet)"/>
          <polygon points="52,74 68,74 66,105 54,105" fill="url(#spokeMet)"/>
          <!-- Grip thumb notches -->
          <rect x="11" y="42" width="12" height="10" rx="5" fill="#1e293b" stroke="#475569" stroke-width="1"/>
          <rect x="97" y="42" width="12" height="10" rx="5" fill="#1e293b" stroke="#475569" stroke-width="1"/>
          <!-- Center leather horn pad -->
          <circle cx="60" cy="60" r="20" fill="url(#hornPad)" stroke="#64748b" stroke-width="2"/>
          <text x="60" y="63" text-anchor="middle" font-size="8.5" font-weight="900" fill="#fbbf24" letter-spacing="0.8">HORN</text>
        </svg>
        <span id="wheel-horn-hint">STEER</span>
      </div>`);

    const walkPad = makeEl(`<div id="walk-pad" aria-label="Move stick"><div id="walk-knob"></div></div>`);

    // 3. Build Realistic Driving Pedals (Reverse, Brake, RACE) — shown only when driving
    const pedalDeck = makeEl(`
      <div id="pedal-deck">
        <button class="pedal-btn" id="pedal-rev" type="button" aria-label="Reverse">
          <span class="p-cap">REV</span>
        </button>
        <button class="pedal-btn" id="pedal-brake" type="button" aria-label="Brake">
          <div class="p-holes"><i></i><i></i><i></i><i></i><i></i><i></i></div>
          <span class="p-cap">BRAKE</span>
        </button>
        <button class="pedal-btn" id="pedal-gas" type="button" aria-label="Race accelerate">
          <div class="p-holes"><i></i><i></i><i></i><i></i><i></i><i></i><i></i><i></i></div>
          <span class="p-cap">RACE</span>
        </button>
      </div>`);

    // 4. Driving-Only Action Strip (Horn, Street Race Mode, Exit) — NO ignite button!
    const driveActions = makeEl(`
      <div id="drive-actions">
        <button class="round-tactile" id="btn-horn-ui" type="button" aria-label="Horn">
          <svg viewBox="0 0 24 24"><path d="M3 10v4h4l5 4V6L7 10H3zm13.5 2c0-1.77-1.02-3.29-2.5-4.03v8.05c1.48-.73 2.5-2.25 2.5-4.02zM14 3.23v2.06c2.89.86 5 3.54 5 6.71s-2.11 5.85-5 6.71v2.06c4.01-.91 7-4.49 7-8.77s-2.99-7.86-7-8.77z"/></svg>
        </button>
        <button class="drv-pill" id="btn-street-race" type="button" aria-label="Start street race">
          <svg viewBox="0 0 24 24"><path d="M14.4 6L14 4H5v17h2v-7h5.6l.4 2h7V6h-5.6z"/></svg>
          <span>RACE</span>
        </button>
        <button class="drv-pill" id="btn-exit-ui" type="button" aria-label="Exit vehicle">
          <span>EXIT</span>
        </button>
      </div>`);

    // 4b. Walking-Only Fighting & Action Console (Fire, Fight punch, Sprint Run, contextual Hop-In)
    const walkConsole = makeEl(`
      <div id="walk-console">
        <button id="btn-enter-ui" type="button" aria-label="Enter nearby vehicle">
          <span id="enter-lbl">CAR</span>
        </button>
        <div class="walk-row">
          <button class="action-pad-btn" id="btn-fight-ui" type="button" aria-label="Fight punch">
            <svg viewBox="0 0 24 24"><path d="M13 2L4 14h6l-1 8 9-12h-6l1-8z"/></svg>
            <span>FIGHT</span>
          </button>
          <button class="action-pad-btn" id="btn-fire-ui" type="button" aria-label="Fire weapon">
            <svg viewBox="0 0 24 24"><path d="M12 2a1 1 0 0 1 1 1v2.07A7 7 0 0 1 18.93 11H21a1 1 0 1 1 0 2h-2.07A7 7 0 0 1 13 18.93V21a1 1 0 1 1-2 0v-2.07A7 7 0 0 1 5.07 13H3a1 1 0 1 1 0-2h2.07A7 7 0 0 1 11 5.07V3a1 1 0 0 1 1-1zm0 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/></svg>
            <span>FIRE</span>
          </button>
        </div>
        <button class="action-pad-btn" id="btn-run-ui" type="button" aria-label="Run forward">
          <svg viewBox="0 0 24 24"><path d="M13.5 5.5c1.1 0 2-.9 2-2s-.9-2-2-2-2 .9-2 2 .9 2 2 2zM9.8 8.9L7 23h2.1l1.8-8 2.1 2v6h2v-7.5l-2.1-2 .6-3C14.8 12 16.8 13 19 13v-2c-1.9 0-3.5-1-4.3-2.4l-1-1.6c-.4-.6-1-1-1.7-1-.3 0-.5.1-.8.1L6 8.3V13h2V9.6l1.8-.7z"/></svg>
          <span>RUN</span>
        </button>
      </div>`);

    // 5. Build Left Sleek Glass Utility Switch Rack
    const switchRack = makeEl(`
      <div id="switch-rack">
        <div class="switch-row">
          <button class="cockpit-chip" id="sw-job" type="button" aria-label="Job">
            <svg viewBox="0 0 24 24"><path d="M12 2l3 6 6 .9-4.5 4.4 1 6.2L12 16.5 6.5 19.5l1-6.2L3 8.9 9 8z"/></svg>
            <span>JOB</span>
          </button>
          <button class="cockpit-chip" id="sw-view" type="button" aria-label="Camera view">
            <svg viewBox="0 0 24 24"><path d="M12 5c-7 0-11 7-11 7s4 7 11 7 11-7 11-7-4-7-11-7zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8z"/></svg>
            <span>CAM</span>
          </button>
        </div>
        <div class="switch-row">
          <button class="cockpit-chip active" id="sw-song" type="button" aria-label="Toggle music">
            <svg viewBox="0 0 24 24"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>
            <span id="sw-song-lbl">ON</span>
          </button>
          <button class="cockpit-chip active" id="sw-voice" type="button" aria-label="Toggle voice">
            <svg viewBox="0 0 24 24"><path d="M12 14a3 3 0 0 0 3-3V5a3 3 0 0 0-6 0v6a3 3 0 0 0 3 3zm5-3a5 5 0 0 1-10 0H5a7 7 0 0 0 6 6.92V21h2v-3.08A7 7 0 0 0 19 11h-2z"/></svg>
            <span id="sw-voice-lbl">ON</span>
          </button>
        </div>
        <div class="switch-row">
          <button class="cockpit-chip" id="sw-spray" type="button" aria-label="Respray">
            <svg viewBox="0 0 24 24"><path d="M18 4V3a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v4a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V6h1v4H9v11a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-9h8V4h-3z"/></svg>
            <span>PAINT</span>
          </button>
          <button class="cockpit-chip" id="sw-qual" type="button" aria-label="Graphics quality">
            <svg viewBox="0 0 24 24"><path d="M19.14 12.94a7.5 7.5 0 0 0 0-1.88l2.03-1.58-1.92-3.32-2.39.96a7.2 7.2 0 0 0-1.62-.94L14.88 3h-3.84l-.36 2.54c-.59.24-1.13.56-1.62.94l-2.39-.96-1.92 3.32 2.03 1.58a7.5 7.5 0 0 0 0 1.88l-2.03 1.58 1.92 3.32 2.39-.96c.49.38 1.03.7 1.62.94l.36 2.54h3.84l.36-2.54c.59-.24 1.13-.56 1.62-.94l2.39.96 1.92-3.32-2.03-1.58zM12 15.5a3.5 3.5 0 1 1 0-7 3.5 3.5 0 0 1 0 7z"/></svg>
            <span id="sw-qual-lbl">LOW</span>
          </button>
        </div>
      </div>`);

    p.appendChild(wheelPad);
    p.appendChild(walkPad);
    p.appendChild(pedalDeck);
    p.appendChild(driveActions);
    p.appendChild(walkConsole);
    p.appendChild(switchRack);

    // ----- Steering Wheel Touch Logic -----
    const wheelRing = document.getElementById('wheel-ring');
    let wheelPtr = null;
    let wheelStartX = 0;

    function updateWheelVisual(steer) {
      if (!wheelRing) return;
      wheelRing.style.transform = `rotate(${(steer * 95).toFixed(1)}deg)`;
    }

    wheelPad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (typeof sound === 'function') sound();
      const rect = wheelPad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const distC = Math.hypot(e.clientX - cx, e.clientY - cy);
      // Tapping center horn pad sounds the horn!
      if (distC < 21 && window.PascaAudio) {
        PascaAudio.horn(typeof ride !== 'undefined' && ride && !!ride.isBike);
        return;
      }
      wheelPtr = e.pointerId;
      wheelStartX = e.clientX;
      wheelRing.classList.remove('releasing');
      wheelPad.setPointerCapture(e.pointerId);
      // Immediate gentle steer based on tap side
      const init = Math.max(-1, Math.min(1, (e.clientX - cx) / 42));
      window.WHEEL_STEER = init;
      updateWheelVisual(init);
    });

    wheelPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== wheelPtr) return;
      e.preventDefault();
      const rect = wheelPad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const delta = (e.clientX - wheelStartX) * 0.65 + (e.clientX - cx) * 0.55;
      const steer = Math.max(-1, Math.min(1, delta / 46));
      window.WHEEL_STEER = steer;
      updateWheelVisual(steer);
    });

    function releaseWheel(e) {
      if (e && e.pointerId !== wheelPtr) return;
      wheelPtr = null;
      window.WHEEL_STEER = null;
      wheelRing.classList.add('releasing');
      updateWheelVisual(0);
    }
    wheelPad.addEventListener('pointerup', releaseWheel);
    wheelPad.addEventListener('pointercancel', releaseWheel);

    // ----- Walk Analog Stick Touch Logic -----
    const walkKnob = document.getElementById('walk-knob');
    let walkPtr = null;

    function handleWalkMove(clientX, clientY) {
      const rect = walkPad.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const dx = clientX - cx;
      const dy = clientY - cy;
      const r = Math.hypot(dx, dy);
      const maxR = 36;
      const clamped = Math.min(maxR, r);
      const ang = Math.atan2(dy, dx);
      walkKnob.style.transform = `translate(${(Math.cos(ang) * clamped).toFixed(1)}px, ${(Math.sin(ang) * clamped).toFixed(1)}px)`;
      const nx = dx / maxR;
      const ny = dy / maxR;
      window.WHEEL_STEER = Math.abs(nx) > 0.16 ? Math.max(-1, Math.min(1, nx)) : 0;
      K.arrowup = ny < -0.22 ? 1 : 0;
      K.arrowdown = ny > 0.25 ? 1 : 0;
    }

    walkPad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (typeof sound === 'function') sound();
      walkPtr = e.pointerId;
      walkPad.setPointerCapture(e.pointerId);
      handleWalkMove(e.clientX, e.clientY);
    });
    walkPad.addEventListener('pointermove', (e) => {
      if (e.pointerId !== walkPtr) return;
      e.preventDefault();
      handleWalkMove(e.clientX, e.clientY);
    });
    function releaseWalk(e) {
      if (e && e.pointerId !== walkPtr) return;
      walkPtr = null;
      walkKnob.style.transform = 'translate(0px, 0px)';
      window.WHEEL_STEER = null;
      K.arrowup = 0;
      K.arrowdown = 0;
    }
    walkPad.addEventListener('pointerup', releaseWalk);
    walkPad.addEventListener('pointercancel', releaseWalk);

    // ----- Realistic Pedal Wiring -----
    function bindPedal(id, keyName) {
      const el = document.getElementById(id);
      if (!el) return;
      const down = (e) => {
        e.preventDefault();
        if (typeof sound === 'function') sound();
        el.classList.add('pressed');
        K[keyName] = 1;
        el.setPointerCapture(e.pointerId);
      };
      const up = (e) => {
        if (e) e.preventDefault();
        el.classList.remove('pressed');
        K[keyName] = 0;
      };
      el.addEventListener('pointerdown', down);
      el.addEventListener('pointerup', up);
      el.addEventListener('pointercancel', up);
      el.addEventListener('pointerleave', up);
    }
    bindPedal('pedal-gas', 'arrowup');
    bindPedal('pedal-brake', ' ');
    bindPedal('pedal-rev', 'arrowdown');
    bindPedal('btn-run-ui', 'arrowup');

    // ----- Action Buttons -----
    function bindTap(id, handler) {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', (e) => {
        e.preventDefault();
        if (typeof sound === 'function') sound();
        handler();
      });
    }

    bindTap('btn-exit-ui', () => { if (typeof key === 'function') key('e'); });
    bindTap('btn-enter-ui', () => { if (typeof key === 'function') key('e'); });
    bindTap('btn-street-race', () => { if (typeof key === 'function') key('g'); });
    bindTap('btn-fire-ui', () => { if (typeof key === 'function') key('f'); });
    bindTap('btn-fight-ui', () => { if (typeof key === 'function') key('p'); });
    bindTap('btn-horn-ui', () => {
      if (window.PascaAudio) PascaAudio.horn(typeof ride !== 'undefined' && ride && !!ride.isBike);
    });
    bindTap('sw-job', () => { if (typeof key === 'function') key('j'); });
    bindTap('sw-view', () => { if (typeof key === 'function') key('v'); });
    bindTap('sw-spray', () => { if (typeof key === 'function') key('r'); });
    bindTap('sw-song', () => { if (typeof key === 'function') key('u'); });
    bindTap('sw-voice', () => { if (typeof key === 'function') key('m'); });
    bindTap('sw-qual', () => { if (typeof key === 'function') key('q'); });

    // 6. Build sleek Licenses & Credits button + full Attribution Modal
    const licBtn = makeEl(`<button id="lic-btn" type="button" aria-label="Licenses and credits">© 2026 Rahul G N</button>`);
    const licModal = makeEl(`
      <div id="lic-modal" role="dialog" aria-modal="true" aria-label="Licensing and Credits">
        <div id="lic-card">
          <h3>Cheerful Pasca</h3>
          <div class="lic-item">
            <strong>© 2026 Rahul G N. All rights reserved.</strong><br>
            Original game code, Android app, cockpit UI, 3D sports bike model, procedural engine audio &amp; background song.
          </div>

          <h4>Third-Party 3D Models (Sketchfab)</h4>
          <div class="lic-item">
            <a href="https://sketchfab.com/3d-models/2025-toyota-fortuner-sigma-4-neo-drive-f0a74cbf36d94b3099410312d7abf154">2025 Toyota Fortuner Sigma 4</a> — Ddiaz Design
            <span class="lic-tag nc">CC BY-NC-SA 4.0</span><br><small>Compressed for mobile.</small>
          </div>
          <div class="lic-item">
            <a href="https://sketchfab.com/3d-models/japanese-bus-nagoya-city-bus-aichi-37c0a04a7aef4139b6aa037d17e768e5">Nagoya City Bus (Aichi)</a> — VRC-IW
            <span class="lic-tag nc">CC BY-NC 4.0</span><br><small>Resized for city scale.</small>
          </div>
          <div class="lic-item">
            <a href="https://sketchfab.com/3d-models/1970-buick-gsx-121bbfc2b4ef4c72a52f4c664765e69c">1970 Buick GSX</a> — OUTPISTON
            <span class="lic-tag nc">CC BY-NC-SA 4.0</span><br><small>Compressed for mobile.</small>
          </div>
          <div class="lic-item">
            <a href="https://sketchfab.com/3d-models/2022-suzuki-swift-12-glx-f6c3e0570046406483f1be8ccf3d28b5">2022 Suzuki Swift 1.2 GLX</a> — Ddiaz Design
            <span class="lic-tag nc">CC BY-NC-SA 4.0</span><br><small>Compressed for mobile.</small>
          </div>
          <div class="lic-item">
            <a href="https://sketchfab.com/3d-models/gravel-rally-tree-pack-27-trees-3-seasons-65da19fc1a4449a988f8dbaf2513ae59">Gravel Rally Tree Pack</a> — deni_spa
            <span class="lic-tag">CC BY 4.0</span><br><small>Trimmed for performance.</small>
          </div>

          <h4>Libraries &amp; Audio</h4>
          <div class="lic-item">
            <strong>Three.js r128</strong> (GLTFLoader, BufferGeometryUtils)
            <span class="lic-tag mit">MIT License</span><br><small>Copyright © 2010–2021 Three.js Authors.</small>
          </div>
          <div class="lic-item">
            <strong>Audio &amp; Music</strong>
            <span class="lic-tag mit">Original Synth</span><br><small>Generated in real time via Web Audio API. No external copyrighted tracks.</small>
          </div>

          <div class="lic-warn">
            <strong>Commercial Release Note:</strong> The 4 car/bus Sketchfab models above use Non-Commercial (NC) licenses. Replace those 4 models before selling or monetizing this app.
          </div>

          <div id="lic-actions">
            <button id="lic-reset" type="button">Reset save</button>
            <button id="lic-close" type="button">Close</button>
          </div>
        </div>
      </div>`);
    const root = document.getElementById('w') || document.body;
    root.appendChild(licBtn);
    root.appendChild(licModal);

    licBtn.addEventListener('click', (e) => {
      e.preventDefault();
      licModal.classList.add('open');
    });
    document.getElementById('lic-close').addEventListener('click', () => {
      licModal.classList.remove('open');
    });
    licModal.addEventListener('click', (e) => {
      if (e.target === licModal) licModal.classList.remove('open');
    });
    let resetArmed = false;
    const licReset = document.getElementById('lic-reset');
    licReset.addEventListener('click', () => {
      if (!resetArmed) {
        resetArmed = true;
        licReset.textContent = 'Tap again';
        return;
      }
      try { localStorage.removeItem('marigold-heat-save'); } catch (e) {}
      location.reload();
    });

    // Keyboard visual sync for pedals
    addEventListener('keydown', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowup' || k === 'w') document.getElementById('pedal-gas')?.classList.add('pressed');
      if (k === ' ') document.getElementById('pedal-brake')?.classList.add('pressed');
      if (k === 'arrowdown' || k === 's') document.getElementById('pedal-rev')?.classList.add('pressed');
    });
    addEventListener('keyup', (e) => {
      const k = e.key.toLowerCase();
      if (k === 'arrowup' || k === 'w') document.getElementById('pedal-gas')?.classList.remove('pressed');
      if (k === ' ') document.getElementById('pedal-brake')?.classList.remove('pressed');
      if (k === 'arrowdown' || k === 's') document.getElementById('pedal-rev')?.classList.remove('pressed');
    });
  }

  // Cached DOM refs + previous state to eliminate redundant DOM mutations per frame
  const cache = {};
  const prev = {
    driving: null,
    enterVis: null,
    enterTxt: '',
    songKey: '',
    voiceKey: '',
    qualTxt: '',
    kmh: -1,
    kindTxt: '',
    gearTxt: '',
    needleDeg: -999,
    arcOff: -999,
    ledKey: '',
    sirenCls: '',
    spCls: '',
    wheelDeg: -999,
  };

  function getCached() {
    if (cache.ready) return cache;
    cache.wheelPad = document.getElementById('wheel-pad');
    if (!cache.wheelPad) return null;
    cache.walkPad = document.getElementById('walk-pad');
    cache.pedalDeck = document.getElementById('pedal-deck');
    cache.driveActions = document.getElementById('drive-actions');
    cache.walkConsole = document.getElementById('walk-console');
    cache.enterBtn = document.getElementById('btn-enter-ui');
    cache.enterLbl = document.getElementById('enter-lbl');
    cache.swSong = document.getElementById('sw-song');
    cache.swSongLbl = document.getElementById('sw-song-lbl');
    cache.swVoice = document.getElementById('sw-voice');
    cache.swVoiceLbl = document.getElementById('sw-voice-lbl');
    cache.swQualLbl = document.getElementById('sw-qual-lbl');
    cache.sp = document.getElementById('speedo');
    cache.valEl = document.getElementById('sp-val');
    cache.kindEl = document.getElementById('sp-kind');
    cache.gearEl = document.getElementById('sp-gear');
    cache.needle = document.getElementById('sp-needle');
    cache.arc = document.getElementById('sp-arc');
    cache.leds = document.querySelectorAll('#sp-shift-leds span');
    cache.sirenDot = document.getElementById('dot-siren');
    cache.wheelRing = document.getElementById('wheel-ring');
    cache.ready = true;
    return cache;
  }

  // Called each frame from draw() — only touches DOM when values actually change
  window.updateCockpitUI = function (rideObj, nearVehicle, heatLevel, isHighQ, isVoiceOn, isMusicOn) {
    let c = getCached();
    if (!c) {
      initConsole();
      c = getCached();
      if (!c) return;
    }

    const driving = !!rideObj;
    if (prev.driving !== driving) {
      prev.driving = driving;
      c.wheelPad.style.display = driving ? 'flex' : 'none';
      c.walkPad.style.display = driving ? 'none' : 'flex';
      c.pedalDeck.style.display = driving ? 'flex' : 'none';
      c.driveActions.style.display = driving ? 'flex' : 'none';
      c.walkConsole.style.display = driving ? 'none' : 'flex';
      if (c.sp) c.sp.style.display = driving ? 'block' : 'none';
    }

    // Contextual Hop-In button (walking mode only, appears ONLY when near a car, bike, or bus!)
    const showEnter = !driving && !!nearVehicle;
    if (prev.enterVis !== showEnter) {
      prev.enterVis = showEnter;
      c.enterBtn.style.display = showEnter ? 'flex' : 'none';
    }
    if (showEnter) {
      const nearIsBus = !!(nearVehicle.isBus || nearVehicle.bus);
      const et = 'GET IN · ' + (nearVehicle.isBike ? 'BIKE' : nearIsBus ? 'BUS' : ['BUICK', 'SUV', 'SWIFT'][nearVehicle.carType ?? 0] || 'CAR');
      if (prev.enterTxt !== et) { prev.enterTxt = et; c.enterLbl.textContent = et; }
    }

    // Utility toggle labels & glow states
    const songKey = isMusicOn ? '1' : '0';
    if (prev.songKey !== songKey) {
      prev.songKey = songKey;
      c.swSong.className = 'cockpit-chip' + (isMusicOn ? ' active' : '');
      c.swSongLbl.textContent = isMusicOn ? 'ON' : 'OFF';
    }
    const voiceKey = isVoiceOn ? '1' : '0';
    if (prev.voiceKey !== voiceKey) {
      prev.voiceKey = voiceKey;
      c.swVoice.className = 'cockpit-chip' + (isVoiceOn ? ' active' : '');
      c.swVoiceLbl.textContent = isVoiceOn ? 'ON' : 'OFF';
    }
    const qualTxt = isHighQ ? 'HIGH' : 'LOW';
    if (prev.qualTxt !== qualTxt) {
      prev.qualTxt = qualTxt;
      c.swQualLbl.textContent = qualTxt;
    }

    if (!driving || !c.sp) return;

    const kmh = Math.round(Math.abs(rideObj.v || 0) / 3.1);
    const metrics = window.PascaAudio ? PascaAudio.getMetrics() : { rpm: 0.15, gear: 1 };
    const rpm = Math.max(0, Math.min(1, metrics.rpm || 0));

    if (prev.kmh !== kmh) { prev.kmh = kmh; c.valEl.textContent = String(kmh); }

    const isBusRide = !!(rideObj.isBus || rideObj.bus || rideObj.col === '#8ecae6');
    const kindTxt = rideObj.isBike ? 'BIKE' : isBusRide ? 'BUS' : ['BUICK', 'SUV', 'SWIFT'][rideObj.carType ?? 0] || 'CAR';
    if (prev.kindTxt !== kindTxt) {
      prev.kindTxt = kindTxt;
      c.kindEl.textContent = kindTxt;
      c.kindEl.className = rideObj.isBike ? 'bike' : '';
    }

    const gearTxt = metrics.gear < 0 ? 'R' : metrics.gear === 0 ? 'N' : String(metrics.gear);
    if (prev.gearTxt !== gearTxt) { prev.gearTxt = gearTxt; c.gearEl.textContent = gearTxt; }

    const deg = Math.round(-122 + rpm * 244);
    if (prev.needleDeg !== deg && c.needle) {
      prev.needleDeg = deg;
      c.needle.setAttribute('transform', `rotate(${deg} 64 60)`);
    }

    const arcOff = Math.round(224 * (1 - rpm));
    if (prev.arcOff !== arcOff && c.arc) {
      prev.arcOff = arcOff;
      c.arc.setAttribute('stroke-dashoffset', String(arcOff));
    }

    const lit = Math.round(rpm * c.leds.length);
    const blinkRed = rpm > 0.92 && (Date.now() % 140 < 70);
    const ledKey = blinkRed ? 'R' : String(lit);
    if (prev.ledKey !== ledKey) {
      prev.ledKey = ledKey;
      c.leds.forEach((led, idx) => {
        if (blinkRed) led.className = 'on-r';
        else if (idx < lit) led.className = idx >= 5 ? 'on-r' : idx >= 3 ? 'on-a' : 'on-g';
        else led.className = '';
      });
    }

    const sirenCls = 'sp-dot' + (heatLevel > 0 && Date.now() % 400 < 200 ? ' warn-on' : '');
    if (prev.sirenCls !== sirenCls && c.sirenDot) { prev.sirenCls = sirenCls; c.sirenDot.className = sirenCls; }

    const spCls = (rideObj.isBike ? 'bike' : '') + (kmh >= 110 ? ' fast' : '');
    if (prev.spCls !== spCls) { prev.spCls = spCls; c.sp.className = spCls; }

    if (window.WHEEL_STEER === null && c.wheelRing) {
      const kt = ((K.arrowright || K.d) ? 1 : 0) - ((K.arrowleft || K.a) ? 1 : 0);
      const wd = kt * 68;
      if (prev.wheelDeg !== wd) {
        prev.wheelDeg = wd;
        c.wheelRing.style.transform = `rotate(${wd}deg)`;
      }
    }
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initConsole);
  } else {
    initConsole();
  }
})();
