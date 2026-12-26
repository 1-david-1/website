/* Besondere Oberflächen der 3D-Szene:
   roomsMaterial   Räume mit echter Tiefe hinter einer ebenen Glasfläche (Interior Mapping)
   wetMaterial     nasser Belag mit Pfützen, spiegelt das gerenderte Spiegelbild
   beamMaterial    Lichtkegel in feuchter Luft
   gradeShader     Abschluss: Vignette, feines Korn, Tonung */
import * as THREE from './vendor/three.min.js?v=bdb3ed59';

const NOISE = `
  float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
    return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
  float fbm(vec2 p){ return .5*vnoise(p) + .27*vnoise(p*2.1+3.7) + .15*vnoise(p*4.3+9.1) + .08*vnoise(p*9.+1.3); }`;

const RECT = `
  float rect(vec2 p, vec2 a, vec2 b){ vec2 w = min(fwidth(p), vec2(.3)) * .75 + .004;
    vec2 s = smoothstep(a-w, a+w, p) * (1. - smoothstep(b-w, b+w, p)); return s.x * s.y; }`;

/* Gemeinsamer Teil: Sehstrahl trifft Boden, Decke oder Wand des Raums hinter dem Glas */
const TRACE = `
  uniform vec4 uRoom;   /* halbe Breite, halbe Höhe, Raumbreite, Raumhöhe */
  uniform vec4 uOpt;    /* Raumtiefe, Startwert, Anteil beleuchtet, Überstand */
  uniform vec2 uLobby;  /* von/bis Raumnummer im Erdgeschoss, immer beleuchtet */
  varying vec3 vRoomP; varying vec3 vRoomD;
  vec3 ro, rd, q; vec2 cell; vec3 tt; float tm;
  void trace(){
    vec2 p = vRoomP.xy + uRoom.xy;
    cell = floor(p / uRoom.zw);
    ro = vec3(p - cell * uRoom.zw, 0.);
    rd = normalize(vRoomD);
    rd.x = abs(rd.x) < 1e-4 ? 1e-4 : rd.x; rd.y = abs(rd.y) < 1e-4 ? 1e-4 : rd.y; rd.z = min(rd.z, -1e-3);
    vec2 lo = vec2(-uOpt.w, 0.), hi = uRoom.zw + vec2(uOpt.w, uOpt.w * .7);
    tt = vec3(((rd.x > 0. ? hi.x : lo.x) - ro.x) / rd.x, ((rd.y > 0. ? hi.y : lo.y) - ro.y) / rd.y, -uOpt.x / rd.z);
    tm = min(tt.x, min(tt.y, tt.z));
    q = ro + rd * tm;
  }`;

