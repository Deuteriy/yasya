// ===== Общее ядро для всех игр: звук, речь, прогресс, экраны =====

// ===== Настройки =====
const Settings = {
  soundOn() {
    try {
      return localStorage.getItem('yasya.settings.sound') !== 'off';
    } catch {
      return true;
    }
  },
  setSound(on) {
    try {
      localStorage.setItem('yasya.settings.sound', on ? 'on' : 'off');
    } catch {}
  },
  // фоновая музыка — отдельный тумблер, от звуков не зависит
  musicOn() {
    try {
      return localStorage.getItem('yasya.settings.music') !== 'off';
    } catch {
      return true;
    }
  },
  setMusic(on) {
    try {
      localStorage.setItem('yasya.settings.music', on ? 'on' : 'off');
    } catch {}
  },
  voiceURI() {
    try {
      return localStorage.getItem('yasya.settings.voice') || '';
    } catch {
      return '';
    }
  },
  setVoice(uri) {
    try {
      localStorage.setItem('yasya.settings.voice', uri);
    } catch {}
  },
};

// iOS блокирует звук до первого пользовательского касания.
// AudioContext создаём лениво и возобновляем на первом тапе.
let _audioCtx = null;

function getAudioCtx() {
  if (!_audioCtx) {
    _audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  }
  if (_audioCtx.state === 'suspended') {
    _audioCtx.resume();
  }
  return _audioCtx;
}

// Однократная разблокировка звука на всей странице
(function unlockAudioOnFirstTouch() {
  const unlock = () => {
    getAudioCtx();
    window.removeEventListener('touchstart', unlock);
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('mousedown', unlock);
  };
  window.addEventListener('touchstart', unlock, { passive: true });
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('mousedown', unlock);
})();

// Контекст может заснуть и позже (свернули приложение, отработал синтез речи)
// — будим его на любом касании, иначе замолчит и музыка.
function wakeAudio() {
  if (_audioCtx && _audioCtx.state !== 'running') _audioCtx.resume().catch(() => {});
}
window.addEventListener('pointerdown', wakeAudio, { passive: true });

// iOS: контекст может «засыпать» (например, после синтеза речи, который
// перехватывает аудиосессию) — перед каждым звуком убеждаемся, что он запущен.
async function ensureAudio() {
  const ctx = getAudioCtx();
  if (ctx.state !== 'running') {
    try {
      await ctx.resume();
    } catch {}
  }
  return ctx;
}

// ===== Звуки: синтез на WebAudio, без файлов =====

// Общая шина: один узел громкости на все синтезированные звуки и музыку.
// Компрессор не нужен: уровни подобраны так, что даже фанфары победы дают
// пик -7 дБ, а с другими звуками сумма не доходит до перегрузки.
let _bus = null;
function getBus(ctx) {
  if (!_bus) {
    _bus = ctx.createGain();
    _bus.gain.value = 0.9;
    _bus.connect(ctx.destination);
  }
  return _bus;
}

// Колокольчик: несколько синусоид с быстрым затуханием — мягкий звон, а не «пик»
function bell(ctx, dest, freq, at, dur, vol) {
  const partials = [[1, 1, 1], [2, 0.2, 0.45], [3, 0.07, 0.28]];
  partials.forEach(([k, amp, len]) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = freq * k;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(vol * amp, at + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + dur * len);
    osc.connect(gain);
    gain.connect(dest);
    osc.start(at);
    osc.stop(at + dur * len + 0.03);
  });
}

// «Блюп»: короткий синус со скольжением вверх. Высота чуть плавает,
// чтобы быстрые нажатия не строчили одним и тем же тоном.
function bloop(ctx, dest, at, vol) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  const f = 420 * (0.88 + Math.random() * 0.24);
  osc.frequency.setValueAtTime(f, at);
  osc.frequency.exponentialRampToValueAtTime(f * 1.7, at + 0.09);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(vol, at + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.13);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(at);
  osc.stop(at + 0.16);
}

// Мягкое «ой-ой»: две ноты вниз через низкочастотный фильтр, без резкости
function uhOh(ctx, dest, t) {
  [392, 311.1].forEach((f, i) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    osc.type = 'triangle';
    osc.frequency.value = f;
    lp.type = 'lowpass';
    lp.frequency.value = 1100;
    const at = t + i * 0.19;
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.3, at + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.2);
    osc.connect(lp);
    lp.connect(gain);
    gain.connect(dest);
    osc.start(at);
    osc.stop(at + 0.23);
  });
}

