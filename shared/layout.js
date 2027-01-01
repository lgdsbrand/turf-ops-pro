(function (global) {
  'use strict';

  const TABS = [
    { key: 'home', label: 'Dashboard', icon: '🏠', group: 'Operations', href: '../home/index.html' },
    { key: 'map', label: 'US Map & Measure', icon: '🗺️', group: 'Operations', href: '../map/index.html' },
    { key: 'properties', label: 'Client Hub', icon: '🏞️', group: 'Operations', href: '../properties/index.html' },
    { key: 'calendar', label: 'Calendar', icon: '📅', group: 'Operations', href: '../calendar/index.html' },
    { key: 'records', label: 'Records & Programs', icon: '📋', group: 'Operations', href: '../records/index.html' },
    { key: 'calculator', label: 'Calculator', icon: '🌱', group: 'Tools & Stock', href: '../calculator/index.html' },
    { key: 'measurements', label: 'Measurements', icon: '📐', group: 'Tools & Stock', href: '../measurements/index.html' },
    { key: 'inventory', label: 'Inventory', icon: '📦', group: 'Tools & Stock', href: '../inventory/index.html' },
    { key: 'conversion', label: 'Conversion', icon: '⚖️', group: 'Tools & Stock', href: '../conversion/index.html' },
    { key: 'education', label: 'Info & Education', icon: '📚', group: 'Tools & Stock', href: '../education/index.html' }
  ];

  const THEME_PRESETS = [
    { id: 'spraye', name: 'Spraye Clean', desc: 'Crisp white sidebar & vibrant pills', sidebar: '#ffffff', accent: '#16a34a', bg: '#f5f7fb' },
    { id: 'fleetio', name: 'Fleetio Navy', desc: 'Deep navy sidebar & sky accents', sidebar: '#0f2942', accent: '#0284c7', bg: '#f5f7fb' },
    { id: 'fieldcentral', name: 'FieldCentral Green', desc: 'Emerald sidebar & route green', sidebar: '#0b6e39', accent: '#16a34a', bg: '#f5f7fb' },
    { id: 'turfkeeper', name: 'TurfKeeper Forest', desc: 'Dark turf forest & lime green', sidebar: '#132a17', accent: '#3f8f22', bg: '#f5f7fb' }
  ];

  const THEME_KEY = 'turfops_theme_v1';
  const PRESET_KEY = 'turfops_preset_v1';
  const DENSITY_KEY = 'turfops_density_v1';
  const CUSTOM_COLOR_KEY = 'turfops_custom_primary_v1';

  function applyTheme(theme) {
    const mode = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', mode);
    try {
      global.localStorage.setItem(THEME_KEY, mode);
    } catch (e) {}
    const lightBtn = document.getElementById('global-theme-light');
    const darkBtn = document.getElementById('global-theme-dark');
    if (lightBtn && darkBtn) {
      lightBtn.classList.toggle('active', mode === 'light');
      darkBtn.classList.toggle('active', mode === 'dark');
    }
  }

  function applyAppearance(opts) {
    const o = opts || {};
    if (o.theme) applyTheme(o.theme);
    const preset = o.themePreset || 'spraye';
    document.documentElement.setAttribute('data-preset', preset);
    const density = o.uiDensity === 'compact' ? 'compact' : 'comfortable';
    document.documentElement.setAttribute('data-density', density);

    if (o.customPrimary) {
      document.documentElement.style.setProperty('--primary', o.customPrimary);
    } else {
      document.documentElement.style.removeProperty('--primary');
    }

    try {
      global.localStorage.setItem(PRESET_KEY, preset);
      global.localStorage.setItem(DENSITY_KEY, density);
      if (o.customPrimary) global.localStorage.setItem(CUSTOM_COLOR_KEY, o.customPrimary);
      else global.localStorage.removeItem(CUSTOM_COLOR_KEY);
    } catch (e) {}
  }

  try {
    applyAppearance({
      theme: global.localStorage.getItem(THEME_KEY) || 'light',
      themePreset: global.localStorage.getItem(PRESET_KEY) || 'spraye',
      uiDensity: global.localStorage.getItem(DENSITY_KEY) || 'comfortable',
      customPrimary: global.localStorage.getItem(CUSTOM_COLOR_KEY) || ''
    });
  } catch (e) {}

  function escapeHtml(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message) {
    let el = document.getElementById('turf-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'turf-toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () {
      el.classList.remove('show');
    }, 2600);
  }

  function buildFairwayMowerStageHtml() {
    return `
      <div class="jd-mow-stage" aria-hidden="true" title="Fairway Reel Mower Active">
        <div class="jd-unmowed-blades"></div>
        <div class="jd-unmowed-turf"></div>
        <div class="jd-mowed-strip"></div>
        <div class="jd-mower-actor">
          <span class="jd-clip"></span>
          <span class="jd-clip c2"></span>
          <span class="jd-clip c3"></span>
          <svg class="jd-mower-svg" viewBox="0 0 132 76" fill="none" xmlns="http://www.w3.org/2000/svg">
            <!-- ROPS Rear Frame + Green Canopy Sunshade -->
            <path d="M29 41 L32 10 L76 10 L72 22" stroke="#15803d" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" />
            <path d="M26 9 Q54 4 84 9 L80 14 Q53 11 25 13 Z" fill="#16a34a" stroke="#14532d" stroke-width="1.2" />
            <!-- Operator (Navy jacket, khaki pants, sunglasses, arms on wheel) -->
            <path d="M46 37 L59 38 L66 49 L59 50 L54 43 L45 43 Z" fill="#b45309" />
            <path d="M43 24 C45 21 53 21 55 25 L57 37 L44 37 Z" fill="#1e3a8a" />
            <path d="M53 26 L66 32" stroke="#1e3a8a" stroke-width="4" stroke-linecap="round" />
            <circle cx="50" cy="18.5" r="4.3" fill="#fdba74" />
            <path d="M46 17 C46 13.5 54 13.5 54 17 Z" fill="#1e293b" />
            <rect x="50.5" y="17.2" width="4.4" height="1.8" rx="0.8" fill="#0f172a" />
            <!-- Steering Column & Wheel -->
            <line x1="65" y1="31" x2="72" y2="48" stroke="#1f2937" stroke-width="3" stroke-linecap="round" />
            <ellipse cx="64.5" cy="30.5" rx="4.6" ry="1.8" transform="rotate(-22 64.5 30.5)" stroke="#0f172a" stroke-width="2" fill="none" />
            <!-- Yellow High-Back Seat -->
            <path d="M39 27 L43 27 L45 38 L55 39 L55 42 L41 42 Z" fill="#eab308" stroke="#854d0e" stroke-width="0.9" />
            <!-- Rear Engine Hood (John Deere Green + Yellow Stripe) -->
            <path d="M12 48 L16 33 Q24 30 38 33 L42 48 Z" fill="#16a34a" stroke="#14532d" stroke-width="1.2" />
            <path d="M14.5 40 L40 39 L40.5 42.5 L13.8 43.2 Z" fill="#facc15" />
            <!-- Main Chassis & Fender Deck -->
            <path d="M10 47 L89 45 L93 52 L14 54 Z" fill="#14532d" />
            <path d="M56 44 Q74 37 87 46 L84 50 L56 50 Z" fill="#1f2937" />
            <path d="M74 44 L89 43 L92 48 L75 49 Z" fill="#16a34a" />
            <!-- Dual Front Headlights -->
            <circle cx="91" cy="46.5" r="2.7" fill="#fef08a" stroke="#475569" stroke-width="0.9" />
            <circle cx="96" cy="47.5" r="2.5" fill="#fef9c3" stroke="#475569" stroke-width="0.9" />
            <!-- Hydraulic Push Arms to Mid & Front Reel Decks -->
            <path d="M64 53 L83 61 L107 58" stroke="#0f172a" stroke-width="2.4" stroke-linecap="round" fill="none" />
            <path d="M88 49 Q104 49 114 57" stroke="#16a34a" stroke-width="2.3" fill="none" />
            <!-- Mid Gang Reel Deck -->
            <rect x="65" y="59" width="22" height="9" rx="3" fill="#16a34a" stroke="#14532d" stroke-width="1" />
            <g class="jd-reel-spin">
              <circle cx="76" cy="65" r="5" fill="#cbd5e1" stroke="#334155" stroke-width="1" />
              <line x1="71" y1="65" x2="81" y2="65" stroke="#1e293b" stroke-width="1.2" />
              <line x1="76" y1="60" x2="76" y2="70" stroke="#1e293b" stroke-width="1.2" />
            </g>
            <!-- Out-Front Wide Fairway Gang Reel Deck -->
            <rect x="97" y="58" width="26" height="10" rx="3" fill="#16a34a" stroke="#14532d" stroke-width="1.1" />
            <g class="jd-reel-spin">
              <circle cx="110" cy="65" r="5.6" fill="#e2e8f0" stroke="#334155" stroke-width="1.1" />
              <line x1="104.5" y1="65" x2="115.5" y2="65" stroke="#0f172a" stroke-width="1.3" />
              <line x1="110" y1="59.5" x2="110" y2="70.5" stroke="#0f172a" stroke-width="1.3" />
              <line x1="106" y1="61" x2="114" y2="69" stroke="#475569" stroke-width="1" />
            </g>
            <!-- Rear Steering Tire (smaller, yellow rim) -->
            <g class="jd-wheel-spin">
              <circle cx="23" cy="59" r="9.5" fill="#111827" stroke="#374151" stroke-width="1.5" />
              <circle cx="23" cy="59" r="4.6" fill="#facc15" />
              <circle cx="23" cy="59" r="1.5" fill="#1f2937" />
              <line x1="23" y1="54.6" x2="23" y2="63.4" stroke="#854d0e" stroke-width="1" />
            </g>
            <!-- Front Big Turf Drive Tire (larger, yellow rim) -->
            <g class="jd-wheel-spin">
              <circle cx="51" cy="57.5" r="12.5" fill="#111827" stroke="#374151" stroke-width="1.8" />
              <circle cx="51" cy="57.5" r="6.2" fill="#facc15" />
              <circle cx="51" cy="57.5" r="2" fill="#1f2937" />
              <line x1="45.2" y1="57.5" x2="56.8" y2="57.5" stroke="#854d0e" stroke-width="1.1" />
              <line x1="51" y1="51.7" x2="51" y2="63.3" stroke="#854d0e" stroke-width="1.1" />
            </g>
          </svg>
        </div>
      </div>
    `;
  }

  function openThemeModal() {
    const store = global.TurfStore;
    const data = store.load();
    let curTheme = data.theme || 'light';
    let curPreset = data.themePreset || 'spraye';
    let curDensity = data.uiDensity || 'comfortable';
    let curColor = data.customPrimary || '';

    let backdrop = document.getElementById('theme-studio-modal');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'theme-studio-modal';
      backdrop.className = 'modal-backdrop';
      document.body.appendChild(backdrop);
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    }

    function draw() {
      const cardsHtml = THEME_PRESETS.map(function (p) {
        const isAct = curPreset === p.id;
        return `
          <button type="button" class="theme-swatch-card ${isAct ? 'active' : ''}" data-preset="${p.id}">
            <div class="theme-swatch-preview">
              <div style="width:28%; background:${p.sidebar}; border-right:1px solid rgba(0,0,0,0.08);"></div>
              <div style="flex:1; background:${p.bg}; padding:6px; display:flex; align-items:center; gap:4px;">
                <span style="display:inline-block; width:14px; height:8px; border-radius:4px; background:${p.accent};"></span>
                <span style="display:inline-block; width:26px; height:6px; border-radius:4px; background:#cbd5e1;"></span>
              </div>
            </div>
            <div style="font-weight:700; font-size:0.88rem; color:var(--text);">${escapeHtml(p.name)}</div>
            <div class="small muted">${escapeHtml(p.desc)}</div>
          </button>
        `;
      }).join('');

      backdrop.innerHTML = `
        <div class="modal" style="max-width:620px;">
          <div class="card-header">
            <h3 class="card-title">🎨 Appearance &amp; Theme Studio</h3>
            <button type="button" class="btn btn-sm" id="thm-close">Close</button>
          </div>

          <div class="stack" style="gap:1rem;">
            <div>
              <div class="small muted" style="font-weight:700; text-transform:uppercase; margin-bottom:0.45rem;">Layout &amp; Sidebar Style</div>
              <div class="theme-swatch-grid">${cardsHtml}</div>
            </div>

            <div class="form-grid">
              <div class="field">
                <label>Color Mode</label>
                <div class="segmented" id="thm-mode-group">
                  <button type="button" data-mode="light" class="${curTheme === 'light' ? 'active' : ''}" style="flex:1;">☀️ Light</button>
                  <button type="button" data-mode="dark" class="${curTheme === 'dark' ? 'active' : ''}" style="flex:1;">🌙 Dark</button>
                </div>
              </div>
              <div class="field">
                <label>Spacing Density</label>
                <div class="segmented" id="thm-density-group">
                  <button type="button" data-density="comfortable" class="${curDensity === 'comfortable' ? 'active' : ''}" style="flex:1;">Comfortable</button>
                  <button type="button" data-density="compact" class="${curDensity === 'compact' ? 'active' : ''}" style="flex:1;">Compact</button>
                </div>
              </div>
              <div class="field">
                <label for="thm-accent">Custom Primary Accent</label>
                <div class="row">
                  <input type="color" id="thm-accent" value="${curColor || '#16a34a'}" style="width:46px; height:36px; border:1px solid var(--border); border-radius:6px; cursor:pointer; background:transparent;" />
                  <button type="button" class="btn btn-sm" id="thm-reset-color">Reset Default</button>
                </div>
              </div>
            </div>
          </div>

          <div class="row" style="justify-content:flex-end; margin-top:1.1rem;">
            <button type="button" class="btn btn-primary" id="thm-done">Done</button>
          </div>
        </div>
      `;

      function saveAndApply() {
        applyAppearance({ theme: curTheme, themePreset: curPreset, uiDensity: curDensity, customPrimary: curColor });
        store.update(function (d) {
          d.theme = curTheme;
          d.themePreset = curPreset;
          d.uiDensity = curDensity;
          d.customPrimary = curColor;
        });
      }

      backdrop.querySelectorAll('.theme-swatch-card').forEach(function (card) {
        card.addEventListener('click', function () {
          curPreset = card.dataset.preset;
          curColor = '';
          saveAndApply();
          draw();
        });
      });
      backdrop.querySelectorAll('#thm-mode-group button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          curTheme = btn.dataset.mode;
          saveAndApply();
          draw();
        });
      });
      backdrop.querySelectorAll('#thm-density-group button').forEach(function (btn) {
        btn.addEventListener('click', function () {
          curDensity = btn.dataset.density;
          saveAndApply();
          draw();
        });
      });
      backdrop.querySelector('#thm-accent').addEventListener('input', function (e) {
        curColor = e.target.value;
        saveAndApply();
      });
      backdrop.querySelector('#thm-reset-color').addEventListener('click', function () {
        curColor = '';
        saveAndApply();
        draw();
      });
      backdrop.querySelector('#thm-close').addEventListener('click', function () {
        backdrop.classList.remove('open');
      });
      backdrop.querySelector('#thm-done').addEventListener('click', function () {
        backdrop.classList.remove('open');
        toast('Theme appearance saved!');
      });
    }

    draw();
    backdrop.classList.add('open');
  }

  function openBackupModal() {
    let backdrop = document.getElementById('backup-modal');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'backup-modal';
      backdrop.className = 'modal-backdrop';
      backdrop.innerHTML = `
        <div class="modal">
          <div class="card-header">
            <h3 class="card-title">Data Backup & Crew Sync</h3>
            <button type="button" class="btn btn-sm" id="backup-close-btn">Close</button>
          </div>
          <p class="small muted" style="margin-top:0;">
            All properties, measurements, inventory, records, calendar events, and daily to-dos are saved automatically in your browser.
            Export a JSON backup anytime to move data between devices or share with crew members.
          </p>
          <div class="stack" style="margin-top:0.9rem;">
            <div class="row">
              <button type="button" class="btn btn-primary" id="backup-download-btn">Download JSON Backup</button>
              <label class="btn" style="cursor:pointer;">
                Import JSON Backup
                <input type="file" id="backup-upload-input" accept=".json,application/json" style="display:none;" />
              </label>
            </div>
            <div style="border-top:1px solid var(--border); padding-top:0.85rem; margin-top:0.35rem;" class="row">
              <button type="button" class="btn btn-danger btn-sm" id="backup-reset-btn">Clear All Workspace Data</button>
            </div>
          </div>
        </div>
      `;
      document.body.appendChild(backdrop);

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
      backdrop.querySelector('#backup-close-btn').addEventListener('click', function () {
        backdrop.classList.remove('open');
      });
      backdrop.querySelector('#backup-download-btn').addEventListener('click', function () {
        const blob = new Blob([global.TurfStore.exportJSON()], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `turfops-backup-${global.TurfStore.todayISO(0)}.json`;
        a.click();
        URL.revokeObjectURL(url);
        toast('Backup downloaded.');
      });
      backdrop.querySelector('#backup-upload-input').addEventListener('change', function (e) {
        const file = e.target.files[0];
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function () {
          try {
            global.TurfStore.importJSON(reader.result);
            toast('Backup imported! Reloading...');
            setTimeout(function () { global.location.reload(); }, 500);
          } catch (err) {
            alert(err.message || 'Could not import JSON file.');
          }
        };
        reader.readAsText(file);
      });
      backdrop.querySelector('#backup-reset-btn').addEventListener('click', function () {
        if (confirm('Clear all saved properties, inventory, records, calendar events, and tasks?')) {
          global.TurfStore.resetDemoData();
          global.location.reload();
        }
      });
    }
    backdrop.classList.add('open');
  }

  function openCompanyProfileModal() {
    const store = global.TurfStore;
    const data = store.load();
    const cp = data.companyProfile || {};
    const budgets = cp.budgets || {};
    const propCount = (data.properties || []).length;
    const totalSqFt = (data.properties || []).reduce(function (s, p) { return s + (Number(p.netSqFt) || 0); }, 0);

    let backdrop = document.getElementById('company-profile-modal');
    if (!backdrop) {
      backdrop = document.createElement('div');
      backdrop.id = 'company-profile-modal';
      backdrop.className = 'modal-backdrop';
      document.body.appendChild(backdrop);
      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) backdrop.classList.remove('open');
      });
    }

    backdrop.innerHTML = `
      <div class="modal">
        <div class="card-header">
          <h3 class="card-title">🏢 Owner Company Profile</h3>
          <button type="button" class="btn btn-sm" id="cp-close-btn">Close</button>
        </div>
        <form id="cp-form" class="stack">
          <div class="form-grid">
            <div class="field">
              <label for="cp-name">Company Name</label>
              <input type="text" id="cp-name" class="input" value="${escapeHtml(cp.companyName || '')}" placeholder="e.g., GreenLine Turf Management" />
            </div>
            <div class="field">
              <label for="cp-location">Location (City / State)</label>
              <input type="text" id="cp-location" class="input" value="${escapeHtml(cp.location || '')}" placeholder="e.g., Columbus, OH" />
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="cp-staff"># of Staff Members</label>
              <input type="number" id="cp-staff" class="input" min="1" step="1" value="${Number(cp.staffCount || 1)}" />
            </div>
            <div class="field">
              <label for="cp-profit">Annual Profit Goal ($)</label>
              <input type="number" id="cp-profit" class="input" min="0" step="100" value="${Number(cp.profitGoal || 0)}" />
            </div>
            <div class="field">
              <label>Tracked Properties (Auto)</label>
              <input type="text" class="input" value="${propCount} properties (${Math.round(totalSqFt).toLocaleString()} sq ft)" readonly style="background:var(--surface-alt);" />
            </div>
          </div>

          <div style="border-top:1px solid var(--border); padding-top:0.7rem;">
            <div class="small" style="font-weight:800; text-transform:uppercase; color:var(--text-muted); margin-bottom:0.5rem;">Annual Budget Lines ($)</div>
            <div class="form-grid">
              <div class="field">
                <label for="cp-b-fert">Fertilizer Budget ($)</label>
                <input type="number" id="cp-b-fert" class="input" min="0" step="50" value="${Number(budgets.fertilizer || 0)}" />
              </div>
              <div class="field">
                <label for="cp-b-seed">Seed Budget ($)</label>
                <input type="number" id="cp-b-seed" class="input" min="0" step="50" value="${Number(budgets.seed || 0)}" />
              </div>
              <div class="field">
                <label for="cp-b-chem">Weed / Pest Chemical Budget ($)</label>
                <input type="number" id="cp-b-chem" class="input" min="0" step="50" value="${Number(budgets.chemical || 0)}" />
              </div>
              <div class="field">
                <label for="cp-b-equip">Equipment / Fuel Budget ($)</label>
                <input type="number" id="cp-b-equip" class="input" min="0" step="50" value="${Number(budgets.equipment || 0)}" />
              </div>
              <div class="field">
                <label for="cp-b-labor">Staff / Payroll Budget ($)</label>
                <input type="number" id="cp-b-labor" class="input" min="0" step="100" value="${Number(budgets.labor || 0)}" />
              </div>
              <div class="field">
                <label for="cp-b-other">Other Overhead Budget ($)</label>
                <input type="number" id="cp-b-other" class="input" min="0" step="50" value="${Number(budgets.other || 0)}" />
              </div>
            </div>
          </div>

          <div class="row" style="justify-content:flex-end; margin-top:0.4rem;">
            <button type="submit" class="btn btn-primary">Save Company Profile</button>
          </div>
        </form>
      </div>
    `;

    backdrop.querySelector('#cp-close-btn').addEventListener('click', function () {
      backdrop.classList.remove('open');
    });
    backdrop.querySelector('#cp-form').addEventListener('submit', function (e) {
      e.preventDefault();
      store.update(function (d) {
        d.companyProfile = Object.assign({}, d.companyProfile || {}, {
          companyName: backdrop.querySelector('#cp-name').value.trim(),
          location: backdrop.querySelector('#cp-location').value.trim(),
          staffCount: Math.max(1, parseInt(backdrop.querySelector('#cp-staff').value, 10) || 1),
          profitGoal: Math.max(0, Number(backdrop.querySelector('#cp-profit').value) || 0),
          budgets: {
            fertilizer: Math.max(0, Number(backdrop.querySelector('#cp-b-fert').value) || 0),
            seed: Math.max(0, Number(backdrop.querySelector('#cp-b-seed').value) || 0),
            chemical: Math.max(0, Number(backdrop.querySelector('#cp-b-chem').value) || 0),
            equipment: Math.max(0, Number(backdrop.querySelector('#cp-b-equip').value) || 0),
            labor: Math.max(0, Number(backdrop.querySelector('#cp-b-labor').value) || 0),
            other: Math.max(0, Number(backdrop.querySelector('#cp-b-other').value) || 0)
          },
          completed: true
        });
      });
      backdrop.classList.remove('open');
      toast('Company profile saved!');
      global.dispatchEvent(new CustomEvent('turfops:synced'));
    });

    backdrop.classList.add('open');
  }

  function init(activeTabKey, onCrewChange) {
    const store = global.TurfStore;
    const data = store.load();
    applyAppearance({
      theme: data.theme || 'light',
      themePreset: data.themePreset || 'spraye',
      uiDensity: data.uiDensity || 'comfortable',
      customPrimary: data.customPrimary || ''
    });

    const currentTab = TABS.find(function (t) { return t.key === activeTabKey; }) || TABS[0];
    const companySub = (data.companyProfile && data.companyProfile.companyName) || 'Turf Management SaaS';

    const opsLinks = TABS.filter(function (t) { return t.group === 'Operations'; }).map(function (t) {
      return `<a class="sidebar-link ${t.key === activeTabKey ? 'active' : ''}" href="${t.href}"><span class="s-icon">${t.icon}</span><span>${escapeHtml(t.label)}</span></a>`;
    }).join('');

    const toolLinks = TABS.filter(function (t) { return t.group === 'Tools & Stock'; }).map(function (t) {
      return `<a class="sidebar-link ${t.key === activeTabKey ? 'active' : ''}" href="${t.href}"><span class="s-icon">${t.icon}</span><span>${escapeHtml(t.label)}</span></a>`;
    }).join('');

    const crewOptions = (data.crewMembers || []).map(function (name) {
      const sel = name === data.activeCrewMember ? 'selected' : '';
      return `<option value="${escapeHtml(name)}" ${sel}>${escapeHtml(name)}</option>`;
    }).join('');

    const sidebarBackdrop = document.createElement('div');
    sidebarBackdrop.className = 'sidebar-backdrop';

    const sidebar = document.createElement('aside');
    sidebar.className = 'app-sidebar';
    sidebar.innerHTML = `
      <div class="sidebar-brand">
        <a class="brand" href="../home/index.html" style="color:var(--sidebar-active-text);">
          <span class="brand-badge">🌿</span>
          <span>
            <span style="color:var(--sidebar-text); font-weight:800;">TurfOps Pro</span>
            <span class="brand-sub" id="sidebar-company-sub" style="color:var(--sidebar-muted);">${escapeHtml(companySub)}</span>
          </span>
        </a>
      </div>
      <nav class="sidebar-nav" aria-label="Primary Navigation">
        <div class="sidebar-section-label">Operations</div>
        ${opsLinks}
        <div class="sidebar-section-label">Tools &amp; Supply</div>
        ${toolLinks}
      </nav>
      <div class="sidebar-footer">
        <button type="button" class="sidebar-link" id="sidebar-theme-btn" style="background:transparent; border:none; cursor:pointer; width:100%; font-family:inherit; text-align:left;">
          <span class="s-icon">🎨</span><span>Appearance &amp; Themes</span>
        </button>
      </div>
    `;

    const header = document.createElement('header');
    header.className = 'topbar';
    header.innerHTML = `
      <div class="topbar-inner">
        <div class="topbar-row">
          <div class="topbar-left">
            <button type="button" class="sidebar-toggle-btn" id="global-sidebar-toggle" title="Toggle Navigation">☰</button>
            <span class="topbar-page-name">${currentTab.icon} ${escapeHtml(currentTab.label)}</span>
            ${buildFairwayMowerStageHtml()}
          </div>

          <div class="topbar-quick-pills">
            <a class="pill-action pill-teal" href="../map/index.html">🗺 US Map &amp; Measure</a>
            <button type="button" class="pill-action pill-amber" id="topbar-reports-btn">📊 View Reports</button>
            <a class="pill-action pill-sky" href="../inventory/index.html">+ Add Product</a>
            <a class="pill-action pill-blue" href="../properties/index.html">+ Add Client</a>
          </div>

          <div class="topbar-controls">
            <button type="button" class="btn btn-sm" id="global-theme-studio-btn" title="Choose Theme & Appearance">🎨 Theme</button>
            <div class="segmented" role="group" aria-label="Color Mode">
              <button type="button" id="global-theme-light" class="${(data.theme || 'light') === 'light' ? 'active' : ''}" style="padding:0.26rem 0.5rem; font-size:0.78rem;" title="Light Mode">☀️</button>
              <button type="button" id="global-theme-dark" class="${data.theme === 'dark' ? 'active' : ''}" style="padding:0.26rem 0.5rem; font-size:0.78rem;" title="Dark Mode">🌙</button>
            </div>

            <div class="profile-wrap">
              <button type="button" class="profile-btn" id="global-profile-btn" aria-haspopup="true" aria-expanded="false">
                <span>👤</span>
                <span>Profile</span>
                <span style="font-size:0.75rem; opacity:0.7;">▾</span>
              </button>
              <div class="profile-dropdown" id="global-profile-dropdown" role="menu">
                <div class="profile-email-box" id="global-account-box">
                  <div class="small muted">Signed in as</div>
                  <div class="profile-email" id="global-account-email">Member</div>
                  <div id="global-account-billing" style="margin-top:0.25rem;"></div>
                </div>

                <div class="field">
                  <label for="global-crew-select">Active Crew Member</label>
                  <select id="global-crew-select" class="input" title="Active Crew Member">
                    ${crewOptions}
                    <option value="__add__">+ Add Member...</option>
                  </select>
                </div>

                <button type="button" class="btn btn-sm btn-soft" id="global-company-btn" style="width:100%;">🏢 Company Profile</button>
                <a class="btn btn-primary" id="global-owner-supply-btn" href="../supply/index.html" style="display:none; width:100%; border-radius:var(--radius-sm); justify-content:center; font-weight:800; padding:0.6rem 0.75rem;">🏬 LGDS Analytics (Supply) →</a>
                <button type="button" class="btn btn-sm btn-soft" id="global-profile-theme-btn" style="width:100%;">🎨 Appearance &amp; Themes</button>
                <button type="button" class="btn btn-sm" id="global-backup-btn" style="width:100%;">Backup / Sync</button>
                <button type="button" class="btn btn-sm btn-danger" id="global-signout-btn" style="width:100%; display:none;">Sign Out</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.insertBefore(header, document.body.firstChild);
    document.body.insertBefore(sidebar, header);
    document.body.insertBefore(sidebarBackdrop, sidebar);

    const toggleBtn = header.querySelector('#global-sidebar-toggle');
    function toggleSidebar() {
      if (global.innerWidth <= 960) {
        document.body.classList.toggle('sidebar-open');
      } else {
        document.body.classList.toggle('sidebar-collapsed');
      }
    }
    toggleBtn.addEventListener('click', toggleSidebar);
    sidebarBackdrop.addEventListener('click', function () {
      document.body.classList.remove('sidebar-open');
    });

    const profileBtn = header.querySelector('#global-profile-btn');
    const profileDropdown = header.querySelector('#global-profile-dropdown');

    function closeMenus() {
      profileDropdown.classList.remove('open');
      profileBtn.setAttribute('aria-expanded', 'false');
    }

    profileBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      const willOpen = !profileDropdown.classList.contains('open');
      closeMenus();
      if (willOpen) {
        profileDropdown.classList.add('open');
        profileBtn.setAttribute('aria-expanded', 'true');
      }
    });

    profileDropdown.addEventListener('click', function (e) {
      e.stopPropagation();
    });

    document.addEventListener('click', function (e) {
      if (!profileDropdown.contains(e.target) && e.target !== profileBtn) {
        closeMenus();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        closeMenus();
        document.body.classList.remove('sidebar-open');
      }
    });

    header.querySelector('#topbar-reports-btn').addEventListener('click', function () {
      if (global.TurfReports && typeof global.TurfReports.openReportModal === 'function') {
        global.TurfReports.openReportModal({ preset: 'weekly' });
      } else {
        global.location.href = '../records/index.html';
      }
    });

    header.querySelector('#global-theme-studio-btn').addEventListener('click', openThemeModal);
    header.querySelector('#global-profile-theme-btn').addEventListener('click', function () {
      closeMenus();
      openThemeModal();
    });
    sidebar.querySelector('#sidebar-theme-btn').addEventListener('click', function () {
      document.body.classList.remove('sidebar-open');
      openThemeModal();
    });

    header.querySelector('#global-theme-light').addEventListener('click', function () {
      applyTheme('light');
      store.update(function (d) { d.theme = 'light'; });
    });
    header.querySelector('#global-theme-dark').addEventListener('click', function () {
      applyTheme('dark');
      store.update(function (d) { d.theme = 'dark'; });
    });

    const crewSelect = header.querySelector('#global-crew-select');
    crewSelect.addEventListener('change', function () {
      if (crewSelect.value === '__add__') {
        const name = prompt('Enter crew member name:');
        if (name && name.trim()) {
          store.addCrewMember(name.trim());
          const opt = document.createElement('option');
          opt.value = name.trim();
          opt.textContent = name.trim();
          crewSelect.insertBefore(opt, crewSelect.lastElementChild);
          crewSelect.value = name.trim();
          toast(`Switched active crew to ${name.trim()}`);
          if (typeof onCrewChange === 'function') onCrewChange(name.trim());
        } else {
          crewSelect.value = store.getActiveCrew();
        }
        return;
      }
      store.setActiveCrew(crewSelect.value);
      toast(`Active crew: ${crewSelect.value}`);
      if (typeof onCrewChange === 'function') onCrewChange(crewSelect.value);
    });

    header.querySelector('#global-company-btn').addEventListener('click', function () {
      closeMenus();
      openCompanyProfileModal();
    });

    header.querySelector('#global-backup-btn').addEventListener('click', function () {
      closeMenus();
      openBackupModal();
    });

    if (pendingAccountInfo) {
      applyAccountInfo(pendingAccountInfo);
    }

    global.addEventListener('turfops:synced', function () {
      const latest = store.load();
      applyAppearance({
        theme: latest.theme || 'light',
        themePreset: latest.themePreset || 'spraye',
        uiDensity: latest.uiDensity || 'comfortable',
        customPrimary: latest.customPrimary || ''
      });
      const subEl = document.getElementById('sidebar-company-sub');
      if (subEl) {
        subEl.textContent = (latest.companyProfile && latest.companyProfile.companyName) || 'Turf Management SaaS';
      }
      const opts = (latest.crewMembers || []).map(function (name) {
        const sel = name === latest.activeCrewMember ? 'selected' : '';
        return `<option value="${escapeHtml(name)}" ${sel}>${escapeHtml(name)}</option>`;
      }).join('');
      crewSelect.innerHTML = opts + '<option value="__add__">+ Add Member...</option>';
    });
  }

  let pendingAccountInfo = null;

  function applyAccountInfo(info) {
    const emailEl = document.getElementById('global-account-email');
    const billingEl = document.getElementById('global-account-billing');
    const signOutBtn = document.getElementById('global-signout-btn');
    const ownerSupplyBtn = document.getElementById('global-owner-supply-btn');
    if (!emailEl || !info) return;
    emailEl.textContent = info.email || 'Member';
    if (ownerSupplyBtn) {
      ownerSupplyBtn.style.display = info.isOwner ? 'inline-flex' : 'none';
    }
    if (billingEl) {
      billingEl.innerHTML = info.manageUrl
        ? `<a href="${escapeHtml(info.manageUrl)}" target="_blank" rel="noopener noreferrer" class="small">Manage Whop Billing →</a>`
        : '';
    }
    if (signOutBtn) {
      signOutBtn.style.display = 'inline-flex';
      signOutBtn.onclick = function () {
        if (typeof info.onSignOut === 'function') info.onSignOut();
      };
    }
  }

  function setAccountInfo(info) {
    pendingAccountInfo = info;
    applyAccountInfo(info);
  }

  global.TurfLayout = {
    init,
    toast,
    escapeHtml,
    setAccountInfo,
    openCompanyProfileModal,
    openThemeModal
  };
})(window);
