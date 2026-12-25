/* Wetter und Tageslicht der 3D-Szene nach deutscher Zeit.
   weather()     Jahreszeit und Sonnenstand als Zahlen von 0 bis 1
   snowOn()      legt Schnee auf alles, was nach oben zeigt
   snowfall()    fallende Flocken

   Zum Ausprobieren in der Adresszeile:
     ?zeit=13:00        Uhrzeit (deutsche Zeit)
     ?datum=07-15       Monat-Tag
     ?wetter=schnee     oder ?wetter=regen                                    */
import * as THREE from './vendor/three.min.js?v=6c1bccf4';

const clamp = v => Math.min(Math.max(v, 0), 1);
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const RAD = Math.PI / 180;
/* Mitte Deutschlands */
const LAT = 51 * RAD, LON = 10;

const berlin = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' });
const parts = date => Object.fromEntries(berlin.formatToParts(date).map(p => [p.type, Number(p.value)]));

/* Zeitpunkt, an dem in Deutschland das gewünschte Datum bzw. die Uhrzeit gilt */
function momentFor(query) {
  const now = new Date();
  const day = /^(\d\d)-(\d\d)$/.exec(query.get('datum') || '');
  const time = /^(\d{1,2}):(\d\d)$/.exec(query.get('zeit') || '');
  if (!day && !time) return now;
  const p = parts(now);
  const wanted = Date.UTC(p.year, day ? day[1] - 1 : p.month - 1, day ? Number(day[2]) : p.day, time ? Number(time[1]) : p.hour, time ? Number(time[2]) : p.minute);
  const q = parts(new Date(wanted));
  const offset = Date.UTC(q.year, q.month - 1, q.day, q.hour, q.minute) - wanted;
  return new Date(wanted - offset);
}

/* Schneemenge nach Kalender: ab Ende November, voll bis Mitte Februar, bis 20. März getaut */
function snowAmount(month, day) {
  const d = (month - 1) * 30.4 + day;
  if (d < 180) return 1 - smooth(46, 80, d);
  return smooth(324, 344, d);
}

export function weather(search = window.location.search) {
  const query = new URLSearchParams(search);
  const date = momentFor(query);
  const p = parts(date);

  const n = (date - Date.UTC(date.getUTCFullYear(), 0, 0)) / 864e5;
  const decl = -23.44 * RAD * Math.cos(2 * Math.PI / 365 * (n + 10));
  const hour = (date.getUTCHours() + date.getUTCMinutes() / 60 + LON / 15 - 12) * 15 * RAD;
  const elevation = Math.asin(Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(hour)) / RAD;

  const forced = query.get('wetter');
  return {
    snow: forced === 'schnee' ? 1 : forced === 'regen' ? 0 : snowAmount(p.month, p.day),
    elevation,
    east: -Math.sin(hour),
    day: smooth(-6, 12, elevation),           /* 0 = blaue Stunde oder Nacht, 1 = heller Tag */
    deep: 1 - smooth(-14, -6, elevation),     /* 1 = tiefe Nacht */
    gold: Math.exp(-(((elevation - 2) / 5) ** 2)), /* Morgen- und Abendrot */
    lamps: 1 - smooth(-1, 8, elevation)       /* Außenbeleuchtung an */
  };
}

/* ── Liegender Schnee ── */
const NOISE = `
  float sh(vec2 p){ p = fract(p * vec2(233.34, 851.73)); p += dot(p, p + 23.45); return fract(p.x * p.y); }
  float sn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(sh(i), sh(i+vec2(1,0)), f.x), mix(sh(i+vec2(0,1)), sh(i+vec2(1,1)), f.x), f.y); }`;

/* Überdachte Bereiche (Leitstelle samt Eingang, Pforte) bleiben frei */
const ROOFED = `
  float roofed(vec3 p){
    float a = step(-11.6, p.x) * step(p.x, -1.6) * step(-2.6, p.z) * step(p.z, 2.0) * step(p.y, 6.4);
    float b = step(3.7, p.x) * step(p.x, 9.6) * step(13.2, p.z) * step(p.z, 18.6) * step(p.y, 3.05);
    return max(a, b);
  }`;

/* Liegenbleiben: überall flächig */
const COVER_ALL = `
  float patchy = sn(vSnowP.xz * .55) * .65 + sn(vSnowP.xz * 2.6) * .35;
  snowCover = smoothstep(.55, .86, normalize(vSnowN).y) * smoothstep(.0, .3, uSnow * 1.25 - patchy * .55);`;

/* Befahrene Flächen: Matsch mit freien Fahrspuren, Pfützen bleiben offen und spiegeln weiter */
const COVER_PAVED = `
  float patchy = sn(vSnowP.xz * .32) * .6 + sn(vSnowP.xz * 1.9) * .28 + sn(vSnowP.xz * 8.) * .12;
  float lane = min(abs(abs(vSnowP.z - 29.3) - .85), abs(abs(vSnowP.z - 33.5) - .85));
  float tracks = mix(1., smoothstep(.2, .75, lane + (sn(vSnowP.xz * 1.3) - .5) * .35), step(26.6, vSnowP.z));
  float drive = mix(1., smoothstep(.2, .7, abs(abs(vSnowP.x) - .85)), step(abs(vSnowP.x), 2.4) * step(2., vSnowP.z) * step(vSnowP.z, 27.));
  snowCover = smoothstep(.36, .66, patchy + (uSnow - 1.) * .6 + .06) * tracks * drive * uSnow * (1. - puddle * .9);`;

