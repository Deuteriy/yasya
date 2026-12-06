// ===== Эффекты для всех страниц: частицы, анимации, шкала звёзд, сцены =====
// Подключается на каждой странице после gsap и перед кодом игр.

// Система просит меньше движения — уважаем: меньше частиц и никаких «приветов»
const REDUCED = (() => {
  try {
    return matchMedia('(prefers-reduced-motion: reduce)').matches;
  } catch {
    return false;
  }
})();

// ===== Частицы: искры, звёзды, конфетти, снег =====
// Всё рисуется на одном холсте поверх страницы — дешевле сотни DOM-элементов.
const FX = (() => {
  const SPARKS = ['#ffd93d', '#ffb344', '#ff8fc7', '#4ecdc4', '#7fd3ff', '#c084fc', '#ffffff'];
  const CONFETTI = ['#ff6b6b', '#ffd93d', '#6bcb77', '#4d96ff', '#c084fc', '#ff9f43'];
  const STARS = ['#ffd93d', '#ffb344', '#ffe98a', '#ff8fc7', '#ffffff'];
  const PETALS = ['#ffc2d6', '#ffb0cc', '#ffe0ec'];
  const LEAVES = ['🍂', '🍁', '🍃'];
  let cv = null;
  let ctx = null;
  let parts = [];
  let flights = [];
  let raf = 0;
  let last = 0;
  let weather = null; // фоновые частицы: 'snow' | 'leaves' | 'petals'
  let clock = 0;

  function fit() {
    const d = Math.min(2, window.devicePixelRatio || 1);
    cv.width = Math.round(innerWidth * d);
    cv.height = Math.round(innerHeight * d);
    ctx.setTransform(d, 0, 0, d, 0, 0);
  }

  function ensure() {
    if (cv) return true;
    try {
      cv = document.createElement('canvas');
      cv.className = 'fx-canvas';
      document.body.appendChild(cv);
      ctx = cv.getContext('2d');
      fit();
      window.addEventListener('resize', fit);
      return true;
    } catch {
      cv = null;
      return false;
    }
  }

  // Пятиконечная звезда с центром в (x, y)
  function star(x, y, r, rot) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rot);
    ctx.beginPath();
    for (let i = 0; i < 10; i++) {
      const rad = i % 2 ? r * 0.46 : r;
      const a = -Math.PI / 2 + (i * Math.PI) / 5;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  // Точка на квадратичной кривой Безье
  const bez = (p0, p1, p2, t) => {
    const u = 1 - t;
    return u * u * p0 + 2 * u * t * p1 + t * t * p2;
  };

  function drawDot(x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, Math.max(0.2, r), 0, Math.PI * 2);
    ctx.fill();
  }

  function spawnWeather() {
    const base = {
      x: Math.random() * innerWidth,
      y: -26,
      vx: (Math.random() - 0.5) * 36,
      g: 0,
      drag: 0,
      life: 30,
      age: 0,
      fade: false,
    };
    const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
    if (weather === 'snow') {
      parts.push({ ...base, vy: 45 + Math.random() * 55, size: 2.5 + Math.random() * 4, rot: 0, vr: 0, sway: 1 + Math.random(), type: 'dot', color: '#ffffff', alpha: 0.45 + Math.random() * 0.5 });
    } else if (weather === 'leaves') {
      parts.push({ ...base, vy: 50 + Math.random() * 45, size: 18 + Math.random() * 12, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 3.5, sway: 1.4 + Math.random(), type: 'emoji', emoji: pick(LEAVES), color: '', alpha: 0.9 });
    } else {
      parts.push({ ...base, vy: 40 + Math.random() * 40, size: 4 + Math.random() * 4, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 4, sway: 1.6 + Math.random(), type: 'dot', color: pick(PETALS), alpha: 0.85 });
    }
  }

  function step(now) {
    raf = 0;
    const dt = Math.min(0.05, (now - last) / 1000 || 0.016);
    last = now;
    ctx.clearRect(0, 0, innerWidth, innerHeight);

    // фоновые частицы (погода на хабе) появляются равномерно, без рывков
    if (weather) {
      const rate = weather === 'snow' ? 9 : 1.3;
      const cap = weather === 'snow' ? 70 : 16;
      clock += dt;
      while (clock > 1 / rate && parts.length < cap) {
        clock -= 1 / rate;
        spawnWeather();
      }
    }

    parts = parts.filter((p) => {
      p.age += dt;
      if (p.age >= p.life) return false;
      p.vy += p.g * dt;
      p.vx *= 1 - p.drag * dt;
      p.x += p.vx * dt + (p.sway ? Math.sin(p.age * p.sway) * 28 * dt : 0);
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      const k = 1 - p.age / p.life; // 1 → 0
      ctx.globalAlpha = p.fade ? Math.min(1, k * 2.2) : p.alpha;
      if (p.type === 'star') {
        ctx.fillStyle = p.color;
        star(p.x, p.y, p.size * (0.6 + 0.4 * k), p.rot);
      } else if (p.type === 'dot') {
        drawDot(p.x, p.y, p.size * (0.5 + 0.5 * k), p.color);
      } else if (p.type === 'rect') {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, Math.cos(p.age * 9)); // «переворачивается» в полёте
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.size / 2, -p.size * 0.7, p.size, p.size * 1.4);
        ctx.restore();
      } else {
        ctx.save();
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.font = p.size + 'px serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(p.emoji, 0, 0);
        ctx.restore();
      }
      return p.y < innerHeight + 60 && p.x > -80 && p.x < innerWidth + 80;
    });

    // звезда, летящая в гнездо шкалы, — с хвостом
    ctx.globalAlpha = 1;
    flights = flights.filter((f) => {
      f.t += dt / f.dur;
      const t = Math.min(1, f.t);
      const e = t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
      for (let k = 3; k >= 1; k--) {
        const te = Math.max(0, e - k * 0.055);
        ctx.globalAlpha = 0.5 - k * 0.12;
        drawDot(bez(f.x0, f.cx, f.x1, te), bez(f.y0, f.cy, f.y1, te), 10 - k * 2.2, '#ffd93d');
      }
      ctx.globalAlpha = 1;
      const x = bez(f.x0, f.cx, f.x1, e);
      const y = bez(f.y0, f.cy, f.y1, e);
      ctx.fillStyle = '#ffb344';
      star(x, y, 22, t * 6);
      ctx.fillStyle = '#ffe98a';
      star(x, y, 16, t * 6);
      if (t < 1) return true;
      f.onDone();
      return false;
    });
    ctx.globalAlpha = 1;

    // если onDone() по ходу добавил частицы, он уже запустил новый кадр — второго не нужно
    if ((parts.length || flights.length || weather) && !raf) raf = requestAnimationFrame(step);
    else if (!raf) ctx.clearRect(0, 0, innerWidth, innerHeight);
  }

  function run() {
    if (!ensure()) return;
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(step);
    }
  }

  return {
    // Сноп искр в точке экрана (координаты окна)
    sparks(x, y, n = 12) {
      const count = REDUCED ? Math.ceil(n / 3) : n;
      for (let i = 0; i < count; i++) {
        const a = Math.random() * Math.PI * 2;
        const v = 200 + Math.random() * 380;
        parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 150, g: 900, drag: 2.2, life: 0.55 + Math.random() * 0.35, age: 0,
          size: 5 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 10,
          type: Math.random() < 0.45 ? 'star' : 'dot', color: SPARKS[i % SPARKS.length], fade: true });
      }
      run();
    },
    confetti() {
      for (let i = 0; i < (REDUCED ? 24 : 70); i++) {
        parts.push({ x: Math.random() * innerWidth, y: -20 - Math.random() * innerHeight * 0.3, vx: (Math.random() - 0.5) * 90, vy: 150 + Math.random() * 220, g: 60, drag: 0, life: 5, age: 0,
          size: 9 + Math.random() * 6, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 9, sway: 2 + Math.random() * 2, type: 'rect', color: CONFETTI[i % CONFETTI.length], fade: true });
      }
      run();
    },
    starRain() {
      for (let i = 0; i < (REDUCED ? 10 : 30); i++) {
        parts.push({ x: Math.random() * innerWidth, y: -30 - Math.random() * innerHeight * 0.5, vx: (Math.random() - 0.5) * 60, vy: 240 + Math.random() * 300, g: 260, drag: 0, life: 4, age: 0,
          size: 11 + Math.random() * 11, rot: Math.random() * 6, vr: (Math.random() - 0.5) * 8, sway: 3, type: 'star', color: STARS[i % STARS.length], fade: true });
      }
      run();
    },
    // Звезда летит по дуге из from в to; по прилёте — onDone()
    flyStar(from, to, onDone) {
      if (!ensure()) {
        onDone();
        return;
      }
      const dx = to.x - from.x;
      const dy = to.y - from.y;
      const len = Math.hypot(dx, dy) || 1;
      const lift = Math.min(150, len * 0.35); // прогиб дуги
      flights.push({ x0: from.x, y0: from.y, x1: to.x, y1: to.y,
        cx: (from.x + to.x) / 2 + (dy / len) * lift, cy: (from.y + to.y) / 2 - (dx / len) * lift,
        t: 0, dur: 0.55, onDone });
      run();
    },
    // Погода на хабе: 'snow' | 'leaves' | 'petals' | null
    setWeather(kind) {
      weather = kind || null;
      clock = 0;
      if (weather) run();
    },
  };
})();

