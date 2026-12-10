(function () {
  'use strict';

  const layout = window.TurfLayout;
  const u = window.TurfUnits;

  const EXTRA_LIQ_TO_FLOZ = Object.assign({
    tsp: 1 / 6,
    tbsp: 0.5
  }, u.LIQUID_TO_FLOZ);

  const EXTRA_LIQ_LABELS = [
    { key: 'floz', label: 'Fluid Ounces (fl oz)' },
    { key: 'tsp', label: 'Teaspoons (tsp)' },
    { key: 'tbsp', label: 'Tablespoons (tbsp)' },
    { key: 'cup', label: 'Cups' },
    { key: 'pt', label: 'Pints (pt)' },
    { key: 'qt', label: 'Quarts (qt)' },
    { key: 'gal', label: 'Gallons (gal)' },
    { key: 'mL', label: 'Milliliters (mL)' },
    { key: 'L', label: 'Liters (L)' }
  ];

  const SOLID_ROWS = [
    { key: 'oz', label: 'Ounces (oz)' },
    { key: 'lbs', label: 'Pounds (lbs)' },
    { key: 'g', label: 'Grams (g)' },
    { key: 'kg', label: 'Kilograms (kg)' },
    { key: 'ton', label: 'US Tons' }
  ];

  function renderLiquid() {
    const val = Number(document.getElementById('conv-liq-val').value) || 0;
    const from = document.getElementById('conv-liq-from').value;
    const to = document.getElementById('conv-liq-to').value;
    const floz = val * (EXTRA_LIQ_TO_FLOZ[from] || 1);
    const out = floz / (EXTRA_LIQ_TO_FLOZ[to] || 1);
    const toMeta = EXTRA_LIQ_LABELS.find(function (x) { return x.key === to; });

    document.getElementById('conv-liq-result').textContent =
      `${u.fmt(out, out < 1 ? 4 : 3)} ${toMeta ? toMeta.label : to}`;

    document.getElementById('conv-liq-table').innerHTML = EXTRA_LIQ_LABELS.map(function (row) {
      const v = floz / EXTRA_LIQ_TO_FLOZ[row.key];
      return `<tr><td>${row.label}</td><td class="num"><strong>${u.fmt(v, v < 1 ? 4 : 3)}</strong></td></tr>`;
    }).join('');
  }

  function renderSolid() {
    const val = Number(document.getElementById('conv-sol-val').value) || 0;
    const from = document.getElementById('conv-sol-from').value;
    const to = document.getElementById('conv-sol-to').value;
    const lbs = u.toLbs(val, from);
    const out = u.fromLbs(lbs, to);

    document.getElementById('conv-sol-result').textContent =
      `${u.fmt(out, out < 1 ? 4 : 3)} ${u.WEIGHT_LABELS[to] || to}`;

    document.getElementById('conv-sol-table').innerHTML = SOLID_ROWS.map(function (row) {
      const v = u.fromLbs(lbs, row.key);
      return `<tr><td>${row.label}</td><td class="num"><strong>${u.fmt(v, v < 1 ? 4 : 3)}</strong></td></tr>`;
    }).join('');
  }

  function renderRate() {
    const val = Number(document.getElementById('conv-rate-val').value) || 0;
    const from = document.getElementById('conv-rate-from').value;
    const isDry = Boolean(u.DRY_RATE_TO_LBS_PER_1000[from]);

    if (isDry) {
      const lbsPer1000 = u.dryRateToLbsPer1000(val, from);
      const keys = Object.keys(u.DRY_RATE_TO_LBS_PER_1000);
      document.getElementById('conv-rate-table').innerHTML = keys.map(function (k) {
        const v = lbsPer1000 / u.DRY_RATE_TO_LBS_PER_1000[k];
        return `<tr><td>${u.DRY_RATE_LABELS[k]}</td><td class="num"><strong>${u.fmt(v, 3)}</strong></td></tr>`;
      }).join('');
    } else {
      const flozPer1000 = u.liquidRateToFlOzPer1000(val, from);
      const keys = Object.keys(u.LIQUID_RATE_TO_FLOZ_PER_1000);
      document.getElementById('conv-rate-table').innerHTML = keys.map(function (k) {
        const v = flozPer1000 / u.LIQUID_RATE_TO_FLOZ_PER_1000[k];
        return `<tr><td>${u.LIQUID_RATE_LABELS[k]}</td><td class="num"><strong>${u.fmt(v, 3)}</strong></td></tr>`;
      }).join('');
    }
  }

  function renderDensity() {
    const gal = Number(document.getElementById('conv-dens-gal').value) || 0;
    const density = Number(document.getElementById('conv-dens-lbs').value) || 0;
    const totalLbs = gal * density;
    const totalKg = u.fromLbs(totalLbs, 'kg');
    const totalFlOz = u.fromFlOz(u.toFlOz(gal, 'gal'), 'floz');
    const ozPerFlOzWeight = totalLbs > 0 && totalFlOz > 0 ? (totalLbs * 16) / totalFlOz : 0;

    document.getElementById('conv-dens-result').innerHTML = `
      <div class="result-row"><span>Total Weight</span><strong>${u.fmt(totalLbs, 2)} lbs (${u.fmt(totalKg, 2)} kg)</strong></div>
      <div class="result-row"><span>Total Liquid Volume</span><strong>${u.fmt(totalFlOz, 1)} fl oz (${u.fmt(u.fromFlOz(totalFlOz, 'L'), 2)} L)</strong></div>
      <div class="result-row"><span>Dry Weight per fl oz</span><strong>${u.fmt(ozPerFlOzWeight, 3)} oz wt / fl oz</strong></div>
    `;
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('conversion');
    renderLiquid();
    renderSolid();
    renderRate();
    renderDensity();

    ['conv-liq-val', 'conv-liq-from', 'conv-liq-to'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderLiquid);
      document.getElementById(id).addEventListener('change', renderLiquid);
    });
    ['conv-sol-val', 'conv-sol-from', 'conv-sol-to'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderSolid);
      document.getElementById(id).addEventListener('change', renderSolid);
    });
    ['conv-rate-val', 'conv-rate-from'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderRate);
      document.getElementById(id).addEventListener('change', renderRate);
    });
    ['conv-dens-gal', 'conv-dens-lbs'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderDensity);
    });
  });
})();
