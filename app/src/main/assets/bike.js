// Detailed procedural 3D sports bike builder for Cheerful Pasca
window.BIKE_COLORS = ['#ff1744', '#00e5ff', '#76ff03', '#ff6d00', '#f5f7fa', '#2979ff'];

window.buildSportBike = function (T, col) {
  const g = new T.Group();
  const paint = new T.MeshStandardMaterial({ color: col, roughness: 0.18, metalness: 0.65 });
  const dark = new T.MeshStandardMaterial({ color: '#161920', roughness: 0.72, metalness: 0.25 });
  const frameMat = new T.MeshStandardMaterial({ color: '#2b303a', roughness: 0.42, metalness: 0.75 });
  const chrome = new T.MeshStandardMaterial({ color: '#dce4ec', roughness: 0.16, metalness: 0.94 });
  const gold = new T.MeshStandardMaterial({ color: '#e6b422', roughness: 0.25, metalness: 0.88 });
  const tyreMat = new T.MeshStandardMaterial({ color: '#111216', roughness: 0.9, metalness: 0.05 });
  const glass = new T.MeshStandardMaterial({
    color: '#0e1b2a',
    roughness: 0.05,
    metalness: 0.9,
    transparent: true,
    opacity: 0.72,
  });
  const headLight = new T.MeshBasicMaterial({ color: '#fffbe0' });
  const tailLight = new T.MeshBasicMaterial({ color: '#ff1e2d' });
  const seatMat = new T.MeshStandardMaterial({ color: '#1a1a1d', roughness: 0.85, metalness: 0.05 });

  const add = (geom, mat, x, y, z, rx = 0, ry = 0, rz = 0, parent = g) => {
    const m = new T.Mesh(geom, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Wheels (spinning groups)
  const wheels = [];
  const makeWheel = (wx, r, w) => {
    const wg = new T.Group();
    wg.position.set(wx, r, 0);
    // Tire torus
    const tire = new T.Mesh(new T.TorusGeometry(r - 1.35, 1.45, 10, 22), tyreMat);
    tire.castShadow = true;
    wg.add(tire);
    // Alloy rim
    const rim = new T.Mesh(new T.TorusGeometry(r - 2.35, 0.45, 8, 18), paint);
    wg.add(rim);
    // Hub
    const hub = new T.Mesh(new T.CylinderGeometry(1.1, 1.1, w + 0.6, 12), chrome);
    hub.rotation.x = Math.PI / 2;
    wg.add(hub);
    // 5 Spokes
    for (let i = 0; i < 5; i++) {
      const sp = new T.Mesh(new T.BoxGeometry(0.42, (r - 2.3) * 2, 0.55), frameMat);
      sp.rotation.z = (i * Math.PI) / 5;
      wg.add(sp);
    }
    // Brake disc
    const disc = new T.Mesh(new T.CylinderGeometry(r * 0.56, r * 0.56, 0.25, 16), chrome);
    disc.rotation.x = Math.PI / 2;
    disc.position.z = w * 0.55;
    wg.add(disc);

    g.add(wg);
    wheels.push(wg);
  };
  makeWheel(13.2, 6.2, 2.4);  // Front wheel
  makeWheel(-12.5, 6.4, 3.6); // Rear wide sport tire

  // Swingarm
  for (const s of [-2.4, 2.4]) {
    add(new T.BoxGeometry(10.5, 1.25, 0.65), frameMat, -7.8, 6.8, s, 0, 0, -0.06);
  }
  // Rear monoshock
  add(new T.CylinderGeometry(0.75, 0.75, 5.2, 8), gold, -5.5, 9.6, 0, 0, 0, 0.55);

  // Engine block & exposed frame trellis
  add(new T.BoxGeometry(9.2, 6.0, 5.2), dark, -0.6, 8.6, 0);
  add(new T.BoxGeometry(6.8, 4.6, 5.9), frameMat, 1.2, 8.2, 0);
  for (const s of [-2.75, 2.75]) {
    add(new T.BoxGeometry(13.0, 1.2, 0.6), frameMat, 1.5, 12.6, s, 0, 0, 0.26);
    // Underbelly fairing
    add(new T.BoxGeometry(12.5, 2.8, 0.7), paint, 2.0, 6.2, s * 0.92, 0, 0, 0.08);
  }

  // Radiator behind front wheel
  add(new T.BoxGeometry(1.1, 5.2, 4.8), frameMat, 6.8, 9.6, 0, 0, 0, 0.35);

  // Upswept twin exhaust pipes
  for (const s of [-2.9, 2.9]) {
    add(new T.CylinderGeometry(0.7, 0.55, 8.5, 10), chrome, -4.8, 6.6, s, 0, 0, 1.32);
    const can = add(new T.CylinderGeometry(1.05, 0.9, 7.6, 10), dark, -11.5, 9.6, s * 1.1, 0, 0, 1.15);
    add(new T.CylinderGeometry(0.75, 0.75, 0.5, 10), chrome, -14.8, 11.1, s * 1.1, 0, 0, 1.15);
    void can;
  }

  // Sculpted fuel tank
  const tank = add(new T.SphereGeometry(4.4, 14, 12), paint, 1.4, 15.1, 0);
  tank.scale.set(1.48, 0.72, 0.85);
  // Racing stripe along tank
  add(new T.BoxGeometry(9.0, 0.45, 1.3), seatMat, 1.3, 18.0, 0, 0, 0, -0.06);

  // Aggressive side fairings
  for (const s of [-3.1, 3.1]) {
    add(new T.BoxGeometry(10.8, 5.8, 0.9), paint, 5.8, 11.9, s, 0, s > 0 ? -0.14 : 0.14, 0.24);
    add(new T.BoxGeometry(5.6, 1.0, 1.15), dark, 5.2, 12.6, s * 1.04, 0, s > 0 ? -0.12 : 0.12, 0.32);
  }

  // Front nose cowl, twin LED headlights & windscreen
  add(new T.BoxGeometry(6.8, 4.0, 5.6), paint, 9.6, 15.4, 0, 0, 0, -0.28);
  add(new T.BoxGeometry(3.2, 1.6, 4.8), dark, 12.3, 14.3, 0, 0, 0, -0.28);
  for (const s of [-1.45, 1.45]) {
    add(new T.BoxGeometry(0.9, 1.15, 1.75), headLight, 13.4, 14.6, s, 0, s > 0 ? -0.18 : 0.18, -0.2);
  }
  // Aerodynamic windscreen
  add(new T.BoxGeometry(5.8, 0.4, 4.4), glass, 8.6, 18.7, 0, 0, 0, 0.62);

  // Front inverted gold forks & fender
  for (const s of [-1.85, 1.85]) {
    add(new T.CylinderGeometry(0.55, 0.48, 11.6, 10), gold, 11.2, 10.7, s, 0, 0, -0.35);
  }
  const fender = add(new T.CylinderGeometry(6.8, 6.8, 2.7, 12, 1, false, -0.6, 1.25), paint, 13.2, 6.4, 0, Math.PI / 2, 0, -0.5);
  fender.rotation.set(Math.PI / 2, 0, 0);

  // Clip-on handlebars + grips + mirrors
  add(new T.BoxGeometry(1.4, 1.1, 10.6), dark, 7.6, 17.3, 0);
  for (const s of [-5.2, 5.2]) {
    add(new T.CylinderGeometry(0.45, 0.45, 2.6, 8), dark, 7.3, 17.3, s, Math.PI / 2, 0, 0);
  }
  for (const s of [-3.4, 3.4]) {
    add(new T.BoxGeometry(0.45, 2.6, 0.45), dark, 9.6, 18.2, s, s > 0 ? 0.35 : -0.35, 0, -0.4);
    add(new T.BoxGeometry(1.1, 1.0, 2.0), dark, 9.3, 19.3, s * 1.25);
  }

  // Digital dash glow
  add(new T.BoxGeometry(1.4, 0.4, 2.8), new T.MeshBasicMaterial({ color: '#00e5ff' }), 8.4, 17.6, 0, 0, 0, -0.6);

  // Stepped sport seat & sharp upswept tail
  add(new T.BoxGeometry(7.2, 1.4, 4.2), seatMat, -4.4, 14.3, 0, 0, 0, 0.08);
  add(new T.BoxGeometry(8.8, 2.5, 4.6), paint, -10.8, 16.4, 0, 0, 0, -0.34);
  add(new T.BoxGeometry(5.0, 1.3, 3.6), seatMat, -9.2, 16.6, 0, 0, 0, -0.3);
  // LED taillight
  add(new T.BoxGeometry(0.8, 1.2, 3.2), tailLight, -14.8, 17.4, 0, 0, 0, -0.3);
  // Rear fender / plate bracket
  add(new T.BoxGeometry(4.2, 0.45, 1.6), dark, -14.8, 14.8, 0, 0, 0, 0.72);
  add(new T.BoxGeometry(0.4, 2.1, 2.6), new T.MeshBasicMaterial({ color: '#f4f6f8' }), -16.2, 13.4, 0, 0, 0, 0.45);

  // Seated sportbike rider (shown on player rides and all running/AI traffic bikes)
  const rider = new T.Group();
  const jacketMat = new T.MeshStandardMaterial({ color: '#1b263b', roughness: 0.55, metalness: 0.15 });
  const accentMat = paint;
  const visorMat = new T.MeshStandardMaterial({ color: '#090f18', roughness: 0.05, metalness: 0.95 });
  const pantMat = new T.MeshStandardMaterial({ color: '#1d2430', roughness: 0.8 });
  const skinMat = new T.MeshStandardMaterial({ color: '#c98e6a', roughness: 0.72 });
  // Torso tucked forward with bold racing stripe & shoulders
  add(new T.BoxGeometry(7.2, 4.6, 5.8), jacketMat, -1.2, 19.8, 0, 0, 0, -0.56, rider);
  add(new T.BoxGeometry(6.8, 1.3, 6.0), accentMat, -1.0, 20.9, 0, 0, 0, -0.56, rider);
  // Neck & racing helmet with center aero stripe and dark visor
  add(new T.CylinderGeometry(1.1, 1.25, 1.8, 8), skinMat, 1.9, 21.6, 0, 0, 0, -0.25, rider);
  const helmMat = new T.MeshStandardMaterial({
    color: col === '#f5f7fa' ? '#14213d' : col,
    roughness: 0.18,
    metalness: 0.62,
  });
  const helm = add(new T.SphereGeometry(2.75, 14, 12), helmMat, 2.7, 23.4, 0, 0, 0, 0, rider);
  helm.scale.set(1.2, 1.04, 0.98);
  add(new T.BoxGeometry(4.4, 0.55, 0.75), new T.MeshBasicMaterial({ color: '#ffffff' }), 2.3, 25.9, 0, 0, 0, -0.1, rider);
  add(new T.BoxGeometry(1.9, 1.4, 3.8), visorMat, 4.7, 23.3, 0, 0, 0, -0.22, rider);
  // Arms reaching forward to handlebars + gloves
  for (const s of [-3.0, 3.0]) {
    add(new T.BoxGeometry(6.6, 1.6, 1.55), jacketMat, 3.9, 19.2, s * 1.15, 0, s > 0 ? 0.35 : -0.35, -0.36, rider);
    add(new T.BoxGeometry(1.5, 1.2, 1.4), accentMat, 7.1, 17.6, s * 1.58, 0, 0, 0, rider);
    // Legs hugging tank & rearsets
    add(new T.BoxGeometry(5.8, 1.9, 1.8), pantMat, -1.6, 14.3, s * 1.02, 0, 0, -0.45, rider);
    add(new T.BoxGeometry(1.7, 5.5, 1.6), pantMat, -4.3, 11.1, s * 1.05, 0, 0, 0.32, rider);
    add(new T.BoxGeometry(2.9, 1.3, 1.6), dark, -4.9, 8.6, s * 1.08, 0, 0, 0, rider);
  }
  rider.visible = false;
  g.add(rider);

  g.wheels = wheels;
  g.rider = rider;
  g.isBike = true;
  return g;
};