// ===== Анимации (GSAP) =====
// Библиотека не обязательна: если файл не загрузился, игра работает без движения.
const Anim = {
  lib: window.gsap || null,

  // У элемента может быть своя CSS-анимация (качание шарика) и transition на
  // transform — оба перебивают или тормозят наш inline-transform. Поэтому на время
  // движения отключаем их классом .fx-busy, а после — включаем обратно.
  hold(el) {
    el.classList.add('fx-busy');
    return () => requestAnimationFrame(() => el.classList.remove('fx-busy'));
  },

  timeline(el, build) {
    if (!this.lib || !el) return;
    // новая анимация элемента отменяет прежнюю: иначе две тянут один transform
    // и элемент дёргается (зверёнок в «Повтори» подпрыгивает дважды подряд)
    this.lib.killTweensOf(el);
    this.lib.set(el, { clearProps: 'transform,transformOrigin' });
    const release = this.hold(el);
    build(this.lib.timeline({
      onComplete: () => {
        this.lib.set(el, { clearProps: 'transform,transformOrigin' });
        release();
      },
    }));
  },

  // Появление по очереди: объекты нового раунда выпрыгивают один за другим
  pop(els, { stagger = 0.07, delay = 0 } = {}) {
    if (!this.lib) return;
    const list = (els instanceof Element ? [els] : Array.from(els || [])).filter((e) => e instanceof Element);
    if (!list.length) return;
    list.forEach((el) => el.classList.add('fx-busy'));
    this.lib.fromTo(list, { scale: 0, y: 30 }, {
      scale: 1, y: 0, duration: 0.55, ease: 'back.out(2.2)', stagger, delay,
      transformOrigin: '50% 85%', overwrite: true, clearProps: 'transform,transformOrigin',
      onComplete: () => list.forEach((el) => requestAnimationFrame(() => el.classList.remove('fx-busy'))),
    });
  },

  // Прыжок со сплющиванием: присел → подпрыгнул → приземлился → отскочил
  jump(el, h = 24) {
    this.timeline(el, (tl) => tl
      .to(el, { scaleX: 1.16, scaleY: 0.8, duration: 0.1, ease: 'power2.out', overwrite: 'auto', transformOrigin: '50% 100%' })
      .to(el, { y: -h, scaleX: 0.86, scaleY: 1.16, duration: 0.22, ease: 'power2.out' })
      .to(el, { y: 0, scaleX: 1, scaleY: 1, duration: 0.24, ease: 'power1.in' })
      .to(el, { scaleX: 1.12, scaleY: 0.88, duration: 0.09 })
      .to(el, { scaleX: 1, scaleY: 1, duration: 0.3, ease: 'elastic.out(1, 0.5)' }));
  },

  // Короткое увеличение и обратно — «звезда встала на место»
  pulse(el, s = 1.35) {
    this.timeline(el, (tl) => tl
      .to(el, { scale: s, duration: 0.16, ease: 'power2.out', overwrite: 'auto' })
      .to(el, { scale: 1, duration: 0.4, ease: 'elastic.out(1, 0.5)' }));
  },

  // Покачивание из стороны в сторону — «привет, нажми меня»
  wiggle(el, deg = 6) {
    this.timeline(el, (tl) => tl
      .to(el, { rotation: -deg, duration: 0.08, ease: 'power1.inOut', overwrite: 'auto', transformOrigin: '50% 90%' })
      .to(el, { rotation: deg, duration: 0.12, ease: 'sine.inOut' })
      .to(el, { rotation: -deg * 0.6, duration: 0.1, ease: 'sine.inOut' })
      .to(el, { rotation: 0, duration: 0.14, ease: 'sine.out' }));
  },
};

