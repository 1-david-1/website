/* ==========================================================================
   Fahrzeuge für die 3D-Szene.
   Die Karosserie ist eine durchgehende, gewölbte Fläche aus Querschnitten.
   Scheiben, Fugen, Leuchten und Verkleidungen legt der Shader in Metern auf
   diese Fläche, dadurch bleiben sie aus jeder Entfernung scharf.
   x = vorn, y = oben, z = Seite.
   ========================================================================== */
import * as THREE from './vendor/three.min.js?v=6c1bccf4';

/* Umrisse als [x, Wert]: top = Dachlinie, belt = Gürtellinie, half = halbe Breite, low = Unterkante */
const MODELS = {
  kombi: {
    top:  [[-2.37, 0.84], [-2.26, 1.0], [-2.05, 1.18], [-1.78, 1.38], [-1.2, 1.465], [-0.4, 1.49], [0.2, 1.43], [0.62, 1.27], [1.14, 1.0], [1.55, 0.945], [2.05, 0.83], [2.27, 0.73], [2.37, 0.62]],
    belt: [[-2.37, 0.78], [-2.2, 0.93], [-1, 0.95], [1.1, 0.92], [1.6, 0.87], [2.1, 0.77], [2.37, 0.58]],
    half: [[-2.37, 0.6], [-2.27, 0.75], [-2.05, 0.85], [-1.5, 0.91], [0, 0.915], [1.4, 0.905], [1.9, 0.85], [2.2, 0.72], [2.37, 0.5]],
    low:  [[-2.37, 0.42], [-2.2, 0.28], [-1.8, 0.2], [1.8, 0.18], [2.2, 0.21], [2.37, 0.34]],
    axle: [1.42, -1.4], wheel: 0.335, glass: [-1.98, 0.98], pillar: [-0.05, -1.08], door: [0.98, -0.05, -0.98],
    lampY: [0.655, 0.735], tailY: [0.8, 0.9], grille: [0.36, 0.56, 0.42], clad: 0.07, rails: 1
  },
  suv: {
    top:  [[-2.34, 0.95], [-2.26, 1.12], [-2.08, 1.36], [-1.88, 1.56], [-1.3, 1.655], [-0.4, 1.68], [0.2, 1.63], [0.6, 1.47], [1.12, 1.13], [1.6, 1.08], [2.05, 0.98], [2.25, 0.87], [2.34, 0.76]],
    belt: [[-2.34, 0.88], [-2.18, 1.05], [-1, 1.07], [1.1, 1.05], [1.6, 1.0], [2.1, 0.91], [2.34, 0.7]],
    half: [[-2.34, 0.66], [-2.24, 0.8], [-2.02, 0.89], [-1.5, 0.93], [0, 0.93], [1.4, 0.925], [1.9, 0.89], [2.18, 0.78], [2.34, 0.58]],
    low:  [[-2.34, 0.5], [-2.15, 0.36], [-1.8, 0.29], [1.8, 0.28], [2.15, 0.32], [2.34, 0.44]],
    axle: [1.4, -1.38], wheel: 0.375, glass: [-1.95, 0.98], pillar: [-0.05, -1.05], door: [0.96, -0.05, -0.95],
    lampY: [0.79, 0.875], tailY: [0.93, 1.05], grille: [0.5, 0.74, 0.46], clad: 0.12, rails: 1
  },
  transporter: {
    top:  [[-2.96, 2.2], [-2.9, 2.44], [-2.7, 2.52], [0.4, 2.56], [1.0, 2.5], [1.32, 2.3], [2.0, 1.42], [2.2, 1.25], [2.6, 1.13], [2.86, 0.95], [2.96, 0.8]],
    belt: [[-2.96, 1.2], [-2.8, 1.26], [1, 1.24], [2.0, 1.12], [2.6, 0.98], [2.96, 0.72]],
    half: [[-2.96, 0.9], [-2.88, 0.97], [-2.6, 1.0], [1.6, 1.0], [2.3, 0.95], [2.7, 0.82], [2.96, 0.6]],
    low:  [[-2.96, 0.42], [-2.7, 0.34], [2.5, 0.3], [2.8, 0.32], [2.96, 0.42]],
    axle: [1.95, -1.72], wheel: 0.355, glass: [0.62, 1.86], pillar: [9, 9], door: [1.52, 0.5, -0.75],
    lampY: [0.82, 0.97], tailY: [0.95, 1.4], grille: [0.5, 0.72, 0.5], clad: 0.16, rails: 0, box: 1
  }
};

