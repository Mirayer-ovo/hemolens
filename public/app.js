/*
 * HemoLens browser UI
 * All CBC values stay in this page. Nothing is uploaded or persisted.
 */
(function initHemoLensUI() {
  'use strict';

  const ENGINE = window.HemoEngine;
  if (!ENGINE) {
    console.error('HemoLens engine failed to load.');
    return;
  }

  const THEME_KEY = 'hemolens-theme';
  const BASE_TITLE = document.title;
  const OPTIONAL_FIELDS = [
    'rbc', 'rdw', 'mch', 'wbc', 'plt', 'ferritin', 'tsat', 'crp', 'creatinine',
    'b12', 'folate', 'reticulocyte', 'bilirubin', 'ldh', 'haptoglobin'
  ];
  const CORE_FIELDS = ['age', 'hb', 'mcv'];
  const LAB_PANEL_FIELDS = [
    'mch', 'wbc', 'plt', 'ferritin', 'tsat', 'crp', 'creatinine',
    'b12', 'folate', 'reticulocyte', 'bilirubin', 'ldh', 'haptoglobin'
  ];
  const PRIORITY_META = {
    high: { label: '优先讨论', hint: '通常是帮助区分方向的关键证据' },
    medium: { label: '结合情况评估', hint: '由医生根据症状、年龄和初步检查决定' },
    consider: { label: '随访时询问', hint: '用于确认趋势或补充长期信息' }
  };
  const CONDITION_ICONS = {
    ida: 'droplets',
    acd: 'activity',
    megaloblastic: 'sun',
    hemolytic: 'sparkles',
    thalassemia: 'git-branch',
    other: 'stethoscope'
  };

  const state = {
    currentResult: null,
    activeTab: 'overview',
    hbUnit: 'g/L',
    clearTimer: null,
    exampleTimer: null,
    charts: new Map(),
    demoOpen: false,
    exampleId: null,
    printPlaceholderActive: false
  };

  const dom = {};

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  function boot() {
    cacheDom();
    if (!dom.form) return;
    setFooterYear();
    setupTheme();
    setupPageNav();
    setupForm();
    setupDemoMenu();
    setupToolbar();
    setupResultInteractions();
    setupKeyboard();
    dom.hbLive.setAttribute('aria-live', 'polite');
    dom.footerYear.textContent = String(new Date().getFullYear());
    updateSexUI();
    updateCounts();
    updateHbLive();
    refreshIcons();
  }

  function cacheDom() {
    dom.form = document.getElementById('analysis-form');
    dom.homeView = document.getElementById('home-view');
    dom.resultView = document.getElementById('result-view');
    dom.resultMain = document.getElementById('result-main');
    dom.printRoot = document.getElementById('print-root');
    dom.formError = document.getElementById('form-error');
    dom.analyzeButton = document.getElementById('analyze-button');
    dom.hb = document.getElementById('hb');
    dom.hbUnitLabel = document.getElementById('hb-unit-label');
    dom.hbLive = document.getElementById('hb-live');
    dom.hbLiveText = document.getElementById('hb-live-text');
    dom.pregnancyRow = document.getElementById('pregnancy-row');
    dom.pregnant = document.getElementById('pregnant');
    dom.optionalCount = document.getElementById('optional-count');
    dom.cluesCount = document.getElementById('clues-count');
    dom.labsPanel = document.getElementById('labs-panel');
    dom.cluesPanel = document.getElementById('clues-panel');
    dom.demoMenu = document.getElementById('demo-menu');
    dom.demoTrigger = document.querySelector('[data-example-menu]');
    dom.themeToggle = document.getElementById('theme-toggle');
    dom.toastStack = document.getElementById('toast-stack');
    dom.footerYear = document.getElementById('footer-year');
    dom.editButton = document.getElementById('edit-assessment');
    dom.clearButton = document.getElementById('clear-result');
    dom.copyButton = document.getElementById('copy-summary');
    dom.exportButton = document.getElementById('export-json');
    dom.printButton = document.getElementById('print-summary');
    dom.tool = document.getElementById('tool');
    dom.hbUnitButtons = Array.from(document.querySelectorAll('[data-hb-unit]'));
  }

  /* ---------------------------------------------------------------------- */
  /* Utilities                                                              */
  /* ---------------------------------------------------------------------- */

  function esc(value) {
    return String(value == null ? '' : value).replace(/[&<>"']/g, character => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#039;'
    }[character]));
  }

  function formatNumber(value) {
    if (value == null || value === '' || !Number.isFinite(Number(value))) return '—';
    const number = Number(value);
    if (Number.isInteger(number)) return String(number);
    return String(Number(number.toFixed(2)));
  }

  function formatTime(iso) {
    const date = iso ? new Date(iso) : new Date();
    if (Number.isNaN(date.getTime())) return '本地生成';
    try {
      return date.toLocaleString('zh-CN', {
        year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', hour12: false
      }).replace(/\//g, '.');
    } catch {
      return date.toISOString().slice(0, 16).replace('T', ' ');
    }
  }

  function sexLabel(sex) {
    return sex === 'male' ? '男性' : sex === 'female' ? '女性' : '未填写';
  }

  function statusLabel(status) {
    return { low: '偏低', high: '偏高', normal: '正常', unknown: '未填' }[status] || '未填';
  }

  function severityClass(tone) {
    return ['critical', 'warning', 'caution', 'normal', 'info'].includes(tone) ? tone : 'info';
  }

  function confidenceIcon(level) {
    return level === 'high' ? 'badge-check' : level === 'insufficient' ? 'circle-help' : 'info';
  }

  function priorityMeta(priority) {
    return PRIORITY_META[priority] || PRIORITY_META.consider;
  }

  function prefersReducedMotion() {
    return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function refreshIcons(root) {
    if (!window.lucide || typeof window.lucide.createIcons !== 'function') return;
    try {
      window.lucide.createIcons({
        root: root || document,
        attrs: { 'stroke-width': 1.75, 'aria-hidden': 'true' }
      });
    } catch {
      try { window.lucide.createIcons(); } catch { /* Icons are decorative. */ }
    }
  }

  function cssToken(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  function toast(message, tone = 'info') {
    while (dom.toastStack.children.length >= 2) {
      dom.toastStack.firstElementChild.remove();
    }
    const node = document.createElement('div');
    node.className = `toast${tone === 'error' ? ' error' : ''}`;
    node.innerHTML = `<i data-lucide="${tone === 'error' ? 'alert-circle' : 'badge-check'}" aria-hidden="true"></i><span>${esc(message)}</span>`;
    dom.toastStack.appendChild(node);
    refreshIcons(node);
    window.setTimeout(() => {
      node.classList.add('is-leaving');
      window.setTimeout(() => node.remove(), 220);
    }, 3400);
  }

  function setFooterYear() {
    if (dom.footerYear) dom.footerYear.textContent = String(new Date().getFullYear());
  }

  function readStoredTheme() {
    try {
      const value = localStorage.getItem(THEME_KEY);
      return value === 'light' || value === 'dark' ? value : null;
    } catch {
      return null;
    }
  }

  function saveTheme(theme) {
    try { localStorage.setItem(THEME_KEY, theme); } catch { /* Theme is optional. */ }
  }

  /* ---------------------------------------------------------------------- */
  /* Theme                                                                  */
  /* ---------------------------------------------------------------------- */

  /* ---------------------------------------------------------------------- */
  /* Page navigation（分页：分诊工具 / 四种方向 / 安全边界 / 推理方法）        */
  /* ---------------------------------------------------------------------- */

  const PAGE_NAMES = ['tool', 'patterns', 'safety', 'method'];
  const PAGE_TITLES = {
    tool: '分诊工具',
    patterns: '四种方向',
    safety: '安全边界',
    method: '推理方法'
  };

  function normalizePage(raw) {
    const name = String(raw || '').replace(/^#\/?/, '').trim();
    return PAGE_NAMES.includes(name) ? name : 'tool';
  }

  function showHomePage(name, options = {}) {
    const target = normalizePage(name);

    if (dom.resultView && !dom.resultView.hidden) {
      disposeCharts();
      state.currentResult = null;
      dom.resultView.hidden = true;
      dom.homeView.hidden = false;
      dom.printRoot.innerHTML = '';
      document.body.classList.remove('result-mode');
    }

    document.body.dataset.page = target;

    document.querySelectorAll('a[href^="#/"]').forEach(link => {
      const active = normalizePage(link.getAttribute('href')) === target;
      link.classList.toggle('is-active', active);
      if (link.closest('.main-nav')) {
        if (active) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    });

    document.title = target === 'tool' ? BASE_TITLE : `${PAGE_TITLES[target]} · HemoLens`;

    if (options.scroll !== false) {
      window.scrollTo({ top: 0, behavior: prefersReducedMotion() ? 'auto' : 'smooth' });
    }
    if (options.updateHash !== false) {
      const hash = `#/${target}`;
      if (window.location.hash !== hash) window.history.replaceState(null, '', hash);
    }
  }

  function setupPageNav() {
    showHomePage(window.location.hash, { scroll: false, updateHash: false });

    document.addEventListener('click', event => {
      const link = event.target.closest('a[href^="#/"]');
      if (!link) return;
      event.preventDefault();
      showHomePage(link.getAttribute('href'));
    });

    window.addEventListener('hashchange', () => {
      showHomePage(window.location.hash, { updateHash: false });
    });
  }

  function setupTheme() {
    const stored = readStoredTheme();
    const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
    applyTheme(current, { persist: false, charts: false });
    updateThemeMeta(current);

    if (dom.themeToggle) {
      dom.themeToggle.addEventListener('click', () => {
        const active = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
        applyTheme(active === 'dark' ? 'light' : 'dark', { persist: true, charts: true });
      });
    }

    if (window.matchMedia) {
      const media = window.matchMedia('(prefers-color-scheme: dark)');
      const onChange = event => {
        if (readStoredTheme()) return;
        applyTheme(event.matches ? 'dark' : 'light', { persist: false, charts: true });
      };
      if (typeof media.addEventListener === 'function') media.addEventListener('change', onChange);
      else if (typeof media.addListener === 'function') media.addListener(onChange);
    }

    // Avoid an unused variable warning while retaining the stored value intent.
    void stored;
  }

  function applyTheme(theme, options = {}) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.dataset.theme = next;
    updateThemeMeta(next);
    updateThemeButton(next);
    if (options.persist) saveTheme(next);
    if (options.charts && state.currentResult) {
      disposeCharts();
      window.requestAnimationFrame(() => ensureChartsForTab(state.activeTab));
    }
  }

  function updateThemeMeta(theme) {
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', theme === 'dark' ? '#151011' : '#f7f2ec');
  }

  function updateThemeButton(theme) {
    if (!dom.themeToggle) return;
    const dark = theme === 'dark';
    dom.themeToggle.innerHTML = `<i data-lucide="${dark ? 'sun' : 'moon'}" aria-hidden="true"></i>`;
    dom.themeToggle.setAttribute('aria-label', dark ? '切换到浅色主题' : '切换到深色主题');
    dom.themeToggle.setAttribute('title', dark ? '切换到浅色主题' : '切换到深色主题');
    dom.themeToggle.setAttribute('aria-pressed', dark ? 'true' : 'false');
    refreshIcons(dom.themeToggle);
  }

  /* ---------------------------------------------------------------------- */
  /* Form                                                                   */
  /* ---------------------------------------------------------------------- */

  function setupForm() {
    dom.form.addEventListener('submit', handleSubmit);
    dom.form.addEventListener('input', event => {
      if (state.exampleId) state.exampleId = null;
      updateCounts();
      updateHbLive();
      if (event.target && event.target.id) clearFieldError(event.target.id);
    });
    dom.form.addEventListener('change', event => {
      if (state.exampleId) state.exampleId = null;
      updateCounts();
      updateHbLive();
      if (event.target && event.target.name === 'sex') {
        updateSexUI();
        clearFieldError('sex');
      }
      if (event.target && event.target.id === 'pregnant') clearFieldError('pregnant');
    });

    document.querySelectorAll('[data-hb-unit]').forEach(button => {
      button.addEventListener('click', () => setHbUnit(button.dataset.hbUnit, { convert: true }));
    });

    Array.from(dom.form.querySelectorAll('input[name="sex"]')).forEach(input => {
      input.addEventListener('change', () => {
        updateSexUI();
        updateHbLive();
      });
    });

    dom.pregnant.addEventListener('change', updateHbLive);
    updateUnitButtons();
  }

  function checkedSex() {
    const selected = dom.form.querySelector('input[name="sex"]:checked');
    return selected ? selected.value : null;
  }

  function isPregnantActive() {
    return checkedSex() === 'female' && !dom.pregnancyRow.hidden && dom.pregnant.checked;
  }

  function updateSexUI() {
    const sex = checkedSex();
    const female = sex === 'female';
    dom.pregnancyRow.hidden = !female;
    if (!female) dom.pregnant.checked = false;
    updateHbLive();
  }

  function setHbUnit(unit, options = {}) {
    const next = unit === 'g/dL' ? 'g/dL' : 'g/L';
    if (next === state.hbUnit) {
      updateUnitButtons();
      return;
    }
    const previousValue = parseFloat(String(dom.hb.value).replace(',', '.'));
    state.hbUnit = next;

    if (options.convert && Number.isFinite(previousValue)) {
      const converted = next === 'g/dL' ? previousValue / 10 : previousValue * 10;
      dom.hb.value = String(Number(converted.toFixed(1)));
    }
    dom.hbUnitLabel.textContent = next;
    dom.hb.min = next === 'g/dL' ? '1' : '10';
    dom.hb.max = next === 'g/dL' ? '30' : '300';
    dom.hb.placeholder = next === 'g/dL' ? '例如 9.2' : '例如 92';
    updateUnitButtons();
    clearFieldError('hb');
    updateHbLive();
  }

  function updateUnitButtons() {
    dom.hbUnitButtons.forEach(button => {
      const active = button.dataset.hbUnit === state.hbUnit;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    if (dom.hbUnitLabel) dom.hbUnitLabel.textContent = state.hbUnit;
  }

  function currentThreshold() {
    const sex = checkedSex();
    if (!sex) return null;
    if (isPregnantActive()) return 110;
    return sex === 'male' ? 130 : 120;
  }

  function updateHbLive() {
    if (!dom.hbLive || !dom.hbLiveText) return;
    const raw = parseFloat(String(dom.hb.value).replace(',', '.'));
    const unit = state.hbUnit;
    const sex = checkedSex();
    const threshold = currentThreshold();
    dom.hbLive.classList.remove('is-low', 'is-normal');

    if (!Number.isFinite(raw) || raw <= 0) {
      dom.hbLiveText.textContent = '填写血红蛋白后，显示与成人阈值的对比';
      return;
    }
    const hbGl = unit === 'g/dL' ? raw * 10 : raw;
    if (!Number.isFinite(hbGl) || hbGl <= 0 || hbGl > 400) {
      dom.hbLiveText.textContent = '请检查血红蛋白数值和单位';
      return;
    }
    if (!sex || !threshold) {
      dom.hbLiveText.textContent = `已换算为 ${formatNumber(Number(hbGl.toFixed(1)))} g/L；请选择生理性别以匹配阈值`;
      return;
    }
    const thresholdLabel = isPregnantActive()
      ? '妊娠期成人女性阈值'
      : sex === 'male' ? '成年男性阈值' : '非妊娠成年女性阈值';
    const conversion = unit === 'g/dL' ? `${formatNumber(raw)} g/dL = ${formatNumber(Number(hbGl.toFixed(1)))} g/L · ` : '';
    if (hbGl < threshold) {
      dom.hbLive.classList.add('is-low');
      dom.hbLiveText.textContent = `${conversion}低于${thresholdLabel} ${threshold} g/L`;
    } else {
      dom.hbLive.classList.add('is-normal');
      dom.hbLiveText.textContent = `${conversion}达到${thresholdLabel} ${threshold} g/L`;
    }
  }

  function updateCounts() {
    if (!dom.form) return;
    const filledOptional = OPTIONAL_FIELDS.filter(id => {
      const input = document.getElementById(id);
      return input && String(input.value).trim() !== '';
    }).length;
    const selectedClues = Array.from(dom.form.querySelectorAll('input[name="symptoms"]:checked, input[name="histories"]:checked')).length;
    if (dom.optionalCount) dom.optionalCount.textContent = `${filledOptional} 项已填`;
    if (dom.cluesCount) dom.cluesCount.textContent = `${selectedClues} 项已选`;
  }

  function collectFormData() {
    const get = name => {
      const input = dom.form.elements.namedItem(name);
      return input ? input.value : '';
    };
    const data = {
      sex: checkedSex(),
      age: get('age'),
      pregnant: isPregnantActive(),
      hb: get('hb'),
      hbUnit: state.hbUnit,
      mcv: get('mcv'),
      symptoms: Array.from(dom.form.querySelectorAll('input[name="symptoms"]:checked')).map(input => input.value),
      histories: Array.from(dom.form.querySelectorAll('input[name="histories"]:checked')).map(input => input.value)
    };
    OPTIONAL_FIELDS.forEach(id => { data[id] = get(id); });
    return data;
  }

  function handleSubmit(event) {
    event.preventDefault();
    clearAllErrors();
    cancelClearConfirmation();
    const payload = collectFormData();
    const validation = ENGINE.validate(payload);
    if (!validation.ok) {
      showValidationErrors(validation.fields, validation.message);
      return;
    }

    setAnalyzing(true);
    // Yield one frame so the button's pressed/loading state can paint, then
    // run the deterministic local engine. No network request is involved.
    window.setTimeout(() => {
      try {
        const result = ENGINE.analyze(payload);
        presentResult(result);
        setAnalyzing(false);
      } catch (error) {
        setAnalyzing(false);
        if (error instanceof ENGINE.ValidationError) {
          showValidationErrors(error.fields || {}, error.message);
        } else {
          console.error('HemoLens analysis failed:', error && error.message ? error.message : error);
          showFormError('分析时出现问题，请刷新页面后重试。你的输入没有上传。');
        }
      }
    }, 90);
  }

  function setAnalyzing(active) {
    if (!dom.analyzeButton) return;
    dom.analyzeButton.classList.toggle('is-loading', active);
    dom.analyzeButton.disabled = active;
    dom.analyzeButton.setAttribute('aria-busy', active ? 'true' : 'false');
  }

  function clearAllErrors() {
    if (dom.formError) {
      dom.formError.hidden = true;
      const text = dom.formError.querySelector('span');
      if (text) text.textContent = '';
    }
    dom.form.querySelectorAll('.field-error').forEach(node => { node.textContent = ''; });
    dom.form.querySelectorAll('[aria-invalid="true"]').forEach(node => node.removeAttribute('aria-invalid'));
  }

  function showFormError(message) {
    if (!dom.formError) return;
    dom.formError.hidden = false;
    const text = dom.formError.querySelector('span');
    if (text) text.textContent = message;
  }

  function showValidationErrors(fields, message) {
    clearAllErrors();
    const names = Object.keys(fields || {});
    if (!names.length) {
      showFormError(message || '部分输入需要修正，请检查后重试。');
      return;
    }

    const hasLabError = names.some(name => LAB_PANEL_FIELDS.includes(name));
    if (hasLabError && dom.labsPanel) dom.labsPanel.open = true;

    for (const name of names) {
      const errorSlot = dom.form.querySelector(`[data-error-for="${name}"]`);
      if (errorSlot) errorSlot.textContent = fields[name];
      let target = null;
      if (name === 'sex') target = dom.form.querySelector('input[name="sex"]');
      else if (name === 'pregnant') target = dom.pregnant;
      else target = document.getElementById(name);
      if (target) target.setAttribute('aria-invalid', 'true');
    }

    showFormError('部分输入需要修正，请检查下方标红的字段。');
    const first = names[0];
    let target = null;
    if (first === 'sex') target = dom.form.querySelector('input[name="sex"]');
    else if (first === 'pregnant') target = dom.pregnant;
    else target = document.getElementById(first);
    if (target) {
      target.focus({ preventScroll: true });
      const scrollTarget = target.closest('.lab-field, .field-group, .hb-hero-field, .pregnancy-toggle') || target;
      scrollTarget.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'center' });
    }
  }

  function clearFieldError(name) {
    if (!name) return;
    const slot = dom.form.querySelector(`[data-error-for="${name}"]`);
    if (slot) slot.textContent = '';
    if (name === 'sex') {
      dom.form.querySelectorAll('input[name="sex"]').forEach(node => node.removeAttribute('aria-invalid'));
      return;
    }
    const target = document.getElementById(name);
    if (target) target.removeAttribute('aria-invalid');
  }

  /* ---------------------------------------------------------------------- */
  /* Teaching examples                                                      */
  /* ---------------------------------------------------------------------- */

  function setupDemoMenu() {
    document.querySelectorAll('[data-example]').forEach(button => {
      button.addEventListener('click', () => {
        closeDemoMenu();
        loadExample(button.dataset.example, { run: true });
      });
    });

    if (dom.demoTrigger) {
      dom.demoTrigger.addEventListener('click', event => {
        event.stopPropagation();
        toggleDemoMenu();
      });
    }

    document.addEventListener('click', event => {
      if (!state.demoOpen) return;
      if (dom.demoMenu.contains(event.target) || (dom.demoTrigger && dom.demoTrigger.contains(event.target))) return;
      closeDemoMenu();
    });
  }

  function toggleDemoMenu(force) {
    if (!dom.demoMenu || !dom.demoTrigger) return;
    const open = typeof force === 'boolean' ? force : !state.demoOpen;
    state.demoOpen = open;
    dom.demoMenu.hidden = !open;
    dom.demoTrigger.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (open) {
      window.requestAnimationFrame(() => {
        dom.demoMenu.scrollIntoView({
          block: 'nearest',
          inline: 'nearest',
          behavior: prefersReducedMotion() ? 'auto' : 'smooth'
        });
        const first = dom.demoMenu.querySelector('button');
        if (first) first.focus({ preventScroll: true });
      });
    }
  }

  function closeDemoMenu(restoreFocus = false) {
    if (!dom.demoMenu || !dom.demoTrigger) return;
    const wasOpen = state.demoOpen;
    state.demoOpen = false;
    dom.demoMenu.hidden = true;
    dom.demoTrigger.setAttribute('aria-expanded', 'false');
    if (wasOpen && restoreFocus) dom.demoTrigger.focus();
  }

  function loadExample(id, options = {}) {
    const example = ENGINE.EXAMPLES.find(item => item.id === id);
    if (!example) return;
    clearAllErrors();
    cancelClearConfirmation();
    dom.form.reset();
    setHbUnit('g/L', { convert: false });
    state.hbUnit = 'g/L';
    updateUnitButtons();

    const data = example.data;
    CORE_FIELDS.concat(OPTIONAL_FIELDS).forEach(field => {
      const input = document.getElementById(field);
      if (!input) return;
      const value = data[field];
      input.value = value == null || value === '' ? '' : String(value);
    });

    const sexInput = dom.form.querySelector(`input[name="sex"][value="${data.sex}"]`);
    if (sexInput) sexInput.checked = true;
    dom.pregnant.checked = Boolean(data.pregnant);
    updateSexUI();

    dom.form.querySelectorAll('input[name="symptoms"]').forEach(input => {
      input.checked = Array.isArray(data.symptoms) && data.symptoms.includes(input.value);
    });
    dom.form.querySelectorAll('input[name="histories"]').forEach(input => {
      input.checked = Array.isArray(data.histories) && data.histories.includes(input.value);
    });

    const hasLabs = OPTIONAL_FIELDS.some(field => data[field] != null && data[field] !== '');
    const hasClues = (data.symptoms || []).length > 0 || (data.histories || []).length > 0;
    if (dom.labsPanel) dom.labsPanel.open = hasLabs;
    if (dom.cluesPanel) dom.cluesPanel.open = hasClues;

    updateCounts();
    updateHbLive();
    document.body.classList.remove('result-mode');
    dom.resultView.hidden = true;
    dom.homeView.hidden = false;
    document.title = BASE_TITLE;
    disposeCharts();
    state.exampleId = id;

    toast(`已载入教学示例「${example.label}」。这是合成数据，不可用于自我诊断。`);
    if (options.run) {
      window.clearTimeout(state.exampleTimer);
      state.exampleTimer = window.setTimeout(() => {
        if (typeof dom.form.requestSubmit === 'function') dom.form.requestSubmit();
        else dom.form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
      }, 170);
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Result presentation                                                    */
  /* ---------------------------------------------------------------------- */

  function presentResult(result) {
    state.currentResult = result;
    state.activeTab = 'overview';
    disposeCharts();
    dom.resultMain.innerHTML = renderResult(result);
    dom.printRoot.innerHTML = renderPrintSheet(result);
    dom.homeView.hidden = true;
    dom.resultView.hidden = false;
    document.body.classList.add('result-mode');
    document.title = '贫血分诊结果 · HemoLens';
    refreshIcons(dom.resultMain);
    refreshIcons(dom.printRoot);
    window.scrollTo(0, 0);
    window.requestAnimationFrame(() => {
      ensureChartsForTab('overview');
      const heading = document.getElementById('result-heading');
      if (heading) heading.focus({ preventScroll: true });
    });
  }

  function renderResult(result) {
    const anemia = result.anemia;
    const severityTone = severityClass(anemia.severity.tone);
    const hasPrimary = Boolean(result.primary);
    const morphologyAlert = result.morphology.id !== 'normocytic'
      || (result.input.rdw != null && result.input.rdw > ENGINE.REFERENCE.rdw.high);

    const statusChip = anemia.present
      ? `<span class="status-chip tone-${severityTone}"><i data-lucide="circle-alert" aria-hidden="true"></i>${esc(anemia.severity.label)}</span>`
      : `<span class="status-chip tone-normal"><i data-lucide="badge-check" aria-hidden="true"></i>未达到贫血阈值</span>`;

    const cytopeniaChip = result.cytopenias.any
      ? `<span class="status-chip tone-warning"><i data-lucide="triangle-alert" aria-hidden="true"></i>${esc(result.cytopenias.labels.join('、'))}</span>`
      : '';
    const exampleChip = state.exampleId
      ? `<span class="status-chip tone-info demo-result-chip"><i data-lucide="flask-conical" aria-hidden="true"></i>教学示例 · 合成数据</span>`
      : '';

    const confidenceChip = result.primary
      ? `<span class="confidence-chip tone-${esc(result.confidence.tone)}"><i data-lucide="${confidenceIcon(result.confidence.level)}" aria-hidden="true"></i>证据把握：${esc(result.confidence.label)}</span>`
      : `<span class="neutral-chip"><i data-lucide="info" aria-hidden="true"></i>本次无需贫血分型</span>`;

    return `
      <article class="result-header-card">
        <div class="result-header-copy">
          <div class="result-kicker-row">
            <span class="result-kicker">ASSESSMENT · ADULT CBC · MODEL V${esc(result.meta.version)}</span>
            <span class="result-local-note"><i data-lucide="lock-keyhole" aria-hidden="true"></i>本地计算 · 无数据上传</span>
          </div>
          <div class="result-status-row">
            ${statusChip}
            <span class="neutral-chip">${esc(result.morphology.label)}</span>
            ${confidenceChip}
            ${cytopeniaChip}
            ${exampleChip}
          </div>
          <h1 id="result-heading" tabindex="-1">${esc(result.narrative.headline)}</h1>
          <p class="result-narrative">${esc(result.narrative.summary)}</p>
          ${renderHeadMetrics(result)}
          <div class="result-profile-line">
            <span>${esc(sexLabel(result.input.sex))} · ${esc(result.input.age)} 岁${result.input.pregnant ? ' · 妊娠期' : ''}</span>
            <span>WHO 阈值 ${esc(result.anemia.threshold)} g/L</span>
            <span>MCV ${esc(formatNumber(result.input.mcv))} fL</span>
            <span>生成 ${esc(formatTime(result.meta.generatedAt))}</span>
          </div>
        </div>
        ${renderHbCard(result)}
      </article>
      ${renderUrgencyBanner(result)}
      <div class="result-tabs-shell">
        <nav class="result-tabs" role="tablist" aria-label="结果分区">
          ${renderTabButton('overview', 'layout-dashboard', '总览', true)}
          ${renderTabButton('evidence', 'microscope', result.primary ? '分型依据' : '结果解释', false)}
          ${renderTabButton('next', 'clipboard-list', '下一步', false)}
          ${renderTabButton('report', 'file-text', '就医摘要', false)}
        </nav>
        <span class="result-private-note"><i data-lucide="shield-check" aria-hidden="true"></i>结果仅存在于当前页面</span>
      </div>
      <div class="result-panels">
        ${renderOverviewPanel(result, { hasPrimary, morphologyAlert })}
        ${renderEvidencePanel(result, { hasPrimary })}
        ${renderNextPanel(result)}
        ${renderReportPanel(result)}
      </div>
    `;
  }

  function renderHeadMetrics(result) {
    const entries = result.indicators.filter(item => ['mcv', 'mch', 'rdw'].includes(item.key) && item.value != null);
    if (result.input.wbc != null && result.indicators.some(item => item.key === 'wbc')) {
      const wbc = result.indicators.find(item => item.key === 'wbc');
      entries.push(wbc);
    }
    if (!entries.length) return '';
    return `<div class="head-metrics">${entries.slice(0, 4).map(item => {
      const statusClass = item.status === 'low' || item.status === 'high' ? `is-${item.status}` : '';
      return `<span class="head-metric ${statusClass}"><span>${esc(item.code)}</span><code>${esc(formatNumber(item.value))} ${esc(item.unit)} · ${esc(statusLabel(item.status))}</code></span>`;
    }).join('')}</div>`;
  }

  function renderHbCard(result) {
    const anemia = result.anemia;
    const hb = result.input.hb;
    const scaleMax = Math.max(180, Math.ceil((hb + 20) / 10) * 10, anemia.threshold + 30);
    const fill = Math.max(2, Math.min(100, (hb / scaleMax) * 100));
    const marker = Math.max(1, Math.min(99, (anemia.threshold / scaleMax) * 100));
    return `
      <aside class="hb-hero-card${anemia.present ? '' : ' is-normal'}" aria-label="血红蛋白结果">
        <div class="hb-card-kicker"><span>HEMOGLOBIN · 血红蛋白</span><i data-lucide="droplets" aria-hidden="true"></i></div>
        <div class="hb-big">
          <strong>${esc(formatNumber(hb))}</strong><span>g/L</span>
          <em>${result.input.hbUnit === 'g/dL' ? '已从 g/dL 换算' : '输入值统一为 g/L'}</em>
        </div>
        <p class="hb-threshold-copy">${esc(anemia.thresholdReason)}为 ${esc(anemia.threshold)} g/L；本次${anemia.present ? '低于该阈值' : '未低于该阈值'}。</p>
        <div class="hb-threshold-bar" aria-hidden="true">
          <span class="fill" style="width:${fill.toFixed(1)}%"></span>
          <span class="threshold-mark" style="left:${marker.toFixed(1)}%"></span>
        </div>
        <div class="hb-scale-labels"><span>0</span><span>阈值 ${esc(anemia.threshold)}</span><span>${esc(scaleMax)} g/L</span></div>
        <div class="hb-severity">
          <span>WHO 严重度分层</span>
          <strong title="${esc(anemia.severity.detail)}">${esc(anemia.severity.label)}</strong>
        </div>
      </aside>
    `;
  }

  function renderUrgencyBanner(result) {
    const level = result.urgency.level;
    const tone = level === 'emergency' || level === 'urgent' ? level
      : level === 'soon' || level === 'routine' ? 'soon' : 'normal';
    const icon = level === 'emergency' ? 'shield-alert'
      : level === 'urgent' ? 'triangle-alert'
        : level === 'soon' ? 'circle-alert'
          : level === 'routine' ? 'info' : 'badge-check';
    const reasons = result.urgency.reasons.slice(0, 4);
    return `
      <div class="urgency-banner urgency-${tone}" role="note" aria-label="就医优先级">
        <span class="urgency-icon"><i data-lucide="${icon}" aria-hidden="true"></i></span>
        <div class="urgency-copy">
          <span>就医优先级 · ${esc(level.toUpperCase())}</span>
          <strong>${esc(result.urgency.label)}</strong>
          <p>${esc(result.urgency.detail)}</p>
        </div>
        ${reasons.length ? `<div class="urgency-reasons">${reasons.map(reason => `<span>${esc(reason)}</span>`).join('')}</div>` : ''}
      </div>
    `;
  }

  function renderTabButton(tab, icon, label, active) {
    return `<button class="result-tab${active ? ' is-active' : ''}" id="result-tab-${tab}" type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" aria-controls="result-panel-${tab}" data-tab="${tab}" tabindex="${active ? '0' : '-1'}"><i data-lucide="${icon}" aria-hidden="true"></i>${label}</button>`;
  }

  function renderTabPanel(tab, label, content, active) {
    return `
      <section class="result-panel${active ? ' is-active' : ''}" id="result-panel-${tab}" role="tabpanel" aria-labelledby="result-tab-${tab}"${active ? '' : ' hidden'} aria-label="${label}">
        ${content}
      </section>
    `;
  }

  /* ------------------------------- overview ------------------------------ */

  function renderOverviewPanel(result, context) {
    const previewEvidence = sortEvidenceForPreview(result.evidence).slice(0, 4);
    const previewCard = context.hasPrimary
      ? renderEvidencePreviewCard(previewEvidence)
      : renderNormalOverviewCard(result);
    const content = `
      <div class="panel-heading">
        <div>
          <span class="panel-kicker">01 · OVERVIEW</span>
          <h2>先看整体，再看来路。</h2>
          <p>血红蛋白告诉你有没有贫血，MCV、MCH 与 RDW 提示红细胞长什么样。下面的方向是证据排序，不是诊断结论。</p>
        </div>
        <div class="panel-actions">
          <button class="section-link" type="button" data-goto="evidence">${context.hasPrimary ? '查看完整证据' : '查看结果解释'} <i data-lucide="arrow-right" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="overview-layout">
        <div class="overview-main">
          <div class="overview-mobile-direction">${renderDirectionCard(result, { hasPrimary: context.hasPrimary })}</div>
          ${renderCbcMapCard(result)}
          ${renderIndicatorsCard(result)}
          ${previewCard}
        </div>
        <aside class="overview-side">
          ${renderDirectionCard(result, { hasPrimary: context.hasPrimary })}
          ${renderMissingCard(result)}
          ${renderSafetyCard(result)}
        </aside>
      </div>
    `;
    return renderTabPanel('overview', '总览', content, true);
  }

  function renderCbcMapCard(result) {
    const hasRdw = result.input.rdw != null;
    const zone = hasRdw ? cbcZone(result.input.mcv, result.input.rdw) : null;
    const tableMarkup = hasRdw ? renderCbcTable(result, zone) : '';
    return `
      <article class="result-card viz-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">CBC MAP · MCV × RDW</span>
            <h3 class="card-title">你的血常规落在哪一片？</h3>
            <p class="card-sub">横轴是红细胞大小，纵轴是大小差异。分区只是形态学线索，不是诊断区。</p>
          </div>
          ${hasRdw ? `<div class="card-tools"><button class="tool-button" type="button" data-chart-table="cbc-map" aria-expanded="false" aria-controls="chart-table-cbc-map"><i data-lucide="table-2" aria-hidden="true"></i><span>数据表</span></button></div>` : ''}
        </div>
        ${hasRdw
          ? `<div class="chart-holder"><div class="chart" id="chart-cbc-map" style="height:clamp(320px, 27vw, 380px)" role="img" aria-label="${esc(describeCbcMap(result, zone))}"></div></div>
             <div class="map-legend"><span><i style="background:var(--wine-soft)"></i>本次所在区域</span><span><i style="background:var(--surface-soft);border:1px solid var(--line)"></i>其他形态区域</span><span><i style="background:var(--wine);border-radius:50%"></i>本次血液位置</span></div>
             <p class="chart-note">横轴为 MCV（fL），纵轴为 RDW-CV（%）。RDW 参考上限按约 14.5% 绘制；MCV 分界采用 80 / 100 fL。不同实验室参考范围不同，请以原化验单为准。</p>
             ${tableMarkup}`
          : `<div class="chart-empty"><strong>补填 RDW 后即可定位</strong><span>当前 MCV ${esc(formatNumber(result.input.mcv))} fL，已提示${esc(result.morphology.label)}。RDW 能帮助区分缺铁、地贫特征与混合性缺乏，但不是确诊依据。</span></div>`}
      </article>
    `;
  }

  function renderIndicatorsCard(result) {
    const rows = result.indicators.map(indicator => {
      const geometry = indicatorGeometry(indicator);
      const status = statusLabel(indicator.status);
      const marker = geometry.marker == null ? '' : `<span class="indicator-marker is-${esc(indicator.status)}" style="left:${geometry.marker.toFixed(1)}%"></span>`;
      const band = geometry.band == null ? '' : `<span class="indicator-band" style="left:${geometry.band.left.toFixed(1)}%;width:${geometry.band.width.toFixed(1)}%"></span>`;
      const unit = indicator.unit === '×10⁹/L' ? '×10⁹/L' : indicator.unit;
      return `
        <div class="indicator-row">
          <div class="indicator-id"><span class="indicator-code">${esc(indicator.code)}</span><span class="indicator-name">${esc(indicator.label)}</span></div>
          <div class="indicator-reading">
            <strong>${esc(formatNumber(indicator.value))}</strong><span>${esc(unit)}</span>
            <em class="indicator-status is-${esc(indicator.status)}">${esc(status)}</em>
          </div>
          <div class="indicator-track-area">
            <div class="indicator-track">${band}${marker}</div>
            <div class="indicator-track-labels"><span>${esc(geometry.leftLabel)}</span><span>正常 ${esc(indicator.normalLabel)}</span><span>${esc(geometry.rightLabel)}</span></div>
            <div class="indicator-note">${esc(indicator.note || '')}</div>
          </div>
        </div>
      `;
    }).join('');

    return `
      <article class="result-card indicators-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">INDICATOR READING</span>
            <h3 class="card-title">把数值翻译成线索</h3>
            <p class="card-sub">绿色带是常见参考区间，不是所有实验室的统一标准。</p>
          </div>
        </div>
        <div class="indicator-list">${rows}</div>
      </article>
    `;
  }

  function renderEvidencePreviewCard(evidence) {
    const items = evidence.length
      ? evidence.map(item => `
          <div class="evidence-preview-item">
            <span class="evidence-dot"><i data-lucide="${item.directFor ? 'badge-check' : 'scan-line'}" aria-hidden="true"></i></span>
            <div class="evidence-preview-body">
              <strong>${esc(item.title)}</strong>
              <p>${esc(item.detail)}</p>
              ${renderEffectChips(item, false)}
            </div>
          </div>
        `).join('')
      : `<div class="evidence-empty">本次没有可展示的额外证据条目。</div>`;

    return `
      <article class="result-card evidence-preview-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">EVIDENCE PREVIEW</span>
            <h3 class="card-title">最影响这次排序的几条信息</h3>
            <p class="card-sub">优先展示更直接、更能改变方向的线索。</p>
          </div>
          <button class="section-link" type="button" data-goto="evidence">全部依据 <i data-lucide="arrow-right" aria-hidden="true"></i></button>
        </div>
        <div class="evidence-preview-list">${items}</div>
      </article>
    `;
  }

  function buildNormalPoints(result) {
    const find = key => result.indicators.find(item => item.key === key);
    const points = [];
    const push = (key, title, detail, tone = 'good') => {
      points.push({ key, title, detail, tone });
    };

    const hb = find('hb');
    if (hb) {
      push('hb', `${hb.code} ${formatNumber(hb.value)} ${hb.unit} · 高于阈值`,
        `${result.anemia.thresholdReason}为 ${result.anemia.threshold} g/L；本次未低于该阈值，因此不按贫血处理。`);
    }

    const mcv = find('mcv');
    if (mcv) {
      push('mcv', `${mcv.code} ${formatNumber(mcv.value)} ${mcv.unit} · 正细胞范围`,
        '位于 80–100 fL 的常见参考范围，未提示小细胞或大细胞形态模式。');
    }

    const mch = find('mch');
    if (mch && mch.value != null) {
      const normal = mch.status === 'normal';
      const detail = normal
        ? (mch.note === '由 HGB ÷ RBC 估算'
            ? '由血红蛋白与红细胞计数估算，处于常见参考范围。'
            : '在常见参考范围内，未提示明显低色素。')
        : '不在 27–34 pg 的常见范围内，需要结合 MCV 和其他红细胞指标由医生解释。';
      push('mch', `${mch.code} ${formatNumber(mch.value)} ${mch.unit} · ${statusLabel(mch.status)}`, detail,
        normal ? 'good' : 'warning');
    }

    const rdw = find('rdw');
    if (rdw && rdw.value != null) {
      push('rdw', `${rdw.code} ${formatNumber(rdw.value)} ${rdw.unit} · ${statusLabel(rdw.status)}`,
        rdw.status === 'high'
          ? '红细胞大小差异增大，需要结合其他指标解释。'
          : '未高于常见参考上限，红细胞大小差异未明显增大。',
        rdw.status === 'normal' ? 'good' : 'warning');
    } else {
      push('rdw', 'RDW-CV 未提供', '缺少红细胞大小差异的信息；若 MCV 或症状有变化，医生可能建议补查。', 'gap');
    }

    for (const key of ['wbc', 'plt']) {
      const indicator = find(key);
      if (!indicator || indicator.value == null) continue;
      push(key, `${indicator.code} ${formatNumber(indicator.value)} ${indicator.unit} · ${statusLabel(indicator.status)}`,
        indicator.status === 'normal'
          ? '在常见参考范围内。不同实验室的参考范围可能不同。'
          : '这一项不在常见参考范围内，需要医生结合完整血常规解释。',
        indicator.status === 'normal' ? 'good' : 'warning');
    }
    return points;
  }

  function renderNormalOverviewCard(result) {
    const points = buildNormalPoints(result);
    const hasWarning = points.some(point => point.tone === 'warning');
    const previewPoints = [];
    const addPoint = point => {
      if (point && !previewPoints.some(item => item.key === point.key) && previewPoints.length < 4) previewPoints.push(point);
    };
    ['hb', 'mcv', 'rdw'].forEach(key => addPoint(points.find(point => point.key === key)));
    points.filter(point => point.tone === 'warning').forEach(addPoint);
    points.forEach(addPoint);
    return `
      <article class="result-card evidence-preview-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">NORMAL CBC · NO ANEMIA PATTERN</span>
            <h3 class="card-title">这次没有被拉响的贫血方向</h3>
            <p class="card-sub">没有贫血不等于没有其他问题，但它解释了为什么本次没有分型排序。</p>
          </div>
          <button class="section-link" type="button" data-goto="evidence">结果解释 <i data-lucide="arrow-right" aria-hidden="true"></i></button>
        </div>
        <div class="normal-summary${hasWarning ? ' is-warning' : ''}"><i data-lucide="${hasWarning ? 'circle-alert' : 'badge-check'}" aria-hidden="true"></i><span>${hasWarning ? '血红蛋白未低于贫血阈值，但其他血细胞项目仍需医生解释。' : '血红蛋白与红细胞形态均未触发贫血分型。这不代表已完成全部疾病筛查。'}</span></div>
        <div class="evidence-preview-list">
          ${previewPoints.map(point => `
            <div class="evidence-preview-item">
              <span class="evidence-dot${point.tone === 'warning' ? ' is-warning' : ''}"><i data-lucide="${point.tone === 'warning' ? 'circle-alert' : point.tone === 'gap' ? 'info' : 'check'}" aria-hidden="true"></i></span>
              <div class="evidence-preview-body"><strong>${esc(point.title)}</strong><p>${esc(point.detail)}</p></div>
            </div>
          `).join('')}
        </div>
        <p class="chart-note">若你有持续症状、已知慢性病或其他异常，请让医生结合完整报告判断。</p>
      </article>
    `;
  }

  function renderNormalEvidenceCard(result) {
    const points = buildNormalPoints(result);
    return `
      <article class="result-card evidence-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">INDICATOR CHECK · NO ANEMIA PATTERN</span>
            <h3 class="card-title">这几个指标为什么没有触发贫血分型</h3>
            <p class="card-sub">逐项确认血红蛋白、红细胞形态和血细胞组合，而不是给出一个不存在的贫血类型。</p>
          </div>
        </div>
        <div class="evidence-stream">
          <div class="evidence-group">
            <div class="evidence-group-title">本次指标 · ${points.length}</div>
            ${points.map(point => `
              <div class="evidence-item">
                <span class="evidence-item-marker${point.tone === 'good' ? ' is-direct' : ''}"><i data-lucide="${point.tone === 'warning' ? 'circle-alert' : point.tone === 'gap' ? 'info' : 'check'}" aria-hidden="true"></i></span>
                <div class="evidence-item-body">
                  <div class="evidence-item-title"><strong>${esc(point.title)}</strong>${point.tone === 'warning' ? '<span class="direct-badge" style="background:var(--gold-soft);color:var(--gold);">需医生解释</span>' : ''}</div>
                  <p>${esc(point.detail)}</p>
                </div>
              </div>
            `).join('')}
          </div>
        </div>
        <p class="chart-note">血常规只能提供形态学和血细胞数量信息；完整的健康判断仍需医生结合症状、体格检查和其他化验。</p>
      </article>
    `;
  }

  function renderDirectionCard(result, options) {
    const primary = result.primary;
    if (!primary) {
      return `
        <aside class="direction-card is-neutral">
          <span class="card-kicker">ASSESSMENT STATUS</span>
          <div class="direction-card-head">
            <h3 class="direction-title">本次无需按贫血分型</h3>
            <span class="direction-icon"><i data-lucide="badge-check" aria-hidden="true"></i></span>
          </div>
          <p class="direction-family">未达到成人贫血阈值，MCV 在正细胞范围</p>
          <p class="direction-desc">这表示本次血常规没有触发贫血方向排序，不代表已完成病因筛查。若有持续症状、既往贫血或结果变化，仍应由医生解释。</p>
          <div class="direction-note" style="border-top-color:var(--line);">本次未触发贫血方向比较，因此不生成分型把握或匹配指数；如出现症状或结果变化，请就医。</div>
        </aside>
      `;
    }

    const neutral = primary.id === 'other';
    const title = neutral ? '分型方向尚不明确' : primary.name;
    const family = neutral ? '现有资料不足以支持一个明确方向' : primary.family;
    const description = primary.plain;
    const confidenceTone = ['good', 'info', 'caution', 'neutral'].includes(result.confidence.tone) ? result.confidence.tone : 'neutral';
    const rank = result.differential.slice(0, 3).map(item => `
      <span>${esc(item.shortName)}<i style="--w:${Math.max(3, Math.min(100, item.score))}%"></i><b>${esc(item.score)}</b></span>
    `).join('');

    return `
      <aside class="direction-card${neutral ? ' is-neutral' : ''}">
        <span class="card-kicker">${neutral ? 'DEFERRED DIFFERENTIATION' : result.anemia.present ? 'PRIORITY DIRECTION' : 'MORPHOLOGY DIRECTION'}</span>
        <div class="direction-card-head">
          <h3 class="direction-title">${esc(title)}</h3>
          <span class="direction-icon"><i data-lucide="${CONDITION_ICONS[primary.id] || 'stethoscope'}" aria-hidden="true"></i></span>
        </div>
        <p class="direction-family">${esc(family)}</p>
        <div class="direction-confidence">
          <span>证据把握</span>
          <strong class="confidence-chip tone-${confidenceTone}" style="border:0;background:transparent;padding:0;min-height:0;">${esc(result.confidence.label)}</strong>
        </div>
        <div class="direction-meter" aria-hidden="true"><span style="width:${Math.max(2, Math.min(100, primary.score))}%"></span></div>
        <div class="direction-confidence"><span>证据匹配指数（非概率）</span><strong>${esc(primary.score)} / 100</strong></div>
        <p class="direction-desc">${esc(description)}</p>
        <div class="direction-rank">${rank}</div>
        <p class="direction-note">${esc(result.confidence.reason)} 匹配指数由规则加权得到，不能解释为患病概率。</p>
      </aside>
    `;
  }

  function renderMissingCard(result) {
    const missing = result.missingData || [];
    return `
      <article class="result-card missing-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">${missing.length ? 'MISSING EVIDENCE' : 'DATA COMPLETENESS'}</span>
            <h3 class="card-title">${missing.length ? `${missing.length} 块关键拼图还缺着` : '现有输入未触发关键缺口'}</h3>
          </div>
        </div>
        ${missing.length
          ? `<div class="missing-list">${missing.slice(0, 4).map(item => `
              <div class="missing-item">
                <span class="missing-importance ${item.importance === 'high' ? 'high' : ''}" aria-hidden="true"></span>
                <div class="missing-body"><strong>${esc(item.label)}</strong><span>${esc(item.detail)}</span></div>
              </div>
            `).join('')}</div>`
          : `<div class="missing-all-good"><i data-lucide="badge-check" aria-hidden="true"></i><span>这不等于已完成贫血病因评估；血常规只能提示方向，完整结论仍需医生结合病史和检查判断。</span></div>`}
      </article>
    `;
  }

  function renderSafetyCard(result) {
    const firstDoNot = result.doNot[0] || '不要在医生确认原因前自行用药。';
    return `
      <article class="result-card safety-card">
        <span class="card-kicker">BEFORE YOU ACT</span>
        <h3 class="card-title">先确认原因，再决定补什么。</h3>
        <p class="safety-card-copy"><strong>${esc(firstDoNot)}</strong> B12、叶酸和铁剂都不能靠“试着补一补”来倒推诊断。</p>
        <button class="inline-link" type="button" data-goto="next">查看安全边界 <i data-lucide="arrow-right" aria-hidden="true"></i></button>
      </article>
    `;
  }

  /* ------------------------------- evidence ------------------------------ */

  function renderEvidencePanel(result, context) {
    const isNormal = !context.hasPrimary;
    const evidenceGroups = groupEvidence(result.evidence);
    const evidenceMarkup = evidenceGroups.length
      ? evidenceGroups.map(group => `
          <div class="evidence-group">
            <div class="evidence-group-title">${esc(group.name)} · ${group.items.length}</div>
            ${group.items.map(item => `
              <div class="evidence-item">
                <span class="evidence-item-marker${item.directFor ? ' is-direct' : ''}"><i data-lucide="${item.directFor ? 'badge-check' : 'scan-line'}" aria-hidden="true"></i></span>
                <div class="evidence-item-body">
                  <div class="evidence-item-title">
                    <strong>${esc(item.title)}</strong>
                    ${item.directFor ? `<span class="direct-badge">直接支持 ${esc(conditionShortName(item.directFor))}</span>` : ''}
                  </div>
                  <p>${esc(item.detail)}</p>
                  ${renderEffectChips(item, true)}
                </div>
              </div>
            `).join('')}
          </div>
        `).join('')
      : `<div class="evidence-empty">现有输入没有形成可展示的证据条目。</div>`;

    const dataQualityMarkup = result.dataQuality.length
      ? result.dataQuality.map(note => `<div class="model-note">${esc(note)}</div>`).join('')
      : `<div class="model-note">本次输入未触发额外的数据质量提示；参考范围仍需以原化验单为准。</div>`;

    const detailCard = isNormal
      ? renderNormalEvidenceCard(result)
      : `<article class="result-card evidence-card">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="card-kicker">EVIDENCE STREAM · ${result.evidence.length} 条</span>
              <h3 class="card-title">逐条线索</h3>
              <p class="card-sub">每一条都标出它支持或削弱的方向；不展示无法解释的权重。</p>
            </div>
          </div>
          <div class="evidence-stream">${evidenceMarkup}</div>
        </article>`;

    const side = isNormal
      ? `${renderConfidenceCard(result)}${renderDataQualityCard(dataQualityMarkup)}`
      : `<aside class="score-explainer">
          <span class="card-kicker" style="color:var(--gold);">READ THE SCORE</span>
          <h3 class="card-title">证据匹配指数 ≠ 患病概率</h3>
          <p>指数只表示现有输入与某个方向的规则匹配程度，范围 0–100。它没有经过临床校准，不能解释为“患某种贫血的概率”。</p>
        </aside>
        ${renderConfidenceCard(result)}
        ${renderDataQualityCard(dataQualityMarkup)}`;

    const content = `
      <div class="panel-heading">
        <div>
          <span class="panel-kicker">${isNormal ? '02 · INTERPRETATION' : '02 · REASONING'}</span>
          <h2>${isNormal ? '为什么这次不需要分型？' : '为什么是这个方向？'}</h2>
          <p>${isNormal ? '本次未达到贫血阈值，红细胞形态也没有触发方向比较。下面解释关键指标为什么保持在阈值之上，以及还有哪些信息边界。' : 'HemoLens 不用一个无法解释的“贫血概率”。这里逐条展示形态学、化验、症状和病史如何把方向推高或拉低。'}</p>
        </div>
        <div class="panel-actions">
          <button class="section-link" type="button" data-goto="next">${isNormal ? '查看下一步' : '如何补齐证据'} <i data-lucide="arrow-right" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="evidence-layout">
        <div class="evidence-main">
          ${renderDifferentialCard(result, context)}
          ${renderContributionCard(result, context)}
          ${detailCard}
        </div>
        <aside class="evidence-side">${side}</aside>
      </div>
    `;
    return renderTabPanel('evidence', isNormal ? '结果解释' : '分型依据', content, false);
  }

  function renderContributionCard(result, context) {
    if (!context.hasPrimary || !result.contributions) return '';
    const ranked = result.differential.slice(0, 3);
    const rows = ranked.map((entry, index) => {
      const detail = result.contributions[entry.id];
      if (!detail) return '';
      const positives = detail.items.filter(item => item.delta > 0).slice(0, 4);
      const negatives = detail.items.filter(item => item.delta < 0).slice(0, 2);
      const chips = [...positives, ...negatives].map(item => `
        <span class="contrib-chip ${item.delta > 0 ? 'is-pos' : 'is-neg'}">
          ${esc(item.title)}<b>${item.delta > 0 ? '+' : ''}${esc(item.delta)}</b>
        </span>`).join('');
      const gain = detail.items.reduce((sum, item) => sum + item.delta, 0);
      const fill = Math.max(2, Math.min(100, Number(entry.score) || 0));
      return `
        <div class="contrib-row${index === 0 ? ' is-top' : ''}">
          <div class="contrib-head">
            <span class="contrib-rank">${index + 1}</span>
            <strong>${esc(entry.name)}</strong>
            <span class="contrib-score">${esc(entry.score)}<small>/100</small></span>
          </div>
          <div class="contrib-track" role="img" aria-label="${esc(entry.name)}的证据匹配指数 ${esc(entry.score)}/100，由基础分 ${detail.base} 与证据调整 ${gain > 0 ? '+' : ''}${gain} 构成">
            <span class="contrib-fill" style="width:${fill}%"></span>
          </div>
          <div class="contrib-meta">基础分 ${detail.base} · 证据调整 ${gain > 0 ? '+' : ''}${gain}${detail.capped ? ' · 已按 100 分封顶' : ''}</div>
          ${chips ? `<div class="contrib-chips">${chips}</div>` : ''}
        </div>`;
    }).join('');

    return `
      <article class="result-card contrib-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">SCORE ANATOMY</span>
            <h3 class="card-title">分数是怎么加出来的</h3>
            <p class="card-sub">每个方向的指数 = 基础分 + 各条线索的加减。展开看是哪几条线索在起作用。</p>
          </div>
        </div>
        <div class="contrib-list">${rows}</div>
        <p class="chart-note">这里展示的是规则权重，不是统计模型输出；权重来自临床经验，未经人群校准，因此指数不能解释为患病概率。</p>
      </article>
    `;
  }

  function renderDifferentialCard(result, context) {
    if (!context.hasPrimary) {
      return `
        <article class="result-card diff-card">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="card-kicker">DIFFERENTIAL</span>
              <h3 class="card-title">本次未触发贫血分型排序</h3>
              <p class="card-sub">血红蛋白与 MCV 未提示需要优先分型的模式。</p>
            </div>
          </div>
          <div class="empty-state" style="margin-top:14px;padding:25px;">
            <span class="empty-icon"><i data-lucide="badge-check" aria-hidden="true"></i></span>
            <h3>没有需要强调的贫血方向</h3>
            <p>这不代表已排除所有问题。若你有持续症状、已知慢性病或血常规其他项目异常，请让医生结合完整报告判断。</p>
          </div>
        </article>
      `;
    }

    const supports = result.primary && result.primary.supports ? result.primary.supports : [];
    return `
      <article class="result-card diff-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">DIFFERENTIAL · RULE-WEIGHTED</span>
            <h3 class="card-title">各方向的证据匹配指数</h3>
            <p class="card-sub">按现有资料排序。柱长表示规则匹配程度，不是人群中患病比例。</p>
          </div>
          <div class="card-tools"><button class="tool-button" type="button" data-chart-table="diff" aria-expanded="false" aria-controls="chart-table-diff"><i data-lucide="table-2" aria-hidden="true"></i><span>数据表</span></button></div>
        </div>
        <div class="diff-summary">
          <div>
            <strong>${esc(result.primary.name)} · 排在第 1 位</strong>
            <p>${supports.length ? `主要支持线索：${esc(supports.slice(0, 2).join('；'))}` : '综合形态学、化验和临床线索后排序。'}</p>
          </div>
          <span class="score-pill">${esc(result.primary.score)}<span>/100 非概率</span></span>
        </div>
        <div class="chart-holder"><div class="chart" id="chart-diff" style="height:clamp(310px, 24vw, 360px)" role="img" aria-label="各贫血方向的证据匹配指数横向柱状图，第一名是${esc(result.primary.name)}，指数${esc(result.primary.score)}/100，不是概率。"></div></div>
        <p class="chart-note">横轴为证据匹配指数（0–100，非概率），数值越靠右表示现有规则证据匹配程度越高。该指数由临床规则与证据权重计算，未经临床验证，不能用于确诊或排除疾病。</p>
        ${renderDiffTable(result)}
      </article>
    `;
  }

  function renderConfidenceCard(result) {
    if (!result.primary) {
      return `
        <article class="result-card confidence-card">
          <span class="card-kicker">CONFIDENCE</span>
          <h3 class="card-title">这次不做贫血分型</h3>
          <div class="confidence-big"><strong>未触发分型</strong></div>
          <p>本次血红蛋白不低于成人阈值，MCV 也位于正细胞范围，因此不把候选排序当作临床方向。如果伴随症状、其他血细胞异常或结果变化，仍应就医。</p>
          <div class="model-notes">
            ${result.modelNotes.slice(0, 3).map(note => `<div class="model-note">${esc(note)}</div>`).join('')}
          </div>
        </article>
      `;
    }
    return `
      <article class="result-card confidence-card">
        <span class="card-kicker">CONFIDENCE</span>
        <h3 class="card-title">这次结论有多稳？</h3>
        <div class="confidence-big"><strong>${esc(result.confidence.label)}</strong></div>
        <p>${esc(result.confidence.reason)}</p>
        <div class="model-notes">
          ${result.modelNotes.slice(0, 3).map(note => `<div class="model-note">${esc(note)}</div>`).join('')}
        </div>
      </article>
    `;
  }

  function renderDataQualityCard(markup) {
    return `
      <article class="result-card missing-data-card">
        <span class="card-kicker">INPUT QUALITY</span>
        <h3 class="card-title">这份输入的边界</h3>
        <div class="model-notes">${markup}</div>
      </article>
    `;
  }

  /* -------------------------------- next -------------------------------- */

  function renderNextPanel(result) {
    const isNormal = !result.primary;
    const noReflexTesting = isNormal && result.tests.length === 0;
    const grouped = ['high', 'medium', 'consider'].map(priority => ({
      priority,
      items: result.tests.filter(test => test.priority === priority)
    })).filter(group => group.items.length);

    const testsMarkup = grouped.length
      ? grouped.map(group => {
          const meta = priorityMeta(group.priority);
          return `
            <div class="test-group">
              <div class="test-group-title">
                <span class="test-priority-label ${group.priority}">${esc(meta.label)}</span>
                <span>${esc(meta.hint)}</span>
              </div>
              <div class="test-list">
                ${group.items.map(test => renderTestItem(test)).join('')}
              </div>
            </div>
          `;
        }).join('')
      : `<p class="no-tests">本次没有触发额外检查建议。这不等于无需随访；如症状持续、结果变化或有其他异常，请让医生解释完整报告。</p>`;

    const questionItems = result.questions.map((question, index) => `
      <li class="question-item"><span>${String(index + 1).padStart(2, '0')}</span><div>${esc(question)}</div></li>
    `).join('');

    const content = `
      <div class="panel-heading">
        <div>
          <span class="panel-kicker">${noReflexTesting ? '03 · WHEN TO SEEK CARE' : '03 · NEXT STEPS'}</span>
          <h2>${noReflexTesting ? '下一步，知道何时需要就医。' : '下一步，先把证据补齐。'}</h2>
          <p>${noReflexTesting ? '本次没有触发额外的贫血检查建议。下面的安全边界和就医问题仍然适用：症状变化或结果波动时，请让医生判断。' : isNormal ? '本次没有触发贫血方向排序，但存在需要医生解释的其他血细胞异常。以下检查用于评估这些异常，而不是给贫血定型。' : '下面的项目用于和医生讨论，不是本工具开的检查单。是否需要、何时做，由医生结合症状、体检和当地实验室条件决定。'}</p>
        </div>
        <div class="panel-actions">
          <button class="section-link" type="button" data-goto="report">生成就医摘要 <i data-lucide="file-text" aria-hidden="true"></i></button>
        </div>
      </div>
      <div class="next-layout">
        <div class="next-main">
          <article class="result-card next-card">
            <div class="card-head">
              <div class="card-title-wrap">
                <span class="card-kicker">${noReflexTesting ? 'NO REFLEX TESTING · CBC ONLY' : `DISCUSS WITH A CLINICIAN · ${result.tests.length} 项`}</span>
                <h3 class="card-title">${noReflexTesting ? '本次没有需要追加的贫血检查' : '建议与医生讨论的检查'}</h3>
                <p class="card-sub">${noReflexTesting ? '这不等于无需随访；若症状持续、加重或结果变化，请重新评估。' : '按“先补哪块证据”排序，不代表必须一次性完成。'}</p>
              </div>
            </div>
            <div class="test-groups">${testsMarkup}</div>
            <p class="next-disclaimer">这些是健康教育中的检查方向，不构成医嘱。铁剂、维生素、输血或其他治疗均需医生确认后决定。</p>
          </article>
          ${renderBringCard()}
        </div>
        <aside class="next-side">
          ${renderDoNotCard(result)}
          ${renderQuestionsCard(questionItems, result.questions)}
          ${renderEmergencyCard(result)}
        </aside>
      </div>
    `;
    return renderTabPanel('next', '下一步', content, false);
  }

  function renderTestItem(test) {
    const icon = test.tag === '专科评估' ? 'stethoscope'
      : test.tag === '随访' ? 'clipboard-check'
        : test.tag === '遗传性' ? 'git-branch'
          : test.tag === '孕期' ? 'heart-pulse'
            : test.tag === '血液科' ? 'microscope'
              : 'flask-conical';
    return `
      <div class="test-item">
        <span class="test-icon"><i data-lucide="${icon}" aria-hidden="true"></i></span>
        <div class="test-copy">
          <strong>${esc(test.label)}</strong>
          <p>${esc(test.reason || test.why)}</p>
          <span class="test-tag">${esc(test.tag)}</span>
        </div>
      </div>
    `;
  }

  function renderBringCard() {
    return `
      <article class="result-card bring-card">
        <span class="card-kicker">BRING WITH YOU</span>
        <h3 class="card-title">就诊时带上这四样</h3>
        <div class="bring-list">
          <span>原始血常规报告，包含实验室参考范围</span>
          <span>近期症状、用药和补剂清单</span>
          <span>月经、消化道出血或地贫家族史等信息</span>
          <span>本页打印摘要或手机截图</span>
        </div>
      </article>
    `;
  }

  function renderDoNotCard(result) {
    return `
      <article class="result-card do-not-card">
        <span class="card-kicker">DO NOT SELF-TREAT</span>
        <h3 class="card-title">在确认原因之前</h3>
        <ul class="do-not-list">
          ${result.doNot.map(item => `<li><i data-lucide="circle-slash-2" aria-hidden="true"></i>${esc(item)}</li>`).join('')}
        </ul>
      </article>
    `;
  }

  function renderQuestionsCard(items, questions) {
    return `
      <article class="result-card questions-card">
        <div class="card-head">
          <div class="card-title-wrap">
            <span class="card-kicker">ASK YOUR DOCTOR</span>
            <h3 class="card-title">可以带去医院的问题</h3>
          </div>
          <button class="tool-button" type="button" data-action="copy-questions"><i data-lucide="copy" aria-hidden="true"></i><span>复制</span></button>
        </div>
        <ol class="questions-list">${items}</ol>
        <span class="sr-only">${esc(questions.join('；'))}</span>
      </article>
    `;
  }

  function renderEmergencyCard(result) {
    return `
      <article class="result-card emergency-card">
        <span class="card-kicker">EMERGENCY SIGNS</span>
        <h3 class="card-title">出现这些情况，不要只在线分型</h3>
        <ul class="emergency-list">
          ${result.emergencySigns.map(sign => `<li>${esc(sign)}</li>`).join('')}
        </ul>
        <p>请立即联系急救服务或前往急诊。HemoLens 不能提供急救处置。</p>
      </article>
    `;
  }

  /* -------------------------------- report ------------------------------- */

  function renderReportPanel(result) {
    const content = `
      <div class="panel-heading">
        <div>
          <span class="panel-kicker">04 · TAKE-AWAY SUMMARY</span>
          <h2>把结果变成一张可带走的纸。</h2>
          <p>摘要只包含本次指标、证据方向、检查讨论点与安全提醒，不含姓名、电话或就诊卡号。打印或另存为 PDF 都在本机完成。</p>
        </div>
      </div>
      <div class="report-layout">
        <article class="result-card report-preview-card">
          <div class="card-head">
            <div class="card-title-wrap">
              <span class="card-kicker">REPORT PREVIEW · A4</span>
              <h3 class="card-title">就医沟通摘要</h3>
              <p class="card-sub">打印版会更完整，包含指标表、证据缺口与医生讨论问题。</p>
            </div>
          </div>
          <div class="report-preview-frame">${renderReportPaper(result)}</div>
        </article>
        <aside class="report-action-card result-card">
          <span class="card-kicker">EXPORT</span>
          <h3 class="card-title">带走这份结果</h3>
          <div class="report-action-list">
            <button class="report-action primary" type="button" data-action="print">
              <span class="report-action-icon"><i data-lucide="printer" aria-hidden="true"></i></span>
              <span class="report-action-copy"><strong>打印 / 另存为 PDF</strong><span>选择“另存为 PDF”即可保存到本机</span></span>
              <i data-lucide="arrow-up-right" aria-hidden="true"></i>
            </button>
            <button class="report-action" type="button" data-action="copy-summary">
              <span class="report-action-icon"><i data-lucide="copy" aria-hidden="true"></i></span>
              <span class="report-action-copy"><strong>复制纯文本摘要</strong><span>适合粘贴到备忘录或就医沟通</span></span>
              <i data-lucide="clipboard-check" aria-hidden="true"></i>
            </button>
            <button class="report-action" type="button" data-action="edit">
              <span class="report-action-icon"><i data-lucide="arrow-left" aria-hidden="true"></i></span>
              <span class="report-action-copy"><strong>修改指标后重新分析</strong><span>返回表单，不保留任何服务端记录</span></span>
              <i data-lucide="arrow-right" aria-hidden="true"></i>
            </button>
          </div>
          <div class="report-note"><i data-lucide="info" aria-hidden="true"></i><span>打印对话框中可关闭“页眉和页脚”，并选择“另存为 PDF”。本工具不需要联网即可导出。</span></div>
        </aside>
        <aside class="report-privacy-card result-card">
          <span class="card-kicker">PRIVACY</span>
          <h3 class="card-title">这份信息去了哪里？</h3>
          <p>没有去任何地方。所有计算在浏览器内完成，不写入 URL、不上传服务器、不使用统计脚本；刷新页面即清除输入。</p>
          <div class="report-contents">
            <span><i data-lucide="check" aria-hidden="true"></i>贫血状态</span>
            <span><i data-lucide="check" aria-hidden="true"></i>指标位置</span>
            <span><i data-lucide="check" aria-hidden="true"></i>证据缺口</span>
            <span><i data-lucide="check" aria-hidden="true"></i>安全提醒</span>
          </div>
        </aside>
      </div>
    `;
    return renderTabPanel('report', '就医摘要', content, false);
  }

  function renderReportPaper(result) {
    const top = result.primary;
    const metricItems = [
      ['HGB', result.input.hb, 'g/L'],
      ['MCV', result.input.mcv, 'fL'],
      ['MCH', result.input.mch, 'pg'],
      ['RDW', result.input.rdw, '%']
    ];
    const statusLine = result.anemia.present
      ? `${result.anemia.severity.label} · ${result.morphology.label}`
      : `未达到贫血阈值 · ${result.morphology.label}`;
    const directionLine = !top
      ? '本次未触发贫血方向排序。'
      : top.id === 'other'
        ? `暂不能定型；现有资料更提示需要进一步评估。`
        : `优先评估：${top.name}。证据把握：${result.confidence.label}。`;
    const tests = result.tests.slice(0, 4).map(test => test.label);
    const safeLine = result.doNot[0] || '不要在医生确认原因前自行用药。';

    return `
      <div class="report-paper">
        <div class="report-paper-top">
          <div class="report-paper-brand">
            <span class="report-paper-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.8c-3 3.7-4.9 6.2-4.9 8.8a4.9 4.9 0 1 0 9.8 0c0-2.6-1.9-5.1-4.9-8.8Z" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12.6" r="1.35" fill="currentColor"/></svg>
            </span>
            <div><strong>HemoLens.</strong><span>anemia triage summary</span></div>
          </div>
          <div class="report-paper-meta">ADULT CBC · NON-DIAGNOSTIC<br>LOCAL · ${esc(formatTime(result.meta.generatedAt))}</div>
        </div>
        <h4>${esc(result.narrative.headline)}</h4>
        <p class="rp-sub">${esc(sexLabel(result.input.sex))} · ${esc(result.input.age)} 岁${result.input.pregnant ? ' · 妊娠期' : ''} · ${esc(statusLine)}</p>
        <div class="rp-status"><span>${esc(result.anemia.severity.label)}</span><span>${esc(result.morphology.label)}</span>${result.cytopenias.any ? `<span>${esc(result.cytopenias.labels.join('、'))}</span>` : ''}<span>${top ? `证据把握：${esc(result.confidence.label)}` : '本次无需贫血分型'}</span><span>${esc(result.urgency.label)}</span>${state.exampleId ? '<span>教学示例 · 合成数据</span>' : ''}</div>
        <div class="rp-metrics">
          ${metricItems.map(([code, value, unit]) => `<div class="rp-metric"><span>${code}</span><strong>${esc(formatNumber(value))} <small>${unit}</small></strong></div>`).join('')}
        </div>
        <div class="rp-section"><div class="rp-section-label">ASSESSMENT</div><p>${esc(result.narrative.summary)}</p></div>
        <div class="rp-section"><div class="rp-section-label">DIRECTION · NOT A DIAGNOSIS</div><p>${esc(directionLine)} 证据匹配指数 ${top ? `${esc(top.score)} / 100（非概率）` : '不适用'}。</p></div>
        <div class="rp-section"><div class="rp-section-label">DISCUSS WITH A CLINICIAN</div><div class="rp-mini-list">${tests.length ? tests.map(item => `<span>· ${esc(item)}</span>`).join('') : '<span>· 本次未触发额外检查建议，请按医生常规随访。</span>'}</div></div>
        <div class="rp-section"><div class="rp-section-label">SAFETY</div><p>${esc(safeLine)}</p></div>
        <div class="rp-foot"><span>仅供健康教育与就医沟通，不构成诊断或处方。</span><span>MODEL V${esc(result.meta.version)} · ADULT ONLY</span></div>
      </div>
    `;
  }

  /* ---------------------------------------------------------------------- */
  /* Evidence helpers                                                       */
  /* ---------------------------------------------------------------------- */

  function conditionShortName(id) {
    return ENGINE.CONDITIONS[id]?.shortName || id;
  }

  function sortEvidenceForPreview(evidence) {
    return [...evidence].sort((a, b) => {
      if (Boolean(a.directFor) !== Boolean(b.directFor)) return a.directFor ? -1 : 1;
      if (Boolean(a.important) !== Boolean(b.important)) return a.important ? -1 : 1;
      const weightA = Math.max(0, ...Object.values(a.effects || {}));
      const weightB = Math.max(0, ...Object.values(b.effects || {}));
      return weightB - weightA;
    });
  }

  function groupEvidence(evidence) {
    const groups = [];
    const map = new Map();
    for (const item of evidence) {
      const name = item.group || '其他线索';
      if (!map.has(name)) {
        const group = { name, items: [] };
        map.set(name, group);
        groups.push(group);
      }
      map.get(name).items.push(item);
    }
    return groups;
  }

  function renderEffectChips(entry, full) {
    const effects = entry.effects || {};
    const positive = Object.entries(effects)
      .filter(([, weight]) => weight > 0)
      .sort((a, b) => b[1] - a[1])
      .slice(0, full ? 3 : 2);
    const negative = Object.entries(effects)
      .filter(([, weight]) => weight <= -5)
      .sort((a, b) => a[1] - b[1])
      .slice(0, full ? 1 : 0);
    if (!positive.length && !negative.length) return '';
    return `<div class="effect-chips">${positive.map(([id]) => `
      <span class="effect-chip is-positive" title="支持${esc(conditionShortName(id))}方向"><i data-lucide="arrow-up-right" aria-hidden="true"></i>支持 ${esc(conditionShortName(id))}</span>
    `).join('')}${negative.map(([id]) => `
      <span class="effect-chip is-negative" title="削弱${esc(conditionShortName(id))}方向"><i data-lucide="arrow-down-right" aria-hidden="true"></i>削弱 ${esc(conditionShortName(id))}</span>
    `).join('')}</div>`;
  }

  /* ---------------------------------------------------------------------- */
  /* Indicator geometry                                                     */
  /* ---------------------------------------------------------------------- */

  function indicatorGeometry(indicator) {
    const domains = {
      hb: { min: 0, max: Math.max(180, indicator.normalLow ? indicator.normalLow + 50 : 180) },
      mcv: { min: 50, max: 130 },
      mch: { min: 15, max: 45 },
      rdw: { min: 8, max: 25 },
      wbc: { min: 0, max: 20 },
      plt: { min: 0, max: 600 }
    };
    const domain = domains[indicator.key] || { min: 0, max: Math.max(1, Number(indicator.value) * 2) };
    const clampPercent = value => Math.max(1, Math.min(99, ((value - domain.min) / (domain.max - domain.min)) * 100));
    let band = null;
    if (indicator.normalLow != null) {
      const low = clampPercent(indicator.normalLow);
      const high = indicator.normalHigh != null ? clampPercent(indicator.normalHigh) : 100;
      band = { left: low, width: Math.max(1, high - low) };
    }
    return {
      marker: indicator.value == null ? null : clampPercent(indicator.value),
      band,
      leftLabel: formatNumber(domain.min),
      rightLabel: formatNumber(domain.max)
    };
  }

  function cbcZone(mcv, rdw) {
    const highRdw = rdw != null && rdw > ENGINE.REFERENCE.rdw.high;
    if (mcv < ENGINE.REFERENCE.mcv.low) {
      return highRdw
        ? { id: 'micro-high', name: '小细胞 · RDW 高', detail: '缺铁、混合性缺乏或溶血等都可能出现；不是诊断。' }
        : { id: 'micro-normal', name: '小细胞 · RDW 不高', detail: '地贫特征和缺铁早期都可能出现，需要铁代谢和家族史进一步区分。' };
    }
    if (mcv > ENGINE.REFERENCE.mcv.high) {
      return highRdw
        ? { id: 'macro-high', name: '大细胞 · RDW 高', detail: '巨幼细胞性贫血、酒精、肝病或其他大细胞原因都可能出现。' }
        : { id: 'macro-normal', name: '大细胞 · RDW 不高', detail: '需要结合 B12、叶酸、甲状腺、肝脏和药物因素解释。' };
    }
    return highRdw
      ? { id: 'normo-high', name: '正细胞 · RDW 高', detail: '溶血、失血、肾病或混合性缺乏等可见；需要进一步检查。' }
      : { id: 'normo-normal', name: '正细胞 · RDW 正常', detail: '本次未见明显大小差异增大，但仍需结合其他指标。' };
  }

  function describeCbcMap(result, zone) {
    return `血常规形态学散点图。本次 MCV ${formatNumber(result.input.mcv)} fL，RDW ${formatNumber(result.input.rdw)}%。位于${zone.name}区域：${zone.detail}`;
  }

  function renderCbcTable(result, zone) {
    return `
      <div class="chart-table" id="chart-table-cbc-map" aria-hidden="true">
        <div class="chart-table-head"><span>MCV × RDW · 数据视图</span><span>数值模式</span></div>
        <div class="chart-table-scroll">
          <table>
            <caption class="sr-only">血常规 MCV 与 RDW 位置及区域解释</caption>
            <thead><tr><th scope="col">项目</th><th scope="col" class="num">本次</th><th scope="col">解释</th></tr></thead>
            <tbody>
              <tr><td>MCV</td><td class="num">${esc(formatNumber(result.input.mcv))} fL</td><td>${result.morphology.category === '小细胞' ? '低于 80 fL，小细胞性' : result.morphology.category === '大细胞' ? '高于 100 fL，大细胞性' : '80–100 fL，正细胞性'}</td></tr>
              <tr><td>RDW-CV</td><td class="num">${esc(formatNumber(result.input.rdw))}%</td><td>${result.input.rdw > ENGINE.REFERENCE.rdw.high ? '高于约 14.5%，红细胞大小差异增大' : '未高于约 14.5%'}</td></tr>
              <tr><td>所在区域</td><td>${esc(zone.name)}</td><td>${esc(zone.detail)}</td></tr>
              <tr><td>参考带</td><td>MCV 80–100 fL</td><td>RDW 参考上限约 14.5%；不同实验室可能不同。</td></tr>
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  function renderDiffTable(result) {
    return `
      <div class="chart-table" id="chart-table-diff" aria-hidden="true">
        <div class="chart-table-head"><span>证据匹配指数 · 数据视图</span><span>非概率，0–100</span></div>
        <div class="chart-table-scroll">
          <table>
            <caption class="sr-only">各贫血方向的证据匹配指数、是否具有直接证据及主要支持线索</caption>
            <thead><tr><th scope="col">方向</th><th scope="col" class="num">指数</th><th scope="col">直接证据</th><th scope="col">主要支持线索</th></tr></thead>
            <tbody>
              ${result.differential.map(item => `
                <tr>
                  <td>${esc(item.name)}</td>
                  <td class="num">${esc(item.score)}</td>
                  <td>${item.direct ? '有' : '无'}</td>
                  <td>${esc(item.supports.length ? item.supports.slice(0, 2).join('；') : '—')}</td>
                </tr>
              `).join('')}
            </tbody>
          </table>
        </div>
      </div>
    `;
  }

  /* ---------------------------------------------------------------------- */
  /* Tabs and chart tables                                                  */
  /* ---------------------------------------------------------------------- */

  function setupResultInteractions() {
    dom.resultMain.addEventListener('click', event => {
      const tab = event.target.closest('.result-tab');
      if (tab) {
        switchTab(tab.dataset.tab, { focus: false });
        return;
      }
      const goto = event.target.closest('[data-goto]');
      if (goto) {
        switchTab(goto.dataset.goto, { focus: true });
        return;
      }
      const tableButton = event.target.closest('[data-chart-table]');
      if (tableButton) {
        toggleChartTable(tableButton);
        return;
      }
      const action = event.target.closest('[data-action]');
      if (!action) return;
      if (action.dataset.action === 'print') triggerPrint();
      if (action.dataset.action === 'copy-summary') copySummary();
      if (action.dataset.action === 'copy-questions') copyQuestions();
      if (action.dataset.action === 'edit') returnToForm();
    });

    dom.resultMain.addEventListener('keydown', event => {
      const tab = event.target.closest('.result-tab');
      if (!tab) return;
      const tabs = Array.from(dom.resultMain.querySelectorAll('.result-tab'));
      const index = tabs.indexOf(tab);
      let nextIndex = null;
      if (event.key === 'ArrowRight') nextIndex = (index + 1) % tabs.length;
      else if (event.key === 'ArrowLeft') nextIndex = (index - 1 + tabs.length) % tabs.length;
      else if (event.key === 'Home') nextIndex = 0;
      else if (event.key === 'End') nextIndex = tabs.length - 1;
      if (nextIndex == null) return;
      event.preventDefault();
      const next = tabs[nextIndex];
      switchTab(next.dataset.tab, { focus: true });
    });
  }

  function switchTab(tabId, options = {}) {
    if (!tabId || !document.getElementById(`result-panel-${tabId}`)) return;
    state.activeTab = tabId;
    const tabs = Array.from(dom.resultMain.querySelectorAll('.result-tab'));
    tabs.forEach(tab => {
      const active = tab.dataset.tab === tabId;
      tab.classList.toggle('is-active', active);
      tab.setAttribute('aria-selected', active ? 'true' : 'false');
      tab.tabIndex = active ? 0 : -1;
      if (active && options.focus) tab.focus({ preventScroll: true });
    });
    dom.resultMain.querySelectorAll('.result-panel').forEach(panel => {
      const active = panel.id === `result-panel-${tabId}`;
      panel.classList.toggle('is-active', active);
      panel.hidden = !active;
    });
    window.requestAnimationFrame(() => {
      ensureChartsForTab(tabId);
      if (options.focus) {
        const panel = document.getElementById(`result-panel-${tabId}`);
        if (panel) panel.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
      }
    });
  }

  function toggleChartTable(button) {
    const id = button.dataset.chartTable;
    const table = document.getElementById(`chart-table-${id}`);
    if (!table) return;
    const open = !table.classList.contains('is-open');
    table.classList.toggle('is-open', open);
    table.setAttribute('aria-hidden', open ? 'false' : 'true');
    button.setAttribute('aria-expanded', open ? 'true' : 'false');
    const label = button.querySelector('span');
    if (label) label.textContent = open ? '收起表' : '数据表';
  }

  /* ---------------------------------------------------------------------- */
  /* ECharts                                                                */
  /* ---------------------------------------------------------------------- */

  function ensureChartsForTab(tabId) {
    if (!dom.resultView || dom.resultView.hidden) return;
    if (tabId === 'overview') initCbcChart();
    if (tabId === 'evidence') initDiffChart();
  }

  function chartColors() {
    return {
      surface: cssToken('--surface'),
      surfaceSoft: cssToken('--surface-soft'),
      ink: cssToken('--ink'),
      inkSoft: cssToken('--ink-soft'),
      muted: cssToken('--muted'),
      faint: cssToken('--faint'),
      line: cssToken('--line'),
      lineStrong: cssToken('--line-strong'),
      wine: cssToken('--wine'),
      wineSoft: cssToken('--wine-soft'),
      wineFaint: cssToken('--wine-faint'),
      tealSoft: cssToken('--teal-soft'),
      infoSoft: cssToken('--info-soft'),
      goldSoft: cssToken('--gold-soft'),
      font: cssToken('--font-sans') || 'sans-serif'
    };
  }

  function baseChartText(color) {
    return { color, fontFamily: chartColors().font, fontSize: 10 };
  }

  function initChart(holder, option) {
    if (!holder || !window.echarts) return null;
    const id = holder.id;
    let chart = state.charts.get(id);
    if (!chart || chart.isDisposed()) {
      if (chart) chart.dispose();
      chart = window.echarts.init(holder, null, { renderer: 'canvas' });
      state.charts.set(id, chart);
    }
    chart.setOption(option, true);
    chart.resize();
    return chart;
  }

  function initCbcChart() {
    const holder = document.getElementById('chart-cbc-map');
    if (!holder || !state.currentResult) return;
    const result = state.currentResult;
    if (result.input.rdw == null) return;
    const colors = chartColors();
    const mcv = result.input.mcv;
    const rdw = result.input.rdw;
    const low = mcv < ENGINE.REFERENCE.mcv.low;
    const high = mcv > ENGINE.REFERENCE.mcv.high;
    const highRdw = rdw > ENGINE.REFERENCE.rdw.high;
    const zoneId = low ? (highRdw ? 'micro-high' : 'micro-normal')
      : high ? (highRdw ? 'macro-high' : 'macro-normal')
        : (highRdw ? 'normo-high' : 'normo-normal');

    const xMin = Math.min(55, Math.floor(mcv / 10) * 10);
    const xMax = Math.max(125, Math.ceil(mcv / 10) * 10 + 5);
    const yMin = Math.min(10, Math.floor(rdw) - 1);
    const yMax = Math.max(22, Math.ceil(rdw) + 2);
    const plotMcv = Math.max(xMin + 1, Math.min(xMax - 1, mcv));
    const plotRdw = Math.max(yMin + 0.2, Math.min(yMax - 0.2, rdw));
    const rdwHighLine = ENGINE.REFERENCE.rdw.high;
    const zone = cbcZone(mcv, rdw);

    const area = (xA, xB, yA, yB, name, current) => ([
      {
        name,
        xAxis: xA,
        yAxis: yA,
        itemStyle: {
          color: current ? colors.wineSoft : colors.surfaceSoft,
          opacity: current ? 0.8 : 0.42,
          borderColor: 'transparent',
          borderWidth: 0
        },
        label: { show: true, position: 'insideTop', distance: 8 }
      },
      { xAxis: xB, yAxis: yB }
    ]);

    const areas = [
      area(xMin, ENGINE.REFERENCE.mcv.low, rdwHighLine, yMax, '小细胞\nRDW 高', zoneId === 'micro-high'),
      area(xMin, ENGINE.REFERENCE.mcv.low, yMin, rdwHighLine, '小细胞\nRDW 不高', zoneId === 'micro-normal'),
      area(ENGINE.REFERENCE.mcv.low, ENGINE.REFERENCE.mcv.high, rdwHighLine, yMax, '正细胞\nRDW 高', zoneId === 'normo-high'),
      area(ENGINE.REFERENCE.mcv.high, xMax, rdwHighLine, yMax, '大细胞\nRDW 高', zoneId === 'macro-high')
    ];

    const option = {
      animationDuration: 650,
      textStyle: { fontFamily: colors.font, color: colors.muted },
      grid: { left: 8, right: 18, top: 24, bottom: 8, containLabel: true },
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: colors.surface,
        borderColor: colors.line,
        borderWidth: 1,
        padding: [10, 13],
        textStyle: { color: colors.inkSoft, fontSize: 12.5, fontFamily: colors.font },
        extraCssText: 'border-radius:8px;box-shadow:0 5px 20px rgba(43,17,27,.14);line-height:1.6;',
        formatter: () => `<strong style="color:${colors.ink};font-weight:650;">本次位置</strong><br>MCV ${esc(formatNumber(mcv))} fL · RDW ${esc(formatNumber(rdw))}%<br><span style="color:${colors.muted};">${esc(zone.name)}：${esc(zone.detail)}</span>`
      },
      xAxis: {
        type: 'value',
        min: xMin,
        max: xMax,
        axisLine: { show: false },
        axisTick: { show: false },
        interval: 10,
        axisLabel: { color: colors.muted, fontSize: 11.5, fontFamily: colors.font, hideOverlap: true },
        splitLine: { lineStyle: { color: colors.line, type: 'dashed', opacity: 0.55 } }
      },
      yAxis: {
        type: 'value',
        min: yMin,
        max: yMax,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: colors.muted, fontSize: 11.5, fontFamily: colors.font, hideOverlap: true },
        splitLine: { lineStyle: { color: colors.line, type: 'dashed', opacity: 0.55 } }
      },
      series: [{
        type: 'scatter',
        data: [{ value: [plotMcv, plotRdw], zone }],
        symbolSize: 19,
        itemStyle: {
          color: colors.wine,
          borderColor: colors.surface,
          borderWidth: 3,
          shadowBlur: 10,
          shadowColor: 'rgba(137,46,69,.22)'
        },
        label: {
          show: true,
          position: 'top',
          distance: 9,
          formatter: '本次',
          color: colors.wine,
          fontSize: 12.5,
          fontWeight: 650,
          fontFamily: colors.font
        },
        emphasis: { scale: 1.15 },
        markArea: {
          silent: true,
          label: {
            color: colors.faint,
            fontSize: 10.5,
            lineHeight: 16,
            fontFamily: colors.font,
            fontWeight: 500
          },
          data: areas
        },
        markLine: {
          silent: true,
          symbol: 'none',
          label: {
            show: true,
            color: colors.faint,
            fontSize: 10,
            fontFamily: colors.font,
            formatter: params => params.value
          },
          lineStyle: { color: colors.lineStrong, type: 'dashed', width: 1 },
          data: [
            { xAxis: ENGINE.REFERENCE.mcv.low, label: { formatter: '80' } },
            { xAxis: ENGINE.REFERENCE.mcv.high, label: { formatter: '100' } },
            { yAxis: rdwHighLine, label: { show: false } }
          ]
        }
      }]
    };
    initChart(holder, option);
  }

  function initDiffChart() {
    const holder = document.getElementById('chart-diff');
    if (!holder || !state.currentResult) return;
    const result = state.currentResult;
    if (!result.primary) return;
    const colors = chartColors();
    const items = [...result.differential].reverse();
    const primaryId = result.primary.id;

    const option = {
      animationDuration: 600,
      textStyle: { fontFamily: colors.font, color: colors.muted },
      grid: { left: 6, right: 32, top: 18, bottom: 6, containLabel: true },
      tooltip: {
        trigger: 'item',
        confine: true,
        backgroundColor: colors.surface,
        borderColor: colors.line,
        borderWidth: 1,
        padding: [10, 13],
        textStyle: { color: colors.inkSoft, fontSize: 12.5, fontFamily: colors.font },
        extraCssText: 'border-radius:8px;box-shadow:0 5px 20px rgba(43,17,27,.14);line-height:1.6;',
        formatter: params => {
          const item = params.data;
          return `<strong style="color:${colors.ink};font-weight:650;">${esc(item.name)}</strong><br>证据匹配指数：${esc(item.value)} / 100 <span style="color:${colors.muted};">（非概率）</span><br>直接证据：${item.direct ? '有' : '无'}<br><span style="color:${colors.muted};">${esc(item.supports.length ? `支持线索：${item.supports.slice(0, 2).join('；')}` : '暂无单独列出的支持线索')}</span>`;
        }
      },
      xAxis: {
        type: 'value',
        min: 0,
        max: 105,
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: { color: colors.faint, fontSize: 10.5, fontFamily: colors.font, hideOverlap: true },
        splitLine: { lineStyle: { color: colors.line, type: 'dashed', opacity: 0.55 } }
      },
      yAxis: {
        type: 'category',
        data: items.map(item => item.shortName),
        axisLine: { show: false },
        axisTick: { show: false },
        axisLabel: {
          color: colors.muted,
          fontSize: 11.5,
          fontFamily: colors.font,
          fontWeight: 500
        }
      },
      series: [{
        type: 'bar',
        barWidth: 17,
        showBackground: true,
        backgroundStyle: {
          color: colors.surfaceSoft,
          borderRadius: [0, 4, 4, 0]
        },
        data: items.map(item => ({
          value: item.score,
          name: item.name,
          direct: item.direct,
          supports: item.supports || [],
          itemStyle: {
            color: item.id === primaryId ? colors.wine : colors.lineStrong,
            borderRadius: [0, 4, 4, 0]
          },
          label: {
            show: true,
            position: 'right',
            distance: 6,
            color: item.id === primaryId ? colors.wine : colors.muted,
            fontSize: 11,
            fontWeight: item.id === primaryId ? 650 : 500,
            fontFamily: colors.font,
            formatter: '{c}'
          }
        })),
        labelLine: { show: false }
      }]
    };
    initChart(holder, option);
  }

  function disposeCharts() {
    for (const chart of state.charts.values()) {
      try { if (chart && !chart.isDisposed()) chart.dispose(); } catch { /* Chart cleanup is best-effort. */ }
    }
    state.charts.clear();
  }

  function resizeCharts() {
    for (const chart of state.charts.values()) {
      try { if (chart && !chart.isDisposed()) chart.resize(); } catch { /* Ignore transient resize errors. */ }
    }
  }

  /* ---------------------------------------------------------------------- */
  /* Toolbar actions                                                        */
  /* ---------------------------------------------------------------------- */

  function setupToolbar() {
    if (dom.editButton) dom.editButton.addEventListener('click', returnToForm);
    if (dom.clearButton) dom.clearButton.addEventListener('click', handleClear);
    if (dom.copyButton) dom.copyButton.addEventListener('click', copySummary);
    if (dom.exportButton) dom.exportButton.addEventListener('click', exportResultJson);
    if (dom.printButton) dom.printButton.addEventListener('click', triggerPrint);

    window.addEventListener('resize', debounce(resizeCharts, 160));
    window.addEventListener('beforeprint', () => {
      if (!dom.printRoot) return;
      if (!state.currentResult) {
        dom.printRoot.innerHTML = renderPrintPlaceholder();
        state.printPlaceholderActive = true;
      } else if (!dom.printRoot.innerHTML.trim()) {
        dom.printRoot.innerHTML = renderPrintSheet(state.currentResult);
      }
      dom.printRoot.setAttribute('aria-hidden', 'false');
    });
    window.addEventListener('afterprint', () => {
      if (!dom.printRoot) return;
      dom.printRoot.setAttribute('aria-hidden', 'true');
      if (state.printPlaceholderActive) {
        dom.printRoot.innerHTML = '';
        state.printPlaceholderActive = false;
      }
      document.title = state.currentResult ? '贫血分诊结果 · HemoLens' : BASE_TITLE;
    });
  }

  function handleClear() {
    if (!state.currentResult) return;
    if (!dom.clearButton.classList.contains('is-confirming')) {
      dom.clearButton.classList.add('is-confirming');
      const label = dom.clearButton.querySelector('span');
      if (label) label.textContent = '再次点击确认';
      dom.clearButton.setAttribute('aria-label', '再次点击确认清除全部输入');
      window.clearTimeout(state.clearTimer);
      state.clearTimer = window.setTimeout(() => cancelClearConfirmation(), 4500);
      toast('再次点击“清除数据”即可清空本页输入。');
      return;
    }
    cancelClearConfirmation();
    resetForm();
    state.currentResult = null;
    dom.printRoot.innerHTML = '';
    returnToForm({ reset: true });
    toast('已清除本页输入和结果。');
  }

  function cancelClearConfirmation() {
    window.clearTimeout(state.clearTimer);
    state.clearTimer = null;
    if (!dom.clearButton) return;
    dom.clearButton.classList.remove('is-confirming');
    const label = dom.clearButton.querySelector('span');
    if (label) label.textContent = '清除数据';
    dom.clearButton.setAttribute('aria-label', '清除本页输入和结果');
  }

  function resetForm() {
    dom.form.reset();
    state.exampleId = null;
    clearAllErrors();
    setHbUnit('g/L', { convert: false });
    state.hbUnit = 'g/L';
    updateUnitButtons();
    updateSexUI();
    updateCounts();
    updateHbLive();
    if (dom.labsPanel) dom.labsPanel.open = false;
    if (dom.cluesPanel) dom.cluesPanel.open = false;
  }

  function returnToForm(options = {}) {
    cancelClearConfirmation();
    closeDemoMenu();
    disposeCharts();
    state.currentResult = null;
    dom.resultView.hidden = true;
    dom.homeView.hidden = false;
    dom.printRoot.innerHTML = '';
    document.body.classList.remove('result-mode');
    document.title = BASE_TITLE;
    if (window.location.hash && window.location.hash !== '#/tool') {
      window.history.replaceState(null, '', '#/tool');
    }
    if (!options.reset) window.scrollTo(0, 0);
    window.requestAnimationFrame(() => {
      const first = dom.form.querySelector('input[name="sex"]:checked') || dom.hb;
      if (first) first.focus({ preventScroll: true });
      if (dom.tool) dom.tool.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' });
    });
  }

  function copySummary() {
    if (!state.currentResult) return;
    const text = buildSummaryText(state.currentResult);
    copyText(text)
      .then(() => {
        markCopied(dom.copyButton);
        toast('摘要已复制到剪贴板。未上传到任何服务器。');
      })
      .catch(() => toast('复制失败，请检查浏览器剪贴板权限；也可以使用“打印 / 导出 PDF”。', 'error'));
  }

  function exportResultJson() {
    if (!state.currentResult) return;
    const payload = {
      ...state.currentResult,
      exportedAt: new Date().toISOString(),
      exportedBy: 'HemoLens · 本地导出',
      notice: '本文件由 HemoLens 在浏览器内生成，未上传服务器；结果仅供健康教育与就医沟通，不构成诊断。'
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
    const link = document.createElement('a');
    link.href = url;
    link.download = `hemolens-result-${stamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast('结构化结果已导出为 JSON，文件只保存在本机。');
  }

  function copyQuestions() {
    if (!state.currentResult) return;
    const text = `我想和医生讨论以下问题：\n${state.currentResult.questions.map((question, index) => `${index + 1}. ${question}`).join('\n')}\n\n（由 HemoLens 根据本次血常规输入生成；仅供就医沟通。）`;
    copyText(text)
      .then(() => toast('问题清单已复制。'))
      .catch(() => toast('复制失败，请检查浏览器剪贴板权限。', 'error'));
  }

  function copyText(text) {
    const legacyCopy = () => new Promise((resolve, reject) => {
      try {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '0';
        area.style.left = '0';
        area.style.width = '1px';
        area.style.height = '1px';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.focus();
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        ok ? resolve() : reject(new Error('copy failed'));
      } catch (error) {
        reject(error);
      }
    });

    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(legacyCopy);
    }
    return legacyCopy();
  }

  function markCopied(button) {
    if (!button) return;
    const label = button.querySelector('span');
    if (!label) return;
    const original = label.textContent;
    label.textContent = '已复制';
    window.setTimeout(() => { label.textContent = original; }, 2200);
  }

  function buildSummaryText(result) {
    const top = result.primary;
    const evidence = sortEvidenceForPreview(result.evidence).slice(0, 4);
    const tests = result.tests.slice(0, 6);
    const missing = result.missingData.slice(0, 4);
    const profile = `${sexLabel(result.input.sex)}，${result.input.age} 岁${result.input.pregnant ? '，妊娠期' : ''}`;
    const anemiaLine = result.anemia.present
      ? `${result.anemia.severity.label}（血红蛋白 ${formatNumber(result.input.hb)} g/L；${result.anemia.thresholdReason} ${result.anemia.threshold} g/L）`
      : `未达到贫血阈值（血红蛋白 ${formatNumber(result.input.hb)} g/L；${result.anemia.thresholdReason} ${result.anemia.threshold} g/L）`;
    const directionLine = top
      ? `${top.name}，证据把握：${result.confidence.label}，证据匹配指数 ${top.score}/100（非患病概率）`
      : '本次未触发贫血方向排序';
    const lines = [
      `${state.exampleId ? '【教学示例 · 合成数据】\n' : ''}HemoLens 贫血分诊摘要（非诊断）`,
      `生成时间：${formatTime(result.meta.generatedAt)}`,
      '',
      `基本情况：${profile}`,
      `贫血状态：${anemiaLine}`,
      `形态学：MCV ${formatNumber(result.input.mcv)} fL，${result.morphology.label}${result.input.mch != null ? `，MCH ${formatNumber(result.input.mch)} pg` : ''}${result.input.rdw != null ? `，RDW ${formatNumber(result.input.rdw)}%` : ''}`,
      ...(result.cytopenias.any ? [`其他血细胞：${result.cytopenias.labels.join('和')}，需要医生结合完整血常规解释。`] : []),
      `优先方向：${directionLine}`,
      `就医优先级：${result.urgency.label}。${result.urgency.detail}`,
      '',
      '主要依据：',
      ...(evidence.length ? evidence.map(item => `· ${item.title}：${item.detail}`) : ['· 本次没有形成额外证据条目。']),
      '',
      '建议与医生讨论的检查：',
      ...(tests.length ? tests.map(test => `· ${test.label}｜${priorityMeta(test.priority).label}`) : ['· 本次未触发额外检查建议；请按医生常规随访。']),
      '',
      '仍然缺少的信息：',
      ...(missing.length ? missing.map(item => `· ${item.label}：${item.detail}`) : ['· 现有输入未触发关键缺口提示，但不等于已完成病因评估。']),
      '',
      '安全提醒：',
      `· ${result.doNot[0] || '不要在医生确认原因前自行用药。'}`,
      '· 本摘要由规则 + 证据加权的决策支持原型生成，未经临床验证，不构成诊断、处方或治疗建议；请把完整化验单和症状带给医生。',
      '',
      'HemoLens v1.0 · 本地生成 · 无数据上传'
    ];
    return lines.join('\n');
  }

  function triggerPrint() {
    if (!state.currentResult) return;
    if (!dom.printRoot.innerHTML.trim()) dom.printRoot.innerHTML = renderPrintSheet(state.currentResult);
    document.title = 'HemoLens 贫血分诊摘要';
    window.print();
  }

  /* ---------------------------------------------------------------------- */
  /* Print summary                                                          */
  /* ---------------------------------------------------------------------- */

  function renderPrintPlaceholder() {
    return `
      <article class="print-sheet">
        <header class="pr-head">
          <div class="pr-brand">
            <span class="pr-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.6C9.1 7.3 7.2 9.8 7.2 12.3a4.8 4.8 0 1 0 9.6 0c0-2.5-1.9-5-4.8-8.7Z" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12.4" r="1.25" fill="currentColor"/></svg>
            </span>
            <div><strong>HemoLens.</strong><span>ANEMIA TRIAGE STUDIO</span></div>
          </div>
          <div class="pr-meta"><strong>成人血常规解释摘要</strong><span>本地计算 · 无数据上传</span><span>${esc(formatTime())}</span></div>
        </header>
        <div class="pr-title">
          <span class="pr-eyebrow">PRINT SUMMARY · ADULT CBC</span>
          <h1>尚未生成分析结果</h1>
          <p>请回到浏览器，完成血常规输入并点击“读出血常规的方向”，然后再打印或另存为 PDF。页面上的所有推算均在本机完成，不会上传或保存血常规数据。</p>
        </div>
        <section class="pr-section">
          <h2>使用提示</h2>
          <ol class="pr-numbered">
            <li><strong>填写至少四项必填信息</strong><span>生理性别、年龄、血红蛋白与 MCV。</span></li>
            <li><strong>按需补充化验</strong><span>铁蛋白、TSAT、B12、叶酸、网织红细胞和溶血指标能提高解释的完整度。</span></li>
            <li><strong>生成结果后再打印</strong><span>打印内容会包含指标表、优先方向、证据缺口、检查讨论点与安全提醒。</span></li>
          </ol>
        </section>
        <section class="pr-section pr-emergency">
          <h2>安全提醒</h2>
          <p>如果出现胸痛、晕厥、静息呼吸困难、意识改变、呕血、黑便或大量出血，请不要等待在线分析，立即联系急救服务或前往急诊。</p>
        </section>
      </article>
    `;
  }

  function renderPrintSheet(result) {
    const top = result.primary;
    const evidence = sortEvidenceForPreview(result.evidence).slice(0, 3);
    const tests = result.tests.slice(0, 7);
    const missing = result.missingData;
    const profile = `${sexLabel(result.input.sex)} · ${result.input.age} 岁${result.input.pregnant ? ' · 妊娠期' : ''}`;
    const status = result.anemia.present ? result.anemia.severity.label : '未达到贫血阈值';
    const directionText = !top
      ? '本次未触发贫血方向排序。血常规未达到成人贫血阈值，MCV 位于正细胞范围。'
      : top.id === 'other'
        ? '现有资料不足以支持一个明确方向，需要结合后续检查与医生判断。'
        : `在现有资料下，${top.name}是相对更值得优先评估的方向。`;
    const metricRows = [
      ['HGB', result.input.hb, 'g/L', status],
      ['MCV', result.input.mcv, 'fL', result.morphology.category + '性'],
      ['MCH', result.input.mch, 'pg', result.input.mch == null ? '未提供' : result.input.mch < ENGINE.REFERENCE.mch.low ? '低色素性' : '参考范围内'],
      ['RDW-CV', result.input.rdw, '%', result.input.rdw == null ? '未提供' : result.input.rdw > ENGINE.REFERENCE.rdw.high ? '增高' : '未增高'],
      ['WBC', result.input.wbc, '×10⁹/L', result.input.wbc == null ? '未提供' : result.cytopenias.wbcLow ? '偏低' : '参考范围内'],
      ['PLT', result.input.plt, '×10⁹/L', result.input.plt == null ? '未提供' : result.cytopenias.pltLow ? '偏低' : '参考范围内']
    ];

    return `
      <article class="print-sheet">
        <header class="pr-head">
          <div class="pr-brand">
            <span class="pr-logo" aria-hidden="true">
              <svg viewBox="0 0 24 24" fill="none"><path d="M12 3.6C9.1 7.3 7.2 9.8 7.2 12.3a4.8 4.8 0 1 0 9.6 0c0-2.5-1.9-5-4.8-8.7Z" stroke="currentColor" stroke-width="1.4"/><circle cx="12" cy="12.4" r="1.25" fill="currentColor"/></svg>
            </span>
            <div><strong>HemoLens.</strong><span>ANEMIA TRIAGE STUDIO</span></div>
          </div>
          <div class="pr-meta"><strong>成人血常规解释摘要 · 非诊断报告</strong><span>模型 v${esc(result.meta.version)} · 本地生成</span><span>${esc(formatTime(result.meta.generatedAt))}</span>${state.exampleId ? '<span>教学示例 · 合成数据</span>' : ''}</div>
        </header>

        <div class="pr-title">
          <span class="pr-eyebrow">ADULT CBC · EXPLAINABLE TRIAGE · NOT A DIAGNOSIS</span>
          <h1>${esc(result.narrative.headline)}</h1>
          <p>${esc(result.narrative.summary)}</p>
        </div>

        <div class="pr-status">
          <span class="pr-status-strong">${esc(status)}</span>
          <span>${esc(result.morphology.label)}</span>
          ${result.cytopenias.any ? `<span>${esc(result.cytopenias.labels.join('、'))}</span>` : ''}
          <span>${top ? `证据把握：${esc(result.confidence.label)}` : '本次无需贫血分型'}</span>
          <span>${esc(result.urgency.label)}</span>
          <span>${esc(profile)}</span>
          ${state.exampleId ? '<span>教学示例 · 合成数据</span>' : ''}
        </div>

        <div class="pr-grid">
          <section class="pr-block">
            <h2>核心指标</h2>
            <table class="pr-table">
              <thead><tr><th scope="col">指标</th><th scope="col">本次</th><th scope="col">实验室线索</th></tr></thead>
              <tbody>${metricRows.map(([code, value, unit, reading]) => `<tr><td>${esc(code)}</td><td>${esc(formatNumber(value))}${value == null ? '' : ` ${esc(unit)}`}</td><td>${esc(reading)}</td></tr>`).join('')}</tbody>
            </table>
            <p class="pr-small">参考阈值采用 ${esc(result.anemia.thresholdReason)} ${esc(result.anemia.threshold)} g/L；MCV、MCH、RDW 使用常见成人参考范围，具体以原化验单为准。</p>
          </section>
          <section class="pr-block pr-direction">
            <h2>优先评估方向</h2>
            <div class="pr-direction-name">${esc(top ? (top.id === 'other' ? '分型方向尚不明确' : top.name) : '本次无需按贫血分型')}</div>
            <p>${esc(directionText)}</p>
            <div class="pr-score-line"><span>证据匹配指数</span><strong>${top ? `${esc(top.score)} / 100` : '不适用'}</strong></div>
            <div class="pr-score-bar" aria-hidden="true"><span style="width:${top ? Math.max(2, Math.min(100, top.score)) : 0}%"></span></div>
            <p class="pr-small">${top ? `证据把握：${esc(result.confidence.label)}。${esc(result.confidence.reason)} 匹配指数不是患病概率，未经临床验证。` : '本次未触发贫血方向比较，因此没有可用的证据把握或匹配指数。若症状持续或结果变化，请就医。'}</p>
          </section>
        </div>

        <section class="pr-section">
          <h2>主要依据</h2>
          <div class="pr-evidence">
            ${evidence.length ? evidence.map(item => `<div class="pr-evidence-item"><span class="pr-evidence-marker">${item.directFor ? '◆' : '•'}</span><div><strong>${esc(item.title)}</strong>${item.directFor ? `<em>直接支持 ${esc(conditionShortName(item.directFor))}</em>` : ''}<p>${esc(item.detail)}</p></div></div>`).join('') : '<p>本次没有形成额外证据条目。</p>'}
          </div>
        </section>

        ${missing.length ? `<section class="pr-section">
          <h2>还缺什么证据</h2>
          <ul class="pr-two-col">${missing.map(item => `<li><strong>${esc(item.label)}</strong>：${esc(item.detail)}</li>`).join('')}</ul>
        </section>` : ''}

        <section class="pr-section">
          <h2>建议与医生讨论的检查</h2>
          ${tests.length ? `<ol class="pr-numbered">${tests.map(test => `<li><strong>${esc(test.label)}</strong> <em>${esc(priorityMeta(test.priority).label)}</em><span>${esc(test.reason || test.why)}</span></li>`).join('')}</ol>` : `<p>本次未触发额外检查建议；请按医生常规随访。如症状持续或结果变化，请再次就医。</p>`}
          <p class="pr-small">以上为健康教育中的检查方向，不是本工具开具的检查单，也不构成医嘱。</p>
        </section>

        <div class="pr-grid">
          <section class="pr-block">
            <h2>可以问医生</h2>
            <ol class="pr-numbered pr-numbered-compact">
              ${result.questions.slice(0, 3).map(question => `<li>${esc(question)}</li>`).join('')}
            </ol>
          </section>
          <section class="pr-block pr-safety">
            <h2>安全边界</h2>
            <ul class="pr-safety-list">${result.doNot.map(item => `<li>${esc(item)}</li>`).join('')}</ul>
          </section>
        </div>

        <section class="pr-section pr-emergency">
          <h2>出现以下情况，请立即就医</h2>
          <p>${result.emergencySigns.map(esc).join(' · ')}</p>
          <p class="pr-fineprint"><strong>这不是诊断书。</strong> 仅供健康教育与就医沟通，不构成诊断、处方或急救建议。请携带原始化验单与用药清单由医生评估。HemoLens v${esc(result.meta.version)} · 本地计算，不上传、不保存。</p>
        </section>
      </article>
    `;
  }

  /* ---------------------------------------------------------------------- */
  /* Keyboard / misc                                                        */
  /* ---------------------------------------------------------------------- */

  function setupKeyboard() {
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape') return;
      if (state.demoOpen) {
        closeDemoMenu(true);
        return;
      }
      if (dom.clearButton && dom.clearButton.classList.contains('is-confirming')) {
        cancelClearConfirmation();
        toast('已取消清除。');
      }
    });
  }

  function debounce(fn, delay) {
    let timer = null;
    return function debounced(...args) {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => fn.apply(this, args), delay);
    };
  }
})();