// Три варианта «блеска» до-мажорной пентатоники — чередуются, чтобы не приедаться
const SUCCESS_TAKES = [
  [1046.5, 1318.5, 1568],
  [1174.7, 1568, 1760],
  [1318.5, 1568, 2093],
];
// Звёзды прогресса звенят всё выше
const STAR_NOTES = [1046.5, 1174.7, 1318.5, 1568, 1760, 2093];
let _successTake = 0;

// kind: 'pop' | 'success' | 'fail' | 'star' | 'win'
// step — какая по счёту звезда (для 'star')
const _lastSound = {};
async function playSound(kind = 'pop', step) {
  if (!Settings.soundOn()) return;
  // троттлинг: дети тыкают очень быстро — не очередиями же играть
  const stamp = performance.now();
  if (_lastSound[kind] && stamp - _lastSound[kind] < 200) return;
  _lastSound[kind] = stamp;
  try {
    const ctx = await ensureAudio();
    const out = getBus(ctx);
    const t = ctx.currentTime + 0.005;
    if (kind === 'pop') {
      bloop(ctx, out, t, 0.32);
    } else if (kind === 'success') {
      const take = SUCCESS_TAKES[_successTake++ % SUCCESS_TAKES.length];
      take.forEach((f, i) => bell(ctx, out, f, t + i * 0.07, 0.6, 0.26));
    } else if (kind === 'fail') {
      uhOh(ctx, out, t);
    } else if (kind === 'star') {
      // тише «успеха»: это второй звонок в связке, звезда уже летит в гнездо
      const note = STAR_NOTES[(step || 0) % STAR_NOTES.length];
      bell(ctx, out, note, t, 0.7, 0.16);
    } else if (kind === 'win') {
      // фанфары: восходящее арпеджио + аккорд + блеск сверху
      [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => bell(ctx, out, f, t + i * 0.09, 0.7, 0.3));
      [1046.5, 1318.5, 1568].forEach((f) => bell(ctx, out, f, t + 0.42, 1.5, 0.15));
      [1568, 2093, 2637].forEach((f, i) => bell(ctx, out, f, t + 0.55 + i * 0.08, 0.9, 0.13));
    }
  } catch (e) {
    // звук — не критичен, игра должна работать и без него
    console.warn('audio:', e);
  }
}