/* Weiche Kurve ohne Überschwingen durch die Stützpunkte */
function curve(points) {
  const n = points.length, d = [], m = [];
  for (let i = 0; i < n - 1; i++) d.push((points[i + 1][1] - points[i][1]) / (points[i + 1][0] - points[i][0]));
  for (let i = 0; i < n; i++) m.push(i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : 2 * d[i - 1] * d[i] / (d[i - 1] + d[i]));
  return x => {
    if (x <= points[0][0]) return points[0][1];
    let i = 0;
    while (i < n - 2 && x > points[i + 1][0]) i++;
    const h = points[i + 1][0] - points[i][0], t = Math.min((x - points[i][0]) / h, 1), t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * points[i][1] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * points[i + 1][1] + (t3 - t2) * h * m[i + 1];
  };
}
const smooth = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

function bodyGeometry(spec) {
  const top = curve(spec.top), belt = curve(spec.belt), half = curve(spec.half), low = curve(spec.low);
  const x0 = spec.top[0][0], x1 = spec.top[spec.top.length - 1][0];
  const NX = 110, LOW = 14, UP = 24;
  const pos = [], uv = [], index = [];
  const rows = NX + 3;
  for (let i = -1; i <= NX + 1; i++) {
    const k = Math.min(Math.max(i / NX, 0), 1);
    /* an Bug und Heck liegen die Schnitte dichter */
    const x = x0 + (x1 - x0) * (k - 0.72 * Math.sin(2 * Math.PI * k) / (2 * Math.PI));
    const yT = top(x), yS = belt(x), yB = low(x), w = half(x);
    const cab = smooth(0.12, 0.42, yT - yS);
    const ring = [[0, yB]];
    for (let j = 0; j <= LOW; j++) {
      const t = j / LOW;
      const scoop = Math.exp(-Math.pow((t - 0.36) / 0.17, 2)) * 0.02 + Math.exp(-Math.pow((t - 0.8) / 0.09, 2)) * 0.007;
      ring.push([w * (1 - 0.09 * Math.pow(1 - t, 3)) - scoop * smooth(2.1, 1.5, Math.abs(x)) - 0.012 * smooth(0.85, 1, t), yB + (yS - yB) * t]);
    }
    const tumble = spec.box ? 0.1 * smooth(0.6, 1.4, x) + 0.045 : 0.27;
    for (let j = 0; j <= UP; j++) {
      const a = j / UP * Math.PI / 2;
      const h = Math.pow(Math.sin(a), 0.42);
      const base = w * (1 - (spec.box ? 0.012 : 0.05) * cab) - 0.012;
      ring.push([base * Math.pow(Math.max(Math.cos(a), 0), 0.42) * (1 - tumble * cab * h), yS + 0.004 + (yT - yS) * h]);
    }
    const end = i < 0 || i > NX;
    const full = [...ring.map(([z, y]) => [z, y]), ...ring.slice(1, -1).reverse().map(([z, y]) => [-z, y])];
    const mid = (yB + yS) / 2;
    full.forEach(([z, y]) => {
      pos.push(x + (end ? Math.sign(i) * 0.012 : 0), end ? mid + (y - mid) * 0.02 : y, end ? z * 0.02 : z);
      uv.push(yT, yS);
    });
  }
  const per = pos.length / 3 / rows;
  for (let i = 0; i < rows - 1; i++) for (let j = 0; j < per; j++) {
    const a = i * per + j, b = i * per + (j + 1) % per, c = a + per, e = b + per;
    index.push(a, c, b, b, c, e);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

const v3 = a => new THREE.Vector3(...a);
function paintMaterial(spec, color, { foil, driving, metallic }) {
  const m = new THREE.MeshPhysicalMaterial({ color, roughness: metallic ? 0.36 : 0.5, metalness: metallic ? 0.55 : 0, clearcoat: 1, clearcoatRoughness: 0.035, emissive: '#ffffff' });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, {
      uAxle: { value: new THREE.Vector4(spec.axle[0], spec.axle[1], spec.wheel, spec.wheel + 0.055) },
      uGlass: { value: new THREE.Vector4(...spec.glass, ...spec.pillar) },
      uDoor: { value: v3(spec.door) },
      uLamp: { value: new THREE.Vector4(...spec.lampY, ...spec.tailY) },
      uGrille: { value: v3(spec.grille) },
      uKind: { value: new THREE.Vector4(spec.clad, spec.box || 0, driving ? 1 : 0, foil ? 1 : 0) },
      uFoil: { value: foil || null }
    });
    s.vertexShader = 'varying vec3 vO; varying vec3 vON; varying vec2 vTop;\n' + s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n vO = position; vON = normal; vTop = uv;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vO; varying vec3 vON; varying vec2 vTop;
        uniform vec4 uAxle, uGlass, uLamp, uKind; uniform vec3 uDoor, uGrille; uniform sampler2D uFoil;
        float cRough, cMetal, cCoat; vec3 cGlow;
        float band(float x, float a, float b){ float e = fwidth(x) + 1e-5; return smoothstep(a - e, a + e, x) * (1. - smoothstep(b - e, b + e, x)); }
        float seam(float x, float at){ return 1. - smoothstep(.0028, .0028 + fwidth(x) * 1.2, abs(x - at)); }
        void part(float k, vec3 c, float r, float m, float coat){ diffuseMix(k, c); cRough = mix(cRough, r, k); cMetal = mix(cMetal, m, k); cCoat = mix(cCoat, coat, k); }`
        .replace('void part(', 'vec3 cBase; void diffuseMix(float k, vec3 c){ cBase = mix(cBase, c, k); }\n        void part('))
      .replace('#include <map_fragment>', `
        cBase = diffuseColor.rgb; cRough = roughness; cMetal = metalness; cCoat = 1.; cGlow = vec3(0.);
        vec3 n0 = normalize(vON);
        float x = vO.x, y = vO.y, az = abs(vO.z), rise = vTop.x - vTop.y, up = (y - vTop.y) / max(rise, .02);
        float arch = min(length(vec2(x - uAxle.x, y - uAxle.z)), length(vec2(x - uAxle.y, y - uAxle.z)));
        if (arch < uAxle.w && az > .4) discard;
        float sideOn = smoothstep(.62, .72, abs(n0.z));
        float below = 1. - step(vTop.y + .01, y);
        float nose = step(uAxle.x + .45, x), tail = step(x, uAxle.y - .45);

        /* Folierung */
        if (uKind.w > .5) {
          vec2 f = vec2((x * sign(vO.z) + 2.4) / 4.8, (y - .36) / .72);
          vec4 t = texture2D(uFoil, f);
          part(t.a * sideOn * below * step(0., f.y) * step(f.y, 1.), t.rgb / max(t.a, .01), .45, 0., .7);
        }
        /* Schweller, Radläufe, Stoßfänger unten */
        vec3 plastic = vec3(.012, .013, .014);
        float sill = 1. - smoothstep(0., .004 + fwidth(y), y - (uAxle.z * .62 + uKind.x));
        float lip = (1. - smoothstep(0., .003 + fwidth(arch), arch - uAxle.w - (uKind.x > .1 ? .05 : .012))) * step(.4, az);
        part(max(sill, lip), plastic, .62, 0., 0.);

        /* Scheiben */
        float open = smoothstep(.2, .3, rise);
        float win = sideOn * open * band(up, uKind.y > .5 ? .06 : .11, uKind.y > .5 ? .62 : .84) * band(x, uGlass.x, uGlass.y);
        float corner = smoothstep(.0, .02, (x - uGlass.x) - max(up - .35, 0.) * .42 * (1. - uKind.y));
        float frame = sideOn * open * band(up, .055, .885) * band(x, uGlass.x - .05, uGlass.y + .06) * (1. - uKind.y);
        part(frame * corner, vec3(.006), .25, 0., .8);
        win *= corner;
        float post = max(band(x, uGlass.z - .045, uGlass.z + .045), band(x, uGlass.w - .04, uGlass.w + .04));
        float cowl = step(uKind.y > .5 ? .24 : .09, rise);
        float front = step(.0, x) * cowl * smoothstep(.1, .14, n0.x) * (1. - smoothstep(.34, .42, abs(n0.z))) * smoothstep(0., .004 + fwidth(y), y - vTop.y - (uKind.y > .5 ? .07 : .085));
        float back = (1. - uKind.y) * step(x, 0.) * cowl * smoothstep(.2, .25, -n0.x) * (1. - smoothstep(.36, .44, abs(n0.z))) * smoothstep(0., .004 + fwidth(y), y - vTop.y - .1);
        float pane = clamp(win * (1. - post) + front + back, 0., 1.);
        /* Innenraum schimmert ganz schwach durch */
        vec3 cabin = mix(vec3(.004, .005, .006), vec3(.022, .021, .020), smoothstep(.75, .25, up) * (.6 + .4 * sin(x * 7.)));
        part(pane, cabin, .03, 0., 1.);

        /* Fugen, Türgriffe */
        float door = sideOn * below * step(uAxle.z * .62 + uKind.x, y);
        float bend = (.55 - y) * .10;
        float gap = door * max(max(seam(x + bend * .5, uDoor.x), seam(x, uDoor.y)), seam(x - smoothstep(.75, .3, y) * .42, uDoor.z));
        float hood = nose * 0. + step(uGlass.y + .1, x) * step(.75, n0.y) * max(seam(az, .66), seam(x, uAxle.x + .72));
        float hatch = tail * step(.35, -n0.x) * (uKind.y > .5 ? seam(vO.z, 0.) : seam(y, uLamp.z - .16));
        cBase *= 1. - .88 * max(max(gap, hood * .8), hatch);
        cCoat *= 1. - max(max(gap, hood), hatch);
        float grip = sideOn * band(y, vTop.y - .125, vTop.y - .098) * max(band(x, uDoor.y + .07, uDoor.y + .25), band(x, uDoor.z + .07, uDoor.z + .25));
        part(grip, cBase * .35, .3, .4, 1.);

        /* Front: Grill, Einlass, Scheinwerfer */
        float fwd = step(.25, n0.x) * nose;
        float g1 = fwd * band(y, uGrille.x, uGrille.y) * (1. - smoothstep(uGrille.z - .01, uGrille.z, az + (y - uGrille.x) * -.12));
        part(g1, mix(vec3(.004), vec3(.05), smoothstep(.55, .8, abs(fract(y * 26.) - .5) * 2.)), .35, .3, .3);
        part(g1 * band(y, uGrille.y - .012, uGrille.y), vec3(.55), .18, 1., 0.);
        float g2 = fwd * band(y, uGrille.x - .13, uGrille.x - .045) * (1. - smoothstep(.6, .62, az));
        part(g2, vec3(.006), .5, 0., 0.);
        float lampZ = az + (y - uLamp.x) * -.5;
        float lens = nose * step(.12, n0.x) * band(y, uLamp.x, uLamp.y) * smoothstep(.40, .41, lampZ);
        part(lens, vec3(.03, .034, .038), .06, .6, 1.);
        float led = lens * max(band(y, uLamp.y - .02, uLamp.y - .006), band(y, uLamp.x + .012, uLamp.y - .03) * band(fract(az * 9.), .25, .75) * step(az, .72));
        cGlow += led * vec3(1., .95, .86) * mix(.55, 5.5, uKind.z);

        /* Stoßfänger hinten: schwarzer Einsatz, Rückstrahler, Auspuffblende */
        float bumper = tail * step(.2, -n0.x) * (1. - smoothstep(0., .004 + fwidth(y), y - uAxle.z * 1.32));
        part(bumper, plastic, .55, 0., 0.);
        part(tail * step(.2, -n0.x) * band(y, uAxle.z * 1.42, uAxle.z * 1.42 + .035) * band(az, .56, .78), vec3(.22, .01, .01), .15, 0., 1.);
        /* Heck: Leuchten als Band oder stehend */
        float rear = tail * step(uKind.y > .5 ? .05 : .12, -n0.x);
        float red = rear * band(y, uLamp.z, uLamp.w) * smoothstep(uKind.y > .5 ? .80 : .44, uKind.y > .5 ? .81 : .45, az);
        part(red, vec3(.16, .006, .006), .08, 0., 1.);
        float strip = rear * (1. - uKind.y) * band(y, uLamp.w - .034, uLamp.w - .016);
        part(strip, vec3(.2, .008, .008), .1, 0., 1.);
        cGlow += (strip + red * (.25 + .75 * band(y, uLamp.z + .02, uLamp.z + .04))) * vec3(1., .055, .035) * mix(.34, 1.9, uKind.z);
        diffuseColor.rgb = cBase;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = cRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = cMetal;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = cGlow;')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n material.clearcoat *= cCoat;')
      /* Lampen spiegeln sich als Glanzpunkt, ohne zu blenden */
      .replace('#include <opaque_fragment>', 'outgoingLight = min(outgoingLight, max(vec3(1.15), cGlow * 1.2));\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'lack';
  return m;
}

/* Räder: Reifen mit Flanke, Felge mit fünf Doppelspeichen, Bremsscheibe */
function wheelParts() {
  const tyre = new THREE.LatheGeometry([[0.68, -0.32], [0.80, -0.36], [0.93, -0.34], [0.985, -0.27], [1, -0.18], [1, 0.18], [0.985, 0.27], [0.93, 0.34], [0.80, 0.36], [0.68, 0.32]].map(p => new THREE.Vector2(...p)), 48);
  tyre.rotateX(Math.PI / 2);
  const face = new THREE.Shape();
  face.absarc(0, 0, 0.72, 0, Math.PI * 2);
  const hole = (from, to, inner, outer) => {
    const h = new THREE.Shape();
    const at = (a, r) => [Math.cos(a) * r, Math.sin(a) * r];
    h.moveTo(...at(from + 0.05, inner));
    h.lineTo(...at(from, outer));
    for (let i = 1; i <= 6; i++) h.lineTo(...at(from + (to - from) * i / 6, outer));
    h.lineTo(...at(to - 0.05, inner));
    face.holes.push(h);
  };
  for (let i = 0; i < 5; i++) {
    const a = i * Math.PI * 2 / 5;
    hole(a + 0.2, a + Math.PI * 0.4 - 0.2, 0.26, 0.655);
    hole(a - 0.09, a + 0.09, 0.36, 0.655);
  }
  const rim = new THREE.ExtrudeGeometry(face, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.014, bevelSegments: 2, curveSegments: 40 });
  rim.translate(0, 0, 0.2);
  const barrel = new THREE.CylinderGeometry(0.7, 0.7, 0.55, 36, 1, true);
  barrel.rotateX(Math.PI / 2);
  const disc = new THREE.CylinderGeometry(0.46, 0.46, 0.05, 32);
  disc.rotateX(Math.PI / 2);
  const hub = new THREE.CylinderGeometry(0.7, 0.7, 0.04, 32);
  hub.rotateX(Math.PI / 2);
  return { tyre, rim, barrel, disc, hub };
}