// ===== Шкала звёзд: одно гнездо на раунд =====
// Ребёнок 3–4 лет не читает «1/5» — вместо текста ряд звёзд, которые заполняются.
const Rounds = {
  el: null,
  total: 0,
  done: new Set(),

  // Создаёт шкалу из total гнёзд в верхней панели игры
  show(total) {
    this.clear();
    this.total = total;
    const el = document.createElement('div');
    el.className = 'rounds';
    el.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < total; i++) {
      const s = document.createElement('i');
      s.className = 'rounds__star';
      s.textContent = '⭐';
      el.appendChild(s);
    }
    if (total > 8) el.classList.add('rounds--many');
    (document.querySelector('.game__top') || document.body).appendChild(el);
    this.el = el;
    return this;
  },

  clear() {
    if (this.el) this.el.remove();
    this.el = null;
    this.total = 0;
    this.done.clear();
  },

  get full() {
    return !!this.el && this.done.size >= this.total;
  },

  // Зажечь гнездо номер i. Если есть элемент from — звезда летит в гнездо из него.
  light(i, from) {
    if (!this.el || i < 0 || i >= this.total || this.done.has(i)) return;
    this.done.add(i);
    const socket = this.el.children[i];
    const lit = () => {
      socket.classList.add('is-on');
      playSound('star', this.done.size - 1);
      Anim.pulse(socket);
    };
    const box = from && from.getBoundingClientRect();
    if (!box || !box.width) {
      lit();
      return;
    }
    const to = socket.getBoundingClientRect();
    FX.flyStar(
      { x: box.left + box.width / 2, y: box.top + box.height / 2 },
      { x: to.left + to.width / 2, y: to.top + to.height / 2 },
      lit
    );
  },

  // Следующее по порядку гнездо — для игр, где раунды идут строго по очереди
  next(from) {
    for (let i = 0; i < this.total; i++) {
      if (!this.done.has(i)) {
        this.light(i, from);
        return;
      }
    }
  },
};

