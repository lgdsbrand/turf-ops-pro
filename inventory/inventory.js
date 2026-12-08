(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  function inferForm(category, pkgUnit) {
    if (category === 'Grass Seed') return 'seed';
    if (category === 'Liquid Fertilizer' || u.LIQUID_TO_FLOZ[pkgUnit]) return 'liquid';
    if (category === 'Weed/Pest Control') return u.LIQUID_TO_FLOZ[pkgUnit] ? 'liquid' : 'chemical';
    return 'granular';
  }

  function formatRateLabel(item) {
    const label = u.DRY_RATE_LABELS[item.rateUnit] || u.LIQUID_RATE_LABELS[item.rateUnit] || item.rateUnit;
    return `${u.fmt(item.rateValue, 2)} ${label}`;
  }

  function calcCostPer1000(item) {
    const cost = Number(item.costPerUnit) || 0;
    const pkgSize = Number(item.packageSize) || 0;
    const rate = Number(item.rateValue) || 0;
    if (!cost || !pkgSize || !rate) return null;

    const isLiqRate = Boolean(u.LIQUID_RATE_TO_FLOZ_PER_1000[item.rateUnit]);
    const isLiqPkg = Boolean(u.LIQUID_TO_FLOZ[item.packageUnit]);

    if (isLiqRate && isLiqPkg) {
      const flozPer1000 = u.liquidRateToFlOzPer1000(rate, item.rateUnit);
      const pkgFloz = u.toFlOz(pkgSize, item.packageUnit);
      return pkgFloz > 0 ? (flozPer1000 / pkgFloz) * cost : null;
    }
    if (!isLiqRate && !isLiqPkg) {
      const lbsPer1000 = u.dryRateToLbsPer1000(rate, item.rateUnit);
      const pkgLbs = u.toLbs(pkgSize, item.packageUnit);
      return pkgLbs > 0 ? (lbsPer1000 / pkgLbs) * cost : null;
    }
    return null;
  }

  function render() {
    const items = store.getInventory();
    const search = (document.getElementById('inv-search').value || '').trim().toLowerCase();
    const catFilter = document.getElementById('inv-filter-cat').value;

    const totalValue = items.reduce(function (s, i) {
      return s + (Number(i.quantity) || 0) * (Number(i.costPerUnit) || 0);
    }, 0);
    const lowCount = items.filter(function (i) {
      return Number(i.quantity) <= Number(i.lowStockThreshold || 0);
    }).length;

    document.getElementById('inv-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Products Tracked</div>
        <div class="kpi-value">${items.length}</div>
        <div class="kpi-note">Fertilizers, seed &amp; turf products</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Inventory Value</div>
        <div class="kpi-value">${u.money(totalValue)}</div>
        <div class="kpi-note">Current stock on hand</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Low / Out of Stock</div>
        <div class="kpi-value" style="color:${lowCount > 0 ? 'var(--warn)' : 'var(--primary)'};">${lowCount}</div>
        <div class="kpi-note">${lowCount > 0 ? 'Items at or below reorder level' : 'All items stocked'}</div>
      </div>
    `;

    const filtered = items.filter(function (i) {
      if (catFilter !== 'all' && i.category !== catFilter) return false;
      if (search && !`${i.name} ${i.npk} ${i.notes} ${i.category}`.toLowerCase().includes(search)) return false;
      return true;
    });

    const tbody = document.getElementById('inv-tbody');
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:1.5rem;" class="muted">No inventory items match your filter.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (i) {
      const qty = Number(i.quantity) || 0;
      const thresh = Number(i.lowStockThreshold || 0);
      const statusBadge = qty <= 0
        ? '<span class="badge badge-red">Out</span>'
        : (qty <= thresh ? '<span class="badge badge-amber">Low</span>' : '<span class="badge badge-green">OK</span>');
      const cost1000 = calcCostPer1000(i);
      const totalVal = qty * (Number(i.costPerUnit) || 0);

      return `
        <tr data-id="${esc(i.id)}">
          <td>
            <strong>${esc(i.name)}</strong>
            ${i.npk ? `<span class="badge badge-blue" style="margin-left:0.35rem;">${esc(i.npk)}</span>` : ''}
            ${i.notes ? `<div class="small muted">${esc(i.notes)}</div>` : ''}
          </td>
          <td>${esc(i.category)}</td>
          <td>${esc(formatRateLabel(i))}</td>
          <td>${u.fmt(i.packageSize, 1)} ${esc(i.packageUnit)}</td>
          <td class="num">${u.money(i.costPerUnit)}</td>
          <td class="num">${cost1000 !== null ? u.money(cost1000) : '—'}</td>
          <td class="num">
            <div class="row" style="justify-content:flex-end; gap:0.3rem;">
              <button type="button" class="btn btn-sm inv-adj-btn" data-delta="-1" title="Use 1">−</button>
              <strong style="min-width:34px; text-align:center;">${u.fmt(qty, 1)}</strong>
              <button type="button" class="btn btn-sm inv-adj-btn" data-delta="1" title="Restock 1">+</button>
              ${statusBadge}
            </div>
          </td>
          <td class="num"><strong>${u.money(totalVal)}</strong></td>
          <td>
            <div class="row" style="gap:0.3rem;">
              <button type="button" class="btn btn-sm inv-edit-btn">Edit</button>
              <button type="button" class="btn btn-sm btn-danger inv-del-btn">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function clearForm() {
    document.getElementById('inv-id').value = '';
    document.getElementById('inv-name').value = '';
    document.getElementById('inv-category').value = 'Granular Fertilizer';
    document.getElementById('inv-npk').value = '';
    document.getElementById('inv-rate').value = 3.5;
    document.getElementById('inv-rate-unit').value = 'lbs_1000';
    document.getElementById('inv-pkg-size').value = 50;
    document.getElementById('inv-pkg-unit').value = 'lbs';
    document.getElementById('inv-cost').value = 35.00;
    document.getElementById('inv-qty').value = 10;
    document.getElementById('inv-low').value = 4;
    document.getElementById('inv-density').value = 0;
    document.getElementById('inv-notes').value = '';
    document.getElementById('inv-form-title').textContent = '➕ Add Fertilizer / Seed / Product';
    document.getElementById('inv-cancel-btn').style.display = 'none';
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('inventory');
    render();

    window.addEventListener('turfops:synced', render);

    document.getElementById('inv-search').addEventListener('input', render);
    document.getElementById('inv-filter-cat').addEventListener('change', render);
    document.getElementById('inv-cancel-btn').addEventListener('click', clearForm);

    document.getElementById('inv-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('inv-id').value;
      const category = document.getElementById('inv-category').value;
      const pkgUnit = document.getElementById('inv-pkg-unit').value;

      store.upsertInventory({
        id: id || undefined,
        name: document.getElementById('inv-name').value.trim(),
        category: category,
        form: inferForm(category, pkgUnit),
        npk: document.getElementById('inv-npk').value.trim(),
        rateValue: Number(document.getElementById('inv-rate').value) || 0,
        rateUnit: document.getElementById('inv-rate-unit').value,
        packageSize: Number(document.getElementById('inv-pkg-size').value) || 1,
        packageUnit: pkgUnit,
        costPerUnit: Number(document.getElementById('inv-cost').value) || 0,
        quantity: Number(document.getElementById('inv-qty').value) || 0,
        lowStockThreshold: Number(document.getElementById('inv-low').value) || 0,
        densityLbsPerGal: Number(document.getElementById('inv-density').value) || 0,
        notes: document.getElementById('inv-notes').value.trim()
      });

      layout.toast(id ? 'Inventory item updated!' : 'Added product to inventory!');
      clearForm();
      render();
    });

    document.getElementById('inv-tbody').addEventListener('click', function (e) {
      const row = e.target.closest('tr[data-id]');
      if (!row) return;
      const id = row.dataset.id;

      if (e.target.classList.contains('inv-adj-btn')) {
        const delta = Number(e.target.dataset.delta);
        store.adjustInventoryQty(id, delta);
        render();
      } else if (e.target.classList.contains('inv-edit-btn')) {
        const item = store.getInventory().find(function (i) { return i.id === id; });
        if (!item) return;
        document.getElementById('inv-id').value = item.id;
        document.getElementById('inv-name').value = item.name;
        document.getElementById('inv-category').value = item.category;
        document.getElementById('inv-npk').value = item.npk || '';
        document.getElementById('inv-rate').value = item.rateValue || 0;
        document.getElementById('inv-rate-unit').value = item.rateUnit || 'lbs_1000';
        document.getElementById('inv-pkg-size').value = item.packageSize || 50;
        document.getElementById('inv-pkg-unit').value = item.packageUnit || 'lbs';
        document.getElementById('inv-cost').value = item.costPerUnit || 0;
        document.getElementById('inv-qty').value = item.quantity || 0;
        document.getElementById('inv-low').value = item.lowStockThreshold || 0;
        document.getElementById('inv-density').value = item.densityLbsPerGal || 0;
        document.getElementById('inv-notes').value = item.notes || '';
        document.getElementById('inv-form-title').textContent = `Editing: ${item.name}`;
        document.getElementById('inv-cancel-btn').style.display = 'inline-flex';
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } else if (e.target.classList.contains('inv-del-btn')) {
        if (confirm('Delete this inventory item?')) {
          store.deleteInventory(id);
          render();
        }
      }
    });
  });
})();
