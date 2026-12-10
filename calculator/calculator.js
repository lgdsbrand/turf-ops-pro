(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  const SEED_PRESETS = {
    fescue_over: { rate: 5, unit: 'lbs_1000', name: 'Tall Fescue Blend (Overseed)' },
    fescue_new: { rate: 9, unit: 'lbs_1000', name: 'Tall Fescue Blend (New Lawn)' },
    rye_over: { rate: 4, unit: 'lbs_1000', name: 'Perennial Ryegrass (Overseed)' },
    rye_new: { rate: 8, unit: 'lbs_1000', name: 'Perennial Ryegrass (New Lawn)' },
    kbg_over: { rate: 1.5, unit: 'lbs_1000', name: 'Kentucky Bluegrass (Overseed)' },
    kbg_new: { rate: 3, unit: 'lbs_1000', name: 'Kentucky Bluegrass (New Lawn)' },
    fine_over: { rate: 3, unit: 'lbs_1000', name: 'Fine Fescue (Overseed)' },
    bermuda_new: { rate: 2, unit: 'lbs_1000', name: 'Bermudagrass Hulled (New)' }
  };

  let mode = 'seeding';
  let lastCalc = null;

  function parseNPK(npkStr) {
    const parts = String(npkStr || '').split('-').map(function (x) { return parseFloat(x) || 0; });
    return { n: parts[0] || 0, p: parts[1] || 0, k: parts[2] || 0 };
  }

  function populateDropdowns() {
    const data = store.load();
    const propSelect = document.getElementById('calc-property');
    const prevProp = propSelect.value;
    propSelect.innerHTML = '<option value="">— Manual Area Entry —</option>' +
      data.properties.map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)} (${u.fmt(p.netSqFt, 0)} sq ft)</option>`;
      }).join('');
    if (prevProp) propSelect.value = prevProp;

    const invItems = data.inventory.filter(function (i) {
      if (mode === 'seeding') return i.form === 'seed';
      if (mode === 'liquid') return i.form === 'liquid';
      return i.form === 'granular' || i.form === 'chemical';
    });
    const invSelect = document.getElementById('calc-inv');
    const prevInv = invSelect.value;
    invSelect.innerHTML = '<option value="">— Select Product from Inventory —</option>' +
      invItems.map(function (i) {
        return `<option value="${esc(i.id)}">${esc(i.name)} (${i.quantity} × ${i.packageSize} ${esc(i.packageUnit)})</option>`;
      }).join('');
    if (prevInv && invItems.some(function (x) { return x.id === prevInv; })) {
      invSelect.value = prevInv;
    } else {
      document.getElementById('calc-deduct-wrap').style.display = 'none';
    }
  }

  function setMode(nextMode) {
    mode = nextMode;
    document.querySelectorAll('#calc-mode-tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    document.getElementById('seeding-fields').style.display = mode === 'seeding' ? 'flex' : 'none';
    document.getElementById('fert-npk-fields').style.display = mode === 'seeding' ? 'none' : 'grid';
    document.getElementById('granular-fields').style.display = mode === 'granular' ? 'flex' : 'none';
    document.getElementById('liquid-fields').style.display = mode === 'liquid' ? 'flex' : 'none';

    const titleMap = {
      seeding: 'Seeding Parameters',
      granular: 'Granular Fertilizer Parameters',
      liquid: 'Liquid Fertilizer & Tank Mix Parameters'
    };
    document.getElementById('calc-form-title').textContent = titleMap[mode] || 'Parameters';

    if (mode === 'seeding' && !document.getElementById('calc-inv').value) {
      document.getElementById('calc-log-product').value = 'Grass Seed Blend';
    } else if (mode !== 'seeding' && document.getElementById('calc-log-product').value === 'Grass Seed Blend') {
      document.getElementById('calc-log-product').value = mode === 'liquid' ? 'Liquid Fertilizer' : 'Granular Fertilizer';
    }

    populateDropdowns();
    calculate();
  }

  function calculate() {
    const areaVal = Number(document.getElementById('calc-area').value) || 0;
    const areaUnit = document.getElementById('calc-area-unit').value;
    const sqFt = u.toSqFt(areaVal, areaUnit);
    const mSqFt = sqFt / 1000;
    const acres = u.fromSqFt(sqFt, 'acre');
    const sqm = u.fromSqFt(sqFt, 'sqm');

    document.getElementById('calc-area-equiv').textContent =
      `${u.fmt(sqFt, 0)} sq ft  •  ${u.fmt(acres, 3)} acres  •  ${u.fmt(sqm, 0)} sq m`;

    if (mode === 'seeding') return calcSeeding(sqFt, mSqFt);

    const nPct = Math.max(0, Number(document.getElementById('fert-n').value) || 0);
    const pPct = Math.max(0, Number(document.getElementById('fert-p').value) || 0);
    const kPct = Math.max(0, Number(document.getElementById('fert-k').value) || 0);
    if (mode === 'granular') return calcGranular(sqFt, mSqFt, nPct, pPct, kPct);
    return calcLiquid(sqFt, mSqFt, nPct, pPct, kPct);
  }

  function calcSeeding(sqFt, mSqFt) {
    const rateVal = Number(document.getElementById('seed-rate').value) || 0;
    const rateUnit = document.getElementById('seed-rate-unit').value;
    const lbsPer1000 = u.dryRateToLbsPer1000(rateVal, rateUnit);

    let totalLbs = mSqFt * lbsPer1000;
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

    document.getElementById('calc-res-label').textContent = 'Total Seed Required';
    document.getElementById('calc-res-main').textContent =
      `${u.fmt(displayVal, outUnit === 'g' || outUnit === 'oz' ? 1 : 2)} ${u.WEIGHT_LABELS[outUnit]}`;
    document.getElementById('calc-res-sub').textContent =
      `${u.fmt(totalLbs, 2)} lbs  •  ${u.fmt(u.fromLbs(totalLbs, 'kg'), 2)} kg  •  ${u.fmt(u.fromLbs(totalLbs, 'oz'), 0)} oz`;

    document.getElementById('calc-res-rows').innerHTML = `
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
        <span>Estimated Cost (exact / whole bags)</span>
        <strong>${u.money(exactCost)} / ${u.money(bagsRounded * bagCost)}</strong>
      </div>
    `;

    lastCalc = {
      type: 'Seeding',
      sqFt: sqFt,
      rateText: `${u.fmt(rateVal, 2)} ${u.DRY_RATE_LABELS[rateUnit]}`,
      totalAppliedText: `${u.fmt(totalLbs, 2)} lbs (${u.fmt(exactBags, 2)} bags)`,
      unitsUsed: exactBags,
      cost: exactCost
    };
  }

  function calcGranular(sqFt, mSqFt, nPct, pPct, kPct) {
    const calcBy = document.getElementById('gran-calc-by').value;
    let lbsPer1000 = 0;

    if (calcBy === 'target_n') {
      const nRate = Number(document.getElementById('gran-n-rate').value) || 0;
      const nUnit = document.getElementById('gran-n-unit').value;
      const lbsNPer1000 = u.dryRateToLbsPer1000(nRate, nUnit);
      lbsPer1000 = nPct > 0 ? (lbsNPer1000 / (nPct / 100)) : 0;
    } else {
      const pRate = Number(document.getElementById('gran-prod-rate').value) || 0;
      const pUnit = document.getElementById('gran-prod-rate-unit').value;
      lbsPer1000 = u.dryRateToLbsPer1000(pRate, pUnit);
    }

    const totalLbs = mSqFt * lbsPer1000;
    const outUnit = document.getElementById('gran-out-unit').value;
    const displayVal = u.fromLbs(totalLbs, outUnit);
    const bagSize = Math.max(0.01, Number(document.getElementById('gran-bag-size').value) || 50);
    const bagUnit = document.getElementById('gran-bag-unit').value;
    const bagLbs = u.toLbs(bagSize, bagUnit);
    const exactBags = totalLbs / bagLbs;
    const wholeBags = Math.ceil(exactBags);
    const bagCost = Number(document.getElementById('gran-bag-cost').value) || 0;
    const exactCost = exactBags * bagCost;

    document.getElementById('calc-res-label').textContent = 'Total Granular Product Required';
    document.getElementById('calc-res-main').textContent =
      `${u.fmt(displayVal, outUnit === 'g' || outUnit === 'oz' ? 1 : 2)} ${u.WEIGHT_LABELS[outUnit]}`;
    document.getElementById('calc-res-sub').textContent =
      `${u.fmt(totalLbs, 2)} lbs  •  ${u.fmt(u.fromLbs(totalLbs, 'kg'), 2)} kg  •  ${u.fmt(u.fromLbs(totalLbs, 'oz'), 0)} oz`;

    document.getElementById('calc-res-rows').innerHTML = `
      <div class="result-row">
        <span>Product Rate</span>
        <strong>${u.fmt(lbsPer1000, 2)} lbs / 1,000 sq ft (${u.fmt(lbsPer1000 * 43.56, 1)} lbs / acre)</strong>
      </div>
      <div class="result-row">
        <span>Nutrients (/ 1,000 sq ft)</span>
        <strong>${u.fmt(lbsPer1000 * (nPct / 100), 2)} lb N • ${u.fmt(lbsPer1000 * (pPct / 100), 2)} lb P • ${u.fmt(lbsPer1000 * (kPct / 100), 2)} lb K</strong>
      </div>
      <div class="result-row">
        <span>Bags Needed (${u.fmt(bagSize, 1)} ${esc(bagUnit)}/bag)</span>
        <strong>${u.fmt(exactBags, 2)} exact (${wholeBags} whole bag${wholeBags === 1 ? '' : 's'})</strong>
      </div>
      <div class="result-row">
        <span>Estimated Material Cost</span>
        <strong>${u.money(exactCost)} (${sqFt > 0 ? u.money(exactCost / mSqFt) : '$0.00'} / 1,000 sq ft)</strong>
      </div>
    `;

    lastCalc = {
      type: 'Fertilizing',
      sqFt: sqFt,
      rateText: `${u.fmt(lbsPer1000, 2)} lbs / 1,000 sq ft (${nPct}-${pPct}-${kPct})`,
      totalAppliedText: `${u.fmt(totalLbs, 2)} lbs (${u.fmt(exactBags, 2)} bags)`,
      unitsUsed: exactBags,
      cost: exactCost
    };
  }

  function calcLiquid(sqFt, mSqFt, nPct, pPct, kPct) {
    const densityVal = Math.max(0.1, Number(document.getElementById('liq-density').value) || 10.6);
    const densityUnit = document.getElementById('liq-density-unit').value;
    const lbsPerGal = densityUnit === 'kg_L' ? densityVal * 8.34540445 : densityVal;
    const lbsPerFlOz = lbsPerGal / 128;

    const calcBy = document.getElementById('liq-calc-by').value;
    let flOzPer1000 = 0;

    if (calcBy === 'product_rate') {
      const rVal = Number(document.getElementById('liq-prod-rate').value) || 0;
      const rUnit = document.getElementById('liq-prod-rate-unit').value;
      flOzPer1000 = u.liquidRateToFlOzPer1000(rVal, rUnit);
    } else {
      const nRate = Number(document.getElementById('liq-n-rate').value) || 0;
      const nUnit = document.getElementById('liq-n-unit').value;
      const lbsNPer1000 = u.dryRateToLbsPer1000(nRate, nUnit);
      const lbsProdPer1000 = nPct > 0 ? (lbsNPer1000 / (nPct / 100)) : 0;
      flOzPer1000 = lbsProdPer1000 / lbsPerFlOz;
    }

    const totalFlOz = mSqFt * flOzPer1000;
    const totalProductLbs = totalFlOz * lbsPerFlOz;
    const outUnit = document.getElementById('liq-out-unit').value;
    const displayVol = u.fromFlOz(totalFlOz, outUnit);

    const jugSize = Math.max(0.01, Number(document.getElementById('liq-jug-size').value) || 2.5);
    const jugUnit = document.getElementById('liq-jug-unit').value;
    const jugFlOz = u.toFlOz(jugSize, jugUnit);
    const exactJugs = totalFlOz / jugFlOz;
    const jugCost = Number(document.getElementById('liq-jug-cost').value) || 0;
    const exactCost = exactJugs * jugCost;

    const carrierVal = Math.max(0.01, Number(document.getElementById('liq-carrier-rate').value) || 2);
    const carrierUnit = document.getElementById('liq-carrier-unit').value;
    let carrierGalPer1000 = carrierVal;
    if (carrierUnit === 'gal_acre') carrierGalPer1000 = carrierVal * (1000 / 43560);
    else if (carrierUnit === 'L_100sqm') carrierGalPer1000 = (carrierVal * 0.26417205) * (1000 / 1076.39104167);

    const totalSprayGal = mSqFt * carrierGalPer1000;
    const tankSize = Math.max(0.1, Number(document.getElementById('liq-tank-size').value) || 50);
    const tankUnit = document.getElementById('liq-tank-unit').value;
    const tankGal = u.fromFlOz(u.toFlOz(tankSize, tankUnit), 'gal');
    const tanksNeeded = tankGal > 0 ? (totalSprayGal / tankGal) : 0;
    const productFlOzPerTank = tanksNeeded > 0 ? (totalFlOz / tanksNeeded) : 0;

    const lbsProdPer1000 = flOzPer1000 * lbsPerFlOz;

    document.getElementById('calc-res-label').textContent = 'Total Liquid Product Required';
    document.getElementById('calc-res-main').textContent =
      `${u.fmt(displayVol, outUnit === 'mL' || outUnit === 'floz' ? 1 : 2)} ${u.LIQUID_LABELS[outUnit]}`;
    document.getElementById('calc-res-sub').textContent =
      `${u.fmt(u.fromFlOz(totalFlOz, 'gal'), 2)} gal  •  ${u.fmt(totalFlOz, 1)} fl oz  •  ${u.fmt(u.fromFlOz(totalFlOz, 'L'), 2)} L  •  Weight: ${u.fmt(totalProductLbs, 1)} lbs`;

    document.getElementById('calc-res-rows').innerHTML = `
      <div class="result-row">
        <span>Liquid Product Rate</span>
        <strong>${u.fmt(flOzPer1000, 2)} fl oz / 1,000 sq ft (${u.fmt(flOzPer1000 * 43.56 / 128, 2)} gal / acre)</strong>
      </div>
      <div class="result-row">
        <span>Total Spray Solution</span>
        <strong>${u.fmt(totalSprayGal, 1)} gal (${u.fmt(tanksNeeded, 2)} tanks @ ${u.fmt(tankSize, 1)} ${esc(tankUnit)})</strong>
      </div>
      <div class="result-row">
        <span>Product per Full Tank</span>
        <strong>${u.fmt(u.fromFlOz(productFlOzPerTank, outUnit), 2)} ${u.LIQUID_LABELS[outUnit]} (${u.fmt(productFlOzPerTank, 1)} fl oz)</strong>
      </div>
      <div class="result-row">
        <span>Nutrients (/ 1,000 sq ft)</span>
        <strong>${u.fmt(lbsProdPer1000 * (nPct / 100), 3)} lb N • ${u.fmt(lbsProdPer1000 * (pPct / 100), 3)} lb P • ${u.fmt(lbsProdPer1000 * (kPct / 100), 3)} lb K</strong>
      </div>
      <div class="result-row">
        <span>Containers (${u.fmt(jugSize, 1)} ${esc(jugUnit)})</span>
        <strong>${u.fmt(exactJugs, 2)} exact (${Math.ceil(exactJugs)} whole) • Cost ${u.money(exactCost)}</strong>
      </div>
    `;

    lastCalc = {
      type: 'Fertilizing',
      sqFt: sqFt,
      rateText: `${u.fmt(flOzPer1000, 2)} fl oz / 1,000 sq ft (${nPct}-${pPct}-${kPct})`,
      totalAppliedText: `${u.fmt(u.fromFlOz(totalFlOz, 'gal'), 2)} gal (${u.fmt(totalFlOz, 0)} fl oz)`,
      unitsUsed: exactJugs,
      cost: exactCost
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('calculator');
    document.getElementById('calc-log-date').value = store.todayISO(0);

    const paramMode = store.getQueryParam('mode');
    if (paramMode === 'fertilizing' || paramMode === 'granular') mode = 'granular';
    else if (paramMode === 'liquid') mode = 'liquid';
    else mode = 'seeding';

    const paramProp = store.getQueryParam('propertyId');
    populateDropdowns();
    if (paramProp) {
      const prop = store.getProperties().find(function (p) { return p.id === paramProp; });
      if (prop) {
        document.getElementById('calc-property').value = prop.id;
        document.getElementById('calc-area').value = prop.netSqFt;
        document.getElementById('calc-area-unit').value = 'sqft';
      }
    }

    setMode(mode);

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      calculate();
    });

    document.getElementById('calc-mode-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-mode]');
      if (btn) setMode(btn.dataset.mode);
    });

    document.getElementById('calc-property').addEventListener('change', function (e) {
      const prop = store.getProperties().find(function (p) { return p.id === e.target.value; });
      if (prop) {
        document.getElementById('calc-area').value = prop.netSqFt;
        document.getElementById('calc-area-unit').value = 'sqft';
        calculate();
      }
    });

    document.getElementById('calc-inv').addEventListener('change', function (e) {
      const item = store.getInventory().find(function (i) { return i.id === e.target.value; });
      const deductWrap = document.getElementById('calc-deduct-wrap');
      if (!item) {
        deductWrap.style.display = 'none';
        return;
      }
      deductWrap.style.display = 'flex';
      document.getElementById('calc-log-product').value = item.name;

      if (mode === 'seeding') {
        document.getElementById('seed-rate').value = item.rateValue || 5;
        if (u.DRY_RATE_TO_LBS_PER_1000[item.rateUnit]) document.getElementById('seed-rate-unit').value = item.rateUnit;
        document.getElementById('seed-bag-size').value = item.packageSize || 50;
        if (u.WEIGHT_TO_LBS[item.packageUnit]) document.getElementById('seed-bag-unit').value = item.packageUnit;
        document.getElementById('seed-bag-cost').value = item.costPerUnit || 0;
      } else {
        const npk = parseNPK(item.npk);
        document.getElementById('fert-n').value = npk.n;
        document.getElementById('fert-p').value = npk.p;
        document.getElementById('fert-k').value = npk.k;
        if (mode === 'liquid') {
          document.getElementById('liq-calc-by').value = 'product_rate';
          document.getElementById('liq-prod-rate-wrap').style.display = 'flex';
          document.getElementById('liq-target-n-wrap').style.display = 'none';
          document.getElementById('liq-prod-rate').value = item.rateValue || 6;
          if (u.LIQUID_RATE_TO_FLOZ_PER_1000[item.rateUnit]) document.getElementById('liq-prod-rate-unit').value = item.rateUnit;
          document.getElementById('liq-jug-size').value = item.packageSize || 2.5;
          if (u.LIQUID_TO_FLOZ[item.packageUnit]) document.getElementById('liq-jug-unit').value = item.packageUnit;
          document.getElementById('liq-jug-cost').value = item.costPerUnit || 0;
          if (item.densityLbsPerGal) document.getElementById('liq-density').value = item.densityLbsPerGal;
        } else {
          document.getElementById('gran-calc-by').value = 'product_rate';
          document.getElementById('gran-target-n-wrap').style.display = 'none';
          document.getElementById('gran-prod-rate-wrap').style.display = 'flex';
          document.getElementById('gran-prod-rate').value = item.rateValue || 3.1;
          if (u.DRY_RATE_TO_LBS_PER_1000[item.rateUnit]) document.getElementById('gran-prod-rate-unit').value = item.rateUnit;
          document.getElementById('gran-bag-size').value = item.packageSize || 50;
          if (u.WEIGHT_TO_LBS[item.packageUnit]) document.getElementById('gran-bag-unit').value = item.packageUnit;
          document.getElementById('gran-bag-cost').value = item.costPerUnit || 0;
        }
      }
      calculate();
    });

    document.getElementById('seed-preset').addEventListener('change', function (e) {
      const preset = SEED_PRESETS[e.target.value];
      if (preset) {
        document.getElementById('seed-rate').value = preset.rate;
        document.getElementById('seed-rate-unit').value = preset.unit;
        if (!document.getElementById('calc-inv').value) document.getElementById('calc-log-product').value = preset.name;
        calculate();
      }
    });

    document.getElementById('seed-pls-toggle').addEventListener('change', function (e) {
      document.getElementById('seed-pls-fields').style.display = e.target.checked ? 'grid' : 'none';
      calculate();
    });

    document.getElementById('gran-calc-by').addEventListener('change', function (e) {
      const isN = e.target.value === 'target_n';
      document.getElementById('gran-target-n-wrap').style.display = isN ? 'flex' : 'none';
      document.getElementById('gran-prod-rate-wrap').style.display = isN ? 'none' : 'flex';
      calculate();
    });

    document.getElementById('liq-calc-by').addEventListener('change', function (e) {
      const isProd = e.target.value === 'product_rate';
      document.getElementById('liq-prod-rate-wrap').style.display = isProd ? 'flex' : 'none';
      document.getElementById('liq-target-n-wrap').style.display = isProd ? 'none' : 'flex';
      calculate();
    });

    document.querySelectorAll('input, select').forEach(function (el) {
      if (!['global-crew-select', 'calc-property', 'calc-inv'].includes(el.id)) {
        el.addEventListener('input', calculate);
        el.addEventListener('change', calculate);
      }
    });

    document.getElementById('calc-reset-btn').addEventListener('click', function () {
      document.getElementById('calc-property').value = '';
      document.getElementById('calc-inv').value = '';
      document.getElementById('calc-deduct-wrap').style.display = 'none';
      document.getElementById('calc-area').value = 10000;
      document.getElementById('calc-area-unit').value = 'sqft';
      calculate();
    });

    document.getElementById('calc-log-btn').addEventListener('click', function () {
      if (!lastCalc || lastCalc.sqFt <= 0) {
        alert('Enter a valid area first.');
        return;
      }
      const propId = document.getElementById('calc-property').value;
      const prop = store.getProperties().find(function (p) { return p.id === propId; });
      const invId = document.getElementById('calc-inv').value;

      store.addRecord({
        date: document.getElementById('calc-log-date').value || store.todayISO(0),
        propertyId: propId,
        propertyName: prop ? prop.name : 'Custom Site',
        type: lastCalc.type,
        productName: document.getElementById('calc-log-product').value.trim() || lastCalc.type,
        areaSqFt: Math.round(lastCalc.sqFt),
        rateText: lastCalc.rateText,
        totalAppliedText: lastCalc.totalAppliedText,
        cost: Number(lastCalc.cost.toFixed(2)),
        paid: document.getElementById('calc-log-paid').checked,
        notes: document.getElementById('calc-log-notes').value.trim()
      });

      if (invId && document.getElementById('calc-deduct-inv').checked) {
        store.adjustInventoryQty(invId, -lastCalc.unitsUsed, `${lastCalc.type} (${prop ? prop.name : 'Custom'})`);
        populateDropdowns();
        document.getElementById('calc-inv').value = invId;
      }

      layout.toast(`${lastCalc.type} application logged to Records!`);
    });
  });
})();