// Награда за правильный ответ: искры из объекта, прыжок и звезда в шкалу
function reward(el, { jump = true } = {}) {
  if (!el) return;
  const r = el.getBoundingClientRect();
  FX.sparks(r.left + r.width / 2, r.top + r.height / 2);
  if (jump) Anim.jump(el);
  Rounds.next(el);
}

// Живой экран: каждые пару секунд какой-нибудь объект машет «привет».
// Только там, где нет правильного ответа, — иначе движение подскажет решение.
(function idleHello() {
  if (!window.gsap || REDUCED) return;
  setInterval(() => {
    if (document.hidden || document.querySelector('.win,.start,.panel,.abc-card')) return;
    const els = Array.from(document.querySelectorAll('.tile,.thumb,.abc-letter,.zoo .animal')).filter((el) => {
      const r = el.getBoundingClientRect();
      return r.width > 0 && !el.classList.contains('fx-busy');
    });
    if (els.length) Anim.wiggle(els[Math.floor(Math.random() * els.length)], 5);
  }, 2400);
})();

// ===== Сцена на фоне =====
// Вместо случайных эмодзи — картинка: небо, солнце, облака, холмы.
// Тема задана в <body data-scene="...">, время года на хабе — по календарю.
(function scene() {
  const body = document.body;
  const name = body.dataset.scene || 'meadow';
  const month = new Date().getMonth();
  const season = month === 11 || month < 2 ? 'winter' : month < 5 ? 'spring' : month < 8 ? 'summer' : 'autumn';

  const circle = (cx, cy, r, fill, opacity = 1) =>
    `<circle cx="${cx}" cy="${cy}" r="${r}" fill="${fill}" opacity="${opacity}"/>`;
  const svg = (cls, box, inner, style = '') =>
    `<svg class="${cls}" viewBox="${box}" aria-hidden="true"${style ? ` style="${style}"` : ''}>${inner}</svg>`;
  const item = (cls, left, bottom, width, box, inner) =>
    `<svg class="scene__item ${cls}" viewBox="${box}" style="left:${left};bottom:${bottom};width:${width}" aria-hidden="true">${inner}</svg>`;

  // Облако из кругов: ровная нижняя кромка, пышный верх
  const cloud = (x, y, s, d) =>
    svg('scene__cloud', '0 0 220 120',
      circle(46, 82, 26, '#fff') + circle(84, 58, 37, '#fff') + circle(128, 64, 31, '#fff') +
      circle(162, 84, 22, '#fff') + '<rect x="46" y="82" width="116" height="28" rx="14" fill="#fff"/>',
      `--x:${x};--y:${y};--s:${s};--d:${d}s`);
  // [доля пути в момент старта, высота в %, масштаб, секунд на пролёт]
  const CLOUDS = [
    [0.05, 7, 1.15, 95], [0.42, 19, 0.8, 130], [0.72, 12, 1.35, 110],
    [0.2, 30, 0.65, 150], [0.58, 34, 0.95, 120], [0.88, 24, 1.2, 140],
    [0.33, 8, 0.9, 105], [0.62, 27, 0.7, 145],
  ];

  const sun = svg('scene__sun', '0 0 220 220',
    `<g class="scene__rays" fill="#ffd93d" opacity="0.55">` +
    Array.from({ length: 12 }, (_, i) => `<rect x="104" y="6" width="12" height="34" rx="6" transform="rotate(${i * 30} 110 110)"/>`).join('') +
    '</g>' + circle(110, 110, 62, '#ffd93d') + circle(110, 110, 49, '#ffe98a'));

  const moon = svg('scene__moon', '0 0 100 100',
    '<path d="M62 10A41 41 0 1 0 62 90A43.9 43.9 0 0 1 62 10Z" fill="#fff3c4"/>' +
    circle(24, 64, 6, '#f3e2a0', 0.5) + circle(36, 76, 4, '#f3e2a0', 0.5));

  const STAR_SPOTS = [
    [8, 10], [16, 22], [24, 6], [33, 16], [42, 8], [52, 20], [61, 7], [70, 17],
    [79, 9], [88, 22], [93, 6], [12, 34], [68, 32], [90, 36], [5, 26], [48, 30],
  ];
  const starDots = `<div class="scene__stars">${STAR_SPOTS.map(([x, y], i) =>
    `<i style="--x:${x}%;--y:${y}%;--t:${(i % 5) * 0.6}s"></i>`).join('')}</div>`;

  const RAINBOW = ['#ff6b6b', '#ffa94d', '#ffe066', '#8ce99a', '#74c0fc', '#b197fc'];
  const rainbow = svg('scene__rainbow', '0 0 300 150', RAINBOW.map((c, i) =>
    `<path d="M${20 + i * 10} 150A${130 - i * 10} ${130 - i * 10} 0 0 1 ${280 - i * 10} 150" stroke="${c}" stroke-width="10" fill="none"/>`).join(''));

  // Холмы тянутся на всю ширину; три слоя дают глубину
  const ground = `<svg class="scene__ground" viewBox="0 0 1000 240" preserveAspectRatio="none" aria-hidden="true">` +
    '<path d="M0 96C120 44 250 40 380 84S600 62 720 58S920 100 1000 80V240H0Z" fill="var(--hill-1)"/>' +
    '<path d="M0 158C150 108 300 104 460 138S760 110 1000 132V240H0Z" fill="var(--hill-2)"/>' +
    '<path d="M0 206C200 166 420 156 640 182S900 170 1000 188V240H0Z" fill="var(--hill-3)"/>' +
    '</svg>';

  // ===== Мелкие предметы сцены =====
  const tree = (leaf, left, bottom, width) => item('scene__tree', left, bottom, width, '0 0 100 115',
    '<rect x="44" y="72" width="12" height="38" rx="5" fill="#9b6b43"/>' +
    circle(50, 46, 33, leaf) + circle(27, 62, 20, leaf) + circle(73, 62, 20, leaf) + circle(40, 38, 10, '#ffffff', 0.22));
  const bush = (leaf, left, bottom, width) => item('scene__bush', left, bottom, width, '0 0 100 50',
    circle(26, 34, 16, leaf) + circle(50, 26, 22, leaf) + circle(74, 34, 16, leaf));
  const flower = (petal, left, bottom, width) => item('scene__flower', left, bottom, width, '0 0 40 60',
    '<path d="M20 30v26" stroke="#5cab5c" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    [0, 72, 144, 216, 288].map((a) =>
      circle(20 + 9 * Math.cos((a * Math.PI) / 180), 22 + 9 * Math.sin((a * Math.PI) / 180), 7, petal)).join('') +
    circle(20, 22, 6, '#ffd93d'));
  const fir = (leaf, left, bottom, width) => item('scene__fir', left, bottom, width, '0 0 100 130',
    '<rect x="45" y="104" width="10" height="22" rx="4" fill="#8d5a3a"/>' +
    `<path d="M50 34 90 92H10Z" fill="${leaf}"/><path d="M50 6 82 56H18Z" fill="${leaf}"/>` +
    '<path d="M50 6 82 56H18Z" fill="#ffffff" opacity="0.25"/>');
  const snowman = (left, bottom) => item('scene__snowman', left, bottom, '92px', '0 0 100 120',
    circle(50, 88, 30, '#ffffff') + circle(50, 42, 22, '#ffffff') +
    '<g stroke="#cfe2f5" stroke-width="3" fill="none"><circle cx="50" cy="88" r="30"/><circle cx="50" cy="42" r="22"/></g>' +
    circle(42, 38, 2.6, '#444444') + circle(58, 38, 2.6, '#444444') +
    '<path d="M50 44 70 48 50 52Z" fill="#ff9f43"/>' +
    '<path d="M52 60v22M52 66l-14-8M52 66l14-8" stroke="#8d5a3a" stroke-width="3" stroke-linecap="round" fill="none"/>' +
    '<rect x="34" y="10" width="32" height="18" rx="4" fill="#444444"/><rect x="26" y="24" width="48" height="6" rx="3" fill="#444444"/>');
  const sunflower = (left, bottom) => item('scene__sunflower', left, bottom, '58px', '0 0 60 110',
    '<path d="M30 46v60" stroke="#5cab5c" stroke-width="4" stroke-linecap="round"/>' +
    [0, 45, 90, 135, 180, 225, 270, 315].map((a) =>
      circle(30 + 13 * Math.cos((a * Math.PI) / 180), 32 + 13 * Math.sin((a * Math.PI) / 180), 8, '#ffd93d')).join('') +
    circle(30, 32, 11, '#7a4a2a'));
  const reed = (left, flip) => item('scene__reed', left, '16%', '60px', '0 0 60 120',
    (flip ? '<g transform="scale(-1,1) translate(-60,0)">' : '') +
    '<path d="M22 118V30" stroke="#6fae4e" stroke-width="4" stroke-linecap="round"/>' +
    '<rect x="14" y="6" width="16" height="34" rx="8" fill="#8d5a3a"/>' +
    '<path d="M40 118C40 80 52 70 56 40" stroke="#6fae4e" stroke-width="4" stroke-linecap="round" fill="none"/>' +
    (flip ? '</g>' : ''));
  const sprout = (left, bottom) => item('scene__sprout', left, bottom, '34px', '0 0 34 40',
    '<path d="M17 40V16" stroke="#6fae4e" stroke-width="3" stroke-linecap="round"/>' +
    '<path d="M17 26C8 26 4 18 4 12c8 0 13 6 13 14Zm0 0c9 0 13-8 13-14-8 0-13 6-13 14Z" fill="#7cc86a"/>');

  // ===== Что растёт на холмах — по теме и сезону =====
  let items = '';
  const flowers = (a, b, c, d) =>
    flower(a, '23%', '5%', '36px') + flower(b, '29%', '8.5%', '28px') + flower(c, '66%', '6%', '36px') + flower(d, '72%', '9.5%', '28px');
  if (name === 'meadow' || name === 'pond' || name === 'garden' || name === 'sky') {
    items = tree('#58b368', '2.5%', '11%', '124px') + tree('#6cc47a', '87%', '12%', '98px') +
      bush('#6cc47a', '13%', '6%', '110px') + bush('#58b368', '79%', '5%', '130px') +
      flowers('#ff8fc7', '#ffffff', '#ffb344', '#ff8fc7');
  }
  if (name === 'garden') {
    items += [10, 22, 34, 46, 58, 70, 82].map((x) => sprout(x + '%', '9.5%')).join('') +
      [16, 28, 40, 52, 64, 76, 88].map((x) => sprout(x + '%', '3%')).join('');
  }
  if (name === 'pond') items += reed('2%', false) + reed('94%', true);
  if (name === 'night') {
    items = tree('#2f4a7a', '2.5%', '11%', '124px') + tree('#3a5a8f', '87%', '12%', '98px') + bush('#3a5a8f', '79%', '5%', '130px');
  }
  if (name === 'home') {
    if (season === 'winter') {
      items = fir('#3f8a63', '4%', '9%', '112px') + fir('#4a9a70', '12%', '13%', '78px') + snowman('84%', '9%') + fir('#3f8a63', '92%', '12%', '96px');
    } else if (season === 'spring') {
      items = tree('#7cc86a', '2.5%', '11%', '124px') + tree('#8fd67a', '87%', '12%', '98px') +
        bush('#8fd67a', '13%', '6%', '110px') + flowers('#ff8fc7', '#ffffff', '#c084fc', '#ffb344');
    } else if (season === 'summer') {
      items = tree('#4ea35c', '2.5%', '11%', '124px') + tree('#58b368', '87%', '12%', '98px') +
        bush('#4ea35c', '13%', '6%', '110px') + sunflower('77%', '6%') + sunflower('84%', '9%');
    } else {
      items = tree('#e8a33d', '2.5%', '11%', '124px') + tree('#d98b3a', '87%', '12%', '98px') +
        bush('#d98b3a', '13%', '6%', '110px') + bush('#e8a33d', '79%', '5%', '130px');
    }
  }

  const fireflies = `<div class="scene__fireflies">${[[10, 30], [22, 44], [36, 26], [50, 40], [64, 30], [78, 44], [90, 34]]
    .map(([x, y], i) => `<i style="--x:${x}%;--y:${y}%;--t:${i * 0.9}s"></i>`).join('')}</div>`;

  const el = document.createElement('div');
  el.className = `scene scene--${name}`;
  el.dataset.season = name === 'home' ? season : '';
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML =
    sun + moon + starDots + rainbow +
    `<div class="scene__clouds">${CLOUDS.map(([x, y, s, d]) => cloud(x, y, s, d)).join('')}</div>` +
    '<div class="scene__light scene__light--l"></div><div class="scene__light scene__light--r"></div>' +
    '<div class="scene__curtain scene__curtain--l"></div><div class="scene__curtain scene__curtain--r"></div><div class="scene__valance"></div>' +
    ground +
    '<div class="scene__soil"><i></i><i></i><i></i></div><div class="scene__water"></div>' +
    '<div class="scene__floor"></div><div class="scene__rug"></div>' +
    `<div class="scene__items">${items}</div>` + fireflies;
  body.insertBefore(el, body.firstChild);

  // Погода на хабе — по сезону
  if (name === 'home') FX.setWeather(season === 'winter' ? 'snow' : season === 'autumn' ? 'leaves' : season === 'spring' ? 'petals' : null);
})();

