/* Bewegung in Texten und Knöpfen.
   Alles hier ist Zugabe: Ohne JavaScript oder mit „Bewegung reduzieren“
   stehen dieselben Texte ruhig und vollständig auf der Seite. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);

/* Wörter der Schreibanimation auf der Startseite. Das erste steht auch ohne Animation da. */
const TYPED_WORDS = [
  'Sicherheitsunternehmen', 'Wachdienstleister', 'Bewachungsfirmen', 'Objektschutz-Firmen',
  'Personenschutz-Agenturen', 'Alarmanlagen-Anbieter', 'Videoüberwachung', 'Zutrittskontrolle', 'Sicherheitsberater'
];

export function initMotion(still) {
  dressButtons(still);
  const seen = watch(still);
  if (still) { $$('.blatt').forEach(b => b.classList.add('aktiv')); return; }
  $$('main :is(h1, h2)').filter(h => !h.closest('.tipp, dialog, .formular, .usp') && !h.matches('[data-naehe], .nur-vorlesen')).forEach(h => {
    splitWords(h);
    seen(h);
  });
  typewriter($('#tippen'));
  $$('[data-zahl]').forEach(counter);
  $$('[data-naehe]').forEach(nearLetters);
  $$('.chat').forEach(chat);
  sheets($$('.blatt'));
}

/* Klasse „gesehen“, sobald ein Element ins Bild kommt */
function watch(still) {
  const items = $$('.strich, .usp, .ausschluss, .chat');
  if (still) { items.forEach(el => el.classList.add('gesehen')); return () => {}; }
  const io = new IntersectionObserver(entries => entries.forEach(e => {
    if (!e.isIntersecting) return;
    e.target.classList.add('gesehen');
    io.unobserve(e.target);
  }), { threshold: 0.35 });
  items.forEach(el => io.observe(el));
  return el => io.observe(el);
}

/* ── Überschriften: Wörter kippen wie die Menüpunkte nacheinander ins Bild ── */
function splitWords(root) {
  let i = 0;
  const walk = node => [...node.childNodes].forEach(child => {
    if (child.nodeType === Node.ELEMENT_NODE) {
      if (!child.matches('br, svg, .nur-vorlesen, .tippzeile')) walk(child);
      return;
    }
    if (child.nodeType !== Node.TEXT_NODE || !child.textContent.trim()) return;
    const parts = child.textContent.split(/([ \n\t]+)/).filter(Boolean).map(part => {
      if (!part.trim()) return ' ';
      const box = document.createElement('span');
      const word = document.createElement('span');
      box.className = 'wort';
      box.style.setProperty('--i', i++);
      word.textContent = part;
      box.append(word);
      return box;
    });
    child.replaceWith(...parts);
  });
  walk(root);
  root.classList.add('geteilt');
}

/* ── Schreibanimation ── */
function typewriter(el) {
  if (!el) return;
  let word = 0, chars = TYPED_WORDS[0].length, deleting = true, timer = 0, visible = true;
  const step = () => {
    timer = 0;
    if (!visible || document.hidden) return;
    const text = TYPED_WORDS[word];
    if (deleting) {
      if (chars > 0) { el.textContent = text.slice(0, --chars); return next(34); }
      deleting = false;
      word = (word + 1) % TYPED_WORDS.length;
      return next(260);
    }
    el.textContent = text.slice(0, ++chars);
    if (chars < text.length) return next(58 + Math.random() * 45);
    deleting = true;
    next(2100);
  };
  const next = ms => { timer = setTimeout(step, ms); };
  const wake = () => { if (!timer && visible && !document.hidden) next(400); };
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; wake(); }).observe(el.parentElement);
  document.addEventListener('visibilitychange', wake);
  next(3200);
}

