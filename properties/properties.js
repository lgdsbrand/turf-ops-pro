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
        p.name, p.client, p.clientType, p.address, p.turfType, p.serviceType,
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

      const contactParts = [];
      if (p.phone) contactParts.push(`<a href="tel:${esc(p.phone)}" style="color:inherit; text-decoration:underline;">📞 ${esc(p.phone)}</a>`);
      if (p.email) contactParts.push(`<a href="mailto:${esc(p.email)}" style="color:inherit; text-decoration:underline;">✉ ${esc(p.email)}</a>`);
      const contactHtml = contactParts.length
        ? `<div class="small muted" style="margin-top:0.15rem;">${contactParts.join(' • ')}</div>`
        : '';

      return `
        <div class="card" style="background:var(--surface-alt);">
          <div class="card-header" style="margin-bottom:0.5rem;">
            <div>
              <h3 class="card-title">${esc(p.name)}</h3>
              <div class="small muted">${esc(p.client || 'No client name')} ${p.address ? '• ' + esc(p.address) : ''}</div>
              ${contactHtml}
            </div>
            <div class="row" style="gap:0.3rem;">
              ${p.clientType ? `<span class="badge">${esc(p.clientType)}</span>` : ''}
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
            <a class="btn btn-sm btn-soft" href="../map/index.html?propertyId=${encodeURIComponent(p.id)}">🗺️ Map</a>
            <a class="btn btn-sm btn-soft" href="../measurements/index.html?propertyId=${encodeURIComponent(p.id)}">Measure</a>
            <a class="btn btn-sm btn-soft" href="../calculator/index.html?propertyId=${encodeURIComponent(p.id)}">🌱🧪 Calc</a>
            <button type="button" class="btn btn-sm btn-soft prop-history-btn" data-id="${esc(p.id)}">📜 App History</button>
            <a class="btn btn-sm" href="../records/index.html?propertyId=${encodeURIComponent(p.id)}">📋 Records</a>
            <button type="button" class="btn btn-sm prop-edit-btn" data-id="${esc(p.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger prop-del-btn" data-id="${esc(p.id)}">Delete</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function openHistoryModal(p) {
    const data = store.load();
    const recs = (data.records || []).filter(function (r) { return r.propertyId === p.id; })
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });
    const events = (data.calendarEvents || []).filter(function (ev) { return ev.propertyId === p.id; })
      .sort(function (a, b) { return String(b.date || '').localeCompare(String(a.date || '')); });

    const totalCost = recs.reduce(function (s, r) { return s + (Number(r.cost) || 0); }, 0);
    const paidCost = recs.reduce(function (s, r) { return s + (r.paid ? (Number(r.cost) || 0) : 0); }, 0);
    const unpaidCost = totalCost - paidCost;

    const rowsHtml = recs.map(function (r) {
      const wx = [r.weatherTemp ? r.weatherTemp + '°F' : '', r.weatherWind || '', r.propertyConditions || ''].filter(Boolean).join(' • ');
      return `<tr>
        <td>${esc(r.date || '—')}</td>
        <td><span class="badge">${esc(r.type || 'app')}</span></td>
        <td><strong>${esc(r.productName || '—')}</strong>${r.notes ? `<div class="small muted">${esc(r.notes)}</div>` : ''}</td>
        <td>${esc(r.rateText || r.rateDisplay || '—')}<br><span class="small muted">${esc(r.totalAppliedText || r.totalProductDisplay || '')}</span></td>
        <td>${wx ? `<span class="small">${esc(wx)}</span>` : '<span class="small muted">—</span>'}</td>
        <td>${u.money(r.cost || 0)}</td>
        <td><span class="badge ${r.paid ? 'badge-green' : 'badge-amber'}">${r.paid ? 'Paid' : 'Unpaid'}</span></td>
      </tr>`;
    }).join('');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:780px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <div>
            <h3 style="margin:0;">📜 Application History — ${esc(p.name)}</h3>
            <div class="small muted">${esc(p.client || 'No contact')} ${p.phone ? '• ' + esc(p.phone) : ''} ${p.email ? '• ' + esc(p.email) : ''}</div>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="hist-close">✕</button>
        </div>

        <div class="grid grid-3" style="margin-bottom:0.9rem;">
          <div style="background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.6rem;">
            <div class="small muted">Logged Applications</div>
            <div style="font-size:1.15rem; font-weight:700;">${recs.length} <span class="small muted">(${events.length} cal visits)</span></div>
          </div>
          <div style="background:var(--primary-soft); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.6rem;">
            <div class="small muted">Paid Value</div>
            <div style="font-size:1.15rem; font-weight:700;">${u.money(paidCost)}</div>
          </div>
          <div style="background:var(--warn-soft); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.6rem;">
            <div class="small muted">Unpaid / Open</div>
            <div style="font-size:1.15rem; font-weight:700;">${u.money(unpaidCost)}</div>
          </div>
        </div>

        ${rowsHtml
          ? `<div class="table-wrap" style="max-height:320px; overflow-y:auto;"><table><thead><tr><th>Date</th><th>Type</th><th>Product</th><th>Rate / Total</th><th>Weather &amp; Site</th><th>Cost</th><th>Status</th></tr></thead><tbody>${rowsHtml}</tbody></table></div>`
          : '<div class="empty-state">No applications recorded for this client yet. Use the Calculator or Records tab to log one.</div>'}

        <div class="row" style="justify-content:space-between; margin-top:0.9rem;">
          <div class="row">
            <a class="btn btn-soft btn-sm" href="../records/index.html?propertyId=${encodeURIComponent(p.id)}">Open in Records</a>
            <button type="button" class="btn btn-primary btn-sm" id="hist-report-btn">📊 Generate Client Report</button>
          </div>
          <button type="button" class="btn btn-ghost btn-sm" id="hist-close-bottom">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const repBtn = backdrop.querySelector('#hist-report-btn');
    if (repBtn) repBtn.addEventListener('click', function () {
      backdrop.remove();
      if (window.TurfReports) window.TurfReports.openReportModal({ propertyId: p.id, preset: 'yearly' });
    });
    backdrop.querySelector('#hist-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.querySelector('#hist-close-bottom').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  function clearForm() {
    document.getElementById('prop-id').value = '';
    document.getElementById('prop-name').value = '';
    document.getElementById('prop-client').value = '';
    document.getElementById('prop-client-type').value = 'Residential / Other';
    document.getElementById('prop-address').value = '';
    document.getElementById('prop-phone').value = '';
    document.getElementById('prop-email').value = '';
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
        clientType: document.getElementById('prop-client-type').value,
        address: document.getElementById('prop-address').value.trim(),
        phone: document.getElementById('prop-phone').value.trim(),
        email: document.getElementById('prop-email').value.trim(),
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
      const histBtn = e.target.closest('.prop-history-btn');
      const editBtn = e.target.closest('.prop-edit-btn');
      const delBtn = e.target.closest('.prop-del-btn');
      if (histBtn) {
        const p = store.getProperties().find(function (x) { return x.id === histBtn.dataset.id; });
        if (p) openHistoryModal(p);
      } else if (editBtn) {
        const p = store.getProperties().find(function (x) { return x.id === editBtn.dataset.id; });
        if (!p) return;
        document.getElementById('prop-id').value = p.id;
        document.getElementById('prop-name').value = p.name;
        document.getElementById('prop-client').value = p.client || '';
        document.getElementById('prop-client-type').value = p.clientType || 'Residential / Other';
        document.getElementById('prop-address').value = p.address || '';
        document.getElementById('prop-phone').value = p.phone || '';
        document.getElementById('prop-email').value = p.email || '';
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
