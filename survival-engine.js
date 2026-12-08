/* Deterministic rules for the standalone game. */
(function attach(root, factory) {
  const engine = factory();
  if (typeof module === 'object' && module.exports) module.exports = engine;
  if (root) root.SURVIVAL_ENGINE = engine;
})(typeof window !== 'undefined' ? window : globalThis, function createEngine() {
  'use strict';

  const WORLD = Object.freeze({width: 1100, height: 640, margin: 46});
  const FOG = Object.freeze({cellSize: 24, revealRadius: 158, fade: 28});
  const DEG = Math.PI / 180;
  // Each weapon owns one hit shape. The same shape is drawn on screen and used
  // for the hit test, so what the player sees is exactly what lands.
  const MELEE_WEAPONS = Object.freeze({
    sword: {label: '宝剑', range: 52, damage: 18, cooldown: .5, shape: 'single', note: '出手迅捷，精准刺击最近一人'},
    longSword: {label: '长剑', range: 72, damage: 26, cooldown: .75, shape: 'fan', arc: 120 * DEG, note: '120° 扇面挥砍，攻守兼备'},
    poleaxe: {label: '长柄斧', range: 82, damage: 35, cooldown: 1.15, shape: 'fan', arc: 180 * DEG, note: '180° 半圆重劈，横扫成群追兵'},
    spear: {label: '长枪', range: 110, damage: 30, cooldown: .95, shape: 'line', width: 24, pierce: 2, note: '中距离直线突刺，贯穿两人'},
    dualBlades: {label: '双刀', range: 56, damage: 13, cooldown: .32, shape: 'twin', arc: 140 * DEG, flankBonus: .25, note: '极速连斩两人，绕背与破绽伤害 +25%'},
    mace: {label: '铁锏', range: 60, damage: 36, cooldown: 1.16, shape: 'fan', arc: 90 * DEG, stun: .72, breaker: true, note: '无视盾牌减伤，重击砸晕 0.7 秒'},
    halberd: {label: '戟', range: 96, damage: 29, cooldown: .95, shape: 'line', width: 40, pierce: 3, knockback: 26, note: '宽刃横推直刺，贯穿三人并击退'},
    meteor: {label: '流星锤', range: 76, damage: 25, cooldown: 1.02, shape: 'circle', knockback: 14, note: '360° 旋风重锤，震退周身一圈敌军'},
    crossbow: {label: '连弩', range: 225, damage: 18, cooldown: .8, shape: 'line', width: 14, pierce: 3, bolt: true, note: '劲弩急射，直线贯穿三人且不耗箭'}
  });
  const MELEE_POOL_EARLY = ['sword', 'longSword', 'poleaxe', 'dualBlades', 'mace'];
  const MELEE_POOL_LATE = [...MELEE_POOL_EARLY, 'spear', 'halberd', 'meteor', 'crossbow'];
  const SWAP_RADIUS = 34;
  const BOW_RANGE = 240;
  const ARROW_DAMAGE = Object.freeze({soldier: 17, shield: 13, archer: 20, spearman: 17, general: 20, marshal: 25, emperor: 13});
  const ARROW_TRAVEL = .18;
  const MUTINY_INTERVAL = 5;
  const REINFORCE_INTERVAL = 6;
  const REINFORCE_CAP = 3;
  const TALENT_WEIGHTS = Object.freeze({common: 45, rare: 30, epic: 18, legendary: 7});
  const TALENT_CARDS = {
    common: [
      {id: 'vitality', rarity: 'common', title: '强健体魄', description: '最大体力 +15，并立即恢复 15 点。'},
      {id: 'regeneration', rarity: 'common', title: '调息', description: '每点每秒恢复 0.75 点体力。'},
      {id: 'swift', rarity: 'common', title: '轻身', description: '每点移动速度 +20，方便穿过宫道。'},
      {id: 'evasion', rarity: 'common', title: '身法', description: '每点闪避率提高：剩余未闪避部分的 12%（叠得越多越接近但不会到 100%）。'},
      {id: 'herbal', rarity: 'common', title: '识药', description: '每点让回血药多恢复 10 点体力。'},
      {id: 'steady', rarity: 'common', title: '稳步', description: '每点让火焰、犬、蝎等刑区伤害降低 20%（最多 60%）。'}
    ],
    rare: [
      {id: 'strength', rarity: 'rare', title: '力量', description: '每点让本局近战和弓箭伤害各提高 20%。'},
      {id: 'startSword', rarity: 'rare', title: '佩剑随行', description: '每层自带宝剑，每点近战伤害 +10%。'},
      {id: 'startSpear', rarity: 'rare', title: '枪不离身', description: '每层自带长枪，每点近战伤害 +10%。'},
      {id: 'startBow', rarity: 'rare', title: '备箭', description: '每层自带弓，每点在该层开始时提供 10 支箭。'},
      {id: 'swiftBlade', rarity: 'rare', title: '快刀', description: '每点让近战出手间隔缩短 8%（最多 40%）。'},
      {id: 'reach', rarity: 'rare', title: '臂展', description: '每点让所有近战武器的攻击半径 / 长度 +12%（最多 +100%）。'},
      {id: 'counter', rarity: 'rare', title: '见隙', description: '每点让你对破绽中的敌人（盾兵收盾、枪兵收势、皇帝喘息）多造成 35% 伤害。'}
    ],
    epic: [
      {id: 'startPoleaxe', rarity: 'epic', title: '长柄重器', description: '每层自带长柄斧，每点近战伤害 +10%。'},
      {id: 'revive', rarity: 'epic', title: '续命', description: '每点获得一次复起机会，恢复至 60% 体力并保护 2 秒。'},
      {id: 'mutiny', rarity: 'epic', title: '宫门兵变', description: '每 5 秒触发一次，每点召唤一名援军，10% 将领、90% 小兵。'},
      {id: 'bloodlust', rarity: 'epic', title: '嗜战', description: '每点让你每击退一名敌人恢复 4 点体力。'},
      {id: 'foresight', rarity: 'epic', title: '洞察', description: '每点让所有敌方预警延长 30%（最多延长一倍），弓手和枪兵出手更易躲开。'}
    ],
    legendary: [
      {id: 'thunder', rarity: 'legendary', title: '雷霆', description: '每第 4 次近战命中引发一圈震波，对 95 范围内所有敌人造成该武器 60% 的伤害。再选一次变为每 3 次、之后每 2 次。'},
      {id: 'phoenix', rarity: 'legendary', title: '涅槃', description: '每点每层一次：受到致命伤时满体力复起，并以烈焰灼伤 120 范围内的敌人。'},
      {id: 'arrowStorm', rarity: 'legendary', title: '万箭齐发', description: '每点让每次射箭额外分出两支，射向附近其他敌人（各 60% 伤害），不额外耗箭。'},
      {id: 'defection', rarity: 'legendary', title: '倒戈', description: '皇帝召来的将领有 40% 机会当场倒戈，转为你的援军；每多一点，剩余几率再取 40%。'}
    ]
  };
  const RARITY_ORDER = ['common', 'rare', 'epic', 'legendary'];
  const DIFFICULTIES = Object.freeze({
    standard: {id: 'standard', label: '严酷宫禁', badge: '严酷', hpMult: 1, dmgMult: 1, spdMult: 1, windupMult: 1, healMult: 1, scoreMult: 1, note: '追兵迅猛、弓手预判、回血稀缺，贪刀即陷入重围'},
    hard: {id: 'hard', label: '血诏炼狱', badge: '炼狱', hpMult: 1.28, dmgMult: 1.38, spdMult: 1.09, windupMult: .88, healMult: .8, scoreMult: 1.35, note: '敌军体力与杀伤大增、招式更快，结算得分 ×1.35'},
    nightmare: {id: 'nightmare', label: '绝命修罗', badge: '修罗', hpMult: 1.55, dmgMult: 1.75, spdMult: 1.16, windupMult: .78, healMult: .65, scoreMult: 1.75, note: '开局无药、步步杀机、刀刀致命，结算得分 ×1.75'}
  });
  const ENEMY_TYPES = Object.freeze({
    soldier: {label: '刀兵', hp: 58, radius: 12, speed: 126, damage: 13, attackDelay: .85, points: 35, range: 40},
    shield: {label: '盾兵', hp: 88, radius: 14, speed: 108, damage: 14, attackDelay: 1.08, points: 50, range: 42},
    archer: {label: '弓手', hp: 46, radius: 12, speed: 116, damage: 14, attackDelay: 1.05, points: 45, range: 38},
    spearman: {label: '枪兵', hp: 68, radius: 13, speed: 122, damage: 16, attackDelay: 1.05, points: 55, range: 48},
    general: {label: '将领', hp: 135, radius: 16, speed: 120, damage: 17, attackDelay: .96, points: 100, range: 50},
    marshal: {label: '大将军', hp: 280, radius: 21, speed: 115, damage: 22, attackDelay: .98, points: 220, range: 60}
  });
  const HAZARD_PROFILES = Object.freeze({
    dog: {name: '纵犬', damagePerSecond: 15, sources: ['D23', 'D24']},
    scorpion: {name: '蝎蜇', damagePerSecond: 19, sources: ['D18']},
    fire: {name: '火焰', damagePerSecond: 18, sources: ['D04']},
    rods: {name: '杖击', damagePerSecond: 11, sources: ['D11', 'E06']},
    arrows: {name: '箭雨', damagePerSecond: 14, sources: ['D15']},
    blade: {name: '斩刑', damagePerSecond: 17, sources: ['E03', 'E10']},
    poison: {name: '赐毒', damagePerSecond: 14, sources: ['E09']}
  });
  const SCENES = Object.freeze([
    {id: 'gate', name: '宫门外廊', layers: '1–2'},
    {id: 'court', name: '内廷庭院', layers: '3–4'},
    {id: 'hall', name: '正殿前庭', layers: '5+'}
  ]);
  const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const angleGap = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const sceneFor = layer => layer >= 5 ? SCENES[2] : layer >= 3 ? SCENES[1] : SCENES[0];

  function randomFor(seed) {
    let value = seed >>> 0;
    return () => {
      value += 0x6D2B79F5;
      let mixed = Math.imul(value ^ value >>> 15, value | 1);
      mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);
      return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
    };
  }

  function shuffle(items, random) {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  }

  /* ---------- shared shapes: used by hit tests and by the renderer ---------- */
  // line: {x, y, facing, length, width}; fan: {x, y, facing, range, arc}; circle: {x, y, radius}
  function inShape(shape, point, pad = 0) {
    const dx = point.x - shape.x, dy = point.y - shape.y;
    if (shape.kind === 'circle') return Math.hypot(dx, dy) <= shape.radius + pad;
    if (shape.kind === 'line') {
      const cos = Math.cos(shape.facing), sin = Math.sin(shape.facing);
      const along = dx * cos + dy * sin;
      const across = Math.abs(-dx * sin + dy * cos);
      return along >= -pad && along <= shape.length + pad && across <= shape.width / 2 + pad;
    }
    if (shape.kind === 'fan') {
      const span = Math.hypot(dx, dy);
      if (span > shape.range + pad) return false;
      if (span <= pad) return true;
      // widen the cone by the target's own radius at that distance
      const slack = Math.asin(Math.min(1, pad / Math.max(span, 1)));
      return angleGap(Math.atan2(dy, dx), shape.facing) <= shape.arc / 2 + slack;
    }
    return false;
  }

  function alongLine(shape, point) {
    return (point.x - shape.x) * Math.cos(shape.facing) + (point.y - shape.y) * Math.sin(shape.facing);
  }

  function position(random, avoid = []) {
    let point;
    for (let attempt = 0; attempt < 55; attempt++) {
      point = {
        x: WORLD.margin + 58 + random() * (WORLD.width - WORLD.margin * 2 - 116),
        y: WORLD.margin + 55 + random() * (WORLD.height - WORLD.margin * 2 - 110)
      };
      if (avoid.every(item => distance(point, item) >= item.minimum)) return point;
    }
    return point;
  }

  function markExplored(run) {
    const size = FOG.cellSize;
    const columns = Math.ceil(WORLD.width / size);
    const rows = Math.ceil(WORLD.height / size);
    const left = Math.max(0, Math.floor((run.player.x - FOG.revealRadius) / size));
    const right = Math.min(columns - 1, Math.ceil((run.player.x + FOG.revealRadius) / size));
    const top = Math.max(0, Math.floor((run.player.y - FOG.revealRadius) / size));
    const bottom = Math.min(rows - 1, Math.ceil((run.player.y + FOG.revealRadius) / size));
    const radius = FOG.revealRadius + size * .6;
    const radiusSquared = radius * radius;
    for (let row = top; row <= bottom; row++) {
      const dy = (row + .5) * size - run.player.y;
      for (let column = left; column <= right; column++) {
        const dx = (column + .5) * size - run.player.x;
        if (dx * dx + dy * dy > radiusSquared) continue;
        const index = row * columns + column;
        if (!run.explored[index]) {
          run.explored[index] = 1;
          run.exploredDirty = true;
          if (run.newlyExplored) run.newlyExplored.push(index);
        }
      }
    }
  }

  const diffOf = run => DIFFICULTIES[run?.difficulty] || DIFFICULTIES.standard;
  const floorScale = run => {
    const floor = Math.max(0, run.layer - 1);
    const diff = diffOf(run);
    return {
      health: (1.15 ** floor) * diff.hpMult,
      damage: (1.12 ** floor) * diff.dmgMult,
      speed: Math.min(1.6, (1 + floor * .03) * diff.spdMult),
      cadence: Math.max(.38, (1 - floor * .045) * diff.windupMult)
    };
  };

  function createEnemy(run, type, point, groupId, leaderId = null, friendly = false) {
    const definition = ENEMY_TYPES[type];
    const scale = floorScale(run);
    const hp = Math.ceil(definition.hp * (friendly ? 1.12 ** Math.max(0, run.layer - 1) : scale.health));
    const enemy = {
      id: `enemy-${run.enemySequence++}`,
      type, label: friendly ? '援军' : definition.label, friendly,
      x: point.x, y: point.y, facing: 0, bornAt: run.elapsed,
      hp, maxHp: hp, radius: definition.radius,
      speed: (definition.speed + run.random() * 14) * (friendly ? 1.02 : scale.speed),
      damage: Math.ceil(definition.damage * scale.damage),
      attackRange: definition.range,
      attackDelay: Math.max(.42, definition.attackDelay * scale.cadence), points: definition.points,
      groupId, leaderId, alive: true, lastAttackAt: -run.random() * .5,
      hitUntil: 0, noticeRadius: 380, swingStartedAt: null, swingResolved: false,
      swingWindup: Math.max(.13, .28 * scale.cadence),
      openUntil: 0, recoverUntil: 0, aimUntil: 0, dash: null,
      nextSkillAt: run.elapsed + .55 + run.random() * 1.25
    };
    run.enemies.push(enemy);
    return enemy;
  }

  function formationPoint(run, center, occupied) {
    const extraSpan = occupied.length >= 5 ? Math.min(occupied.length - 4, 16) * 5 : 0;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = run.random() * Math.PI * 2;
      const radius = 28 + run.random() * (48 + extraSpan);
      const point = {
        x: clamp(center.x + Math.cos(angle) * radius, WORLD.margin + 38, WORLD.width - WORLD.margin - 38),
        y: clamp(center.y + Math.sin(angle) * radius, WORLD.margin + 38, WORLD.height - WORLD.margin - 38)
      };
      if (occupied.every(item => distance(point, item) >= 27)) return point;
    }
    const fbAngle = occupied.length * 2.399963;
    const fbRadius = 36 + Math.min(occupied.length, 18) * 3;
    return {
      x: clamp(center.x + Math.cos(fbAngle) * fbRadius, WORLD.margin + 38, WORLD.width - WORLD.margin - 38),
      y: clamp(center.y + Math.sin(fbAngle) * fbRadius, WORLD.margin + 38, WORLD.height - WORLD.margin - 38)
    };
  }

  function addFormation(run, center, {general = false, soldiers = 0, units = null, marshal = false, leaderId = null, friendly = false} = {}) {
    const group = {
      id: `group-${run.groupSequence++}`, friendly,
      x: center.x, y: center.y, alerted: false, noticeRadius: 380, members: []
    };
    run.groups.push(group);
    const occupied = [];
    let leader = null;
    if (marshal) {
      leader = createEnemy(run, 'marshal', center, group.id, leaderId, friendly);
      run.marshal = leader;
    } else if (general) {
      leader = createEnemy(run, 'general', center, group.id, leaderId, friendly);
    }
    if (leader) { group.members.push(leader); occupied.push(leader); }
    const roster = units || Array.from({length: soldiers}, () => 'soldier');
    for (const type of roster) {
      const point = formationPoint(run, center, occupied);
      const unit = createEnemy(run, type, point, group.id, leader?.id || leaderId, friendly);
      group.members.push(unit);
      occupied.push(unit);
    }
    return group;
  }

  // Each floor introduces one new kind of soldier, with denser, aggressive squads.
  function rosterFor(layer, index) {
    if (layer <= 1) return {units: ['soldier', 'soldier', 'soldier']};
    if (layer === 2) return {units: index === 2 ? ['shield', 'shield', 'soldier'] : ['shield', 'soldier', 'soldier']};
    if (layer === 3) return {general: true, units: [['shield', 'archer', 'archer', 'soldier'], ['soldier', 'archer', 'archer', 'soldier'], ['shield', 'shield', 'archer', 'soldier']][index]};
    return {general: true, units: [['spearman', 'spearman', 'shield', 'soldier'], ['spearman', 'archer', 'archer', 'soldier'], ['shield', 'archer', 'spearman', 'soldier']][index]};
  }

  function spawnEnemyGroups(run) {
    run.groups = [];
    run.enemies = [];
    run.marshal = null;
    const reserved = [{...run.player, minimum: 270}, {...run.emperor, minimum: 185}];

    if (run.layer >= 5) {
      const marshalPoint = position(run.random, reserved);
      reserved.push({...marshalPoint, minimum: 225});
      const marshalGroup = addFormation(run, marshalPoint, {marshal: true, units: ['shield', 'spearman', 'archer']});
      marshalGroup.command = '大将军';
      const squads = [
        {name: '盾阵', units: ['shield', 'shield', 'spearman', 'soldier']},
        {name: '弓阵', units: ['archer', 'archer', 'shield', 'soldier']},
        {name: '枪阵', units: ['spearman', 'spearman', 'archer', 'shield']}
      ];
      for (const squad of squads) {
        const center = position(run.random, reserved);
        reserved.push({...center, minimum: 220});
        const group = addFormation(run, center, {general: true, units: squad.units, leaderId: run.marshal.id});
        group.squad = squad.name;
      }
      return;
    }

    for (let index = 0; index < 3; index++) {
      const center = position(run.random, reserved);
      reserved.push({...center, minimum: 215});
      addFormation(run, center, rosterFor(run.layer, index));
    }
  }

  function spawnHazards(random, player) {
    const slots = [];
    for (const y of [153, 327, 501]) {
      for (const x of [143, 414, 686, 957]) {
        const point = {x: x + (random() - .5) * 60, y: y + (random() - .5) * 10};
        if (distance(point, player) >= 160) slots.push(point);
      }
    }
    const spots = shuffle(slots, random);
    return shuffle(Object.keys(HAZARD_PROFILES), random).slice(0, 4).map((type, index) => ({
      ...spots[index],
      type,
      ...HAZARD_PROFILES[type],
      radius: 69 + random() * 11,
      offset: random() * 12,
      damagePulseAt: 0
    }));
  }

  /* ---------- emperor phases ---------- */
  function emperorPlan(layer) {
    if (layer <= 1) return [{at: 1, name: '挥扫', moves: ['lock']}, {at: .55, name: '追袭', moves: ['charge', 'lock']}];
    if (layer === 2) return [{at: 1, name: '挥扫', moves: ['lock']}, {at: .62, name: '护驾', moves: ['guard', 'charge']}];
    if (layer === 3) return [{at: 1, name: '挥扫', moves: ['volley']}, {at: .62, name: '齐射', moves: ['volley', 'lock']}];
    if (layer === 4) return [{at: 1, name: '挥扫', moves: ['charge']}, {at: .62, name: '追袭', moves: ['charge', 'volley', 'lock']}];
    return [
      {at: 1, name: '守阵', moves: ['guard', 'lock']},
      {at: .7, name: '弓阵', moves: ['volley', 'guard', 'lock']},
      {at: .35, name: '追袭', moves: ['charge', 'lock', 'volley']}
    ];
  }

  function phaseIndexFor(emperor) {
    const ratio = emperor.hp / emperor.maxHp;
    let index = 0;
    emperor.plan.forEach((phase, i) => { if (ratio <= phase.at) index = i; });
    return index;
  }

  function spawnLayer(run) {
    const random = run.random;
    run.hazards = spawnHazards(random, run.player);
    run.scene = sceneFor(run.layer).id;
    run.sceneName = sceneFor(run.layer).name;

    const bossPoint = position(random, [{...run.player, minimum: 310}]);
    const scale = floorScale(run);
    const bossHp = Math.ceil(165 * scale.health * (run.layer >= 5 ? 1.95 : 1.15));
    const plan = emperorPlan(run.layer);
    run.emperor = {
      ...bossPoint, id: `emperor-${run.layer}`, label: '皇帝', type: 'emperor',
      alive: true, radius: 25, hp: bossHp, maxHp: bossHp,
      speed: (88 + Math.min(run.layer, 8) * 4.5) * scale.speed,
      damage: Math.ceil(15 * scale.damage),
      attackRange: 92, hitUntil: 0, facing: Math.PI / 2,
      swingStartedAt: null, swingResolved: false, swingWindup: Math.max(.36, .56 * scale.cadence),
      plan, phase: 0, phaseName: plan[0].name, thresholds: plan.slice(1).map(phase => phase.at),
      engaged: false, wardUntil: 0, busyUntil: 0, nextActionAt: 0, openUntil: 0, dash: null, moveCycle: 0
    };
    run.nextImperialGeneralAt = Infinity;
    run.layerGeneralsSpawned = 0;
    run.layerCleared = false;
    run.phoenixReady = run.talents.phoenix;
    run.player.meleeWeapon = run.talents.startPoleaxe ? 'poleaxe' : run.talents.startSpear ? 'spear' : run.talents.startSword ? 'sword' : null;
    run.player.bowAmmo = run.talents.startBow * 10;
    run.player.hasWeapon = Boolean(run.player.meleeWeapon || run.player.bowAmmo);
    run.player.swingStartedAt = null;
    run.player.swingResolved = false;
    run.projectileEffects.length = 0;
    run.telegraphs = [];
    run.bursts = [];
    run.swapCandidate = null;
    run.player.invulnerableUntil = Math.max(run.player.invulnerableUntil || 0, run.elapsed);
    run.nextRebellionAt = Math.max(run.nextRebellionAt || 0, run.elapsed + 7);
    run.weaponPickups = [];
    run.healingItems = [];
    run.relics = [];
    run.stageElapsed = 0;
    spawnEnemyGroups(run);

    const pickupAvoid = [
      {...run.player, minimum: 215}, {...run.emperor, minimum: 185},
      ...run.hazards.map(hazard => ({...hazard, minimum: hazard.radius + 48})),
      ...run.groups.map(group => ({...group, minimum: 110}))
    ];
    const meleePool = run.layer >= 3 ? MELEE_POOL_LATE : MELEE_POOL_EARLY;
    for (let index = 0; index < 3; index++) {
      const avoid = [...pickupAvoid, ...run.weaponPickups.map(item => ({...item, minimum: 150}))];
      const type = run.layer === 4 && index === 0 ? 'spear' : meleePool[Math.floor(random() * meleePool.length)];
      run.weaponPickups.push({...position(random, avoid), type, collected: false});
    }
    for (let index = 0; index < 2; index++) {
      const avoid = [...pickupAvoid, ...run.weaponPickups.map(item => ({...item, minimum: 62}))];
      run.weaponPickups.push({...position(random, avoid), type: 'bow', arrows: 5, collected: false});
    }
    const startHeals = run.difficulty === 'nightmare' ? 0 : 1;
    for (let index = 0; index < startHeals; index++) {
      const avoid = [
        {...run.player, minimum: 180}, {...run.emperor, minimum: 95},
        ...run.hazards.map(hazard => ({...hazard, minimum: hazard.radius + 34})),
        ...run.groups.map(group => ({...group, minimum: 95})),
        ...run.healingItems.map(item => ({...item, minimum: 140}))
      ];
      run.healingItems.push({...position(random, avoid), createdAt: run.elapsed, collected: false});
    }
    run.nextHealthSpawnAt = run.elapsed + 9.5;

    const relicAvoid = [
      ...pickupAvoid,
      ...run.weaponPickups.map(item => ({...item, minimum: 86})),
      ...run.healingItems.map(item => ({...item, minimum: 86}))
    ];
    const relicRng = run.auxRandom || random;
    const drumPos = position(relicRng, relicAvoid);
    run.relics.push({...drumPos, kind: 'drum', label: '虎贲战鼓', radius: 22, collected: false});
    const chestPos = position(relicRng, [...relicAvoid, {...drumPos, minimum: 210}]);
    run.relics.push({...chestPos, kind: 'chest', label: '军资铜匣', radius: 20, collected: false});

    run.explored = new Uint8Array(Math.ceil(WORLD.width / FOG.cellSize) * Math.ceil(WORLD.height / FOG.cellSize));
    run.newlyExplored = [];
    run.exploredReset = true;
    markExplored(run);
    run.phase = 'playing';
    const notes = {
      1: '三支刀兵小队在宫苑中搜索。',
      2: '盾兵登场：正面举盾减伤，挥盾之后会露出破绽。',
      3: '弓手登场：红线是瞄准方向，看见就横移。',
      4: '枪兵登场：直线预警后会冲刺，冲完收势时最好打。本层必有一杆长枪。',
      5: '大将军与盾阵、弓阵、枪阵三队已布防。'
    };
    run.message = `第 ${run.layer} 层 · ${run.sceneName}：${notes[Math.min(run.layer, 5)]}皇帝发现你之后才会开战并召将。`;
  }

  function createRun(name, seed, difficulty = 'standard') {
    const diff = DIFFICULTIES[difficulty] ? difficulty : 'standard';
    const run = {
      name, seed: seed >>> 0, difficulty: diff, random: randomFor(seed), auxRandom: randomFor((seed >>> 0) ^ 0x9E3779B9),
      elapsed: 0, stageElapsed: 0, layer: 1, level: 1, score: 0, bonusScore: 0,
      bossKills: 0, marshalKills: 0, generalKills: 0, enemyKills: 0,
      combo: 0, maxCombo: 0, comboUntil: 0, perfectDodges: 0, rerollsLeft: 0,
      nextDashAt: 0, dashCooldownDuration: 3.6,
      upgrades: {speed: 0, dodge: 0},
      talents: Object.fromEntries(Object.values(TALENT_CARDS).flat().map(({id}) => [id, 0])),
      reviveCharges: 0, nextRebellionAt: 7, nextMutinyAt: Infinity, meleeHits: 0,
      upgradeChoices: [], nextAttackAt: 0, combatCues: [], projectileEffects: [], telegraphs: [], bursts: [], hitEvents: [],
      enemySequence: 1, groupSequence: 1, telegraphSequence: 1, lastHitAt: -Infinity, lastContactAt: -Infinity, flashUntil: 0,
      player: {
        x: WORLD.width / 2, y: WORLD.height / 2, vx: 0, vy: 0, radius: 16, hp: 125, maxHp: 125,
        speed: 142, dodge: 0, hasWeapon: false, meleeWeapon: null, bowAmmo: 0,
        facing: -Math.PI / 2, swingStartedAt: null, swingResolved: false,
        invulnerableUntil: 0, regenRemainder: 0, perfectUntil: 0, drumUntil: 0
      },
      hazards: [], emperor: null, marshal: null,
      enemies: [], groups: [], weaponPickups: [], healingItems: [], relics: [],
      explored: new Uint8Array(0), exploredDirty: true, newlyExplored: [], exploredReset: true,
      phase: 'playing', message: ''
    };
    spawnLayer(run);
    return run;
  }

  function hazardState(hazard, elapsed) {
    const phase = (elapsed + hazard.offset) % 12;
    const warning = phase >= 7.6 && phase < 9.5;
    const active = phase >= 9.5 || phase < 2.9;
    return {warning, active};
  }

  function targetList(run) {
    return [
      ...run.enemies.filter(enemy => enemy.alive && !enemy.friendly),
      ...(run.emperor.alive ? [run.emperor] : [])
    ];
  }

  function combatCue(run, kind, weapon, actor, delay = 0) {
    run.combatCues.push({kind, weapon, x: actor.x, y: actor.y, delay});
  }

  function burst(run, x, y, radius, kind) {
    run.bursts.push({x, y, radius, kind, startedAt: run.elapsed, until: run.elapsed + .55});
  }

  function freePointNear(run, center, ring) {
    const active = run.enemies.filter(enemy => enemy.alive);
    for (let attempt = 0; attempt < 36; attempt++) {
      const angle = run.random() * Math.PI * 2;
      const span = ring + run.random() * 22;
      const candidate = {
        x: clamp(center.x + Math.cos(angle) * span, WORLD.margin + 25, WORLD.width - WORLD.margin - 25),
        y: clamp(center.y + Math.sin(angle) * span, WORLD.margin + 25, WORLD.height - WORLD.margin - 25)
      };
      if (distance(candidate, center) < 58 || distance(candidate, run.player) < 42) continue;
      if (active.some(enemy => distance(candidate, enemy) < 38)) continue;
      return candidate;
    }
    const angle = run.random() * Math.PI * 2;
    return {
      x: clamp(center.x + Math.cos(angle) * 92, WORLD.margin + 25, WORLD.width - WORLD.margin - 25),
      y: clamp(center.y + Math.sin(angle) * 92, WORLD.margin + 25, WORLD.height - WORLD.margin - 25)
    };
  }

  function emperorSummonsAlive(run) {
    return run.enemies.filter(enemy => enemy.alive && !enemy.friendly && enemy.summoned).length;
  }

  // Summons from the emperor. Returns how many hostile units actually arrived.
  function spawnImperialUnits(run, units, general, kind) {
    if (!run.emperor.alive) return 0;
    const room = REINFORCE_CAP - emperorSummonsAlive(run);
    if (room <= 0) return 0;
    const roster = units.slice(0, general ? Math.max(0, room - 1) : room);
    const point = freePointNear(run, run.emperor, 82 + Math.min(run.layerGeneralsSpawned, 5) * 12);
    const defects = general && run.talents.defection > 0 && run.random() < 1 - .6 ** run.talents.defection;
    const group = addFormation(run, point, {general, units: roster, friendly: defects});
    group.kind = defects ? 'mutiny' : kind;
    group.alerted = true;
    if (general) run.layerGeneralsSpawned++;
    for (const unit of group.members) unit.summoned = !defects;
    combatCue(run, 'summon', 'guard', point);
    if (defects) {
      run.message = '倒戈：皇帝召来的将领转投你这一边。';
      return 0;
    }
    return group.members.length;
  }

  function enterEmperorPhase(run, index, now, emperor = run.emperor) {
    emperor.phase = index;
    const phase = emperor.plan[index];
    emperor.phaseName = phase.name;
    emperor.moveCycle = 0;
    emperor.wardUntil = now + 1;
    emperor.nextActionAt = Math.min(emperor.nextActionAt, now + .6);
    combatCue(run, 'phase', 'guard', emperor);
    if (emperor.friendly) {
      if (phase.name !== '追袭') spawnRebelGuard(run, emperor, ['soldier']);
      run.message = `反叛皇帝进入「${phase.name}」阶段。`;
    } else {
      const entry = {
        护驾: () => spawnImperialUnits(run, ['shield', 'shield'], false, 'emperorPhase'),
        守阵: () => spawnImperialUnits(run, ['shield', 'shield'], false, 'emperorPhase'),
        齐射: () => spawnImperialUnits(run, ['archer'], false, 'emperorPhase'),
        弓阵: () => spawnImperialUnits(run, ['archer', 'archer'], false, 'emperorPhase'),
        追袭: () => 0
      }[phase.name];
      entry?.();
      const lines = {
        护驾: '皇帝喝令护驾，盾兵围上来了。', 守阵: '皇帝结成守阵，盾兵护在身前。',
        齐射: '皇帝下令齐射：注意三道红线。', 弓阵: '皇帝转入弓阵：箭线与盾兵交替压上。',
        追袭: '皇帝亲自追袭：直线冲锋之后会喘息，抓住破绽。'
      };
      run.message = `皇帝进入「${phase.name}」阶段。${lines[phase.name] || ''}`;
    }
    if (index >= 1) {
      scheduleEmperorShockwave(run, emperor, now);
      run.message += ' 周身震荡波正在蓄力，迅速拉开距离。';
    }
  }

  /* ---------- damage ---------- */
  function isOpen(target, now) {
    if (now < (target.stunUntil || 0)) return true;
    if (target.type === 'emperor') return now < target.openUntil;
    if (target.type === 'shield') return now < target.openUntil;
    if (target.type === 'spearman') return now < target.recoverUntil;
    return false;
  }

  function finishLayer(run) {
    if (run.layerCleared) return false;
    run.layerCleared = true;
    run.telegraphs = [];
    return completeLayerIfReady(run);
  }

  function damageTarget(run, target, amount, now, weapon, source = null, gear = null) {
    if (!target.alive || target.hiddenUntil > now) return 0;
    let scaled = amount;
    const opened = isOpen(target, now);
    let flank = false;
    if (source && (!target.friendly || target.type === 'emperor')) {
      const from = Math.atan2(source.y - target.y, source.x - target.x);
      if (gear?.flankBonus && (opened || angleGap(from, target.facing) > 105 * DEG)) {
        flank = true;
        scaled *= 1 + gear.flankBonus;
      }
      if (source === run.player) {
        if (now < (run.player.perfectUntil || 0)) scaled *= 1.22;
        if (now < (run.player.drumUntil || 0)) scaled *= 1.15;
      }
      const marshalWarding = target.type === 'emperor' && !target.friendly && run.layer >= 5 && run.marshal?.alive && run.enemies.includes(run.marshal);
      if (marshalWarding) scaled *= .6;
      if (opened) scaled *= 1.25 + .35 * (source === run.player ? run.talents.counter : 0);
      else if (target.type === 'emperor' && now < target.wardUntil) scaled = 0;
      else if (target.type === 'emperor' && target.engaged) scaled *= run.layer >= 5 ? .46 : .72;
      else if (target.type === 'shield' && !target.friendly && !gear?.breaker) {
        if (angleGap(from, target.facing) <= 65 * DEG) {
          scaled *= .4;
          target.blockedAt = now;
          combatCue(run, 'block', 'guard', target);
        }
      }
    }
    const dealt = Math.min(Math.ceil(scaled), target.hp);
    target.hp = Math.max(0, target.hp - dealt);
    target.hitUntil = now + .2;
    target.lastHitAngle = source ? Math.atan2(target.y - source.y, target.x - source.x) : target.facing;
    const delay = weapon === 'bow' ? ARROW_TRAVEL : 0;
    combatCue(run, 'impact', weapon, target, delay);
    run.hitText = {x: target.x, y: target.y, value: `−${dealt}`, start: now + delay, until: now + delay + .72};
    if (run.hitEvents) {
      const warded = dealt === 0 && target.type === 'emperor' && now < target.wardUntil;
      const shieldBreak = Boolean(gear?.breaker && target.type === 'shield' && !target.friendly);
      const crit = Boolean((opened || flank || (source === run.player && now < (run.player.perfectUntil || 0))) && !target.friendly && dealt > 0);
      const jitter = ((run.hitEvents.length % 5) - 2) * 5;
      run.hitEvents.push({
        x: target.x + jitter, y: target.y, value: dealt,
        text: warded ? '护体' : shieldBreak ? `破盾 −${dealt}` : `−${dealt}`,
        kind: warded ? 'ward' : shieldBreak ? 'break' : target.blockedAt === now ? 'block' : crit ? 'crit' : target.friendly ? 'ally' : 'hit',
        weapon, kill: target.hp <= 0, start: now + delay, until: now + delay + (crit || shieldBreak ? .92 : .74)
      });
    }
    if (source === run.player && !target.friendly && dealt > 0) {
      const prevBucket = Math.floor((now <= (run.comboUntil || 0) ? run.combo : 0) / 10);
      if (now > (run.comboUntil || 0)) run.combo = 0;
      run.combo = (run.combo || 0) + (target.hp <= 0 ? 2 : 1);
      run.comboUntil = now + 4.5;
      if (run.combo > (run.maxCombo || 0)) run.maxCombo = run.combo;
      if (target.hp <= 0 && run.combo >= 4) run.bonusScore = (run.bonusScore || 0) + Math.min(24, Math.floor(run.combo * 2));
      const nextBucket = Math.floor(run.combo / 10);
      if (nextBucket > prevBucket && nextBucket >= 1) {
        burst(run, run.player.x, run.player.y, 68, 'combo');
        combatCue(run, 'combo', weapon, run.player);
        run.bonusScore = (run.bonusScore || 0) + 25;
        run.hitEvents?.push({x: run.player.x, y: run.player.y - 16, text: `${nextBucket * 10} 连斩破阵！`, kind: 'combo', start: now, until: now + 1.05});
      }
    }
    if (target.type === 'emperor') {
      if (!target.friendly && !target.engaged) engageEmperor(run, now);
      if (target.hp > 0) {
        const index = phaseIndexFor(target);
        if (index > target.phase) { enterEmperorPhase(run, index, now, target); return dealt; }
      }
    }
    if (target.hp > 0) {
      {
        const hit = target.friendly ? '援军受击' : `命中${target.label}`;
        const tag = target.type === 'emperor' && now < target.wardUntil ? '（换阵护体，刀枪不入）' : target.blockedAt === now ? '（被盾挡下大半）' : isOpen(target, now) && !target.friendly ? '（破绽）' : '';
        run.message = `${hit}${tag}：−${dealt}，剩余 ${Math.ceil(target.hp)} / ${target.maxHp}。`;
      }
      return dealt;
    }
    target.alive = false;
    if (target.friendly) {
      run.message = '援军已被击退。';
    } else if (target.type === 'emperor') {
      run.bossKills++;
      run.message = `皇帝已被击败，第 ${run.layer} 层结束。`;
      finishLayer(run);
    } else {
      if (target.type === 'marshal') run.marshalKills++;
      if (target.type === 'general') run.generalKills++;
      run.enemyKills++;
      run.message = `${target.label}已被击退。`;
      if (run.talents.bloodlust > 0 && run.player.hp > 0) {
        run.player.hp = Math.min(run.player.maxHp, run.player.hp + 4 * run.talents.bloodlust);
      }
      run.telegraphs = run.telegraphs.filter(item => item.owner !== target || item.done);
    }
    return dealt;
  }

  function reviveOrEnd(run, now) {
    if (run.player.hp > 0) return;
    if (run.phoenixReady > 0) {
      run.phoenixReady--;
      run.player.hp = run.player.maxHp;
      run.player.invulnerableUntil = now + 2;
      run.flashUntil = now + 2;
      burst(run, run.player.x, run.player.y, 120, 'phoenix');
      combatCue(run, 'phoenix', 'guard', run.player);
      const ring = {kind: 'circle', x: run.player.x, y: run.player.y, radius: 120};
      for (const target of targetList(run)) {
        if (inShape(ring, target, target.radius)) damageTarget(run, target, 40 * floorScale(run).damage, now, 'guard', run.player);
        if (run.phase !== 'playing') return;
      }
      run.message = `涅槃：浴火复起，体力全满。本层还剩 ${run.phoenixReady} 次。`;
      return;
    }
    if (run.reviveCharges > 0) {
      run.reviveCharges--;
      run.player.hp = Math.ceil(run.player.maxHp * .6);
      run.player.invulnerableUntil = now + 2;
      run.flashUntil = now + 2;
      run.message = `续命触发：恢复至 ${run.player.hp} 点体力，并获得 2 秒保护。剩余 ${run.reviveCharges} 次。`;
      return;
    }
    run.phase = 'over';
  }

  function takeHit(run, now, amount, reason) {
    if (now < run.player.invulnerableUntil || now - run.lastHitAt < .28) return false;
    run.lastHitAt = now;
    if (run.player.dodge && run.random() < run.player.dodge) {
      run.hitEvents?.push({x: run.player.x, y: run.player.y - 8, text: '闪避', kind: 'dodge', start: now, until: now + .75});
      combatCue(run, 'dodge', 'guard', run.player);
      run.message = `闪避成功：${reason}。`;
      return false;
    }
    run.combo = 0;
    run.comboUntil = 0;
    run.player.hp = Math.max(0, run.player.hp - amount);
    run.flashUntil = now + .24;
    run.message = `${reason}，体力减少 ${amount}。`;
    reviveOrEnd(run, now);
    return true;
  }

  /* ---------- telegraphs: one record drives the warning and the hit ---------- */
  function warn(run, owner, shape, delay, damage, label, extra = {}) {
    const stretch = Math.min(2, 1 + .3 * (run.talents.foresight || 0));
    const telegraph = {
      id: `t-${run.telegraphSequence++}`, owner, ...shape, damage, label,
      startAt: run.elapsed, resolveAt: run.elapsed + delay * stretch, done: false, ...extra
    };
    run.telegraphs.push(telegraph);
    combatCue(run, 'warn', 'guard', owner || shape);
    return telegraph;
  }

  function resolveTelegraphs(run, now) {
    for (const telegraph of run.telegraphs) {
      if (telegraph.done || now < telegraph.resolveAt) continue;
      telegraph.done = true;
      telegraph.doneAt = now;
      const owner = telegraph.owner;
      if (owner && owner.alive === false) continue;
      if (telegraph.arrow) {
        const reach = telegraph.length;
        run.projectileEffects.push({
          x1: telegraph.x, y1: telegraph.y,
          x2: telegraph.x + Math.cos(telegraph.facing) * reach, y2: telegraph.y + Math.sin(telegraph.facing) * reach,
          startedAt: now, until: now + .22, hostile: !owner?.friendly
        });
      }
      if (telegraph.damage && telegraph.then !== 'shockwave' && owner?.friendly) {
        for (const target of targetList(run)) {
          if (inShape(telegraph, target, target.radius * .5)) damageTarget(run, target, telegraph.damage, now, 'guard', owner);
          if (run.phase !== 'playing') return;
        }
      } else if (telegraph.damage && telegraph.then !== 'shockwave') {
        if (inShape(telegraph, run.player, run.player.radius * .55)) {
          if (takeHit(run, now, telegraph.damage, telegraph.label)) combatCue(run, 'impact', 'guard', run.player);
          if (run.phase !== 'playing') return;
        }
        for (const ally of run.enemies) {
          if (ally.alive && ally.friendly && !(ally.hiddenUntil > now) && inShape(telegraph, ally, ally.radius * .5)) damageTarget(run, ally, telegraph.damage, now, 'guard');
        }
      }
      if (telegraph.then === 'dash' && owner) {
        const length = telegraph.length - owner.radius;
        owner.dash = {
          x0: owner.x, y0: owner.y, startedAt: now, until: now + .24,
          x1: clamp(owner.x + Math.cos(telegraph.facing) * length, WORLD.margin, WORLD.width - WORLD.margin),
          y1: clamp(owner.y + Math.sin(telegraph.facing) * length, WORLD.margin, WORLD.height - WORLD.margin)
        };
        combatCue(run, 'dash', 'guard', owner);
      }
      if (telegraph.then === 'lockburst') burst(run, telegraph.x, telegraph.y, telegraph.radius, 'lock');
      if (telegraph.then === 'shockwave') {
        burst(run, telegraph.x, telegraph.y, telegraph.radius, 'shockwave');
        const targets = owner?.friendly
          ? targetList(run)
          : [run.player, ...run.enemies.filter(unit => unit.alive && unit.friendly && !(unit.hiddenUntil > now))];
        for (const target of targets) {
          if (target === owner || target.alive === false || distance(target, telegraph) > telegraph.radius + target.radius) continue;
          if (target === run.player) {
            const landed = takeHit(run, now, telegraph.damage, telegraph.label);
            if (landed) combatCue(run, 'impact', 'guard', target);
          } else {
            damageTarget(run, target, telegraph.damage, now, 'guard', owner);
          }
          if (run.phase !== 'playing' || target.alive === false) continue;
          const dx = target.x - telegraph.x;
          const dy = target.y - telegraph.y;
          const span = Math.hypot(dx, dy) || 1;
          const angle = span > 1 ? Math.atan2(dy, dx) : (owner?.facing || 0) + Math.PI;
          const distanceOut = telegraph.knockback || 118;
          target.swingStartedAt = null;
          target.swingTarget = null;
          target.dash = {
            x0: target.x, y0: target.y, startedAt: now, until: now + .22,
            x1: clamp(target.x + Math.cos(angle) * distanceOut, WORLD.margin, WORLD.width - WORLD.margin),
            y1: clamp(target.y + Math.sin(angle) * distanceOut, WORLD.margin, WORLD.height - WORLD.margin)
          };
        }
        if (owner && !owner.friendly) run.message = '震荡波爆发，将周围的敌人击退。';
        if (run.phase !== 'playing') return;
      }
      if (telegraph.opening && owner) {
        const until = now + telegraph.opening + (telegraph.then === 'dash' ? .24 : 0);
        if (owner.type === 'spearman') owner.recoverUntil = until;
        else owner.openUntil = Math.max(owner.openUntil || 0, until);
      }
    }
    run.telegraphs = run.telegraphs.filter(item => !item.done || now - item.doneAt < .28);
  }

  function pendingFor(run, owner) {
    return run.telegraphs.some(item => item.owner === owner && !item.done);
  }

  function stepDash(actor, now) {
    if (!actor.dash) return false;
    const k = clamp((now - actor.dash.startedAt) / (actor.dash.until - actor.dash.startedAt), 0, 1);
    actor.x = actor.dash.x0 + (actor.dash.x1 - actor.dash.x0) * k;
    actor.y = actor.dash.y0 + (actor.dash.y1 - actor.dash.y0) * k;
    if (k >= 1) actor.dash = null;
    return true;
  }

  /* ---------- player attacks ---------- */
  function createTalentChoices(run, excludeIds = []) {
    const selected = [];
    while (selected.length < 3) {
      const availableByRarity = Object.fromEntries(Object.entries(TALENT_CARDS).map(([rarity, cards]) => [
        rarity, cards.filter(card => !selected.some(item => item.id === card.id) && !excludeIds.includes(card.id))
      ]));
      const availableRarities = RARITY_ORDER.filter(rarity => availableByRarity[rarity].length);
      if (!availableRarities.length) break;
      const totalWeight = availableRarities.reduce((sum, rarity) => sum + TALENT_WEIGHTS[rarity], 0);
      let roll = run.random() * totalWeight;
      let rarity = availableRarities[0];
      for (const candidate of availableRarities) {
        roll -= TALENT_WEIGHTS[candidate];
        if (roll < 0) { rarity = candidate; break; }
      }
      const pool = availableByRarity[rarity];
      selected.push({...pool[Math.floor(run.random() * pool.length)]});
    }
    return selected;
  }

  function completeLayerIfReady(run) {
    if (run.emperor.alive) return false;
    run.score = scoreOf(run);
    run.phase = 'upgrade';
    run.rerollsLeft = 1;
    run.upgradeChoices = createTalentChoices(run);
    const legend = run.upgradeChoices.some(card => card.rarity === 'legendary');
    run.message = `第 ${run.layer} 层皇帝已击败。${legend ? '出现了传说天赋！' : ''}三选一（可免费换一批），天赋可以无限叠加。`;
    return true;
  }

  function rerollUpgrades(run) {
    if (run.phase !== 'upgrade' || (run.rerollsLeft || 0) <= 0) return false;
    run.rerollsLeft--;
    const previousIds = run.upgradeChoices.map(card => card.id);
    const fresh = createTalentChoices(run, previousIds);
    run.upgradeChoices = fresh.length === 3 ? fresh : createTalentChoices(run);
    const legend = run.upgradeChoices.some(card => card.rarity === 'legendary');
    run.message = `已换一批本层天赋。${legend ? '出现了传说天赋！' : '请选择一项继续闯关。'}`;
    return true;
  }

  function nearestTarget(from, targets) {
    let closest = null;
    let bestSquared = Infinity;
    for (const target of targets) {
      if (target.alive === false) continue;
      const dx = target.x - from.x, dy = target.y - from.y;
      const squared = dx * dx + dy * dy;
      if (squared < bestSquared) {
        bestSquared = squared;
        closest = target;
      }
    }
    return closest ? {target: closest, span: Math.sqrt(bestSquared)} : null;
  }

  function damageBonus(run, weapon) {
    const {strength, startSword, startPoleaxe, startSpear = 0} = run.talents;
    return 4 * (run.level - 1) + 20 * strength + (weapon === 'bow' ? 0 : 10 * (startSword + startPoleaxe + startSpear));
  }

  const reachOf = run => Math.min(2, 1 + .12 * (run.talents.reach || 0));
  function meleeShape(player, weapon, facing, reach = 1) {
    const range = weapon.range * reach;
    if (weapon.shape === 'line') return {kind: 'line', x: player.x, y: player.y, facing, length: range, width: weapon.width};
    if (weapon.shape === 'circle') return {kind: 'circle', x: player.x, y: player.y, facing, radius: range};
    if (weapon.shape === 'fan' || weapon.shape === 'twin') return {kind: 'fan', x: player.x, y: player.y, facing, range, arc: weapon.arc};
    return {kind: 'fan', x: player.x, y: player.y, facing, range, arc: 70 * DEG};
  }

  function meleeVictims(run, weapon, shape, targets, primary) {
    if (weapon.shape === 'single') return [primary];
    if (weapon.shape === 'twin') return targets.sort((a, b) => distance(run.player, a) - distance(run.player, b)).slice(0, 2);
    const inside = targets.filter(target => inShape(shape, target, target.radius));
    if (weapon.shape === 'line') {
      return inside.sort((a, b) => alongLine(shape, a) - alongLine(shape, b)).slice(0, weapon.pierce);
    }
    return inside;
  }

  function performAttack(run, now) {
    if (now < run.nextAttackAt) return;
    const targets = targetList(run);
    const weaponId = run.player.meleeWeapon;
    const melee = weaponId ? MELEE_WEAPONS[weaponId] : null;
    const reach = reachOf(run);
    const reachable = melee ? targets.filter(target => distance(run.player, target) <= melee.range * reach + target.radius) : [];
    if (reachable.length) {
      const primary = nearestTarget(run.player, reachable).target;
      const facing = Math.atan2(primary.y - run.player.y, primary.x - run.player.x);
      const shape = meleeShape(run.player, melee, facing, reach);
      const victims = meleeVictims(run, melee, shape, reachable, primary);
      const buffHaste = (now < (run.player.perfectUntil || 0) ? .72 : 1) * (now < (run.player.drumUntil || 0) ? .78 : 1);
      const haste = Math.max(.42, (1 - .08 * run.talents.swiftBlade) * buffHaste);
      run.nextAttackAt = now + melee.cooldown * haste;
      Object.assign(run.player, {
        facing, swingFacing: facing, swingRange: melee.range * reach, swingWeapon: weaponId, swingShape: shape,
        swingStartedAt: now, swingResolved: true, swingUntil: now + (weaponId === 'spear' ? .22 : weaponId === 'dualBlades' ? .2 : .28),
        swingIndex: ((run.player.swingIndex || 0) + 1) % 2
      });
      combatCue(run, 'swing', weaponId, run.player);
      const multiplier = 1 + damageBonus(run, weaponId) / 100;
      if (melee.bolt) run.projectileEffects.push({x1: run.player.x, y1: run.player.y, x2: run.player.x + Math.cos(facing) * shape.length, y2: run.player.y + Math.sin(facing) * shape.length, startedAt: now, until: now + .14, bolt: true});
      for (const hit of victims) {
        damageTarget(run, hit, melee.damage * multiplier, now, weaponId, run.player, melee);
        if (run.phase !== 'playing') return;
        if (!hit.alive || hit.type === 'emperor') continue;
        if (melee.stun) { hit.stunUntil = now + melee.stun; hit.swingStartedAt = null; }
        if (melee.knockback) {
          const away = Math.atan2(hit.y - run.player.y, hit.x - run.player.x);
          hit.x = clamp(hit.x + Math.cos(away) * melee.knockback, WORLD.margin, WORLD.width - WORLD.margin);
          hit.y = clamp(hit.y + Math.sin(away) * melee.knockback, WORLD.margin, WORLD.height - WORLD.margin);
        }
      }
      if (run.talents.thunder > 0 && ++run.meleeHits % Math.max(2, 5 - run.talents.thunder) === 0) {
        const ring = {kind: 'circle', x: run.player.x, y: run.player.y, radius: 95};
        burst(run, ring.x, ring.y, ring.radius, 'thunder');
        combatCue(run, 'thunder', weaponId, run.player);
        for (const target of targetList(run)) {
          if (!inShape(ring, target, target.radius)) continue;
          damageTarget(run, target, melee.damage * multiplier * .6, now, weaponId, run.player);
          if (run.phase !== 'playing') return;
        }
      }
      return;
    }
    if (run.player.bowAmmo <= 0) return;
    const closest = nearestTarget(run.player, targets);
    if (!closest || closest.span > BOW_RANGE) return;
    const target = closest.target;
    run.player.bowAmmo--;
    run.player.hasWeapon = Boolean(run.player.meleeWeapon || run.player.bowAmmo);
    const facing = Math.atan2(target.y - run.player.y, target.x - run.player.x);
    Object.assign(run.player, {
      facing, swingFacing: facing, swingRange: closest.span, swingWeapon: 'bow', swingShape: null,
      swingStartedAt: now, swingResolved: true, swingUntil: now + .24
    });
    const bowHaste = (now < (run.player.perfectUntil || 0) ? .75 : 1) * (now < (run.player.drumUntil || 0) ? .8 : 1);
    run.nextAttackAt = now + .72 * bowHaste;
    combatCue(run, 'swing', 'bow', run.player);
    const volley = [{target, share: 1}];
    if (run.talents.arrowStorm > 0) {
      targets.filter(item => item !== target && distance(run.player, item) <= BOW_RANGE)
        .sort((a, b) => distance(run.player, a) - distance(run.player, b))
        .slice(0, 2 * run.talents.arrowStorm).forEach(item => volley.push({target: item, share: .6}));
    }
    for (const shot of volley) {
      run.projectileEffects.push({x1: run.player.x, y1: run.player.y, x2: shot.target.x, y2: shot.target.y, startedAt: now, until: now + ARROW_TRAVEL});
      damageTarget(run, shot.target, (ARROW_DAMAGE[shot.target.type] || 13) * shot.share * (1 + damageBonus(run, 'bow') / 100), now, 'bow', run.player);
      if (run.phase !== 'playing') return;
    }
  }

  /* ---------- enemy behaviour ---------- */
  function moveToward(entity, point, speed, dt) {
    const dx = point.x - entity.x;
    const dy = point.y - entity.y;
    const span = Math.hypot(dx, dy) || 1;
    entity.facing = Math.atan2(dy, dx);
    entity.x = clamp(entity.x + dx / span * speed * dt, WORLD.margin, WORLD.width - WORLD.margin);
    entity.y = clamp(entity.y + dy / span * speed * dt, WORLD.margin, WORLD.height - WORLD.margin);
  }

  function updateMeleeActor(run, actor, target, now, dt) {
    if (stepDash(actor, now)) return;
    if (actor.swingStartedAt !== null) {
      const swingTime = now - actor.swingStartedAt;
      if (!actor.swingResolved && swingTime >= actor.swingWindup) {
        actor.swingResolved = true;
        combatCue(run, 'swing', 'guard', actor);
        const hit = actor.swingTarget;
        const shape = {kind: 'fan', x: actor.x, y: actor.y, facing: actor.swingFacing, range: actor.attackRange, arc: 110 * DEG};
        if (hit && hit.alive !== false && inShape(shape, hit, hit.radius)) {
          if (hit === run.player) {
            if (takeHit(run, now, actor.damage, `${actor.label}挥砍命中`)) combatCue(run, 'impact', 'guard', hit);
          } else {
            const damage = actor.friendly ? (actor.type === 'marshal' ? 34 : actor.type === 'general' ? 23 : 15) : actor.damage;
            damageTarget(run, hit, damage, now, 'guard', actor);
          }
        }
        if (actor.type === 'shield' && !actor.friendly) actor.openUntil = now + .6;
      }
      if (swingTime >= actor.swingWindup + .18) {
        actor.swingStartedAt = null;
        actor.swingTarget = null;
      }
      return;
    }
    if (!target) return;
    const span = distance(actor, target);
    const opened = actor.type === 'shield' && now < actor.openUntil;
    if (!opened) actor.facing = Math.atan2(target.y - actor.y, target.x - actor.x);
    if (span > actor.attackRange + target.radius) {
      const facing = actor.facing;
      moveToward(actor, target, actor.speed * (opened ? .42 : 1), dt);
      if (opened) actor.facing = facing;
      return;
    }
    if (now - actor.lastAttackAt >= actor.attackDelay) {
      actor.lastAttackAt = now;
      actor.swingStartedAt = now;
      actor.swingResolved = false;
      actor.swingFacing = actor.facing;
      actor.swingTarget = target;
    }
  }

  function leadPoint(run, target, leadSec) {
    if (target !== run.player) return target;
    return {
      x: clamp(target.x + (target.vx || 0) * leadSec, WORLD.margin, WORLD.width - WORLD.margin),
      y: clamp(target.y + (target.vy || 0) * leadSec, WORLD.margin, WORLD.height - WORLD.margin)
    };
  }

  function updateArcher(run, archer, target, now, dt) {
    if (stepDash(archer, now)) return;
    if (now < archer.aimUntil || pendingFor(run, archer)) return;
    const span = distance(archer, target);
    const predicted = leadPoint(run, target, .35);
    const facing = Math.atan2(predicted.y - archer.y, predicted.x - archer.x);
    archer.facing = facing;
    const windup = .72 * diffOf(run).windupMult;
    if (now >= archer.nextSkillAt && span <= 330) {
      archer.nextSkillAt = now + 2.15;
      archer.aimUntil = now + windup;
      warn(run, archer, {kind: 'line', x: archer.x, y: archer.y, facing, length: 345, width: 17}, windup, archer.damage + 4, '弓手预判冷箭命中', {arrow: true});
      return;
    }
    if (span < 145) {
      moveToward(archer, {x: archer.x * 2 - target.x, y: archer.y * 2 - target.y}, archer.speed * .95, dt);
      archer.facing = facing;
    } else if (span > 210) moveToward(archer, target, archer.speed, dt);
    else {
      const side = (archer.enemySide ??= run.random() < .5 ? 1 : -1);
      moveToward(archer, {x: archer.x - Math.sin(facing) * side * 48, y: archer.y + Math.cos(facing) * side * 48}, archer.speed * .52, dt);
      archer.facing = facing;
    }
  }

  function updateSpearman(run, spearman, target, now, dt) {
    if (stepDash(spearman, now)) return;
    if (now < spearman.recoverUntil || pendingFor(run, spearman)) return;
    const span = distance(spearman, target);
    if (now >= spearman.nextSkillAt && span <= 220 && span > 28) {
      const predicted = leadPoint(run, target, .22);
      const facing = Math.atan2(predicted.y - spearman.y, predicted.x - spearman.x);
      spearman.facing = facing;
      spearman.nextSkillAt = now + 2.5;
      const windup = .72 * diffOf(run).windupMult;
      warn(run, spearman, {kind: 'line', x: spearman.x, y: spearman.y, facing, length: 225, width: 30}, windup, spearman.damage + 4, '枪兵突刺命中', {then: 'dash', opening: .62});
      return;
    }
    updateMeleeActor(run, spearman, target, now, dt);
  }

  function updateOfficer(run, officer, target, now, dt) {
    if (stepDash(officer, now)) return;
    if (pendingFor(run, officer)) return;
    const span = distance(officer, target);
    const windupMult = diffOf(run).windupMult;
    if (officer.type === 'marshal' && now >= officer.nextSkillAt && span <= 250) {
      const predicted = leadPoint(run, target, .26);
      const facing = Math.atan2(predicted.y - officer.y, predicted.x - officer.x);
      officer.facing = facing;
      officer.nextSkillAt = now + 3.3;
      officer.skillCount = (officer.skillCount || 0) + 1;
      if (officer.skillCount % 2 === 1 && span > 55) {
        warn(run, officer, {kind: 'line', x: officer.x, y: officer.y, facing, length: 235, width: 36}, .7 * windupMult, Math.ceil(officer.damage * 1.35), '大将军破军冲刺命中', {then: 'dash'});
      } else {
        for (const off of [-18, 0, 18]) {
          warn(run, officer, {kind: 'line', x: officer.x, y: officer.y, facing: facing + off * DEG, length: 260, width: 18}, .75 * windupMult, Math.ceil(officer.damage * .95), '大将军三连戟芒命中', {arrow: true});
        }
      }
      return;
    }
    if (officer.type === 'general' && now >= officer.nextSkillAt && span <= 96) {
      const facing = Math.atan2(target.y - officer.y, target.x - officer.x);
      officer.facing = facing;
      officer.nextSkillAt = now + 3.8;
      warn(run, officer, {kind: 'fan', x: officer.x, y: officer.y, facing, range: 78, arc: 135 * DEG}, .58 * windupMult, Math.ceil(officer.damage * 1.35), '将领重戟横扫命中');
      return;
    }
    updateMeleeActor(run, officer, target, now, dt);
  }

  function updateUnit(run, unit, target, now, dt) {
    if (!target) return;
    if (now < (unit.stunUntil || 0)) return;
    if (unit.friendly) return updateMeleeActor(run, unit, target, now, dt);
    if (unit.type === 'archer') return updateArcher(run, unit, target, now, dt);
    if (unit.type === 'spearman') return updateSpearman(run, unit, target, now, dt);
    if (unit.type === 'general' || unit.type === 'marshal') return updateOfficer(run, unit, target, now, dt);
    return updateMeleeActor(run, unit, target, now, dt);
  }

  function engageEmperor(run, now) {
    const emperor = run.emperor;
    if (emperor.engaged) return;
    emperor.engaged = true;
    emperor.nextActionAt = now + .65;
    run.nextImperialGeneralAt = now + 4.8;
    for (const group of run.groups) {
      if (!group.friendly && distance(group, emperor) <= 520) group.alerted = true;
    }
    combatCue(run, 'engage', 'guard', emperor);
    const wardHint = run.layer >= 5 && run.marshal?.alive && run.enemies.includes(run.marshal) ? '大将军尚在，虎符为皇帝减免四成伤害！' : '保持移动，看清地上的预警。';
    run.message = `皇帝发现了你，「${emperor.phaseName}」开始，附近禁军闻声合围！${wardHint}`;
  }

  function scheduleEmperorShockwave(run, emperor, now) {
    const radius = 182;
    const delay = .56 * diffOf(run).windupMult;
    warn(run, emperor, {
      kind: 'circle', x: emperor.x, y: emperor.y, radius
    }, delay, Math.ceil(emperor.damage * 1.25), '皇帝震荡波命中', {
      then: 'shockwave', knockback: 122
    });
    emperor.busyUntil = now + delay + .3;
    emperor.nextActionAt = emperor.busyUntil;
    return radius;
  }

  function emperorAct(run, emperor, target, now) {
    const phase = emperor.plan[emperor.phase];
    const span = distance(emperor, target);
    const predicted = leadPoint(run, target, .28);
    const facing = Math.atan2(predicted.y - emperor.y, predicted.x - emperor.x);
    const late = run.layer >= 5;
    const windupMult = diffOf(run).windupMult;
    const gap = Math.max(.38, (.92 - run.layer * .055) * windupMult);
    const moves = phase.moves;
    const close = span <= emperor.attackRange + target.radius + 8;
    if (emperor.phase >= 1 && run.random() < .14) {
      scheduleEmperorShockwave(run, emperor, now);
      run.message = emperor.friendly
        ? '反叛皇帝震荡周身，附近敌人将被击退。'
        : '皇帝蓄力震荡周身，迅速离开金色范围！';
      return true;
    }
    if (close && !(moves.length && emperor.sweeps >= 2)) {
      emperor.sweeps = (emperor.sweeps || 0) + 1;
      emperor.facing = facing;
      const delay = emperor.swingWindup;
      warn(run, emperor, {kind: 'fan', x: emperor.x, y: emperor.y, facing, range: emperor.attackRange, arc: 160 * DEG}, delay, Math.ceil(emperor.damage * (late ? 1.9 : 1.45)), '皇帝横扫命中', {opening: late ? .4 : .52});
      emperor.busyUntil = now + delay + .32;
      emperor.nextActionAt = emperor.busyUntil + gap * .45;
      return true;
    }
    if (!moves.length) return false;
    emperor.sweeps = 0;
    const move = moves[emperor.moveCycle++ % moves.length];
    emperor.facing = facing;
    if (move === 'guard') {
      const arrived = emperor.friendly ? spawnRebelGuard(run, emperor, late ? ['shield', 'soldier'] : ['shield']) : spawnImperialUnits(run, late ? ['shield', 'spearman'] : ['shield', 'soldier'], false, 'emperorGuard');
      if (arrived) run.message = emperor.friendly ? '反叛皇帝召来护卫。' : '皇帝喝令禁卫合围！';
      emperor.busyUntil = now + .42;
    } else if (move === 'volley') {
      const offsets = late ? [-28, -14, 0, 14, 28] : [-18, 0, 18];
      const vDelay = .82 * windupMult;
      for (const offset of offsets) {
        warn(run, emperor, {kind: 'line', x: emperor.x, y: emperor.y, facing: facing + offset * DEG, length: 380, width: 18}, vDelay, Math.ceil(emperor.damage * .9), '皇帝齐射命中', {arrow: true});
      }
      emperor.busyUntil = now + vDelay + .22;
      emperor.openUntil = now + vDelay + .48;
    } else if (move === 'charge') {
      const length = Math.min(285, span + 55);
      const cDelay = .76 * windupMult;
      warn(run, emperor, {kind: 'line', x: emperor.x, y: emperor.y, facing, length, width: 38}, cDelay, Math.ceil(emperor.damage * 1.4), '皇帝冲锋命中', {then: 'dash', opening: .75});
      emperor.busyUntil = now + cDelay + .24 + .75;
    } else if (move === 'lock') {
      const lDelay = .82 * windupMult;
      warn(run, emperor, {kind: 'circle', x: target.x, y: target.y, radius: 68}, lDelay, Math.ceil(emperor.damage * 1.45), '落点封锁命中', {then: 'lockburst', opening: .7});
      if (late && !emperor.friendly && target === run.player && Math.hypot(target.vx || 0, target.vy || 0) > 20) {
        const ahead = leadPoint(run, target, .55);
        warn(run, emperor, {kind: 'circle', x: ahead.x, y: ahead.y, radius: 60}, lDelay + .14, Math.ceil(emperor.damage * 1.3), '连环封锁命中', {then: 'lockburst'});
      }
      emperor.busyUntil = now + lDelay + .65;
    }
    emperor.nextActionAt = emperor.busyUntil + gap;
    return true;
  }

  function updateEmperor(run, now, dt, defenders) {
    const emperor = run.emperor;
    if (!emperor.alive) return;
    if (!emperor.engaged) {
      if (distance(run.player, emperor) <= FOG.revealRadius + 65) engageEmperor(run, now);
      else return;
    }
    if (stepDash(emperor, now)) return;
    if (now < emperor.busyUntil || pendingFor(run, emperor)) return;
    const target = nearestTarget(emperor, defenders)?.target;
    if (!target) return;
    if (now >= emperor.nextActionAt && emperorAct(run, emperor, target, now)) return;
    if (distance(emperor, target) > emperor.attackRange * .78) moveToward(emperor, target, emperor.speed, dt);
    else emperor.facing = Math.atan2(target.y - emperor.y, target.x - emperor.x);
  }

  function updateEnemies(run, now, dt) {
    for (const unit of run.enemies) {
      if (unit.friendly && unit.alive && unit.expiresAt && now >= unit.expiresAt) unit.alive = false;
    }
    const defenders = [run.player, ...run.enemies.filter(unit => unit.friendly && unit.alive && !(unit.hiddenUntil > now))];
    const imperial = run.groups.some(group => group.friendly) ? targetList(run) : [];
    for (const group of run.groups) {
      if (group.friendly) {
        for (const ally of group.members) {
          if (!ally.alive) continue;
          const target = nearestTarget(ally, imperial)?.target;
          if (ally.type === 'emperor') updateRebelEmperor(run, ally, target, now, dt);
          else updateUnit(run, ally, target, now, dt);
          if (run.phase !== 'playing') return;
        }
        continue;
      }
      const spotted = !group.alerted && defenders.find(unit =>
        unit.alive !== false && distance(unit, group) <= group.noticeRadius
      );
      if (spotted) {
        group.alerted = true;
        for (const nearGroup of run.groups) {
          if (!nearGroup.friendly && !nearGroup.alerted && distance(nearGroup, group) <= 240) nearGroup.alerted = true;
        }
        run.message = spotted.friendly ? '敌军发现了援军，开始迎战。' : group.command
          ? '大将军的亲兵发现了你，附近的将领小队也正赶来！'
          : group.squad ? `将领率${group.squad}发现了你，号角已响！`
            : group.members.some(enemy => enemy.type === 'general')
              ? '将领发现了你，所属小队加速包抄！'
              : '追兵发现了你，正在高速逼近！';
      }
      for (const enemy of group.members) {
        if (!enemy.alive || !group.alerted) continue;
        updateUnit(run, enemy, nearestTarget(enemy, defenders)?.target, now, dt);
        if (run.phase === 'over') return;
      }
    }
    updateEmperor(run, now, dt, defenders);
  }

  function spawnHealingPack(run) {
    run.healingItems = run.healingItems.filter(item => !item.collected);
    const activePacks = run.healingItems;
    if (activePacks.length >= 2) {
      const oldest = activePacks.sort((a, b) => a.createdAt - b.createdAt)[0];
      run.healingItems.splice(run.healingItems.indexOf(oldest), 1);
    }
    const avoid = [
      {...run.player, minimum: 190},
      ...(run.emperor?.alive ? [{...run.emperor, minimum: 110}] : []),
      ...run.hazards.map(hazard => ({...hazard, minimum: hazard.radius + 38})),
      ...run.groups.filter(group => !group.friendly).map(group => ({...group, minimum: 95}))
    ];
    run.healingItems.push({...position(run.random, avoid), createdAt: run.elapsed, collected: false});
  }

  function spawnRebelGuard(run, emperor, units, general = false) {
    const group = addFormation(run, freePointNear(run, emperor, 48), {units, general, friendly: true});
    for (const u of group.members) u.expiresAt = run.elapsed + 10;
    combatCue(run, 'summon', 'guard', emperor);
    return group.members.length;
  }

  function updateRebelEmperor(run, emperor, target, now, dt) {
    if (stepDash(emperor, now) || !target) return;
    if (emperor.hiddenUntil > now) {
      const away = Math.atan2(emperor.y - target.y, emperor.x - target.x);
      moveToward(emperor, {x: emperor.x + Math.cos(away) * 100, y: emperor.y + Math.sin(away) * 100}, emperor.speed, dt);
      return;
    }
    if (now < emperor.busyUntil || pendingFor(run, emperor)) return;
    if (emperor.hp <= emperor.maxHp * .45 && now >= emperor.nextHideAt && distance(emperor, target) < 160) {
      emperor.hiddenUntil = now + 1.6;
      emperor.nextHideAt = now + 7;
      return;
    }
    if (now >= emperor.nextReinforceAt) {
      spawnRebelGuard(run, emperor, [], true);
      emperor.nextReinforceAt = now + REINFORCE_INTERVAL;
    }
    if (now >= emperor.nextActionAt && emperorAct(run, emperor, target, now)) return;
    if (distance(emperor, target) > emperor.attackRange * .8) moveToward(emperor, target, emperor.speed, dt);
  }

  function rebellionCount(layer = 1) {
    return Math.max(1, Math.floor(layer || 1)) + 2;
  }

  function summonRebellion(run) {
    if (run.phase !== 'playing' || run.elapsed < run.nextRebellionAt) return false;
    run.nextRebellionAt = run.elapsed + 18;
    pruneDead(run);
    const group = addFormation(run, run.player, {friendly: true});
    const count = rebellionCount(run.layer);
    let monarchs = 0;
    for (let i = 0; i < count; i++) {
      const roll = run.random();
      const point = formationPoint(run, run.player, group.members);
      if (roll < .01) {
        const plan = [
          {at: 1, name: '守阵', moves: ['guard', 'volley', 'charge', 'lock']},
          ...emperorPlan(5).slice(1).map(phase => ({...phase, moves: [...new Set([...phase.moves, 'guard', 'volley', 'charge', 'lock'])]}))
        ];
        const hp = run.emperor.maxHp / 5;
        group.members.push({
          ...run.emperor, ...point, id: `rebel-emperor-${run.enemySequence++}`,
          friendly: true, label: '反叛皇帝', groupId: group.id, alive: true, hp, maxHp: hp,
          expiresAt: run.elapsed + 14,
          plan, phase: 0, phaseName: plan[0].name, engaged: true, hitUntil: 0,
          dash: null, swingStartedAt: null, busyUntil: 0, wardUntil: 0, openUntil: 0,
          moveCycle: 0, sweeps: 0, hiddenUntil: 0, nextHideAt: 0,
          nextActionAt: run.elapsed, nextReinforceAt: run.elapsed + REINFORCE_INTERVAL
        });
        run.enemies.push(group.members.at(-1));
        monarchs++;
      } else {
        const type = roll < .06 ? 'marshal' : roll < .32 ? 'general' : 'soldier';
        const unit = createEnemy(run, type, point, group.id, null, true);
        unit.label = `反叛${ENEMY_TYPES[type].label}`;
        unit.expiresAt = run.elapsed + 12;
        group.members.push(unit);
      }
    }
    combatCue(run, 'summon', 'guard', run.player);
    run.message = `反叛军团：${count} 名义军突入助战（持续 12 秒）${monarchs ? `，其中 ${monarchs} 名反叛皇帝` : ''}。`;
    return true;
  }

  function spawnMutinyAlly(run, general) {
    const angle = run.random() * Math.PI * 2;
    const point = {
      x: clamp(run.player.x + Math.cos(angle) * 54, WORLD.margin + 28, WORLD.width - WORLD.margin - 28),
      y: clamp(run.player.y + Math.sin(angle) * 54, WORLD.margin + 28, WORLD.height - WORLD.margin - 28)
    };
    const group = addFormation(run, point, {general, soldiers: general ? 0 : 1, friendly: true});
    for (const u of group.members) u.expiresAt = run.elapsed + 10;
    group.kind = 'mutiny';
  }

  function pruneDead(run) {
    run.enemies = run.enemies.filter(enemy => enemy.alive);
    run.groups = run.groups.filter(group => group.members.some(enemy => enemy.alive));
  }

  function spawnMutinyAllies(run) {
    const count = run.talents.mutiny;
    let generals = 0;
    pruneDead(run);
    for (let i = 0; i < count; i++) {
      const general = run.random() < .1;
      if (general) generals++;
      spawnMutinyAlly(run, general);
    }
    run.message = `宫门兵变：援军加入，小兵 ${count - generals} 名、将领 ${generals} 名。`;
  }

  /* ---------- weapon pickup and swap ---------- */
  function nearestSwap(run) {
    let best = null;
    for (const item of run.weaponPickups) {
      if (item.collected || item.type === 'bow' || item.type === run.player.meleeWeapon) continue;
      const span = distance(run.player, item);
      if (span < SWAP_RADIUS && (!best || span < best.span)) best = {item, span};
    }
    return best?.item || null;
  }

  function swapWeapon(run) {
    const item = run.swapCandidate;
    if (!item || item.collected || !run.player.meleeWeapon) return false;
    const old = run.player.meleeWeapon;
    item.collected = true;
    run.player.meleeWeapon = item.type;
    run.weaponPickups.push({x: item.x, y: item.y, type: old, collected: false, dropped: true});
    run.swapCandidate = null;
    run.swappedAt = run.elapsed;
    const next = MELEE_WEAPONS[item.type];
    run.message = `换上${next.label}（${next.note}），放下${MELEE_WEAPONS[old].label}。`;
    return true;
  }

  function isDangerNearPlayer(run, now) {
    for (const t of run.telegraphs) {
      if (t.done || t.owner?.friendly) continue;
      if (t.resolveAt - now <= .28 && inShape(t, run.player, run.player.radius + 14)) return true;
    }
    for (const enemy of run.enemies) {
      if (!enemy.alive || enemy.friendly || enemy.swingStartedAt === null || enemy.swingResolved) continue;
      if (distance(enemy, run.player) <= enemy.attackRange + run.player.radius + 12) return true;
    }
    if (run.emperor?.alive && run.emperor.swingStartedAt !== null && !run.emperor.swingResolved) {
      if (distance(run.emperor, run.player) <= run.emperor.attackRange + run.player.radius + 14) return true;
    }
    return false;
  }

  function performDash(run, input, now = run.elapsed) {
    if (run.phase !== 'playing' || now < (run.nextDashAt || 0) || run.player.dash) return false;
    const cd = Math.max(2.1, 3.6 - .12 * (run.talents.swift || 0));
    run.dashCooldownDuration = cd;
    run.nextDashAt = now + cd;
    const ix = Number(input?.x) || 0, iy = Number(input?.y) || 0;
    const angle = Math.hypot(ix, iy) > .05 ? Math.atan2(iy, ix) : (run.player.facing || 0);
    run.player.facing = angle;
    const x0 = run.player.x, y0 = run.player.y;
    const dist = 104;
    const x1 = clamp(x0 + Math.cos(angle) * dist, WORLD.margin, WORLD.width - WORLD.margin);
    const y1 = clamp(y0 + Math.sin(angle) * dist, WORLD.margin, WORLD.height - WORLD.margin);
    const perfect = isDangerNearPlayer(run, now);
    run.player.dash = {x0, y0, x1, y1, startedAt: now, until: now + .18, voluntary: true, perfect};
    run.player.invulnerableUntil = Math.max(run.player.invulnerableUntil || 0, now + .21);
    if (perfect) {
      run.player.perfectUntil = now + 2;
      run.perfectDodges = (run.perfectDodges || 0) + 1;
      run.bonusScore = (run.bonusScore || 0) + 30;
      burst(run, x0, y0, 58, 'perfectDodge');
      combatCue(run, 'perfectDodge', run.player.meleeWeapon || 'guard', {x: x0, y: y0});
      run.hitEvents?.push({x: x0, y: y0 - 12, text: '极限闪避！', kind: 'perfect', start: now, until: now + 1});
      run.message = '极限闪避！毫厘之间避开杀招，2 秒内攻速与伤害提升，得分 +30。';
    } else {
      combatCue(run, 'playerDash', run.player.meleeWeapon || 'guard', {x: x0, y: y0});
    }
    return true;
  }

  function triggerRelicAmbush(run, relic) {
    for (const group of run.groups) {
      if (!group.friendly && distance(group, relic) <= 460) group.alerted = true;
    }
    if (run.stageElapsed < .5) return 0;
    const rng = run.auxRandom || run.random;
    const ambushGroup = {id: `group-${run.groupSequence++}`, friendly: false, x: relic.x, y: relic.y, alerted: true, noticeRadius: 420, members: []};
    run.groups.push(ambushGroup);
    const scale = floorScale(run);
    const count = run.difficulty === 'nightmare' ? 3 : 2;
    for (let i = 0; i < count; i++) {
      const a = rng() * Math.PI * 2, span = 128 + rng() * 32;
      const pt = {
        x: clamp(relic.x + Math.cos(a) * span, WORLD.margin + 30, WORLD.width - WORLD.margin - 30),
        y: clamp(relic.y + Math.sin(a) * span, WORLD.margin + 30, WORLD.height - WORLD.margin - 30)
      };
      const type = i === 0 && run.layer >= 3 ? 'spearman' : 'soldier';
      const def = ENEMY_TYPES[type];
      const hp = Math.ceil(def.hp * scale.health);
      const unit = {
        id: `enemy-${run.enemySequence++}`, type, label: '禁军伏兵', friendly: false,
        x: pt.x, y: pt.y, facing: 0, bornAt: run.elapsed, hp, maxHp: hp, radius: def.radius,
        speed: (def.speed + 10) * scale.speed, damage: Math.ceil(def.damage * scale.damage),
        attackRange: def.range, attackDelay: Math.max(.42, def.attackDelay * scale.cadence), points: def.points,
        groupId: ambushGroup.id, leaderId: null, alive: true, lastAttackAt: -rng() * .4,
        hitUntil: 0, noticeRadius: 420, swingStartedAt: null, swingResolved: false,
        swingWindup: Math.max(.13, .26 * scale.cadence), openUntil: 0, recoverUntil: 0, aimUntil: 0, dash: null,
        nextSkillAt: run.elapsed + .7
      };
      ambushGroup.members.push(unit);
      run.enemies.push(unit);
    }
    return count;
  }

  function collectItems(run, now = run.elapsed) {
    for (const weapon of run.weaponPickups) {
      if (weapon.collected || distance(run.player, weapon) >= 32) continue;
      if (weapon.type === 'bow') {
        weapon.collected = true;
        run.player.bowAmmo += weapon.arrows;
        run.message = `拾到弓箭：获得 ${weapon.arrows} 支箭，当前剩余 ${run.player.bowAmmo} 支。近战够不着时会自动射向 ${BOW_RANGE} 内最近的目标。`;
      } else if (!run.player.meleeWeapon) {
        weapon.collected = true;
        run.player.meleeWeapon = weapon.type;
        const next = MELEE_WEAPONS[weapon.type];
        run.message = `拾到${next.label}：${next.note}，伤害 ${next.damage}，间隔 ${next.cooldown} 秒。`;
      }
      run.player.hasWeapon = Boolean(run.player.meleeWeapon || run.player.bowAmmo);
    }
    for (const relic of run.relics || []) {
      if (relic.collected || distance(run.player, relic) >= (relic.radius || 20) + 14) continue;
      relic.collected = true;
      relic.collectedAt = now;
      const ambushed = triggerRelicAmbush(run, relic);
      if (relic.kind === 'drum') {
        run.player.drumUntil = now + 4.5;
        run.bonusScore = (run.bonusScore || 0) + 35;
        burst(run, relic.x, relic.y, 92, 'drum');
        combatCue(run, 'drum', 'guard', relic);
        const ring = {kind: 'circle', x: relic.x, y: relic.y, radius: 92};
        for (const target of targetList(run)) {
          if (target.type !== 'emperor' && inShape(ring, target, target.radius)) {
            target.stunUntil = Math.max(target.stunUntil || 0, now + .75);
            target.swingStartedAt = null;
          }
        }
        run.hitEvents?.push({x: relic.x, y: relic.y - 12, text: '擂鼓惊敌！', kind: 'perfect', start: now, until: now + 1.1});
        run.message = `擂响虎贲战鼓：4.5 秒内战意提升${ambushed ? `，鼓声惊动了 ${ambushed} 名禁军伏兵包抄！` : '！'}`;
      } else {
        const healAmount = Math.round((14 + 4 * (run.talents.herbal || 0)) * diffOf(run).healMult);
        const before = run.player.hp;
        run.player.hp = Math.min(run.player.maxHp, run.player.hp + healAmount);
        const gained = Math.ceil(run.player.hp - before);
        run.player.bowAmmo += 6;
        run.player.hasWeapon = true;
        run.nextRebellionAt = Math.max(now, run.nextRebellionAt - 3.5);
        run.bonusScore = (run.bonusScore || 0) + 30;
        burst(run, relic.x, relic.y, 52, 'chest');
        combatCue(run, 'chest', 'bow', relic);
        run.hitEvents?.push({x: relic.x, y: relic.y - 12, text: `军资匣 · 箭+6${gained > 0 ? ` 体力+${gained}` : ''}`, kind: 'combo', start: now, until: now + 1.1});
        run.message = `开启军资铜匣：补箭 6 支、恢复体力${ambushed ? `，但触发了 ${ambushed} 名伏兵围堵！` : '。'}`;
      }
    }
    run.swapCandidate = run.player.meleeWeapon ? nearestSwap(run) : null;
  }

  const scoreOf = run => Math.round((Math.floor(run.elapsed * 10) + run.bossKills * 300 + run.marshalKills * 220 + run.enemyKills * 35 + (run.bonusScore || 0)) * diffOf(run).scoreMult);

  function advance(run, input, deltaSeconds) {
    run.combatCues.length = 0;
    if (run.phase !== 'playing') return;
    const dt = clamp(Number(deltaSeconds) || 0, 0, .05);
    if (!dt) return;
    run.elapsed += dt;
    run.stageElapsed += dt;
    const now = run.elapsed;
    if (now > (run.comboUntil || 0) && run.combo > 0) run.combo = 0;
    if (run.player.swingStartedAt !== null && now >= run.player.swingUntil) run.player.swingStartedAt = null;
    if (input?.dash) performDash(run, input, now);
    const prevX = run.player.x, prevY = run.player.y;
    const playerKnockedBack = stepDash(run.player, now);
    const moveX = playerKnockedBack ? 0 : clamp(Number(input?.x) || 0, -1, 1);
    const moveY = playerKnockedBack ? 0 : clamp(Number(input?.y) || 0, -1, 1);
    const magnitude = Math.hypot(moveX, moveY) || 1;
    if (Math.abs(moveX) + Math.abs(moveY) > .02) run.player.facing = Math.atan2(moveY, moveX);
    const speedMult = (!run.player.hasWeapon ? 1.12 : 1)
      * (now < (run.player.drumUntil || 0) ? 1.16 : 1)
      * (run.combo >= 8 ? Math.min(1.08, 1 + run.combo * .005) : 1);
    run.player.x = clamp(run.player.x + moveX / magnitude * run.player.speed * speedMult * dt, WORLD.margin, WORLD.width - WORLD.margin);
    run.player.y = clamp(run.player.y + moveY / magnitude * run.player.speed * speedMult * dt, WORLD.margin, WORLD.height - WORLD.margin);
    run.player.vx = (run.player.x - prevX) / dt;
    run.player.vy = (run.player.y - prevY) / dt;
    markExplored(run);

    collectItems(run, now);
    if (input?.swap) swapWeapon(run);
    if (input?.rebellion) summonRebellion(run);
    for (const item of run.healingItems) {
      if (item.collected || run.player.hp >= run.player.maxHp || distance(run.player, item) >= 32) continue;
      item.collected = true;
      const before = run.player.hp;
      const healVal = Math.round((22 + 8 * run.talents.herbal) * diffOf(run).healMult);
      run.player.hp = Math.min(run.player.maxHp, run.player.hp + healVal);
      run.message = `拾取回血药：体力恢复 ${Math.ceil(run.player.hp - before)} 点。`;
    }
    if (run.talents.regeneration > 0 && run.player.hp > 0 && run.player.hp < run.player.maxHp) {
      run.player.hp = Math.min(run.player.maxHp, run.player.hp + .65 * run.talents.regeneration * dt);
    }
    updateEnemies(run, now, dt);
    if (run.phase !== 'playing') return;
    resolveTelegraphs(run, now);
    if (run.phase !== 'playing') return;

    if (run.emperor.alive && run.emperor.engaged && now >= run.nextImperialGeneralAt) {
      const arrived = spawnImperialUnits(run, [], true, 'emperorGuard');
      if (arrived) run.message = '皇帝召来一名将领增援。';
      run.nextImperialGeneralAt = now + REINFORCE_INTERVAL;
    }
    if (now + 1e-9 >= run.nextMutinyAt) {
      spawnMutinyAllies(run);
      run.nextMutinyAt += MUTINY_INTERVAL;
    }
    if (now >= run.nextHealthSpawnAt) {
      spawnHealingPack(run);
      run.nextHealthSpawnAt = now + 9.5;
    }
    performAttack(run, now);
    if (run.phase !== 'playing') return;

    const shelter = Math.max(.4, 1 - .2 * run.talents.steady);
    for (const hazard of run.hazards) {
      const state = hazardState(hazard, run.stageElapsed);
      if (state.active && distance(run.player, hazard) < hazard.radius && now >= run.player.invulnerableUntil) {
        run.player.hp = Math.max(0, run.player.hp - hazard.damagePerSecond * shelter * diffOf(run).dmgMult * dt);
        if (now >= hazard.damagePulseAt) {
          hazard.damagePulseAt = now + .5;
          run.flashUntil = now + .12;
          run.message = `${hazard.name}区生效，每秒扣除 ${Math.round(hazard.damagePerSecond * shelter * diffOf(run).dmgMult * 10) / 10} 点体力！`;
        }
        if (run.player.hp <= 0) {
          reviveOrEnd(run, now);
          if (run.phase === 'over') break;
        }
      }
    }
    if (run.enemies.length > 60) pruneDead(run);
    run.projectileEffects = run.projectileEffects.filter(effect => effect.until > now);
    run.bursts = run.bursts.filter(effect => effect.until > now);
    if (run.hitEvents?.length > 24) run.hitEvents = run.hitEvents.filter(event => event.until > now);
    run.score = scoreOf(run);
  }

  function applyTalent(run, choice) {
    run.talents[choice.id]++;
    if (choice.id === 'vitality') {
      run.player.maxHp += 15;
      run.player.hp = Math.min(run.player.maxHp, run.player.hp + 15);
    } else if (choice.id === 'swift') {
      run.player.speed += 20;
    } else if (choice.id === 'evasion') {
      run.player.dodge += (1 - run.player.dodge) * .12;
    } else if (choice.id === 'revive') {
      run.reviveCharges++;
    } else if (choice.id === 'mutiny' && run.talents.mutiny === 1) {
      run.nextMutinyAt = run.elapsed + MUTINY_INTERVAL;
    }
  }

  function chooseUpgrade(run, choiceId) {
    if (run.phase !== 'upgrade') return false;
    const choice = run.upgradeChoices.find(card => card.id === choiceId);
    if (!choice || !Object.hasOwn(run.talents, choiceId)) return false;
    applyTalent(run, choice);
    run.level++;
    run.player.maxHp += 10;
    run.player.speed += 5;
    run.layer++;
    spawnLayer(run);
    return true;
  }

  return Object.freeze({
    WORLD, FOG, DIFFICULTIES, MELEE_WEAPONS, MELEE_POOL_LATE, ENEMY_TYPES, TALENT_CARDS, SCENES, SWAP_RADIUS, BOW_RANGE,
    createRun, advance, chooseUpgrade, rerollUpgrades, performDash, summonRebellion, rebellionCount, hazardState, damageBonus, inShape, isOpen
  });
});