/* ── Zahlen zählen hoch, sobald sie zu sehen sind ── */
function counter(el) {
  const goal = Number(el.dataset.zahl);
  const io = new IntersectionObserver(([e]) => {
    if (!e.isIntersecting) return;
    io.disconnect();
    const start = performance.now();
    const tick = now => {
      const p = clamp((now - start) / 1500, 0, 1);
      el.textContent = Math.round((1 - (1 - p) ** 3) * goal);
      if (p < 1) requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  }, { threshold: 0.6 });
  io.observe(el);
}

/* ── Buchstaben wachsen in der Nähe der Maus ── */
function nearLetters(heading) {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;
  const label = heading.textContent.replace(/\s+/g, ' ').trim();
  const letters = [];
  const split = node => [...node.childNodes].forEach(child => {
    if (child.nodeType === Node.ELEMENT_NODE) { split(child); return; }
    const parts = child.textContent.split(/(\s+)/).filter(Boolean).map(part => {
      if (!part.trim()) return ' ';
      const word = document.createElement('span');
      word.className = 'prox-word';
      word.append(...[...part].map(c => {
        const l = document.createElement('span');
        l.className = 'prox-letter';
        l.textContent = c;
        letters.push(l);
        return l;
      }));
      return word;
    });
    child.replaceWith(...parts);
  });
  split(heading);
  const spoken = document.createElement('span');
  spoken.className = 'nur-vorlesen';
  spoken.textContent = label;
  const shown = document.createElement('span');
  shown.setAttribute('aria-hidden', 'true');
  shown.append(...heading.childNodes);
  heading.append(spoken, shown);

  let queued = false, x = 0, y = 0;
  const paint = () => {
    queued = false;
    const boxes = letters.map(l => l.getBoundingClientRect());
    letters.forEach((l, i) => {
      const b = boxes[i];
      const p = clamp(1 - Math.hypot(b.left + b.width / 2 - x, b.top + b.height / 2 - y) / 140, 0, 1) ** 2;
      l.style.transform = p > 0.002 ? `scale(${1 + p * 0.38})` : '';
    });
  };
  const move = (nx, ny) => { x = nx; y = ny; if (!queued) { queued = true; requestAnimationFrame(paint); } };
  heading.addEventListener('pointermove', e => move(e.clientX, e.clientY));
  heading.addEventListener('pointerleave', () => move(-9999, -9999));
}

/* ── Beispielgespräch: Nachrichten erscheinen nacheinander ── */
function chat(el) {
  $$('p', el).forEach((p, i) => p.style.setProperty('--i', i));
  el.classList.add('spielt');
}

/* ── Prozess: jede Seite dreht sich von links unten über die vorige ── */
function sheets(list) {
  if (!list.length) return;
  let queued = false;
  const update = () => {
    queued = false;
    const vh = window.innerHeight;
    list.forEach((s, i) => {
      const top = s.getBoundingClientRect().top;
      const p = clamp((vh - top) / (vh * 0.75), 0, 1);
      s.style.setProperty('--dreh', i ? `${((1 - p) * 20).toFixed(2)}deg` : '0deg');
      s.classList.toggle('aktiv', p > 0.62);
    });
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  update();
}

/* ── Knöpfe: Beschriftung rollt, Farbe wächst von der Maus aus, Knopf folgt ihr leicht ── */
const ARROW = '<svg class="knopf-pfeil" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 10h14M11 4l6 6-6 6"/></svg>';

export function setLabel(button, text) {
  const spans = $$('.knopf-rolle > span', button);
  if (spans.length) spans.forEach(s => { s.textContent = text; });
  else button.textContent = text;
}

function dressButtons(still) {
  const hover = window.matchMedia('(hover: hover)').matches;
  $$('.knopf').forEach(b => {
    const text = b.textContent.trim();
    b.innerHTML = `<span class="knopf-rolle"><span></span><span aria-hidden="true"></span></span>${ARROW}`;
    setLabel(b, text);
    if (!hover || still) return;
    const at = e => {
      const r = b.getBoundingClientRect();
      return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height];
    };
    const origin = e => { const [x, y] = at(e); b.style.setProperty('--mx', `${x * 100}%`); b.style.setProperty('--my', `${y * 100}%`); };
    b.addEventListener('pointerenter', origin);
    b.addEventListener('pointermove', e => { const [x, y] = at(e); b.style.translate = `${((x - 0.5) * 12).toFixed(1)}px ${((y - 0.5) * 10).toFixed(1)}px`; });
    b.addEventListener('pointerleave', e => { origin(e); b.style.translate = ''; });
  });
}

/* ── Punkte springen aus einem Element, z. B. nach dem Absenden des Formulars ── */
export function burst(el) {
  const r = el.getBoundingClientRect();
  const colors = ['#1dba6e', '#ffd645', '#087d42'];
  for (let i = 0; i < 26; i++) {
    const dot = document.createElement('i');
    const size = 8 + Math.random() * 12;
    dot.style.cssText = `position:fixed;z-index:90;left:${r.left + r.width / 2}px;top:${r.top + r.height / 2}px;width:${size}px;height:${size}px;border-radius:50%;background:${colors[i % 3]};pointer-events:none`;
    document.body.append(dot);
    const a = Math.random() * Math.PI * 2, d = 90 + Math.random() * 190;
    const x = Math.cos(a) * d, y = Math.sin(a) * d - 90;
    dot.animate([
      { transform: 'translate(-50%, -50%)', opacity: 1 },
      { transform: `translate(${x}px, ${y}px)`, opacity: 1, offset: 0.5, easing: 'ease-in' },
      { transform: `translate(${x * 1.25}px, ${y + 260}px) scale(.6)`, opacity: 0 }
    ], { duration: 1100 + Math.random() * 500, easing: 'cubic-bezier(.15,.8,.4,1)' }).finished.then(() => dot.remove());
  }
}
