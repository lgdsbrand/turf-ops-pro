(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  function render() {
    const props = store.getProperties();
    const query = (document.getElementById('prop-search').value || '').trim().toLowerCase();

    const totalNet = props.reduce(function (s, p) { return s + (Number(p.netSqFt) || 0); }, 0);
    const totalExcl = props.reduce(function (s, p) { return s + (Number(p.exclusionsSqFt) || 0); }, 0);

    document.getElementById('prop-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Total Properties</div>
        <div class="kpi-value">${props.length}</div>
        <div class="kpi-note">Active turf sites</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Net Turf Area</div>
        <div class="kpi-value">${u.fmt(totalNet, 0)} sq ft</div>
        <div class="kpi-note">${u.fmt(u.fromSqFt(totalNet, 'acre'), 2)} acres treatable</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Excluded Area</div>
        <div class="kpi-value">${u.fmt(totalExcl, 0)} sq ft</div>
        <div class="kpi-note">Trees, beds, playgrounds, hardscapes</div>
      </div>
    `;

    const filtered = props.filter(function (p) {
      if (!query) return true;
      return `${p.name} ${p.client} ${p.address} ${p.turfType}`.toLowerCase().includes(query);
    });

    const listEl = document.getElementById('prop-list');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No properties found. Add one above!</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (p) {
      return `
        <div class="card" style="background:var(--surface-alt);">
          <div class="card-header" style="margin-bottom:0.5rem;">
            <div>
              <h3 class="card-title">${esc(p.name)}</h3>
              <div class="small muted">${esc(p.client || 'No client')} ${p.address ? '• ' + esc(p.address) : ''}</div>
            </div>
            <span class="badge badge-green">${esc(p.turfType || 'Turf')}</span>
          </div>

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
    document.getElementById('prop-turf').value = '';
    document.getElementById('prop-gross').value = 10000;
    document.getElementById('prop-excl').value = 0;
    document.getElementById('prop-notes').value = '';
    document.getElementById('prop-form-title').textContent = 'Add / Edit Property';
    document.getElementById('prop-clear-btn').style.display = 'none';
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('properties');
    render();

    window.addEventListener('turfops:synced', render);

    document.getElementById('prop-search').addEventListener('input', render);
    document.getElementById('prop-clear-btn').addEventListener('click', clearForm);

    document.getElementById('prop-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('prop-id').value;
      const existing = id ? store.getProperties().find(function (p) { return p.id === id; }) : null;
      const gross = Math.max(0, Number(document.getElementById('prop-gross').value) || 0);
      const excl = Math.max(0, Number(document.getElementById('prop-excl').value) || 0);
      const net = Math.max(0, gross - excl);

      store.upsertProperty(Object.assign({}, existing || {}, {
        id: id || undefined,
        name: document.getElementById('prop-name').value.trim(),
        client: document.getElementById('prop-client').value.trim(),
        address: document.getElementById('prop-address').value.trim(),
        turfType: document.getElementById('prop-turf').value.trim() || 'Turfgrass',
        grossSqFt: gross,
        exclusionsSqFt: excl,
        netSqFt: net,
        notes: document.getElementById('prop-notes').value.trim()
      }));

      layout.toast(id ? 'Property updated!' : 'Property added!');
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
        document.getElementById('prop-turf').value = p.turfType || '';
        document.getElementById('prop-gross').value = p.grossSqFt || 0;
        document.getElementById('prop-excl').value = p.exclusionsSqFt || 0;
        document.getElementById('prop-notes').value = p.notes || '';
        document.getElementById('prop-form-title').textContent = `Editing: ${p.name}`;
        document.getElementById('prop-clear-btn').style.display = 'inline-flex';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (delBtn) {
        if (confirm('Delete this property?')) {
          store.deleteProperty(delBtn.dataset.id);
          render();
        }
      }
    });
  });
})();
