import { initMotion, setLabel, burst } from './bewegung.js?v=6c1bccf4';

/* Seitenlogik: Menü, 3D-Bühne, Dienstausweis, Tipps, Kontaktformular.
   Jeder Teil läuft nur, wenn seine Elemente auf der Seite sind. */
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, a, b) => Math.min(Math.max(v, a), b);
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');

initMotion(motion.matches);
initMenu();
initExtras();
initBadge();
initTips();
const stage = initStage();
initForm(stage);

/* ── Startseite: Handschrift und Himmel erst laden, wenn sie gebraucht werden ── */
function initExtras() {
  const near = (el, run) => el && new IntersectionObserver((entries, io) => {
    if (entries[0].isIntersecting) { io.disconnect(); run(); }
  }, { rootMargin: '60%' }).observe(el);
  near($('.sky'), async () => (await import('./himmel.js?v=6c1bccf4')).initSky(motion.matches));
  near($('.usp'), () => { if (!motion.matches) $$('[data-hand]').forEach(writeByHand); });
}

/* Text steht in der Handschrift-Schrift da und wird durch dieselben Buchstaben als
   Linien ersetzt, damit sie sich zeichnen lassen. Wer den Wortlaut ändert, entfernt
   data-hand: Dann bleibt der Text ohne Zeichen-Animation stehen. */
async function writeByHand(line) {
  try {
    const res = await fetch(`/assets/handschrift-${line.dataset.hand}.svg`);
    if (!res.ok) return;
    const svg = new DOMParser().parseFromString(await res.text(), 'image/svg+xml').documentElement;
    const text = document.createElement('span');
    text.className = 'nur-vorlesen';
    text.textContent = line.textContent;
    line.replaceChildren(text, document.importNode(svg, true));
  } catch { /* Text bleibt stehen */ }
}

/* ── Menü: Tafel fährt in drei Lagen herein, danach kippen die Punkte ins Bild ── */
function initMenu() {
  const button = $('.menue-schalter');
  const menu = $('.menue');
  if (!button || !menu) return;
  const panel = $('.menue-tafel', menu);
  const rest = [$('main'), $('.fuss'), $('.kopf .marke')].filter(Boolean);
  const EASE = 'cubic-bezier(.65,.01,.05,.99)';
  const animate = (el, frames, duration, delay = 0, easing = EASE) =>
    el.animate(frames, { duration: motion.matches ? 1 : duration, delay: motion.matches ? 0 : delay, easing, fill: 'both' });
  let open = false;

  const set = next => {
    if (next === open) return;
    open = next;
    document.documentElement.classList.toggle('menue-offen', open);
    button.setAttribute('aria-expanded', open);
    button.setAttribute('aria-label', open ? 'Menü schließen' : 'Menü');
    rest.forEach(el => { el.inert = open; });
    const words = $$('.menue-wort span', button);
    const cross = $('.menue-kreuz', button);
    const veil = $('.menue-schleier', menu);
    const slide = (from, to) => [{ transform: from }, { transform: to }];
    if (open) {
      menu.classList.add('sichtbar');
      panel.getAnimations().forEach(a => a.cancel());
      words.forEach((w, i) => animate(w, slide('none', 'translateY(-100%)'), 450, i * 120));
      animate(cross, slide('none', 'rotate(315deg)'), 500);
      animate(veil, { opacity: [0, 1] }, 400);
      $$('.menue-grund i', menu).forEach((l, i) => animate(l, slide('translateX(101%)', 'none'), 550, i * 100));
      animate($('.menue-inhalt > .marke', menu), { opacity: [0, 1] }, 400, 350);
      $$('.menue-liste a', menu).forEach((a, i) => animate(a, slide('translateY(140%) rotate(10deg)', 'none'), 600, 300 + i * 55));
      animate($('.menue-fuss', menu), [{ opacity: 0, transform: 'translateY(40%)' }, { opacity: 1, transform: 'none' }], 500, 450);
    } else {
      words.forEach(w => animate(w, slide('translateY(-100%)', 'none'), 350));
      animate(cross, slide('rotate(315deg)', 'none'), 400);
      animate(veil, { opacity: [1, 0] }, 350);
      animate(panel, slide('none', 'translateX(-101%)'), 450).finished
        .then(() => { if (!open) menu.classList.remove('sichtbar'); }, () => {});
    }
  };

  button.addEventListener('click', () => set(!open));
  $('.menue-schleier', menu).addEventListener('click', () => set(false));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && open) { set(false); button.focus(); }
  });
  /* Zurück-Taste: Seite aus dem Browser-Zwischenspeicher nicht mit offenem Menü zeigen */
  window.addEventListener('pagehide', () => set(false));

  const forms = $$('.menue-form', menu);
  $$('.menue-liste a', menu).forEach((link, i) => {
    const parts = [...forms[i].children];
    const show = on => parts.forEach((p, n) => (on
      ? animate(p, [{ opacity: 0, transform: 'scale(.5) rotate(-10deg)' }, { opacity: 1, transform: 'none' }], 550, n * 50, 'cubic-bezier(.34,1.56,.64,1)')
      : animate(p, { opacity: 0, transform: 'scale(.8)' }, 280)));
    link.addEventListener('pointerenter', () => show(true));
    link.addEventListener('pointerleave', () => show(false));
  });
}

