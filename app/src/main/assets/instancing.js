// GPU Procedural Instancing (THREE.InstancedMesh) for Cheerful Pasca
// Batches thousands of trees, grass tufts, flowers, bollards, road reflectors, pebbles & horizon islands into just a handful of draw calls.
(function () {
  // Deterministic PRNG so the city looks rich and consistent every launch
  function mulberry32(seed) {
    let a = seed >>> 0;
    return function () {
      a |= 0;
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  // Build GPU InstancedMesh layers from the loaded GLB tree species
  window.buildInstancedTrees = function (T, sc, kinds, spots) {
    if (!kinds || !kinds.length || !spots || !spots.length) return [];
    const rand = mulberry32(202604);
    const dummy = new T.Object3D();
    const color = new T.Color();
    const created = [];

    // Group spot placements by tree species (0, 1, 2)
    const buckets = [[], [], []];
    for (let i = 0; i < spots.length; i++) {
      buckets[i % kinds.length].push(spots[i]);
    }

    kinds.forEach((proto, kIdx) => {
      const list = buckets[kIdx];
      if (!list.length) return;
      proto.updateMatrixWorld(true);

      const scaleWrap = proto.children[0] ? proto.children[0].scale.clone() : new T.Vector3(1, 1, 1);
      const meshes = [];
      proto.traverse((o) => {
        if (o.isMesh && o.geometry && o.material) meshes.push(o);
      });

      meshes.forEach((src) => {
        const geo = src.geometry.clone();
        // Bake local wrapper offset + scale into the instanced geometry once
        const localMat = src.matrixWorld.clone();
        geo.applyMatrix4(localMat);

        const mat = src.material.clone();
        const isFoliage = !!mat.alphaTest;
        const inst = new T.InstancedMesh(geo, mat, list.length);
        inst.castShadow = true;
        inst.receiveShadow = true;
        inst.frustumCulled = false;
        if (isFoliage && mat.map) {
          inst.customDepthMaterial = new T.MeshDepthMaterial({
            depthPacking: T.RGBADepthPacking,
            map: mat.map,
            alphaTest: mat.alphaTest,
          });
        }

        for (let i = 0; i < list.length; i++) {
          const [x, z] = list[i];
          const scXZ = 0.84 + rand() * 0.34;
          const scY = 0.82 + rand() * 0.4;
          dummy.position.set(x, 2, z);
          dummy.rotation.set(
            (rand() - 0.5) * 0.04,
            rand() * Math.PI * 2,
            (rand() - 0.5) * 0.04
          );
          dummy.scale.set(scXZ, scY, scXZ);
          dummy.updateMatrix();
          inst.setMatrixAt(i, dummy.matrix);

          if (isFoliage) {
            const hueShift = (rand() - 0.5) * 0.06;
            color.setHSL(0.26 + hueShift, 0.25 + rand() * 0.15, 0.86 + rand() * 0.14);
            inst.setColorAt(i, color);
          } else {
            const lum = 0.85 + rand() * 0.15;
            color.setRGB(lum, lum * 0.96, lum * 0.9);
            inst.setColorAt(i, color);
          }
        }
        inst.instanceMatrix.needsUpdate = true;
        if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
        sc.add(inst);
        created.push(inst);
        void scaleWrap;
      });
    });

    return created;
  };

  window.buildProceduralInstances = function (T, sc, opts) {
    const N = opts.N;
    const B = opts.B;
    const R = opts.R;
    const ZONE = opts.ZONE;
    const rand = mulberry32(88421);
    const dummy = new T.Object3D();
    const color = new T.Color();
    const out = { reflectors: null, count: 0 };

    // 1. Grass Tufts across parks, farms, and lawn edges (1 draw call)
    const grassSpots = [];
    for (const key in ZONE) {
      const [bx, by] = key.split(',').map(Number);
      const z = ZONE[key];
      const X = bx * B + R;
      const Z = by * B + R;
      if (z === 'park') {
        for (let i = 0; i < 120; i++) {
          const lx = 26 + rand() * 238;
          const lz = 26 + rand() * 238;
          // Keep park central fountain & cross walkways clear
          if (Math.hypot(lx - 145, lz - 145) < 46) continue;
          if (Math.abs(lx - 145) < 18 || Math.abs(lz - 145) < 18) continue;
          grassSpots.push([X + lx, Z + lz, 0.85 + rand() * 0.95]);
        }
      } else if (z === 'farm') {
        for (let i = 0; i < 40; i++) {
          const lx = 24 + rand() * 240;
          const lz = 205 + rand() * 62;
          grassSpots.push([X + lx, Z + lz, 0.7 + rand() * 0.7]);
        }
      }
    }
    if (grassSpots.length) {
      const gGeo = new T.ConeGeometry(1.9, 5.8, 5);
      gGeo.translate(0, 2.9, 0);
      const gMat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, metalness: 0 });
      const gInst = new T.InstancedMesh(gGeo, gMat, grassSpots.length);
      gInst.receiveShadow = true;
      for (let i = 0; i < grassSpots.length; i++) {
        const [x, z, s] = grassSpots[i];
        dummy.position.set(x, 2.6, z);
        dummy.rotation.set((rand() - 0.5) * 0.22, rand() * Math.PI * 2, (rand() - 0.5) * 0.22);
        dummy.scale.set(s * (0.9 + rand() * 0.6), s * (0.7 + rand() * 0.8), s * (0.9 + rand() * 0.6));
        dummy.updateMatrix();
        gInst.setMatrixAt(i, dummy.matrix);
        color.setHSL(0.25 + (rand() - 0.5) * 0.08, 0.55 + rand() * 0.2, 0.28 + rand() * 0.2);
        gInst.setColorAt(i, color);
      }
      gInst.instanceMatrix.needsUpdate = true;
      if (gInst.instanceColor) gInst.instanceColor.needsUpdate = true;
      sc.add(gInst);
      out.count += grassSpots.length;
    }

    // 2. Vibrant Flowers (Marigolds, bougainvillea, wildflowers) in parks & farm edges (1 draw call)
    const flowerSpots = [];
    const flowerPalette = ['#ff9f1c', '#ffd166', '#ff5fa2', '#f8fafc', '#e63946', '#ff7b00'];
    for (const key in ZONE) {
      const [bx, by] = key.split(',').map(Number);
      const z = ZONE[key];
      const X = bx * B + R;
      const Z = by * B + R;
      if (z === 'park') {
        for (let i = 0; i < 85; i++) {
          const lx = 30 + rand() * 230;
          const lz = 30 + rand() * 230;
          if (Math.hypot(lx - 145, lz - 145) < 46) continue;
          if (Math.abs(lx - 145) < 18 || Math.abs(lz - 145) < 18) continue;
          flowerSpots.push([X + lx, Z + lz]);
        }
      } else if (z === 'farm') {
        for (let i = 0; i < 18; i++) {
          flowerSpots.push([X + 28 + rand() * 234, Z + 215 + rand() * 48]);
        }
      }
    }
    if (flowerSpots.length) {
      const fGeo = new T.DodecahedronGeometry(1.7, 0);
      const fMat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.68, metalness: 0 });
      const fInst = new T.InstancedMesh(fGeo, fMat, flowerSpots.length);
      for (let i = 0; i < flowerSpots.length; i++) {
        const [x, z] = flowerSpots[i];
        const s = 0.65 + rand() * 0.75;
        dummy.position.set(x, 4.4 + rand() * 1.4, z);
        dummy.rotation.set(rand() * 2, rand() * 6, rand() * 2);
        dummy.scale.set(s, s * 0.75, s);
        dummy.updateMatrix();
        fInst.setMatrixAt(i, dummy.matrix);
        color.set(flowerPalette[(rand() * flowerPalette.length) | 0]);
        fInst.setColorAt(i, color);
      }
      fInst.instanceMatrix.needsUpdate = true;
      if (fInst.instanceColor) fInst.instanceColor.needsUpdate = true;
      sc.add(fInst);
      out.count += flowerSpots.length;
    }

    // 3. Sidewalk Corner Safety Bollards (1 draw call, strictly on curb edges)
    const bollardSpots = [];
    for (let bx = 0; bx < 6; bx++) {
      for (let by = 0; by < 6; by++) {
        const X = bx * B + R;
        const Z = by * B + R;
        // 8 curb bollards per city block (2 near each corner)
        bollardSpots.push(
          [X + 6, Z + 6], [X + 22, Z + 6],
          [X + 284, Z + 6], [X + 268, Z + 6],
          [X + 6, Z + 284], [X + 22, Z + 284],
          [X + 284, Z + 284], [X + 268, Z + 284]
        );
      }
    }
    if (bollardSpots.length) {
      const bGeo = new T.CylinderGeometry(1.1, 1.35, 9.5, 8);
      bGeo.translate(0, 4.75, 0);
      const bMat = new T.MeshStandardMaterial({ color: '#cbd5e1', roughness: 0.42, metalness: 0.58 });
      const bInst = new T.InstancedMesh(bGeo, bMat, bollardSpots.length);
      bInst.castShadow = true;
      bInst.receiveShadow = true;
      for (let i = 0; i < bollardSpots.length; i++) {
        const [x, z] = bollardSpots[i];
        dummy.position.set(x, 2.5, z);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        bInst.setMatrixAt(i, dummy.matrix);
        // Alternating steel grey & reflective yellow safety bollards
        color.set(i % 2 === 0 ? '#e2e8f0' : '#f59e0b');
        bInst.setColorAt(i, color);
      }
      bInst.instanceMatrix.needsUpdate = true;
      if (bInst.instanceColor) bInst.instanceColor.needsUpdate = true;
      sc.add(bInst);
      out.count += bollardSpots.length;
    }

    // 4. Reflective Road Cat's-Eye Studs flush down centerlines (1 draw call)
    const refSpots = [];
    for (let i = 0; i < 6; i++) {
      const r = i * B + 55;
      for (let v = 132; v < N; v += 65) {
        if (v % B > R + 12 && v % B < B - 24) {
          refSpots.push([v, r]);
          refSpots.push([r, v]);
        }
      }
    }
    if (refSpots.length) {
      const rGeo = new T.BoxGeometry(2.2, 0.45, 2.2);
      const rMat = new T.MeshBasicMaterial({ color: '#ffd166' });
      const rInst = new T.InstancedMesh(rGeo, rMat, refSpots.length);
      for (let i = 0; i < refSpots.length; i++) {
        const [x, z] = refSpots[i];
        dummy.position.set(x, 0.34, z);
        dummy.rotation.set(0, Math.PI / 4, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        rInst.setMatrixAt(i, dummy.matrix);
      }
      rInst.instanceMatrix.needsUpdate = true;
      sc.add(rInst);
      out.reflectors = rInst;
      out.count += refSpots.length;
    }

    // 5. Micro Pebbles & Natural Stones around parks, farms & beach borders (1 draw call)
    const pebbleSpots = [];
    for (let i = 0; i < 240; i++) {
      const side = i % 4;
      let px, pz;
      if (side === 0) { px = rand() * N; pz = -10 - rand() * 68; }
      else if (side === 1) { px = rand() * N; pz = N + 10 + rand() * 68; }
      else if (side === 2) { px = -10 - rand() * 68; pz = rand() * N; }
      else { px = N + 10 + rand() * 68; pz = rand() * N; }
      pebbleSpots.push([px, pz]);
    }
    if (pebbleSpots.length) {
      const pGeo = new T.DodecahedronGeometry(3.2, 0);
      const pMat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.92, metalness: 0.02 });
      const pInst = new T.InstancedMesh(pGeo, pMat, pebbleSpots.length);
      for (let i = 0; i < pebbleSpots.length; i++) {
        const [x, z] = pebbleSpots[i];
        const s = 0.55 + rand() * 1.4;
        dummy.position.set(x, -0.4 + s * 0.4, z);
        dummy.rotation.set(rand() * 3, rand() * 6, rand() * 3);
        dummy.scale.set(s * 1.35, s * 0.6, s);
        dummy.updateMatrix();
        pInst.setMatrixAt(i, dummy.matrix);
        const shade = 0.42 + rand() * 0.34;
        color.setRGB(shade, shade * 0.96, shade * 0.88);
        pInst.setColorAt(i, color);
      }
      pInst.instanceMatrix.needsUpdate = true;
      if (pInst.instanceColor) pInst.instanceColor.needsUpdate = true;
      sc.add(pInst);
      out.count += pebbleSpots.length;
    }

    // 6. Distant Scenic Coastal Island Hills ringing the horizon ocean (1 draw call)
    const islandCount = 26;
    const iGeo = new T.ConeGeometry(1, 1, 7);
    iGeo.translate(0, 0.5, 0);
    const iMat = new T.MeshStandardMaterial({ color: '#ffffff', roughness: 0.95, metalness: 0 });
    const iInst = new T.InstancedMesh(iGeo, iMat, islandCount);
    const cx = N / 2;
    const cz = N / 2;
    for (let i = 0; i < islandCount; i++) {
      const ang = (i / islandCount) * Math.PI * 2 + (rand() - 0.5) * 0.16;
      const distR = 2350 + rand() * 1450;
      const rx = 220 + rand() * 380;
      const ry = 85 + rand() * 195;
      dummy.position.set(cx + Math.cos(ang) * distR, -4, cz + Math.sin(ang) * distR);
      dummy.rotation.set(0, rand() * Math.PI * 2, 0);
      dummy.scale.set(rx, ry, rx * (0.65 + rand() * 0.65));
      dummy.updateMatrix();
      iInst.setMatrixAt(i, dummy.matrix);
      color.setHSL(0.36 + (rand() - 0.5) * 0.08, 0.24 + rand() * 0.12, 0.28 + rand() * 0.12);
      iInst.setColorAt(i, color);
    }
    iInst.instanceMatrix.needsUpdate = true;
    if (iInst.instanceColor) iInst.instanceColor.needsUpdate = true;
    sc.add(iInst);
    out.count += islandCount;

    return out;
  };
})();