const OFFICE = `
  float desk(vec2 p, float h){
    float x = .15 + h * .35;
    float m = rect(p, vec2(x, .70), vec2(x + 1.6, .75));
    m = max(m, rect(p, vec2(x + .05, 0.), vec2(x + .1, .72)));
    m = max(m, rect(p, vec2(x + 1.5, 0.), vec2(x + 1.55, .72)));
    m = max(m, rect(p, vec2(x + .35, .86), vec2(x + .92, 1.2)));
    m = max(m, rect(p, vec2(x + .6, .74), vec2(x + .66, .9)));
    vec2 c = p - vec2(x + 1.12, .78);
    float d = length(max(abs(c) - vec2(.15, .26), 0.)) - .09;
    return max(m, 1. - smoothstep(-.01, .02 + fwidth(p.x), d));
  }
  float plant(vec2 p, float h){
    vec2 c = p - vec2(uRoom.z - .42, 1.05);
    float a = atan(c.y, c.x), r = length(c * vec2(1.5, .95));
    float leaf = r - (.40 + .09 * sin(a * 7. + h * 20.) + .10 * sin(a * 23. + r * 14.) + .06 * sin(a * 41.));
    return max((1. - smoothstep(0., .05, leaf)) * (.72 + .28 * step(.35, vnoise(c * 26.))), rect(p, vec2(uRoom.z - .56, 0.), vec2(uRoom.z - .28, .5)));
  }
  vec3 roomLight(){
    trace();
    float s = uOpt.y, D = uOpt.x;
    float r1 = h21(cell + s), r2 = h21(cell * 2.7 + s * 1.7), r3 = h21(cell * 1.3 + s + 4.);
    bool lobby = cell.y < .5 && cell.x >= uLobby.x && cell.x <= uLobby.y;
    bool lit = lobby || h21(cell * 3.3 + s) < uOpt.z;
    vec3 tint = mix(vec3(1., .72, .46), vec3(.84, .90, .94), step(.66, r2) * (lobby ? 0. : 1.));
    vec3 c;
    if (tm == tt.y) {
      if (rd.y > 0.) {
        float l = rect(vec2(mod(q.x, 1.62), mod(-q.z, 1.5)), vec2(.74, .15), vec2(.86, 1.35));
        c = vec3(.34) + (lit ? 2.6 : 0.) * l;
      } else c = vec3(.10, .092, .085) * (1. + .5 * rect(vec2(q.x, -q.z), vec2(.6, .8), vec2(uRoom.z - .6, D - 1.)));
    } else if (tm == tt.z) {
      c = mix(vec3(.60, .59, .57), vec3(.34, .40, .39), step(.6, r1)) * mix(.55, 1., q.y / uRoom.w);
      if (lobby) { c = vec3(.50, .36, .24) * (.72 + .28 * step(.5, fract(q.x * 9.))) * mix(.6, 1.1, q.y / uRoom.w); }
      else if (r3 < .45) {
        float shelf = rect(q.xy, vec2(.3 + r2, 0.), vec2(2.1 + r2 * 2., 2.1));
        float row = floor(q.y / .42);
        vec3 book = mix(vec3(.12, .13, .15), vec3(.55, .48, .40), h21(vec2(floor(q.x * 14.), row) + s)) * step(.12, fract(q.y / .42));
        c = mix(c, book, shelf);
      } else if (r3 < .75) {
        c = mix(c, vec3(.13, .15, .17), rect(q.xy, vec2(1.2, 1.05), vec2(3.4, 2.12)));
        c = mix(c, mix(vec3(.20, .34, .32), vec3(.44, .47, .50), step(.5, fract(r1 * 5.))), rect(q.xy, vec2(1.26, 1.11), vec2(3.34, 2.06)));
      } else c = mix(c, vec3(.16, .15, .14), rect(q.xy, vec2(.9 + r2 * 2., 0.), vec2(1.8 + r2 * 2., 2.15)));
    } else c = vec3(.46) * mix(.5, 1., q.y / uRoom.w) * (1. - .25 * smoothstep(.0, D, -q.z));
    /* Ecken werden dunkler */
    vec3 e = min(q - vec3(0., 0., -D), vec3(uRoom.zw, 0.) - q + vec3(0., 0., .6));
    c *= .62 + .38 * smoothstep(0., .5, tm == tt.y ? min(e.x, e.z) : tm == tt.z ? min(e.x, e.y) : min(e.y, e.z));
    /* Möbel als zwei Ebenen im Raum, dadurch verschieben sie sich beim Vorbeifahren */
    for (int i = 0; i < 2; i++) {
      float z = i == 0 ? -3.1 : -1.25;
      float tz = z / rd.z;
      if (tz < tm && !lobby) {
        vec2 f = (ro + rd * tz).xy;
        /* zwei Arbeitsplätze je Raum, nicht jeder ist besetzt */
        float n = floor(f.x / 2.42), hn = h21(vec2(n, float(i)) + cell * 5.1 + s);
        vec2 g = vec2(mod(f.x, 2.42), f.y);
        if (hn > .5) g.x = 2.42 - g.x;
        if (hn > .22 && hn < .95) c = mix(c, vec3(.075, .070, .066) * (1. + .5 * f.y), desk(g, fract(hn * 7.)));
        if (i == 1 && r3 > .55) c = mix(c, vec3(.05, .085, .05), plant(f, r1));
      }
    }
    /* Rollos auf unterschiedlicher Höhe */
    float drop = r1 > .72 ? .35 + r2 * 1.3 : 0.;
    if (drop > 0. && !lobby) c = mix(c, vec3(.50, .47, .43) * (.8 + .2 * step(.1, fract(ro.y * 12.))), .93 * step(uRoom.w - drop, ro.y));
    return c * (lit ? tint * mix(.60, .82, r1) : vec3(.024, .034, .044));
  }`;