export function snowOn(material, uniforms, paved = false) {
  const compile = material.onBeforeCompile;
  const key = material.customProgramCacheKey();
  material.onBeforeCompile = (shader, renderer) => {
    compile.call(material, shader, renderer);
    shader.uniforms.uSnow = uniforms.uSnow;
    shader.vertexShader = 'varying vec3 vSnowP; varying vec3 vSnowN;\n' + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
      vec4 snowPos = vec4(transformed, 1.); vec3 snowNormal = objectNormal;
      #ifdef USE_INSTANCING
        snowPos = instanceMatrix * snowPos; snowNormal = mat3(instanceMatrix) * snowNormal;
      #endif
      vSnowP = (modelMatrix * snowPos).xyz; vSnowN = normalize(mat3(modelMatrix) * snowNormal);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uSnow; varying vec3 vSnowP; varying vec3 vSnowN; float snowCover;' + NOISE + ROOFED)
      .replace('#include <lights_physical_fragment>', `
        ${paved ? COVER_PAVED : COVER_ALL}
        snowCover *= 1. - roofed(vSnowP);
        vec3 snowColor = vec3(.62, .68, .76) * (.9 + .13 * sn(vSnowP.xz * 6.) + .07 * sn(vSnowP.xz * .4));
        diffuseColor.rgb = mix(diffuseColor.rgb, snowColor, snowCover);
        roughnessFactor = mix(roughnessFactor, .82, snowCover);
        metalnessFactor *= 1. - snowCover;
        #include <lights_physical_fragment>`)
      .replace('* uWet * uMirrorOn);', '* uWet * uMirrorOn * (1. - snowCover));');
  };
  material.customProgramCacheKey = () => `${key}-snow${paved ? '-paved' : ''}`;
}

/* Je Teilchen ein Viereck mit gleichem Mittelpunkt; die Form entsteht erst im Shader */
function particles(count) {
  const pos = [], seeds = [], corners = [], index = [];
  for (let i = 0; i < count; i++) {
    const x = (Math.random() - 0.5) * 150, y = Math.random() * 40, z = -55 + Math.random() * 130, seed = Math.random();
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); seeds.push(seed); corners.push(u, v); }
    index.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('seed', new THREE.Float32BufferAttribute(seeds, 1));
  geo.setAttribute('corner', new THREE.Float32BufferAttribute(corners, 2));
  geo.setIndex(index);
  return geo;
}

/* ── Fallende Flocken: zeigen immer zur Kamera ── */
export function snowfall(uniforms, count = 14000) {
  const geo = particles(count);
  const flakes = new THREE.Mesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false,
    uniforms: { uTime: uniforms.uTime, uSnow: uniforms.uSnow, uTone: uniforms.uTone },
    vertexShader: `
      attribute float seed; attribute vec2 corner; uniform float uTime, uSnow; varying float a; varying vec2 c;
      ${ROOFED}
      void main(){
        vec3 p = position;
        p.y = mod(p.y - uTime * (.9 + seed * .9), 40.);
        p.x += sin(uTime * (.4 + seed * .5) + seed * 40.) * .7 + uTime * .25;
        p.x = mod(p.x + 75., 150.) - 75.;
        p.z += cos(uTime * (.3 + seed * .4) + seed * 23.) * .6;
        vec4 v = modelViewMatrix * vec4(p, 1.);
        v.xy += corner * (.03 + seed * seed * .05);
        c = corner;
        a = step(fract(seed * 17.), uSnow) * (1. - roofed(p)) * smoothstep(9., 26., -v.z) * (.45 + .5 * fract(seed * 7.));
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: `
      uniform float uTone; varying float a; varying vec2 c;
      void main(){ gl_FragColor = vec4(vec3(uTone), a * (1. - smoothstep(.35, 1., length(c)))); }`
  }));
  flakes.frustumCulled = false;
  return flakes;
}

/* ── Regentropfen: kurze, leicht schräge Striche. Ihre Menge ist das Gegenstück zum Schnee ── */
export function rainfall(uniforms, count = 11000) {
  const drops = new THREE.Mesh(particles(count), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide,
    uniforms: { uTime: uniforms.uTime, uSnow: uniforms.uSnow, uTone: uniforms.uTone },
    vertexShader: `
      attribute float seed; attribute vec2 corner; uniform float uTime, uSnow; varying float a; varying vec2 c;
      ${ROOFED}
      void main(){
        vec3 p = position;
        float fall = uTime * (17. + seed * 7.);
        p.y = mod(p.y - fall, 40.);
        p.x = mod(p.x + fall * .12 + 75., 150.) - 75.;
        vec3 toEye = cameraPosition - p;
        float far = length(toEye);
        a = step(fract(seed * 17.), 1. - uSnow) * (1. - roofed(p)) * smoothstep(6., 18., far) * (.20 + .28 * fract(seed * 7.));
        vec3 side = normalize(cross(vec3(0., 1., 0.), toEye));
        p += side * corner.x * .016 + vec3(-.12, 1., 0.) * corner.y * (.28 + seed * .25);
        c = corner;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
      }`,
    fragmentShader: `
      uniform float uTone; varying float a; varying vec2 c;
      void main(){ gl_FragColor = vec4(vec3(.72, .80, .92) * uTone, a * (1. - abs(c.x)) * (1. - c.y * c.y)); }`
  }));
  drops.frustumCulled = false;
  return drops;
}
