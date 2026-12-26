/* ==========================================================================
   Das Gelände: eine Three.js-Szene für die ganze Website, im Stil einer
   Architektur-Visualisierung zur blauen Stunde.
   Pforte = Webseite, Leuchtschild = Anzeigen, Leitstelle = Automatisierung.
   Seiten wählen eine Kameraposition und bei Bedarf einen eigenen Schildtext.

   Einheiten: Meter. x = rechts, y = oben, z = zur Straße hin.
   Alle Oberflächen werden beim Start gezeichnet, es gibt keine Bilddateien.
   ========================================================================== */
import * as THREE from './vendor/three.min.js?v=bdb3ed59';
import { carFactory } from './fahrzeug.js?v=bdb3ed59';
import { roomsMaterial, wetMaterial, beamMaterial, gradeShader } from './scene-materials.js?v=bdb3ed59';
import { weather, snowOn, snowfall, rainfall } from './wetter.js?v=bdb3ed59';

export const DEFAULT_SIGN = 'Ihr Sicherheitsunternehmen';

/* Kamerapositionen: p = Standort, t = Blickziel; m/mt = dasselbe auf Hochformat */
export const STATIONS = {
  gelaende:   { p: [25, 10.5, 60],   t: [9.5, 4.4, 0],     m: [30, 14, 76], mt: [10.5, 4.6, 0] },
  pforte:     { p: [-4.5, 2.3, 27],  t: [4.6, 2.1, 15],   m: [-4, 2.8, 35] },
  schild:     { p: [1, 2, 12.5],     t: [12.5, 5.3, -1],  m: [13, 3.4, 53], mt: [14.4, 5, -1] },
  leitstelle: { p: [0.8, 5.6, 9.5],  t: [-6, 4.9, -1.5],  m: [-2, 6, 19] },
  luftbild:   { p: [-8, 44, 44],     t: [0, 0, -1],       m: [-6, 66, 58] },
  hof:        { p: [-16, 5.5, 21],   t: [-7, 4.6, -3],    m: [-18, 7, 33] },
  empfang:    { p: [1, 3.5, 21.5],   t: [9, 4.6, 0],     m: [5, 3, 42], mt: [6.6, 4, 0] },
  schranke:   { p: [0, 2.5, 29],     t: [3, 3.1, 10],     m: [3, 3.2, 40] }
};

/* Kontrollpunkte des Rundgangs (Seite „Prozess“), Reihenfolge = Schritte 1–5 */
const CHECKPOINTS = [[0, 12], [-20, 4], [-0.6, 1.4], [14, 4], [27, 10]];
const ROUTE = [[0, 30], [0, 12], [-20, 12], [-20, 4], [-0.6, 4], [-0.6, 1.4], [-0.6, 4], [14, 4], [27, 4], [27, 10], [2, 10]];

const WARM = '#ffd3a1';
const GREEN = '#1dba6e';
const RED = '#e0362c';
const FOG = '#3a4a5a';
const FONT = '"Bricolage Grotesque", "Helvetica Neue", Arial, sans-serif';

/* Sparstufen: Auflösung und jedes wievielte Bild die Spiegelung neu berechnet */
const LEVELS = [{ scale: 1, mirror: 1 }, { scale: 1, mirror: 2 }, { scale: 0.9, mirror: 2 }, { scale: 0.8, mirror: 3 }];
const MAX_PIXELS = 4.5e6;

const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const ease = t => t * t * (3 - 2 * t);

/* Fester Zufall, damit das Gelände bei jedem Laden gleich aussieht */
function seeded(seed) {
  return () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
}

function canvasTexture(w, h, draw, { color = true, repeat = null } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  if (color) tex.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(...repeat); }
  tex.anisotropy = 8;
  return tex;
}

/* Gleiche Oberfläche in anderer Kachelung: Das Bild liegt nur einmal im Speicher */
const tiled = (tex, repeat) => {
  const copy = tex.clone();
  copy.repeat.set(...repeat);
  return copy;
};

/* ── Gezeichnete Oberflächen ── */
function asphalt() {
  const rnd = seeded(31);
  return canvasTexture(512, 512, (g, w, h) => {
    g.fillStyle = '#8c8c8c'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 60; i++) {
      const x = rnd() * w, y = rnd() * h, r = 40 + rnd() * 110;
      const grad = g.createRadialGradient(x, y, 0, x, y, r);
      const v = rnd() > 0.5 ? 255 : 0;
      grad.addColorStop(0, `rgba(${v},${v},${v},.13)`);
      grad.addColorStop(1, `rgba(${v},${v},${v},0)`);
      g.fillStyle = grad; g.fillRect(0, 0, w, h);
    }
    for (let i = 0; i < 26000; i++) {
      const v = 70 + rnd() * 130 | 0;
      g.fillStyle = `rgba(${v},${v},${v},.35)`;
      g.fillRect(rnd() * w, rnd() * h, 1.6, 1.6);
    }
  }, { color: false, repeat: [1, 1] });
}

const ribbed = repeat => canvasTexture(64, 8, (g, w, h) => {
  const grad = g.createLinearGradient(0, 0, w, 0);
  [[0, '#111'], [0.16, '#eee'], [0.5, '#fff'], [0.66, '#eee'], [0.82, '#111'], [1, '#111']].forEach(([o, c]) => grad.addColorStop(o, c));
  g.fillStyle = grad; g.fillRect(0, 0, w, h);
}, { color: false, repeat });

function dashboard(kind) {
  return canvasTexture(1024, 576, (g, w, h) => {
    const text = (s, x, y, size, color, weight = 500) => { g.font = `${weight} ${size}px ${FONT}`; g.fillStyle = color; g.fillText(s, x, y); };
    const card = (x, y, cw, ch, c = '#17212b') => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, cw, ch, 14); g.fill(); };
    g.fillStyle = '#0c141b'; g.fillRect(0, 0, w, h);
    if (kind === 'anfragen') {
      text('Neue Anfragen', 48, 84, 46, '#f2f5f4', 700);
      [['Objektschutz, 3 Standorte', '03:47', true], ['Revierdienst, Gewerbepark', '02:12', false], ['Baustellenbewachung', '00:35', false]].forEach(([t, time, neu], i) => {
        card(48, 124 + i * 138, w - 96, 116, neu ? '#123a2a' : '#17212b');
        g.fillStyle = neu ? GREEN : '#4b5c69'; g.beginPath(); g.arc(94, 182 + i * 138, 12, 0, 7); g.fill();
        text(t, 130, 196 + i * 138, 38, '#f2f5f4', 600);
        text(time, w - 190, 196 + i * 138, 36, '#9fb0ba');
      });
    } else if (kind === 'lage') {
      text('Übersicht Einsatzgebiet', 48, 84, 46, '#f2f5f4', 700);
      card(48, 124, w - 96, h - 172, '#121b23');
      const rnd = seeded(8);
      g.save(); g.beginPath(); g.roundRect(48, 124, w - 96, h - 172, 14); g.clip();
      g.strokeStyle = '#2b3a46'; g.lineWidth = 7;
      for (let i = 0; i < 13; i++) { g.beginPath(); g.moveTo(30 + i * 90, 100); g.lineTo(-80 + i * 96 + rnd() * 90, h); g.stroke(); }
      for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(0, 160 + i * 76); g.lineTo(w, 130 + i * 76 + rnd() * 60); g.stroke(); }
      [[260, 250], [530, 390], [770, 230]].forEach(([x, y]) => {
        g.fillStyle = 'rgba(29,186,110,.22)'; g.beginPath(); g.arc(x, y, 54, 0, 7); g.fill();
        g.fillStyle = GREEN; g.beginPath(); g.arc(x, y, 17, 0, 7); g.fill();
      });
      g.restore();
    } else {
      text('Bewerbungen', 48, 84, 46, '#f2f5f4', 700);
      [['§ 34a vorhanden', 0.86], ['Region passt', 0.68], ['Sofort verfügbar', 0.42]].forEach(([t, v], i) => {
        text(t, 48, 178 + i * 132, 36, '#c9d4d9');
        card(48, 202 + i * 132, w - 96, 30, '#1c2833');
        card(48, 202 + i * 132, (w - 96) * v, 30, i ? '#6fa58b' : GREEN);
      });
    }
  });
}

/* Rasen, Hecke, Gehwegplatten, Dachbahnen */
const lawn = repeat => { const rnd = seeded(12); return canvasTexture(512, 512, (g, w, h) => {
  g.fillStyle = '#6d7563'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 24000; i++) {
    const v = rnd(), x = rnd() * w, y = rnd() * h;
    g.strokeStyle = `rgba(${60 + v * 90 | 0},${72 + v * 92 | 0},${52 + v * 62 | 0},.5)`;
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + (rnd() - 0.5) * 5, y - 3 - rnd() * 5); g.stroke();
  }
}, { repeat }); };
const leaves = () => { const rnd = seeded(44); return canvasTexture(512, 256, (g, w, h) => {
  g.fillStyle = '#141b14'; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5200; i++) {
    const v = rnd() * i / 5200;
    g.fillStyle = `rgb(${30 + v * 66 | 0},${42 + v * 78 | 0},${30 + v * 48 | 0})`;
    g.beginPath(); g.ellipse(rnd() * w, rnd() * h, 3 + rnd() * 4, 1.8 + rnd() * 2, rnd() * 3, 0, 7); g.fill();
  }
}); };
const slabs = (cols, rows) => { const rnd = seeded(21); return canvasTexture(512, 512, (g, w, h) => {
  for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
    const v = 168 + rnd() * 34 | 0;
    g.fillStyle = `rgb(${v},${v},${v})`; g.fillRect(i * w / cols, j * h / rows, w / cols, h / rows);
  }
  for (let i = 0; i < 9000; i++) { const v = 120 + rnd() * 120 | 0; g.fillStyle = `rgba(${v},${v},${v},.25)`; g.fillRect(rnd() * w, rnd() * h, 2, 2); }
  g.fillStyle = 'rgba(40,40,42,.85)';
  for (let i = 0; i < cols; i++) g.fillRect(i * w / cols, 0, 3, h);
  for (let j = 0; j < rows; j++) g.fillRect(0, j * h / rows, w, 3);
}, { repeat: [1, 1] }); };

