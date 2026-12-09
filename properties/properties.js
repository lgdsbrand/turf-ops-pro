(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let hubFilter = 'both';

  function getServiceType(p) {
    return p.serviceType || 'both';
  }

  function hasLawncare(p) {
    const t = getServiceType(p);
    return t === 'lawncare' || t === 'both';
  }

  function hasPest(p) {
    const t = getServiceType(p);
    return t === 'pest' || t === 'both';
  }

  function syncFormVisibility() {
    const val = document.getElementById('prop-service-type').value;
    document.getElementById('lawncare-fields').style.display =
      (val === 'lawncare' || val === 'both') ? 'block' : 'none';
    document.getElementById('pest-fields').style.display =
      (val === 'pest' || val === 'both') ? 'block' : 'none';
  }

  function render() {
    const props = store.getProperties();
    const query = (document.getElementById('prop-search').value || '').trim().toLowerCase();

    const lawnCount = props.filter(hasLawncare).length;
    const pestCount = props.filter(hasPest).length;

    const byHub = props.filter(function (p) {
      if (hubFilter === 'lawncare') return hasLawncare(p);
      if (hubFilter === 'pest') return hasPest(p);
      return true;
    });

    const totalNet = byHub.reduce(function (s, p) { return s + (Number(p.netSqFt) || 0); }, 0);

    document.getElementById('prop-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Showing Clients</div>
        <div class="kpi-value">${byHub.length}</div>
        <div class="kpi-note">${props.length} total client properties</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Lawncare Clients</div>
        <div class="kpi-value">${lawnCount}</div>
        <div class="kpi-note">Mowing &amp; weed eating</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Pest Apps Clients</div>
        <div class="kpi-value">${pestCount}</div>
        <div class="kpi-note">Fert, weed &amp; pest control</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Net Turf Area</div>
        <div class="kpi-value">${u.fmt(totalNet, 0)} sq ft</div>
        <div class="kpi-note">${u.fmt(u.fromSqFt(totalNet, 'acre'), 2)} acres in view</div>
      </div>
    `;

    const titleMap = {
      both: 'All Clients (Lawncare & Pest Apps)',
      lawncare: 'Lawncare Clients (Mowing & Weed Eating)',
      pest: 'Pest Apps Clients (Fertilizing & Pest Control)'
    };
    document.getElementById('prop-list-title').textContent = titleMap[hubFilter] || titleMap.both;

    const filtered = byHub.filter(function (p) {
      if (!query) return true;
      const hay = [
        p.name, p.client, p.address, p.turfType, p.serviceType,
        p.lawnFreq, p.lawnPay, p.pestFreq, p.pestPay, p.notes
      ].join(' ').toLowerCase();
      return hay.includes(query);
    });

    const listEl = document.getElementById('prop-list');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No clients found in this view. Add one above!</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (p) {
      const showLawn = hasLawncare(p) && (hubFilter === 'both' || hubFilter === 'lawncare');
      const showPest = hasPest(p) && (hubFilter === 'both' || hubFilter === 'pest');

      const serviceBadges = [];
      if (hasLawncare(p)) serviceBadges.push('<span class="badge badge-green">Lawncare</span>');
      if (hasPest(p)) serviceBadges.push('<span class="badge badge-blue">Pest Apps</span>');

      const lawnLine = showLawn
        ? `<div class="result-row">
             <span><strong>Lawncare:</strong> ${esc(p.lawnFreq || 'Weekly')}</span>
             <span>Pay: <strong>${esc(p.lawnPay || 'Check')}</strong>${p.lawnRate ? ` • ${u.money(Number(p.lawnRate))}` : ''}</span>
           </div>`
        : '';

      const pestLine = showPest
        ? `<div class="result-row">
             <span><strong>Pest Apps:</strong> ${esc(p.pestFreq || 'Every 6-8 Weeks')}</span>
             <span>Pay: <strong>${esc(p.pestPay || 'Check')}</strong>${p.pestRate ? ` • ${u.money(Number(p.pestRate))}` : ''}</span>
           </div>`
        : '';

      return `
        <div class="card" style="background:var(--surface-alt);">
          <div class="card-header" style="margin-bottom:0.5rem;">
            <div>
              <h3 class="card-title">${esc(p.name)}</h3>
              <div class="small muted">${esc(p.client || 'No client name')} ${p.address ? '• ' + esc(p.address) : ''}</div>
            </div>
            <div class="row" style="gap:0.3rem;">
              ${serviceBadges.join('')}
              ${p.turfType ? `<span class="badge">${esc(p.turfType)}</span>` : ''}
            </div>
          </div>

          ${lawnLine}
          ${pestLine}

          <div class="result-row">
            <span>Net Treatable Turf</span>
            <strong>${u.fmt(p.netSqFt, 0)} sq ft (${u.fmt(u.fromSqFt(p.netSqFt, 'acre'), 2)} ac)</strong>
          </div>
          <div class="result-row">
            <span>Gross / Exclusions</span>
            <span>${u.fmt(p.grossSqFt, 0)} sq ft − ${u.fmt(p.exclusionsSqFt, 0)} sq ft</span>
          </div>
          ${p.notes ? `<p class="small muted" style="margin:0.5rem 0;">📝 ${esc(p.notes)}</p>` : ''}

          <div class="row" style="margin-top:0.75rem;">
            <a class="btn btn-sm btn-soft" href="../measurements/index.html?propertyId=${encodeURIComponent(p.id)}">Measure</a>
            <a class="btn btn-sm btn-soft" href="../seeding/index.html?propertyId=${encodeURIComponent(p.id)}">Seed</a>
            <a class="btn btn-sm btn-soft" href="../fertilizing/index.html?propertyId=${encodeURIComponent(p.id)}">Fert</a>
            <a class="btn btn-sm" href="../records/index.html?propertyId=${encodeURIComponent(p.id)}">📋 Records</a>
            <button type="button" class="btn btn-sm prop-edit-btn" data-id="${esc(p.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger prop-del-btn" data-id="${esc(p.id)}">Delete</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function clearForm() {
    document.getElementById('prop-id').value = '';
    document.getElementById('prop-name').value = '';
    document.getElementById('prop-client').value = '';
    document.getElementById('prop-address').value = '';
    document.getElementById('prop-service-type').value = hubFilter;
    document.getElementById('prop-lawn-freq').value = 'Weekly';
    document.getElementById('prop-lawn-pay').value = 'Check';
    document.getElementById('prop-lawn-rate').value = '';
    document.getElementById('prop-pest-freq').value = 'Every 6-8 Weeks';
    document.getElementById('prop-pest-pay').value = 'Check';
    document.getElementById('prop-pest-rate').value = '';
    document.getElementById('prop-turf').value = '';
    document.getElementById('prop-gross').value = 10000;
    document.getElementById('prop-excl').value = 0;
    document.getElementById('prop-notes').value = '';
    document.getElementById('prop-form-title').textContent = 'Add / Edit Client';
    document.getElementById('prop-clear-btn').style.display = 'none';
    syncFormVisibility();
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('properties');
    syncFormVisibility();
    render();

    window.addEventListener('turfops:synced', render);

    document.getElementById('hub-mode-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-hub]');
      if (!btn) return;
      hubFilter = btn.dataset.hub;
      document.querySelectorAll('#hub-mode-tabs button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      if (!document.getElementById('prop-id').value) {
        document.getElementById('prop-service-type').value = hubFilter;
        syncFormVisibility();
      }
      render();
    });

    document.getElementById('prop-service-type').addEventListener('change', syncFormVisibility);
    document.getElementById('prop-search').addEventListener('input', render);
    document.getElementById('prop-clear-btn').addEventListener('click', clearForm);

    document.getElementById('prop-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('prop-id').value;
      const existing = id ? store.getProperties().find(function (p) { return p.id === id; }) : null;
      const gross = Math.max(0, Number(document.getElementById('prop-gross').value) || 0);
      const excl = Math.max(0, Number(document.getElementById('prop-excl').value) || 0);
      const net = Math.max(0, gross - excl);
      const serviceType = document.getElementById('prop-service-type').value;

      store.upsertProperty(Object.assign({}, existing || {}, {
        id: id || undefined,
        name: document.getElementById('prop-name').value.trim(),
        client: document.getElementById('prop-client').value.trim(),
        address: document.getElementById('prop-address').value.trim(),
        serviceType: serviceType,
        lawnFreq: document.getElementById('prop-lawn-freq').value,
        lawnPay: document.getElementById('prop-lawn-pay').value,
        lawnRate: document.getElementById('prop-lawn-rate').value ? Number(document.getElementById('prop-lawn-rate').value) : null,
        pestFreq: document.getElementById('prop-pest-freq').value,
        pestPay: document.getElementById('prop-pest-pay').value,
        pestRate: document.getElementById('prop-pest-rate').value ? Number(document.getElementById('prop-pest-rate').value) : null,
        turfType: document.getElementById('prop-turf').value.trim() || 'Turfgrass',
        grossSqFt: gross,
        exclusionsSqFt: excl,
        netSqFt: net,
        notes: document.getElementById('prop-notes').value.trim()
      }));

      layout.toast(id ? 'Client updated!' : 'Client added!');
      clearForm();
      render();
    });

    document.getElementById('prop-list').addEventListener('click', function (e) {
      const editBtn = e.target.closest('.prop-edit-btn');
      const delBtn = e.target.closest('.prop-del-btn');
      if (editBtn) {
        const p = store.getProperties().find(function (x) { return x.id === editBtn.dataset.id; });
        if (!p) return;
        document.getElementById('prop-id').value = p.id;
        document.getElementById('prop-name').value = p.name;
        document.getElementById('prop-client').value = p.client || '';
        document.getElementById('prop-address').value = p.address || '';
        document.getElementById('prop-service-type').value = p.serviceType || 'both';
        document.getElementById('prop-lawn-freq').value = p.lawnFreq || 'Weekly';
        document.getElementById('prop-lawn-pay').value = p.lawnPay || 'Check';
        document.getElementById('prop-lawn-rate').value = p.lawnRate != null ? p.lawnRate : '';
        document.getElementById('prop-pest-freq').value = p.pestFreq || 'Every 6-8 Weeks';
        document.getElementById('prop-pest-pay').value = p.pestPay || 'Check';
        document.getElementById('prop-pest-rate').value = p.pestRate != null ? p.pestRate : '';
        document.getElementById('prop-turf').value = p.turfType || '';
        document.getElementById('prop-gross').value = p.grossSqFt || 0;
        document.getElementById('prop-excl').value = p.exclusionsSqFt || 0;
        document.getElementById('prop-notes').value = p.notes || '';
        document.getElementById('prop-form-title').textContent = `Editing: ${p.name}`;
        document.getElementById('prop-clear-btn').style.display = 'inline-flex';
        syncFormVisibility();
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (delBtn) {
        if (confirm('Delete this client?')) {
          store.deleteProperty(delBtn.dataset.id);
          render();
        }
      }
    });
  });
})();
