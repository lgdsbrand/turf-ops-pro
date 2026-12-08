(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let filteredRecords = [];

  function populateDropdowns() {
    const data = store.load();
    const propOpts = data.properties.map(function (p) {
      return `<option value="${esc(p.id)}">${esc(p.name)}</option>`;
    }).join('');
    document.getElementById('rec-property').innerHTML = '<option value="">Custom / General</option>' + propOpts;
    document.getElementById('rec-filter-prop').innerHTML = '<option value="all">All Properties</option>' + propOpts;

    const crewOpts = data.crewMembers.map(function (c) {
      const sel = c === data.activeCrewMember ? 'selected' : '';
      return `<option value="${esc(c)}" ${sel}>${esc(c)}</option>`;
    }).join('');
    document.getElementById('rec-crew').innerHTML = crewOpts;
    document.getElementById('rec-filter-crew').innerHTML = '<option value="all">All Crew</option>' +
      data.crewMembers.map(function (c) { return `<option value="${esc(c)}">${esc(c)}</option>`; }).join('');
  }

  function typeBadgeClass(type) {
    if (type === 'Seeding') return 'badge-green';
    if (type === 'Fertilizing') return 'badge-blue';
    if (type === 'Weed/Pest') return 'badge-amber';
    return '';
  }

  function render() {
    const data = store.load();
    const records = data.records || [];
    const search = (document.getElementById('rec-search').value || '').trim().toLowerCase();
    const propF = document.getElementById('rec-filter-prop').value;
    const typeF = document.getElementById('rec-filter-type').value;
    const crewF = document.getElementById('rec-filter-crew').value;

    filteredRecords = records.filter(function (r) {
      if (propF !== 'all' && r.propertyId !== propF) return false;
      if (typeF !== 'all' && r.type !== typeF) return false;
      if (crewF !== 'all' && r.crewMember !== crewF) return false;
      if (search && !`${r.propertyName} ${r.productName} ${r.notes} ${r.rateText}`.toLowerCase().includes(search)) return false;
      return true;
    });

    const totalArea = filteredRecords.reduce(function (s, r) { return s + (Number(r.areaSqFt) || 0); }, 0);
    const totalCost = filteredRecords.reduce(function (s, r) { return s + (Number(r.cost) || 0); }, 0);

    document.getElementById('rec-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Logged Records</div>
        <div class="kpi-value">${filteredRecords.length}</div>
        <div class="kpi-note">Matching current filters</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Cumulative Area Treated</div>
        <div class="kpi-value">${u.fmt(totalArea, 0)} sq ft</div>
        <div class="kpi-note">${u.fmt(u.fromSqFt(totalArea, 'acre'), 2)} acres total</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Material / Job Cost</div>
        <div class="kpi-value">${u.money(totalCost)}</div>
        <div class="kpi-note">Across ${filteredRecords.length} record(s)</div>
      </div>
    `;

    const tbody = document.getElementById('rec-tbody');
    if (!filteredRecords.length) {
      tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:1.5rem;" class="muted">No records found. Log a record above or from the Seeding/Fertilizing calculators.</td></tr>';
      return;
    }

    tbody.innerHTML = filteredRecords.map(function (r) {
      return `
        <tr>
          <td style="white-space:nowrap;">${esc(r.date)}</td>
          <td><strong>${esc(r.propertyName || 'Custom Site')}</strong></td>
          <td><span class="badge ${typeBadgeClass(r.type)}">${esc(r.type)}</span></td>
          <td>
            <strong>${esc(r.productName)}</strong>
            ${r.notes ? `<div class="small muted">${esc(r.notes)}</div>` : ''}
          </td>
          <td class="num">${u.fmt(r.areaSqFt, 0)} sq ft</td>
          <td>${esc(r.rateText || '—')}</td>
          <td>${esc(r.totalAppliedText || '—')}</td>
          <td class="num">${u.money(r.cost || 0)}</td>
          <td>${esc(r.crewMember || '—')}</td>
          <td class="no-print">
            <button type="button" class="btn btn-sm btn-danger rec-del-btn" data-id="${esc(r.id)}">✕</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  function exportCSV() {
    const headers = ['Date', 'Property', 'Type', 'Product', 'AreaSqFt', 'Rate', 'TotalApplied', 'Cost', 'CrewMember', 'Notes'];
    const csvCell = function (val) {
      const s = String(val == null ? '' : val).replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = [headers.join(',')].concat(filteredRecords.map(function (r) {
      return [
        r.date, r.propertyName, r.type, r.productName, r.areaSqFt,
        r.rateText, r.totalAppliedText, r.cost, r.crewMember, r.notes
      ].map(csvCell).join(',');
    }));
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `turfops-records-${store.todayISO(0)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    layout.toast('CSV exported.');
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('records');
    populateDropdowns();
    document.getElementById('rec-date').value = store.todayISO(0);

    const paramProp = store.getQueryParam('propertyId');
    if (paramProp) {
      document.getElementById('rec-filter-prop').value = paramProp;
      document.getElementById('rec-property').value = paramProp;
      const prop = store.getProperties().find(function (p) { return p.id === paramProp; });
      if (prop) document.getElementById('rec-area').value = prop.netSqFt;
    }

    render();

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      render();
    });

    document.getElementById('rec-property').addEventListener('change', function (e) {
      const prop = store.getProperties().find(function (p) { return p.id === e.target.value; });
      if (prop) document.getElementById('rec-area').value = prop.netSqFt;
    });

    ['rec-search', 'rec-filter-prop', 'rec-filter-type', 'rec-filter-crew'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', render);
      document.getElementById(id).addEventListener('change', render);
    });

    document.getElementById('rec-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const propId = document.getElementById('rec-property').value;
      const prop = store.getProperties().find(function (p) { return p.id === propId; });

      store.addRecord({
        date: document.getElementById('rec-date').value || store.todayISO(0),
        propertyId: propId,
        propertyName: prop ? prop.name : 'Custom Site',
        type: document.getElementById('rec-type').value,
        productName: document.getElementById('rec-product').value.trim(),
        areaSqFt: Number(document.getElementById('rec-area').value) || 0,
        rateText: document.getElementById('rec-rate').value.trim(),
        totalAppliedText: document.getElementById('rec-total').value.trim(),
        cost: Number(document.getElementById('rec-cost').value) || 0,
        crewMember: document.getElementById('rec-crew').value,
        notes: document.getElementById('rec-notes').value.trim()
      });

      document.getElementById('rec-product').value = '';
      document.getElementById('rec-rate').value = '';
      document.getElementById('rec-total').value = '';
      document.getElementById('rec-notes').value = '';
      layout.toast('Record saved!');
      render();
    });

    document.getElementById('rec-tbody').addEventListener('click', function (e) {
      const btn = e.target.closest('.rec-del-btn');
      if (!btn) return;
      if (confirm('Delete this application record?')) {
        store.deleteRecord(btn.dataset.id);
        render();
      }
    });

    document.getElementById('rec-export-csv').addEventListener('click', exportCSV);
  });
})();
