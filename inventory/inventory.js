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

  function renderBudgetCard(items, totalStockValue) {
    const el = document.getElementById('inv-budget-card');
    if (!el) return;
    const data = store.load();
    const cp = data.companyProfile || {};
    const b = cp.budgets || {};
    const profileMaterialBudget = (Number(b.fertilizer) || 0) + (Number(b.seed) || 0) + (Number(b.chemical) || 0);
    const budget = cp.inventoryBudgetOverride != null && cp.inventoryBudgetOverride !== ''
      ? Number(cp.inventoryBudgetOverride)
      : profileMaterialBudget;

    const usageList = (data.inventoryUsage || []).filter(function (x) { return Number(x.delta) < 0; });
    const usedCost = usageList.reduce(function (s, x) { return s + (Number(x.cost) || 0); }, 0);
    const committedSpend = totalStockValue + usedCost;
    const remaining = budget - committedSpend;
    const pct = budget > 0 ? Math.min(100, Math.round((committedSpend / budget) * 100)) : 0;
    const overBudget = budget > 0 && remaining < 0;

    el.innerHTML = `
      <div class="card-header" style="margin-bottom:0.65rem;">
        <div>
          <h2 class="card-title">💰 Material &amp; Inventory Budget Line</h2>
          <div class="small muted">Tracks current stock value + logged product usage against your Fertilizer, Seed &amp; Chemical budget.</div>
        </div>
        <div class="row">
          <button type="button" class="btn btn-sm btn-soft" id="inv-set-budget-btn">${budget > 0 ? 'Adjust Budget' : 'Set Budget'}</button>
          <button type="button" class="btn btn-sm" id="inv-open-profile-btn">Company Profile</button>
        </div>
      </div>

      ${budget > 0 ? `
        <div class="grid grid-4" style="margin-bottom:0.75rem;">
          <div><div class="small muted">Material Budget</div><strong>${u.money(budget)}</strong></div>
          <div><div class="small muted">Stock On Hand + Used</div><strong>${u.money(totalStockValue)} + ${u.money(usedCost)} = ${u.money(committedSpend)}</strong></div>
          <div><div class="small muted">Budget Status</div><strong style="color:${overBudget ? 'var(--danger)' : 'var(--primary-text)'};">${overBudget ? 'OVER BUDGET by ' + u.money(Math.abs(remaining)) : u.money(remaining) + ' remaining'}</strong></div>
          <div><div class="small muted">Utilization</div><strong>${Math.round((committedSpend / budget) * 100)}% used</strong></div>
        </div>
        <div style="height:10px; border-radius:999px; background:var(--surface-alt); border:1px solid var(--border); overflow:hidden;">
          <div style="height:100%; width:${pct}%; background:${overBudget ? 'var(--danger)' : (pct >= 85 ? 'var(--warn)' : 'var(--primary)')};"></div>
        </div>
      ` : `
        <div class="small muted">No fertilizer/seed/chemical budget set yet. Click <strong>Set Budget</strong> or complete your <strong>Company Profile</strong> to track remaining budget and over-budget alerts here.</div>
      `}
    `;

    const setBtn = document.getElementById('inv-set-budget-btn');
    if (setBtn) {
      setBtn.addEventListener('click', function () {
        const val = prompt('Enter total Inventory / Material Budget ($):', budget > 0 ? String(budget) : '5000');
        if (val === null) return;
        const num = Math.max(0, Number(val) || 0);
        store.update(function (d) {
          if (!d.companyProfile) d.companyProfile = {};
          d.companyProfile.inventoryBudgetOverride = num;
        });
        layout.toast('Inventory budget updated.');
        render();
      });
    }
    const profBtn = document.getElementById('inv-open-profile-btn');
    if (profBtn) {
      profBtn.addEventListener('click', function () {
        if (layout.openCompanyProfileModal) layout.openCompanyProfileModal();
      });
    }
  }

  function addDaysISO(iso, days) {
    const p = String(iso || store.todayISO(0)).split('-').map(Number);
    const dt = new Date(p[0], (p[1] || 1) - 1, p[2] || 1);
    dt.setDate(dt.getDate() + days);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
  }

  function openUsageReportModal() {
    const data = store.load();
    const items = data.inventory || [];
    const usageLogs = (data.inventoryUsage || []).filter(function (x) { return Number(x.delta) < 0; });
    const records = data.records || [];

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:780px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <h3 style="margin:0;">📊 Inventory Availability &amp; Usage Report</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="invrep-close">✕</button>
        </div>

        <div class="row" style="justify-content:space-between; margin-bottom:0.85rem;">
          <div class="segmented" id="invrep-range-tabs">
            <button type="button" data-range="month" class="active">Last Month (30d)</button>
            <button type="button" data-range="year">Last Year (365d)</button>
            <button type="button" data-range="all">All Time</button>
          </div>
          <div class="row">
            <button type="button" class="btn btn-soft btn-sm" id="invrep-csv">⬇ Export CSV</button>
            <button type="button" class="btn btn-primary btn-sm" id="invrep-print">🖨 Print</button>
          </div>
        </div>

        <div id="invrep-body" style="max-height:420px; overflow-y:auto;"></div>
      </div>
    `;
    document.body.appendChild(backdrop);

    let activeRange = 'month';

    function getWindowData() {
      const today = store.todayISO(0);
      const start = activeRange === 'month' ? addDaysISO(today, -30)
        : (activeRange === 'year' ? addDaysISO(today, -365) : '0000-01-01');

      const periodUsage = usageLogs.filter(function (uItem) { return (uItem.date || '') >= start; });
      const periodRecords = records.filter(function (r) { return (r.date || '') >= start && r.productName; });

      const availValue = items.reduce(function (s, i) { return s + (Number(i.quantity) || 0) * (Number(i.costPerUnit) || 0); }, 0);
      const usedFromLogsCost = periodUsage.reduce(function (s, uItem) { return s + (Number(uItem.cost) || 0); }, 0);
      const usedFromLogsUnits = periodUsage.reduce(function (s, uItem) { return s + Math.abs(Number(uItem.delta) || 0); }, 0);
      const loggedRecCost = periodRecords.reduce(function (s, r) { return s + (Number(r.cost) || 0); }, 0);

      return { start, periodUsage, periodRecords, availValue, usedFromLogsCost, usedFromLogsUnits, loggedRecCost };
    }

    function renderModalBody() {
      const w = getWindowData();
      const stockRows = items.map(function (i) {
        const qty = Number(i.quantity) || 0;
        const val = qty * (Number(i.costPerUnit) || 0);
        const status = qty <= 0 ? 'Out' : (qty <= Number(i.lowStockThreshold || 0) ? 'Low' : 'Available');
        const cls = qty <= 0 ? 'badge-red' : (qty <= Number(i.lowStockThreshold || 0) ? 'badge-amber' : 'badge-green');
        return `<tr>
          <td><strong>${esc(i.name)}</strong></td>
          <td>${esc(i.category)}</td>
          <td class="num">${u.fmt(qty, 1)} × ${u.fmt(i.packageSize, 1)} ${esc(i.packageUnit)}</td>
          <td class="num">${u.money(val)}</td>
          <td><span class="badge ${cls}">${status}</span></td>
        </tr>`;
      }).join('');

      const usageRows = w.periodUsage.map(function (x) {
        return `<tr>
          <td>${esc(x.date)}</td>
          <td><strong>${esc(x.itemName || 'Product')}</strong></td>
          <td class="num">${u.fmt(Math.abs(Number(x.delta) || 0), 2)} pkg</td>
          <td class="num">${u.money(x.cost || 0)}</td>
          <td>${esc(x.source || 'Inventory')}</td>
        </tr>`;
      }).join('');

      const recRows = w.periodRecords.map(function (r) {
        return `<tr>
          <td>${esc(r.date)}</td>
          <td><strong>${esc(r.productName)}</strong></td>
          <td>${esc(r.propertyName || 'Custom Site')}</td>
          <td>${esc(r.totalAppliedText || r.rateText || '—')}</td>
          <td class="num">${u.money(r.cost || 0)}</td>
        </tr>`;
      }).join('');

      backdrop.querySelector('#invrep-body').innerHTML = `
        <div class="grid grid-3" style="margin-bottom:0.9rem;">
          <div style="background:var(--primary-soft); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.65rem;">
            <div class="small muted">Currently Available Stock</div>
            <div style="font-size:1.15rem; font-weight:700;">${u.money(w.availValue)}</div>
            <div class="small muted">${items.filter(function (i) { return Number(i.quantity) > 0; }).length} of ${items.length} products in stock</div>
          </div>
          <div style="background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.65rem;">
            <div class="small muted">Inventory Units Used</div>
            <div style="font-size:1.15rem; font-weight:700;">${u.fmt(w.usedFromLogsUnits, 1)} units</div>
            <div class="small muted">${u.money(w.usedFromLogsCost)} inventory value used</div>
          </div>
          <div style="background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.65rem;">
            <div class="small muted">Applied in Work Records</div>
            <div style="font-size:1.15rem; font-weight:700;">${w.periodRecords.length} apps</div>
            <div class="small muted">${u.money(w.loggedRecCost)} logged value</div>
          </div>
        </div>

        <h4 style="margin:0.4rem 0;">📦 Currently Available Stock</h4>
        ${stockRows
          ? `<div class="table-wrap" style="margin-bottom:0.9rem;"><table><thead><tr><th>Product</th><th>Category</th><th class="num">Available Qty</th><th class="num">Value</th><th>Status</th></tr></thead><tbody>${stockRows}</tbody></table></div>`
          : '<p class="small muted">No inventory items added yet.</p>'}

        <h4 style="margin:0.6rem 0 0.4rem;">📉 Stock Deductions Used (${activeRange === 'month' ? 'Last 30 Days' : (activeRange === 'year' ? 'Last 365 Days' : 'All Time')})</h4>
        ${usageRows
          ? `<div class="table-wrap" style="margin-bottom:0.9rem;"><table><thead><tr><th>Date</th><th>Product</th><th class="num">Qty Deducted</th><th class="num">Cost</th><th>Source</th></tr></thead><tbody>${usageRows}</tbody></table></div>`
          : '<p class="small muted">No stock deductions recorded in this period yet (use "−" in Inventory or Deduct Stock in Calculator).</p>'}

        <h4 style="margin:0.6rem 0 0.4rem;">📋 Product Usage from Application Records</h4>
        ${recRows
          ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Product</th><th>Client</th><th>Amount Applied</th><th class="num">Cost</th></tr></thead><tbody>${recRows}</tbody></table></div>`
          : '<p class="small muted">No product applications recorded in this period.</p>'}
      `;
    }

    renderModalBody();

    backdrop.querySelector('#invrep-range-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-range]');
      if (!btn) return;
      activeRange = btn.dataset.range;
      backdrop.querySelectorAll('#invrep-range-tabs button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderModalBody();
    });

    backdrop.querySelector('#invrep-csv').addEventListener('click', function () {
      const w = getWindowData();
      const rows = [['Type', 'Date', 'Product', 'Details / Client', 'Qty / Amount', 'Value / Cost']];
      items.forEach(function (i) {
        rows.push(['Available Stock', store.todayISO(0), i.name, i.category, `${i.quantity} x ${i.packageSize} ${i.packageUnit}`, ((Number(i.quantity) || 0) * (Number(i.costPerUnit) || 0)).toFixed(2)]);
      });
      w.periodUsage.forEach(function (x) {
        rows.push(['Stock Deduction', x.date, x.itemName, x.source || '', Math.abs(Number(x.delta) || 0), Number(x.cost || 0).toFixed(2)]);
      });
      w.periodRecords.forEach(function (r) {
        rows.push(['Application Record', r.date, r.productName, r.propertyName || '', r.totalAppliedText || '', Number(r.cost || 0).toFixed(2)]);
      });
      const csv = rows.map(function (r) {
        return r.map(function (v) { return `"${String(v == null ? '' : v).replace(/"/g, '""')}"`; }).join(',');
      }).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `turfops-inventory-${activeRange}-${store.todayISO(0)}.csv`;
      a.click();
      layout.toast('Inventory report CSV downloaded.');
    });

    backdrop.querySelector('#invrep-print').addEventListener('click', function () {
      const win = window.open('', '_blank', 'width=900,height=700');
      if (!win) { window.print(); return; }
      win.document.write(`<!DOCTYPE html><html><head><title>Inventory Report</title><style>body{font-family:system-ui,sans-serif;padding:24px;} table{width:100%;border-collapse:collapse;margin-bottom:14px;font-size:12px;} th,td{border:1px solid #d5ded5;padding:6px;text-align:left;} th{background:#f1f5f1;} .grid{display:grid;gap:10px;grid-template-columns:repeat(3,1fr);margin-bottom:14px;} .num{text-align:right;}</style></head><body><h2>TurfOps Pro — Inventory Availability &amp; Usage (${activeRange})</h2>${backdrop.querySelector('#invrep-body').innerHTML}</body></html>`);
      win.document.close();
      win.focus();
      win.print();
    });

    backdrop.querySelector('#invrep-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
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

    renderBudgetCard(items, totalValue);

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
    const repBtn = document.getElementById('inv-report-btn');
    if (repBtn) repBtn.addEventListener('click', openUsageReportModal);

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
