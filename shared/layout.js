(function (global) {
  'use strict';

  const TABS = [
    { key: 'home', label: 'Home', icon: '🏠', href: '../home/index.html' },
    { key: 'calculator', label: 'Calculator', icon: '🌱🧪', href: '../calculator/index.html' },
    { key: 'conversion', label: 'Conversion', icon: '⚖️', href: '../conversion/index.html' },
    { key: 'measurements', label: 'Measurements', icon: '📐', href: '../measurements/index.html' },
    { key: 'inventory', label: 'Inventory', icon: '📦', href: '../inventory/index.html' },
    { key: 'calendar', label: 'Calendar', icon: '📅', href: '../calendar/index.html' },
    { key: 'records', label: 'Records', icon: '📋', href: '../records/index.html' },
    { key: 'properties', label: 'Client Hub', icon: '🏞️', href: '../properties/index.html' },
    { key: 'education', label: 'Info & Education', icon: '📚', href: '../education/index.html' }
  ];

  const THEME_KEY = 'turfops_theme_v1';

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

  try {
    applyTheme(global.localStorage.getItem(THEME_KEY) || 'light');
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
        d.companyProfile = {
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
        };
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
    const initialTheme = data.theme || (function () {
      try { return global.localStorage.getItem(THEME_KEY) || 'light'; } catch (e) { return 'light'; }
    })();
    applyTheme(initialTheme);

    const header = document.createElement('header');
    header.className = 'topbar';

    const currentTab = TABS.find(function (t) { return t.key === activeTabKey; }) || TABS[0];
    const dropdownItemsHtml = TABS.map(function (t) {
      const isActive = t.key === activeTabKey;
      return `<a class="page-menu-item ${isActive ? 'active' : ''}" href="${t.href}"><span>${t.icon} ${t.label}</span>${isActive ? '<span class="small">●</span>' : ''}</a>`;
    }).join('');

    const crewOptions = (data.crewMembers || []).map(function (name) {
      const sel = name === data.activeCrewMember ? 'selected' : '';
      return `<option value="${escapeHtml(name)}" ${sel}>${escapeHtml(name)}</option>`;
    }).join('');

    header.innerHTML = `
      <div class="topbar-inner">
        <div class="topbar-row">
          <div class="topbar-left">
            <a class="brand" href="../home/index.html">
              <span class="brand-badge">🌿</span>
              <span>
                TurfOps Pro
                <span class="brand-sub">Turf • Seeding • Fertilizing</span>
              </span>
            </a>
            <a class="btn btn-sm home-quick-btn ${activeTabKey === 'home' ? 'is-home' : ''}" href="../home/index.html" title="Go to Home Dashboard">🏠 Home</a>
          </div>

          <div class="topbar-center">
            <button type="button" class="page-menu-btn" id="global-page-menu-btn" aria-haspopup="true" aria-expanded="false">
              <span>${currentTab.icon}</span>
              <span>Pages: ${escapeHtml(currentTab.label)}</span>
              <span style="font-size:0.75rem; opacity:0.7;">▾</span>
            </button>
            <div class="page-menu-dropdown" id="global-page-menu-dropdown" role="menu">
              ${dropdownItemsHtml}
            </div>
          </div>

          <div class="topbar-controls">
            <div class="segmented" role="group" aria-label="Theme">
              <button type="button" id="global-theme-light" class="${initialTheme === 'light' ? 'active' : ''}" style="padding:0.28rem 0.55rem; font-size:0.78rem;" title="Light Mode">☀️ Light</button>
              <button type="button" id="global-theme-dark" class="${initialTheme === 'dark' ? 'active' : ''}" style="padding:0.28rem 0.55rem; font-size:0.78rem;" title="Dark Mode">🌙 Dark</button>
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
                <button type="button" class="btn btn-sm" id="global-backup-btn" style="width:100%;">Backup / Sync</button>
                <button type="button" class="btn btn-sm btn-danger" id="global-signout-btn" style="width:100%; display:none;">Sign Out</button>
              </div>
            </div>
          </div>
        </div>
      </div>
    `;

    document.body.insertBefore(header, document.body.firstChild);

    const pageMenuBtn = header.querySelector('#global-page-menu-btn');
    const pageMenuDropdown = header.querySelector('#global-page-menu-dropdown');
    const profileBtn = header.querySelector('#global-profile-btn');
    const profileDropdown = header.querySelector('#global-profile-dropdown');

    function closeMenus() {
      pageMenuDropdown.classList.remove('open');
      pageMenuBtn.setAttribute('aria-expanded', 'false');
      profileDropdown.classList.remove('open');
      profileBtn.setAttribute('aria-expanded', 'false');
    }

    pageMenuBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      const willOpen = !pageMenuDropdown.classList.contains('open');
      closeMenus();
      if (willOpen) {
        pageMenuDropdown.classList.add('open');
        pageMenuBtn.setAttribute('aria-expanded', 'true');
      }
    });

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
      if (!pageMenuDropdown.contains(e.target) && e.target !== pageMenuBtn &&
          !profileDropdown.contains(e.target) && e.target !== profileBtn) {
        closeMenus();
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenus();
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
      if (latest.theme) applyTheme(latest.theme);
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
    if (!emailEl || !info) return;
    emailEl.textContent = info.email || 'Member';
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
    openCompanyProfileModal
  };
})(window);
