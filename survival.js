(() => {
  'use strict';

  const engine = window.SURVIVAL_ENGINE;
  const hazardArt = window.SURVIVAL_HAZARD_ART;
  const audio = window.SURVIVAL_AUDIO;
  const records = window.SURVIVAL_RECORDS;
  const canvas = document.querySelector('#survival-canvas');
  if (!canvas || !engine || !hazardArt || !Array.isArray(records)) return;
  const recordsById = new Map(records.map(record => [record.id, record]));

  const ctx = canvas.getContext('2d', {alpha: false});
  const mapArt = new Image();
  mapArt.decoding = 'async';
  let mapTop, mapBottom, mapTrim;
  function updateMapTheme() {
    const styles = getComputedStyle(document.documentElement);
    mapTop = styles.getPropertyValue('--ui-map-top').trim() || '#23332c';
    mapBottom = styles.getPropertyValue('--ui-map-bottom').trim() || '#17231f';
    mapTrim = styles.getPropertyValue('--ui-map-trim').trim() || '#d4c394';
    const art = styles.getPropertyValue('--ui-landscape').trim().match(/^url\(["']?(.*?)["']?\)$/);
    if (!art) return;
    const url = new URL(art[1], document.baseURI).href;
    if (mapArt.src !== url) mapArt.src = url;
    floorDirty = true;
    needsRedraw = true;
  }
  let floorDirty = true;
  let needsRedraw = true;
  mapArt.addEventListener('load', () => { floorDirty = true; needsRedraw = true; });
  updateMapTheme();
  document.addEventListener('ui-theme-change', updateMapTheme);
  const FOG_SCALE = .5;
  const fogCanvas = document.createElement('canvas');
  fogCanvas.width = Math.round(engine.WORLD.width * FOG_SCALE);
  fogCanvas.height = Math.round(engine.WORLD.height * FOG_SCALE);
  const fogCtx = fogCanvas.getContext('2d');
  const memoryCanvas = document.createElement('canvas');
  memoryCanvas.width = fogCanvas.width;
  memoryCanvas.height = fogCanvas.height;
  const memoryCtx = memoryCanvas.getContext('2d');
  // Soft brush for explored ground, scaled to half-res fog buffer for 4x faster compositing.
  const fogBrush = document.createElement('canvas');
  {
    const size = Math.round(engine.FOG.cellSize * 3 * FOG_SCALE);
    fogBrush.width = fogBrush.height = size;
    const b = fogBrush.getContext('2d');
    const g = b.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(.45, 'rgba(0,0,0,.85)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    b.fillStyle = g;
    b.fillRect(0, 0, size, size);
  }
  // The courtyard floor is painted once per theme and reused every frame.
  const floorCanvas = document.createElement('canvas');
  floorCanvas.width = engine.WORLD.width;
  floorCanvas.height = engine.WORLD.height;
  const floorCtx = floorCanvas.getContext('2d');
  const $ = selector => document.querySelector(selector);
  const W = engine.WORLD.width;
  const H = engine.WORLD.height;
  const nameInput = $('#player-name');
  const live = $('[data-game-live]');
  const overlay = name => $(`[data-overlay="${name}"]`);
  const storageKey = 'qi-survival-rank-v1';
  const pressed = new Set();
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const weaponEffects = {
    sword: {color: '#f4e8b4', width: 3, burst: 19, sparks: 4},
    longSword: {color: '#b8e2e0', width: 4, burst: 25, sparks: 5},
    poleaxe: {color: '#fac080', width: 7, burst: 35, sparks: 7},
    spear: {color: '#f0d9a0', width: 4, burst: 22, sparks: 5},
    dualBlades: {color: '#e8f0ff', width: 3, burst: 16, sparks: 3},
    mace: {color: '#f2b46a', width: 8, burst: 34, sparks: 8},
    halberd: {color: '#f5d48e', width: 6, burst: 28, sparks: 6},
    meteor: {color: '#ffcc88', width: 6, burst: 30, sparks: 7},
    crossbow: {color: '#e6d3a0', width: 3, burst: 18, sparks: 3},
    bow: {color: '#ffe3a0', width: 2, burst: 14, sparks: 4},
    guard: {color: '#e9a688', width: 3, burst: 15, sparks: 3}
  };
  const impacts = [];
  let run = null;
  let mode = 'ready';
  let stickPointer = null;
  let stickVector = {x: 0, y: 0};
  let rankRows = [];
  let storageAvailable = true;
  let lastHud = '';
  let lastMessage = '';
  let renderedUpgradeChoices = null;
  let priorFrame = performance.now();
  let dpr = Math.min(window.devicePixelRatio || 1, 1.5);

  const escapeHtml = value => String(value).replace(/[&<>"']/g, character => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
  const formatTime = seconds => {
    const total = Math.max(0, Math.floor(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
  };
  const setLive = message => {
    if (message && message !== lastMessage) {
      live.textContent = message;
      lastMessage = message;
    }
  };
  const gameFullscreenClass = 'is-game-fullscreen';
  const skillButton = $('[data-game-action="rebellion"]');
  const fullscreenButton = $('[data-game-action="toggle-fullscreen"]');
  const setFullscreenLayout = active => {
    document.documentElement.classList.toggle(gameFullscreenClass, active);
    fullscreenButton.textContent = active ? '退出全屏' : '全屏';
  };
  const requestFullscreen = async () => {
    setFullscreenLayout(true);
    if (document.fullscreenElement || !document.documentElement.requestFullscreen) {
      if (!document.documentElement.requestFullscreen) setLive('浏览器未提供全屏接口，已切换到沉浸式全屏布局。');
      return;
    }
    try {
      await document.documentElement.requestFullscreen({navigationUI: 'hide'});
    } catch {
      setLive('浏览器拒绝原生全屏，已切换到沉浸式全屏布局。');
    }
  };
  const exitFullscreen = async () => {
    setFullscreenLayout(false);
    if (document.fullscreenElement && document.exitFullscreen) {
      try { await document.exitFullscreen(); } catch { /* The fallback layout has already been removed. */ }
    }
  };
  const showOnly = selected => {
    for (const name of ['start', 'upgrade', 'pause', 'over']) overlay(name).hidden = name !== selected;
    needsRedraw = true;
  };

  function loadRankings() {
    try {
      const saved = JSON.parse(localStorage.getItem(storageKey) || '[]');
      rankRows = Array.isArray(saved) ? saved.filter(row =>
        row && typeof row.name === 'string' && Number.isFinite(row.score) && Number.isFinite(row.elapsed)
      ).slice(0, 10) : [];
    } catch {
      storageAvailable = false;
      rankRows = [];
    }
    $('[data-storage-note]').textContent = storageAvailable ? '' : '浏览器存储不可用：本局仍可玩，但不能保存排行榜。';
    renderRankings();
  }

  const diffButtons = Array.from(document.querySelectorAll('[data-difficulty]'));
  const diffNoteEl = $('[data-difficulty-note]');
  let selectedDifficulty = 'standard';
  try {
    const savedDiff = localStorage.getItem('qi-survival-diff');
    if (savedDiff && engine.DIFFICULTIES?.[savedDiff]) selectedDifficulty = savedDiff;
  } catch {}
  function setDifficulty(next) {
    if (!engine.DIFFICULTIES?.[next]) return;
    selectedDifficulty = next;
    try { localStorage.setItem('qi-survival-diff', next); } catch {}
    for (const btn of diffButtons) {
      const on = btn.dataset.difficulty === next;
      btn.classList.toggle('is-active', on);
      btn.setAttribute('aria-pressed', String(on));
    }
    if (diffNoteEl) diffNoteEl.textContent = engine.DIFFICULTIES[next].note;
  }
  setDifficulty(selectedDifficulty);

  function renderRankings() {
    const list = $('[data-local-rankings]');
    if (!rankRows.length) {
      list.innerHTML = '<li class="survival-empty-rank">还没有记录。完成一局后会显示前十名。</li>';
      return;
    }
    list.innerHTML = rankRows.slice(0, 10).map((row, index) => {
      const diff = engine.DIFFICULTIES?.[row.difficulty];
      const badge = diff && diff.id !== 'standard'
        ? `<i class="rank-diff-badge ${diff.id === 'nightmare' ? 'is-nightmare' : ''}">${escapeHtml(diff.badge)}</i>`
        : '';
      return `<li>
      <span class="rank-number">${String(index + 1).padStart(2, '0')}</span>
      <span class="rank-name" title="${escapeHtml(row.name)}">${escapeHtml(row.name)}${badge}<small class="rank-meta"> · ${formatTime(row.elapsed)} · ${row.layer}层</small></span>
      <span class="rank-score">${row.score.toLocaleString('zh-CN')}</span>
    </li>`;
    }).join('');
  }

  function saveRun() {
    const row = {
      name: run.name,
      difficulty: run.difficulty || 'standard',
      score: run.score,
      elapsed: run.elapsed,
      layer: run.layer,
      bossKills: run.bossKills,
      timestamp: Date.now()
    };
    if (storageAvailable) {
      try {
        rankRows.push(row);
        rankRows.sort((a, b) => b.score - a.score || b.elapsed - a.elapsed || b.layer - a.layer);
        rankRows = rankRows.slice(0, 10);
        localStorage.setItem(storageKey, JSON.stringify(rankRows));
      } catch {
        storageAvailable = false;
        $('[data-storage-note]').textContent = '浏览器拒绝保存记录，本局分数只在本次页面显示。';
      }
    }
    renderRankings();
  }

  function renderRecordIndex() {
    $('[data-record-count]').textContent = String(records.length);
    $('[data-record-index]').innerHTML = records.map(record => `<li>
      <a href="${escapeHtml(record.source)}">
        <em>${escapeHtml(record.id)}</em><span>${escapeHtml(record.title)}</span>
        <small>${escapeHtml(record.time)} · ${escapeHtml(record.category)} · ${escapeHtml(record.status)}</small>
      </a>
    </li>`).join('');
  }

  function renderLayerHazards() {
    if (!run) {
      $('[data-current-layer-note]').textContent = '每层随机出现 4 种酷刑区。';
      $('[data-current-hazards]').innerHTML = '<li>开局后显示本层类型、伤害和出处。</li>';
      return;
    }
    const encounter = run.layer >= 5
      ? `大将军带领三支分散的将领小队；皇帝半血时召来 ${run.layer - 1} 名将领。`
      : run.layer >= 3 ? '三支将领小队分散巡查。' : '三支追兵小队分散搜索。';
    $('[data-current-layer-note]').textContent = `第 ${run.layer} 层 · ${encounter}地图视野外的物件会隐藏。`;
    $('[data-current-hazards]').innerHTML = run.hazards.map(hazard => {
      const links = hazard.sources.map(id => recordsById.get(id)).filter(Boolean).map(record =>
        `<a href="${escapeHtml(record.source)}" title="${escapeHtml(record.title)}"
          aria-label="史料 ${escapeHtml(record.id)}，${escapeHtml(record.title)}">${escapeHtml(record.id)}</a>`
      ).join(' ');
      return `<li><strong>${escapeHtml(hazard.name)}区</strong>
        <small>生效时 ${hazard.damagePerSecond} 点/秒</small>
        <span class="survival-hazard-sources">史料 ${links}</span></li>`;
    }).join('');
  }

  const dashButtons = Array.from(document.querySelectorAll('[data-game-action="dash"]'));
  const touchDashBtn = $('[data-touch-dash]');
  const rerollButton = $('[data-reroll-btn]');
  const hudEl = {
    layer: $('[data-hud-layer]'),
    level: $('[data-hud-level]'),
    score: $('[data-hud-score]'),
    weapon: $('[data-hud-weapon]'),
    arrows: $('[data-hud-arrows]'),
    strength: $('[data-hud-strength]'),
    strengthVal: $('[data-hud-strength] b'),
    mutiny: $('[data-hud-mutiny]'),
    mutinyVal: $('[data-hud-mutiny] b'),
    hp: $('[data-hud-hp]'),
    hpFill: $('[data-hud-health-fill]'),
    choices: $('[data-upgrade-choices]')
  };
  let lastSkillHud = '';
  let lastDashHud = '';

  function updateSkillSlot() {
    const count = run ? engine.rebellionCount(run.layer) : engine.rebellionCount(1);
    const remaining = run ? Math.max(0, Math.ceil(run.nextRebellionAt - run.elapsed)) : 0;
    const disabled = mode !== 'playing' || run?.phase !== 'playing' || remaining > 0;
    const key = `${count}|${remaining}|${disabled}`;
    if (key !== lastSkillHud) {
      lastSkillHud = key;
      const suffix = remaining ? `${remaining} 秒` : `${count} 人 · Q`;
      skillButton.textContent = `召唤反叛军团 · ${suffix}`;
      skillButton.disabled = disabled;
    }
    const dashRem = run ? Math.max(0, run.nextDashAt - run.elapsed) : 0;
    const dashDisabled = mode !== 'playing' || run?.phase !== 'playing' || dashRem > .04;
    const dashTag = dashRem > .04 ? `${dashRem.toFixed(1)}s` : '空格';
    const dKey = `${dashTag}|${dashDisabled}`;
    if (dKey !== lastDashHud) {
      lastDashHud = dKey;
      for (const btn of dashButtons) {
        btn.disabled = dashDisabled;
        if (btn === touchDashBtn) btn.textContent = dashRem > .04 ? dashRem.toFixed(1) : '疾闪';
        else btn.textContent = `疾闪 · ${dashTag}`;
      }
    }
  }

  function updateHud() {
    updateSkillSlot();
    if (!run) return;
    const weapon = run.player.meleeWeapon ? engine.MELEE_WEAPONS[run.player.meleeWeapon].label : '未拾取';
    const meleeBonus = engine.damageBonus(run, 'sword');
    const bowBonus = engine.damageBonus(run, 'bow');
    const mutiny = run.talents.mutiny;
    const hpCeil = Math.ceil(run.player.hp);
    const next = `${run.layer}|${run.level}|${run.score}|${hpCeil}|${run.player.maxHp}|${weapon}|${run.player.bowAmmo}|${meleeBonus}|${bowBonus}|${mutiny}`;
    if (next === lastHud) return;
    hudEl.layer.textContent = String(run.layer);
    hudEl.level.textContent = String(run.level);
    hudEl.score.textContent = run.score.toLocaleString('zh-CN');
    hudEl.weapon.textContent = weapon;
    hudEl.arrows.textContent = String(run.player.bowAmmo);
    hudEl.strength.hidden = !meleeBonus;
    if (meleeBonus) hudEl.strengthVal.textContent = meleeBonus === bowBonus
      ? `+${meleeBonus}%` : `近战 +${meleeBonus}% · 弓箭 +${bowBonus}%`;
    hudEl.mutiny.hidden = !mutiny;
    if (mutiny) hudEl.mutinyVal.textContent = `${mutiny} 名/5秒`;
    hudEl.hp.textContent = `${hpCeil} / ${run.player.maxHp}`;
    hudEl.hpFill.style.width = `${Math.max(0, run.player.hp / run.player.maxHp * 100)}%`;
    hudEl.hpFill.style.background = run.player.hp / run.player.maxHp <= .3
      ? 'linear-gradient(90deg,#a34e40,#d2765a)'
      : 'linear-gradient(90deg,#93a273,#d6b878)';
    lastHud = next;
  }

  function renderUpgradeChoices() {
    const choices = hudEl.choices;
    if (!run?.upgradeChoices?.length) {
      if (choices.childElementCount) choices.replaceChildren();
      renderedUpgradeChoices = null;
      return;
    }
    if (rerollButton) {
      const left = run.rerollsLeft || 0;
      rerollButton.disabled = left <= 0;
      rerollButton.textContent = left > 0 ? `换一批天赋（本层免费 ${left} 次 · R）` : '本层换一批已用完';
    }
    if (renderedUpgradeChoices === run.upgradeChoices) return;
    const ranks = {basic: '基础加成', common: '普通天赋', rare: '稀有天赋', epic: '史诗天赋', legendary: '传说天赋'};
    choices.innerHTML = run.upgradeChoices.map((choice, idx) => {
      const count = (choice.rarity === 'basic' ? run.upgrades : run.talents)[choice.id];
      return `<button type="button" data-game-upgrade="${escapeHtml(choice.id)}" class="talent-${escapeHtml(choice.rarity)}">
        <small>${ranks[choice.rarity]} · ${idx + 1}</small><strong>${escapeHtml(choice.title)}</strong>
        <span>${escapeHtml(choice.description)}</span>
        ${count ? `<span class="talent-stack">已选 ${count} 点</span>` : ''}
      </button>`;
    }).join('');
    renderedUpgradeChoices = run.upgradeChoices;
  }

  const swapButton = $('[data-swap]');
  let swapShown = null;
  function updateSwapButton() {
    const item = run?.phase === 'playing' ? run.swapCandidate : null;
    const key = item ? item.type : '';
    if (key === swapShown) return;
    swapShown = key;
    swapButton.hidden = !item;
    if (item) $('[data-swap-label]').textContent = `换${engine.MELEE_WEAPONS[item.type].label}`;
  }

  function resetHud() {
    updateSkillSlot();
    $('[data-hud-layer]').textContent = '—';
    $('[data-hud-level]').textContent = '—';
    $('[data-hud-score]').textContent = '0';
    $('[data-hud-weapon]').textContent = '未拾取';
    $('[data-hud-arrows]').textContent = '0';
    $('[data-hud-strength]').hidden = true;
    $('[data-hud-mutiny]').hidden = true;
    $('[data-hud-hp]').textContent = '125 / 125';
    $('[data-hud-health-fill]').style.width = '100%';
    lastHud = '';
  }

  function startGame() {
    const name = Array.from(nameInput.value.trim().replace(/[\u0000-\u001f\u007f]/g, '')).slice(0, 16).join('');
    if (!name) {
      nameInput.setCustomValidity('请先输入玩家名称。');
      nameInput.reportValidity();
      nameInput.focus();
      return;
    }
    nameInput.setCustomValidity('');
    try {
      const seed = crypto.getRandomValues(new Uint32Array(1))[0];
      run = engine.createRun(name, seed, selectedDifficulty);
    } catch (error) {
      setLive(error.message || '游戏数据未能加载，请刷新页面后重试。');
      return;
    }
    mode = 'playing';
    impacts.length = 0;
    particles.length = 0;
    floaters.length = 0;
    rings.length = 0;
    eventState = null;
    audio?.setPlaying(true, {restart: true});
    requestFullscreen();
    pressed.clear();
    stickVector = {x: 0, y: 0};
    $('[data-game-action="pause"]').disabled = false;
    showOnly(null);
    renderUpgradeChoices();
    lastMessage = '';
    updateHud();
    renderLayerHazards();
    setLive(run.message);
    canvas.focus({preventScroll: true});
  }

  function endGame() {
    swapButton.hidden = true; swapShown = null;
    if (mode === 'over') return;
    mode = 'over';
    rebellionBufferUntil = 0; dashBufferUntil = 0; swapBufferUntil = 0;
    updateSkillSlot();
    audio?.setPlaying(false);
    pressed.clear();
    stickVector = {x: 0, y: 0};
    $('[data-game-action="pause"]').disabled = true;
    saveRun();
    $('[data-final-score]').textContent = run.score.toLocaleString('zh-CN');
    const diffLabel = engine.DIFFICULTIES?.[run.difficulty]?.label || '严酷宫禁';
    const extra = (run.maxCombo >= 5 ? ` · 最高 ${run.maxCombo} 连斩` : '') + (run.perfectDodges ? ` · 极限闪避 ${run.perfectDodges} 次` : '');
    $('[data-final-summary]').textContent = `${diffLabel} · 存活 ${formatTime(run.elapsed)} · 到达第 ${run.layer} 层 · 击退追兵与将领 ${run.enemyKills} 名（其中将领 ${run.generalKills} 名）· 击败大将军 ${run.marshalKills} 名、皇帝 ${run.bossKills} 位${extra}。`;
    showOnly('over');
    setLive(`本局结束，得分 ${run.score}。排行榜只保存到当前浏览器。`);
  }

  // Pause card: this run at a glance plus one play tip taken from the rules.
  const pauseTips = [
    '必须在敌军红线或挥砍将落的毫厘瞬间按空格疾闪，才能触发「极限闪避」强化！',
    '开启「虎贲战鼓」或「军资铜匣」会引来禁军伏兵围堵，血量过低时切勿贸然触碰。',
    '第五层起大将军存活时，虎符会为皇帝减免四成伤害——先斩大将军再战皇帝更稳妥。',
    '回血药每 9.5 秒才刷新一个，场上最多留 2 个，过关不自动回血。',
    '弓手与枪兵会根据你的移动方向预判瞄准，看见红线亮起时记得变向或疾闪。',
    '每层过关选天赋时，都有 1 次免费「换一批（R）」的机会。',
    '危险区伤害极高，看漆牌上的状态珠再进出，切勿在实线红圈中恋战。'
  ];
  let tipIndex = Math.floor(Math.random() * pauseTips.length);
  function renderPauseCard() {
    const stats = $('[data-pause-stats]');
    if (stats && run) {
      const rows = [['层数', `第 ${run.layer} 层`], ['存活', formatTime(run.elapsed)], ['得分', run.score.toLocaleString('zh-CN')], ['体力', `${Math.ceil(run.player.hp)} / ${run.player.maxHp}`]];
      stats.innerHTML = rows.map(([k, v]) => `<div><dt>${k}</dt><dd>${escapeHtml(v)}</dd></div>`).join('');
    }
    const tip = $('[data-pause-tip]');
    if (tip) { tip.textContent = '提示：' + pauseTips[tipIndex]; tipIndex = (tipIndex + 1) % pauseTips.length; }
  }

  function pauseGame() {
    if (mode !== 'playing') return;
    mode = 'paused';
    rebellionBufferUntil = 0; dashBufferUntil = 0; swapBufferUntil = 0;
    updateSkillSlot();
    audio?.setPlaying(false);
    pressed.clear();
    stickVector = {x: 0, y: 0};
    renderPauseCard();
    showOnly('pause');
    setLive('已暂停，暂停期间不计时。');
  }

  function resumeGame() {
    if (mode !== 'paused') return;
    mode = 'playing';
    updateSkillSlot();
    audio?.setPlaying(true);
    showOnly(run?.phase === 'upgrade' ? 'upgrade' : null);
    lastMessage = '';
    setLive(run?.phase === 'upgrade' ? '请从三张天赋中选择一张。' : '继续闯关。');
    canvas.focus({preventScroll: true});
  }

  function resetToReady() {
    mode = 'ready';
    audio?.setPlaying(false);
    impacts.length = 0;
    run = null;
    pressed.clear();
    stickVector = {x: 0, y: 0};
    $('[data-game-action="pause"]').disabled = true;
    renderUpgradeChoices();
    showOnly('start');
    resetHud();
    renderLayerHazards();
    setLive('输入名称后开始。WASD 控制移动；近战自动挥击，弓箭自动瞄准。');
  }

  let swapBufferUntil = 0;
  let rebellionBufferUntil = 0;
  let dashBufferUntil = 0;
  function queueDash() { dashBufferUntil = performance.now() + 140; }
  function queueSwap() { swapBufferUntil = performance.now() + 140; }
  function queueRebellion() { rebellionBufferUntil = performance.now() + 140; }
  function moveVector() {
    let x = stickVector.x, y = stickVector.y;
    if (pressed.has('ArrowLeft') || pressed.has('a') || pressed.has('A')) x--;
    if (pressed.has('ArrowRight') || pressed.has('d') || pressed.has('D')) x++;
    if (pressed.has('ArrowUp') || pressed.has('w') || pressed.has('W')) y--;
    if (pressed.has('ArrowDown') || pressed.has('s') || pressed.has('S')) y++;
    const nowMs = performance.now();
    const dashReady = run && run.elapsed >= (run.nextDashAt || 0) && !run.player.dash;
    const dash = nowMs <= dashBufferUntil && dashReady;
    if (dash) dashBufferUntil = 0;
    const swap = nowMs <= swapBufferUntil && Boolean(run?.swapCandidate);
    if (swap) swapBufferUntil = 0;
    const rebellion = nowMs <= rebellionBufferUntil && Boolean(run && run.elapsed >= run.nextRebellionAt);
    if (rebellion) rebellionBufferUntil = 0;
    return {x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)), dash, swap, rebellion};
  }

  function circle(x, y, radius, fill, stroke, width = 1) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }

  function text(content, x, y, color, size = 12, align = 'center', weight = 500) {
    const scale = canvas.clientWidth > 0 ? W / canvas.clientWidth : 1;
    ctx.fillStyle = color;
    ctx.font = `${weight} ${size * scale}px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    ctx.textAlign = align;
    ctx.textBaseline = 'middle';
    ctx.fillText(content, x, y, 230 * scale);
  }

  function hexToRgb(color) {
    const hex = color.replace('#', '');
    const full = hex.length === 3 ? hex.split('').map(c => c + c).join('') : hex.slice(0, 6);
    const n = parseInt(full, 16);
    return Number.isFinite(n) ? [(n >> 16) & 255, (n >> 8) & 255, n & 255] : [212, 195, 148];
  }

  function buildFloor(scene = 'gate') {
    const f = floorCtx;
    const fScale = Math.min(2, Math.max(1, dpr));
    const fw = Math.round(W * fScale), fh = Math.round(H * fScale);
    if (floorCanvas.width !== fw || floorCanvas.height !== fh) {
      floorCanvas.width = fw;
      floorCanvas.height = fh;
    }
    let seed = 20261121;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    const [tr, tg, tb] = hexToRgb(mapTrim);
    const trim = a => `rgba(${tr},${tg},${tb},${a})`;
    f.setTransform(fScale, 0, 0, fScale, 0, 0);
    const base = f.createLinearGradient(0, 0, 0, H);
    base.addColorStop(0, mapTop);
    base.addColorStop(1, mapBottom);
    f.fillStyle = base;
    f.fillRect(0, 0, W, H);
    if (mapArt.complete && mapArt.naturalWidth) {
      const scale = Math.max(W / mapArt.naturalWidth, H / mapArt.naturalHeight);
      f.globalAlpha = .1;
      f.drawImage(mapArt, (W - mapArt.naturalWidth * scale) / 2, (H - mapArt.naturalHeight * scale) / 2, mapArt.naturalWidth * scale, mapArt.naturalHeight * scale);
      f.globalAlpha = 1;
    }
    // Staggered flagstones with worn, uneven tones.
    const rowH = 48;
    for (let y = 36, row = 0; y < H - 36; y += rowH, row++) {
      let x = 36 - (row % 2) * 34;
      while (x < W - 36) {
        const w = 58 + Math.floor(rand() * 4) * 14;
        const x0 = Math.max(36, x), x1 = Math.min(W - 36, x + w);
        f.fillStyle = trim((.025 + rand() * .045).toFixed(3));
        f.fillRect(x0 + 1, y + 1, x1 - x0 - 2, rowH - 2);
        f.fillStyle = 'rgba(0,0,0,.28)';
        f.fillRect(x0, y + rowH - 1.5, x1 - x0, 1.5);
        f.fillRect(x1 - 1.5, y, 1.5, rowH);
        f.fillStyle = trim(.07);
        f.fillRect(x0 + 1, y + 1, x1 - x0 - 2, 1);
        x += w;
      }
    }
    // Imperial road (御道) along the courtyard axis.
    const road = 128;
    f.fillStyle = 'rgba(0,0,0,.18)';
    f.fillRect(W / 2 - road / 2, 36, road, H - 72);
    f.strokeStyle = trim(.26);
    f.lineWidth = 1.5;
    f.strokeRect(W / 2 - road / 2, 36, road, H - 72);
    f.strokeStyle = trim(.12);
    f.lineWidth = 1;
    f.strokeRect(W / 2 - road / 2 + 7, 36, road - 14, H - 72);
    for (let y = 70; y < H - 60; y += 96) { // carved cloud medallions on the road
      f.beginPath();
      f.ellipse(W / 2, y, 22, 12, 0, 0, Math.PI * 2);
      f.moveTo(W / 2 - 12, y); f.quadraticCurveTo(W / 2 - 4, y - 9, W / 2 + 4, y); f.quadraticCurveTo(W / 2 + 10, y + 7, W / 2 + 14, y - 2);
      f.strokeStyle = trim(.16);
      f.stroke();
    }
    // Speckled grit.
    for (let i = 0; i < 2600; i++) {
      f.fillStyle = rand() > .5 ? trim((rand() * .09).toFixed(3)) : `rgba(0,0,0,${(rand() * .22).toFixed(3)})`;
      f.fillRect(rand() * W, rand() * H, 1 + rand() * 1.4, 1 + rand() * 1.4);
    }
    // Walls and colonnades.
    f.strokeStyle = trim(.48);
    f.lineWidth = 2;
    f.strokeRect(22, 22, W - 44, H - 44);
    f.strokeStyle = trim(.18);
    f.lineWidth = 1;
    f.strokeRect(32, 32, W - 64, H - 64);
    for (const x of scene === 'court' ? [] : [82, W - 82]) {
      for (let y = 60; y < H - 50; y += 82) {
        f.fillStyle = 'rgba(0,0,0,.35)';
        f.beginPath(); f.ellipse(x + 3, y + 5, 13, 7, 0, 0, Math.PI * 2); f.fill();
        f.fillStyle = trim(.2);
        f.beginPath(); f.arc(x, y, 10, 0, Math.PI * 2); f.fill();
        f.strokeStyle = trim(.34);
        f.stroke();
      }
    }
    drawSceneDressing(f, scene, trim, rand);
    drawFloorAccents(f, scene);
    // Vignette: corners fall into shadow.
    const v = f.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .28, W / 2, H / 2, Math.hypot(W, H) * .56);
    v.addColorStop(0, 'rgba(0,0,0,0)');
    v.addColorStop(1, 'rgba(0,0,0,.5)');
    f.fillStyle = v;
    f.fillRect(0, 0, W, H);
    floorDirty = false;
  }

  let builtScene = null;
  function drawFloorAccents(f, scene) {
    const windowLight = {
      gate: [W * .28, .32, .72, '166,215,224'],
      court: [W * .15, .65, .46, '159,209,168'],
      hall: [W * .5, .08, .68, '244,181,100']
    };
    const [x, top, reach, color] = windowLight[scene] || windowLight.gate;
    const y = H * top;
    const glow = f.createRadialGradient(x, y, 12, x, y, H * reach);
    glow.addColorStop(0, `rgba(${color},.22)`);
    glow.addColorStop(1, `rgba(${color},0)`);
    f.fillStyle = glow;
    f.fillRect(0, 0, W, H);

    f.save();
    f.strokeStyle = `rgba(${color},.35)`;
    f.lineWidth = 1.25;
    for (const cornerX of [30, W - 30]) {
      for (const cornerY of [30, H - 30]) {
        const dx = cornerX < W / 2 ? 1 : -1;
        const dy = cornerY < H / 2 ? 1 : -1;
        f.beginPath();
        f.moveTo(cornerX + 42 * dx, cornerY);
        f.lineTo(cornerX, cornerY);
        f.lineTo(cornerX, cornerY + 42 * dy);
        f.moveTo(cornerX + 30 * dx, cornerY + 6 * dy);
        f.lineTo(cornerX + 6 * dx, cornerY + 6 * dy);
        f.lineTo(cornerX + 6 * dx, cornerY + 30 * dy);
        f.stroke();
      }
    }
    f.restore();
  }
  // Edge dressing per floor: 宫门外廊 / 内廷庭院 / 正殿前庭. Kept to the outer band so it never hides play.
  function drawSceneDressing(f, scene, trim, rand) {
    const lacquer = 'rgba(122,38,28,.55)', gold = 'rgba(214,176,98,.5)';
    if (scene === 'gate') {
      // gate towers on the top wall, doors with studs
      for (const cx of [W * .28, W * .72]) {
        f.fillStyle = 'rgba(0,0,0,.35)'; f.fillRect(cx - 62, 6, 124, 30);
        f.fillStyle = lacquer; f.fillRect(cx - 54, 10, 108, 24);
        f.fillStyle = gold;
        for (let i = 0; i < 4; i++) for (let j = 0; j < 9; j++) { f.beginPath(); f.arc(cx - 44 + j * 11, 15 + i * 5.2, 1.1, 0, Math.PI * 2); f.fill(); }
        f.strokeStyle = trim(.45); f.lineWidth = 1.5; f.beginPath(); f.moveTo(cx, 10); f.lineTo(cx, 34); f.stroke();
        f.fillStyle = 'rgba(20,16,12,.8)'; f.beginPath(); f.moveTo(cx - 74, 9); f.quadraticCurveTo(cx, -4, cx + 74, 9); f.lineTo(cx + 66, 13); f.quadraticCurveTo(cx, 2, cx - 66, 13); f.fill();
      }
      // hanging lanterns along the corridor
      for (const x of [82, W - 82]) for (let y = 101; y < H - 60; y += 164) {
        const g = f.createRadialGradient(x, y, 1, x, y, 26); g.addColorStop(0, 'rgba(255,170,90,.32)'); g.addColorStop(1, 'rgba(255,170,90,0)');
        f.fillStyle = g; f.beginPath(); f.arc(x, y, 26, 0, Math.PI * 2); f.fill();
        f.fillStyle = 'rgba(176,58,36,.85)'; f.beginPath(); f.ellipse(x, y, 5.5, 7.5, 0, 0, Math.PI * 2); f.fill();
        f.fillStyle = gold; f.fillRect(x - 3, y - 9, 6, 2); f.fillRect(x - 3, y + 7, 6, 2);
      }
    } else if (scene === 'court') {
      // rockeries and pines in the corners, bronze vats on the long sides
      const rock = (x, y, s) => {
        f.fillStyle = 'rgba(0,0,0,.35)'; f.beginPath(); f.ellipse(x + 4, y + s * .55, s * 1.1, s * .35, 0, 0, Math.PI * 2); f.fill();
        f.fillStyle = 'rgba(96,104,96,.6)'; f.beginPath();
        f.moveTo(x - s, y + s * .5); f.quadraticCurveTo(x - s * 1.1, y - s * .4, x - s * .3, y - s); f.quadraticCurveTo(x + s * .2, y - s * .4, x + s * .5, y - s * .9);
        f.quadraticCurveTo(x + s * 1.1, y - s * .2, x + s, y + s * .5); f.closePath(); f.fill();
        f.strokeStyle = 'rgba(20,24,20,.6)'; f.lineWidth = 1; f.stroke();
        f.fillStyle = 'rgba(10,12,10,.55)';
        for (let i = 0; i < 3; i++) { f.beginPath(); f.ellipse(x - s * .4 + i * s * .4, y - s * .2 + (i % 2) * s * .3, s * .12, s * .18, 0, 0, Math.PI * 2); f.fill(); }
      };
      const pine = (x, y) => {
        f.strokeStyle = 'rgba(60,40,26,.8)'; f.lineWidth = 3; f.beginPath(); f.moveTo(x, y + 18); f.quadraticCurveTo(x - 6, y, x + 4, y - 16); f.stroke();
        f.fillStyle = 'rgba(40,74,52,.7)';
        for (const [dx, dy, r] of [[-10, -10, 11], [8, -16, 12], [0, -26, 9], [14, -4, 8]]) { f.beginPath(); f.ellipse(x + dx, y + dy, r * 1.5, r * .6, 0, 0, Math.PI * 2); f.fill(); }
      };
      rock(70, 78, 20); pine(102, 70); rock(W - 72, H - 76, 22); pine(W - 106, H - 64);
      rock(W - 70, 82, 16); rock(76, H - 80, 17); pine(W - 94, 96);
      for (const x of [74, W - 74]) for (const y of [H * .35, H * .65]) {
        f.fillStyle = 'rgba(0,0,0,.35)'; f.beginPath(); f.ellipse(x + 3, y + 10, 16, 6, 0, 0, Math.PI * 2); f.fill();
        f.fillStyle = 'rgba(92,110,82,.75)'; f.beginPath(); f.ellipse(x, y, 14, 12, 0, 0, Math.PI * 2); f.fill();
        f.strokeStyle = gold; f.lineWidth = 1.2; f.beginPath(); f.ellipse(x, y - 5, 13, 5, 0, 0, Math.PI * 2); f.stroke();
        f.fillStyle = 'rgba(20,30,34,.8)'; f.beginPath(); f.ellipse(x, y - 5, 11, 3.6, 0, 0, Math.PI * 2); f.fill();
      }
    } else {
      // raised hall platform with balustrade along the top, red pillars, incense burners
      f.fillStyle = 'rgba(0,0,0,.32)'; f.fillRect(36, 22, W - 72, 26);
      f.fillStyle = 'rgba(196,186,160,.16)'; f.fillRect(36, 22, W - 72, 20);
      f.strokeStyle = trim(.42); f.lineWidth = 1;
      f.beginPath(); f.moveTo(36, 42); f.lineTo(W - 36, 42); f.stroke();
      for (let x = 44; x < W - 40; x += 22) { f.beginPath(); f.moveTo(x, 24); f.lineTo(x, 42); f.stroke(); f.beginPath(); f.arc(x, 23, 2, 0, Math.PI * 2); f.stroke(); }
      // stairs in the middle of the platform
      for (let i = 0; i < 5; i++) { f.fillStyle = `rgba(210,196,160,${.1 + i * .03})`; f.fillRect(W / 2 - 70 + i * 3, 24 + i * 5, 140 - i * 6, 4); }
      for (const x of [82, W - 82]) for (let y = 60; y < H - 50; y += 82) {
        f.fillStyle = 'rgba(150,40,30,.5)'; f.beginPath(); f.arc(x, y, 7, 0, Math.PI * 2); f.fill();
      }
      for (const x of [W / 2 - 110, W / 2 + 110]) {
        const y = 74;
        f.fillStyle = 'rgba(0,0,0,.4)'; f.beginPath(); f.ellipse(x + 3, y + 10, 18, 6, 0, 0, Math.PI * 2); f.fill();
        f.fillStyle = 'rgba(120,98,60,.85)'; f.beginPath(); f.ellipse(x, y, 13, 10, 0, 0, Math.PI * 2); f.fill();
        f.fillRect(x - 9, y + 6, 3, 7); f.fillRect(x + 6, y + 6, 3, 7);
        f.strokeStyle = gold; f.lineWidth = 1; f.beginPath(); f.ellipse(x, y - 4, 10, 3.5, 0, 0, Math.PI * 2); f.stroke();
        f.strokeStyle = 'rgba(220,210,190,.18)'; f.lineWidth = 2;
        f.beginPath(); f.moveTo(x, y - 8); f.bezierCurveTo(x - 8, y - 22, x + 8, y - 30, x - 2, y - 44); f.stroke();
      }
      // red carpet on the imperial road
      f.fillStyle = 'rgba(120,30,24,.22)'; f.fillRect(W / 2 - 40, 48, 80, H - 84);
      f.strokeStyle = gold; f.lineWidth = 1; f.strokeRect(W / 2 - 36, 48, 72, H - 84);
    }
  }

  function drawBackdrop(time) {
    const scene = run?.scene || 'gate';
    if (floorDirty || builtScene !== scene) { buildFloor(scene); builtScene = scene; }
    ctx.drawImage(floorCanvas, 0, 0, W, H);
    ctx.save();
    ctx.globalAlpha = .12;
    ctx.strokeStyle = mapTrim;
    ctx.setLineDash([5, 13]);
    ctx.beginPath();
    ctx.moveTo(105, H / 2);
    ctx.lineTo(W - 105, H / 2);
    ctx.stroke();
    ctx.setLineDash([]);
    const ornamentRadius = 118 + (reducedMotion.matches ? 0 : Math.sin(time * .3) * 3);
    circle(W / 2, H / 2, ornamentRadius, null, mapTrim, 1);
    ctx.restore();
    text(`北齐宫苑 · ${run?.sceneName || '宫门外廊'}`, 47, 48, 'rgba(235,222,190,.48)', 10, 'left', 400);
  }

  // Warm torchlight around the player, with a faint flicker.
  function drawLight(time) {
    const p = run.player;
    const flicker = reducedMotion.matches ? 0 : Math.sin(time * 9.1) * 4 + Math.sin(time * 23.7) * 2;
    const r = engine.FOG.revealRadius + 26 + flicker;
    const g = ctx.createRadialGradient(p.x, p.y - 6, 8, p.x, p.y, r);
    g.addColorStop(0, 'rgba(255,214,150,.1)');
    g.addColorStop(.35, 'rgba(255,196,128,.055)');
    g.addColorStop(.7, 'rgba(255,180,110,.02)');
    g.addColorStop(1, 'rgba(255,170,100,0)');
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = g;
    ctx.fillRect(p.x - r, p.y - r, r * 2, r * 2);
    ctx.restore();
  }

  function drawHurtVignette() {
    const left = run.flashUntil - run.elapsed;
    if (left <= 0 || left > .3) return;
    const a = Math.min(1, left / .24) * .42;
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .32, W / 2, H / 2, Math.hypot(W, H) * .55);
    g.addColorStop(0, 'rgba(140,20,12,0)');
    g.addColorStop(1, `rgba(140,20,12,${a.toFixed(3)})`);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  // ---- Figure rendering: ink-mural characters with walk cycle, headgear by rank ----
  const motion = new WeakMap();
  const particles = [];
  const floaters = [];
  const rings = [];
  let shake = 0;
  function announce(x, y, label, color) {
    floaters.push({x, y, label, color, life: 0});
    rings.push({x, y, color, life: 0});
    if (floaters.length > 8) floaters.shift();
    if (rings.length > 8) rings.shift();
  }
  function drawAnnouncements(dt) {
    for (let i = rings.length - 1; i >= 0; i--) {
      const r = rings[i]; r.life += dt;
      if (r.life > .5) { rings.splice(i, 1); continue; }
      const k = r.life / .5;
      ctx.save(); ctx.globalAlpha = (1 - k) * .9; ctx.strokeStyle = r.color; ctx.lineWidth = 2.5 * (1 - k) + .5;
      ctx.beginPath(); ctx.arc(r.x, r.y, 12 + k * 30, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i]; f.life += dt;
      if (f.life > 1.1) { floaters.splice(i, 1); continue; }
      const k = f.life / 1.1;
      const y = f.y - 26 - (reducedMotion.matches ? 0 : k * 26);
      ctx.save();
      ctx.globalAlpha = k < .15 ? k / .15 : 1 - Math.max(0, (k - .6) / .4);
      ctx.font = '700 14px "Microsoft YaHei", sans-serif'; ctx.textAlign = 'center';
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(20,12,6,.85)'; ctx.strokeText(f.label, f.x, y);
      ctx.fillStyle = f.color; ctx.fillText(f.label, f.x, y);
      ctx.restore();
    }
  }
  function lerpAngle(a, b, t) {
    const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
    return a + diff * t;
  }
  function moveState(entity, time) {
    let m = motion.get(entity);
    if (!m) {
      m = {
        x: entity.x, y: entity.y, phase: Math.random() * 6, speed: 0, side: 1,
        smoothFacing: entity.facing || 0, capeLagX: 0, capeLagY: 0, trail: [],
        shownHp: entity.hp, alive: entity.alive !== false, lastDust: 0,
        born: run && run.stageElapsed > .6 ? run.elapsed : -9
      };
      motion.set(entity, m);
      if (m.born > 0 && entity.alive !== false) spawnPuff(entity.x, entity.y + 6, entity.friendly ? 'rgba(150,200,160,.55)' : 'rgba(30,26,22,.7)', 7, .7);
    }
    const dx = entity.x - m.x, dy = entity.y - m.y;
    const step = Math.hypot(dx, dy);
    m.speed = m.speed * .72 + Math.min(step, 7) * .28;
    m.phase += step * .23;
    if (entity.facing !== undefined) m.smoothFacing = lerpAngle(m.smoothFacing, entity.facing, .32);
    if (Math.abs(dx) > .08) m.side = dx > 0 ? 1 : -1;
    else if (entity.facing !== undefined) { const c = Math.cos(m.smoothFacing); if (Math.abs(c) > .28) m.side = c > 0 ? 1 : -1; }
    m.capeLagX = m.capeLagX * .82 - dx * .65;
    m.capeLagY = m.capeLagY * .82 - dy * .5;
    if (entity.dash?.voluntary && !reducedMotion.matches) {
      if (!m.trail.length || Math.hypot(entity.x - m.trail[m.trail.length - 1].x, entity.y - m.trail[m.trail.length - 1].y) > 10) {
        m.trail.push({x: entity.x, y: entity.y, side: m.side, until: time + .24, perfect: entity.dash.perfect});
        if (m.trail.length > 6) m.trail.shift();
      }
    }
    m.x = entity.x; m.y = entity.y;
    m.shownHp += (entity.hp - m.shownHp) * (entity.hp < m.shownHp ? .08 : .32);
    return m;
  }
  function shade(hex, amount) {
    const [r, g, b] = hexToRgb(hex);
    const f = v => Math.max(0, Math.min(255, Math.round(amount < 0 ? v * (1 + amount) : v + (255 - v) * amount)));
    return `rgb(${f(r)},${f(g)},${f(b)})`;
  }
  function drawFigure(x, y, r, o, time) {
    const m = o.m;
    const walking = m.speed > .22 && !reducedMotion.matches;
    const swing = walking ? Math.sin(m.phase) : Math.sin(time * 1.8 + m.x * .01) * .12;
    const stride = walking ? Math.cos(m.phase) : 0;
    const bob = walking ? Math.abs(Math.sin(m.phase)) * 1.85 : Math.sin(time * 2.1 + m.y * .01) * .35;
    const lunge = o.lunge || 0;
    const recoil = o.recoil || 0;
    ctx.save();
    ctx.translate(x, y);
    // layered ground contact shadow
    const sh = ctx.createRadialGradient(0, r * .94, 1, 0, r * .94, r * 1.32);
    sh.addColorStop(0, 'rgba(0,0,0,.52)'); sh.addColorStop(.65, 'rgba(0,0,0,.22)'); sh.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = sh; ctx.beginPath(); ctx.ellipse(0, r * .94, r * 1.28, r * .44, 0, 0, Math.PI * 2); ctx.fill();
    if (o.ghost) ctx.globalAlpha *= .52;
    ctx.translate(recoil * -2.6, -bob);
    ctx.scale(m.side * (1 + lunge * .05 - recoil * .06), 1 - lunge * .03 + recoil * .05);
    ctx.rotate(lunge * .14 - recoil * .12);
    const w = r * 1.06, top = -r * .56, hem = r * .92;
    const capeSway = Math.max(-7, Math.min(7, (m.capeLagX || 0) * m.side + swing * 2.2));
    // billowing back cape / scarf for officers, emperor, or prisoner
    if (o.cape) {
      const cg = ctx.createLinearGradient(0, top, -w * 1.3, hem + r * .2);
      cg.addColorStop(0, shade(o.cape, -.25)); cg.addColorStop(1, o.cape);
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.moveTo(-w * .36, top + r * .06);
      ctx.quadraticCurveTo(-w * 1.08 + capeSway * .5, top + r * .55, -w * 1.28 + capeSway, hem + r * .12);
      ctx.quadraticCurveTo(-w * .65 + capeSway * .6, hem + r * .26, -w * .18, hem - r * .05);
      ctx.closePath(); ctx.fill();
      ctx.strokeStyle = shade(o.trim, -.1); ctx.lineWidth = .9; ctx.stroke();
    }
    // striding Northern Dynasties black leather boots (乌皮靴)
    for (const leg of [-1, 1]) {
      const lx = leg * r * .28 + (walking ? leg * swing * r * .26 : 0);
      const ly = hem + r * .08 - (walking ? Math.max(0, leg * stride) * r * .14 : 0);
      ctx.save(); ctx.translate(lx, ly); ctx.rotate(walking ? leg * swing * .18 : 0);
      ctx.fillStyle = '#1d1916';
      ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-r * .16, -r * .18, r * .36, r * .26, r * .08) : ctx.rect(-r * .16, -r * .18, r * .36, r * .26); ctx.fill();
      ctx.fillStyle = '#cfc5ab'; ctx.fillRect(-r * .14, r * .04, r * .35, r * .05);
      ctx.restore();
    }
    // far sleeve & forearm bracer
    ctx.save();
    ctx.translate(-w * .66, top + r * .46 - swing * 1.8);
    ctx.rotate(.24 - swing * .26 - lunge * .25);
    ctx.fillStyle = shade(o.robe, -.28);
    ctx.beginPath(); ctx.ellipse(0, 0, r * .28, r * .52, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = o.bracer || shade(o.sash, -.1);
    ctx.fillRect(-r * .14, r * .18, r * .28, r * .22);
    ctx.fillStyle = o.skin; ctx.beginPath(); ctx.arc(r * .04, r * .44, r * .14, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // inner pleated skirt layer (中衣下摆)
    ctx.fillStyle = o.inner || '#cfc6b0';
    ctx.beginPath();
    ctx.moveTo(-w * .86 + swing * 1.6, hem - r * .05);
    ctx.quadraticCurveTo(0, hem + r * .22, w * .86 + swing * 1.6, hem - r * .05);
    ctx.lineTo(w * .74, hem - r * .2); ctx.lineTo(-w * .74, hem - r * .2); ctx.closePath(); ctx.fill();
    // main robe body with flared swaying hem & ink pleats
    const g = ctx.createLinearGradient(0, top, 0, hem);
    g.addColorStop(0, shade(o.robe, -.32)); g.addColorStop(.52, o.robe); g.addColorStop(1, shade(o.robe, .14));
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(-w * .52, top);
    ctx.quadraticCurveTo(-w * .66, r * .28, -w + swing * 2.1, hem);
    ctx.quadraticCurveTo(0, hem + r * .17, w + swing * 2.1, hem);
    ctx.quadraticCurveTo(w * .66, r * .28, w * .52, top);
    ctx.quadraticCurveTo(0, top - r * .15, -w * .52, top);
    ctx.fill();
    // vertical drapery fold lines
    ctx.strokeStyle = shade(o.robe, -.26); ctx.lineWidth = .85;
    for (const fx of [-.32, 0, .32]) {
      ctx.beginPath(); ctx.moveTo(w * fx * .5, top + r * .62); ctx.quadraticCurveTo(w * fx * .75 + swing * 1.1, hem - r * .28, w * fx * .9 + swing * 1.8, hem - r * .02); ctx.stroke();
    }
    // embroidered hem trim
    ctx.strokeStyle = o.trim; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-w + swing * 2.1, hem); ctx.quadraticCurveTo(0, hem + r * .17, w + swing * 2.1, hem); ctx.stroke();
    // cross collar (交领右衽)
    ctx.strokeStyle = o.inner || '#e8dfc8'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-w * .3, top + 1); ctx.lineTo(w * .08, top + r * .44); ctx.lineTo(w * .32, top + 1); ctx.stroke();
    ctx.strokeStyle = shade(o.trim, .18); ctx.lineWidth = .9;
    ctx.beginPath(); ctx.moveTo(-w * .34, top + 1); ctx.lineTo(w * .06, top + r * .48); ctx.lineTo(w * .36, top + 1); ctx.stroke();
    // Northern Qi Armor overlays (两当铠 / 明光铠护心镜 / 披膊)
    if (o.armor === 'light' || o.armor === 'heavy' || o.armor === 'mingguang') {
      const plate = o.plate || '#48504c';
      const pg = ctx.createLinearGradient(-w * .5, top, w * .5, top + r * .95);
      pg.addColorStop(0, shade(plate, .22)); pg.addColorStop(.5, plate); pg.addColorStop(1, shade(plate, -.28));
      ctx.fillStyle = pg;
      roundRect(-w * .48, top + r * .08, w * .96, r * .68, r * .12); ctx.fill();
      ctx.strokeStyle = o.trim; ctx.lineWidth = .9; ctx.stroke();
      // lamellar scale horizontal bands
      ctx.strokeStyle = 'rgba(15,18,16,.45)'; ctx.lineWidth = .75;
      for (let row = 1; row <= 2; row++) {
        const py = top + r * (.08 + row * .21);
        ctx.beginPath(); ctx.moveTo(-w * .45, py); ctx.lineTo(w * .45, py); ctx.stroke();
      }
      if (o.armor === 'heavy' || o.armor === 'mingguang') {
        // shoulder pauldrons (披膊)
        ctx.fillStyle = shade(plate, .08);
        for (const sx of [-1, 1]) {
          ctx.beginPath(); ctx.ellipse(sx * w * .58, top + r * .18, r * .24, r * .2, sx * .35, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = o.trim; ctx.lineWidth = .9; ctx.stroke();
        }
      }
      if (o.armor === 'mingguang') {
        // twin polished Ming-guang chest mirrors (明光铠双圆护心镜)
        for (const mx of [-w * .21, w * .23]) {
          const mg = ctx.createRadialGradient(mx - r * .04, top + r * .27, .5, mx, top + r * .3, r * .17);
          mg.addColorStop(0, '#fff7dc'); mg.addColorStop(.55, '#d9b566'); mg.addColorStop(1, '#705528');
          ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(mx, top + r * .3, r * .155, 0, Math.PI * 2); ctx.fill();
        }
      }
    } else if (o.imperial) {
      // imperial ceremonial dragon-medallion & gold cloud collar
      const mg = ctx.createRadialGradient(w * .04, top + r * .32, 1, w * .04, top + r * .32, r * .26);
      mg.addColorStop(0, '#ffe89c'); mg.addColorStop(.65, '#cfa044'); mg.addColorStop(1, 'rgba(207,160,68,0)');
      ctx.fillStyle = mg; ctx.beginPath(); ctx.arc(w * .04, top + r * .32, r * .25, 0, Math.PI * 2); ctx.fill();
    }
    // waist plaque belt (蹀躞带), metal buckle & jade/tassel sash
    ctx.fillStyle = o.sash;
    roundRect(-w * .56, top + r * .52, w * 1.12, Math.max(2.4, r * .15), 1.5); ctx.fill();
    ctx.fillStyle = o.trim;
    ctx.fillRect(-r * .08, top + r * .5, r * .22, Math.max(2.8, r * .19));
    ctx.strokeStyle = o.ribbon || o.sash; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(-w * .08, top + r * .65); ctx.quadraticCurveTo(-w * .22 + capeSway * .45, top + r * 1.06, -w * .38 + capeSway * .75, top + r * 1.38); ctx.stroke();
    // near sleeve & weapon hand
    ctx.save();
    ctx.translate(w * .66, top + r * .48 + swing * 1.8);
    ctx.rotate(-.22 + swing * .26 + lunge * .35);
    ctx.fillStyle = shade(o.robe, -.06);
    ctx.beginPath(); ctx.ellipse(0, 0, r * .3, r * .54, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = o.trim; ctx.lineWidth = .85; ctx.stroke();
    ctx.fillStyle = o.bracer || shade(o.sash, .05);
    ctx.fillRect(-r * .15, r * .16, r * .3, r * .22);
    ctx.fillStyle = o.skin; ctx.beginPath(); ctx.arc(r * .05, r * .44, r * .145, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    // sculpted head, neck, brow & expressive eye
    const hy = top - r * .39, hr = r * .37;
    ctx.fillStyle = shade(o.skin, -.12);
    ctx.fillRect(-hr * .18, hy + hr * .7, hr * .42, hr * .4);
    const sg = ctx.createRadialGradient(hr * .22, hy - hr * .15, hr * .1, hr * .1, hy, hr * 1.05);
    sg.addColorStop(0, shade(o.skin, .12)); sg.addColorStop(1, shade(o.skin, -.1));
    ctx.fillStyle = sg;
    ctx.beginPath(); ctx.arc(hr * .12, hy, hr, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(185,95,75,.22)';
    ctx.beginPath(); ctx.arc(hr * .36, hy + hr * .18, hr * .18, 0, Math.PI * 2); ctx.fill();
    // hair & sideburns
    ctx.fillStyle = '#181310';
    ctx.beginPath(); ctx.arc(-hr * .06, hy - hr * .12, hr * 1.03, Math.PI * .78, Math.PI * 1.98); ctx.quadraticCurveTo(hr * .22, hy - hr * .56, -hr * .3, hy + hr * .22); ctx.closePath(); ctx.fill();
    // sharp brow & eye with glint
    ctx.strokeStyle = '#1a1410'; ctx.lineWidth = Math.max(1, hr * .13);
    ctx.beginPath(); ctx.moveTo(hr * .28, hy - hr * .24); ctx.lineTo(hr * .68, hy - hr * .16); ctx.stroke();
    ctx.fillStyle = '#16110d';
    ctx.beginPath(); ctx.ellipse(hr * .5, hy - hr * .03, hr * .13, hr * .08, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff9eb';
    ctx.beginPath(); ctx.arc(hr * .54, hy - hr * .05, hr * .04, 0, Math.PI * 2); ctx.fill();
    if (o.beard) {
      ctx.strokeStyle = '#1b1512'; ctx.lineWidth = Math.max(.9, hr * .11);
      ctx.beginPath(); ctx.moveTo(hr * .58, hy + hr * .42); ctx.quadraticCurveTo(hr * .7, hy + hr * .95, hr * .45, hy + hr * 1.25); ctx.stroke();
    }
    if (o.head === 'cap') { // Northern Qi black gauze cage-cap (漆纱笼冠)
      ctx.fillStyle = 'rgba(20,24,22,.68)'; ctx.strokeStyle = 'rgba(215,192,135,.65)'; ctx.lineWidth = .95;
      ctx.beginPath(); ctx.moveTo(-hr * 1.05, hy + hr * .32); ctx.lineTo(-hr * .95, hy - hr * 1.58); ctx.quadraticCurveTo(hr * .12, hy - hr * 1.9, hr * 1.16, hy - hr * 1.55); ctx.lineTo(hr * 1.2, hy - hr * .08); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (o.head === 'helmet') { // Northern Dynasties ridged iron helmet with neck-guard (顿项兜鍪) & plume
      const hg = ctx.createLinearGradient(-hr, hy - hr * 1.2, hr, hy + hr * .3);
      hg.addColorStop(0, shade(o.helm, .28)); hg.addColorStop(.55, o.helm); hg.addColorStop(1, shade(o.helm, -.28));
      ctx.fillStyle = hg;
      ctx.beginPath(); ctx.arc(hr * .1, hy - hr * .16, hr * 1.1, Math.PI * .96, Math.PI * 2.02); ctx.lineTo(hr * 1.22, hy + hr * .18); ctx.lineTo(-hr * 1.08, hy + hr * .36); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = o.trim; ctx.lineWidth = .85; ctx.stroke();
      // helmet crest spike & flowing horsehair plume (红缨/金缨)
      ctx.fillStyle = o.trim; ctx.fillRect(-hr * .04, hy - hr * 1.42, hr * .2, hr * .28);
      ctx.fillStyle = o.plume;
      ctx.beginPath(); ctx.moveTo(hr * .06, hy - hr * 1.38); ctx.quadraticCurveTo(-hr * .95 + capeSway * .35, hy - hr * 2.25, -hr * 1.65 + capeSway * .55, hy - hr * 1.35); ctx.quadraticCurveTo(-hr * .7, hy - hr * 1.58, hr * .06, hy - hr * 1.38); ctx.fill();
      if (o.banner) { // officer's swallowtail command pennant (认旗)
        ctx.strokeStyle = '#3a2b1c'; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(-w * .46, top + r * .22); ctx.lineTo(-w * .46, top - r * 1.72); ctx.stroke();
        ctx.fillStyle = o.banner;
        ctx.beginPath(); ctx.moveTo(-w * .46, top - r * 1.7); ctx.quadraticCurveTo(-w * 1.18 + capeSway * .4, top - r * 1.52, -w * 1.45 + capeSway * .65, top - r * 1.22);
        ctx.lineTo(-w * 1.12 + capeSway * .5, top - r * 1.05); ctx.lineTo(-w * 1.42 + capeSway * .65, top - r * .82); ctx.lineTo(-w * .46, top - r * .88); ctx.closePath(); ctx.fill();
        ctx.strokeStyle = o.trim; ctx.lineWidth = .75; ctx.stroke();
      }
    } else if (o.head === 'crown') { // Emperor's Twelve-Tassel Mian Crown (十二旒冕冠)
      ctx.fillStyle = '#1b1410'; roundRect(-hr * .6, hy - hr * 1.52, hr * 1.38, hr * .76, 2); ctx.fill();
      ctx.strokeStyle = '#e5c16c'; ctx.lineWidth = .9; ctx.stroke();
      ctx.save(); ctx.translate(hr * .1, hy - hr * 1.64); ctx.rotate(-.05);
      ctx.fillStyle = '#161210'; ctx.fillRect(-hr * 1.62, -hr * .18, hr * 3.24, hr * .28);
      ctx.fillStyle = '#d9b155'; ctx.fillRect(-hr * 1.62, -hr * .22, hr * 3.24, hr * .1);
      ctx.restore();
      for (let i = -3; i <= 3; i++) {
        const tx = hr * .1 + i * hr * .44, sway = swing * 1.1 + capeSway * .12;
        ctx.strokeStyle = 'rgba(232,198,112,.85)'; ctx.lineWidth = .75;
        ctx.beginPath(); ctx.moveTo(tx, hy - hr * 1.48); ctx.lineTo(tx + sway, hy - hr * .44); ctx.stroke();
        ctx.fillStyle = i % 2 === 0 ? '#f6df98' : '#d9533f';
        ctx.beginPath(); ctx.arc(tx + sway, hy - hr * .44, 1.1, 0, Math.PI * 2); ctx.fill();
      }
    } else if (o.head === 'loose') { // Prisoner hero: topknot + windswept hair + crimson headband ribbon
      ctx.fillStyle = '#17120e';
      ctx.beginPath(); ctx.arc(-hr * .14, hy - hr * 1.05, hr * .32, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#b63b2e';
      ctx.fillRect(-hr * .92, hy - hr * .56, hr * 1.92, hr * .2);
      // fluttering crimson headband tails
      ctx.strokeStyle = '#c84636'; ctx.lineWidth = 1.6; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-hr * .88, hy - hr * .48); ctx.quadraticCurveTo(-hr * 1.6 + capeSway * .45, hy - hr * .28, -hr * 2.25 + capeSway * .8, hy + hr * .18); ctx.stroke();
      // unbound ink hair strands
      ctx.strokeStyle = '#15110e'; ctx.lineWidth = hr * .44;
      ctx.beginPath(); ctx.moveTo(-hr * .62, hy - hr * .05); ctx.quadraticCurveTo(-hr * 1.28 + capeSway * .4, hy + hr * 1.25, -hr * 1.05 + capeSway * .7, hy + hr * 2.25); ctx.stroke();
      ctx.lineCap = 'butt';
    }
    ctx.restore();
  }
  function drawBlade(x, y, angle, length, color, ring = true) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle || 0);
    const g = ctx.createLinearGradient(0, -2, 0, 2);
    g.addColorStop(0, '#fffbea'); g.addColorStop(.5, color); g.addColorStop(1, '#5d6a63');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.moveTo(8, -1.8); ctx.lineTo(length - 3, -2); ctx.lineTo(length + 2, 0); ctx.lineTo(length - 3, 1.6); ctx.lineTo(8, 1.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#b8924f'; ctx.fillRect(6, -3.2, 2, 6.4);
    ctx.strokeStyle = '#3a2a1d'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(6, 0); ctx.stroke();
    if (ring) { ctx.strokeStyle = '#c9a45e'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(-2.4, 0, 2.6, 0, Math.PI * 2); ctx.stroke(); }
    ctx.restore();
  }
  function drawPoleaxe(x, y, angle) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle || 0);
    ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(-8, 0); ctx.lineTo(30, 0); ctx.stroke();
    const g = ctx.createLinearGradient(0, -12, 0, 12); g.addColorStop(0, '#6b7670'); g.addColorStop(.5, '#f1e9d2'); g.addColorStop(1, '#8c968f');
    ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(28, -1); ctx.quadraticCurveTo(30, -13, 20, -12); ctx.quadraticCurveTo(22, -6, 21, -1); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(26, 1); ctx.lineTo(23, 7); ctx.lineTo(20, 1); ctx.fill();
    ctx.restore();
  }
  const MAX_PARTICLES = 180;
  function spawnPuff(x, y, color, count = 10, power = 1) {
    if (reducedMotion.matches) count = Math.ceil(count / 3);
    for (let i = 0; i < count && particles.length < MAX_PARTICLES; i++) {
      const a = Math.random() * Math.PI * 2, s = (18 + Math.random() * 46) * power;
      particles.push({x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - 10, r: 2 + Math.random() * 4 * power, life: 0, max: .45 + Math.random() * .45, color});
    }
  }
  function drawParticles(dt) {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.life += dt; if (p.life >= p.max) { particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= .9; p.vy *= .9;
      const k = p.life / p.max;
      ctx.globalAlpha = (1 - k) * .75;
      ctx.fillStyle = p.color;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 + k * 1.6), 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // New weapons. Each draws pointing along +x after rotation, so pickups and the hand share one sketch.
  function drawWeaponSketch(type, x, y, angle, time = 0, swing = 0) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle || 0);
    const steel = (x0, y0, x1, y1) => { const g = ctx.createLinearGradient(x0, y0, x1, y1); g.addColorStop(0, '#7e8983'); g.addColorStop(.5, '#f2ebd6'); g.addColorStop(1, '#8c968f'); return g; };
    if (type === 'dualBlades') {
      for (const side of [-1, 1]) {
        ctx.save(); ctx.translate(0, side * 5); ctx.rotate(side * (.18 + swing * .5));
        ctx.fillStyle = '#4a2c18'; ctx.fillRect(-5, -1.5, 6, 3);
        ctx.fillStyle = '#c9a24a'; ctx.fillRect(1, -3, 2, 6);
        ctx.fillStyle = steel(3, -3, 3, 3); ctx.beginPath(); ctx.moveTo(3, -2); ctx.quadraticCurveTo(14, -3.5, 20, side * -1.5); ctx.lineTo(3, 2); ctx.closePath(); ctx.fill();
        ctx.restore();
      }
    } else if (type === 'mace') {
      ctx.fillStyle = '#4a2c18'; ctx.fillRect(-6, -2, 9, 4);
      ctx.fillStyle = '#c9a24a'; ctx.fillRect(3, -3.5, 2.5, 7);
      ctx.fillStyle = steel(5, -3, 5, 3); ctx.fillRect(5.5, -2.6, 20, 5.2);
      ctx.strokeStyle = 'rgba(40,40,40,.55)'; ctx.lineWidth = 1;
      for (let k = 9; k < 25; k += 4) { ctx.beginPath(); ctx.moveTo(k, -2.6); ctx.lineTo(k, 2.6); ctx.stroke(); }
      ctx.fillStyle = '#d8d2bf'; ctx.beginPath(); ctx.arc(26, 0, 2.6, 0, Math.PI * 2); ctx.fill();
    } else if (type === 'halberd') {
      ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
      ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(34, 0); ctx.stroke(); ctx.lineCap = 'butt';
      ctx.fillStyle = steel(34, -3, 34, 3); ctx.beginPath(); ctx.moveTo(33, -2.4); ctx.lineTo(46, 0); ctx.lineTo(33, 2.4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = steel(24, -12, 30, 0); ctx.beginPath(); ctx.moveTo(26, -1); ctx.quadraticCurveTo(24, -12, 33, -13); ctx.quadraticCurveTo(29, -7, 32, -1); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#a3352a'; ctx.beginPath(); ctx.moveTo(24, 1); ctx.lineTo(19, 6); ctx.lineTo(22, 1); ctx.fill();
    } else if (type === 'meteor') {
      const spin = time * 9 + swing * 6, r = 9 + swing * 6;
      const bx = Math.cos(spin) * r + 6, by = Math.sin(spin) * r;
      ctx.fillStyle = '#4a2c18'; ctx.fillRect(-4, -1.6, 7, 3.2);
      ctx.strokeStyle = '#a9a28c'; ctx.lineWidth = 1; ctx.setLineDash([2, 1.5]);
      ctx.beginPath(); ctx.moveTo(3, 0); ctx.quadraticCurveTo((3 + bx) / 2, by / 2 + 3, bx, by); ctx.stroke(); ctx.setLineDash([]);
      const g = ctx.createRadialGradient(bx - 1.5, by - 1.5, .5, bx, by, 5); g.addColorStop(0, '#f0e6cc'); g.addColorStop(1, '#5b5a52');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(bx, by, 4.6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#d8d2bf'; for (let k = 0; k < 6; k++) { const a = k * Math.PI / 3; ctx.beginPath(); ctx.arc(bx + Math.cos(a) * 4.8, by + Math.sin(a) * 4.8, 1, 0, Math.PI * 2); ctx.fill(); }
    } else if (type === 'crossbow') {
      ctx.fillStyle = '#5a3a22'; ctx.fillRect(-8, -2, 26, 4);
      ctx.fillStyle = '#c9a24a'; ctx.fillRect(-2, -1, 4, 6);
      ctx.strokeStyle = '#6b4526'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.moveTo(15, -12); ctx.quadraticCurveTo(21, 0, 15, 12); ctx.stroke();
      ctx.strokeStyle = '#efe4c6'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(15, -12); ctx.lineTo(4 + swing * 6, 0); ctx.lineTo(15, 12); ctx.stroke();
      if (swing < .5) { ctx.strokeStyle = '#cdbb8e'; ctx.lineWidth = 1.1; ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(24, 0); ctx.stroke(); }
    }
    ctx.restore();
  }
  const SKETCHED = new Set(['dualBlades', 'mace', 'halberd', 'meteor', 'crossbow']);
  function drawWeapon(weapon, time) {
    if (weapon.collected) return;
    const lift = Math.sin(time * 3 + weapon.x) * 3;
    const pulse = .5 + Math.sin(time * 4 + weapon.y) * .5;
    ctx.save();
    ctx.translate(weapon.x, weapon.y + lift);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 24);
    glow.addColorStop(0, `rgba(240,205,130,${.32 + pulse * .15})`); glow.addColorStop(1, 'rgba(240,205,130,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(240,210,140,${.25 + pulse * .35})`; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(0, 0, 15 + pulse * 3, 0, Math.PI * 2); ctx.stroke();
    if (weapon.type === 'bow') {
      ctx.strokeStyle = '#6b4526'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-4, 0, 12, -1.15, 1.15); ctx.stroke();
      ctx.strokeStyle = '#d9b46a'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(-4, 0, 12, -1.15, 1.15); ctx.stroke();
      ctx.strokeStyle = '#efe4c6'; ctx.lineWidth = .8; ctx.beginPath(); ctx.moveTo(1.5, -11); ctx.lineTo(1.5, 11); ctx.stroke();
      ctx.strokeStyle = '#cdbb8e'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(12, 0); ctx.stroke();
      ctx.fillStyle = '#e6d6aa'; ctx.beginPath(); ctx.moveTo(12, 0); ctx.lineTo(8, -2.5); ctx.lineTo(8, 2.5); ctx.fill();
    } else if (weapon.type === 'poleaxe') {
      ctx.rotate(-Math.PI / 4);
      ctx.strokeStyle = '#5a3a22'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.moveTo(0, 16); ctx.lineTo(0, -22); ctx.stroke();
      const g = ctx.createLinearGradient(-12, 0, 12, 0); g.addColorStop(0, '#6b7670'); g.addColorStop(.5, '#f1e9d2'); g.addColorStop(1, '#8c968f');
      ctx.fillStyle = g; ctx.beginPath(); ctx.moveTo(1, -20); ctx.quadraticCurveTo(14, -18, 13, -7); ctx.quadraticCurveTo(7, -10, 1, -9); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-1, -18); ctx.lineTo(-7, -15); ctx.lineTo(-1, -12); ctx.fill();
      ctx.fillStyle = '#a3402f'; ctx.fillRect(-2, -8, 4, 3);
    } else if (weapon.type === 'spear') {
      ctx.restore(); ctx.save(); ctx.translate(weapon.x, weapon.y + lift);
      drawSpear(-14, 10, -Math.PI / 4, 34);
    } else if (SKETCHED.has(weapon.type)) {
      const span = weapon.type === 'halberd' ? 18 : 10;
      drawWeaponSketch(weapon.type, -span * .7, span * .7, -Math.PI / 4, time);
    } else {
      const len = weapon.type === 'longSword' ? 34 : 26;
      drawBlade(-len / 2 + 2, 0, -Math.PI / 4, len, '#b8c2ba');
    }
    ctx.restore();
    const label = weapon.type === 'bow' ? `箭 ×${weapon.arrows}` : engine.MELEE_WEAPONS[weapon.type].label;
    text(label, weapon.x, weapon.y + 29 + lift, '#f0dfb2', 10, 'center', 650);
  }

  function drawHealingItem(item, time) {
    if (item.collected) return;
    const lift = Math.sin(time * 2.6 + item.y) * 2;
    ctx.save();
    ctx.translate(item.x, item.y + lift);
    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, 22);
    glow.addColorStop(0, 'rgba(170,215,140,.35)'); glow.addColorStop(1, 'rgba(170,215,140,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 22, 0, Math.PI * 2); ctx.fill();
    // medicine gourd (药葫芦)
    const g = ctx.createRadialGradient(-3, -2, 1, 0, 2, 12);
    g.addColorStop(0, '#f2dc93'); g.addColorStop(1, '#a8752f');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(0, 4, 7.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(0, -5, 5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#9e3a2b'; ctx.fillRect(-4.5, -1.5, 9, 2.4);
    ctx.fillStyle = '#5a3a22'; ctx.fillRect(-1.6, -12, 3.2, 3.5);
    ctx.strokeStyle = '#9e3a2b'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(1, -10); ctx.quadraticCurveTo(7, -11, 6, -4); ctx.stroke();
    ctx.restore();
    text('回血药', item.x, item.y + 25 + lift, '#e4efc4', 10, 'center', 650);
  }

  function drawHealthBar(entity, width, title) {
    const m = motion.get(entity);
    const shown = m ? Math.max(entity.hp, m.shownHp) : entity.hp;
    const x = entity.x - width / 2;
    const y = entity.y - entity.radius * 2.15 - 14;
    const ratio = Math.max(0, entity.hp / entity.maxHp), trail = Math.max(0, Math.min(1, shown / entity.maxHp));
    ctx.fillStyle = 'rgba(8,10,9,.82)';
    roundRect(x - 1.5, y - 1.5, width + 3, 7, 3.5); ctx.fill();
    ctx.fillStyle = 'rgba(240,200,140,.55)';
    roundRect(x, y, width * trail, 4, 2); ctx.fill();
    const c = ctx.createLinearGradient(x, 0, x + width, 0);
    if (ratio > .45) { c.addColorStop(0, '#7f9d5f'); c.addColorStop(1, '#b9cf8e'); } else { c.addColorStop(0, '#a8402c'); c.addColorStop(1, '#e08a62'); }
    ctx.fillStyle = c;
    roundRect(x, y, width * ratio, 4, 2); ctx.fill();
    if (title) text(`${title} ${Math.ceil(entity.hp)}/${entity.maxHp}`, entity.x, y - 7, '#f3e8cc', 9, 'center', 650);
  }
  function roundRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, Math.max(0, w), h, Math.min(r, w / 2)); return; }
    ctx.rect(x, y, Math.max(0, w), h);
  }

  const enemyLook = {
    soldier: {robe: '#48564e', inner: '#cfc4aa', trim: '#c4b183', sash: '#7f3829', skin: '#c8ab86', head: 'helmet', helm: '#39433e', plume: '#9a3628', armor: 'light', plate: '#414b46'},
    shield: {robe: '#564e41', inner: '#cbbf9f', trim: '#d1b77c', sash: '#4a2a1e', skin: '#c8ab86', head: 'helmet', helm: '#453f38', plume: '#787364', armor: 'heavy', plate: '#514b42'},
    archer: {robe: '#49583c', inner: '#d4caa8', trim: '#c1bc8a', sash: '#6e4a26', skin: '#c9ad88', head: 'helmet', helm: '#3a412e', plume: '#b89448', armor: 'light', plate: '#444f38'},
    spearman: {robe: '#3b4b5e', inner: '#cbd2d6', trim: '#b4c3d1', sash: '#85382a', skin: '#c8ab86', head: 'helmet', helm: '#2d3946', plume: '#cf4832', armor: 'light', plate: '#364454'},
    general: {robe: '#7a372c', inner: '#e6d8b4', trim: '#ebd088', sash: '#2a2017', skin: '#caa984', head: 'helmet', helm: '#5e4a2a', plume: '#e2aa48', banner: '#c98e2e', cape: '#8c3124', armor: 'mingguang', plate: '#584832', beard: true},
    marshal: {robe: '#8f672f', inner: '#f0e2bd', trim: '#fae094', sash: '#6b2017', skin: '#cfae86', head: 'helmet', helm: '#29241e', plume: '#c43228', banner: '#a83428', cape: '#701e18', armor: 'mingguang', plate: '#3d3428', beard: true},
    friendly: {robe: '#3b6b56', inner: '#dcebd9', trim: '#ade0b5', sash: '#dac782', skin: '#c9ad88', head: 'cap', armor: 'light', plate: '#355949'}
  };
  function drawRelic(relic, time) {
    if (relic.collected) return;
    const lift = Math.sin(time * 2.8 + relic.x * .05) * 2.4;
    const pulse = .5 + Math.sin(time * 4.2 + relic.y * .04) * .5;
    ctx.save();
    ctx.translate(relic.x, relic.y + lift);
    const isDrum = relic.kind === 'drum';
    const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, 28);
    glow.addColorStop(0, isDrum ? `rgba(245,180,90,${.38 + pulse * .18})` : `rgba(140,220,210,${.34 + pulse * .16})`);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, 28, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = isDrum ? `rgba(248,200,118,${.32 + pulse * .4})` : `rgba(170,235,220,${.32 + pulse * .38})`;
    ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(0, 0, 17 + pulse * 4, 0, Math.PI * 2); ctx.stroke();
    if (isDrum) {
      // Northern Qi crimson-lacquer war drum on bronze stand (虎贲战鼓)
      ctx.strokeStyle = '#5c3a1e'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-10, 11); ctx.lineTo(-5, 0); ctx.moveTo(10, 11); ctx.lineTo(5, 0); ctx.stroke();
      const body = ctx.createLinearGradient(-11, -8, 11, 8);
      body.addColorStop(0, '#782219'); body.addColorStop(.5, '#b83c2c'); body.addColorStop(1, '#681d15');
      ctx.fillStyle = body;
      roundRect(-11, -8, 22, 14, 5); ctx.fill();
      ctx.strokeStyle = '#e8c46e'; ctx.lineWidth = 1.2; ctx.stroke();
      ctx.fillStyle = '#f2e4bf'; ctx.beginPath(); ctx.ellipse(0, -7.5, 9.5, 3.6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#b63b2e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, -7.5, 4.2, 0, Math.PI * 2); ctx.stroke();
    } else {
      // Gilt-bronze military coffer (军资铜匣)
      const box = ctx.createLinearGradient(-11, -7, 11, 9);
      box.addColorStop(0, '#46544e'); box.addColorStop(.5, '#687c73'); box.addColorStop(1, '#313d38');
      ctx.fillStyle = box; roundRect(-11, -6, 22, 14, 2.5); ctx.fill();
      ctx.strokeStyle = '#e5c16c'; ctx.lineWidth = 1.4; ctx.stroke();
      ctx.fillStyle = '#d9b155'; ctx.fillRect(-11, -1, 22, 2.2);
      ctx.fillStyle = '#8ef0d4'; ctx.beginPath(); ctx.arc(0, 0, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    text(relic.label, relic.x, relic.y + 27 + lift, isDrum ? '#ffd98a' : '#bcefe2', 10, 'center', 700);
  }
  function drawStunStars(entity, time) {
    if (!(run.elapsed < (entity.stunUntil || 0))) return;
    ctx.save();
    const y = entity.y - entity.radius * 2.1 - 8;
    for (let i = 0; i < 3; i++) {
      const a = time * 6.5 + i * (Math.PI * 2 / 3);
      const sx = entity.x + Math.cos(a) * (entity.radius * .75);
      const sy = y + Math.sin(a) * 3.4;
      ctx.fillStyle = '#ffe27a';
      ctx.beginPath(); ctx.arc(sx, sy, 2.2, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
  }
  function drawEnemy(enemy, time) {
    if (enemy.hiddenUntil > run.elapsed) return;
    const m = moveState(enemy, time);
    if (!enemy.alive) {
      if (m.alive) {
        m.alive = false;
        const big = enemy.type === 'general' || enemy.type === 'marshal';
        spawnPuff(enemy.x, enemy.y, enemy.friendly ? 'rgba(120,185,145,.85)' : 'rgba(28,24,20,.9)', big ? 18 : 11, big ? 1.35 : .95);
        spawnPuff(enemy.x, enemy.y - 6, enemy.friendly ? 'rgba(190,235,200,.7)' : 'rgba(195,58,38,.82)', big ? 9 : 5, big ? .95 : .7);
        rings.push({x: enemy.x, y: enemy.y, color: enemy.friendly ? '#a9dcb0' : '#f0b86c', life: .12});
      }
      return;
    }
    m.alive = true;
    const hurt = enemy.hitUntil > run.elapsed;
    const recoil = hurt ? Math.max(0, (enemy.hitUntil - run.elapsed) / .2) : 0;
    const lunge = enemy.swingStartedAt !== null ? Math.sin(Math.min(1, (time - enemy.swingStartedAt) / Math.max(.12, enemy.swingWindup + .15)) * Math.PI) * .85 : 0;
    const look = enemy.friendly ? enemyLook.friendly : enemyLook[enemy.type] || enemyLook.soldier;
    const r = enemy.radius;
    const age = run.elapsed - m.born;
    if (age >= 0 && age < .7) { // summoning seal on the floor while the figure fades in
      const k = age / .7;
      ctx.save();
      ctx.globalAlpha = (1 - k) * .9;
      ctx.strokeStyle = enemy.friendly ? '#a9dcb0' : enemy.type === 'general' || enemy.type === 'marshal' ? '#e8b85c' : '#c9a46a';
      ctx.lineWidth = 1.6;
      ctx.translate(enemy.x, enemy.y + r * .9);
      ctx.scale(1, .42);
      ctx.beginPath(); ctx.arc(0, 0, r * 1.2 + k * r * 1.4, 0, Math.PI * 2); ctx.stroke();
      ctx.rotate(k * 1.6);
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; ctx.beginPath(); ctx.moveTo(Math.cos(a) * r * .9, Math.sin(a) * r * .9); ctx.lineTo(Math.cos(a) * (r * 1.6 + k * r), Math.sin(a) * (r * 1.6 + k * r)); ctx.stroke(); }
      ctx.restore();
      ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.6);
    } else ctx.save();
    drawFigure(enemy.x, enemy.y, r, {...look, m, recoil, lunge, ghost: hurt && Math.floor(time * 30) % 2}, time);
    if (hurt) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(enemy.x, enemy.y - r * .3, r * 1.18, 'rgba(255,195,130,.28)', null); ctx.restore(); }
    drawEnemyGear(enemy, time);
    ctx.restore();
    drawStunStars(enemy, time);
    if (!enemy.friendly && engine.isOpen(enemy, run.elapsed)) drawOpening(enemy, time);
    const officer = enemy.type === 'general' || enemy.type === 'marshal';
    const named = officer || enemy.friendly || run.elapsed - (m.namedAt ?? -9) < 1.4 || enemy.hp < enemy.maxHp && run.elapsed < enemy.hitUntil + 1.2;
    if (hurt) m.namedAt = run.elapsed;
    drawHealthBar(enemy, enemy.type === 'marshal' ? 66 : enemy.type === 'general' ? 50 : 34, named ? enemy.label : '');
  }

  function drawSpear(x, y, angle, length, shaft = '#6a4a2c') {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle || 0);
    ctx.strokeStyle = shaft; ctx.lineWidth = 2.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-length * .35, 0); ctx.lineTo(length - 8, 0); ctx.stroke();
    ctx.fillStyle = '#d8ddd4'; ctx.beginPath(); ctx.moveTo(length - 9, -2.6); ctx.lineTo(length + 4, 0); ctx.lineTo(length - 9, 2.6); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#a3352a'; ctx.beginPath(); ctx.moveTo(length - 10, 0); ctx.lineTo(length - 15, -4); ctx.lineTo(length - 13, 0); ctx.lineTo(length - 15, 4); ctx.closePath(); ctx.fill();
    ctx.lineCap = 'butt'; ctx.restore();
  }
  function drawBow(x, y, angle, drawn = 0) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(angle || 0);
    ctx.strokeStyle = '#6b4526'; ctx.lineWidth = 2.4; ctx.beginPath(); ctx.arc(4, 0, 10, -1.2, 1.2); ctx.stroke();
    ctx.strokeStyle = '#d9b46a'; ctx.lineWidth = .9; ctx.beginPath(); ctx.arc(4, 0, 10, -1.2, 1.2); ctx.stroke();
    const pull = 7.6 - drawn * 6;
    ctx.strokeStyle = '#efe4c6'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(7.6, -9.3); ctx.lineTo(pull, 0); ctx.lineTo(7.6, 9.3); ctx.stroke();
    if (drawn > 0) { ctx.strokeStyle = '#cdbb8e'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(pull, 0); ctx.lineTo(18, 0); ctx.stroke(); }
    ctx.restore();
  }
  function drawRoundShield(x, y, r, angle, lowered) {
    ctx.save(); ctx.translate(x, y);
    const g = ctx.createRadialGradient(-r * .3, -r * .3, 1, 0, 0, r);
    g.addColorStop(0, '#9a6a3a'); g.addColorStop(1, '#4a2c18');
    ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(0, lowered ? r * .45 : 0, r * (lowered ? .9 : .62), r, angle, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#d0a95c'; ctx.lineWidth = 1.4; ctx.stroke();
    ctx.fillStyle = '#e0c07c'; ctx.beginPath(); ctx.arc(0, lowered ? r * .45 : 0, r * .2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  // Silhouette props per unit: round shield, long pole, bow and quiver, back flags.
  function drawEnemyGear(enemy, time) {
    const r = enemy.radius, f = enemy.facing || 0, t = run.elapsed;
    const hx = enemy.x + Math.cos(f) * 4, hy = enemy.y - r * .1 + Math.sin(f) * 4;
    const tint = enemy.friendly ? '#c6e6b8' : '#c2c9c0';
    if (enemy.type === 'shield' && !enemy.friendly) {
      drawBlade(hx, hy, f, 17, tint, false);
      const open = t < enemy.openUntil, blocked = t - (enemy.blockedAt ?? -9) < .18;
      const sx = enemy.x + Math.cos(f) * r * (open ? .4 : .95), sy = enemy.y + Math.sin(f) * r * .55 - (open ? -2 : 2);
      drawRoundShield(sx, sy, r * .95, f + Math.PI / 2, open);
      if (blocked) { ctx.save(); ctx.globalCompositeOperation = 'lighter'; circle(sx, sy, r * 1.1, 'rgba(255,220,150,.35)', null); ctx.restore(); }
    } else if (enemy.type === 'archer' && !enemy.friendly) {
      // quiver on the back
      ctx.save(); ctx.translate(enemy.x - Math.cos(f) * r * .6, enemy.y - r * .7); ctx.rotate(-.5);
      ctx.fillStyle = '#5a3a22'; ctx.fillRect(-3, -8, 6, 14);
      ctx.strokeStyle = '#e6d6aa'; ctx.lineWidth = .9; for (let i = -1; i <= 1; i++) { ctx.beginPath(); ctx.moveTo(i * 1.6, -8); ctx.lineTo(i * 1.6, -13); ctx.stroke(); }
      ctx.restore();
      const aiming = t < enemy.aimUntil ? 1 - (enemy.aimUntil - t) / .9 : 0;
      drawBow(hx, hy, f, aiming);
    } else if (enemy.type === 'spearman' && !enemy.friendly) {
      const recovering = t < enemy.recoverUntil;
      drawSpear(hx, hy, recovering ? f + .7 : f, 40);
    } else {
      const bladeLength = enemy.type === 'marshal' ? 30 : enemy.type === 'general' ? 25 : 20;
      drawBlade(hx, hy, f, bladeLength, tint, enemy.type === 'general' || enemy.type === 'marshal');
    }
  }
  function drawOpening(enemy, time) {
    const pulse = reducedMotion.matches ? .6 : .5 + Math.sin(time * 14) * .5;
    ctx.save();
    ctx.strokeStyle = `rgba(255,214,120,${.5 + pulse * .4})`; ctx.lineWidth = 1.6;
    ctx.setLineDash([3, 4]);
    circle(enemy.x, enemy.y, enemy.radius + 7, null, ctx.strokeStyle, 1.6);
    ctx.setLineDash([]);
    ctx.restore();
    text('破绽', enemy.x, enemy.y - enemy.radius * 2.15 - 30, '#ffd98a', 10, 'center', 800);
  }

  // Warnings come from run.telegraphs — the same records the engine uses for hits.
  function telegraphPath(t, reach = 1) {
    ctx.beginPath();
    if (t.kind === 'line') {
      const c = Math.cos(t.facing), s = Math.sin(t.facing), hw = t.width / 2, L = t.length * reach;
      ctx.moveTo(t.x - s * hw, t.y + c * hw); ctx.lineTo(t.x - s * hw + c * L, t.y + c * hw + s * L);
      ctx.lineTo(t.x + s * hw + c * L, t.y - c * hw + s * L); ctx.lineTo(t.x + s * hw, t.y - c * hw); ctx.closePath();
    } else if (t.kind === 'fan') {
      ctx.moveTo(t.x, t.y); ctx.arc(t.x, t.y, t.range * reach, t.facing - t.arc / 2, t.facing + t.arc / 2); ctx.closePath();
    } else {
      ctx.arc(t.x, t.y, t.radius * reach, 0, Math.PI * 2);
    }
  }
  function drawTelegraphs(time) {
    for (const t of run.telegraphs) {
      if (!t.damage && !t.then) continue;
      const span = t.resolveAt - t.startAt;
      const k = t.done ? 1 : Math.min(1, (time - t.startAt) / span);
      const flash = t.done ? Math.max(0, 1 - (time - t.doneAt) / .28) : 0;
      ctx.save();
      // outline: full shape, always visible
      telegraphPath(t);
      const shockwave = t.then === 'shockwave';
      ctx.fillStyle = t.done
        ? `rgba(255,190,140,${(.35 * flash).toFixed(3)})`
        : shockwave ? 'rgba(247,197,116,.18)' : t.owner?.friendly ? 'rgba(75,188,140,.18)' : 'rgba(200,54,36,.12)';
      ctx.fill();
      ctx.strokeStyle = t.done
        ? `rgba(255,220,170,${flash.toFixed(3)})`
        : shockwave ? `rgba(255,207,125,${(.55 + k * .4).toFixed(3)})`
          : `rgba(${t.owner?.friendly ? '111,229,176' : '236,96,70'},${(.5 + k * .45).toFixed(3)})`;
      ctx.lineWidth = t.done ? 2.4 : 1.4;
      if (!t.done && k < .5) ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      // fill grows toward resolution, so the moment of impact is readable
      if (!t.done) {
        telegraphPath(t, t.kind === 'line' ? k : Math.max(.08, k));
        ctx.fillStyle = `rgba(214,62,40,${(.16 + k * .26).toFixed(3)})`;
        ctx.fill();
      }
      ctx.restore();
    }
  }
  function drawBursts(time) {
    for (const b of run.bursts) {
      const k = Math.min(1, (time - b.startedAt) / (b.until - b.startedAt));
      const color = b.kind === 'phoenix' ? '255,150,70'
        : b.kind === 'thunder' ? '170,210,255'
        : b.kind === 'perfectDodge' ? '255,228,125'
        : b.kind === 'drum' ? '250,185,95'
        : b.kind === 'combo' ? '255,215,110'
        : b.kind === 'chest' ? '145,235,215'
        : b.kind === 'shockwave' ? '244,197,116' : '255,120,90';
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const g = ctx.createRadialGradient(b.x, b.y, b.radius * k * .35, b.x, b.y, b.radius * (.48 + k * .52));
      g.addColorStop(0, `rgba(${color},0)`); g.addColorStop(.82, `rgba(${color},${(.46 * (1 - k)).toFixed(3)})`); g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = `rgba(${color},${(1 - k).toFixed(3)})`; ctx.lineWidth = 3.2 * (1 - k) + .7;
      ctx.beginPath(); ctx.arc(b.x, b.y, b.radius * (.45 + k * .55), 0, Math.PI * 2); ctx.stroke();
      if ((b.kind === 'thunder' || b.kind === 'perfectDodge') && !reducedMotion.matches) {
        ctx.beginPath();
        const spokes = b.kind === 'perfectDodge' ? 8 : 6;
        for (let i = 0; i < spokes; i++) {
          const a = i * Math.PI * 2 / spokes + b.x * .01;
          let x = b.x, y = b.y; ctx.moveTo(x, y);
          for (let j = 1; j <= 4; j++) { const d = b.radius * j / 4 * (.45 + k * .55); x = b.x + Math.cos(a + (j % 2 ? .18 : -.18)) * d; y = b.y + Math.sin(a + (j % 2 ? .18 : -.18)) * d; ctx.lineTo(x, y); }
        }
        ctx.stroke();
      } else if (b.kind === 'drum' && !reducedMotion.matches) {
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.radius * (.25 + k * .65), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Comparison tablet over a weapon the player could swap to.
  function drawSwapPrompt(time) {
    const item = run.swapCandidate;
    if (!item) return;
    const next = engine.MELEE_WEAPONS[item.type], cur = engine.MELEE_WEAPONS[run.player.meleeWeapon];
    const lines = [`按 E 换上 ${next.label}`, `伤害 ${next.damage}  间隔 ${next.cooldown}s  距离 ${next.range}`, `${next.note} · 现持${cur.label}`];
    ctx.save();
    ctx.font = '600 11px "Microsoft YaHei", sans-serif';
    const w = Math.max(...lines.map(line => ctx.measureText(line).width)) + 20, h = 52;
    const x = Math.max(8, Math.min(W - w - 8, item.x - w / 2)), y = Math.max(8, item.y - 46 - h);
    ctx.fillStyle = 'rgba(14,12,10,.86)'; roundRect(x, y, w, h, 6); ctx.fill();
    ctx.strokeStyle = 'rgba(232,200,128,.7)'; ctx.lineWidth = 1; roundRect(x + .5, y + .5, w - 1, h - 1, 6); ctx.stroke();
    ctx.restore();
    text(lines[0], x + w / 2, y + 15, '#f3d38a', 12, 'center', 800);
    text(lines[1], x + w / 2, y + 31, '#efe6cf', 10, 'center', 600);
    text(lines[2], x + w / 2, y + 45, 'rgba(236,222,190,.7)', 9, 'center', 500);
  }

  // Boss bar across the top once the emperor engages, with phase-threshold ticks.
  function drawBossBar(time) {
    const boss = run.emperor;
    if (!boss.alive || !boss.engaged) return;
    const m = motion.get(boss);
    const w = Math.min(420, W * .42), x = W / 2 - w / 2, y = 20;
    const ratio = Math.max(0, boss.hp / boss.maxHp), trail = m ? Math.min(1, Math.max(boss.hp, m.shownHp) / boss.maxHp) : ratio;
    ctx.save();
    ctx.fillStyle = 'rgba(8,8,7,.8)'; roundRect(x - 4, y - 4, w + 8, 16, 4); ctx.fill();
    ctx.strokeStyle = 'rgba(214,176,98,.6)'; ctx.lineWidth = 1; roundRect(x - 4.5, y - 4.5, w + 9, 17, 4); ctx.stroke();
    ctx.fillStyle = 'rgba(240,200,140,.5)'; roundRect(x, y, w * trail, 8, 2); ctx.fill();
    const g = ctx.createLinearGradient(x, 0, x + w, 0); g.addColorStop(0, '#7a1e16'); g.addColorStop(1, '#d4553a');
    ctx.fillStyle = g; roundRect(x, y, w * ratio, 8, 2); ctx.fill();
    for (const at of boss.thresholds) {
      const tx = x + w * at;
      ctx.fillStyle = ratio > at ? '#f3d38a' : 'rgba(243,211,138,.35)';
      ctx.fillRect(tx - 1, y - 5, 2, 18);
      ctx.beginPath(); ctx.moveTo(tx - 4, y - 7); ctx.lineTo(tx + 4, y - 7); ctx.lineTo(tx, y - 2); ctx.fill();
    }
    const marshalWarding = run.layer >= 5 && run.marshal?.alive && run.enemies.includes(run.marshal);
    const state = run.elapsed < boss.wardUntil ? '换阵护体' : engine.isOpen(boss, run.elapsed) ? '破绽' : marshalWarding ? '虎符减伤（先斩大将军）' : '';
    const label = `皇帝 · ${boss.phaseName}${state ? ' · ' + state : ''}`;
    const labelScale = W / (canvas.clientWidth || W);
    ctx.font = `800 ${13 * labelScale}px "Microsoft YaHei", "Noto Sans CJK SC", sans-serif`;
    const labelWidth = Math.min(ctx.measureText(label).width, 290 * labelScale) + 18 * labelScale;
    const labelHeight = 21 * labelScale;
    const labelTop = y + 13;
    roundRect(W / 2 - labelWidth / 2, labelTop, labelWidth, labelHeight, 4);
    ctx.fillStyle = 'rgba(21,14,10,.9)';
    ctx.fill();
    ctx.strokeStyle = state === '破绽' ? '#ddb46d' : 'rgba(212,177,118,.48)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    text(label, W / 2, labelTop + labelHeight / 2, state === '破绽' ? '#ffd98a' : '#f3e8cc', 13, 'center', 800);
  }

  function drawSwingTelegraph(actor, time, color) {
    if (actor.swingStartedAt === null || actor.swingStartedAt === undefined) return;
    const elapsed = Math.max(0, time - actor.swingStartedAt);
    const windup = actor.swingWindup || .025;
    const progress = Math.min(1, elapsed / (windup + .2));
    const facing = actor.swingFacing ?? actor.facing ?? 0;
    const span = Math.PI * 110 / 360 * (.85 + progress * .15);
    const radius = actor.swingRange || actor.attackRange || 48;
    ctx.save();
    ctx.globalAlpha = elapsed < windup ? .6 : Math.max(.12, .75 - (elapsed - windup) * 2.4);
    const wedge = ctx.createRadialGradient(actor.x, actor.y, radius * .25, actor.x, actor.y, radius);
    wedge.addColorStop(0, 'rgba(0,0,0,0)');
    wedge.addColorStop(.7, color);
    wedge.addColorStop(1, color.replace(/[\d.]+\)$/, '0.75)'));
    ctx.fillStyle = wedge;
    ctx.beginPath();
    ctx.moveTo(actor.x, actor.y);
    ctx.arc(actor.x, actor.y, radius, facing - span, facing + span);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = color.replace(/[\d.]+\)$/, '0.9)');
    ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.arc(actor.x, actor.y, radius, facing - span, facing + span); ctx.stroke();
    ctx.restore();
  }

  function drawWeaponRadius(player) {
    const weapon = player.meleeWeapon && engine.MELEE_WEAPONS[player.meleeWeapon];
    if (!weapon) return;
    ctx.save();
    ctx.strokeStyle = 'rgba(232,207,146,.2)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 7]);
    circle(player.x, player.y, weapon.range, null, ctx.strokeStyle, 1);
    ctx.setLineDash([]);
    ctx.restore();
  }

  function drawCrescentArc(cx, cy, radius, start, end, thick, color, fade, empowered) {
    const steps = 20;
    ctx.save();
    // 1. outer atmospheric blade-qi glow
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    for (let i = 0; i <= steps; i++) {
      const t = i / steps, a = start + (end - start) * t;
      ctx.lineTo(cx + Math.cos(a) * (radius + thick * .42 * t), cy + Math.sin(a) * (radius + thick * .42 * t));
    }
    for (let i = steps; i >= 0; i--) {
      const t = i / steps, a = start + (end - start) * t;
      const w = thick * 1.35 * Math.pow(t, 1.35);
      ctx.lineTo(cx + Math.cos(a) * Math.max(4, radius - w), cy + Math.sin(a) * Math.max(4, radius - w));
    }
    ctx.closePath();
    const sx = cx + Math.cos(start) * radius, sy = cy + Math.sin(start) * radius;
    const ex = cx + Math.cos(end) * radius, ey = cy + Math.sin(end) * radius;
    const g = ctx.createLinearGradient(sx, sy, ex, ey);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(.55, empowered ? 'rgba(255,212,96,.55)' : color);
    g.addColorStop(1, empowered ? '#fff3b8' : color);
    ctx.globalAlpha = fade * .88;
    ctx.fillStyle = g;
    ctx.fill();
    // 2. ink-shadow inner cut line for calligraphic contrast
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = fade * .48;
    ctx.strokeStyle = 'rgba(22,16,12,.75)';
    ctx.lineWidth = Math.max(1.2, thick * .16);
    ctx.beginPath(); ctx.arc(cx, cy, Math.max(6, radius - thick * .55), start + (end - start) * .25, end); ctx.stroke();
    // 3. razor-bright steel leading edge
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = fade;
    ctx.strokeStyle = empowered ? '#fff6c4' : '#fffdf6';
    ctx.lineWidth = Math.max(1.4, thick * .22);
    ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(cx, cy, radius, Math.max(start, end - .72), end); ctx.stroke();
    ctx.restore();
  }

  function drawPlayerSweep(time) {
    const player = run.player;
    const finish = weaponEffects[player.swingWeapon];
    if (player.swingStartedAt === null || !finish || player.swingWeapon === 'bow') return;
    const duration = player.swingWeapon === 'dualBlades' ? .2 : player.swingWeapon === 'spear' ? .22 : .28;
    const progress = Math.min(1, (time - player.swingStartedAt) / duration);
    const radius = player.swingRange;
    const facing = player.swingFacing;
    const shape = player.swingShape;
    const empowered = time < (player.perfectUntil || 0) || time < (player.drumUntil || 0);
    if (player.swingWeapon === 'crossbow') return;
    if (shape?.kind === 'line') { drawThrust(player, shape, progress, finish, empowered); return; }
    if (shape?.kind === 'circle') { drawSpin(player, shape, progress, finish, empowered); return; }
    const fade = Math.max(0, 1 - progress);
    if (player.swingWeapon === 'dualBlades') {
      const dir = player.swingIndex ? -1 : 1;
      const half = 1.18;
      const sweep = Math.min(progress * 2.1, 1) * half * 2;
      const s1 = dir > 0 ? facing - half : facing + half - sweep;
      const e1 = dir > 0 ? facing - half + sweep : facing + half;
      drawCrescentArc(player.x, player.y, radius, s1, e1, finish.width * 2.5, '#d8eeff', fade, empowered);
      if (progress > .18) {
        const p2 = Math.min(1, (progress - .18) / .82);
        const sw2 = Math.min(p2 * 2, 1) * half * 1.7;
        const s2 = dir > 0 ? facing + half * .85 - sw2 : facing - half * .85;
        const e2 = dir > 0 ? facing + half * .85 : facing - half * .85 + sw2;
        drawCrescentArc(player.x, player.y, radius * .86, s2, e2, finish.width * 2.1, '#ffe4a8', fade * .85, empowered);
      }
      return;
    }
    const dir = player.swingIndex ? -1 : 1;
    const half = shape?.kind === 'fan' ? Math.min(1.58, shape.arc / 2) : 1.15;
    const span = Math.min(progress * 2.05, 1) * half * 2;
    const start = dir > 0 ? Math.max(facing - half - .1, facing - half + span - Math.min(1.45, half * 1.3)) : facing + half - span;
    const end = dir > 0 ? facing - half + span : Math.min(facing + half + .1, facing + half - span + Math.min(1.45, half * 1.3));
    drawCrescentArc(player.x, player.y, radius, start, end, finish.width * 2.8, finish.color, fade, empowered);
    if (player.swingWeapon === 'mace' && !reducedMotion.matches) {
      const ix = player.x + Math.cos(facing) * radius * .78, iy = player.y + Math.sin(facing) * radius * .78;
      ctx.save();
      ctx.globalAlpha = fade * .85;
      ctx.strokeStyle = '#ffcf7c'; ctx.lineWidth = 1.6;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const a = facing + (i - 2.5) * .48;
        ctx.moveTo(ix, iy);
        ctx.lineTo(ix + Math.cos(a) * (10 + progress * 18), iy + Math.sin(a) * (10 + progress * 18));
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  function drawSpin(player, shape, progress, finish, empowered) {
    const fade = Math.max(0, 1 - progress);
    const lead = player.swingFacing + progress * Math.PI * 2.5;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (let k = 0; k < 20; k++) {
      const a0 = lead - k * .21, a1 = a0 - .22;
      ctx.strokeStyle = empowered ? '#ffe082' : finish.color;
      ctx.globalAlpha = fade * .9 * (1 - k / 20);
      ctx.lineWidth = finish.width * 1.25 * (1 - k / 24);
      ctx.beginPath(); ctx.arc(player.x, player.y, shape.radius * .93, a1, a0); ctx.stroke();
    }
    const hx = player.x + Math.cos(lead) * shape.radius * .93, hy = player.y + Math.sin(lead) * shape.radius * .93;
    ctx.globalAlpha = fade * .75; ctx.strokeStyle = '#e5dec9'; ctx.lineWidth = 1.3;
    ctx.beginPath(); ctx.moveTo(player.x, player.y); ctx.lineTo(hx, hy); ctx.stroke();
    ctx.fillStyle = '#fff5d6'; ctx.beginPath(); ctx.arc(hx, hy, 5.5, 0, Math.PI * 2); ctx.fill();
    ctx.globalAlpha = fade * .22; ctx.fillStyle = finish.color;
    ctx.beginPath(); ctx.arc(player.x, player.y, shape.radius, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
  function drawThrust(player, shape, progress, finish, empowered) {
    const fade = Math.max(0, 1 - progress);
    const reach = shape.length * Math.min(1, progress * 3.2);
    const c = Math.cos(shape.facing), s = Math.sin(shape.facing);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createLinearGradient(player.x, player.y, player.x + c * shape.length, player.y + s * shape.length);
    g.addColorStop(0, 'rgba(255,255,255,0)'); g.addColorStop(1, empowered ? '#ffe588' : finish.color);
    ctx.globalAlpha = fade * .86;
    ctx.fillStyle = g;
    const hw = shape.width / 2 * (1 - progress * .45);
    ctx.beginPath();
    ctx.moveTo(player.x - s * hw * .3, player.y + c * hw * .3);
    ctx.lineTo(player.x + c * reach - s * hw, player.y + s * reach + c * hw);
    ctx.lineTo(player.x + c * (reach + 14), player.y + s * (reach + 14));
    ctx.lineTo(player.x + c * reach + s * hw, player.y + s * reach - c * hw);
    ctx.lineTo(player.x + s * hw * .3, player.y - c * hw * .3);
    ctx.closePath(); ctx.fill();
    if (!reducedMotion.matches) {
      ctx.save();
      ctx.translate(player.x + c * reach * .52, player.y + s * reach * .52);
      ctx.rotate(shape.facing);
      ctx.strokeStyle = `rgba(255,244,210,${(fade * .7).toFixed(3)})`; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(0, 0, 5 + progress * 5, hw * .9 + 4, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    const tx = player.x + c * (reach + 10), ty = player.y + s * (reach + 10);
    ctx.globalAlpha = fade; ctx.strokeStyle = '#fffdf5'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(player.x + c * reach * .32, player.y + s * reach * .32); ctx.lineTo(tx, ty); ctx.stroke();
    ctx.restore();
  }

  // Derive game events from state changes so the engine stays untouched.
  let eventState = null;
  function snapshot() {
    return {
      hp: run.player.hp, phase: run.phase, layer: run.layer,
      melee: run.player.meleeWeapon, ammo: run.player.bowAmmo,
      alive: run.enemies.reduce((n, e) => n + (e.alive && !e.friendly ? 1 : 0), 0) + (run.emperor.alive ? 1 : 0),
      bossPhase: run.emperor.phase, revives: run.reviveCharges
    };
  }
  function cueEvents() {
    const now = snapshot();
    const before = eventState;
    eventState = now;
    if (!before) return;
    if (now.phase === 'over' && before.phase !== 'over') { audio?.event?.('over'); return; }
    if (now.phase === 'upgrade' && before.phase !== 'upgrade') { audio?.event?.('clear'); return; }
    if (now.phase === 'playing' && before.phase === 'upgrade') { audio?.event?.('levelup'); return; }
    if (now.layer !== before.layer || now.phase !== 'playing') return;
    if (now.revives < before.revives) audio?.event?.('revive');
    else if (now.hp < before.hp - .5) { audio?.event?.('hurt', Math.min(1, (before.hp - now.hp) / 12)); shake = Math.max(shake, 3 + Math.min(6, before.hp - now.hp)); }
    else if (now.hp > before.hp + .5) { audio?.event?.('heal'); announce(run.player.x, run.player.y, `体力 +${Math.round(now.hp - before.hp)}`, '#cfe8a8'); spawnPuff(run.player.x, run.player.y, 'rgba(180,220,140,.6)', 6, .5); }
    if (now.melee !== before.melee && now.melee || now.ammo > before.ammo + .5) {
      audio?.event?.('pickup');
      const label = now.melee !== before.melee && now.melee ? `获得${engine.MELEE_WEAPONS[now.melee]?.label || '兵器'}` : `箭 +${Math.round(now.ammo - before.ammo)}`;
      announce(run.player.x, run.player.y, label, '#f3d38a');
      spawnPuff(run.player.x, run.player.y, 'rgba(240,205,130,.7)', 8, .55);
    }
    if (now.alive < before.alive) { audio?.event?.('defeat'); shake = Math.max(shake, 2.2); }
    if (now.bossPhase > before.bossPhase) { audio?.event?.('drum'); shake = Math.max(shake, 7); }
  }

  function cueCombat() {
    const player = run.player;
    for (const cue of run.combatCues) {
      const distance = Math.hypot(cue.x - player.x, cue.y - player.y);
      const gain = Math.max(0, 1 - distance / 360) * (cue.weapon === 'guard' ? .62 : 1);
      audio?.cue(cue.kind, cue.weapon, gain, cue.delay);
      if (cue.kind === 'perfectDodge') {
        shake = Math.max(shake, 2.6);
        spawnPuff(cue.x, cue.y, 'rgba(255,230,130,.8)', 10, .8);
      } else if (cue.kind === 'playerDash') {
        spawnPuff(cue.x, cue.y + 8, 'rgba(215,205,175,.5)', 5, .5);
      } else if (cue.kind === 'drum') {
        shake = Math.max(shake, 4.5);
        spawnPuff(cue.x, cue.y, 'rgba(245,185,95,.85)', 14, 1.1);
      } else if (cue.kind === 'chest') {
        spawnPuff(cue.x, cue.y, 'rgba(155,235,215,.8)', 10, .85);
      } else if (cue.kind === 'block') {
        spawnPuff(cue.x, cue.y, 'rgba(240,210,145,.75)', 5, .55);
      } else if (cue.kind === 'impact') {
        if (impacts.length === 40) impacts.shift();
        const angle = Math.atan2(cue.y - player.y, cue.x - player.x);
        impacts.push({...cue, angle, start: run.elapsed + cue.delay});
        if (cue.weapon === 'poleaxe' || cue.weapon === 'mace' || cue.weapon === 'halberd' || cue.weapon === 'meteor') {
          shake = Math.max(shake, 1.8);
        }
      }
    }
  }

  function drawImpacts(time) {
    for (const impact of impacts) {
      const progress = (time - impact.start) / .28;
      if (progress < 0 || progress >= 1) continue;
      const effect = weaponEffects[impact.weapon] || weaponEffects.sword;
      const {x, y} = impact;
      if (!impact.puffed) {
        impact.puffed = true;
        spawnPuff(x, y, impact.weapon === 'guard' ? 'rgba(190,65,45,.8)' : 'rgba(175,45,30,.78)', 4, .55);
        spawnPuff(x, y, 'rgba(255,225,155,.72)', 3, .65);
      }
      ctx.save();
      const fade = 1 - progress;
      ctx.globalAlpha = fade * .9;
      circle(x, y, 5 + effect.burst * progress, null, effect.color, effect.width * .95 * fade + .4);
      ctx.globalCompositeOperation = 'lighter';
      circle(x, y, 5 + 8 * fade, `rgba(255,242,200,${(.68 * fade).toFixed(3)})`, null);
      if (progress < .55 && !reducedMotion.matches) {
        const starFade = 1 - progress / .55;
        const len = (10 + effect.burst * .48) * starFade;
        const rot = (impact.angle || 0) + .35;
        ctx.save();
        ctx.translate(x, y); ctx.rotate(rot);
        ctx.strokeStyle = '#fffdf2'; ctx.lineWidth = 2.1 * starFade;
        ctx.beginPath();
        ctx.moveTo(-len, 0); ctx.lineTo(len, 0);
        ctx.moveTo(0, -len * .58); ctx.lineTo(0, len * .58);
        ctx.stroke();
        ctx.restore();
      }
      if (!reducedMotion.matches) {
        ctx.strokeStyle = effect.color;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        const count = effect.sparks + 2;
        for (let i = 0; i < count; i++) {
          const spread = (impact.angle || 0) + (i - (count - 1) / 2) * .42 + (i % 2 ? .14 : -.14);
          const from = 4 + effect.burst * .85 * progress;
          const to = from + (8 + (i % 3) * 4) * fade;
          ctx.moveTo(x + Math.cos(spread) * from, y + Math.sin(spread) * from);
          ctx.lineTo(x + Math.cos(spread) * to, y + Math.sin(spread) * to);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  function drawArrowEffects(time) {
    for (const arrow of run.projectileEffects) {
      const progress = Math.min(1, (time - arrow.startedAt) / (arrow.until - arrow.startedAt));
      const x = arrow.x1 + (arrow.x2 - arrow.x1) * progress;
      const y = arrow.y1 + (arrow.y2 - arrow.y1) * progress;
      const angle = Math.atan2(arrow.y2 - arrow.y1, arrow.x2 - arrow.x1);
      ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
      if (arrow.bolt) {
        ctx.globalCompositeOperation = 'lighter';
        const trail = ctx.createLinearGradient(-72, 0, 12, 0);
        trail.addColorStop(0, 'rgba(180,235,255,0)');
        trail.addColorStop(.7, 'rgba(245,220,145,.8)');
        trail.addColorStop(1, '#ffffff');
        ctx.strokeStyle = trail; ctx.lineWidth = 3.4;
        ctx.beginPath(); ctx.moveTo(-72, 0); ctx.lineTo(12, 0); ctx.stroke();
        if (!reducedMotion.matches) {
          ctx.strokeStyle = 'rgba(255,240,190,.75)'; ctx.lineWidth = 1.4;
          ctx.beginPath(); ctx.moveTo(-2, -6); ctx.lineTo(9, 0); ctx.lineTo(-2, 6); ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      if (!reducedMotion.matches) {
        const trail = ctx.createLinearGradient(-44, 0, 0, 0);
        trail.addColorStop(0, 'rgba(247,206,128,0)');
        trail.addColorStop(1, arrow.hostile ? 'rgba(242,105,75,.82)' : 'rgba(252,216,136,.82)');
        ctx.strokeStyle = trail;
        ctx.lineWidth = 3.2;
        ctx.beginPath(); ctx.moveTo(-44, 0); ctx.lineTo(0, 0); ctx.stroke();
      }
      ctx.strokeStyle = '#a77a45'; ctx.lineWidth = 1.9;
      ctx.beginPath(); ctx.moveTo(-12, 0); ctx.lineTo(8, 0); ctx.stroke();
      ctx.fillStyle = '#f2ecda'; ctx.beginPath(); ctx.moveTo(14, 0); ctx.lineTo(6, -3.4); ctx.lineTo(7.5, 0); ctx.lineTo(6, 3.4); ctx.closePath(); ctx.fill();
      ctx.fillStyle = arrow.hostile ? '#c93f2c' : '#9e3a2b';
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(-16, -3.8); ctx.lineTo(-8, -1); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(-11, 0); ctx.lineTo(-16, 3.8); ctx.lineTo(-8, 1); ctx.closePath(); ctx.fill();
      ctx.restore();
    }
  }

  const mapCanvas = document.createElement('canvas');
  const mapCtx = mapCanvas.getContext('2d');
  let mapImg = null;
  function stampExploredBuffers() {
    const fog = engine.FOG;
    const cols = Math.ceil(W / fog.cellSize), rows = Math.ceil(H / fog.cellSize);
    if (mapCanvas.width !== cols || !mapImg) {
      mapCanvas.width = cols; mapCanvas.height = rows;
      mapImg = mapCtx.createImageData(cols, rows);
      run.exploredReset = true;
    }
    const fw = fogCanvas.width, fh = fogCanvas.height;
    const brush = fogBrush.width, half = brush / 2, step = fog.cellSize * FOG_SCALE, centre = step / 2;
    if (run.exploredReset) {
      memoryCtx.clearRect(0, 0, fw, fh);
      for (let i = 0; i < run.explored.length; i++) {
        const on = run.explored[i];
        mapImg.data[i * 4] = on ? 120 : 10; mapImg.data[i * 4 + 1] = on ? 104 : 12;
        mapImg.data[i * 4 + 2] = on ? 76 : 11; mapImg.data[i * 4 + 3] = on ? 220 : 170;
        if (on) {
          const row = Math.floor(i / cols), col = i - row * cols;
          memoryCtx.drawImage(fogBrush, col * step + centre - half, row * step + centre - half, brush, brush);
        }
      }
      mapCtx.putImageData(mapImg, 0, 0);
      run.exploredReset = false;
      run.exploredDirty = false;
      if (run.newlyExplored) run.newlyExplored.length = 0;
      return;
    }
    if (run.newlyExplored?.length) {
      for (const idx of run.newlyExplored) {
        const row = Math.floor(idx / cols), col = idx - row * cols;
        memoryCtx.drawImage(fogBrush, col * step + centre - half, row * step + centre - half, brush, brush);
        mapImg.data[idx * 4] = 120; mapImg.data[idx * 4 + 1] = 104;
        mapImg.data[idx * 4 + 2] = 76; mapImg.data[idx * 4 + 3] = 220;
      }
      mapCtx.putImageData(mapImg, 0, 0);
      run.newlyExplored.length = 0;
      run.exploredDirty = false;
    }
  }

  function drawFog() {
    stampExploredBuffers();
    const fog = engine.FOG;
    const fw = fogCanvas.width, fh = fogCanvas.height;
    fogCtx.globalCompositeOperation = 'source-over';
    fogCtx.globalAlpha = 1;
    fogCtx.fillStyle = '#040807';
    fogCtx.fillRect(0, 0, fw, fh);
    fogCtx.globalCompositeOperation = 'destination-out';
    fogCtx.globalAlpha = .5;
    fogCtx.drawImage(memoryCanvas, 0, 0, fw, fh);
    fogCtx.globalAlpha = 1;
    const px = run.player.x * FOG_SCALE, py = run.player.y * FOG_SCALE;
    const radius = fog.revealRadius * FOG_SCALE;
    const inner = (fog.revealRadius - fog.fade * 2.2) * FOG_SCALE;
    const gradient = fogCtx.createRadialGradient(px, py, inner, px, py, radius);
    gradient.addColorStop(0, 'rgba(0,0,0,1)');
    gradient.addColorStop(.55, 'rgba(0,0,0,.92)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    fogCtx.fillStyle = gradient;
    fogCtx.beginPath();
    fogCtx.arc(px, py, radius, 0, Math.PI * 2);
    fogCtx.fill();
    fogCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(fogCanvas, 0, 0, W, H);
  }

  function drawEmperor(time) {
    const boss = run.emperor;
    const m = moveState(boss, time);
    if (!boss.alive) {
      if (m.alive) { m.alive = false; spawnPuff(boss.x, boss.y, 'rgba(201,162,76,.85)', 26, 1.7); spawnPuff(boss.x, boss.y, 'rgba(25,22,20,.85)', 18, 1.35); shake = Math.max(shake, 9); }
      const pulse = .5 + Math.sin(time * 2.5) * .5;
      circle(boss.x, boss.y, 30 + pulse * 3, 'rgba(219,190,119,.1)', `rgba(232,200,128,${.4 + pulse * .3})`, 1.5);
      text('关底已破', boss.x, boss.y + 1, '#f0d690', 12, 'center', 700);
      return;
    }
    m.alive = true;
    const hurt = boss.hitUntil > run.elapsed;
    const recoil = hurt ? Math.max(0, (boss.hitUntil - run.elapsed) / .2) : 0;
    if (boss.dash && !reducedMotion.matches) spawnPuff(boss.x, boss.y + 10, 'rgba(95,45,30,.55)', 1, .45);
    if (boss.phase > 0 || boss.engaged) {
      const a = .16 + boss.phase * .07 + (reducedMotion.matches ? 0 : Math.sin(time * 6) * .08);
      const g = ctx.createRadialGradient(boss.x, boss.y, 10, boss.x, boss.y, 58);
      g.addColorStop(0, `rgba(220,85,52,${a})`); g.addColorStop(1, 'rgba(220,85,52,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(boss.x, boss.y, 58, 0, Math.PI * 2); ctx.fill();
    }
    drawFigure(boss.x, boss.y, boss.radius || 25, {
      robe: '#26181a', inner: '#9c2d20', trim: '#f2cf75', sash: '#c93e2b', cape: '#6e1c16',
      skin: '#d4b58e', head: 'crown', imperial: true, beard: true, m, recoil,
      ghost: hurt && Math.floor(time * 30) % 2
    }, time);
    // Imperial ceremonial jian sword (天子剑)
    drawBlade(boss.x + Math.cos(m.smoothFacing || 0) * 8, boss.y - 2 + Math.sin(m.smoothFacing || 0) * 8, m.smoothFacing, 31, '#f2dfa8', true);
    if (run.elapsed < boss.wardUntil) {
      ctx.save(); ctx.strokeStyle = 'rgba(248,220,145,.88)'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.arc(boss.x, boss.y - 4, 38, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    } else if (engine.isOpen(boss, run.elapsed)) drawOpening(boss, time);
    else if (run.layer >= 5 && run.marshal?.alive && run.enemies.includes(run.marshal)) {
      ctx.save(); ctx.strokeStyle = 'rgba(235,175,85,.62)'; ctx.lineWidth = 1.6; ctx.setLineDash([5, 4]);
      ctx.beginPath(); ctx.arc(boss.x, boss.y - 2, 34, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]); ctx.restore();
    }
    if (!boss.engaged) drawHealthBar(boss, 78, '皇帝');
  }

  function drawWeaponCompass(player, time) {
    if (player.hasWeapon || !run.weaponPickups?.length) return;
    let nearest = null, best = Infinity;
    for (const w of run.weaponPickups) {
      if (w.collected) continue;
      const d = Math.hypot(w.x - player.x, w.y - player.y);
      if (d < best) { best = d; nearest = w; }
    }
    if (!nearest || best < 42) return;
    const angle = Math.atan2(nearest.y - player.y, nearest.x - player.x);
    const pulse = .6 + Math.sin(time * 5) * .3;
    const dist = 34;
    const ax = player.x + Math.cos(angle) * dist, ay = player.y + Math.sin(angle) * dist;
    ctx.save();
    ctx.translate(ax, ay); ctx.rotate(angle);
    ctx.globalAlpha = pulse;
    ctx.fillStyle = '#f6dc92';
    ctx.beginPath(); ctx.moveTo(7, 0); ctx.lineTo(-3, -4.2); ctx.lineTo(-1, 0); ctx.lineTo(-3, 4.2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  function drawPlayer(time) {
    const player = run.player;
    const m = moveState(player, time);
    const hurt = run.flashUntil > run.elapsed;
    const perfect = time < (player.perfectUntil || 0);
    const drummed = time < (player.drumUntil || 0);
    const swinging = player.swingStartedAt !== null;
    const lunge = swinging ? Math.sin(Math.min(1, (time - player.swingStartedAt) / .24) * Math.PI) : 0;
    if (m.speed > .9 && run.elapsed - m.lastDust > .14) { m.lastDust = run.elapsed; spawnPuff(player.x - m.side * 6, player.y + 15, 'rgba(205,190,150,.35)', 2, .35); }
    // Dash ghost afterimages (身法残影)
    for (let i = m.trail.length - 1; i >= 0; i--) {
      const ghost = m.trail[i];
      if (time >= ghost.until) { m.trail.splice(i, 1); continue; }
      const alpha = (ghost.until - time) / .24 * .42;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = ghost.perfect ? '#ffe48e' : '#9ee5d4';
      ctx.beginPath(); ctx.ellipse(ghost.x, ghost.y - 2, 11, 17, 0, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
    }
    const ring = ctx.createRadialGradient(player.x, player.y + 10, 8, player.x, player.y + 10, 34);
    ring.addColorStop(0, hurt ? 'rgba(230,110,80,.32)' : perfect ? 'rgba(255,226,120,.38)' : drummed ? 'rgba(250,175,90,.34)' : 'rgba(240,215,150,.2)');
    ring.addColorStop(1, 'rgba(240,215,150,0)');
    ctx.fillStyle = ring; ctx.beginPath(); ctx.ellipse(player.x, player.y + 12, 34, 13, 0, 0, Math.PI * 2); ctx.fill();
    if (perfect || drummed) {
      ctx.save();
      ctx.strokeStyle = perfect ? 'rgba(255,232,135,.72)' : 'rgba(250,185,95,.68)';
      ctx.lineWidth = 1.6;
      ctx.beginPath(); ctx.ellipse(player.x, player.y + 11, 22 + Math.sin(time * 10) * 2, 8.5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.restore();
    }
    drawWeaponCompass(player, time);
    drawFigure(player.x, player.y, 18, {
      robe: '#dfd8c5', inner: '#43525c', trim: '#9c8660', sash: '#a33b2e', bracer: '#3e3328',
      cape: '#8e362a', ribbon: '#c64535', skin: '#d5b790', head: 'loose',
      m, lunge, ghost: hurt && Math.floor(time * 22) % 2
    }, time);
    const aim = m.smoothFacing ?? player.facing ?? 0;
    if (player.meleeWeapon === 'spear') {
      const thrust = player.swingStartedAt !== null && player.swingWeapon === 'spear' ? Math.sin(Math.min(1, (time - player.swingStartedAt) / .22) * Math.PI) * 16 : 0;
      drawSpear(player.x + Math.cos(aim) * (6 + thrust), player.y - 2 + Math.sin(aim) * (6 + thrust), aim, 44);
    } else if (SKETCHED.has(player.meleeWeapon)) {
      const activeSwing = player.swingStartedAt !== null && player.swingWeapon === player.meleeWeapon;
      const swing = activeSwing ? Math.sin(Math.min(1, (time - player.swingStartedAt) / .26) * Math.PI) : 0;
      const push = player.meleeWeapon === 'halberd' ? swing * 14 : swing * 4;
      drawWeaponSketch(player.meleeWeapon, player.x + Math.cos(aim) * (6 + push), player.y - 2 + Math.sin(aim) * (6 + push), aim, time, swing);
    } else if (player.meleeWeapon === 'poleaxe') {
      const swing = player.swingStartedAt !== null ? Math.sin(Math.min(1, (time - player.swingStartedAt) / .28) * Math.PI) * .55 : 0;
      drawPoleaxe(player.x + Math.cos(aim) * 6, player.y - 2 + Math.sin(aim) * 6, aim + swing);
    } else if (player.meleeWeapon) {
      const len = player.meleeWeapon === 'longSword' ? 28 : 23;
      const swing = player.swingStartedAt !== null ? Math.sin(Math.min(1, (time - player.swingStartedAt) / .26) * Math.PI) * .5 : 0;
      drawBlade(player.x + Math.cos(aim) * 6, player.y - 2 + Math.sin(aim) * 6, aim + swing, len, perfect ? '#fff1b8' : '#dce3da');
    } else if (player.bowAmmo > 0) {
      ctx.save(); ctx.translate(player.x, player.y - 2); ctx.rotate(aim);
      ctx.strokeStyle = '#6b4526'; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(12, 0, 10, -1.15, 1.15); ctx.stroke();
      ctx.strokeStyle = '#d9b46a'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(12, 0, 10, -1.15, 1.15); ctx.stroke();
      ctx.strokeStyle = '#efe4c6'; ctx.lineWidth = .7; ctx.beginPath(); ctx.moveTo(16.2, -9.1); ctx.lineTo(16.2, 9.1); ctx.stroke();
      ctx.restore();
    }
    text('被囚者', player.x, player.y + 34, '#efe6cf', 10, 'center', 650);
  }


  // ---- Stage banner, low-health pulse and minimap ----
  const numerals = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九', '十'];
  function layerName(n) {
    if (n <= 10) return numerals[n];
    if (n < 20) return '十' + numerals[n - 10];
    const tens = Math.floor(n / 10), ones = n % 10;
    return (tens < 10 ? numerals[tens] : String(tens)) + '十' + (ones ? numerals[ones] : '');
  }
  function drawStageBanner() {
    const t = run.stageElapsed;
    if (t > 2.6 || run.phase !== 'playing') return;
    const alpha = t < .35 ? t / .35 : t > 1.9 ? Math.max(0, (2.6 - t) / .7) : 1;
    const rise = reducedMotion.matches ? 0 : (1 - Math.min(1, t / .5)) * 12;
    ctx.save();
    ctx.globalAlpha = alpha;
    const band = ctx.createLinearGradient(0, 0, W, 0);
    band.addColorStop(0, 'rgba(10,12,11,0)'); band.addColorStop(.25, 'rgba(10,12,11,.78)'); band.addColorStop(.75, 'rgba(10,12,11,.78)'); band.addColorStop(1, 'rgba(10,12,11,0)');
    ctx.fillStyle = band;
    ctx.fillRect(0, H / 2 - 62 + rise, W, 112);
    ctx.strokeStyle = 'rgba(214,182,120,.45)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(W * .3, H / 2 - 56 + rise); ctx.lineTo(W * .7, H / 2 - 56 + rise); ctx.moveTo(W * .3, H / 2 + 44 + rise); ctx.lineTo(W * .7, H / 2 + 44 + rise); ctx.stroke();
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#f2dfae';
    ctx.font = '600 44px "STSong", "Songti SC", "Noto Serif SC", "SimSun", serif';
    ctx.fillText(`第${layerName(run.layer)}层`, W / 2 - 18, H / 2 - 12 + rise);
    // vermilion seal
    const sx = W / 2 + ctx.measureText(`第${layerName(run.layer)}层`).width / 2 + 4, sy = H / 2 - 30 + rise;
    ctx.fillStyle = '#a3352a'; ctx.fillRect(sx, sy, 30, 34);
    ctx.strokeStyle = '#f5e2c0'; ctx.lineWidth = 1.4; ctx.strokeRect(sx + 3, sy + 3, 24, 28);
    ctx.fillStyle = '#fbeedd'; ctx.font = '600 18px "STSong", "Songti SC", serif'; ctx.fillText('宫', sx + 15, sy + 18);
    ctx.font = '500 13px "Microsoft YaHei", sans-serif';
    ctx.fillStyle = 'rgba(236,222,190,.85)';
    const intro = {1: '寻找武器 · 击败皇帝方可前进', 2: '盾兵登场 · 绕到背后或等它挥盾', 3: '弓手登场 · 看见红线就横移', 4: '枪兵登场 · 躲开冲刺再反击'}[run.layer] || '大将军镇守 · 盾阵弓阵枪阵';
    ctx.fillText(`${run.sceneName} · ${intro}`, W / 2, H / 2 + 28 + rise);
    ctx.restore();
  }
  function drawLowHealth(time) {
    const ratio = run.player.hp / run.player.maxHp;
    if (ratio > .3 || run.phase !== 'playing') return;
    const beat = reducedMotion.matches ? .5 : Math.pow(Math.max(0, Math.sin(time * 5.2)), 6);
    const a = (.16 + beat * .22) * (1 - ratio / .3 * .5);
    const g = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * .38, W / 2, H / 2, Math.hypot(W, H) * .56);
    g.addColorStop(0, 'rgba(120,18,10,0)'); g.addColorStop(1, `rgba(120,18,10,${a.toFixed(3)})`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function drawMinimap() {
    const fog = engine.FOG, cols = Math.ceil(W / fog.cellSize);
    const mw = 132, mh = Math.round(mw * H / W), x0 = W - mw - 22, y0 = H - mh - 58;
    ctx.save();
    ctx.globalAlpha = .9;
    ctx.fillStyle = 'rgba(8,10,9,.7)'; ctx.fillRect(x0 - 4, y0 - 4, mw + 8, mh + 8);
    ctx.imageSmoothingEnabled = true;
    if (mapCanvas.width) ctx.drawImage(mapCanvas, x0, y0, mw, mh);
    ctx.strokeStyle = 'rgba(214,182,120,.55)'; ctx.lineWidth = 1; ctx.strokeRect(x0 - 4.5, y0 - 4.5, mw + 9, mh + 9);
    for (const relic of run.relics || []) {
      if (relic.collected) continue;
      const ri = Math.floor(relic.y / fog.cellSize) * cols + Math.floor(relic.x / fog.cellSize);
      if (run.explored[ri]) {
        ctx.fillStyle = relic.kind === 'drum' ? '#f6ba62' : '#8ef0d4';
        ctx.beginPath(); ctx.arc(x0 + relic.x / W * mw, y0 + relic.y / H * mh, 2.2, 0, Math.PI * 2); ctx.fill();
      }
    }
    const px = x0 + run.player.x / W * mw, py = y0 + run.player.y / H * mh;
    ctx.fillStyle = '#f5ead0'; ctx.beginPath(); ctx.arc(px, py, 2.6, 0, Math.PI * 2); ctx.fill();
    if (run.marshal?.alive && run.enemies.includes(run.marshal)) {
      const mi = Math.floor(run.marshal.y / fog.cellSize) * cols + Math.floor(run.marshal.x / fog.cellSize);
      if (run.explored[mi]) { ctx.fillStyle = '#e8a846'; ctx.beginPath(); ctx.arc(x0 + run.marshal.x / W * mw, y0 + run.marshal.y / H * mh, 2.7, 0, Math.PI * 2); ctx.fill(); }
    }
    const boss = run.emperor;
    const bi = Math.floor(boss.y / fog.cellSize) * cols + Math.floor(boss.x / fog.cellSize);
    if (boss.alive && run.explored[bi]) { ctx.fillStyle = '#d24a35'; ctx.beginPath(); ctx.arc(x0 + boss.x / W * mw, y0 + boss.y / H * mh, 3, 0, Math.PI * 2); ctx.fill(); }
    ctx.globalAlpha = 1;
    text('宫苑舆图', x0 + mw / 2, y0 - 11, 'rgba(232,214,170,.75)', 9, 'center', 600);
    ctx.restore();
  }

  function drawHitEvents(now) {
    const list = run.hitEvents;
    if (!list?.length) return;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const ev of list) {
      if (now < ev.start || now >= ev.until) continue;
      const span = ev.until - ev.start;
      const p = (now - ev.start) / span;
      const pop = p < .18 ? 1 + (1 - p / .18) * .32 : 1;
      const alpha = p < .12 ? p / .12 : Math.min(1, (1 - p) * 2.2);
      const baseSize = ev.kind === 'perfect' || ev.kind === 'combo' ? 18 : ev.kind === 'crit' || ev.kind === 'break' ? 18 : ev.kind === 'block' || ev.kind === 'ward' ? 13 : 15;
      const color = ev.kind === 'perfect' ? '#ffe878'
        : ev.kind === 'combo' ? '#ffd97d'
        : ev.kind === 'crit' ? '#ffcf54'
        : ev.kind === 'break' ? '#ff9d5c'
        : ev.kind === 'dodge' ? '#9ef5d8'
        : ev.kind === 'block' || ev.kind === 'ward' ? '#c8cfd4'
        : ev.kind === 'ally' ? '#f0a590' : '#ffe4a6';
      const rise = reducedMotion.matches ? 0 : p * (ev.kind === 'crit' || ev.kind === 'perfect' ? 28 : 20);
      ctx.globalAlpha = alpha;
      ctx.font = `800 ${Math.round(baseSize * pop)}px "Microsoft YaHei", sans-serif`;
      ctx.lineWidth = 3.2;
      ctx.strokeStyle = 'rgba(22,12,6,.88)';
      const label = ev.kind === 'crit' ? `暴击 ${ev.text}` : ev.text;
      ctx.strokeText(label, ev.x, ev.y - 28 - rise);
      ctx.fillStyle = color;
      ctx.fillText(label, ev.x, ev.y - 28 - rise);
    }
    ctx.restore();
  }

  function drawComboBadge(now) {
    if (!run.combo || run.combo < 2 || now >= (run.comboUntil || 0)) return;
    const ratio = Math.max(0, Math.min(1, (run.comboUntil - now) / 4.5));
    const x = 24, y = 26, w = 118, h = 42;
    ctx.save();
    ctx.fillStyle = 'rgba(14,12,10,.82)';
    roundRect(x, y, w, h, 6); ctx.fill();
    ctx.strokeStyle = run.combo >= 10 ? 'rgba(255,212,104,.85)' : 'rgba(214,182,120,.55)';
    ctx.lineWidth = 1.2;
    roundRect(x + .5, y + .5, w - 1, h - 1, 6); ctx.stroke();
    ctx.fillStyle = run.combo >= 10 ? '#ffe07d' : '#f3d894';
    ctx.font = '800 19px "STSong", "Songti SC", "Noto Serif SC", serif';
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
    ctx.fillText(`${run.combo} 连斩`, x + 11, y + 17);
    ctx.fillStyle = 'rgba(255,255,255,.14)';
    roundRect(x + 11, y + 31, w - 22, 4, 2); ctx.fill();
    ctx.fillStyle = run.combo >= 10 ? '#ffd25a' : '#d9b15f';
    roundRect(x + 11, y + 31, (w - 22) * ratio, 4, 2); ctx.fill();
    ctx.restore();
  }

  let lastDraw = performance.now();
  function draw() {
    const nowMs = performance.now();
    const dt = Math.min(.05, (nowMs - lastDraw) / 1000);
    lastDraw = nowMs;
    let sx = 0, sy = 0;
    if (shake > .05 && !reducedMotion.matches && mode === 'playing') { sx = (Math.random() - .5) * shake; sy = (Math.random() - .5) * shake; }
    shake *= .86;
    ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, sx * canvas.width / W, sy * canvas.height / H);
    const time = run?.elapsed || performance.now() / 1000;
    drawBackdrop(time);
    if (!run) {
      text('收集武器 · 避开危险区域 · 寻找出口', W / 2, H / 2 + 168, 'rgba(237,225,194,.72)', 14, 'center', 500);
      return;
    }
    const worldUnitsPerCssPixel = W / (canvas.clientWidth || W);
    for (const hazard of run.hazards) {
      hazardArt.draw(ctx, hazard, time, engine.hazardState(hazard, run.stageElapsed), worldUnitsPerCssPixel);
    }
    for (const relic of run.relics || []) drawRelic(relic, time);
    for (const weapon of run.weaponPickups) drawWeapon(weapon, time);
    for (const item of run.healingItems) drawHealingItem(item, time);
    drawWeaponRadius(run.player);
    for (const enemy of run.enemies) {
      if (!enemy.alive) continue;
      drawSwingTelegraph(enemy, time, enemy.friendly ? 'rgba(146,220,157,.32)' : 'rgba(225,124,92,.3)');
    }
    drawTelegraphs(time);
    drawPlayerSweep(time);
    for (const enemy of run.enemies) drawEnemy(enemy, time);
    drawEmperor(time);
    drawPlayer(time);
    drawArrowEffects(time);
    drawBursts(time);
    drawImpacts(time);
    drawParticles(mode === 'playing' ? dt : 0);
    drawAnnouncements(mode === 'playing' ? dt : 0);
    drawHitEvents(run.elapsed);
    drawLight(time);
    drawFog();
    drawLowHealth(time);
    drawHurtVignette();
    drawSwapPrompt(time);
    drawMinimap();
    drawComboBadge(run.elapsed);
    drawBossBar(time);
    drawStageBanner();
    text('未探索区域被黑雾遮挡', W - 28, 48, 'rgba(226,220,197,.68)', 10, 'right', 500);
    if (run.phase === 'upgrade') {
      ctx.fillStyle = 'rgba(213,190,130,.8)';
      ctx.fillRect(W / 2 - 1, H / 2 - 30, 2, 60);
      text('请选择天赋，暂停期间不计时', W / 2, H / 2 + 47, '#ecd69e', 13, 'center', 700);
    }
  }

  function frame(now) {
    const dt = Math.min(Math.max(0, (now - priorFrame) / 1000), .05);
    priorFrame = now;
    if (document.hidden) {
      requestAnimationFrame(frame);
      return;
    }
    if (mode === 'playing' && run) {
      engine.advance(run, moveVector(), dt);
      for (let i = impacts.length - 1; i >= 0; i--) {
        if (run.elapsed - impacts[i].start >= .26) impacts.splice(i, 1);
      }
      cueCombat();
      cueEvents();
      updateHud();
      updateSwapButton();
      if (run.message) setLive(run.message);
      if (run.phase === 'upgrade') {
        renderUpgradeChoices();
        showOnly('upgrade');
        $('[data-game-action="pause"]').disabled = false;
      } else if (run.phase === 'over') endGame();
      draw();
    } else if (needsRedraw || floorDirty || shake > .05) {
      needsRedraw = false;
      draw();
    }
    requestAnimationFrame(frame);
  }

  function handleAction(action, target) {
    if (action === 'start') startGame();
    if (action === 'dash' && mode === 'playing') {
      queueDash();
      canvas.focus({preventScroll: true});
    }
    if (action === 'rebellion' && !skillButton.disabled) {
      queueRebellion();
      canvas.focus({preventScroll: true});
    }
    if (action === 'swap' && mode === 'playing') { queueSwap(); canvas.focus({preventScroll: true}); }
    if (action === 'reroll' && run?.phase === 'upgrade') {
      if (engine.rerollUpgrades(run)) {
        audio?.event?.('pickup');
        renderedUpgradeChoices = null;
        renderUpgradeChoices();
        setLive(run.message);
      }
      return;
    }
    if (action === 'pause') pauseGame();
    if (action === 'resume') resumeGame();
    if (action === 'toggle-fullscreen') {
      if (document.documentElement.classList.contains(gameFullscreenClass)) exitFullscreen();
      else requestFullscreen();
    }
    if (action === 'exit-fullscreen') exitFullscreen();
    if (action === 'restart' || action === 'again') resetToReady();
    if (action === 'clear-rank') {
      if (!rankRows.length || !window.confirm('清空此浏览器保存的本机排行榜？')) return;
      rankRows = [];
      try { localStorage.removeItem(storageKey); }
      catch { storageAvailable = false; $('[data-storage-note]').textContent = '浏览器存储不可用，无法清除已保存记录。'; }
      renderRankings();
    }
    if (target?.dataset.gameUpgrade && run) {
      const selected = target.dataset.gameUpgrade;
      const selectedTitle = run.upgradeChoices.find(choice => choice.id === selected)?.title
        || (selected === 'speed' ? '移速提升' : '闪避提升');
      if (!engine.chooseUpgrade(run, selected)) return;
      impacts.length = 0;
      mode = 'playing';
      showOnly(null);
      updateHud();
      renderLayerHazards();
      renderUpgradeChoices();
      lastMessage = '';
      setLive(`${selectedTitle}已生效。${run.message}`);
      canvas.focus({preventScroll: true});
    }
  }

  document.addEventListener('click', event => {
    const diffPill = event.target.closest('[data-difficulty]');
    if (diffPill) { setDifficulty(diffPill.dataset.difficulty); return; }
    const action = event.target.closest('[data-game-action]');
    if (action) handleAction(action.dataset.gameAction, action);
    const upgrade = event.target.closest('[data-game-upgrade]');
    if (!upgrade) return;
    const box = upgrade.parentElement;
    if (reducedMotion.matches || !box || box.dataset.choosing) { if (!box?.dataset.choosing) handleAction('', upgrade); return; }
    // Brief flourish: the chosen tablet lifts and glows, the others fall away, then the choice applies.
    box.dataset.choosing = '1';
    upgrade.classList.add('is-chosen');
    for (const other of box.querySelectorAll('[data-game-upgrade]')) if (other !== upgrade) other.classList.add('is-dismissed');
    setTimeout(() => { delete box.dataset.choosing; handleAction('', upgrade); }, 360);
  });

  document.addEventListener('fullscreenchange', () => {
    if (!document.fullscreenElement) setFullscreenLayout(false);
  });
  document.addEventListener('ui-settings-toggle', event => {
    if (event.detail.open) pauseGame();
  });

  nameInput.addEventListener('input', () => nameInput.setCustomValidity(''));
  nameInput.addEventListener('keydown', event => {
    if (event.key === 'Enter') startGame();
  });
  document.addEventListener('keydown', event => {
    if (event.key === 'Escape') {
      if (mode === 'playing') pauseGame();
      else if (mode === 'paused') resumeGame();
      return;
    }
    const textEntry = event.target instanceof Element && event.target.closest('input, textarea, [contenteditable="true"]');
    if (!textEntry && !event.repeat && !event.isComposing && mode === 'playing' && run?.phase === 'upgrade') {
      if (event.key === 'r' || event.key === 'R') { event.preventDefault(); handleAction('reroll'); return; }
      if (event.key === '1' || event.key === '2' || event.key === '3') {
        const card = hudEl.choices?.querySelectorAll('[data-game-upgrade]')?.[Number(event.key) - 1];
        if (card) { event.preventDefault(); card.click(); }
        return;
      }
    }
    if (!textEntry && !event.repeat && (event.code === 'Space' || event.key === 'Shift')
      && mode === 'playing' && run?.phase === 'playing') {
      const buttonTarget = event.target instanceof Element && event.target.closest('button, a, summary');
      if (!buttonTarget || event.key === 'Shift') {
        event.preventDefault();
        queueDash();
        return;
      }
    }
    if (event.code === 'KeyQ' && !event.repeat && !event.isComposing && !textEntry
      && mode === 'playing' && run?.phase === 'playing') {
      event.preventDefault();
      queueRebellion();
      return;
    }
    if ((event.key === 'e' || event.key === 'E') && mode === 'playing' && !textEntry) {
      queueSwap();
      return;
    }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(event.key)) {
      const interactiveTarget = event.target instanceof Element && event.target.closest('input, button, a, summary');
      if (mode !== 'playing' || interactiveTarget) return;
      if (event.key.startsWith('Arrow')) event.preventDefault();
      pressed.add(event.key);
    }
  });
  document.addEventListener('keyup', event => pressed.delete(event.key));
  window.addEventListener('blur', () => pressed.clear());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'playing') {
      pauseGame();
      setLive('切换到其他页面，游戏已自动暂停；暂停期间不计时。');
    }
  });

  const stick = $('[data-stick]');
  const knob = $('[data-stick-knob]');
  function updateStick(event) {
    const rect = stick.getBoundingClientRect();
    const radius = rect.width * .31;
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    const span = Math.hypot(dx, dy) || 1;
    const scale = Math.min(1, radius / span);
    const x = dx * scale, y = dy * scale;
    stickVector = {x: x / radius, y: y / radius};
    knob.style.transform = `translate(${x}px, ${y}px)`;
  }
  stick.addEventListener('pointerdown', event => {
    if (mode !== 'playing') return;
    event.preventDefault();
    stickPointer = event.pointerId;
    stick.setPointerCapture(event.pointerId);
    updateStick(event);
  });
  stick.addEventListener('pointermove', event => {
    if (event.pointerId === stickPointer) updateStick(event);
  });
  const resetStick = event => {
    if (event.pointerId !== stickPointer) return;
    stickPointer = null;
    stickVector = {x: 0, y: 0};
    knob.style.transform = '';
  };
  stick.addEventListener('pointerup', resetStick);
  stick.addEventListener('pointercancel', resetStick);

  function resizeCanvas() {
    const uiCfg = window.QI_UI_SETTINGS?.get();
    dpr = uiCfg?.dpr || Math.min(window.devicePixelRatio || 1, 2);
    const nextW = Math.round(W * dpr), nextH = Math.round(H * dpr);
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
      floorDirty = true;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = uiCfg?.quality === 'saver' ? 'low' : 'high';
    needsRedraw = true;
  }
  document.addEventListener('ui-settings-change', () => {
    updateMapTheme();
    resizeCanvas();
  });
  window.addEventListener('resize', resizeCanvas, {passive: true});
  resizeCanvas();
  loadRankings();
  renderRecordIndex();
  renderLayerHazards();
  resetHud();
  showOnly('start');
  requestAnimationFrame(frame);
})();