const WAREHOUSE = `
  vec3 roomLight(){
    trace();
    float D = uOpt.x; vec3 c;
    if (tm == tt.y) {
      if (rd.y > 0.) c = vec3(.20) + 3. * rect(vec2(q.x, fract(-q.z / 2.6)), vec2(.7, .35), vec2(uRoom.z - .7, .47));
      else { c = vec3(.40, .37, .33); c *= 1. - .35 * rect(vec2(q.x, -q.z), vec2(-2., 1.), vec2(.1, D)) - .35 * rect(vec2(q.x, -q.z), vec2(uRoom.z - .1, 1.), vec2(9., D));
        c = mix(c, vec3(.75, .58, .12), rect(vec2(q.x, -q.z), vec2(.32, .4), vec2(.42, D)) + rect(vec2(q.x, -q.z), vec2(uRoom.z - .42, .4), vec2(uRoom.z - .32, D))); }
    } else if (tm == tt.z) {
      c = vec3(.66, .62, .55) * mix(.7, 1.05, q.y / 4.);
      c = mix(c, vec3(.20, .23, .25), rect(q.xy, vec2(1., 0.), vec2(2.6, 2.6)));
      c = mix(c, vec3(.1, .75, .4) * 1.6, rect(q.xy, vec2(1.55, 2.8), vec2(2.05, 3.)));
    } else {
      /* Hochregale links und rechts der Gasse */
      vec2 p = vec2(-q.z, q.y); vec2 g = p / vec2(1.45, 1.35); vec2 id = floor(g), f = fract(g) * vec2(1.45, 1.35);
      float r = h21(id + (rd.x > 0. ? 7. : 1.));
      c = vec3(.10, .095, .09);
      vec3 carton = mix(vec3(.52, .37, .22), vec3(.62, .60, .55), step(.7, r)) * (.75 + .3 * h21(id * 3.1));
      c = mix(c, carton, rect(f, vec2(.14, .16), vec2(1.3, .55 + r * .6)) * step(.12, r));
      c *= .7 + .3 * step(.03, abs(f.x - .72));
      c = mix(c, vec3(.62, .26, .06), rect(f, vec2(0., .04), vec2(1.45, .15)));
      c = mix(c, vec3(.10, .17, .28), rect(f, vec2(0., 0.), vec2(.09, 1.35)));
    }
    return c * vec3(1.12, .96, .76) * mix(1.15, .8, clamp(-q.z / D, 0., 1.));
  }`;

export function roomsMaterial({ kind = 'office', width, height, cols = 1, rows = 1, depth = 4.6, seed = 1, share = 0.4, spill = 0, lobby = [-1, -1] }) {
  const m = new THREE.MeshStandardMaterial({ color: '#080b0e', roughness: 0.045, metalness: 0.3, emissive: '#ffffff' });
  m.onBeforeCompile = shader => {
    shader.uniforms.uRoom = { value: new THREE.Vector4(width / 2, height / 2, width / cols, height / rows) };
    shader.uniforms.uOpt = { value: new THREE.Vector4(depth, seed, share, spill) };
    shader.uniforms.uLobby = { value: new THREE.Vector2(...lobby) };
    shader.vertexShader = 'varying vec3 vRoomP; varying vec3 vRoomD;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vRoomP = position; vRoomD = position - (inverse(modelMatrix) * vec4(cameraPosition, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + NOISE + RECT + TRACE + (kind === 'office' ? OFFICE : WAREHOUSE))
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = roomLight();');
  };
  m.customProgramCacheKey = () => `rooms-${kind}`;
  return m;
}