// ===== Фоновая музыка =====
// Одна петля на все игры. Играет тихо; на время голоса и звуков зверей
// приглушается. Стартует только после первого касания (правила iOS).
const Music = (() => {
  const FILE = new URL('../assets/music/game.mp3', document.currentScript.src).href;
  // Записи голоса тихие (среднее около -37 дБ), поэтому музыка — заметно ниже
  // голоса, а не «просто тихо»: -46 дБ обычно и -58 дБ, пока говорит голос.
  // LEVEL — единственное число, которое стоит подстроить на слух:
  // 0.09 будет в два раза громче, 0.02 — в два раза тише.
  const LEVEL = 0.045; // обычная громкость
  const DUCK = 0.012; // пока говорит голос
  // Какой кусок файла крутить (секунды): мелодия целиком вместе с тихим
  // финалом. Точки петли — единственное, что придётся подобрать руками,
  // если заменить трек на другой (см. README).
  const LOOP = { start: 0, end: 63 };
  let ctx = null;
  let gain = null;
  let src = null;
  let buffer = null;
  let loading = null;
  let want = false;
  let ducks = 0;
  let missing = false; // файла нет — больше не пробуем

  const level = () => (want ? (ducks ? DUCK : LEVEL) : 0);

  function apply(fast) {
    if (!gain || !ctx) return;
    const g = gain.gain;
    g.cancelScheduledValues(ctx.currentTime);
    g.setTargetAtTime(level(), ctx.currentTime, fast ? 0.05 : 0.4);
  }

  async function load() {
    if (buffer) return buffer;
    if (missing) throw new Error('music file missing');
    if (!loading) {
      loading = (async () => {
        const res = await fetch(FILE);
        if (!res.ok) {
          missing = true;
          throw new Error('music file missing: ' + res.status);
        }
        const data = await res.arrayBuffer();
        // Форма с колбэками — работает и на старых Safari. Промис, который браузер
        // возвращает при этом сам, гасим: иначе его отказ висит «необработанным».
        buffer = await new Promise((res2, rej) => {
          const p = ctx.decodeAudioData(data, res2, rej);
          if (p && p.catch) p.catch(() => {});
        });
        return buffer;
      })();
      loading.catch(() => (loading = null)); // неудача — можно попробовать снова
    }
    return loading;
  }

  async function play() {
    want = true;
    if (!Settings.musicOn()) return;
    try {
      ctx = await ensureAudio();
      const buf = await load();
      if (!want || src || !Settings.musicOn()) return; // успели выключить
      gain = ctx.createGain();
      gain.gain.value = 0.0001;
      gain.connect(getBus(ctx));
      src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      // точки — только внутри файла, иначе браузер молча крутит его целиком
      if (LOOP.start < LOOP.end && LOOP.end < buf.duration) {
        src.loopStart = LOOP.start;
        src.loopEnd = LOOP.end;
      }
      src.connect(gain);
      src.start();
      apply(false);
    } catch (e) {
      // нет файла или не декодировался — игра живёт без музыки
      console.warn('music:', e);
    }
  }

  function stop(fade = 0.2) {
    want = false;
    const gone = src;
    const g = gain;
    src = null;
    gain = null;
    if (g && ctx) {
      g.gain.cancelScheduledValues(ctx.currentTime);
      g.gain.setValueAtTime(Math.max(0.0001, g.gain.value), ctx.currentTime);
      g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + fade);
    }
    setTimeout(() => {
      try {
        if (gone) gone.stop();
      } catch {}
      if (gone) gone.disconnect();
      if (g) g.disconnect();
    }, (fade + 0.1) * 1000);
  }

  // Приглушить, пока играет чужой звук. Возвращает функцию «отпустить»:
  // звуки могут перекрываться, поэтому считаем их и не боимся лишних вызовов.
  function duck() {
    ducks++;
    apply(true);
    let done = false;
    return () => {
      if (done) return;
      done = true;
      ducks = Math.max(0, ducks - 1);
      apply(false);
    };
  }

  return { play, stop, duck, playing: () => !!src };
})();

// ===== Речь: готовые записи голосом (assets/voice), синтез — запасной вариант =====
// Файлы сгенерированы клоном голоса (voicegen/batch_yasya.py).
// Имя файла = FNV-1a-хэш фразы (hex) — одинаково вычисляется в JS и генераторе.

const VOICE_BASE = (() => {
  try {
    return new URL('../assets/voice/', document.currentScript.src).href;
  } catch {
    return '';
  }
})();

