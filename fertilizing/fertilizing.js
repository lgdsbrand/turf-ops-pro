(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let mode = 'granular';
  let lastCalc = null;

  function populateDropdowns() {
    const data = store.load();
    document.getElementById('fert-property').innerHTML =
      '<option value="">— Manual Area Entry —</option>' +
      data.properties.map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)} (${u.fmt(p.netSqFt, 0)} sq ft)</option>`;
      }).join('');

    const ferts = data.inventory.filter(function (i) {
      return i.form === 'granular' || i.form === 'liquid' || i.form === 'chemical';
    });
    document.getElementById('fert-inv').innerHTML =
      '<option value="">— Select Product from Inventory —</option>' +
      ferts.map(function (i) {
        return `<option value="${esc(i.id)}">${esc(i.name)} (${esc(i.npk || i.category)} • ${i.quantity} × ${i.packageSize} ${esc(i.packageUnit)})</option>`;
      }).join('');
  }

  function setMode(nextMode) {
    mode = nextMode;
    document.querySelectorAll('#fert-mode-tabs button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.mode === mode);
    });
    document.getElementById('granular-fields').style.display = mode === 'granular' ? 'flex' : 'none';
    document.getElementById('liquid-fields').style.display = mode === 'liquid' ? 'flex' : 'none';
    document.getElementById('fert-form-title').textContent =
      mode === 'granular' ? 'Granular Fertilizer Parameters' : 'Liquid Fertilizer & Tank Mix Parameters';
    calculate();
  }

  function parseNPK(npkStr) {
    const parts = String(npkStr || '').split('-').map(function (x) { return parseFloat(x) || 0; });
    return { n: parts[0] || 0, p: parts[1] || 0, k: parts[2] || 0 };
  }

  function calculate() {
    const areaVal = Number(document.getElementById('fert-area').value) || 0;
    const areaUnit = document.getElementById('fert-area-unit').value;
    const sqFt = u.toSqFt(areaVal, areaUnit);
    const mSqFt = sqFt / 1000;
    const acres = u.fromSqFt(sqFt, 'acre');

    document.getElementById('fert-area-equiv').textContent =
      `${u.fmt(sqFt, 0)} sq ft  •  ${u.fmt(mSqFt, 2)} M  •  ${u.fmt(acres, 3)} acres`;

    const nPct = Math.max(0, Number(document.getElementById('fert-n').value) || 0);
    const pPct = Math.max(0, Number(document.getElementById('fert-p').value) || 0);
    const kPct = Math.max(0, Number(document.getElementById('fert-k').value) || 0);

    if (mode === 'granular') {
      calcGranular(sqFt, mSqFt, nPct, pPct, kPct);
    } else {
      calcLiquid(sqFt, mSqFt, nPct, pPct, kPct);
    }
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

    const nPer1000 = lbsPer1000 * (nPct / 100);
    const pPer1000 = lbsPer1000 * (pPct / 100);
    const kPer1000 = lbsPer1000 * (kPct / 100);

    document.getElementById('fert-res-label').textContent = 'Total Granular Product Required';
    document.getElementById('fert-res-main').textContent =
      `${u.fmt(displayVal, outUnit === 'g' || outUnit === 'oz' ? 1 : 2)} ${u.WEIGHT_LABELS[outUnit]}`;
    document.getElementById('fert-res-sub').textContent =
      `${u.fmt(totalLbs, 2)} lbs  •  ${u.fmt(u.fromLbs(totalLbs, 'kg'), 2)} kg  •  ${u.fmt(u.fromLbs(totalLbs, 'oz'), 0)} oz`;

    document.getElementById('fert-res-rows').innerHTML = `
      <div class="result-row">
        <span>Product Application Rate</span>
        <strong>${u.fmt(lbsPer1000, 2)} lbs / 1,000 sq ft (${u.fmt(lbsPer1000 * 43.56, 1)} lbs / acre)</strong>
      </div>
      <div class="result-row">
        <span>Nutrients Applied (/ 1,000 sq ft)</span>
        <strong>${u.fmt(nPer1000, 2)} lb N • ${u.fmt(pPer1000, 2)} lb P • ${u.fmt(kPer1000, 2)} lb K</strong>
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
      sqFt,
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

    // Carrier & Spray Tank math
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
    const nPer1000 = lbsProdPer1000 * (nPct / 100);
    const pPer1000 = lbsProdPer1000 * (pPct / 100);
    const kPer1000 = lbsProdPer1000 * (kPct / 100);

    document.getElementById('fert-res-label').textContent = 'Total Liquid Fertilizer Required';
    document.getElementById('fert-res-main').textContent =
      `${u.fmt(displayVol, outUnit === 'mL' || outUnit === 'floz' ? 1 : 2)} ${u.LIQUID_LABELS[outUnit]}`;
    document.getElementById('fert-res-sub').textContent =
      `${u.fmt(u.fromFlOz(totalFlOz, 'gal'), 2)} gal  •  ${u.fmt(totalFlOz, 1)} fl oz  •  ${u.fmt(u.fromFlOz(totalFlOz, 'L'), 2)} L  •  Weight: ${u.fmt(totalProductLbs, 1)} lbs`;

    document.getElementById('fert-res-rows').innerHTML = `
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
        <span>Nutrients Applied (/ 1,000 sq ft)</span>
        <strong>${u.fmt(nPer1000, 3)} lb N • ${u.fmt(pPer1000, 3)} lb P • ${u.fmt(kPer1000, 3)} lb K</strong>
      </div>
      <div class="result-row">
        <span>Containers Needed (${u.fmt(jugSize, 1)} ${esc(jugUnit)})</span>
        <strong>${u.fmt(exactJugs, 2)} exact (${Math.ceil(exactJugs)} whole) • Est. Cost ${u.money(exactCost)}</strong>
      </div>
    `;

    lastCalc = {
      sqFt,
      rateText: `${u.fmt(flOzPer1000, 2)} fl oz / 1,000 sq ft (${nPct}-${pPct}-${kPct})`,
      totalAppliedText: `${u.fmt(u.fromFlOz(totalFlOz, 'gal'), 2)} gal (${u.fmt(totalFlOz, 0)} fl oz)`,
      unitsUsed: exactJugs,
      cost: exactCost
    };
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('fertilizing');
    populateDropdowns();
    document.getElementById('fert-log-date').value = store.todayISO(0);

    const paramProp = store.getQueryParam('propertyId');
    if (paramProp) {
      const prop = store.getProperties().find(function (p) { return p.id === paramProp; });
      if (prop) {
        document.getElementById('fert-property').value = prop.id;
        document.getElementById('fert-area').value = prop.netSqFt;
        document.getElementById('fert-area-unit').value = 'sqft';
      }
    }

    calculate();

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      calculate();
    });

    document.getElementById('fert-mode-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-mode]');
      if (btn) setMode(btn.dataset.mode);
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

    document.getElementById('fert-property').addEventListener('change', function (e) {
      const prop = store.getProperties().find(function (p) { return p.id === e.target.value; });
      if (prop) {
        document.getElementById('fert-area').value = prop.netSqFt;
        document.getElementById('fert-area-unit').value = 'sqft';
        calculate();
      }
    });

    document.getElementById('fert-inv').addEventListener('change', function (e) {
      const item = store.getInventory().find(function (i) { return i.id === e.target.value; });
      const deductWrap = document.getElementById('fert-deduct-wrap');
      if (!item) {
        deductWrap.style.display = 'none';
        return;
      }
      deductWrap.style.display = 'flex';
      document.getElementById('fert-log-product').value = item.name;
      const npk = parseNPK(item.npk);
      document.getElementById('fert-n').value = npk.n;
      document.getElementById('fert-p').value = npk.p;
      document.getElementById('fert-k').value = npk.k;

      if (item.form === 'liquid') {
        setMode('liquid');
        document.getElementById('liq-calc-by').value = 'product_rate';
        document.getElementById('liq-prod-rate-wrap').style.display = 'flex';
        document.getElementById('liq-target-n-wrap').style.display = 'none';
        document.getElementById('liq-prod-rate').value = item.rateValue || 6;
        if (u.LIQUID_RATE_TO_FLOZ_PER_1000[item.rateUnit]) {
          document.getElementById('liq-prod-rate-unit').value = item.rateUnit;
        }
        document.getElementById('liq-jug-size').value = item.packageSize || 2.5;
        if (u.LIQUID_TO_FLOZ[item.packageUnit]) {
          document.getElementById('liq-jug-unit').value = item.packageUnit;
        }
        document.getElementById('liq-jug-cost').value = item.costPerUnit || 0;
        if (item.densityLbsPerGal) {
          document.getElementById('liq-density').value = item.densityLbsPerGal;
          document.getElementById('liq-density-unit').value = 'lbs_gal';
        }
      } else {
        setMode('granular');
        document.getElementById('gran-calc-by').value = 'product_rate';
        document.getElementById('gran-target-n-wrap').style.display = 'none';
        document.getElementById('gran-prod-rate-wrap').style.display = 'flex';
        document.getElementById('gran-prod-rate').value = item.rateValue || 3.1;
        if (u.DRY_RATE_TO_LBS_PER_1000[item.rateUnit]) {
          document.getElementById('gran-prod-rate-unit').value = item.rateUnit;
        }
        document.getElementById('gran-bag-size').value = item.packageSize || 50;
        if (u.WEIGHT_TO_LBS[item.packageUnit]) {
          document.getElementById('gran-bag-unit').value = item.packageUnit;
        }
        document.getElementById('gran-bag-cost').value = item.costPerUnit || 0;
      }
      calculate();
    });

    document.querySelectorAll('input, select').forEach(function (el) {
      if (el.id !== 'global-crew-select' && el.id !== 'fert-property' && el.id !== 'fert-inv') {
        el.addEventListener('input', calculate);
        el.addEventListener('change', calculate);
      }
    });

    document.getElementById('fert-reset-btn').addEventListener('click', function () {
      document.getElementById('fert-property').value = '';
      document.getElementById('fert-inv').value = '';
      document.getElementById('fert-deduct-wrap').style.display = 'none';
      document.getElementById('fert-area').value = 15000;
      document.getElementById('fert-area-unit').value = 'sqft';
      document.getElementById('fert-n').value = 24;
      document.getElementById('fert-p').value = 0;
      document.getElementById('fert-k').value = 11;
      calculate();
    });

    document.getElementById('fert-log-btn').addEventListener('click', function () {
      if (!lastCalc || lastCalc.sqFt <= 0) {
        alert('Enter a valid turf area first.');
        return;
      }
      const propId = document.getElementById('fert-property').value;
      const prop = store.getProperties().find(function (p) { return p.id === propId; });
      const invId = document.getElementById('fert-inv').value;

      store.addRecord({
        date: document.getElementById('fert-log-date').value || store.todayISO(0),
        propertyId: propId,
        propertyName: prop ? prop.name : 'Custom Site',
        type: 'Fertilizing',
        productName: document.getElementById('fert-log-product').value.trim() || 'Fertilizer',
        areaSqFt: Math.round(lastCalc.sqFt),
        rateText: lastCalc.rateText,
        totalAppliedText: lastCalc.totalAppliedText,
        cost: Number(lastCalc.cost.toFixed(2)),
        notes: document.getElementById('fert-log-notes').value.trim()
      });

      if (invId && document.getElementById('fert-deduct-inv').checked) {
        store.adjustInventoryQty(invId, -lastCalc.unitsUsed);
        populateDropdowns();
        document.getElementById('fert-inv').value = invId;
      }
      layout.toast('Fertilizer application logged to Records!');
    });
  });
})();
