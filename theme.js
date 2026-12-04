(() => {
  'use strict';

  const THEMES = [
    {id:'mural', name:'赭红石青', description:'邺城崇台宫阙、青绿远山与炉烟流金', colors:['#f5e9d2','#30241e','#8a352d']},
    {id:'paper', name:'原版宣纸', description:'淡墨城楼、芦苇与素白纸纹', colors:['#f4eddf','#332b23','#8b4b38']},
    {id:'jade', name:'青瓷竹影', description:'竹林临江，一叶小舟穿过晨雾', colors:['#e5f0e5','#183f32','#23664d']},
    {id:'blue', name:'月白藏蓝', description:'青花远山、曲水与石桥', colors:['#eaf0fa','#223b58','#365f95']},
    {id:'night', name:'墨夜阅读', description:'月下宫阙，靛蓝夜色与暖灯', colors:['#141d29','#f0ebdf','#ebbd84']},
    {id:'amber', name:'金砂秋阙', description:'银杏映阙楼，暖绢与深茶色', colors:['#f1e5ce','#362a22','#875025']},
    {id:'frost', name:'霜梅雪庭', description:'雪庭、胭脂梅与浅灰紫', colors:['#eee9f1','#332838','#803d59']},
    {id:'cyber', name:'霓虹未来', description:'未来都市、冷蓝电路与品红霓虹', colors:['#101526','#edf7ff','#67e3ef']},
    {id:'pets', name:'软爪日记', description:'卡通柯基和小猫，奶油底与蜜桃色', colors:['#fff0e7','#48312c','#8b4352']}
  ];

  const QUALITY_TIERS = [
    {id:'ultra', name:'极致典藏', tag:'原画超清 · 超采样', desc:'强制加载超宽原画卷轴、最高 2.75× 超采样画布抗锯齿、矢量几何精修、宣纸纤维与环境光晕全开。'},
    {id:'high', name:'高清展陈', tag:'推荐默认 · 清晰丝滑', desc:'自适应高清画卷、最高 2.0× 视网膜画布、保留细腻纸纹与柔和分层光影，兼顾画质与高帧率。'},
    {id:'balanced', name:'均衡流畅', tag:'轻快节能 · 稳定帧率', desc:'标准分辨率背景、1.35× 画布渲染、精简多层混合滤镜与粒子数量，适合轻薄本长时间浏览。'},
    {id:'saver', name:'极速省电', tag:'零负重渲染 · 极致响应', desc:'关闭大图叠印、毛玻璃与微尘视差，采用 1.0× 原生像素直绘，任何设备均可满帧运行。'}
  ];

  const PRESETS = [
    {id:'ultra-art', icon:'✦', name:'原画超清模式', desc:'保留当前主题 · 极致原画超采样 · 浓墨画卷显色', patch:{quality:'ultra', bgIntensity:'vivid', texture:'on', density:'standard', contrast:'natural', motion:'full'}},
    {id:'concise', icon:'▤', name:'极简速览模式', desc:'保留当前主题 · 凝练速览布局 · 隐藏次要导览与标线', patch:{quality:'high', bgIntensity:'subtle', density:'concise', annotations:'clean', motion:'calm'}},
    {id:'comfort', icon:'📖', name:'沉浸精读模式', desc:'保留当前主题 · 舒适放大字号 · 宋刻书卷衬线排版', patch:{quality:'high', bgIntensity:'normal', fontScale:'comfort', density:'immersive', fontStyle:'classic', motion:'calm'}},
    {id:'esports', icon:'⚡', name:'极速满帧模式', desc:'保留当前主题 · 零负重省电渲染 · 锐利高对比', patch:{quality:'saver', bgIntensity:'subtle', texture:'off', motion:'calm', contrast:'high'}}
  ];

  const DEFAULTS = Object.freeze({
    theme: 'mural',
    quality: 'high',
    bgIntensity: 'normal',
    texture: 'on',
    density: 'standard',
    fontScale: 'normal',
    fontStyle: 'editorial',
    contrast: 'natural',
    annotations: 'dotted',
    motion: 'full'
  });

  const VALID = {
    theme: THEMES.map(t => t.id),
    quality: QUALITY_TIERS.map(q => q.id),
    bgIntensity: ['subtle', 'normal', 'vivid'],
    texture: ['on', 'off'],
    density: ['concise', 'standard', 'immersive'],
    fontScale: ['compact', 'normal', 'comfort', 'large'],
    fontStyle: ['editorial', 'classic', 'modern'],
    contrast: ['natural', 'high'],
    annotations: ['dotted', 'clean'],
    motion: ['full', 'calm', 'off']
  };

  const PREFS_KEY = 'qi-ui-prefs-v1';
  const THEME_KEY = 'qi-ui-theme';
  const LARGE_KEY = 'qi-large-text';
  const root = document.documentElement;

  function loadState() {
    const next = {...DEFAULTS};
    try {
      const raw = JSON.parse(localStorage.getItem(PREFS_KEY) || 'null');
      if (raw && typeof raw === 'object') {
        for (const [k, allowed] of Object.entries(VALID)) {
          if (allowed.includes(raw[k])) next[k] = raw[k];
        }
      }
      const legacyTheme = localStorage.getItem(THEME_KEY);
      if (VALID.theme.includes(legacyTheme)) next.theme = legacyTheme;
      const legacyLarge = JSON.parse(localStorage.getItem(LARGE_KEY) || 'null');
      if (legacyLarge === true && (!raw || !raw.fontScale)) next.fontScale = 'large';
    } catch { /* Private mode or blocked storage */ }
    return next;
  }

  let state = loadState();

  function computeDpr() {
    const native = window.devicePixelRatio || 1;
    if (state.quality === 'ultra') return Math.max(1.75, Math.min(native * 1.25, 2.75));
    if (state.quality === 'high') return Math.max(1.35, Math.min(native, 2.0));
    if (state.quality === 'balanced') return Math.min(native, 1.35);
    return 1;
  }

  function applyAttributes(prevTheme = null, animateTheme = false) {
    const swap = () => {
      root.dataset.uiTheme = state.theme;
      root.dataset.uiQuality = state.quality;
      root.dataset.uiBg = state.bgIntensity;
      root.dataset.uiTexture = state.texture;
      root.dataset.uiDensity = state.density;
      root.dataset.uiFontScale = state.fontScale;
      root.dataset.uiFontStyle = state.fontStyle;
      root.dataset.uiContrast = state.contrast;
      root.dataset.uiAnnotations = state.annotations;
      root.dataset.uiMotion = state.motion;
      root.classList.toggle('reading-large', state.fontScale === 'large');
      root.classList.toggle('reading-comfort', state.fontScale === 'comfort');
      root.classList.toggle('reading-compact', state.fontScale === 'compact');
    };
    const systemCalm = window.matchMedia('(prefers-reduced-motion: reduce)').matches || state.motion !== 'full';
    if (animateTheme && !systemCalm && document.startViewTransition && prevTheme && prevTheme !== state.theme) {
      try { document.startViewTransition(swap); } catch { swap(); }
    } else {
      swap();
    }
    const themeMeta = THEMES.find(t => t.id === state.theme);
    if (themeMeta) {
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', themeMeta.colors[0]);
    }
    document.querySelectorAll('[data-text-size]').forEach(btn => {
      const isLarge = state.fontScale === 'large';
      btn.setAttribute('aria-pressed', String(isLarge));
      const label = btn.querySelector('[data-text-size-label]') || btn;
      label.textContent = isLarge ? '标准字号' : '大字阅读';
    });
    document.querySelectorAll('[data-concise-toggle]').forEach(btn => {
      const isConcise = state.density === 'concise';
      btn.setAttribute('aria-pressed', String(isConcise));
      const label = btn.querySelector('[data-concise-label]');
      if (label) label.textContent = isConcise ? '简洁模式：开' : '简洁速览';
    });
    document.querySelectorAll('[data-vivid-toggle]').forEach(btn => {
      const isVivid = state.bgIntensity === 'vivid';
      btn.setAttribute('aria-pressed', String(isVivid));
      const label = btn.querySelector('[data-vivid-label]');
      if (label) label.textContent = isVivid ? '全景意境：浓' : '全景意境';
    });
    document.querySelectorAll('[data-quick-theme]').forEach(btn => {
      btn.setAttribute('aria-pressed', String(state.theme === btn.dataset.quickTheme));
    });
  }

  function persistState() {
    let ok = true;
    try {
      localStorage.setItem(PREFS_KEY, JSON.stringify(state));
      localStorage.setItem(THEME_KEY, state.theme);
      localStorage.setItem(LARGE_KEY, JSON.stringify(state.fontScale === 'large'));
    } catch { ok = false; }
    return ok;
  }

  function emitChange(changedKeys = []) {
    const detail = {...state, dpr: computeDpr(), particleScale: state.quality === 'ultra' ? 1.25 : state.quality === 'high' ? 1 : state.quality === 'balanced' ? 0.6 : 0.25, changedKeys};
    if (changedKeys.includes('theme')) {
      document.dispatchEvent(new CustomEvent('ui-theme-change', {detail: {id: state.theme}}));
    }
    document.dispatchEvent(new CustomEvent('ui-settings-change', {detail}));
  }

  function update(patch, {persist = true, animate = true} = {}) {
    const prevTheme = state.theme;
    const changed = [];
    for (const [k, v] of Object.entries(patch || {})) {
      if (VALID[k]?.includes(v) && state[k] !== v) {
        state[k] = v;
        changed.push(k);
      }
    }
    applyAttributes(prevTheme, animate && changed.includes('theme'));
    const saved = persist ? persistState() : true;
    if (changed.length) emitChange(changed);
    return {changed, saved};
  }

  applyAttributes();

  window.QI_UI_SETTINGS = Object.freeze({
    get: () => ({...state, dpr: computeDpr(), particleScale: state.quality === 'ultra' ? 1.25 : state.quality === 'high' ? 1 : state.quality === 'balanced' ? 0.6 : 0.25}),
    set: (patch, opts) => update(patch, opts),
    reset: () => update({...DEFAULTS}),
    themes: THEMES,
    qualities: QUALITY_TIERS
  });

  function qualitySummaryText() {
    const q = QUALITY_TIERS.find(item => item.id === state.quality) || QUALITY_TIERS[1];
    const t = THEMES.find(item => item.id === state.theme) || THEMES[0];
    const dpr = computeDpr().toFixed(2).replace(/\.00$/, '.0').replace(/(\.\d)0$/, '$1');
    const densityMap = {concise:'凝练速览', standard:'均衡展陈', immersive:'沉浸书卷'};
    return `${t.name} · ${q.name}（${dpr}× 渲染） · ${densityMap[state.density]}`;
  }

  function segGroup(name, legend, options) {
    return `<fieldset class="ui-seg-field">
      <legend>${legend}</legend>
      <div class="ui-seg-row" role="radiogroup" aria-label="${legend}">
        ${options.map(([val, label, hint]) => `
          <label class="ui-seg-item">
            <input type="radio" name="qi-pref-${name}" data-pref-key="${name}" value="${val}">
            <span><strong>${label}</strong>${hint ? `<small>${hint}</small>` : ''}</span>
          </label>`).join('')}
      </div>
    </fieldset>`;
  }

  function renderThemeCard(theme) {
    return `<label class="ui-theme-choice">
      <input type="radio" name="qi-ui-theme" data-pref-key="theme" value="${theme.id}">
      <span class="ui-theme-preview" data-theme-preview="${theme.id}" aria-hidden="true">
        <span class="ui-theme-swatches">${theme.colors.map(color => `<i style="background:${color}"></i>`).join('')}</span>
      </span>
      <span class="ui-theme-copy">
        <strong>${theme.name}</strong>
        <small>${theme.description}</small>
      </span>
      <span class="ui-theme-selected" aria-hidden="true">✓</span>
    </label>`;
  }

  function mount() {
    applyAttributes();

    const panel = document.createElement('dialog');
    panel.id = 'ui-settings';
    panel.className = 'ui-settings-dialog';
    panel.setAttribute('aria-labelledby', 'ui-settings-title');

    const allThemeCards = THEMES.map(renderThemeCard).join('');

    panel.innerHTML = `
      <div class="ui-settings-topbar">
        <div class="ui-settings-heading">
          <div>
            <p class="ui-settings-kicker">展陈视觉 · 画质引擎 · 阅读偏好</p>
            <h2 id="ui-settings-title">界面与画质设置</h2>
          </div>
          <button type="button" class="ui-settings-close" aria-label="关闭界面设置">×</button>
        </div>
        <p class="ui-settings-live-badge" data-ui-summary></p>
        <div class="ui-settings-tabs" role="tablist" aria-label="设置分类">
          <button type="button" role="tab" data-ui-tab="themes" aria-selected="true" class="is-active">主题画卷</button>
          <button type="button" role="tab" data-ui-tab="quality" aria-selected="false">画质与流畅</button>
          <button type="button" role="tab" data-ui-tab="reading" aria-selected="false">排版与简洁度</button>
          <button type="button" role="tab" data-ui-tab="presets" aria-selected="false">一键预设</button>
        </div>
      </div>

      <div class="ui-settings-body">
        <section class="ui-tab-pane" data-ui-pane="themes" role="tabpanel">
          <p class="ui-pane-lead">切换主题会同时换背景和界面配色。主站、北齐人物子站、讲解石与《越过宫门》共用你的选择。</p>
          <fieldset class="ui-theme-options">
            <legend>选择主题（共 9 款）</legend>
            <div class="ui-theme-grid">${allThemeCards}</div>
          </fieldset>
          <div class="ui-inline-controls">
            ${segGroup('bgIntensity', '背景画卷显色浓度', [
              ['subtle', '清雅留白', '弱化底图更护眼'],
              ['normal', '标准展陈', '画卷与纸色平衡'],
              ['vivid', '浓墨重彩', '突显山水与宫阙细节']
            ])}
            ${segGroup('texture', '宣纸纤维与装裱肌理', [
              ['on', '开启纸纹', '保留矿物宣纸质感'],
              ['off', '纯净平滑', '无纹理纯色净面']
            ])}
          </div>
        </section>

        <section class="ui-tab-pane" data-ui-pane="quality" role="tabpanel" hidden>
          <p class="ui-pane-lead">调节全站背景画卷精度、矢量插画抗锯齿、光影层次以及《越过宫门》画布超采样倍率。</p>
          <fieldset class="ui-quality-options">
            <legend>画质高度与渲染档位</legend>
            <div class="ui-quality-grid">
              ${QUALITY_TIERS.map(q => `
                <label class="ui-quality-card">
                  <input type="radio" name="qi-pref-quality" data-pref-key="quality" value="${q.id}">
                  <span class="ui-quality-head">
                    <strong>${q.name}</strong>
                    <em>${q.tag}</em>
                  </span>
                  <small>${q.desc}</small>
                </label>`).join('')}
            </div>
          </fieldset>
          ${segGroup('motion', '界面动效与视差响应', [
            ['full', '灵动展陈', '画卷微倾、转场与揭示'],
            ['calm', '克制微动', '仅保留基础柔和过渡'],
            ['off', '静态阅读', '关闭界面装饰性动画']
          ])}
        </section>

        <section class="ui-tab-pane" data-ui-pane="reading" role="tabpanel" hidden>
          <p class="ui-pane-lead">自定义信息呈现密度、正文字号与书刻字体，让长文与史料对照更轻松。</p>
          ${segGroup('density', '浏览简洁度（信息密度）', [
            ['concise', '凝练速览', '收起次要批注，紧凑清爽'],
            ['standard', '均衡展陈', '标准章节节奏与留白'],
            ['immersive', '沉浸书卷', '宽舒行距，专注正文精读']
          ])}
          ${segGroup('fontScale', '全站字号大小', [
            ['compact', '紧凑 94%', '同屏容纳更多内容'],
            ['normal', '标准 100%', '默认均衡字号'],
            ['comfort', '舒适 108%', '长文阅读更省力'],
            ['large', '大字 118%', '高可读放大版']
          ])}
          ${segGroup('fontStyle', '正文字体气质', [
            ['editorial', '人文混排', '宋题黑文，层次分明'],
            ['classic', '宋刻书卷', '全站典雅衬线古籍感'],
            ['modern', '现代清晰', '全站利落无衬线体']
          ])}
          <div class="ui-inline-controls">
            ${segGroup('contrast', '文字与边框对比度', [
              ['natural', '温润纸墨', '柔和低眩光'],
              ['high', '锐利增强', '加深墨色与栏线']
            ])}
            ${segGroup('annotations', '正文词条与人物标线', [
              ['dotted', '显示标线', '虚线提示可点按释义'],
              ['clean', '洁净正文', '隐藏下划线仍可点查']
            ])}
          </div>
        </section>

        <section class="ui-tab-pane" data-ui-pane="presets" role="tabpanel" hidden>
          <p class="ui-pane-lead">一键切换针对不同场景调校好的组合方案，之后仍可单独微调任意选项。</p>
          <div class="ui-preset-grid">
            ${PRESETS.map(p => `
              <button type="button" class="ui-preset-card" data-ui-preset="${p.id}">
                <span class="ui-preset-icon" aria-hidden="true">${p.icon}</span>
                <span>
                  <strong>${p.name}</strong>
                  <small>${p.desc}</small>
                </span>
              </button>`).join('')}
          </div>
          <div class="ui-Quick-tips">
            <h3>快捷操作提示</h3>
            <ul>
              <li>按 <kbd>/</kbd> 快速聚焦史料搜索框；详情弹窗内按 <kbd>[</kbd> <kbd>]</kbd> 切换上下条材料。</li>
              <li>电脑端可拖动左侧边栏右缘调整宽度，双击分隔线恢复默认宽度。</li>
              <li>所有偏好自动保存在当前浏览器本地，跨页面即时同步。</li>
            </ul>
          </div>
        </section>
      </div>

      <div class="ui-settings-footer">
        <p class="ui-settings-status" role="status" aria-live="polite">设置自动保存在当前浏览器。</p>
        <div class="ui-settings-actions">
          <button type="button" data-ui-reset>恢复全部默认</button>
          <button type="button" data-ui-done>完成</button>
        </div>
      </div>`;

    document.body.append(panel);

    let opener = null;
    const statusEl = panel.querySelector('.ui-settings-status');
    const summaryEl = panel.querySelector('[data-ui-summary]');

    function switchTab(tabId) {
      panel.querySelectorAll('[data-ui-tab]').forEach(btn => {
        const active = btn.dataset.uiTab === tabId;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-selected', String(active));
      });
      panel.querySelectorAll('[data-ui-pane]').forEach(pane => {
        pane.hidden = pane.dataset.uiPane !== tabId;
      });
    }

    function syncControls() {
      panel.querySelectorAll('[data-pref-key]').forEach(input => {
        const key = input.dataset.prefKey;
        input.checked = state[key] === input.value;
      });
      summaryEl.textContent = qualitySummaryText();
    }

    function notifyOpen(open) {
      root.classList.toggle('ui-settings-open', open);
      document.dispatchEvent(new CustomEvent('ui-settings-toggle', {detail: {open}}));
    }

    function openDialog(trigger, initialTab = null) {
      opener = trigger || document.activeElement;
      if (initialTab) switchTab(initialTab);
      syncControls();
      if (!panel.open) {
        panel.showModal();
        notifyOpen(true);
      }
      const focusTarget = panel.querySelector('.ui-tab-pane:not([hidden]) input:checked') || panel.querySelector('.ui-settings-tabs .is-active');
      focusTarget?.focus({preventScroll: true});
    }

    document.addEventListener('click', event => {
      const trigger = event.target.closest?.('[data-ui-settings]');
      if (trigger) {
        event.preventDefault();
        openDialog(trigger, trigger.dataset.uiSettingsTab || null);
        return;
      }
      const conciseBtn = event.target.closest?.('[data-concise-toggle]');
      if (conciseBtn) {
        event.preventDefault();
        const nextDensity = state.density === 'concise' ? 'standard' : 'concise';
        update({density: nextDensity});
        syncControls();
        return;
      }
      const vividBtn = event.target.closest?.('[data-vivid-toggle]');
      if (vividBtn) {
        event.preventDefault();
        const nextBg = state.bgIntensity === 'vivid' ? 'normal' : 'vivid';
        const patch = {bgIntensity: nextBg};
        if (nextBg === 'vivid' && state.quality === 'saver') patch.quality = 'high';
        if (nextBg === 'vivid' && state.motion === 'off') patch.motion = 'full';
        update(patch);
        syncControls();
        return;
      }
      const textBtn = event.target.closest?.('[data-text-size]');
      if (textBtn) {
        // Keep two-way sync with app.js large-text toggle
        requestAnimationFrame(() => {
          const isLarge = root.classList.contains('reading-large');
          const targetScale = isLarge ? 'large' : 'normal';
          if (state.fontScale !== targetScale) {
            state.fontScale = targetScale;
            root.dataset.uiFontScale = targetScale;
            persistState();
            syncControls();
            emitChange(['fontScale']);
          }
        });
      }
    });

    document.querySelectorAll('[data-ui-settings]').forEach(button => {
      button.setAttribute('aria-haspopup', 'dialog');
    });

    panel.querySelector('.ui-settings-tabs').addEventListener('click', event => {
      const tab = event.target.closest('[data-ui-tab]');
      if (tab) switchTab(tab.dataset.uiTab);
    });

    panel.querySelector('.ui-settings-tabs').addEventListener('keydown', event => {
      if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return;
      const tabs = [...panel.querySelectorAll('[data-ui-tab]')];
      const idx = tabs.findIndex(t => t.classList.contains('is-active'));
      if (idx < 0) return;
      event.preventDefault();
      const next = tabs[(idx + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
      switchTab(next.dataset.uiTab);
      next.focus();
    });

    panel.addEventListener('change', event => {
      const input = event.target;
      if (!(input instanceof HTMLInputElement) || !input.dataset.prefKey) return;
      const {saved} = update({[input.dataset.prefKey]: input.value});
      syncControls();
      statusEl.textContent = saved
        ? `已应用：${qualitySummaryText()}`
        : '已应用当前窗口（浏览器限制了本地存储，刷新后恢复默认）。';
    });

    panel.addEventListener('click', event => {
      const presetBtn = event.target.closest('[data-ui-preset]');
      if (presetBtn) {
        const preset = PRESETS.find(item => item.id === presetBtn.dataset.uiPreset);
        if (!preset) return;
        const {saved} = update(preset.patch);
        syncControls();
        statusEl.textContent = `已切换至「${preset.name}」预设${saved ? '并保存' : ''}。`;
        return;
      }
      if (event.target === panel) {
        const r = panel.getBoundingClientRect();
        if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) {
          panel.close();
        }
      }
    });

    panel.querySelector('.ui-settings-close').addEventListener('click', () => panel.close());
    panel.querySelector('[data-ui-done]').addEventListener('click', () => panel.close());
    panel.querySelector('[data-ui-reset]').addEventListener('click', () => {
      const {saved} = update({...DEFAULTS});
      syncControls();
      statusEl.textContent = saved ? '已恢复全部默认展陈与画质设置。' : '已恢复默认设置。';
    });

    panel.addEventListener('close', () => {
      notifyOpen(false);
      if (opener?.isConnected) opener.focus({preventScroll: true});
    });

    document.addEventListener('keydown', event => {
      if (panel.open) event.stopPropagation();
    }, true);

    window.addEventListener('storage', event => {
      if (![null, PREFS_KEY, THEME_KEY, LARGE_KEY].includes(event.key)) return;
      try { if (event.storageArea !== localStorage) return; } catch { return; }
      const prevTheme = state.theme;
      state = loadState();
      applyAttributes(prevTheme, false);
      syncControls();
      emitChange(Object.keys(VALID));
    });

    syncControls();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', mount, {once: true});
  } else {
    mount();
  }
})();