function foliage(seed, winter = false) {
  const rnd = seeded(seed);
  return canvasTexture(1024, 1280, (g, W, H) => {
    g.clearRect(0, 0, W, H);
    g.scale(2, 2);
    const w = W / 2, h = H / 2;
    g.strokeStyle = '#1a1712'; g.lineCap = 'round';
    const branch = (x, y, a, len, width) => {
      const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
      g.lineWidth = width; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
      if (width < 2) return;
      for (let i = 0; i < 3; i++) branch(nx, ny, a + (rnd() - 0.5) * 1.5, len * (0.5 + rnd() * 0.2), width * 0.62);
    };
    branch(w / 2, h, -Math.PI / 2, 150, 15);
    if (winter) {
      const twig = (x, y, a, len, width) => {
        const nx = x + Math.cos(a) * len, ny = y + Math.sin(a) * len;
        g.strokeStyle = '#211d19'; g.lineWidth = width; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke();
        /* Schnee liegt oben auf den flacheren Ästen */
        g.strokeStyle = `rgba(214,224,236,${0.35 + 0.6 * Math.abs(Math.cos(a))})`; g.lineWidth = width * 0.55;
        g.beginPath(); g.moveTo(x, y - width * 0.45); g.lineTo(nx, ny - width * 0.45); g.stroke();
        if (width < 1) return;
        for (let i = 0; i < 3; i++) twig(nx, ny, a + (rnd() - 0.5) * 1.7, len * (0.62 + rnd() * 0.2), width * 0.6);
      };
      for (let i = 0; i < 7; i++) twig(w / 2, h - 110 - rnd() * 70, -Math.PI / 2 + (i - 3) * 0.36 + (rnd() - 0.5) * 0.3, 70 + rnd() * 30, 6);
      return;
    }
    /* Krone aus einzelnen Laubballen, oben heller, dazwischen Lücken */
    const clumps = [];
    for (let i = 0; i < 46; i++) { const a = rnd() * 7, r = Math.pow(rnd(), 0.55) * 0.86; clumps.push([Math.cos(a) * r, Math.sin(a) * r * 0.94, 0.16 + rnd() * 0.2]); }
    for (let i = 0; i < 15000; i++) {
      const [cx, cy, cr] = clumps[rnd() * clumps.length | 0];
      const la = rnd() * 7, lr = cr * Math.pow(rnd(), 0.7);
      const px = cx + Math.cos(la) * lr, py = cy + Math.sin(la) * lr * 0.8;
      const x = w / 2 + px * 212, y = 250 + py * 216;
      const light = clamp(0.42 - (y - 250) / 620 - Math.sin(la) * lr / cr * 0.34 + (rnd() - 0.5) * 0.4, 0, 1);
      g.fillStyle = `rgb(${24 + light * 34 | 0},${36 + light * 42 | 0},${30 + light * 26 | 0})`;
      g.beginPath(); g.ellipse(x, y, 1.8 + rnd() * 2.8, 1 + rnd() * 1.5, rnd() * 3, 0, 7); g.fill();
    }
  });
}