function fnv1a(text) {
  let h = 0x811c9dc5;
  for (const b of new TextEncoder().encode(text)) {
    h = Math.imul(h ^ b, 16777619) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

const voiceMiss = new Set(); // фразы без файла — сразу синтез, без лишних 404
let _voiceAudio = null;

// Синтез речи (системный голос) — запасной вариант
function ttsSpeak(text) {
  try {
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    // голос, выбранный в панели родителей (пусто = системный по умолчанию)
    const uri = Settings.voiceURI();
    if (uri) {
      const v = speechSynthesis.getVoices().find((x) => x.voiceURI === uri);
      if (v) {
        u.voice = v;
        u.lang = v.lang;
      }
    }
    if (!u.lang) u.lang = 'ru-RU';
    u.rate = 0.9;
    u.pitch = 1.05;
    speechSynthesis.speak(u);
  } catch (e) {
    console.warn('tts:', e);
  }
}

async function speak(text) {
  if (!Settings.soundOn() || !text) return;
  if (_voiceAudio) {
    _voiceAudio.pause();
    _voiceAudio = null;
  }
  if (!voiceMiss.has(text)) {
    const a = new Audio(VOICE_BASE + fnv1a(text) + '.mp3');
    _voiceAudio = a;
    const release = Music.duck();
    // запись голоса на iPad может усыпить контекст — по её конце будим, чтобы музыка не замолкала до следующего тапа
    ['ended', 'error', 'pause'].forEach((ev) => {
      a.addEventListener(ev, release);
      a.addEventListener(ev, wakeAudio);
    });
    try {
      await a.play();
      return;
    } catch (e) {
      release();
      if (_voiceAudio === a) _voiceAudio = null;
      // перебили новой фразой — эту договаривать не надо
      if (e && e.name === 'AbortError') return;
      // файла нет (404/формат) — запоминаем и больше не пробуем;
      // блокировку автоплея (NotAllowedError) не кэшируем
      if (e && e.name === 'NotSupportedError') voiceMiss.add(text);
    }
  }
  ttsSpeak(text);
}

// Играет аудиофайл; onEnd — по ended/error/страховочному таймауту.
// Общая для игр с последовательностями «звук → имя».
function playSeq(src, onEnd, maxMs = 6000) {
  const a = new Audio(src);
  let done = false;
  const release = Music.duck();
  const fin = () => {
    if (done) return;
    done = true;
    release();
    if (onEnd) onEnd();
  };
  a.addEventListener('ended', fin);
  a.addEventListener('error', fin);
  a.addEventListener('ended', wakeAudio);
  a.addEventListener('error', wakeAudio);
  setTimeout(fin, maxMs);
  a.play().catch(fin);
}

// ===== Сохранение прогресса (ключи вида yasya.<game>.<key>) =====
const Progress = {
  get(game, key, def = 0) {
    try {
      return Number(localStorage.getItem(`yasya.${game}.${key}`) ?? def);
    } catch {
      return def;
    }
  },
  add(game, key, amount = 1) {
    try {
      const val = this.get(game, key) + amount;
      localStorage.setItem(`yasya.${game}.${key}`, String(val));
      return val;
    } catch {
      return 0;
    }
  },
  reset() {
    try {
      Object.keys(localStorage)
        .filter((k) => k.startsWith('yasya.'))
        .forEach((k) => localStorage.removeItem(k));
    } catch {}
  },
};

// ===== Стикеры =====
// За каждую победу — новый стикер в альбом (games/stickers).
// Набор фиксированный, собирается по одному, пока не кончится.
const STICKERS = [
  '🦄', '🐙', '🐬', '🐳', '🐢', '🐧', '🐯', '🐘', '🐨', '🐼', '🦊', '🐝',
  '🐊', '🦖', '🌈', '🌙', '⭐', '🎉', '🎁', '🎈', '🧸', '🪁', '🎠', '🚀',
  '🚂', '⛵', '🍭', '🍩', '🍧', '🧁', '🍉', '🍒', '🎨', '🎵', '👑', '🏆',
];
const Stickers = {
  owned() {
    try {
      return JSON.parse(localStorage.getItem('yasya.stickers.owned') || '[]');
    } catch {
      return [];
    }
  },
  // выдаёт ещё не собранный стикер или null, если альбом полон
  grant() {
    const have = this.owned();
    const left = STICKERS.map((_, i) => i).filter((i) => !have.includes(i));
    if (!left.length) return null;
    const i = left[Math.floor(Math.random() * left.length)];
    have.push(i);
    try {
      localStorage.setItem('yasya.stickers.owned', JSON.stringify(have));
    } catch {}
    return { i, e: STICKERS[i], total: have.length };
  },
};

// ===== Экран победы =====
const WIN_TITLES = ['Молодец!', 'Умница!', 'Отлично!', 'Вот это да!'];

// onAgain — перезапуск игры. Каждая победа даёт звезду и новый стикер.
function showWin({ homeUrl = '../../index.html', onAgain } = {}) {
  const game = document.body.dataset.game || '';
  const stars = Progress.add('global', 'stars', 1);
  if (game) Progress.add(game, 'wins', 1);
  playSound('win');
  // эффекты живут в fx.js; если он не загрузился — праздник просто без искр
  const fx = typeof FX !== 'undefined' ? FX : null;
  if (fx) {
    fx.confetti();
    fx.starRain();
  }

  const sticker = Stickers.grant();
  const over = document.createElement('div');
  over.className = 'win';
  over.innerHTML = `
    <div class="win__card">
      <div class="win__emoji">🏆</div>
      <div class="win__title">${WIN_TITLES[Math.floor(Math.random() * WIN_TITLES.length)]}</div>
      <div class="win__stars">⭐ всего: ${stars}</div>
      <a class="win__sticker" href="../stickers/index.html">
        <small>${sticker ? 'Новый стикер!' : 'Все стикеры собраны!'}</small>
        <span class="sticker">${sticker ? sticker.e : '🏅'}</span>
        <small>${sticker ? `${sticker.total} из ${STICKERS.length}` : ''}</small>
      </a>
      <button class="btn win__btn">🔁 Ещё раз</button>
      <a class="btn win__btn" href="${homeUrl}">🏠 Домой</a>
    </div>`;
  document.body.appendChild(over);

  if (sticker && fx) {
    // стикер появляется с задержкой — сначала трофей, потом сюрприз
    setTimeout(() => {
      const s = over.querySelector('.sticker');
      if (!s || !over.isConnected) return;
      const r = s.getBoundingClientRect();
      fx.sparks(r.left + r.width / 2, r.top + r.height / 2, 16);
    }, 1050);
  }

  over.querySelector('.win__btn').addEventListener('click', () => {
    over.remove();
    if (onAgain) onAgain();
  });
}

// Стартовый экран с большой кнопкой.
// iOS разрешает озвучку только после касания: тап по кнопке разблокирует
// речь, поэтому задание звучит уже в первом раунде, а не со второго.
// music: false — в играх, где звук и есть задание (фоном он мешает).
function showStart({ emoji = '▶️', label = 'Играть', title = '', onStart, music = true } = {}) {
  document.body.classList.add('is-waiting');
  const over = document.createElement('div');
  over.className = 'start';
  over.innerHTML = `
    <div class="start__badge">${emoji}</div>
    ${title ? `<div class="start__title">${title}</div>` : ''}
    <button class="start__btn">${label}</button>`;
  document.body.appendChild(over);
  over.querySelector('.start__btn').addEventListener('click', () => {
    over.remove();
    document.body.classList.remove('is-waiting');
    playSound('pop');
    if (music) Music.play();
    if (onStart) onStart();
  });
}

// Конфетти: старое имя оставлено — его знает пианино
function confetti() {
  if (typeof FX !== 'undefined') FX.confetti();
}

// ===== Утилита =====
function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ===== Drag-and-drop на Pointer Events =====
// Нативный HTML5 DnD не работает с тачем в iOS Safari, поэтому свой.
// makeDraggable(el, { canDrag, onDrop }): onDrop(target, el, offset) вызывается
// при отпускании; target — ближайший предок с классом .drop-target под
// пальцем или null. Просто тап (без движения) в onDrop не попадает.
// Если onDrop вернёт true — игра сама распорядилась элементом
// (например, унесла его в корзину), и на место мы его не возвращаем.
function makeDraggable(el, { canDrag, onDrop } = {}) {
  el.style.touchAction = 'none';
  el.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (canDrag && !canDrag()) return;
    e.preventDefault();
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
    let dragging = false;
    let target = null;
    let x = e.clientX;
    let y = e.clientY;
    const x0 = x;
    const y0 = y;

    const setHot = (t) => {
      if (target === t) return;
      if (target) target.classList.remove('drop-hot');
      target = t;
      if (target) target.classList.add('drop-hot');
    };
    const move = (ev) => {
      x = ev.clientX;
      y = ev.clientY;
      if (!dragging && Math.hypot(x - x0, y - y0) > 8) {
        dragging = true;
        el.classList.add('is-dragging');
      }
      if (!dragging) return;
      el.style.transform = `translate(${x - x0}px, ${y - y0}px) scale(1.08)`;
      // спрячем от hit-теста, чтобы найти клетку под пальцем
      el.style.pointerEvents = 'none';
      const hit = document.elementFromPoint(x, y);
      el.style.pointerEvents = '';
      setHot(hit ? hit.closest('.drop-target') : null);
    };
    const up = () => {
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      const drop = target; // цель надо сохранить до очистки подсветки
      const offset = { dx: x - x0, dy: y - y0 };
      setHot(null);
      el.classList.remove('is-dragging');
      const handled = dragging && onDrop && onDrop(drop, el, offset) === true;
      if (handled) return;
      // плавно вернуть на место (если игра не переместила сама)
      el.style.transition = 'transform .25s ease';
      el.style.transform = '';
      setTimeout(() => (el.style.transition = ''), 300);
    };
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
  });
}

// Service Worker: офлайн-режим после первой загрузки.
// Путь считаем от src этого скрипта (js/core.js) — работает с любой глубины страниц.
// На localhost не включаем, чтобы правки при разработке были видны сразу;
// офлайн тестируем на задеплоенном URL.
(function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1') return;
  const script = document.currentScript;
  if (!script || !script.src) return;
  const swUrl = new URL('../sw.js', script.src).href;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register(swUrl).catch((e) => console.warn('sw:', e));
  });
})();
