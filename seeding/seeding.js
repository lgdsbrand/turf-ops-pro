(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  const PRESETS = {
    fescue_over: { rate: 5, unit: 'lbs_1000', name: 'Tall Fescue Blend (Overseed)' },
    fescue_new: { rate: 9, unit: 'lbs_1000', name: 'Tall Fescue Blend (New Lawn)' },
    rye_over: { rate: 4, unit: 'lbs_1000', name: 'Perennial Ryegrass (Overseed)' },
    rye_new: { rate: 8, unit: 'lbs_1000', name: 'Perennial Ryegrass (New Lawn)' },
    kbg_over: { rate: 1.5, unit: 'lbs_1000', name: 'Kentucky Bluegrass (Overseed)' },
    kbg_new: { rate: 3, unit: 'lbs_1000', name: 'Kentucky Bluegrass (New Lawn)' },
    fine_over: { rate: 3, unit: 'lbs_1000', name: 'Fine Fescue (Overseed)' },
    bermuda_new: { rate: 2, unit: 'lbs_1000', name: 'Bermudagrass Hulled (New)' }
  };

  let lastCalc = null;

  function populateDropdowns() {
    const data = store.load();
    const propSelect = document.getElementById('seed-property');
    propSelect.innerHTML = '<option value="">— Manual Area Entry —</option>' +
      data.properties.map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)} (${u.fmt(p.netSqFt, 0)} sq ft)</option>`;
      }).join('');

    const seeds = data.inventory.filter(function (i) { return i.form === 'seed'; });
    const invSelect = document.getElementById('seed-inv');
    invSelect.innerHTML = '<option value="">— Select Seed from Inventory —</option>' +
      seeds.map(function (i) {
        return `<option value="${esc(i.id)}">${esc(i.name)} (${i.quantity} × ${i.packageSize} ${esc(i.packageUnit)})</option>`;
      }).join('');
  }

  function calculate() {
    const areaVal = Number(document.getElementById('seed-area').value) || 0;
    const areaUnit = document.getElementById('seed-area-unit').value;
    const sqFt = u.toSqFt(areaVal, areaUnit);
    const acres = u.fromSqFt(sqFt, 'acre');
    const sqm = u.fromSqFt(sqFt, 'sqm');

    document.getElementById('seed-area-equiv').textContent =
      `${u.fmt(sqFt, 0)} sq ft  •  ${u.fmt(acres, 3)} acres  •  ${u.fmt(sqm, 0)} sq m`;

    const rateVal = Number(document.getElementById('seed-rate').value) || 0;
    const rateUnit = document.getElementById('seed-rate-unit').value;
    const lbsPer1000 = u.dryRateToLbsPer1000(rateVal, rateUnit);

    let totalLbs = (sqFt / 1000) * lbsPer1000;
    const usePls = document.getElementById('seed-pls-toggle').checked;
    let plsFactor = 1;
    if (usePls) {
      const purity = Math.max(1, Math.min(100, Number(document.getElementById('seed-purity').value) || 100));
      const germ = Math.max(1, Math.min(100, Number(document.getElementById('seed-germ').value) || 100));
      plsFactor = (purity / 100) * (germ / 100);
      totalLbs = totalLbs / plsFactor;
    }

    const outUnit = document.getElementById('seed-out-unit').value;
    const displayVal = u.fromLbs(totalLbs, outUnit);

    const bagSize = Math.max(0.01, Number(document.getElementById('seed-bag-size').value) || 50);
    const bagUnit = document.getElementById('seed-bag-unit').value;
    const bagLbs = u.toLbs(bagSize, bagUnit);
    const exactBags = totalLbs / bagLbs;
    const bagsRounded = Math.ceil(exactBags);

    const bagCost = Number(document.getElementById('seed-bag-cost').value) || 0;
    const exactCost = exactBags * bagCost;
    const purchaseCost = bagsRounded * bagCost;
    const costPer1000 = sqFt > 0 ? (exactCost / (sqFt / 1000)) : 0;

    document.getElementById('seed-res-main').textContent =
      `${u.fmt(displayVal, outUnit === 'g' || outUnit === 'oz' ? 1 : 2)} ${u.WEIGHT_LABELS[outUnit]}`;
    document.getElementById('seed-res-sub').textContent =
      `Equivalent: ${u.fmt(totalLbs, 2)} lbs  •  ${u.fmt(u.fromLbs(totalLbs, 'kg'), 2)} kg  •  ${u.fmt(u.fromLbs(totalLbs, 'oz'), 0)} oz`;

    document.getElementById('seed-res-rows').innerHTML = `
      <div class="result-row">
        <span>Effective Rate</span>
        <strong>${u.fmt(lbsPer1000, 2)} lbs / 1,000 sq ft (${u.fmt(lbsPer1000 * 43.56, 1)} lbs / acre)</strong>
      </div>
      ${usePls ? `<div class="result-row"><span>PLS Adjustment</span><strong>${u.fmt(plsFactor * 100, 1)}% PLS (bulk weight adjusted)</strong></div>` : ''}
      <div class="result-row">
        <span>Bags Needed (${u.fmt(bagSize, 1)} ${esc(bagUnit)}/bag)</span>
        <strong>${u.fmt(exactBags, 2)} exact (${bagsRounded} whole bag${bagsRounded === 1 ? '' : 's'})</strong>
      </div>
      <div class="result-row">
        <span>Estimated Material Cost (exact)</span>
        <strong>${u.money(exactCost)} (${u.money(costPer1000)} / 1,000 sq ft)</strong>
      </div>
      <div class="result-row">
        <span>Purchase Cost (${bagsRounded} whole bag${bagsRounded === 1 ? '' : 's'})</span>
        <strong>${u.money(purchaseCost)}</strong>
      </div>
    `;

    lastCalc = {
      sqFt,
      totalLbs,
      outUnit,
      displayVal,
      exactBags,
      bagsRounded,
      exactCost,
      rateText: `${u.fmt(rateVal, 2)} ${u.DRY_RATE_LABELS[rateUnit]}`
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('seeding');
    populateDropdowns();
    document.getElementById('seed-log-date').value = store.todayISO(0);

    const paramProp = store.getQueryParam('propertyId');
    if (paramProp) {
      const prop = store.getProperties().find(function (p) { return p.id === paramProp; });
      if (prop) {
        document.getElementById('seed-property').value = prop.id;
        document.getElementById('seed-area').value = prop.netSqFt;
        document.getElementById('seed-area-unit').value = 'sqft';
      }
    }

    calculate();

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      calculate();
    });

    document.getElementById('seed-property').addEventListener('change', function (e) {
      const prop = store.getProperties().find(function (p) { return p.id === e.target.value; });
      if (prop) {
        document.getElementById('seed-area').value = prop.netSqFt;
        document.getElementById('seed-area-unit').value = 'sqft';
        calculate();
      }
    });

    document.getElementById('seed-inv').addEventListener('change', function (e) {
      const item = store.getInventory().find(function (i) { return i.id === e.target.value; });
      const deductWrap = document.getElementById('seed-deduct-wrap');
      if (item) {
        document.getElementById('seed-log-product').value = item.name;
        document.getElementById('seed-rate').value = item.rateValue || 5;
        if (u.DRY_RATE_TO_LBS_PER_1000[item.rateUnit]) {
          document.getElementById('seed-rate-unit').value = item.rateUnit;
        }
        document.getElementById('seed-bag-size').value = item.packageSize || 50;
        if (u.WEIGHT_TO_LBS[item.packageUnit]) {
          document.getElementById('seed-bag-unit').value = item.packageUnit;
        }
        document.getElementById('seed-bag-cost').value = item.costPerUnit || 0;
        deductWrap.style.display = 'flex';
      } else {
        deductWrap.style.display = 'none';
      }
      calculate();
    });

    document.getElementById('seed-preset').addEventListener('change', function (e) {
      const preset = PRESETS[e.target.value];
      if (preset) {
        document.getElementById('seed-rate').value = preset.rate;
        document.getElementById('seed-rate-unit').value = preset.unit;
        if (!document.getElementById('seed-inv').value) {
          document.getElementById('seed-log-product').value = preset.name;
        }
        calculate();
      }
    });

    document.getElementById('seed-pls-toggle').addEventListener('change', function (e) {
      document.getElementById('seed-pls-fields').style.display = e.target.checked ? 'grid' : 'none';
      calculate();
    });

    [
      'seed-area', 'seed-area-unit', 'seed-rate', 'seed-rate-unit',
      'seed-out-unit', 'seed-bag-size', 'seed-bag-unit', 'seed-bag-cost',
      'seed-purity', 'seed-germ'
    ].forEach(function (id) {
      document.getElementById(id).addEventListener('input', calculate);
      document.getElementById(id).addEventListener('change', calculate);
    });

    document.getElementById('seed-reset-btn').addEventListener('click', function () {
      document.getElementById('seed-property').value = '';
      document.getElementById('seed-inv').value = '';
      document.getElementById('seed-preset').value = 'custom';
      document.getElementById('seed-area').value = 10000;
      document.getElementById('seed-area-unit').value = 'sqft';
      document.getElementById('seed-rate').value = 5;
      document.getElementById('seed-rate-unit').value = 'lbs_1000';
      document.getElementById('seed-out-unit').value = 'lbs';
      document.getElementById('seed-bag-size').value = 50;
      document.getElementById('seed-bag-unit').value = 'lbs';
      document.getElementById('seed-bag-cost').value = 135;
      document.getElementById('seed-pls-toggle').checked = false;
      document.getElementById('seed-pls-fields').style.display = 'none';
      document.getElementById('seed-deduct-wrap').style.display = 'none';
      calculate();
    });

    document.getElementById('seed-log-btn').addEventListener('click', function () {
      if (!lastCalc || lastCalc.sqFt <= 0) {
        alert('Enter a valid area first.');
        return;
      }
      const propId = document.getElementById('seed-property').value;
      const prop = store.getProperties().find(function (p) { return p.id === propId; });
      const productName = document.getElementById('seed-log-product').value.trim() || 'Grass Seed';
      const invId = document.getElementById('seed-inv').value;

      store.addRecord({
        date: document.getElementById('seed-log-date').value || store.todayISO(0),
        propertyId: propId,
        propertyName: prop ? prop.name : 'Custom Site',
        type: 'Seeding',
        productName: productName,
        areaSqFt: Math.round(lastCalc.sqFt),
        rateText: lastCalc.rateText,
        totalAppliedText: `${u.fmt(lastCalc.totalLbs, 2)} lbs (${u.fmt(lastCalc.exactBags, 2)} bags)`,
        cost: Number(lastCalc.exactCost.toFixed(2)),
        notes: document.getElementById('seed-log-notes').value.trim()
      });

      if (invId && document.getElementById('seed-deduct-inv').checked) {
        store.adjustInventoryQty(invId, -lastCalc.exactBags);
        populateDropdowns();
        document.getElementById('seed-inv').value = invId;
      }

      layout.toast('Seeding application logged to Records!');
    });
  });
})();