/* ── 3D-Bühne ──
   data-station  Kameraposition (siehe STATIONS in scene.js)
   data-schild   Text der Leuchtreklame, sonst gilt DEFAULT_SIGN
   data-schub    Motiv verschieben: "x,y" Desktop, danach "x,y" Hochformat
   data-fenster  dasselbe für den Zustand, in dem die Bühne nur noch ein Fenster ist */
function initStage() {
  const el = $('.buehne');
  if (!el) return { gate() {} };
  const wanted = { gate: 0 };
  let api = null;

  const load = async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      el.append(canvas);
      /* Schilder in der Szene brauchen die Schrift, bevor sie gezeichnet werden */
      const [{ createScene }] = await Promise.all([
        import('./scene.js?v=6c1bccf4'),
        document.fonts.load('650 40px "Bricolage Grotesque"').catch(() => {})
      ]);
      api = createScene(canvas, { reducedMotion: motion.matches, showRoute: el.hasAttribute('data-route'), sign: el.dataset.schild });
      connect(el, api);
      api.setGate(wanted.gate);
      el.classList.add('bereit');
    } catch (err) {
      /* Kein WebGL: das Standbild im Hintergrund bleibt stehen */
      $('canvas', el)?.remove();
      console.info('3D-Szene nicht verfügbar, Standbild wird gezeigt.', err);
    }
  };
  if ('requestIdleCallback' in window) requestIdleCallback(load, { timeout: 1200 });
  else setTimeout(load, 200);

  return { gate(v) { wanted.gate = v; api?.setGate(v); } };
}

