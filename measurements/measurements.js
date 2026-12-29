(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let activePropId = '';
  let additions = [];
  let exclusions = [];

  function renderDimInputs(prefix, shape) {
    const wrap = document.getElementById(`${prefix}-dims-wrap`);
    if (shape === 'direct') {
      wrap.innerHTML = `
        <div class="field">
          <label for="${prefix}-val1">Area Value</label>
          <div class="input-group">
            <input type="number" id="${prefix}-val1" class="input" min="0" step="any" value="1000" required />
            <select id="${prefix}-unit" class="input unit-select">
              <option value="sqft">sq ft</option>
              <option value="msqft">1,000 sq ft</option>
              <option value="acre">acres</option>
              <option value="sqyd">sq yd</option>
              <option value="sqm">sq m</option>
            </select>
          </div>
        </div>
      `;
    } else if (shape === 'circle') {
      wrap.innerHTML = `
        <div class="field">
          <label for="${prefix}-val1">Diameter</label>
          <div class="input-group">
            <input type="number" id="${prefix}-val1" class="input" min="0" step="any" value="10" required />
            <select id="${prefix}-unit" class="input unit-select">
              <option value="ft">feet</option>
              <option value="yd">yards</option>
              <option value="in">inches</option>
              <option value="m">meters</option>
            </select>
          </div>
        </div>
      `;
    } else {
      const l1 = shape === 'triangle' ? 'Base' : 'Length';
      const l2 = shape === 'triangle' ? 'Height' : 'Width';
      wrap.innerHTML = `
        <div class="field">
          <label for="${prefix}-val1">${l1}</label>
          <input type="number" id="${prefix}-val1" class="input" min="0" step="any" value="50" required />
        </div>
        <div class="field">
          <label for="${prefix}-val2">${l2}</label>
          <input type="number" id="${prefix}-val2" class="input" min="0" step="any" value="30" required />
        </div>
        <div class="field">
          <label for="${prefix}-unit">Unit</label>
          <select id="${prefix}-unit" class="input">
            <option value="ft">feet</option>
            <option value="yd">yards</option>
            <option value="in">inches</option>
            <option value="m">meters</option>
          </select>
        </div>
      `;
    }
  }

  function computeSqFtFromForm(prefix, shape) {
    const v1 = Math.max(0, Number(document.getElementById(`${prefix}-val1`).value) || 0);
    const unit = document.getElementById(`${prefix}-unit`).value;
    const qty = Math.max(1, parseInt(document.getElementById(`${prefix}-qty`).value, 10) || 1);
    let singleSqFt = 0;
    let detail = '';

    if (shape === 'direct') {
      singleSqFt = u.toSqFt(v1, unit);
      detail = `${u.fmt(v1, 2)} ${u.AREA_LABELS[unit]}`;
    } else if (shape === 'circle') {
      const diamFt = u.lengthToFt(v1, unit);
      const r = diamFt / 2;
      singleSqFt = Math.PI * r * r;
      detail = `Ø ${u.fmt(v1, 1)} ${unit}`;
    } else if (shape === 'triangle') {
      const v2 = Math.max(0, Number(document.getElementById(`${prefix}-val2`).value) || 0);
      singleSqFt = 0.5 * u.lengthToFt(v1, unit) * u.lengthToFt(v2, unit);
      detail = `½ × ${u.fmt(v1, 1)} × ${u.fmt(v2, 1)} ${unit}`;
    } else {
      const v2 = Math.max(0, Number(document.getElementById(`${prefix}-val2`).value) || 0);
      singleSqFt = u.lengthToFt(v1, unit) * u.lengthToFt(v2, unit);
      detail = `${u.fmt(v1, 1)} × ${u.fmt(v2, 1)} ${unit}`;
    }

    const totalSqFt = singleSqFt * qty;
    if (qty > 1) detail = `${qty} × (${detail})`;
    return { sqFt: totalSqFt, detail };
  }

  function populatePropertySelect() {
    const props = store.getProperties();
    const sel = document.getElementById('meas-property');
    sel.innerHTML = '<option value="">— Scratch Calculation (Not Linked) —</option>' +
      props.map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)} (Net: ${u.fmt(p.netSqFt, 0)} sq ft)</option>`;
      }).join('');
    if (activePropId) sel.value = activePropId;
  }

  function loadProperty(propId) {
    activePropId = propId || '';
    const prop = store.getProperties().find(function (p) { return p.id === activePropId; });
    if (prop) {
      additions = (prop.measurementAdditions || []).map(function (x) { return Object.assign({}, x); });
      exclusions = (prop.measurementExclusions || []).map(function (x) { return Object.assign({}, x); });
      if (!additions.length && prop.grossSqFt > 0) {
        additions.push({ id: store.uid('ma'), label: 'Property Base Turf', shape: 'direct', sqFt: prop.grossSqFt, detail: `${u.fmt(prop.grossSqFt, 0)} sq ft` });
      }
    } else {
      additions = [];
      exclusions = [];
    }
    updateLinks();
    render();
  }

  function updateLinks() {
    const suffix = activePropId ? `?propertyId=${encodeURIComponent(activePropId)}` : '';
    const mapSuffix = activePropId ? `?propertyId=${encodeURIComponent(activePropId)}` : '';
    document.getElementById('meas-to-seed').href = `../calculator/index.html${suffix ? suffix + '&mode=seeding' : '?mode=seeding'}`;
    document.getElementById('meas-to-fert').href = `../calculator/index.html${suffix ? suffix + '&mode=granular' : '?mode=granular'}`;
    const mapEl = document.getElementById('meas-to-map');
    if (mapEl) mapEl.href = `../map/index.html${mapSuffix}`;
  }

  function render() {
    const gross = additions.reduce(function (s, a) { return s + (Number(a.sqFt) || 0); }, 0);
    const deducted = exclusions.reduce(function (s, e) { return s + (Number(e.sqFt) || 0); }, 0);
    const net = Math.max(0, gross - deducted);

    document.getElementById('meas-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Gross Turf Added (+)</div>
        <div class="kpi-value" style="color:var(--primary);">${u.fmt(gross, 0)} sq ft</div>
        <div class="kpi-note">${additions.length} turf section(s)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Exclusions Subtracted (−)</div>
        <div class="kpi-value" style="color:var(--danger);">−${u.fmt(deducted, 0)} sq ft</div>
        <div class="kpi-note">${exclusions.length} exclusion item(s)</div>
      </div>
      <div class="kpi" style="border-color:var(--primary); background:var(--primary-soft);">
        <div class="kpi-label" style="color:var(--primary-text);">Net Treatable Turf</div>
        <div class="kpi-value" style="color:var(--primary-text);">${u.fmt(net, 0)} sq ft</div>
        <div class="kpi-note">${u.fmt(net / 1000, 2)} M (1,000 sq ft units)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Area Conversions</div>
        <div class="kpi-value">${u.fmt(u.fromSqFt(net, 'acre'), 3)} ac</div>
        <div class="kpi-note">${u.fmt(u.fromSqFt(net, 'sqyd'), 0)} sq yd • ${u.fmt(u.fromSqFt(net, 'sqm'), 0)} sq m</div>
      </div>
    `;

    const addList = document.getElementById('add-list');
    if (!additions.length) {
      addList.innerHTML = '<div class="empty-state">No turf areas added yet. Use the form above to add square footage.</div>';
    } else {
      addList.innerHTML = additions.map(function (a) {
        return `
          <div class="todo-item" style="justify-content:space-between; border-left:4px solid var(--primary);">
            <div>
              <div class="todo-title">${esc(a.label)}</div>
              <div class="todo-meta">
                <span>${esc(a.detail || '')}</span>
                <span class="badge badge-green">+${u.fmt(a.sqFt, 0)} sq ft</span>
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-danger del-add-btn" data-id="${esc(a.id)}">✕</button>
          </div>
        `;
      }).join('');
    }

    const byCat = {};
    exclusions.forEach(function (e) {
      const cat = e.category || 'Other';
      byCat[cat] = (byCat[cat] || 0) + (Number(e.sqFt) || 0);
    });
    document.getElementById('sub-category-summary').innerHTML = Object.keys(byCat).map(function (cat) {
      return `<span class="badge badge-amber">${esc(cat)}: −${u.fmt(byCat[cat], 0)} sq ft</span>`;
    }).join('');

    const subList = document.getElementById('sub-list');
    if (!exclusions.length) {
      subList.innerHTML = '<div class="empty-state">No exclusions subtracted yet (trees, landscape beds, playgrounds, patios).</div>';
    } else {
      subList.innerHTML = exclusions.map(function (e) {
        return `
          <div class="todo-item" style="justify-content:space-between; border-left:4px solid var(--danger);">
            <div>
              <div class="todo-title">${esc(e.label)}</div>
              <div class="todo-meta">
                <span class="badge">${esc(e.category || 'Exclusion')}</span>
                <span>${esc(e.detail || '')}</span>
                <span class="badge badge-red">−${u.fmt(e.sqFt, 0)} sq ft</span>
              </div>
            </div>
            <button type="button" class="btn btn-sm btn-danger del-sub-btn" data-id="${esc(e.id)}">✕</button>
          </div>
        `;
      }).join('');
    }
  }

  function saveToActiveProperty() {
    const gross = Math.round(additions.reduce(function (s, a) { return s + (Number(a.sqFt) || 0); }, 0));
    const deducted = Math.round(exclusions.reduce(function (s, e) { return s + (Number(e.sqFt) || 0); }, 0));
    const net = Math.max(0, gross - deducted);

    if (!activePropId) {
      const name = prompt('Enter a Property Name to save these measurements:');
      if (!name || !name.trim()) return;
      const created = store.upsertProperty({
        name: name.trim(),
        client: '',
        address: '',
        turfType: 'Tall Fescue',
        grossSqFt: gross,
        exclusionsSqFt: deducted,
        netSqFt: net,
        measurementAdditions: additions,
        measurementExclusions: exclusions,
        notes: ''
      });
      activePropId = created.id;
      populatePropertySelect();
      updateLinks();
      layout.toast(`Saved "${created.name}" (${u.fmt(net, 0)} net sq ft)!`);
      return;
    }

    const existing = store.getProperties().find(function (p) { return p.id === activePropId; });
    if (!existing) return;
    store.upsertProperty(Object.assign({}, existing, {
      grossSqFt: gross,
      exclusionsSqFt: deducted,
      netSqFt: net,
      measurementAdditions: additions,
      measurementExclusions: exclusions
    }));
    populatePropertySelect();
    layout.toast(`Updated "${existing.name}" — Net Turf: ${u.fmt(net, 0)} sq ft`);
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('measurements');
    renderDimInputs('add', document.getElementById('add-shape').value);
    renderDimInputs('sub', document.getElementById('sub-shape').value);

    const paramProp = store.getQueryParam('propertyId');
    const props = store.getProperties();
    activePropId = paramProp || (props[0] ? props[0].id : '');
    populatePropertySelect();
    loadProperty(activePropId);

    window.addEventListener('turfops:synced', function () {
      const propsNow = store.getProperties();
      if (!activePropId && propsNow[0]) activePropId = propsNow[0].id;
      populatePropertySelect();
      loadProperty(activePropId);
    });

    document.getElementById('meas-property').addEventListener('change', function (e) {
      loadProperty(e.target.value);
    });

    document.getElementById('meas-create-prop-btn').addEventListener('click', function () {
      const nameInput = document.getElementById('meas-new-prop-name');
      const name = nameInput.value.trim();
      if (!name) return;
      const created = store.upsertProperty({
        name: name,
        client: '',
        address: '',
        turfType: 'Tall Fescue',
        grossSqFt: 0,
        exclusionsSqFt: 0,
        netSqFt: 0,
        measurementAdditions: [],
        measurementExclusions: [],
        notes: ''
      });
      nameInput.value = '';
      activePropId = created.id;
      populatePropertySelect();
      loadProperty(activePropId);
      layout.toast(`Created property "${created.name}".`);
    });

    document.getElementById('add-shape').addEventListener('change', function (e) {
      renderDimInputs('add', e.target.value);
    });
    document.getElementById('sub-shape').addEventListener('change', function (e) {
      renderDimInputs('sub', e.target.value);
    });

    document.getElementById('add-turf-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const label = document.getElementById('add-label').value.trim();
      const shape = document.getElementById('add-shape').value;
      const res = computeSqFtFromForm('add', shape);
      if (res.sqFt <= 0) return;
      additions.push({
        id: store.uid('ma'),
        label: label,
        shape: shape,
        sqFt: Math.round(res.sqFt),
        detail: res.detail
      });
      document.getElementById('add-label').value = '';
      render();
    });

    document.getElementById('sub-excl-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const label = document.getElementById('sub-label').value.trim();
      const category = document.getElementById('sub-category').value;
      const shape = document.getElementById('sub-shape').value;
      const res = computeSqFtFromForm('sub', shape);
      if (res.sqFt <= 0) return;
      exclusions.push({
        id: store.uid('me'),
        label: label,
        category: category,
        shape: shape,
        sqFt: Math.round(res.sqFt),
        detail: res.detail
      });
      document.getElementById('sub-label').value = '';
      render();
    });

    document.getElementById('add-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.del-add-btn');
      if (!btn) return;
      additions = additions.filter(function (a) { return a.id !== btn.dataset.id; });
      render();
    });

    document.getElementById('sub-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.del-sub-btn');
      if (!btn) return;
      exclusions = exclusions.filter(function (x) { return x.id !== btn.dataset.id; });
      render();
    });

    document.getElementById('meas-save-prop-btn').addEventListener('click', saveToActiveProperty);
  });
})();