export function createScene(canvas, { reducedMotion = false, showRoute = false, sign = DEFAULT_SIGN } = {}) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.3;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  let sun = weather();
  const climate = { uSnow: { value: sun.snow }, uTime: { value: 0 }, uTone: { value: 1 } };
  const air = { uDay: { value: 0 }, uDeep: { value: 0 }, uGold: { value: 0 }, uGrey: { value: 0 } };

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(FOG, 55, 210);
  const camera = new THREE.PerspectiveCamera(34, 1, 0.5, 420);
  const world = new THREE.Group();
  scene.add(world);

  /* ── Himmel: Verlauf mit feinen Wolken, dient auch als Spiegelbild im Glas ── */
  const sky = new THREE.Mesh(new THREE.SphereGeometry(300, 40, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: air,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `
      varying vec3 d;
      uniform float uDay, uDeep, uGold, uGrey;
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
        return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float a = 0., s = .5; for(int i = 0; i < 5; i++){ a += s*noise(p); p = p*2.1 + 3.7; s *= .5; } return a; }
      void main(){
        vec3 n = normalize(d); float y = n.y;
        vec3 c = mix(vec3(.105,.165,.225), vec3(.030,.058,.098), smoothstep(.02, .55, y));
        float west = pow(max(dot(normalize(n.xz + 1e-4), normalize(vec2(-.35, -1.))), 0.), 2.2);
        c += vec3(.44,.235,.115) * west * exp(-max(y, 0.) * 9.);
        c += vec3(.10,.105,.11) * exp(-max(y, 0.) * 5.);
        float cl = smoothstep(.46, .82, fbm(n.xz / (abs(y) + .16) * vec2(.7, 1.7)));
        c = mix(c, c * .62 + vec3(.075,.06,.055) * (west + .25), cl * .6 * smoothstep(0., .14, y));
        /* Nacht: dunkler, ohne Abendschein */
        c = mix(c, vec3(.018, .030, .055) + vec3(.16, .10, .065) * exp(-max(y, 0.) * 7.), uDeep * .75);
        /* Tag: Blau im Sommer, geschlossene helle Wolkendecke im Winter */
        float h = smoothstep(.0, .5, y);
        vec3 clear = mix(vec3(.56, .68, .82), vec3(.14, .32, .66), h);
        vec3 grey = mix(vec3(.60, .64, .70), vec3(.36, .42, .52), h);
        vec3 tag = mix(clear, grey, uGrey);
        tag = mix(tag, mix(vec3(.85, .87, .90), vec3(.70, .73, .78), uGrey), cl * mix(.75, .5, uGrey) * smoothstep(0., .14, y));
        c = mix(c, tag, uDay);
        c += vec3(.55, .22, .07) * uGold * exp(-max(y, 0.) * 7.) * (.35 + west) * (1. - .5 * uGrey);
        c += (hash(gl_FragCoord.xy) - .5) * .004;
        gl_FragColor = vec4(c, 1.);
      }`
  }));
  sky.rotation.y = 0;

  const envScene = new THREE.Scene();
  const envGround = new THREE.Mesh(new THREE.CylinderGeometry(290, 290, 1, 24), new THREE.MeshBasicMaterial({ color: '#0d1013' }));
  envGround.position.y = -4;
  envScene.add(sky.clone(), envGround);
  let envTarget = null;
  const renderEnv = () => {
    envGround.material.color.set('#0d1013').lerp(new THREE.Color(sun.snow > 0.5 ? '#8a939c' : '#4a5050'), sun.day);
    const pmrem = new THREE.PMREMGenerator(renderer);
    envTarget?.dispose();
    envTarget = pmrem.fromScene(envScene, 0.01, 0.1, 500);
    scene.environment = envTarget.texture;
    pmrem.dispose();
  };
  scene.environmentIntensity = 1.5;
  scene.add(sky);

  /* ── Hilfen ── */
  const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const light = (color, power = 1) => new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
  const M = {
    concrete: std('#737a80', 0.9),
    dark: std('#23292f', 0.6, 0.3),
    frame: std('#15191d', 0.45, 0.6),
    alu: std('#a7aeb3', 0.38, 0.8),
    white: std('#d9dcdc', 0.55),
    black: std('#0c0f12', 0.35, 0.2),
    red: std('#a3211b', 0.5),
    glass: std('#a9bcc6', 0.04, 0.9, { transparent: true, opacity: 0.13, depthWrite: false })
  };
  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 20);

  function put(mesh, x, y, z, parent = world, shadow = true) {
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = shadow;
    parent.add(mesh);
    return mesh;
  }
  function box(w, h, d, x, y, z, material, parent, shadow) {
    const m = new THREE.Mesh(unitBox, material);
    m.scale.set(w, h, d);
    return put(m, x, y, z, parent, shadow);
  }
  function pole(r, h, x, y, z, material, parent) {
    const m = new THREE.Mesh(unitCyl, material);
    m.scale.set(r, h, r);
    return put(m, x, y, z, parent);
  }
  function plane(w, h, x, y, z, material, parent) {
    return put(new THREE.Mesh(new THREE.PlaneGeometry(w, h), material), x, y, z, parent, false);
  }
  /* Viele gleiche Quader in einem Draw-Call: list = [w,h,d,x,y,z] */
  function boxes(list, material, shadow = true) {
    const mesh = new THREE.InstancedMesh(unitBox, material, list.length);
    const o = new THREE.Object3D();
    list.forEach((b, i) => {
      o.scale.set(b[0], b[1], b[2]);
      o.position.set(b[3], b[4], b[5]);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
    });
    mesh.castShadow = mesh.receiveShadow = shadow;
    world.add(mesh);
    return mesh;
  }
  function lamp(color, power, range, x, y, z) {
    const l = new THREE.PointLight(color, power, range, 1.9);
    l.position.set(x, y, z);
    world.add(l);
    lamps.push([l, power]);
    return l;
  }
  const haloTex = canvasTexture(128, 128, (g, w) => {
    const r = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
    r.addColorStop(0, 'rgba(255,255,255,.7)');
    r.addColorStop(0.25, 'rgba(255,255,255,.16)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r; g.fillRect(0, 0, w, w);
  });
  const halos = [], lamps = [], glows = [];
  function halo(color, size, x, y, z, opacity) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: haloTex, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    s.scale.setScalar(size);
    s.position.set(x, y, z);
    world.add(s);
    s.userData.opacity = opacity;
    halos.push(s);
    return s;
  }

  /* ── Tageslicht-Rest ── */
  const hemi = new THREE.HemisphereLight('#9fb6cc', '#1b1f23', 0.85);
  scene.add(hemi);
  const key = new THREE.DirectionalLight('#bcd0e6', 0.95);
  key.position.set(-34, 40, 34);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { left: -52, right: 52, top: 46, bottom: -46, far: 150 });
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.06;
  key.shadow.radius = 4;
  scene.add(key);

  /* ── Boden ── */
  /* Was nass ist, spiegelt: das Spiegelbild wird vor jedem Bild von unten gerendert */
  const mirror = { uMirror: { value: null }, uRes: { value: new THREE.Vector2(4, 4) }, uMirrorOn: { value: 1 } };
  const notMirrored = [];
  const flat = (mesh, x, y, z) => {
    put(mesh, x, y, z);
    mesh.rotation.x = -Math.PI / 2;
    mesh.castShadow = false;
    notMirrored.push(mesh);
    return mesh;
  };
  flat(new THREE.Mesh(new THREE.PlaneGeometry(520, 420), std('#4a5442', 1, 0, { map: lawn([104, 84]), envMapIntensity: 0.4 })), 0, 0, 0);
  const asphaltTex = asphalt(), slabTex = slabs(4, 4), roofTex = slabs(1, 1);
  const paving = (w, d, x, z, color, rough, wet, y = 0.02) => {
    const tex = tiled(asphaltTex, [w / 7, d / 7]);
    flat(new THREE.Mesh(new THREE.PlaneGeometry(w, d), wetMaterial({ color, roughness: rough, metalness: 0.02, map: tex, roughnessMap: tex, bumpMap: tex, bumpScale: 0.35 }, mirror, wet)), x, y, z);
  };
  paving(360, 9, 0, 31.4, '#4a4f54', 0.85, 0.9);
  paving(8.4, 9.6, 0, 22.2, '#4a4f54', 0.8, 0.9, 0.03);
  paving(65.6, 41, 0, -2.2, '#4f5459', 0.8, 1);
  /* Gehweg an der Straße und Plattenstreifen vor den Gebäuden */
  const walk = (w, d, x, z, tile = 2) => {
    const tex = tiled(slabTex, [w / tile, d / tile]);
    flat(new THREE.Mesh(new THREE.PlaneGeometry(w, d), wetMaterial({ color: '#767b7e', roughness: 0.85, map: tex, bumpMap: tex, bumpScale: 0.5 }, mirror, 0.45)), x, 0.045, z);
  };
  walk(150, 1.7, -79.2, 25.8); walk(150, 1.7, 79.2, 25.8);
  walk(20.4, 3.9, -13, -0.4); walk(3.1, 13.2, 7, 7, 1.55);
  /* Weiche Schatten dort, wo etwas auf dem Boden steht */
  const shadeTex = canvasTexture(128, 128, (g, w) => {
    g.shadowColor = '#000'; g.shadowBlur = 30; g.shadowOffsetX = 400;
    for (let i = 0; i < 2; i++) g.fillRect(-400 + 32, 32, w - 64, w - 64);
  });
  const shadeMat = new THREE.MeshBasicMaterial({ map: shadeTex, transparent: true, depthWrite: false, opacity: 0.8 });
  const shade = (w, d, x, z, parent = world) => {
    const m = plane(w * 1.7, d * 1.7, x, 0.056, z, shadeMat, parent);
    m.rotation.x = -Math.PI / 2;
    notMirrored.push(m);
  };
  shade(20.5, 11.5, -13, -8); shade(28.6, 17.4, 15, -9.5); shade(5, 4.6, 7, 15.8); shade(9.4, 3.4, -6.6, 0.2);
  /* Gebrauchsspuren auf dem Hof */
  const wear = canvasTexture(2048, 1280, (g, w, h) => {
    const rnd = seeded(57);
    const X = x => (x + 32.8) / 65.6 * w, Y = z => (z + 22.7) / 41 * h, S = w / 65.6;
    g.lineCap = 'round';
    const track = pts => {
      for (const off of [-0.8, 0.8]) for (let i = 0; i < 5; i++) {
        g.strokeStyle = `rgba(6,7,8,${0.05 + rnd() * 0.06})`; g.lineWidth = (0.2 + rnd() * 0.16) * S;
        const o = off + (rnd() - 0.5) * 0.22;
        g.beginPath(); g.moveTo(X(pts[0][0] + o), Y(pts[0][1]));
        g.bezierCurveTo(X(pts[1][0] + o), Y(pts[1][1]), X(pts[2][0]), Y(pts[2][1] + o), X(pts[3][0] + o * pts[4]), Y(pts[3][1] + o)); g.stroke();
      }
    };
    for (const x of [5, 11.4, 17.8, 24.2]) track([[0, 18.3], [0, 7], [x, 12], [x, 0], 1]);
    track([[0, 18.3], [0, 10], [-6, 9], [-16, 8], 0.2]);
    for (let i = 0; i < 46; i++) {
      const x = X(-30 + rnd() * 60), y = Y(1 + rnd() * 16), r = (0.15 + rnd() * 0.7) * S;
      const spot = g.createRadialGradient(x, y, 0, x, y, r);
      spot.addColorStop(0, `rgba(5,6,7,${0.2 + rnd() * 0.35})`); spot.addColorStop(1, 'rgba(5,6,7,0)');
      g.fillStyle = spot; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    /* Dehnfugen und Risse */
    g.strokeStyle = 'rgba(8,9,10,.5)'; g.lineWidth = 1.4;
    for (let x = -27; x < 32; x += 9) { g.beginPath(); g.moveTo(X(x), 0); g.lineTo(X(x), h); g.stroke(); }
    for (const z of [6.6, 11.2]) { g.beginPath(); g.moveTo(0, Y(z)); g.lineTo(w, Y(z)); g.stroke(); }
    g.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      let x = X(-28 + rnd() * 56), y = Y(2 + rnd() * 14); g.beginPath(); g.moveTo(x, y);
      for (let n = 0; n < 14; n++) { x += (rnd() - 0.4) * 15; y += (rnd() - 0.5) * 13; g.lineTo(x, y); } g.stroke();
    }
    /* Entwässerungsrinne vor den Toren */
    g.fillStyle = 'rgba(7,8,9,.8)'; g.fillRect(X(1.5), Y(1.5), 27 * S, 0.26 * S);
    g.fillStyle = 'rgba(150,156,160,.55)'; for (let x = 1.5; x < 28.5; x += 0.14) g.fillRect(X(x), Y(1.53), 1.6, 0.2 * S);
    for (const [cx, cz] of [[-9, 7.6], [12.5, 8.4]]) {
      g.fillStyle = 'rgba(14,16,17,.85)'; g.beginPath(); g.arc(X(cx), Y(cz), 0.42 * S, 0, 7); g.fill();
      g.strokeStyle = 'rgba(120,126,130,.6)'; g.lineWidth = 2; g.stroke();
      for (let r = 0.1; r < 0.4; r += 0.1) { g.beginPath(); g.arc(X(cx), Y(cz), r * S, 0, 7); g.stroke(); }
    }
  });
  flat(new THREE.Mesh(new THREE.PlaneGeometry(65.6, 41), std('#ffffff', 0.7, 0, { map: wear, transparent: true, depthWrite: false })), 0, 0.028, -2.2);
  /* Randlinien und Rinnstein der Straße */
  flat(new THREE.Mesh(new THREE.PlaneGeometry(260, 0.14), std('#8f9392', 0.85)), 0, 0.036, 35.2);
  const marks = [];
  for (let x = -130; x <= 130; x += 7) marks.push([3, 0.012, 0.13, x, 0.035, 31.4]);
  for (let x = 12; x <= 30; x += 2.7) marks.push([0.1, 0.012, 5, x, 0.035, 13.6]);
  marks.push([8, 0.012, 0.35, 0, 0.045, 20.4]);
  notMirrored.push(boxes(marks, std('#b9bcbb', 0.8), false));
  boxes([[150, 0.14, 0.25, -79.2, 0.07, 26.8], [150, 0.14, 0.25, 79.2, 0.07, 26.8], [66, 0.12, 0.3, -0, 0.06, -1.6]], M.concrete);

  /* ── Verwaltungsgebäude mit Glasfassade ── */
  box(20, 13, 11, -13, 6.5, -8, M.dark);
  plane(19.4, 12.4, -13, 6.52, -2.47, roomsMaterial({ width: 19.4, height: 12.4, cols: 4, rows: 4, depth: 5.6, seed: 7.7, share: 0.5, lobby: [3, 3] }));
  const side = plane(10.4, 12.4, -2.97, 6.52, -8, roomsMaterial({ width: 10.4, height: 12.4, cols: 2, rows: 4, depth: 5.6, seed: 3.1, share: 0.4, lobby: [0, 0] }));
  side.rotation.y = Math.PI / 2;
  const fins = [], bands = [];
  for (let i = 0; i <= 16; i++) fins.push([0.05, 12.7, 0.2, -22.7 + i * 1.2125, 6.6, -2.4]);
  for (let i = 0; i <= 8; i++) fins.push([0.2, 12.7, 0.05, -2.9, 6.6, -13.2 + i * 1.3]);
  for (let f = 0; f <= 4; f++) {
    const y = 0.32 + f * 3.1;
    bands.push([20.5, 0.3, 0.5, -13, y, -2.4], [0.5, 0.3, 11.3, -2.9, y, -8]);
  }
  boxes(fins, M.frame);
  boxes(bands, M.alu);
  box(20.7, 0.7, 11.7, -13, 13.2, -8, M.dark);
  box(20.8, 0.08, 11.8, -13, 13.58, -8, M.alu);
  /* Eingang unter der Leitstelle */
  box(2.9, 0.12, 0.3, -6.6, 2.62, -2.3, M.alu);
  for (const x of [-8, -6.6, -5.2]) box(0.09, 2.6, 0.16, x, 1.32, -2.3, M.alu);
  for (const x of [-6.75, -6.45]) box(0.03, 0.9, 0.05, x, 1.2, -2.14, M.white);
  box(2.6, 0.03, 0.9, -6.6, 0.06, -1.55, M.black, world, false);
  /* Dach: Dachbahnen, Geländer, Technik, Solarfeld */
  const roofing = (w, d, x, y, z, tile = 3) => {
    const m = plane(w, d, x, y, z, std('#6d767c', 0.95, 0, { map: tiled(roofTex, [w / tile, d / 40]), envMapIntensity: 0.45 }));
    m.rotation.x = -Math.PI / 2;
    m.receiveShadow = true;
  };
  roofing(20.2, 11.2, -13, 13.63, -8, 2);
  const rail = [];
  for (let i = 0; i <= 10; i++) rail.push([0.04, 0.9, 0.04, -23.1 + i * 2.02, 14.05, -2.4], [0.04, 0.9, 0.04, -2.9, 14.05, -13.6 + i * 1.12]);
  for (const y of [14.1, 14.48]) rail.push([20.3, 0.035, 0.035, -13, y, -2.4], [0.035, 0.035, 11.3, -2.9, y, -8]);
  boxes(rail, M.alu);
  box(6, 1.7, 4, -16, 14.4, -10.4, M.frame);
  const louvres = [];
  for (let i = 0; i < 9; i++) louvres.push([6.06, 0.05, 4.06, -16, 13.8 + i * 0.17, -10.4]);
  for (let i = 0; i < 3; i++) louvres.push([1.3, 0.9, 1.3, -10.6 + i * 1.7, 14.1, -11.6]);
  boxes(louvres, M.alu);
  for (let i = 0; i < 3; i++) pole(0.48, 0.06, -10.6 + i * 1.7, 14.58, -11.6, M.black);
  pole(0.05, 5, -19.6, 16.2, -11.8, M.alu);
  pole(0.03, 3.4, -18.9, 15.4, -11.8, M.alu);
  const beacon = halo(RED, 1.5, -19.6, 18.8, -11.8, 0.6);
  box(0.12, 0.16, 0.12, -19.6, 18.75, -11.8, light(RED, 2.4), world, false);
  const cells = canvasTexture(512, 128, (g, w, h) => {
    g.fillStyle = '#0c1626'; g.fillRect(0, 0, w, h);
    g.fillStyle = '#22314a'; for (let x = 0; x < w; x += 21.3) g.fillRect(x, 0, 1.5, h); for (let y = 0; y < h; y += 21.3) g.fillRect(0, y, w, 1.5);
    g.fillStyle = '#aab2b8'; for (let x = 0; x <= w; x += 128) g.fillRect(x - 3, 0, 6, h); g.fillRect(0, 0, w, 4); g.fillRect(0, h - 4, w, 4);
  });
  const solarMat = std('#ffffff', 0.12, 0.35, { map: cells });
  const solar = (w, x, y, z) => { const m = box(w, 0.05, 1.55, x, y + 0.42, z, solarMat); m.rotation.x = 0.3; };
  for (let i = 0; i < 2; i++) solar(8.6, -17.6, 13.6, -4.4 - i * 2);

  /* ── Logistikhalle: Blechfassade, Tore, Lichtfugen ── */
  const grime = canvasTexture(1024, 512, (g, w, h) => {
    const rnd = seeded(73);
    g.fillStyle = '#e4e4e2'; g.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      const x = rnd() * w, y = rnd() * h * 0.5, len = 60 + rnd() * 330;
      const run = g.createLinearGradient(0, y, 0, y + len);
      const v = rnd() > 0.45 ? '20,22,24' : '255,255,255';
      run.addColorStop(0, `rgba(${v},0)`); run.addColorStop(0.2, `rgba(${v},${0.05 + rnd() * 0.12})`); run.addColorStop(1, `rgba(${v},0)`);
      g.fillStyle = run; g.fillRect(x, y, 1 + rnd() * 7, len);
    }
    const foot = g.createLinearGradient(0, h * 0.72, 0, h);
    foot.addColorStop(0, 'rgba(40,36,30,0)'); foot.addColorStop(1, 'rgba(40,36,30,.55)');
    g.fillStyle = foot; g.fillRect(0, 0, w, h);
    /* Stöße der Fassadentafeln */
    g.fillStyle = 'rgba(12,14,16,.55)'; g.fillRect(0, h * 0.36, w, 2); g.fillRect(0, h * 0.68, w, 2);
  });
  const metalSkin = std('#464f56', 0.46, 0.55, { map: grime, bumpMap: ribbed([62, 1]), bumpScale: 2.6 });
  const metalSide = std('#464f56', 0.46, 0.55, { map: grime, bumpMap: ribbed([38, 1]), bumpScale: 2.6 });
  put(new THREE.Mesh(new THREE.BoxGeometry(28, 7.6, 17), [metalSide, metalSide, M.dark, M.dark, metalSkin, metalSkin]), 15, 3.8, -9.5);
  box(28.3, 0.5, 17.3, 15, 7.75, -9.5, M.dark);
  box(28.36, 0.07, 17.36, 15, 8.02, -9.5, M.alu);
  box(28.12, 0.55, 17.12, 15, 0.28, -9.5, M.concrete);
  const yellow = std('#c79a1c', 0.55);
  const gateTex = canvasTexture(256, 256, (g, w, h) => {
    g.fillStyle = '#b9bfc2'; g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 32) { g.fillStyle = '#6f767b'; g.fillRect(0, y, w, 2); g.fillStyle = '#d2d7d9'; g.fillRect(0, y + 2, w, 2); }
  });
  [5, 11.4, 17.8, 24.2].forEach((x, i) => {
    box(4.1, 4.3, 0.3, x, 2.15, -0.98, M.frame);
    plane(3.6, 3.95, x, 1.98, -0.81, i === 2 ? roomsMaterial({ kind: 'warehouse', width: 3.6, height: 3.95, depth: 15, spill: 1.1 }) : std('#868d91', 0.5, 0.4, { map: gateTex, bumpMap: gateTex, bumpScale: 1.5 }));
    box(2.4, 0.06, 0.28, x, 4.5, -0.74, light(WARM, 2.1), world, false);
    box(2.6, 0.12, 0.4, x, 4.6, -0.8, M.frame);
    if (i !== 2) for (const s of [-0.75, 0.75]) box(0.62, 0.34, 0.03, x + s, 2.42, -0.795, M.black, world, false);
    /* Tornummer, Rammschutz, Ampel */
    plane(0.62, 0.62, x - 2.5, 3.2, -0.93, new THREE.MeshStandardMaterial({ roughness: 0.6, map: canvasTexture(128, 128, (g, w) => {
      g.fillStyle = '#e8e6e0'; g.fillRect(0, 0, w, w); g.fillStyle = '#15191d'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 96px ${FONT}`; g.fillText(i + 1, w / 2, w / 2 + 6);
    }) }));
    box(0.1, 0.26, 0.06, x + 2.32, 2.5, -0.93, M.black);
    box(0.06, 0.06, 0.02, x + 2.32, i === 2 ? 2.44 : 2.56, -0.89, light(i === 2 ? GREEN : RED, 1.8), world, false);
    for (const s of [-2.2, 2.2]) {
      pole(0.09, 1.05, x + s, 0.52, -0.35, yellow);
      for (const y of [0.45, 0.8]) pole(0.093, 0.13, x + s, y, -0.35, M.black);
    }
  });
  /* Paletten mit Ware und Abfallcontainer neben den Toren */
  const wood = [], cartons = [];
  const pallet = (x, z, layers, n) => {
    for (let i = 0; i < 5; i++) wood.push([0.12, 0.022, 0.8, x - 0.48 + i * 0.24, 0.17, z]);
    for (const o of [-0.35, 0, 0.35]) wood.push([1.2, 0.022, 0.1, x, 0.05, z + o], [0.1, 0.1, 0.1, x - 0.52, 0.11, z + o], [0.1, 0.1, 0.1, x, 0.11, z + o], [0.1, 0.1, 0.1, x + 0.52, 0.11, z + o]);
    for (let l = 0; l < layers; l++) for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) if (l < layers - 1 || (i + j) % 3 < n) {
      cartons.push([0.385, 0.33, 0.385, x - 0.4 + i * 0.4, 0.35 + l * 0.34, z - 0.2 + j * 0.4]);
    }
  };
  pallet(14.7, 0.15, 3, 3); pallet(8.1, 0.2, 2, 2);
  for (let i = 0; i < 4; i++) for (let k = 0; k < 5; k++) wood.push([0.12, 0.022, 0.8, 20.5 + k * 0.24, 0.1 + i * 0.15, 0.1], [1.2, 0.08, 0.1, 20.98, 0.05 + i * 0.15, -0.25 + (k % 3) * 0.35]);
  boxes(wood, std('#8a6c49', 0.9));
  boxes(cartons, std('#9c7a52', 0.85, 0, { map: canvasTexture(128, 128, (g, w) => {
    g.fillStyle = '#e9dccb'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(255,250,235,.8)'; g.fillRect(0, w * 0.44, w, w * 0.13);
    g.strokeStyle = 'rgba(60,40,20,.55)'; g.lineWidth = 3; g.strokeRect(1, 1, w - 2, w - 2); g.fillStyle = '#fbfbf8'; g.fillRect(w * 0.62, w * 0.12, w * 0.26, w * 0.2);
  }) }));
  for (const [x, c] of [[-24.6, '#2c4a38'], [-25.9, '#2f3942']]) {
    box(1.15, 0.95, 0.75, x, 0.68, -4, std(c, 0.55)); box(1.2, 0.09, 0.82, x, 1.2, -4, std(c, 0.45));
    for (const s of [-0.45, 0.45]) pole(0.09, 0.08, x + s, 0.1, -3.75, M.black).rotation.x = Math.PI / 2;
  }
  /* Regenrohre, Attika, Nebentür */
  const pipes = [];
  for (const x of [1.35, 8.2, 14.6, 21, 28.65]) pipes.push([0.13, 7.3, 0.13, x, 3.9, -0.88], [0.3, 0.22, 0.2, x, 7.42, -0.86]);
  boxes(pipes, M.dark);
  box(28.4, 0.05, 0.12, 15, 7.5, -0.92, M.alu);
  /* Hallendach: Lichtkuppeln, Solarfeld, Lüftung */
  roofing(27.9, 16.9, 15, 8.07, -9.5, 2.4);
  boxes([[28.3, 0.35, 0.18, 15, 8.2, -1], [28.3, 0.35, 0.18, 15, 8.2, -18], [0.18, 0.35, 17.2, 0.92, 8.2, -9.5], [0.18, 0.35, 17.2, 29.08, 8.2, -9.5]], M.dark);
  const domes = [], curbs = [];
  for (let i = 0; i < 5; i++) { domes.push([1.5, 0.12, 3.2, 3.4 + i * 2.7, 8.38, -5.4], [1.5, 0.12, 3.2, 3.4 + i * 2.7, 8.38, -12.8]); }
  domes.forEach(d => curbs.push([1.7, 0.28, 3.4, d[3], 8.18, d[5]]));
  boxes(curbs, M.alu);
  boxes(domes, light('#e9c79c', 0.62), false);
  for (let i = 0; i < 6; i++) solar(10.6, 22.6, 8.08, -3.6 - i * 2.35);
  [[5, 30], [11.4, 30], [17.8, 52], [24.2, 15]].forEach(([x, p]) => lamp(WARM, p, 10, x, 4.1, 1));

  /* ── Leuchtschild: Station „Anzeigen“ ── */
  const signShape = blur => canvasTexture(2048, 300, (g, w, h) => {
    let size = 190;
    const fit = () => { g.font = `650 ${size}px ${FONT}`; return g.measureText(sign).width; };
    while (fit() > w - 120 && size > 40) size -= 2;
    /* kurze Namen stehen linksbündig über den ersten Toren, lange füllen die Front */
    const x = Math.min((w - g.measureText(sign).width) / 2, 60);
    g.textBaseline = 'middle';
    if (blur) { g.shadowColor = '#ffe2bd'; g.shadowBlur = 46; g.fillStyle = 'rgba(255,226,189,.55)'; }
    else g.fillStyle = '#fffaf2';
    g.fillText(sign, x, h / 2 + 4);
  });
  const signFace = signShape(false);
  const signGlow = new THREE.MeshBasicMaterial({ map: signShape(true), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.34 });
  glows.push([signGlow, 0.34]);
  plane(21, 3.08, 14.6, 6.12, -0.93, signGlow);
  /* Seiten der Buchstaben: gestapelte Lagen ergeben die Tiefe eines echten Profilbuchstabens */
  const sideMat = new THREE.MeshBasicMaterial({ map: signFace, color: '#6b5c4a', alphaTest: 0.5, transparent: false });
  for (let i = 0; i < 9; i++) plane(21, 3.08, 14.6, 6.12, -0.9 + i * 0.021, sideMat);
  plane(21, 3.08, 14.6, 6.12, -0.715, new THREE.MeshBasicMaterial({ map: signFace, transparent: true, depthWrite: false, color: new THREE.Color(1.16, 1.12, 1.04) }));
  lamp('#ffe8cc', 24, 12, 9, 6.2, 1.5);
  lamp('#ffe8cc', 24, 12, 20, 6.2, 1.5);

  /* ── Leitstelle: Station „Automatisierung“ ── */
  const wx = -6.6;
  box(10, 0.24, 4.4, wx, 3.22, -0.35, M.alu);
  box(9.7, 0.06, 4.1, wx, 3.36, -0.35, std('#3a4045', 0.55));
  box(10.3, 0.26, 4.8, wx, 6.62, -0.25, M.alu);
  box(9.8, 0.04, 4.2, wx, 6.47, -0.35, M.white);
  for (const z of [-1.2, 0.5]) box(8.6, 0.03, 0.09, wx, 6.44, z, light('#eaf3f6', 1.5), world, false);
  box(9.8, 3.2, 0.1, wx, 4.9, -2.32, M.dark);
  const tiles = [];
  for (let i = 0; i < 15; i++) tiles.push([0.02, 0.012, 4.1, wx - 4.6 + i * 0.66, 6.445, -0.35]);
  for (let i = 0; i < 24; i++) tiles.push([0.05, 0.9, 0.05, wx - 4.75 + i * 0.413, 3.86, -2.25]);
  boxes(tiles, std('#59636b', 0.6), false);
  for (const x of [wx - 4.5, wx + 4.5]) pole(0.13, 3.1, x, 1.55, 1.35, M.alu);
  const mull = [];
  for (let i = 0; i <= 5; i++) mull.push([0.05, 3.1, 0.09, wx - 4.95 + i * 1.98, 4.92, 1.8]);
  mull.push([0.05, 3.1, 0.09, wx + 4.95, 4.92, -0.3], [0.05, 3.1, 0.09, wx - 4.95, 4.92, -0.3]);
  boxes(mull, M.frame);
  box(9.9, 3.1, 0.02, wx, 4.92, 1.8, M.glass, world, false);
  for (const x of [wx - 4.95, wx + 4.95]) box(0.02, 3.1, 4.1, x, 4.92, -0.3, M.glass, world, false);
  const screens = ['anfragen', 'lage', 'bewerbungen'].map(dashboard);
  screens.forEach((map, i) => {
    const x = wx - 3.1 + i * 3.1;
    box(3, 1.75, 0.07, x, 5.3, -2.2, M.black);
    plane(2.92, 1.65, x, 5.3, -2.155, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.6, 1.6, 1.6) }));
  });
  const monitors = screens.map(map => new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.9, 1.9, 1.9) }));
  for (const x of [wx - 2.6, wx + 1.9]) {
    box(3.3, 0.06, 0.95, x, 4.12, -0.55, M.white);
    for (const s of [-1.5, 1.5]) box(0.05, 0.74, 0.8, x + s, 3.75, -0.55, M.frame);
    [-0.8, 0.1, 1].forEach((s, n) => {
      box(0.76, 0.46, 0.04, x + s, 4.52, -0.72, M.black);
      plane(0.72, 0.42, x + s, 4.52, -0.695, monitors[(n + (x > wx ? 1 : 0)) % 3]);
      box(0.46, 0.02, 0.15, x + s, 4.16, -0.32, M.black, world, false);
      box(0.06, 0.2, 0.06, x + s, 4.24, -0.74, M.frame);
    });
    box(0.52, 0.09, 0.5, x + 0.1, 3.86, 0.45, M.black);
    box(0.5, 0.68, 0.08, x + 0.1, 4.26, 0.72, M.black);
    pole(0.04, 0.45, x + 0.1, 3.6, 0.45, M.alu);
    for (const s of [-0.27, 0.27]) box(0.05, 0.04, 0.34, x + 0.1 + s, 4.1, 0.46, M.black);
    for (const a of [0, 1.05, 2.1]) box(0.56, 0.04, 0.05, x + 0.1, 3.42, 0.45, M.black).rotation.y = a;
  }
  lamp('#dcebf2', 9, 9, wx - 2.4, 5.3, 0.7);
  lamp('#dcebf2', 9, 9, wx + 2.4, 5.3, 0.7);
  lamp(WARM, 9, 9, wx, 2.2, 0.6);

  /* ── Pforte: Station „Webseite“ ── */
  const px = 7, pz = 15.8;
  box(5, 0.16, 4.6, px, 0.08, pz, M.concrete);
  box(4.4, 0.95, 4, px, 0.62, pz, M.dark);
  box(4.5, 0.05, 4.1, px, 1.12, pz, M.alu);
  box(6.2, 0.24, 5.6, px - 0.3, 3.2, pz + 0.1, M.frame);
  box(6.26, 0.05, 5.66, px - 0.3, 3.34, pz + 0.1, M.alu);
  box(5.6, 0.03, 0.08, px - 0.3, 3.06, pz + 2.5, light(WARM, 2.2), world, false);
  box(0.08, 0.03, 5, px - 3.1, 3.06, pz + 0.1, light(WARM, 2.2), world, false);
  box(4.2, 1.95, 0.08, px, 2.1, pz - 1.9, std('#7d5c3c', 0.7));
  const battens = [];
  for (let i = 0; i < 42; i++) battens.push([0.055, 1.95, 0.05, px - 2.05 + i * 0.1, 2.1, pz - 1.84]);
  boxes(battens, std('#c0966a', 0.65));
  const cladding = [];
  for (let i = 0; i < 45; i++) cladding.push([0.05, 0.9, 0.04, px - 2.2 + i * 0.1, 0.62, pz + 2.0]);
  for (let i = 0; i < 40; i++) cladding.push([0.04, 0.9, 0.05, px - 2.2, 0.62, pz - 1.95 + i * 0.1], [0.04, 0.9, 0.05, px + 2.2, 0.62, pz - 1.95 + i * 0.1]);
  boxes(cladding, std('#2c333a', 0.5, 0.4));
  for (const [x, z] of [[-2.15, -1.95], [2.15, -1.95], [-2.15, 1.95], [2.15, 1.95], [0, 1.95]]) box(0.07, 1.95, 0.07, px + x, 2.1, pz + z, M.frame);
  box(4.3, 1.95, 0.02, px, 2.1, pz + 1.95, M.glass, world, false);
  for (const x of [-2.15, 2.15]) box(0.02, 1.95, 3.9, px + x, 2.1, pz, M.glass, world, false);
  box(3.6, 0.07, 0.8, px, 1.4, pz + 1.1, M.white);
  for (const x of [-0.9, 0.3]) { box(0.7, 0.44, 0.04, px + x, 1.75, pz + 0.9, M.black); plane(0.64, 0.38, px + x, 1.75, pz + 0.87, monitors[0]).rotation.y = Math.PI; }
  box(0.92, 0.64, 0.06, px + 1, 2.3, pz - 1.83, M.black);
  plane(0.86, 0.58, px + 1, 2.3, pz - 1.795, monitors[1]);
  box(2.3, 0.6, 0.05, px + 0.62, 0.66, pz + 2.02, M.black);
  plane(2.6, 0.46, px + 0.98, 0.66, pz + 2.05, new THREE.MeshBasicMaterial({
    transparent: true,
    map: canvasTexture(1024, 180, (g, w, h) => {
      g.fillStyle = '#f3f1ec'; g.textBaseline = 'middle'; g.font = `600 112px ${FONT}`; g.fillText('Anmeldung', 8, h / 2);
    })
  }));
  lamp(WARM, 11, 9, px, 2.3, pz + 0.2);
  lamp(WARM, 12, 10, px - 2.8, 1.9, pz + 3);

  roofing(6.1, 5.5, px - 0.3, 3.37, pz + 0.1, 1.5);
  roofing(10.1, 4.6, wx, 6.76, -0.25, 1.5);
  const bollardLight = light(WARM, 2.4);

  const barrier = new THREE.Group();
  barrier.position.set(3.9, 1.02, 18.9);
  world.add(barrier);
  for (let i = 0; i < 8; i++) {
    const seg = pole(0.055, i % 2 ? 0.7 : 1.25, 0, 0, 0, i % 2 ? M.red : M.white, barrier);
    seg.rotation.z = Math.PI / 2;
    seg.position.x = -0.65 - i * 0.975;
  }
  box(0.6, 0.16, 0.16, 0.05, 0, 0, M.frame, barrier);
  box(0.42, 1.2, 0.42, 4.1, 0.6, 18.62, M.dark);
  box(0.46, 0.05, 0.46, 4.1, 1.22, 18.62, M.alu);
  pole(0.05, 0.95, -3.95, 0.48, 18.9, M.frame);
  const signalMat = light(RED, 2);
  box(0.3, 0.05, 0.02, 4.1, 1.05, 18.84, signalMat, world, false);
  const signalHalo = halo(RED, 1.2, 4.1, 1.05, 18.95, 0.5);

  /* ── Doppelstabzaun ── */
  const wires = canvasTexture(128, 128, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.fillStyle = '#fff';
    for (let x = 4; x < w; x += 16) g.fillRect(x, 0, 2, h);
    for (let y = 6; y < h; y += 42) g.fillRect(0, y, w, 4);
  });
  const posts = [];
  const run = (x1, z1, x2, z2) => {
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.round(len / 2.5);
    for (let i = 0; i <= n; i++) posts.push([0.06, 2.1, 0.06, x1 + (x2 - x1) * i / n, 1.05, z1 + (z2 - z1) * i / n]);
    const map = wires.clone();
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    map.repeat.set(len / 0.9, 2.2);
    const m = plane(len, 1.95, (x1 + x2) / 2, 1.05, (z1 + z2) / 2, std('#20262a', 0.6, 0.4, { map, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  };
  run(-33, 18.9, -4.1, 18.9); run(10.2, 18.9, 33, 18.9);
  run(-33, -23, -33, 18.9); run(33, -23, 33, 18.9); run(-33, -23, 33, -23);
  boxes(posts, M.frame);

  /* ── Mastleuchten ── */
  const beam = beamMaterial(WARM, 0.085);
  const coneGeo = new THREE.CylinderGeometry(0.22, 3.3, 6.5, 40, 1, true);
  /* Lichtfleck auf dem Boden ohne eigene Lichtquelle */
  function glow(color, w, d, x, z, opacity, parent = world) {
    const m = plane(w, d, x, 0.06, z, new THREE.MeshBasicMaterial({ map: haloTex, color, opacity, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), parent);
    m.rotation.x = -Math.PI / 2;
    notMirrored.push(m);
    glows.push([m.material, opacity]);
    return m;
  }
  /* Pollerleuchten an Einfahrt und Fußweg */
  [[-4.6, 20.8], [-4.6, 23.2], [4.6, 20.8], [4.6, 23.2], [5.2, 2.2], [5.2, 5.6], [5.2, 9], [8.8, 2.2], [8.8, 5.6], [8.8, 9]].forEach(([x, z]) => {
    pole(0.07, 0.82, x, 0.41, z, M.frame);
    pole(0.066, 0.1, x, 0.84, z, bollardLight);
    pole(0.085, 0.03, x, 0.91, z, M.frame);
    glow(WARM, 3.4, 3.4, x, z, 0.36);
  });
  /* Ladesäulen am Parkplatz */
  for (const x of [17.4, 22.8]) {
    box(0.34, 1.5, 0.22, x, 0.75, 10.95, M.white);
    box(0.24, 0.34, 0.02, x, 1.2, 11.07, M.black, world, false);
    box(0.24, 0.03, 0.02, x, 0.96, 11.07, light(GREEN, 1.8), world, false);
    glow(GREEN, 1.8, 1.8, x, 11.5, 0.2);
  }
  /* Hecken: außen am Zaun und als niedriger Streifen am Gebäude */
  const hedgeTex = leaves();
  const hedgeMat = std('#ffffff', 1, 0, { map: hedgeTex, bumpMap: hedgeTex, bumpScale: 3, envMapIntensity: 0.5 });
  const hedge = [];
  const rndHedge = seeded(61);
  const row = (x1, x2, z, h, d) => { for (let x = x1; x < x2; x += 1.9) hedge.push([1.96, h * (0.94 + rndHedge() * 0.12), d * (0.92 + rndHedge() * 0.16), x + 0.95, h / 2, z]); };
  row(-32.6, -6.6, 20, 0.95, 0.9); row(11, 32.6, 20, 0.95, 0.9); row(-22.6, -11.8, -1.75, 0.55, 0.6);
  boxes(hedge, hedgeMat);
  [[-24, 16.5, 1], [-10, 25.4, 1], [29.5, 25.4, 1], [31, 6, -1], [-44, 25.4, 1], [46, 25.4, 1], [-72, 25.4, 1], [76, 25.4, 1]].forEach(([x, z, dir], i) => {
    pole(0.055, 6.6, x, 3.3, z, M.frame);
    box(1.1, 0.06, 0.2, x + 0.5 * dir, 6.6, z, M.frame);
    box(0.62, 0.02, 0.15, x + 0.72 * dir, 6.56, z, light('#ffe6c4', 3.2), world, false);
    halo(WARM, 2.6, x + 0.72 * dir, 6.5, z, 0.42);
    if (i < 6) {
      const cone = plane(1, 1, x + 0.72 * dir, 3.3, z, beam);
      cone.geometry = coneGeo;
    }
    if (i < 4) lamp(WARM, 95, 22, x + 0.72 * dir, 6.3, z);
    else glow(WARM, 13, 11, x + 0.72 * dir, z, 0.3);
  });

  /* ── Bäume ── */
  const crowns = [3, 11, 27].map(s => std('#ffffff', 1, 0, { map: foliage(s, sun.snow > 0.5), alphaTest: 0.35, side: THREE.DoubleSide, envMapIntensity: 0.5 }));
  const treePlane = new THREE.PlaneGeometry(1, 1);
  const rndTree = seeded(99);
  const trees = [];
  const tree = (x, z, h) => {
    const m = new THREE.Mesh(treePlane, crowns[rndTree() * 3 | 0]);
    m.scale.set(h * (rndTree() > 0.5 ? 0.8 : -0.8), h, 1);
    m.position.set(x, h / 2 - 0.05, z);
    world.add(m);
    trees.push(m);
  };
  for (let i = 0; i < 46; i++) tree(-95 + i * 4.2 + rndTree() * 3, -30 - rndTree() * 22, 8 + rndTree() * 5);
  [[-39, 14], [-40, 2], [-41, -11], [39, 13], [41, 0], [40, -13], [-26, 23], [-17.5, 22.8], [-50, 21], [52, 21], [62, 6], [-60, 8]].forEach(([x, z]) => tree(x, z, 6 + rndTree() * 3));

  /* ── Stadtsilhouette im Dunst ── */
  const city = [];
  const rndCity = seeded(5);
  for (let i = 0; i < 44; i++) {
    const w = 7 + rndCity() * 13, h = 9 + Math.pow(rndCity(), 1.8) * 17, x = -190 + i * 9 + rndCity() * 5, z = -112 - rndCity() * 62;
    city.push([w, h, 10, x, h / 2 - 2, z]);
    if (rndCity() > 0.45) city.push([w * (0.3 + rndCity() * 0.4), 2 + rndCity() * 4, 6, x + (rndCity() - 0.5) * w * 0.4, h - 1, z]);
    if (rndCity() > 0.8) city.push([0.25, 7, 0.25, x, h + 1, z]);
  }
  const cityMat = std('#28343f', 1, 0, { emissive: '#ffffff', emissiveIntensity: 0.75, emissiveMap: canvasTexture(256, 256, (g, w, h) => {
    const rnd = seeded(17);
    g.fillStyle = '#000'; g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 14) for (let x = 6; x < w; x += 12) if (rnd() > 0.8) {
      g.fillStyle = rnd() > 0.3 ? `rgba(255,206,150,${0.35 + rnd() * 0.65})` : `rgba(200,222,240,${0.3 + rnd() * 0.5})`;
      g.fillRect(x, y, 6, 7);
    }
  }) });
  boxes(city, cityMat, false);

  /* ── Fahrzeuge ── (Bau der Karosserien: fahrzeug.js) */
  const cars = carFactory({ font: FONT });
  const livery = canvasTexture(2048, 308, (g, w, h) => {
    const X = m => (m + 2.4) / 4.8 * w;
    g.clearRect(0, 0, w, h);
    g.fillStyle = GREEN;
    g.beginPath(); g.moveTo(X(-2.4), 92); g.lineTo(X(2.4), 116); g.lineTo(X(2.4), 150); g.lineTo(X(-2.4), 176); g.fill();
    g.fillStyle = '#10161c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 74px ${FONT}`; g.fillText('Sicherheitsdienst', X(0), 214);
  });
  const parked = [];
  function car(kind, x, z, rot, color, options = {}) {
    const g = cars.build(kind, color, options);
    const { length, front, lampY } = g.userData;
    g.position.set(x, 0.03, z);
    g.rotation.y = rot;
    world.add(g);
    parked.push(g);
    shade(length * 0.94, 1.8, 0, 0, g);
    shade(length * 0.8, 1.35, 0, 0, g);
    g.userData.wheels.forEach(({ spin }) => shade(0.42, 0.24, spin.parent.position.x, spin.parent.position.z, g));
    if (options.driving) {
      for (const s of [-0.62, 0.62]) g.add(halo('#fff1d8', 1.5, front, lampY, s, 0.6));
      glow('#ffe9c8', 15, 5.5, 9, 0, 0.5, g).position.y = 0.065;
      for (const s of [-0.6, 0.6]) glow('#ff3a26', 2.6, 1.6, g.userData.rear - 0.8, s, 0.16, g);
    }
    return g;
  }
  car('suv', -3.6, 9.4, 0.42, '#a0a5a7', { foil: livery, metallic: false, steer: 0.3 });
  car('kombi', 16.05, 13.5, Math.PI / 2, '#3b4852');
  car('suv', 21.45, 13.6, Math.PI / 2, '#7b8388');
  car('kombi', 24.15, 13.4, -Math.PI / 2, '#5a1518');
  /* Transporter an der Rampe von Tor 4 */
  if (!showRoute) car('transporter', 24.2, 2.75, -Math.PI / 2, '#8b9092', { metallic: false });
  /* Verkehr auf der Straße, nur in der laufenden Szene */
  const traffic = [car('kombi', -150, 33.5, 0, '#2c3a47', { driving: true }), car('suv', 150, 29.3, Math.PI, '#8a9297', { driving: true })];

  /* ── Überwachungskameras folgen dem Lichtkegel ── */
  const cams = [[-2.7, 9.9, -2], [1.3, 6.9, -0.6], [28.7, 6.9, -0.6], [9.9, 3, 18.4]].map(([x, y, z]) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    box(0.13, 0.13, 0.42, 0, 0, 0.12, M.white, g);
    box(0.11, 0.11, 0.02, 0, 0, 0.34, M.black, g);
    world.add(g);
    return g;
  });

  /* ── Taschenlampe: weicher Lichtkegel am Mauszeiger ── */
  const torch = new THREE.SpotLight('#fff1dc', 0, 90, 0.15, 1, 1.2);
  world.add(torch, torch.target);

  /* ── Rundgang ── */
  let route = null;
  const markers = [];
  if (showRoute) {
    const path = new THREE.CurvePath();
    for (let i = 1; i < ROUTE.length; i++) {
      path.add(new THREE.LineCurve3(new THREE.Vector3(ROUTE[i - 1][0], 0.1, ROUTE[i - 1][1]), new THREE.Vector3(ROUTE[i][0], 0.1, ROUTE[i][1])));
    }
    route = new THREE.Mesh(new THREE.TubeGeometry(path, 500, 0.09, 6), light(GREEN, 1.5));
    route.geometry.setDrawRange(0, 0);
    world.add(route);
    /* Anteil der Strecke, an dem jeder Kontrollpunkt liegt */
    const lens = path.getCurveLengths();
    const total = lens[lens.length - 1];
    CHECKPOINTS.forEach(([x, z]) => {
      const idx = ROUTE.findIndex(p => p[0] === x && p[1] === z);
      const m = light('#9aa6ad');
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.82, 0.98, 56), m);
      ring.rotation.x = -Math.PI / 2;
      ring.position.set(x, 0.12, z);
      const dot = new THREE.Mesh(new THREE.RingGeometry(0, 0.4, 40), m);
      dot.rotation.x = -Math.PI / 2;
      dot.position.set(x, 0.13, z);
      world.add(ring, dot);
      markers.push({ at: lens[idx - 1] / total, m, h: halo(GREEN, 4.5, x, 0.5, z, 0) });
    });
  }

  /* ── Unbewegte Einzelteile zusammenfassen: gleiches Material und gleiche Form = ein Draw-Call ── */
  const groups = new Map();
  for (const m of world.children) {
    if (!m.isMesh || m.isInstancedMesh || (m.geometry !== unitBox && m.geometry !== unitCyl)) continue;
    if (m.material.transparent || notMirrored.includes(m)) continue;
    const id = `${m.geometry.id}-${m.material.id}-${m.castShadow}`;
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id).push(m);
  }
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    const { geometry, material, castShadow } = list[0];
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((m, i) => { m.updateMatrix(); mesh.setMatrixAt(i, m.matrix); });
    mesh.castShadow = mesh.receiveShadow = castShadow;
    world.remove(...list);
    world.add(mesh);
  }

  /* ── Schnee ── Glas, Räume, Decals und Fahrbahnmarkierungen bleiben ausgenommen */
  const snowed = new Set(notMirrored.filter(m => m.isInstancedMesh).map(m => m.material));
  world.traverse(o => {
    if (!o.isMesh) return;
    for (const m of [].concat(o.material)) {
      const key = m.customProgramCacheKey();
      if (snowed.has(m) || !m.isMeshStandardMaterial || m.transparent || key.startsWith('rooms-')) continue;
      snowOn(m, climate, key === 'wet');
      snowed.add(m);
    }
  });
  /* Lampen außer Reichweite überspringen: gleiches Bild, deutlich weniger Rechenarbeit je Bildpunkt */
  const lit = new Set();
  world.traverse(o => { if (o.isMesh) for (const m of [].concat(o.material)) if (m.isMeshStandardMaterial) lit.add(m); });
  lit.forEach(m => {
    const compile = m.onBeforeCompile, key = m.customProgramCacheKey();
    m.onBeforeCompile = (shader, r) => {
      compile.call(m, shader, r);
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>
        #undef RE_Direct
        #define RE_Direct(l, p, n, v, c, m, r) if (l.visible) RE_Direct_Physical(l, p, n, v, c, m, r)`);
    };
    m.customProgramCacheKey = () => `${key}-reichweite`;
  });
  const flakes = snowfall(climate, window.innerWidth < 700 ? 8000 : 14000);
  world.add(flakes);
  /* Regen nur in Bewegung: stehende Striche sähen wie Kratzer aus */
  const drops = rainfall(climate, window.innerWidth < 700 ? 6000 : 11000);
  world.add(drops);
  const showWeather = on => {
    flakes.visible = on && climate.uSnow.value > 0.01;
    drops.visible = on && !reducedMotion && climate.uSnow.value < 0.99;
  };

  /* ── Tageslicht ── Ausgangswerte sind die blaue Stunde, von dort zu Nacht oder Tag */
  const fogDay = new THREE.Color('#aab6c4'), fogNight = new THREE.Color('#151d27'), goldLight = new THREE.Color('#ffb271');
  const dusk = new THREE.Vector3(-34, 40, 34);
  function applySun() {
    const { day, deep, gold, lamps: on, snow } = sun;
    const mix = (a, b, t) => a + (b - a) * t;
    climate.uSnow.value = snow;
    climate.uTone.value = mix(0.5, 0.95, day);
    showWeather(true);
    air.uDay.value = day;
    air.uDeep.value = deep;
    air.uGold.value = gold;
    air.uGrey.value = snow;
    scene.fog.color.set(FOG).lerp(fogNight, deep).lerp(fogDay, day);
    const haze = day * (1 - snow);
    scene.fog.near = mix(55, 95, haze);
    scene.fog.far = mix(210, 300, haze);
    hemi.color.set('#9fb6cc').lerp(new THREE.Color('#dfe9f5'), day);
    hemi.groundColor.set('#1b1f23').lerp(new THREE.Color(snow > 0.5 ? '#8d959d' : '#575c52'), day);
    hemi.intensity = mix(mix(0.85, 0.6, deep), mix(2.1, 1.6, snow), day);
    key.color.set('#bcd0e6').lerp(new THREE.Color('#fff2df'), day).lerp(goldLight, gold * 0.7);
    key.intensity = mix(mix(0.95, 0.6, deep), mix(2.8, 1.2, snow), day);
    key.position.copy(dusk).lerp(tmpSun.set(sun.east * 46, 14 + Math.max(sun.elevation, 0) * 0.75, 30), day);
    renderer.toneMappingExposure = mix(1.3, mix(1.0, 0.92, snow), day);
    lamps.forEach(([l, power]) => { l.intensity = power * mix(0.12, 1, on); });
    halos.forEach(h => { h.material.opacity = h.userData.opacity * on; });
    glows.forEach(([m, opacity]) => { m.opacity = opacity * mix(0.06, 1, on); });
    beam.uniforms.c.value.set(WARM).multiplyScalar(0.085 * on * (1 + snow));
    cityMat.emissiveIntensity = mix(0.75, 0.1, day);
    renderEnv();
    renderer.shadowMap.needsUpdate = true;
  }
  const tmpSun = new THREE.Vector3();
  applySun();

  /* ── Bildausgabe: Kantenglättung, Leuchten heller Flächen, Tonwerte ── */
  const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
  const composer = new THREE.EffectComposer(renderer, target);
  /* Nur der Puffer, in den die Szene gezeichnet wird, braucht Kantenglättung und Tiefe.
     Der andere trägt fertige Bilder; so entfällt fast die Hälfte des Grafikspeichers. */
  composer.renderTarget1.samples = 0;
  composer.renderTarget1.depthBuffer = false;
  composer.addPass(new THREE.RenderPass(scene, camera));
  composer.addPass(new THREE.UnrealBloomPass(new THREE.Vector2(4, 4), 0.22, 0.5, 1));
  composer.addPass(new THREE.OutputPass());
  const grade = new THREE.ShaderPass(gradeShader);
  composer.addPass(grade);

  /* Spiegelbild: gleiche Szene, Kamera unter dem Boden, halbe Auflösung */
  const mirrorTarget = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  mirror.uMirror.value = mirrorTarget.texture;
  const mirrorCamera = new THREE.PerspectiveCamera();
  function renderMirror() {
    mirrorCamera.position.set(camera.position.x, -camera.position.y, camera.position.z);
    mirrorCamera.lookAt(now.t.x, -now.t.y, now.t.z);
    mirrorCamera.updateMatrixWorld();
    mirrorCamera.projectionMatrix.copy(camera.projectionMatrix);
    mirrorCamera.projectionMatrix.elements[9] *= -1;
    mirrorCamera.projectionMatrixInverse.copy(mirrorCamera.projectionMatrix).invert();
    const snowing = flakes.visible, raining = drops.visible;
    flakes.visible = drops.visible = false;
    notMirrored.forEach(m => { m.visible = false; });
    renderer.setRenderTarget(mirrorTarget);
    renderer.clear();
    renderer.render(scene, mirrorCamera);
    renderer.setRenderTarget(null);
    notMirrored.forEach(m => { m.visible = true; });
    flakes.visible = snowing;
    drops.visible = raining;
  }

  /* Rundumbild der fertigen Szene vom Hof aus: Darin spiegeln sich Lack und Felgen */
  let probeTarget = null;
  function reflectCars() {
    showWeather(false);
    parked.forEach(c => { c.visible = false; });
    mirror.uMirrorOn.value = 0;
    const probe = new THREE.PMREMGenerator(renderer);
    probeTarget?.dispose();
    probeTarget = probe.fromScene(scene, 0, 0.3, 400, { size: 256, position: new THREE.Vector3(11, 1.5, 11.5) });
    cars.reflect(probeTarget.texture);
    probe.dispose();
    showWeather(true);
    mirror.uMirrorOn.value = 1;
    parked.forEach(c => { c.visible = true; });
  }
  reflectCars();

  /* ── Zustand ── */
  const from = { p: new THREE.Vector3(), t: new THREE.Vector3() };
  const goal = { p: new THREE.Vector3(), t: new THREE.Vector3() };
  const now = { p: new THREE.Vector3(), t: new THREE.Vector3() };
  const tmp = new THREE.Vector3();
  const pointer = new THREE.Vector2(0.35, -0.12);
  const aim = new THREE.Vector3(6, 2, 0);
  const aimNow = aim.clone();
  const ray = new THREE.Raycaster();
  const wallPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const signalGreen = new THREE.Color(GREEN).multiplyScalar(2), signalRed = new THREE.Color(RED).multiplyScalar(2);
  const markOn = new THREE.Color(GREEN).multiplyScalar(1.5), markOff = new THREE.Color('#9aa6ad');
  let view = { a: 'gelaende', b: 'gelaende', k: 0 };
  let shift = { x: 0, y: 0 };
  let portrait = false;
  let gate = 0, gateNow = 0, tour = 0, tourNow = 0;
  let torchOn = false;
  let running = false, raf = 0, last = 0, first = true;
  let clock = 0, drawn = 0;
  let level = 0, times = [], warmup = 0, slowRuns = 0, fullTime = 0, settled = false;

  const read = (name, out) => {
    const s = STATIONS[name] || STATIONS.gelaende;
    out.p.fromArray(portrait ? s.m : s.p);
    out.t.fromArray((portrait && s.mt) || s.t);
  };

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    portrait = w / h < 0.9;
    /* Sehr große Bildschirme von Anfang an begrenzen, statt später sichtbar herunterzuschalten */
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5, Math.max(1, Math.sqrt(MAX_PIXELS / (w * h)))) * LEVELS[level].scale;
    renderer.setPixelRatio(ratio);
    renderer.setSize(w, h, false);
    composer.setPixelRatio(ratio);
    composer.setSize(w, h);
    mirror.uRes.value.set(canvas.width, canvas.height);
    mirrorTarget.setSize(Math.max(2, canvas.width >> 1), Math.max(2, canvas.height >> 1));
    camera.aspect = w / h;
    camera.fov = portrait ? 42 : 34;
    /* Motiv neben (Desktop) bzw. über (Handy) den Text rücken */
    camera.setViewOffset(w, h, -shift.x * w, -shift.y * h, w, h);
    camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    if (!running) draw(0);
  }

  function draw(dt) {
    read(view.a, from);
    read(view.b, goal);
    const k = ease(clamp(view.k, 0, 1));
    from.p.lerp(goal.p, k);
    from.t.lerp(goal.t, k);
    /* leichter Bogen nach oben, damit die Fahrt nicht durch Wände geht */
    if (view.a !== view.b) from.p.y += Math.sin(k * Math.PI) * 2.6;

    const jump = first || reducedMotion || dt === 0;
    const soft = rate => (jump ? 1 : 1 - Math.exp(-dt * rate));
    now.p.lerp(from.p, soft(3.2));
    now.t.lerp(from.t, soft(3.2));
    camera.position.copy(now.p);
    if (!reducedMotion) {
      camera.position.x += pointer.x * 0.4;
      camera.position.y += pointer.y * 0.2;
    }
    camera.lookAt(now.t);
    camera.updateMatrixWorld();
    trees.forEach(m => { m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z); });

    /* Lichtkegel: Boden oder Gebäudefront, je nachdem was näher ist */
    ray.setFromCamera(pointer, camera);
    const a = ray.ray.intersectPlane(floorPlane, tmp);
    if (a) aim.copy(a);
    const hit = ray.ray.intersectPlane(wallPlane, tmp);
    if (hit && (!a || hit.distanceTo(camera.position) < aim.distanceTo(camera.position))) aim.copy(hit);
    aimNow.lerp(aim, soft(8));
    torch.position.copy(camera.position);
    torch.position.y -= 1;
    torch.target.position.copy(aimNow);
    torch.intensity += ((torchOn ? 260 : 0) - torch.intensity) * soft(5);
    cams.forEach(c => c.lookAt(aimNow));

    gateNow += (gate - gateNow) * soft(3);
    barrier.rotation.z = -gateNow * 1.42;
    const open = gateNow > 0.9;
    signalMat.color.copy(open ? signalGreen : signalRed);
    signalHalo.material.color.set(open ? GREEN : RED);

    if (route) {
      tourNow += (tour - tourNow) * soft(4);
      route.geometry.setDrawRange(0, Math.floor(route.geometry.index.count * tourNow / 6) * 6);
      markers.forEach(m => {
        const done = tourNow >= m.at - 0.004;
        m.m.color.copy(done ? markOn : markOff);
        m.h.material.opacity = done ? 0.45 : 0;
      });
    }
    clock += dt;
    traffic.forEach((c, i) => {
      const t = (clock * 12 + (i ? 40 : 95)) % 420;
      c.position.x = (i ? -1 : 1) * (t - 150);
      c.userData.wheels.forEach(w => { w.spin.rotation.z = -w.side * (t - 150) / c.userData.radius; });
      c.visible = !reducedMotion && t < 300;
    });
    climate.uTime.value = reducedMotion ? 0 : clock;
    beacon.material.opacity = reducedMotion ? 0.5 : 0.18 + 0.6 * Math.pow(0.5 + 0.5 * Math.sin(clock * 2.2), 4);
    grade.uniforms.time.value = clock % 7;

    if (!running || drawn++ % LEVELS[level].mirror === 0) renderMirror();
    composer.render(dt);
    if (first) { first = false; renderer.shadowMap.autoUpdate = false; }
  }

  /* Schwache Grafik: in kleinen Schritten sparen, nie bis zu sichtbaren Pixeln.
     Ausgewertet werden je 60 Bilder ohne die langsamsten 10 % (einzelne Ruckler zählen nicht).
     Gleichmäßige 30 Bilder je Sekunde, etwa im Stromsparmodus, gelten als gut genug. */
  function adapt(ms) {
    if (settled || ++warmup < 90) return;
    times.push(ms);
    if (times.length < 60) return;
    const mean = times.sort((a, b) => a - b).slice(0, 54).reduce((a, b) => a + b) / 54;
    times = [];
    slowRuns = mean > 36 ? slowRuns + 1 : 0;
    if (slowRuns < 2) return;
    slowRuns = 0;
    if (!level) fullTime = mean;
    if (level < LEVELS.length - 1) level++;
    else {
      settled = true;
      /* Sparen half nicht, die Bremse liegt also nicht an der Grafik: zurück zur vollen Qualität */
      if (mean < fullTime * 0.9) return;
      level = 0;
    }
    resize();
  }

  function loop(t) {
    if (!running) return;
    raf = requestAnimationFrame(loop);
    /* 120-Hz-Bildschirme: jedes zweite Bild genügt und hält das Gerät kühl */
    const ms = t - last;
    if (ms < 9.5) return;
    last = t;
    /* vor dem Zeichnen, denn eine neue Größe leert das Bild */
    adapt(ms);
    draw(Math.min(ms / 1000, 0.1));
  }

  /* Grafikspeicher entzogen: solange das Standbild zeigen, danach alles Vorberechnete neu aufbauen */
  canvas.addEventListener('webglcontextlost', () => { canvas.style.visibility = 'hidden'; });
  canvas.addEventListener('webglcontextrestored', () => {
    applySun();
    reflectCars();
    draw(0);
    canvas.style.visibility = '';
  });

  /* Uhr mitlaufen lassen: erst neu rechnen, wenn sich sichtbar etwas geändert hat */
  const timer = setInterval(() => {
    const next = weather();
    if (['day', 'deep', 'gold', 'lamps', 'snow'].every(k => Math.abs(next[k] - sun[k]) < 0.02)) return;
    sun = next;
    applySun();
    reflectCars();
    if (!running) draw(0);
  }, 60000);

  return {
    resize,
    checkpoints: markers.map(m => m.at),
    /* Kamera zwischen zwei Stationen, k = 0…1 */
    setView(a, b = a, k = 0) { view = { a, b, k }; if (!running) draw(0); },
    setShift(x, y) {
      shift = { x, y };
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (w && h) camera.setViewOffset(w, h, -x * w, -y * h, w, h);
      if (!running) draw(0);
    },
    setPointer(x, y) { pointer.set(x, y); torchOn = true; },
    setGate(v) { gate = clamp(v, 0, 1); if (!running) draw(0); },
    setTour(v) { tour = clamp(v, 0, 1); if (!running) draw(0); },
    /* Dauerbetrieb nur ohne „Bewegung reduzieren“, sonst Einzelbilder */
    start() { if (running || reducedMotion) return; running = true; last = performance.now(); warmup = slowRuns = 0; times = []; raf = requestAnimationFrame(loop); },
    stop() { running = false; cancelAnimationFrame(raf); },
    dispose() { this.stop(); clearInterval(timer); envTarget.dispose(); probeTarget.dispose(); mirrorTarget.dispose(); composer.dispose(); renderer.dispose(); }
  };
}