function connect(el, api) {
  const narrow = window.matchMedia('(max-width: 60rem), (max-aspect-ratio: 9/10)');
  const pair = list => { const n = (list || '0,0').split(',').map(Number); return narrow.matches ? [n[2] ?? 0, n[3] ?? 0] : [n[0], n[1]]; };
  const tour = $('.rundgang--fenster');
  const shift = () => {
    const [ax, ay] = pair(el.dataset.schub);
    /* Startseite: Die Bühne schrumpft beim Scrollen vom Vollbild zum Fenster */
    const past = tour ? -tour.getBoundingClientRect().top / window.innerHeight : 0;
    const k = tour?.classList.contains('fluss') ? 0 : (narrow.matches ? clamp((past - 0.2) / 0.42, 0, 1) : clamp((past - 0.42) / 0.5, 0, 1));
    const f = motion.matches ? Math.round(k) : k * k * (3 - 2 * k);
    const [bx, by] = tour ? pair(el.dataset.fenster) : [ax, ay];
    tour?.style.setProperty('--f', f.toFixed(4));
    api.setShift(ax + (bx - ax) * f, ay + (by - ay) * f);
    if (tour?.classList.contains('stehend')) fadeTexts(f);
  };
  /* Kleine Bildschirme: Jeder Text steht unter dem Bild fest und blendet am Rand seiner Strecke
     ein und aus. Passt ein Text nicht in das Feld (z. B. Handy quer), läuft die Seite normal. */
  const steps = tour ? $$('.halt:not(.halt--gross)', tour) : [];
  const fadeTexts = f => steps.forEach((s, i) => {
    const r = s.getBoundingClientRect(), box = s.firstElementChild, field = box.offsetHeight;
    const done = (window.innerHeight - field - r.top) / (r.height - field);
    /* der erste Text wartet, bis das Bild seine Größe hat */
    const inn = i ? clamp((done + 0.02) / 0.14, 0, 1) : clamp((f - 0.94) / 0.06, 0, 1);
    const out = i === steps.length - 1 ? 1 : clamp((1 - done) / 0.14, 0, 1);
    const o = Math.min(inn, out);
    box.style.setProperty('--o', o.toFixed(3));
    box.style.setProperty('--r', inn < 1 ? 1 : -1);
    box.firstElementChild.classList.toggle('aus', o < 0.02);
  });
  const layout = () => {
    if (!tour) return;
    tour.classList.remove('fluss');
    tour.classList.toggle('stehend', narrow.matches);
    if (narrow.matches && steps.some(s => s.firstElementChild.scrollHeight > s.firstElementChild.clientHeight + 1)) {
      tour.classList.replace('stehend', 'fluss');
    }
  };
  new ResizeObserver(() => { api.resize(); layout(); shift(); }).observe(el);
  layout();
  shift();
  if (tour) {
    let queued = false;
    window.addEventListener('scroll', () => {
      if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; shift(); }); }
    }, { passive: true });
  }
  /* Prozess: Rundweg zeichnet sich einmal ein */
  if (api.checkpoints.length) {
    const start = performance.now();
    const drawRoute = now => {
      const p = motion.matches ? 1 : clamp((now - start - 700) / 3800, 0, 1);
      api.setTour(p);
      if (p < 1) requestAnimationFrame(drawRoute);
    };
    requestAnimationFrame(drawRoute);
  }

  /* Nur rechnen, solange die Bühne zu sehen ist */
  let visible = true;
  const update = () => (visible && !document.hidden ? api.start() : api.stop());
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; update(); }).observe(el);
  document.addEventListener('visibilitychange', update);
  update();

  if (window.matchMedia('(hover: hover)').matches && !motion.matches) {
    window.addEventListener('pointermove', e => {
      const r = el.getBoundingClientRect();
      if (e.clientY < r.top || e.clientY > r.bottom) return;
      api.setPointer((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height * 2 - 1));
    }, { passive: true });
  }

  const stops = $$('.halt[data-station]');
  if (stops.length) followScroll(stops, api);
  else api.setView(el.dataset.station);
}

function followScroll(stops, api) {
  let queued = false;
  const update = () => {
    queued = false;
    const mid = window.innerHeight / 2;
    const centers = stops.map(s => { const r = s.getBoundingClientRect(); return r.top + r.height / 2 - mid; });
    let i = 0;
    while (i < stops.length - 2 && centers[i + 1] <= 0) i++;
    const f = clamp(-centers[i] / (centers[i + 1] - centers[i]), 0, 1);
    const k = clamp((f - 0.22) / 0.56, 0, 1);   /* an jeder Station kurz verweilen */
    const step = motion.matches ? Math.round(k) : k;
    api.setView(stops[i].dataset.station, stops[i + 1].dataset.station, step);
  };
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };
  window.addEventListener('scroll', queue, { passive: true });
  window.addEventListener('resize', queue);
  update();
}