// ===== Переход между страницами =====
// Хаб и игры — отдельные страницы. Перед уходом страница мягко растворяется,
// чтобы переход не выглядел миганием. Ссылки без JS работают как обычно.
(function pageTransitions() {
  if (!window.gsap) return;
  const PAGES = 'main, .win';
  document.addEventListener('click', (e) => {
    const a = e.target.closest && e.target.closest('a[href]');
    if (!a || e.defaultPrevented || a.target === '_blank' || e.metaKey || e.ctrlKey) return;
    const href = a.getAttribute('href');
    if (!href || /^(https?:|#|javascript:)/i.test(href)) return;
    e.preventDefault();
    if (typeof Music !== 'undefined') Music.stop(0.15);
    let gone = false;
    const go = () => {
      if (gone) return;
      gone = true;
      window.location.href = href;
    };
    if (a.classList.contains('tile')) {
      gsap.fromTo(a, { scale: 1 }, { scale: 0.88, duration: 0.16, ease: 'power2.in' });
    }
    gsap.to(PAGES, { opacity: 0, scale: 0.97, duration: 0.16, ease: 'power1.in', onComplete: go });
    setTimeout(go, 450); // страховка: уйдём на другую страницу, даже если анимация не доиграла
  });
  // Возврат кнопкой «назад» из кэша страницы: вернуть прозрачность
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) gsap.set(PAGES, { clearProps: 'all' });
  });
})();