export function carFactory({ font, plate = 'IE S 34' }) {
  const mat = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const rubber = mat('#0b0c0d', 0.82), alloy = mat('#a9aeb2', 0.28, 0.9), dark = mat('#050607', 0.9), steel = mat('#6d7276', 0.4, 0.85);
  const inner = mat('#121416', 0.7, 0.3, { side: THREE.DoubleSide });
  const parts = wheelParts();
  const canvas = document.createElement('canvas');
  canvas.width = 520; canvas.height = 112;
  const g = canvas.getContext('2d');
  g.fillStyle = '#e9e9e4'; g.fillRect(0, 0, 520, 112);
  g.fillStyle = '#1b3f94'; g.fillRect(0, 0, 46, 112);
  g.strokeStyle = '#15181a'; g.lineWidth = 5; g.strokeRect(3, 3, 514, 106);
  g.fillStyle = '#15181a'; g.font = `700 82px ${font}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(plate, 284, 60);
  const plateMap = new THREE.CanvasTexture(canvas);
  plateMap.colorSpace = THREE.SRGBColorSpace;
  plateMap.anisotropy = 8;
  const plateMat = mat('#ffffff', 0.5, 0, { map: plateMap });
  const bodies = {}, reflecting = [alloy, steel];
  const unit = new THREE.BoxGeometry(1, 1, 1), ball = new THREE.SphereGeometry(1, 20, 14);

  /* Liefert eine Gruppe mit wheels (drehbar) und den Maßen für Schatten und Licht */
  function build(kind, color, { foil = null, driving = false, metallic = true, steer = 0 } = {}) {
    const spec = MODELS[kind];
    const group = new THREE.Group();
    const add = (geo, material, x, y, z, sx = 1, sy = sx, sz = sx, parent = group, shadow = true) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      m.castShadow = m.receiveShadow = shadow;
      parent.add(m);
      return m;
    };
    const paint = paintMaterial(spec, color, { foil, driving, metallic });
    reflecting.push(paint);
    add(bodies[kind] ||= bodyGeometry(spec), paint, 0, 0, 0);
    const x0 = spec.top[0][0], x1 = spec.top[spec.top.length - 1][0];
    const belt = curve(spec.belt), half = curve(spec.half), top = curve(spec.top);
    add(unit, dark, 0, spec.wheel + 0.13, 0, x1 - x0 - 0.7, 0.42, 1.12, group, false);

    /* Außenspiegel */
    const trim = mat(color, 0.3, metallic ? 0.5 : 0);
    reflecting.push(trim);
    const mx = spec.box ? 1.5 : 0.8, my = belt(mx) + (spec.box ? 0.22 : 0.1), mz = half(mx) + 0.07;
    for (const s of [1, -1]) {
      add(ball, trim, mx, my, mz * s, 0.075, spec.box ? 0.17 : 0.075, 0.115);
      add(unit, rubber, mx, my - 0.05, (mz - 0.09) * s, 0.05, 0.03, 0.16, group, false);
      if (spec.rails) for (const [x, y] of [[-0.72, 0.004]]) {
        const rail = add(unit, rubber, x, top(x) - 0.035 + y, 0.575 * s, 1.3, 0.025, 0.028, group, false);
        rail.rotation.z = Math.atan2(top(-0.1) - top(-1.34), 1.24);
      }
    }
    /* Kennzeichen */
    const front = add(unit, plateMat, x1 + 0.018, spec.grille[0] - 0.03, 0, 0.52, 0.112, 0.012, group, false);
    front.rotation.y = Math.PI / 2;
    const rear = add(unit, plateMat, x0 - 0.016, spec.box ? 0.62 : spec.tailY[0] - 0.12, 0, 0.52, 0.112, 0.012, group, false);
    rear.rotation.y = -Math.PI / 2;

    /* Bodenkontakt: dunkler Fleck unter jedem Reifen */
    const wheels = [];
    const R = spec.wheel;
    spec.axle.forEach((x, i) => {
      for (const s of [1, -1]) {
        const w = new THREE.Group();
        w.position.set(x, R, (half(x) - 0.165) * s);
        w.rotation.y = (s < 0 ? Math.PI : 0) + (i ? 0 : steer);
        group.add(w);
        const spin = new THREE.Group();
        w.add(spin);
        add(parts.tyre, rubber, 0, 0, 0, R, R, R, spin);
        add(parts.rim, alloy, 0, 0, 0, R, R, R, spin, false);
        add(parts.barrel, inner, 0, 0, 0, R, R, R, spin, false);
        add(parts.disc, steel, 0, 0, 0.02, R, R, R, w, false);
        add(parts.hub, dark, 0, 0, -0.06, R, R, R, w, false);
        wheels.push({ spin, side: s });
      }
    });
    group.userData = { wheels, radius: R, length: x1 - x0, front: x1, rear: x0, lampY: (spec.lampY[0] + spec.lampY[1]) / 2 };
    return group;
  }
  /* Lack und Felgen spiegeln die fertige Szene statt nur den Himmel */
  const reflect = envMap => reflecting.forEach(m => { m.envMap = envMap; m.envMapIntensity = 1.25; m.needsUpdate = true; });
  return { build, reflect };
}