/* ── Dienstausweis pendelt am Band und kippt zum Mauszeiger ── */
function initBadge() {
  const badge = $('.ausweis');
  if (!badge || motion.matches) return;
  const card = $('.ausweis-pendel', badge);
  const s = { z: -11, vz: 0, x: 0, y: -9 };
  const goal = { x: 0, y: -9 };
  let raf = 0, last = 0, lastX = null;
  const tick = t => {
    const dt = Math.min((t - last) / 1000 || 0.016, 0.033);
    last = t;
    s.vz += ((2 - s.z) * 26 - s.vz * 2.1) * dt;
    s.z += s.vz * dt;
    s.x += (goal.x - s.x) * dt * 7;
    s.y += (goal.y - s.y) * dt * 7;
    card.style.setProperty('--z', `${s.z.toFixed(2)}deg`);
    card.style.setProperty('--x', `${s.x.toFixed(2)}deg`);
    card.style.setProperty('--y', `${s.y.toFixed(2)}deg`);
    card.style.setProperty('--glanz', `${(50 + s.y * 3).toFixed(1)}%`);
    const rest = Math.abs(s.vz) < 0.02 && Math.abs(2 - s.z) < 0.02 && Math.abs(goal.y - s.y) < 0.02 && Math.abs(goal.x - s.x) < 0.02;
    raf = rest ? 0 : requestAnimationFrame(tick);
  };
  const wake = () => { if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); } };
  badge.addEventListener('pointermove', e => {
    const r = badge.getBoundingClientRect();
    goal.y = ((e.clientX - r.left) / r.width - 0.5) * 34;
    goal.x = -((e.clientY - r.top) / r.height - 0.5) * 20;
    if (lastX !== null) s.vz = clamp(s.vz - (e.clientX - lastX) * 0.5, -40, 40);
    lastX = e.clientX;
    wake();
  });
  badge.addEventListener('pointerleave', () => { goal.x = 0; goal.y = -9; lastX = null; wake(); });
  wake();
}

/* ── Tipps: nach Thema filtern, Karte öffnet den ganzen Tipp im Dialog ── */
function initTips() {
  const bar = $('.filter');
  const dialog = $('#tipp-dialog');
  if (!bar || !dialog?.showModal) return;
  const tips = $$('.tipp');
  const status = $('#filter-status');
  $('.tipps').classList.add('mit-dialog');

  bar.addEventListener('click', e => {
    const button = e.target.closest('button');
    if (!button) return;
    const topic = button.dataset.thema;
    $$('button', bar).forEach(b => b.setAttribute('aria-pressed', b === button));
    tips.forEach(t => { t.hidden = Boolean(topic) && t.dataset.thema !== topic; });
    const n = tips.filter(t => !t.hidden).length;
    status.textContent = n === 1 ? '1 Tipp' : `${n} Tipps`;
  });

  const body = $('.dialog-inhalt', dialog);
  $$('.tipp-lesen').forEach(button => button.addEventListener('click', () => {
    const tip = button.closest('.tipp');
    const copy = tip.cloneNode(true);
    $('.tipp-lesen', copy).remove();
    $('h2', copy).id = 'dialog-titel';
    body.replaceChildren(...copy.children);
    dialog.showModal();
    dialog.scrollTop = 0;
  }));
  $('.dialog-zu', dialog).addEventListener('click', () => dialog.close());
  /* Klick neben das Fenster schließt */
  dialog.addEventListener('click', e => { if (e.target === dialog) dialog.close(); });
}

/* ── Kontaktformular: jedes ausgefüllte Pflichtfeld hebt die Schranke ein Stück,
      nach dem Absenden ist sie offen. Ohne JavaScript sendet das Formular normal. ── */
function initForm(scene) {
  const form = $('#kontaktformular');
  if (!form) return;
  const button = $('button[type="submit"]', form);
  const message = $('.meldung', form);
  const required = $$('[required]', form);
  form.addEventListener('input', () => {
    const valid = required.filter(f => f.value.trim() && f.validity.valid).length;
    scene.gate(valid / required.length * 0.45);
  });
  form.addEventListener('submit', async e => {
    e.preventDefault();
    const label = $('.knopf-rolle > span', button)?.textContent ?? button.textContent;
    button.disabled = true;
    setLabel(button, 'Wird gesendet …');
    message.hidden = true;
    try {
      const res = await fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } });
      if (!res.ok) throw new Error(`Formspree antwortet mit ${res.status}`);
      scene.gate(1);
      if (!motion.matches) burst(button);
      const done = $('#gesendet');
      form.hidden = true;
      done.hidden = false;
      done.focus();
    } catch {
      button.disabled = false;
      setLabel(button, label);
      message.hidden = false;
    }
  });
}
