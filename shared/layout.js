(function (global) {
  'use strict';

  const TABS = [
    { key: 'home', label: 'Home', icon: '🏠', href: '../home/index.html' },
    { key: 'seeding', label: 'Seeding', icon: '🌱', href: '../seeding/index.html' },
    { key: 'fertilizing', label: 'Fertilizing', icon: '🧪', href: '../fertilizing/index.html' },
    { key: 'measurements', label: 'Measurements', icon: '📐', href: '../measurements/index.html' },
    { key: 'inventory', label: 'Inventory', icon: '📦', href: '../inventory/index.html' },
    { key: 'calendar', label: 'Calendar', icon: '📅', href: '../calendar/index.html' },
    { key: 'records', label: 'Records', icon: '📋', href: '../records/index.html' },
    { key: 'properties', label: 'Properties', icon: '🏞️', href: '../properties/index.html' }
  ];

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
              <button type="button" class="btn btn-danger btn-sm" id="backup-reset-btn">Reset to Sample Demo Data</button>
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
        if (confirm('Reset all data back to the initial sample properties, inventory, and tasks?')) {
          global.TurfStore.resetDemoData();
          global.location.reload();
        }
      });
    }
    backdrop.classList.add('open');
  }

  function init(activeTabKey, onCrewChange) {
    const store = global.TurfStore;
    const data = store.load();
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
            <div class="crew-pill">
              <label for="global-crew-select">Crew:</label>
              <select id="global-crew-select" title="Active Crew Member">
                ${crewOptions}
                <option value="__add__">+ Add Member...</option>
              </select>
            </div>
            <button type="button" class="btn btn-sm" id="global-backup-btn">Backup / Sync</button>
            <div class="account-pill" id="global-account-pill" style="display:none;"></div>
          </div>
        </div>
      </div>
    `;

    document.body.insertBefore(header, document.body.firstChild);

    const pageMenuBtn = header.querySelector('#global-page-menu-btn');
    const pageMenuDropdown = header.querySelector('#global-page-menu-dropdown');
    pageMenuBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      const open = pageMenuDropdown.classList.toggle('open');
      pageMenuBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
    });
    document.addEventListener('click', function (e) {
      if (!pageMenuDropdown.contains(e.target) && e.target !== pageMenuBtn) {
        pageMenuDropdown.classList.remove('open');
        pageMenuBtn.setAttribute('aria-expanded', 'false');
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        pageMenuDropdown.classList.remove('open');
        pageMenuBtn.setAttribute('aria-expanded', 'false');
      }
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

    header.querySelector('#global-backup-btn').addEventListener('click', openBackupModal);

    if (pendingAccountInfo) {
      applyAccountInfo(pendingAccountInfo);
    }

    global.addEventListener('turfops:synced', function () {
      const latest = store.load();
      const opts = (latest.crewMembers || []).map(function (name) {
        const sel = name === latest.activeCrewMember ? 'selected' : '';
        return `<option value="${escapeHtml(name)}" ${sel}>${escapeHtml(name)}</option>`;
      }).join('');
      crewSelect.innerHTML = opts + '<option value="__add__">+ Add Member...</option>';
    });
  }

  let pendingAccountInfo = null;

  function applyAccountInfo(info) {
    const pill = document.getElementById('global-account-pill');
    if (!pill || !info) return;
    const manageLink = info.manageUrl
      ? `<a href="${escapeHtml(info.manageUrl)}" target="_blank" rel="noopener noreferrer" class="small">Billing</a>`
      : '';
    pill.style.display = 'inline-flex';
    pill.innerHTML = `
      <span class="muted" title="${escapeHtml(info.email || '')}">${escapeHtml(info.email || 'Member')}</span>
      ${manageLink}
      <button type="button" class="btn btn-sm" id="global-signout-btn" style="padding:0.15rem 0.5rem;">Sign Out</button>
    `;
    pill.querySelector('#global-signout-btn').addEventListener('click', function () {
      if (typeof info.onSignOut === 'function') info.onSignOut();
    });
  }

  function setAccountInfo(info) {
    pendingAccountInfo = info;
    applyAccountInfo(info);
  }

  global.TurfLayout = {
    init,
    toast,
    escapeHtml,
    setAccountInfo
  };
})(window);
