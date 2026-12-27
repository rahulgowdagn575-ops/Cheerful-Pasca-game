// Advanced Real-Time Graphics Pipeline for Cheerful Pasca (Three.js r128, 100% offline WebGL):
// 1) Procedural PBR Textures (Albedo + RoughnessMap + NormalMap)
// 2) Real-Time Planar Reflections (mirrored camera WebGLRenderTarget + Fresnel ripple shader)
// 3) Emissive Bloom (threshold extract + separable Gaussian blur + additive composite)
// 4) Particles (exhaust smoke / tire skid dust, floating pollen / night fireflies, impact sparks)
// 5) Volumetric Light (sun god-ray shafts + dusk/night streetlamp light cones)
// 6) Dynamic Cinematic Color Grading (time-of-day split-tone, saturation, contrast, vignette)
(function () {
  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  }

  function makeNormalFromHeight(hCanvas, strength) {
    const w = hCanvas.width;
    const h = hCanvas.height;
    const src = hCanvas.getContext('2d').getImageData(0, 0, w, h).data;
    const outC = makeCanvas(w, h);
    const oq = outC.getContext('2d');
    const out = oq.createImageData(w, h);
    const sample = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const dx = (sample(x - 1, y) - sample(x + 1, y)) * strength;
        const dy = (sample(x, y - 1) - sample(x, y + 1)) * strength;
        const len = Math.hypot(dx, dy, 1);
        const i = (y * w + x) * 4;
        out.data[i] = ((dx / len) * 0.5 + 0.5) * 255;
        out.data[i + 1] = ((dy / len) * 0.5 + 0.5) * 255;
        out.data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
        out.data[i + 3] = 255;
      }
    }
    oq.putImageData(out, 0, 0);
    return outC;
  }

  // Soft radial sprite for particles
  function makeSpriteTex(T) {
    const c = makeCanvas(64, 64);
    const q = c.getContext('2d');
    const g = q.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.65)');
    g.addColorStop(0.7, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    q.fillStyle = g;
    q.fillRect(0, 0, 64, 64);
    return new T.CanvasTexture(c);
  }

  // 1) Procedural PBR Texture Sets (Albedo + RoughnessMap + NormalMap)
  function buildAsphaltPBR(T, repeat) {
    const S = 256;
    const alb = makeCanvas(S, S);
    const aq = alb.getContext('2d');
    const rgh = makeCanvas(S, S);
    const rq = rgh.getContext('2d');
    const hgt = makeCanvas(S, S);
    const hq = hgt.getContext('2d');

    aq.fillStyle = '#2d3036'; aq.fillRect(0, 0, S, S);
    rq.fillStyle = '#dadada'; rq.fillRect(0, 0, S, S);
    hq.fillStyle = '#808080'; hq.fillRect(0, 0, S, S);

    // Subtle aggregate stone grain
    for (let i = 0; i < 9500; i++) {
      const x = Math.random() * S;
      const y = Math.random() * S;
      const v = Math.random();
      const s = 1 + Math.random() * 1.8;
      aq.fillStyle = v < 0.45 ? 'rgba(12,14,18,0.45)' : v < 0.88 ? 'rgba(95,100,110,0.28)' : 'rgba(175,180,190,0.18)';
      aq.fillRect(x, y, s, s);
      const hv = 90 + Math.floor(v * 95);
      hq.fillStyle = `rgb(${hv},${hv},${hv})`;
      hq.fillRect(x, y, s, s);
      const rv = 175 + Math.floor(v * 68);
      rq.fillStyle = `rgb(${rv},${rv},${rv})`;
      rq.fillRect(x, y, s, s);
    }
    // Damp micro-puddle patches (smoother roughness -> crisp specular sheen!)
    for (let i = 0; i < 8; i++) {
      const px = Math.random() * S;
      const py = Math.random() * S;
      const pr = 20 + Math.random() * 44;
      const rg = rq.createRadialGradient(px, py, 2, px, py, pr);
      rg.addColorStop(0, 'rgba(38,38,38,0.75)');
      rg.addColorStop(1, 'rgba(38,38,38,0)');
      rq.fillStyle = rg;
      rq.fillRect(px - pr, py - pr, pr * 2, pr * 2);

      const ag = aq.createRadialGradient(px, py, 2, px, py, pr);
      ag.addColorStop(0, 'rgba(14,16,22,0.35)');
      ag.addColorStop(1, 'rgba(14,16,22,0)');
      aq.fillStyle = ag;
      aq.fillRect(px - pr, py - pr, pr * 2, pr * 2);
    }

    const wrap = (cv) => {
      const t = new T.CanvasTexture(cv);
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.repeat.set(repeat, repeat);
      t.anisotropy = 8;
      return t;
    };
    return new T.MeshStandardMaterial({
      map: wrap(alb),
      roughnessMap: wrap(rgh),
      normalMap: wrap(makeNormalFromHeight(hgt, 2.8)),
      normalScale: new T.Vector2(1.0, 1.0),
      roughness: 1.0,
      metalness: 0.14,
      envMapIntensity: 1.5,
    });
  }

  window.PascaFX = {
    init: function (T, ren, sc, cam, opts) {
      const N = opts.N;
      const B = opts.B;
      const R = opts.R;
      const ZONE = opts.ZONE;
      const state = {
        ready: false,
        fboOK: false,
        planarOK: false,
        night: 0,
        lastW: 0,
        lastH: 0,
      };

      // ---- 1) Upgrade ground asphalt with crisp multi-map PBR material ----
      const reflOccluders = [];
      try {
        const pbrRoad = buildAsphaltPBR(T, 44);
        sc.traverse((o) => {
          if (!o.isMesh || o.isInstancedMesh || !o.geometry) return;
          if (o.geometry.boundingBox == null) o.geometry.computeBoundingBox();
          const bb = o.geometry.boundingBox;
          if (!bb) return;
          const sz = new T.Vector3();
          bb.getSize(sz);
          if (Math.abs(sz.x - N) < 20 && Math.abs(sz.z - N) < 20 && bb.max.y <= 0.1) {
            o.material = pbrRoad;
            o.receiveShadow = true;
            reflOccluders.push(o);
          } else if (bb.max.y <= 0.1 && bb.min.y >= -4 && Math.max(sz.x, sz.z) > 1000) {
            // Sea/ocean plane sits below y=0 and would occlude the mirrored camera looking upward
            reflOccluders.push(o);
          }
        });
      } catch (e) {}

      // ---- 2) Real-Time Planar Reflections (park ponds + glossy wet boulevard patches) ----
      let planarRT = null;
      let reflCam = null;
      let reflMeshes = [];
      let pondReflMat = null;
      let roadReflMat = null;
      const reflTexMatrix = new T.Matrix4();
      const reflLookTarget = new T.Vector3();
      const reflDir = new T.Vector3();
      const biasMatrix = new T.Matrix4().set(
        0.5, 0, 0, 0.5,
        0, 0.5, 0, 0.5,
        0, 0, 0.5, 0.5,
        0, 0, 0, 1
      );
      try {
        planarRT = new T.WebGLRenderTarget(512, 512, {
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
          format: T.RGBAFormat,
          type: T.UnsignedByteType,
          depthBuffer: true,
        });
        reflCam = cam.clone();
        const makeReflMat = (tintHex, opacity, rippleAmp) => new T.ShaderMaterial({
          uniforms: {
            tReflect: { value: planarRT.texture },
            uMatrix: { value: reflTexMatrix },
            uTime: { value: 0 },
            uTint: { value: new T.Color(tintHex) },
            uOpacity: { value: opacity },
            uRipple: { value: rippleAmp },
          },
          transparent: true,
          depthWrite: false,
          vertexShader: `
            uniform mat4 uMatrix;
            varying vec4 vReflUv;
            varying vec3 vWorldPos;
            void main() {
              vec4 wp = modelMatrix * vec4(position, 1.0);
              vWorldPos = wp.xyz;
              vReflUv = uMatrix * wp;
              gl_Position = projectionMatrix * viewMatrix * wp;
            }
          `,
          fragmentShader: `
            uniform sampler2D tReflect;
            uniform float uTime;
            uniform vec3 uTint;
            uniform float uOpacity;
            uniform float uRipple;
            varying vec4 vReflUv;
            varying vec3 vWorldPos;
            void main() {
              vec2 uv = vReflUv.xy / max(0.0001, vReflUv.w);
              float waveX = sin(vWorldPos.x * 0.08 + uTime * 2.1) * uRipple;
              float waveY = cos(vWorldPos.z * 0.09 - uTime * 1.7) * uRipple;
              uv = clamp(uv + vec2(waveX, waveY), 0.002, 0.998);
              vec3 refl = texture2D(tReflect, uv).rgb;
              vec3 V = normalize(cameraPosition - vWorldPos);
              float fresnel = pow(1.0 - max(0.0, V.y), 2.2);
              vec3 col = mix(uTint * 0.65, refl, 0.45 + fresnel * 0.55);
              gl_FragColor = vec4(col, uOpacity * (0.48 + fresnel * 0.52));
            }
          `,
        });
        pondReflMat = makeReflMat('#1d4b6e', 0.68, 0.0055);
        roadReflMat = makeReflMat('#141c28', 0.28, 0.0022);

        // Glossy wet reflective asphalt strip down main starting avenue & intersections
        const wetPatches = [
          { x: 455, z: 455, y: 0.48, w: 72, d: 210 },
          { x: 560, z: 455, y: 0.48, w: 170, d: 52 },
          { x: 855, z: 455, y: 0.48, w: 120, d: 58 },
        ];
        // Add live planar reflection discs on every park pond too
        for (const k in ZONE) {
          if (ZONE[k] === 'park') {
            const [bx, by] = k.split(',').map(Number);
            const px = bx * B + R + 145;
            const pz = by * B + R + 145;
            const m = new T.Mesh(new T.CircleGeometry(32.5, 28), pondReflMat);
            m.rotation.x = -Math.PI / 2;
            m.position.set(px, 8.62, pz);
            sc.add(m);
            reflMeshes.push(m);
          }
        }
        wetPatches.forEach((p) => {
          const m = new T.Mesh(new T.PlaneGeometry(p.w, p.d), roadReflMat);
          m.rotation.x = -Math.PI / 2;
          m.position.set(p.x, p.y, p.z);
          sc.add(m);
          reflMeshes.push(m);
        });
        state.planarOK = true;
      } catch (e) {
        state.planarOK = false;
      }

      // ---- 3) Volumetric Light (Sun God-Ray Shafts + Boulevard Lamp Cones) ----
      const rayMat = new T.MeshBasicMaterial({
        color: '#ffe8a8',
        transparent: true,
        opacity: 0.085,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const rayGroup = new T.Group();
      const rayLocations = [
        [655, 118, 610, 88, 220], // Golden Landmark god rays
        [455, 108, 455, 68, 210], // Starting boulevard sun shaft
        [1055, 110, 690, 74, 210], // Pasca Mall sunlight shaft
        [1455, 108, 1690, 74, 210], // Far Mall sunlight shaft
      ];
      rayLocations.forEach(([x, y, z, w, h], i) => {
        const g = new T.Mesh(new T.PlaneGeometry(w, h), rayMat);
        g.position.set(x, y, z);
        g.rotation.set(0.18, i * 0.65, -0.34);
        rayGroup.add(g);
      });
      sc.add(rayGroup);

      const coneGeo = new T.ConeGeometry(24, 42, 16, 1, true);
      coneGeo.translate(0, -21, 0);
      const coneMat = new T.MeshBasicMaterial({
        color: '#ffd27a',
        transparent: true,
        opacity: 0,
        blending: T.AdditiveBlending,
        depthWrite: false,
        side: T.DoubleSide,
      });
      const lampCones = new T.InstancedMesh(coneGeo, coneMat, 144);
      const dummy = new T.Object3D();
      let ci = 0;
      for (let bx = 0; bx < 6; bx++) {
        for (let by = 0; by < 6; by++) {
          const X = bx * B + R;
          const Z = by * B + R;
          for (const k of [95, 195]) {
            if (ci >= 144) break;
            dummy.position.set(X + k, 38, Z - 3);
            dummy.rotation.set(0, 0, 0);
            dummy.scale.set(1, 1, 1);
            dummy.updateMatrix();
            lampCones.setMatrixAt(ci++, dummy.matrix);
          }
        }
      }
      lampCones.count = ci;
      lampCones.instanceMatrix.needsUpdate = true;
      sc.add(lampCones);

      // ---- 4) Particle Systems (Exhaust/Drift Smoke, Ambient Pollen/Fireflies, Impact Sparks) ----
      const spriteTex = makeSpriteTex(T);

      // Pool A: Vehicle exhaust / drift dust (96 particles)
      const EX_N = 96;
      const exPos = new Float32Array(EX_N * 3);
      const exVel = new Float32Array(EX_N * 3);
      const exLife = new Float32Array(EX_N);
      for (let i = 0; i < EX_N; i++) exLife[i] = -1;
      const exGeo = new T.BufferGeometry();
      exGeo.setAttribute('position', new T.BufferAttribute(exPos, 3));
      const exPts = new T.Points(
        exGeo,
        new T.PointsMaterial({
          map: spriteTex,
          color: '#e5e7eb',
          size: 11,
          transparent: true,
          opacity: 0.42,
          depthWrite: false,
        })
      );
      exPts.frustumCulled = false;
      sc.add(exPts);
      let exCursor = 0;

      // Pool B: Ambient floating sunlit dust motes / dusk fireflies (160 particles)
      const MOT_N = 160;
      const motPos = new Float32Array(MOT_N * 3);
      const motPhase = new Float32Array(MOT_N);
      for (let i = 0; i < MOT_N; i++) {
        motPos[i * 3] = 455 + (Math.random() - 0.5) * 480;
        motPos[i * 3 + 1] = 8 + Math.random() * 68;
        motPos[i * 3 + 2] = 455 + (Math.random() - 0.5) * 480;
        motPhase[i] = Math.random() * Math.PI * 2;
      }
      const motGeo = new T.BufferGeometry();
      motGeo.setAttribute('position', new T.BufferAttribute(motPos, 3));
      const motMat = new T.PointsMaterial({
        map: spriteTex,
        color: '#ffe599',
        size: 3.4,
        transparent: true,
        opacity: 0.55,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const motPts = new T.Points(motGeo, motMat);
      motPts.frustumCulled = false;
      sc.add(motPts);

      // Pool C: Impact sparks / punch burst particles (64 particles)
      const SPK_N = 64;
      const spkPos = new Float32Array(SPK_N * 3);
      const spkVel = new Float32Array(SPK_N * 3);
      const spkLife = new Float32Array(SPK_N);
      for (let i = 0; i < SPK_N; i++) spkLife[i] = -1;
      const spkGeo = new T.BufferGeometry();
      spkGeo.setAttribute('position', new T.BufferAttribute(spkPos, 3));
      const spkMat = new T.PointsMaterial({
        map: spriteTex,
        color: '#ffd166',
        size: 5.5,
        transparent: true,
        opacity: 0.92,
        blending: T.AdditiveBlending,
        depthWrite: false,
      });
      const spkPts = new T.Points(spkGeo, spkMat);
      spkPts.frustumCulled = false;
      sc.add(spkPts);
      let spkCursor = 0;

      // ---- 5) Full-Screen Post-Processing: Emissive Bloom + Cinematic Color Grading ----
      let sceneRT = null;
      let brightRT = null;
      let blurRT1 = null;
      let blurRT2 = null;
      let postScene = null;
      let postCam = null;
      let postQuad = null;
      let brightMat = null;
      let blurMat = null;
      let compMat = null;

      try {
        const mkRT = (w, h) => new T.WebGLRenderTarget(Math.max(2, w), Math.max(2, h), {
          minFilter: T.LinearFilter,
          magFilter: T.LinearFilter,
          format: T.RGBAFormat,
          type: T.UnsignedByteType,
        });
        sceneRT = mkRT(2, 2);
        brightRT = mkRT(2, 2);
        blurRT1 = mkRT(2, 2);
        blurRT2 = mkRT(2, 2);
        postScene = new T.Scene();
        postCam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);

        const vsFull = `
          varying vec2 vUv;
          void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
        `;
        brightMat = new T.ShaderMaterial({
          uniforms: { tDiffuse: { value: null }, uThresh: { value: 0.72 } },
          vertexShader: vsFull,
          fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform float uThresh;
            varying vec2 vUv;
            void main() {
              vec3 c = texture2D(tDiffuse, vUv).rgb;
              float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
              float k = smoothstep(uThresh - 0.14, uThresh + 0.16, l);
              gl_FragColor = vec4(c * k, 1.0);
            }
          `,
        });
        blurMat = new T.ShaderMaterial({
          uniforms: { tDiffuse: { value: null }, uDir: { value: new T.Vector2(1, 0) } },
          vertexShader: vsFull,
          fragmentShader: `
            uniform sampler2D tDiffuse;
            uniform vec2 uDir;
            varying vec2 vUv;
            void main() {
              vec3 sum = texture2D(tDiffuse, vUv).rgb * 0.227027;
              sum += texture2D(tDiffuse, vUv + uDir * 1.384615).rgb * 0.316216;
              sum += texture2D(tDiffuse, vUv - uDir * 1.384615).rgb * 0.316216;
              sum += texture2D(tDiffuse, vUv + uDir * 3.230769).rgb * 0.070270;
              sum += texture2D(tDiffuse, vUv - uDir * 3.230769).rgb * 0.070270;
              gl_FragColor = vec4(sum, 1.0);
            }
          `,
        });
        compMat = new T.ShaderMaterial({
          uniforms: {
            tScene: { value: null },
            tBloom: { value: null },
            uBloomAmt: { value: 0.42 },
            uNight: { value: 0 },
            uSunset: { value: 0 },
          },
          vertexShader: vsFull,
          fragmentShader: `
            uniform sampler2D tScene;
            uniform sampler2D tBloom;
            uniform float uBloomAmt;
            uniform float uNight;
            uniform float uSunset;
            varying vec2 vUv;
            void main() {
              vec3 s = texture2D(tScene, vUv).rgb;
              vec3 b = texture2D(tBloom, vUv).rgb;
              vec3 c = s + b * uBloomAmt;

              // Filmic contrast S-curve + saturation lift
              float lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
              float sat = 1.14 - uNight * 0.06 + uSunset * 0.12;
              c = mix(vec3(lum), c, sat);

              // Dynamic split-tone Color Grading (Day / Golden Sunset / Cool Night)
              vec3 dayLift = vec3(1.02, 1.01, 0.99);
              vec3 sunLift = vec3(1.08, 0.98, 0.88);
              vec3 nightShadow = vec3(0.84, 0.90, 1.12);
              vec3 nightHigh = vec3(1.08, 1.01, 0.92);
              c *= mix(dayLift, sunLift, uSunset);
              vec3 nGrade = mix(nightShadow, nightHigh, smoothstep(0.15, 0.75, lum));
              c = mix(c, c * nGrade, uNight * 0.85);

              // Gentle filmic shoulder compression + contrast curve
              c = c / (c * 0.25 + 0.85);
              c = clamp((c - 0.5) * (1.06 + uNight * 0.05) + 0.5, 0.0, 1.0);

              // Subtle optical cinema vignette
              vec2 d = vUv - 0.5;
              float vig = 1.0 - dot(d, d) * (0.42 + uNight * 0.2);
              c *= clamp(vig, 0.58, 1.0);

              gl_FragColor = vec4(c, 1.0);
            }
          `,
        });

        postQuad = new T.Mesh(new T.PlaneGeometry(2, 2), compMat);
        postScene.add(postQuad);
        state.fboOK = true;
      } catch (e) {
        state.fboOK = false;
      }

      function resizeRTs() {
        const w = Math.max(2, ren.domElement.width);
        const h = Math.max(2, ren.domElement.height);
        if (w === state.lastW && h === state.lastH) return;
        state.lastW = w;
        state.lastH = h;
        if (!state.fboOK) return;
        sceneRT.setSize(w, h);
        const hw = Math.max(2, w >> 1);
        const hh = Math.max(2, h >> 1);
        brightRT.setSize(hw, hh);
        blurRT1.setSize(hw, hh);
        blurRT2.setSize(hw, hh);
      }

      state.ready = true;
      this._state = state;

      // Public API for gameplay bursts (sparks on gunshots, punches, bumps)
      this.burst = function (x, y, z, colHex, count) {
        if (colHex) spkMat.color.set(colHex);
        const n = count || 16;
        for (let i = 0; i < n; i++) {
          const idx = spkCursor++ % SPK_N;
          spkPos[idx * 3] = x + (Math.random() - 0.5) * 3;
          spkPos[idx * 3 + 1] = y + (Math.random() - 0.5) * 3;
          spkPos[idx * 3 + 2] = z + (Math.random() - 0.5) * 3;
          const ang = Math.random() * Math.PI * 2;
          const spd = 25 + Math.random() * 65;
          spkVel[idx * 3] = Math.cos(ang) * spd;
          spkVel[idx * 3 + 1] = 18 + Math.random() * 48;
          spkVel[idx * 3 + 2] = Math.sin(ang) * spd;
          spkLife[idx] = 0.28 + Math.random() * 0.28;
        }
        spkGeo.attributes.position.needsUpdate = true;
      };

      this.render = function (dt, highQ, p, ride, braking, tSec) {
        const night = Math.max(0, -Math.cos(tSec / 40 + 2.5));
        const sunset = Math.max(0, 1 - Math.abs(night - 0.3) * 3);
        state.night = night;

        // Update volumetric light opacity smoothly with time of day
        rayMat.opacity = highQ ? Math.max(0, (1 - night) * 0.08 + sunset * 0.075) : 0;
        coneMat.opacity = highQ ? Math.max(0, night - 0.1) * 0.26 : 0;

        // Update ambient motes / dusk fireflies around player
        motMat.color.set(night > 0.45 ? '#a3ff9f' : '#ffe8a3');
        motMat.opacity = highQ ? (0.34 + night * 0.42) : 0;
        if (highQ) {
          for (let i = 0; i < MOT_N; i++) {
            const k = i * 3;
            motPos[k + 1] += Math.sin(tSec * 1.4 + motPhase[i]) * dt * 3.5;
            motPos[k] += Math.cos(tSec * 0.5 + motPhase[i]) * dt * 4.5;
            if (Math.abs(motPos[k] - p.x) > 250) motPos[k] = p.x + (Math.random() - 0.5) * 380;
            if (Math.abs(motPos[k + 2] - p.y) > 250) motPos[k + 2] = p.y + (Math.random() - 0.5) * 380;
            if (motPos[k + 1] < 6 || motPos[k + 1] > 82) motPos[k + 1] = 14 + Math.random() * 55;
          }
          motGeo.attributes.position.needsUpdate = true;
        }

        // Update vehicle exhaust / tire skid smoke particles
        if (highQ && ride && Math.abs(ride.v || 0) > 25) {
          const spawnCount = braking ? 3 : 1;
          const backDist = ride.isBike ? 17 : ride.isBus ? 68 : 34;
          const ba = ride.a || 0;
          for (let s = 0; s < spawnCount; s++) {
            const idx = exCursor++ % EX_N;
            exPos[idx * 3] = ride.x - Math.cos(ba) * backDist + (Math.random() - 0.5) * (ride.isBike ? 3 : 14);
            exPos[idx * 3 + 1] = braking ? 2.5 : 5.5;
            exPos[idx * 3 + 2] = ride.y - Math.sin(ba) * backDist + (Math.random() - 0.5) * (ride.isBike ? 3 : 14);
            exVel[idx * 3] = (Math.random() - 0.5) * 14;
            exVel[idx * 3 + 1] = 10 + Math.random() * 14;
            exVel[idx * 3 + 2] = (Math.random() - 0.5) * 14;
            exLife[idx] = braking ? 0.65 : 0.42;
          }
        }
        let exDirty = false;
        for (let i = 0; i < EX_N; i++) {
          if (exLife[i] <= 0) {
            if (exPos[i * 3 + 1] > -999) { exPos[i * 3 + 1] = -1000; exDirty = true; }
            continue;
          }
          exLife[i] -= dt;
          exPos[i * 3] += exVel[i * 3] * dt;
          exPos[i * 3 + 1] += exVel[i * 3 + 1] * dt;
          exPos[i * 3 + 2] += exVel[i * 3 + 2] * dt;
          exDirty = true;
        }
        if (exDirty) exGeo.attributes.position.needsUpdate = true;

        // Update spark particles
        let spkDirty = false;
        for (let i = 0; i < SPK_N; i++) {
          if (spkLife[i] <= 0) {
            if (spkPos[i * 3 + 1] > -999) { spkPos[i * 3 + 1] = -1000; spkDirty = true; }
            continue;
          }
          spkLife[i] -= dt;
          spkVel[i * 3 + 1] -= 120 * dt;
          spkPos[i * 3] += spkVel[i * 3] * dt;
          spkPos[i * 3 + 1] += spkVel[i * 3 + 1] * dt;
          spkPos[i * 3 + 2] += spkVel[i * 3 + 2] * dt;
          spkDirty = true;
        }
        if (spkDirty) spkGeo.attributes.position.needsUpdate = true;

        // Fast direct fallback in Low Quality mode or if FBOs unavailable
        if (!highQ || !state.fboOK) {
          reflMeshes.forEach((m) => (m.visible = false));
          ren.setRenderTarget(null);
          ren.render(sc, cam);
          return;
        }

        // ---- Planar Reflection Pass (true mirrored camera across ground y = 0.5) ----
        if (state.planarOK && planarRT && reflMeshes.length) {
          pondReflMat.uniforms.uTime.value = tSec;
          roadReflMat.uniforms.uTime.value = tSec;
          reflMeshes.forEach((m) => (m.visible = false));
          const occVis = reflOccluders.map((o) => { const v = o.visible; o.visible = false; return v; });
          const oldFogNear = sc.fog.near;
          const oldAutoShadow = ren.shadowMap.autoUpdate;
          ren.shadowMap.autoUpdate = false;

          reflCam.fov = cam.fov;
          reflCam.aspect = cam.aspect;
          reflCam.near = cam.near;
          reflCam.far = cam.far;
          reflCam.updateProjectionMatrix();
          reflCam.position.set(cam.position.x, 1.0 - cam.position.y, cam.position.z);
          cam.getWorldDirection(reflDir);
          reflDir.y = -reflDir.y;
          reflLookTarget.copy(reflCam.position).addScaledVector(reflDir, 100);
          reflCam.up.set(0, 1, 0);
          reflCam.lookAt(reflLookTarget);
          reflCam.updateMatrixWorld(true);

          reflTexMatrix.copy(biasMatrix);
          reflTexMatrix.multiply(reflCam.projectionMatrix);
          reflTexMatrix.multiply(reflCam.matrixWorldInverse);

          sc.fog.near = Math.max(200, oldFogNear * 0.7);
          ren.setRenderTarget(planarRT);
          ren.clear();
          ren.render(sc, reflCam);

          sc.fog.near = oldFogNear;
          ren.shadowMap.autoUpdate = oldAutoShadow;
          reflOccluders.forEach((o, idx) => (o.visible = occVis[idx]));
          reflMeshes.forEach((m) => (m.visible = true));
        }

        // ---- Main Scene -> Bright Extract -> Blur H -> Blur V -> Bloom + Color Grading ----
        resizeRTs();
        ren.setRenderTarget(sceneRT);
        ren.clear();
        ren.render(sc, cam);

        // Bright-pass emissive extract
        brightMat.uniforms.tDiffuse.value = sceneRT.texture;
        brightMat.uniforms.uThresh.value = 0.78 - night * 0.22;
        postQuad.material = brightMat;
        ren.setRenderTarget(brightRT);
        ren.render(postScene, postCam);

        // Separable Gaussian Blur (Horizontal)
        blurMat.uniforms.tDiffuse.value = brightRT.texture;
        blurMat.uniforms.uDir.value.set(1.8 / blurRT1.width, 0);
        postQuad.material = blurMat;
        ren.setRenderTarget(blurRT1);
        ren.render(postScene, postCam);

        // Separable Gaussian Blur (Vertical)
        blurMat.uniforms.tDiffuse.value = blurRT1.texture;
        blurMat.uniforms.uDir.value.set(0, 1.8 / blurRT2.height);
        ren.setRenderTarget(blurRT2);
        ren.render(postScene, postCam);

        // Final Composite: Scene + Additive Emissive Bloom + Time-of-Day Color Grading
        compMat.uniforms.tScene.value = sceneRT.texture;
        compMat.uniforms.tBloom.value = blurRT2.texture;
        compMat.uniforms.uBloomAmt.value = 0.34 + night * 0.34 + sunset * 0.14;
        compMat.uniforms.uNight.value = night;
        compMat.uniforms.uSunset.value = sunset;
        postQuad.material = compMat;
        ren.setRenderTarget(null);
        ren.render(postScene, postCam);
      };
    },
  };
})();