/* mirror: gemeinsame Uniforms { uMirror, uRes, uMirrorOn } */
export function wetMaterial(params, mirror, wet = 1) {
  const m = new THREE.MeshStandardMaterial(params);
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, mirror, { uWet: { value: wet } });
    shader.vertexShader = 'varying vec3 vGround;\n' + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vGround = (modelMatrix * vec4(position, 1.)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uMirror; uniform vec2 uRes; uniform float uMirrorOn, uWet;
        varying vec3 vGround; float puddle;` + NOISE)
      .replace('#include <map_fragment>', `#include <map_fragment>
        puddle = smoothstep(.505, .60, fbm(vGround.xz * vec2(.13, .17) + 2.3) + .10 * (vnoise(vGround.xz * 1.7) - .5)) * uWet;
        diffuseColor.rgb *= mix(1. - .28 * uWet, .34, puddle);`)
      .replace('#include <opaque_fragment>', `
        vec3 eye = cameraPosition - vGround;
        float far = length(eye);
        float fres = .035 + .965 * pow(1. - clamp(eye.y / far, 0., 1.), 4.);
        vec2 suv = gl_FragCoord.xy / uRes; suv.y = 1. - suv.y;
        vec2 grain = vec2(vnoise(vGround.xz * 9.), vnoise(vGround.zx * 9. + 5.)) - .5;
        suv += grain * mix(.030, .0035, puddle) / (1. + far * .03);
        vec3 refl = vec3(0.);
        for (int i = -3; i <= 3; i++)
          refl += min(textureLod(uMirror, suv + vec2(0., float(i) * mix(.016, .0012, puddle)), mix(3.2, .6, puddle)).rgb, vec3(2.5));
        outgoingLight = mix(outgoingLight, refl / 7., fres * mix(.42, .92, puddle) * uWet * uMirrorOn);
        #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'wet';
  return m;
}

export const beamMaterial = (color, power) => new THREE.ShaderMaterial({
  transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
  uniforms: { c: { value: new THREE.Color(color).multiplyScalar(power) } },
  vertexShader: 'varying float h; varying float f; void main(){ h = uv.y; vec4 v = modelViewMatrix * vec4(position, 1.); f = abs(dot(normalize(normalMatrix * normal), normalize(v.xyz))); gl_Position = projectionMatrix * v; }',
  fragmentShader: 'uniform vec3 c; varying float h; varying float f; void main(){ gl_FragColor = vec4(c * h * h * smoothstep(0., .9, f) * f, 1.); }'
});

export const gradeShader = {
  uniforms: { tDiffuse: { value: null }, time: { value: 0 } },
  vertexShader: 'varying vec2 v; void main(){ v = uv; gl_Position = vec4(position.xy, 0., 1.); }',
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float time; varying vec2 v;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main(){
      vec3 c = texture2D(tDiffuse, v).rgb;
      float l = dot(c, vec3(.299, .587, .114));
      c = mix(c, c * c * (3. - 2. * c), .28);                                   /* etwas mehr Kontrast */
      c += mix(vec3(-.004, .004, .012), vec3(.012, .004, -.010), smoothstep(.1, .7, l)); /* kühle Tiefen, warme Lichter */
      vec2 d = (v - .5) * vec2(1.05, .95);
      c *= 1. - .30 * smoothstep(.18, .72, dot(d, d) * 1.6);
      c += (h(v * 917. + time) - .5) * .022;
      gl_FragColor = vec4(c, 1.);
    }`
};
