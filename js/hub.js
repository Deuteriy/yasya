// Логика хаба: звук нажатия, значки звёзд и панель для родителей

const tiles = document.querySelectorAll('.tile');

// Плитки появляются по очереди; на сыгранных играх — сколько раз прошли
tiles.forEach((tile, i) => {
  tile.style.animationDelay = 0.05 + i * 0.045 + 's';
  // Появилась — анимация снята. Иначе «привет» из fx.js (класс .fx-busy на миг
  // отключает анимацию) заставил бы плитку выскочить заново — каждые пару секунд.
  tile.addEventListener('animationend', () => (tile.style.animation = 'none'), { once: true });
  const wins = Progress.get(tile.dataset.game, 'wins');
  if (wins > 0) {
    const badge = document.createElement('span');
    badge.className = 'tile__badge';
    badge.textContent = '⭐' + wins;
    tile.appendChild(badge);
  }
  tile.addEventListener('click', () => playSound('pop'));
});

// ===== Панель для родителей =====
const title = document.getElementById('title');
let pressTimer = null;

title.addEventListener('pointerdown', () => {
  pressTimer = setTimeout(openPanel, 800);
});
['pointerup', 'pointerleave', 'pointercancel'].forEach((ev) =>
  title.addEventListener(ev, () => clearTimeout(pressTimer))
);

function openPanel() {
  if (document.querySelector('.panel')) return;

  const panel = document.createElement('div');
  panel.className = 'panel';
  panel.innerHTML = `
    <div class="panel__card">
      <div class="panel__title">Родителям</div>
      <div class="panel__row">
        <span>🔊 Звук</span>
        <button class="switch ${Settings.soundOn() ? 'on' : ''}" id="sound"></button>
      </div>
      <div class="panel__row">
        <span>🎵 Музыка</span>
        <button class="switch ${Settings.musicOn() ? 'on' : ''}" id="music"></button>
      </div>
      <div class="panel__row">
        <span>🗣 Голос</span>
        <select class="select" id="voice"></select>
      </div>
      <div class="panel__row"><span>⭐ Звёздочек: ${Progress.get('global', 'stars')}</span></div>
      <div class="panel__note">Музыка играет в играх после нажатия «Играть» — в «Повтори», «Пианино», «Звуки» и «Кто сказал?» её нет: там звук и есть задание.</div>
      <div class="panel__note">Музыка: Kevin MacLeod — <a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100768" target="_blank" rel="noopener">«Fluffing a Duck»</a>, лицензия <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a></div>
      <button class="btn" id="reset">🗑 Сбросить прогресс</button>
      <button class="btn" id="close">Закрыть</button>
    </div>`;
  document.body.appendChild(panel);

  // список русских голосов системы (на iPad ещё скачиваются в Настройки → Универсальный доступ)
  const voiceSel = panel.querySelector('#voice');
  const fillVoices = () => {
    const ru = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('ru'));
    voiceSel.innerHTML =
      '<option value="">По умолчанию</option>' +
      ru.map((v) => `<option value="${v.voiceURI}">${v.name}</option>`).join('');
    voiceSel.value = Settings.voiceURI();
    if (!ru.length) {
      voiceSel.innerHTML = '<option value="">Русских голосов нет</option>';
      voiceSel.disabled = true;
    }
  };
  fillVoices();
  speechSynthesis.addEventListener('voiceschanged', fillVoices);
  voiceSel.addEventListener('change', () => {
    Settings.setVoice(voiceSel.value);
    speak('Привет! Это мой голос.'); // сразу послушать выбор
  });

  panel.querySelector('#sound').addEventListener('click', (e) => {
    const on = !Settings.soundOn();
    Settings.setSound(on);
    e.currentTarget.classList.toggle('on', on);
    playSound('pop');
  });

  // тумблер музыки: выключили — сейчас играет или нет, она замолкает
  panel.querySelector('#music').addEventListener('click', (e) => {
    const on = !Settings.musicOn();
    Settings.setMusic(on);
    e.currentTarget.classList.toggle('on', on);
    if (!on) Music.stop(0.3);
    playSound('pop');
  });

  panel.querySelector('#close').addEventListener('click', () => panel.remove());
  panel.addEventListener('click', (e) => {
    if (e.target === panel) panel.remove();
  });

  // сброс в два тапа, чтобы ребёнок случайно не стёр прогресс
  const resetBtn = panel.querySelector('#reset');
  let armed = false;
  resetBtn.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      resetBtn.textContent = 'Точно? Стикеры тоже пропадут';
      return;
    }
    Progress.reset();
    panel.remove();
  });
}
