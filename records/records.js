(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let filteredRecords = [];
  let draftSteps = [];

  function calcInventoryCostPer1000(item) {
    const cost = Number(item.costPerUnit) || 0;
    const pkgSize = Number(item.packageSize) || 0;
    const rate = Number(item.rateValue) || 0;
    if (!cost || !pkgSize || !rate) return 0;

    const isLiqRate = Boolean(u.LIQUID_RATE_TO_FLOZ_PER_1000[item.rateUnit]);
    const isLiqPkg = Boolean(u.LIQUID_TO_FLOZ[item.packageUnit]);

    if (isLiqRate && isLiqPkg) {
      const flozPer1000 = u.liquidRateToFlOzPer1000(rate, item.rateUnit);
      const pkgFloz = u.toFlOz(pkgSize, item.packageUnit);
      return pkgFloz > 0 ? (flozPer1000 / pkgFloz) * cost : 0;
    }
    if (!isLiqRate && !isLiqPkg) {
      const lbsPer1000 = u.dryRateToLbsPer1000(rate, item.rateUnit);
      const pkgLbs = u.toLbs(pkgSize, item.packageUnit);
      return pkgLbs > 0 ? (lbsPer1000 / pkgLbs) * cost : 0;
    }
    return 0;
  }

  function degToCompass(deg) {
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    const idx = Math.round(((Number(deg) || 0) % 360) / 45) % 8;
    return dirs[idx];
  }

  function populateDropdowns() {
    const data = store.load();
    const propOpts = (data.properties || []).map(function (p) {
      return `<option value="${esc(p.id)}">${esc(p.name)}</option>`;
    }).join('');
    document.getElementById('rec-property').innerHTML = '<option value="">Custom / General</option>' + propOpts;
    document.getElementById('rec-filter-prop').innerHTML = '<option value="all">All Clients</option>' + propOpts;
    document.getElementById('prog-property').innerHTML = '<option value="">Custom Area</option>' + propOpts;

    const crewOpts = (data.crewMembers || []).map(function (c) {
      const sel = c === data.activeCrewMember ? 'selected' : '';
      return `<option value="${esc(c)}" ${sel}>${esc(c)}</option>`;
    }).join('');
    document.getElementById('rec-crew').innerHTML = crewOpts;
    document.getElementById('rec-filter-crew').innerHTML = '<option value="all">All Crew</option>' +
      (data.crewMembers || []).map(function (c) { return `<option value="${esc(c)}">${esc(c)}</option>`; }).join('');

    const invOpts = ['<option value="">-- Custom Product --</option>'].concat(
      (data.inventory || []).map(function (item) {
        return `<option value="${esc(item.id)}">${esc(item.name)} (${esc(item.category)})</option>`;
      })
    ).join('');
    document.getElementById('prog-step-inv').innerHTML = invOpts;

    const progOpts = ['<option value="">-- Auto-Populate from Saved Program --</option>'].concat(
      (data.programs || []).map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)} (${(p.steps || []).length} steps)</option>`;
      })
    ).join('');
    document.getElementById('rec-program-select').innerHTML = progOpts;
  }

  /* ======================== PROGRAM BUILDER & PRICING ======================== */
  function getProgramAreaSqFt() {
    const val = Math.max(1, Number(document.getElementById('prog-area').value) || 10000);
    const unit = document.getElementById('prog-area-unit').value;
    return unit === 'acre' ? val * 43560 : val;
  }

  function computeProgramPricing(steps, areaSqFt, fee, markupPct) {
    const mSqFt = areaSqFt / 1000;
    const baseMaterialPer1000 = (steps || []).reduce(function (s, st) { return s + (Number(st.costPer1000) || 0); }, 0);
    const materialCost = baseMaterialPer1000 * mSqFt;
    const markedUpMaterial = materialCost * (1 + (Number(markupPct) || 0) / 100);
    const totalCharge = markedUpMaterial + (Number(fee) || 0);
    const perSqFt = areaSqFt > 0 ? totalCharge / areaSqFt : 0;
    const per1000 = areaSqFt > 0 ? (totalCharge / areaSqFt) * 1000 : 0;
    const perAcre = perSqFt * 43560;
    return {
      areaSqFt,
      materialCost,
      markedUpMaterial,
      fee: Number(fee) || 0,
      totalCharge,
      perSqFt,
      per1000,
      perAcre
    };
  }

  function renderDraftSteps() {
    const el = document.getElementById('prog-steps-list');
    if (!draftSteps.length) {
      el.innerHTML = '<div class="small muted">No steps added yet. Select an inventory product or enter a step above and click "+ Add Step".</div>';
      return;
    }
    el.innerHTML = draftSteps.map(function (st, idx) {
      return `
        <div class="todo-item" style="justify-content:space-between; padding:0.45rem 0.65rem;">
          <div class="small">
            <strong>Step ${idx + 1}: ${esc(st.name)}</strong>
            ${st.rate ? ` • Rate: ${esc(st.rate)}` : ''}
            • Material: <strong>${u.money(st.costPer1000)} / 1,000 sq ft</strong>
          </div>
          <button type="button" class="btn btn-sm btn-danger prog-del-step" data-idx="${idx}">✕</button>
        </div>
      `;
    }).join('');
  }

  function renderProgramBreakdown() {
    const areaSqFt = getProgramAreaSqFt();
    const fee = Number(document.getElementById('prog-fee').value) || 0;
    const markup = Number(document.getElementById('prog-markup').value) || 0;
    const pref = document.getElementById('prog-unit-pref').value;
    const p = computeProgramPricing(draftSteps, areaSqFt, fee, markup);

    let headline = `$${p.perSqFt.toFixed(4)} / sq ft`;
    let headLabel = 'Client Quote Rate (Per Sq Ft)';
    if (pref === 'acre') {
      headline = `${u.money(p.perAcre)} / acre`;
      headLabel = 'Client Quote Rate (Per Acre)';
    } else if (pref === '1000sqft') {
      headline = `${u.money(p.per1000)} / 1,000 sq ft`;
      headLabel = 'Client Quote Rate (Per 1,000 Sq Ft)';
    }

    document.getElementById('prog-breakdown').innerHTML = `
      <div class="result-label">${headLabel}</div>
      <div class="result-main">${headline}</div>
      <div class="result-sub">Total Client Charge for ${u.fmt(areaSqFt, 0)} sq ft (${u.fmt(areaSqFt / 43560, 2)} ac): <strong>${u.money(p.totalCharge)}</strong></div>
      <div class="result-row"><span>Base Product Cost (${draftSteps.length} steps)</span><strong>${u.money(p.materialCost)}</strong></div>
      <div class="result-row"><span>Material + ${markup}% Markup</span><strong>${u.money(p.markedUpMaterial)}</strong></div>
      <div class="result-row"><span>Service / Labor Fee</span><strong>${u.money(p.fee)}</strong></div>
      <div class="result-row"><span>Per Sq Ft / Per 1k / Per Acre</span><strong>$${p.perSqFt.toFixed(4)} / ${u.money(p.per1000)} / ${u.money(p.perAcre)}</strong></div>
    `;
  }

  function renderSavedPrograms() {
    const data = store.load();
    const progs = data.programs || [];
    const el = document.getElementById('prog-saved-list');
    if (!progs.length) {
      el.innerHTML = '<div class="small muted">No saved turf programs yet. Add steps above and click "Save Program".</div>';
      return;
    }

    el.innerHTML = progs.map(function (prog) {
      const calc = computeProgramPricing(prog.steps || [], prog.areaSqFt || 10000, prog.fee || 0, prog.markupPct || 0);
      const quoteStr = prog.unitPref === 'acre'
        ? `${u.money(calc.perAcre)} / ac`
        : (prog.unitPref === '1000sqft' ? `${u.money(calc.per1000)} / 1k sq ft` : `$${calc.perSqFt.toFixed(4)} / sq ft`);
      return `
        <div class="card" style="background:var(--surface-alt); padding:0.75rem;">
          <div class="row" style="justify-content:space-between; margin-bottom:0.35rem;">
            <div>
              <strong>${esc(prog.name)}</strong>
              <span class="badge badge-blue" style="margin-left:0.3rem;">${esc(prog.type || 'Fertilizing')}</span>
            </div>
            <strong>${quoteStr}</strong>
          </div>
          <div class="small muted" style="margin-bottom:0.5rem;">
            ${(prog.steps || []).map(function (s) { return esc(s.name); }).join(' → ') || 'No steps'}
            • Total for ${u.fmt(calc.areaSqFt, 0)} sq ft: <strong>${u.money(calc.totalCharge)}</strong>
          </div>
          <div class="row" style="gap:0.35rem;">
            <button type="button" class="btn btn-sm btn-primary prog-apply-btn" data-id="${esc(prog.id)}">Auto-Fill Record</button>
            <button type="button" class="btn btn-sm prog-edit-btn" data-id="${esc(prog.id)}">Edit</button>
            <button type="button" class="btn btn-sm btn-danger prog-del-btn" data-id="${esc(prog.id)}">Delete</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function applyProgramToRecordForm(prog) {
    if (!prog) return;
    const areaInput = Number(document.getElementById('rec-area').value) || prog.areaSqFt || 10000;
    const pricing = computeProgramPricing(prog.steps || [], areaInput, prog.fee || 0, prog.markupPct || 0);

    document.getElementById('rec-type').value = prog.type || 'Fertilizing';
    document.getElementById('rec-product').value = `${prog.name}` +
      ((prog.steps || []).length ? ': ' + prog.steps.map(function (s) { return s.name; }).join(', ') : '');
    document.getElementById('rec-area').value = Math.round(areaInput);
    document.getElementById('rec-rate').value = (prog.steps || []).map(function (s) { return s.rate || s.name; }).filter(Boolean).join(' | ');
    document.getElementById('rec-total').value = `${(prog.steps || []).length} program step(s) @ $${pricing.perSqFt.toFixed(4)}/sq ft`;
    document.getElementById('rec-cost').value = pricing.totalCharge.toFixed(2);
    document.getElementById('rec-notes').value = `Program Quote: $${pricing.perSqFt.toFixed(4)}/sq ft (${u.money(pricing.perAcre)}/ac) • Mat: ${u.money(pricing.materialCost)} + Fee: ${u.money(pricing.fee)}`;
    document.getElementById('rec-program-select').value = prog.id || '';
    layout.toast(`Auto-populated from "${prog.name}"!`);
    document.getElementById('rec-form').scrollIntoView({ behavior: 'smooth', block: 'center' });
  }

  function clearProgramForm() {
    document.getElementById('prog-id').value = '';
    document.getElementById('prog-name').value = '';
    document.getElementById('prog-type').value = 'Fertilizing';
    document.getElementById('prog-property').value = '';
    document.getElementById('prog-area').value = 10000;
    document.getElementById('prog-area-unit').value = 'sqft';
    document.getElementById('prog-fee').value = 35;
    document.getElementById('prog-markup').value = 30;
    document.getElementById('prog-unit-pref').value = 'sqft';
    draftSteps = [];
    renderDraftSteps();
    renderProgramBreakdown();
  }

  /* ======================== IMAGE / SUMMARY CARD GENERATOR ======================== */
  function drawWrappedText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
    const words = String(text || '').split(/\s+/);
    let line = '';
    let lines = 0;
    for (let i = 0; i < words.length; i++) {
      const test = line ? line + ' ' + words[i] : words[i];
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y);
        y += lineHeight;
        lines++;
        if (maxLines && lines >= maxLines) return y;
        line = words[i];
      } else {
        line = test;
      }
    }
    if (line) {
      ctx.fillText(line, x, y);
      y += lineHeight;
    }
    return y;
  }

  function openAppSummaryModal(rec) {
    const data = store.load();
    const companyName = (data.companyProfile && data.companyProfile.companyName) || 'TurfOps Pro';
    const companyLoc = (data.companyProfile && data.companyProfile.location) || '';
    const prop = (data.properties || []).find(function (p) { return p.id === rec.propertyId; });
    const clientName = rec.propertyName || (prop ? prop.name : 'Custom Site');

    const textSummary = [
      `${companyName} — Service Application Summary`,
      `Client / Site: ${clientName}` + (prop && prop.address ? ` (${prop.address})` : ''),
      `Date: ${rec.date || store.todayISO(0)} | Technician: ${rec.crewMember || 'Staff'}`,
      `Service Type: ${rec.type || 'Application'}`,
      `Product / Program: ${rec.productName || '—'}`,
      `Area Treated: ${u.fmt(rec.areaSqFt || 0, 0)} sq ft (${u.fmt((rec.areaSqFt || 0) / 43560, 2)} acres)`,
      `Rate / Total: ${rec.rateText || '—'} | ${rec.totalAppliedText || '—'}`,
      `Weather: ${rec.weatherTemp ? rec.weatherTemp + '°F' : '—'} | Wind: ${rec.weatherWind || '—'}`,
      `Property Conditions: ${[rec.propertyConditions, rec.conditionNotes].filter(Boolean).join(' — ') || '—'}`,
      `Total Charge: ${u.money(rec.cost || 0)} | Payment Status: ${rec.paid ? 'PAID' : 'UNPAID'}`,
      rec.notes ? `Notes: ${rec.notes}` : ''
    ].filter(Boolean).join('\n');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:820px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <h3 style="margin:0;">🖼 Application Summary Card</h3>
          <button type="button" class="btn btn-ghost btn-sm" id="appimg-close">✕</button>
        </div>

        <div style="text-align:center; background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.75rem; margin-bottom:0.85rem; overflow-x:auto;">
          <canvas id="appimg-canvas" width="760" height="540" style="max-width:100%; height:auto; border-radius:8px; box-shadow:0 4px 14px rgba(0,0,0,0.12);"></canvas>
        </div>

        <pre id="appimg-text" style="white-space:pre-wrap; font-family:inherit; font-size:0.85rem; background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.75rem; margin:0 0 0.85rem;">${esc(textSummary)}</pre>

        <div class="row" style="justify-content:space-between;">
          <div class="row">
            <button type="button" class="btn btn-primary" id="appimg-download">⬇ Download PNG Image</button>
            <button type="button" class="btn btn-soft" id="appimg-copy">📋 Copy Summary Text</button>
            <button type="button" class="btn btn-soft" id="appimg-print">🖨 Print</button>
          </div>
          <button type="button" class="btn btn-ghost" id="appimg-close-bottom">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const canvas = backdrop.querySelector('#appimg-canvas');
    const ctx = canvas.getContext('2d');

    // Background & card chrome
    ctx.fillStyle = '#f4f7f4';
    ctx.fillRect(0, 0, 760, 540);
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#d3dfd3';
    ctx.lineWidth = 2;
    ctx.fillRect(20, 20, 720, 500);
    ctx.strokeRect(20, 20, 720, 500);

    // Header banner
    ctx.fillStyle = '#1b6b3a';
    ctx.fillRect(20, 20, 720, 82);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 24px system-ui, -apple-system, sans-serif';
    ctx.fillText(companyName, 44, 58);
    ctx.font = '14px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#d9f2e1';
    ctx.fillText(`Turf & Pest Application Certificate${companyLoc ? '  •  ' + companyLoc : ''}`, 44, 82);

    // Paid pill
    ctx.fillStyle = rec.paid ? '#dcfce7' : '#fef3c7';
    ctx.fillRect(585, 40, 130, 36);
    ctx.fillStyle = rec.paid ? '#166534' : '#92400e';
    ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(rec.paid ? '✓ PAID' : 'PAYMENT DUE', 650, 63);
    ctx.textAlign = 'left';

    // Client / Date block
    ctx.fillStyle = '#162419';
    ctx.font = 'bold 18px system-ui, sans-serif';
    ctx.fillText(`Client: ${clientName}`, 44, 138);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#4e6353';
    ctx.fillText(`Date: ${rec.date || store.todayISO(0)}   |   Service: ${rec.type || 'Application'}   |   Crew: ${rec.crewMember || 'Staff'}`, 44, 162);

    // Divider
    ctx.strokeStyle = '#e3ebe3';
    ctx.beginPath();
    ctx.moveTo(44, 180);
    ctx.lineTo(716, 180);
    ctx.stroke();

    // Two detail boxes
    ctx.fillStyle = '#f8faf8';
    ctx.fillRect(44, 196, 326, 155);
    ctx.strokeRect(44, 196, 326, 155);
    ctx.fillRect(390, 196, 326, 155);
    ctx.strokeRect(390, 196, 326, 155);

    ctx.fillStyle = '#1b6b3a';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('PRODUCT & APPLICATION', 60, 220);
    ctx.fillText('WEATHER & SITE CONDITIONS', 406, 220);

    ctx.fillStyle = '#162419';
    ctx.font = 'bold 14px system-ui, sans-serif';
    let yLeft = drawWrappedText(ctx, rec.productName || 'Turf Application', 60, 245, 294, 19, 2);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#384b3c';
    ctx.fillText(`Area: ${u.fmt(rec.areaSqFt || 0, 0)} sq ft (${u.fmt((rec.areaSqFt || 0) / 43560, 2)} ac)`, 60, Math.max(yLeft + 6, 286));
    ctx.fillText(`Rate: ${rec.rateText || '—'}`, 60, Math.max(yLeft + 26, 308));
    ctx.fillText(`Total Applied: ${rec.totalAppliedText || '—'}`, 60, Math.max(yLeft + 46, 330));

    ctx.fillStyle = '#162419';
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillText(`Temperature: ${rec.weatherTemp ? rec.weatherTemp + ' °F' : 'Not recorded'}`, 406, 248);
    ctx.fillText(`Wind: ${rec.weatherWind || 'Not recorded'}`, 406, 272);
    ctx.fillText(`Turf State: ${rec.propertyConditions || 'Not recorded'}`, 406, 296);
    if (rec.conditionNotes) {
      drawWrappedText(ctx, `Site: ${rec.conditionNotes}`, 406, 320, 294, 18, 2);
    }

    // Notes + Total Footer
    ctx.fillStyle = '#162419';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.fillText('Technician Notes:', 44, 382);
    ctx.font = '13px system-ui, sans-serif';
    ctx.fillStyle = '#384b3c';
    drawWrappedText(ctx, rec.notes || 'Application completed according to turf label and site conditions.', 44, 404, 672, 18, 3);

    ctx.fillStyle = '#eff6f0';
    ctx.fillRect(44, 458, 672, 44);
    ctx.fillStyle = '#162419';
    ctx.font = 'bold 16px system-ui, sans-serif';
    ctx.fillText(`Service Charge: ${u.money(rec.cost || 0)}`, 60, 486);
    ctx.textAlign = 'right';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#556859';
    ctx.fillText('Generated by TurfOps Pro', 700, 485);
    ctx.textAlign = 'left';

    backdrop.querySelector('#appimg-download').addEventListener('click', function () {
      const url = canvas.toDataURL('image/png');
      const a = document.createElement('a');
      a.href = url;
      const slug = String(clientName || 'site').toLowerCase().replace(/[^a-z0-9]+/g, '-');
      a.download = `application-${slug}-${rec.date || store.todayISO(0)}.png`;
      a.click();
      layout.toast('Application PNG image downloaded!');
    });

    backdrop.querySelector('#appimg-copy').addEventListener('click', function () {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(textSummary).then(function () { layout.toast('Summary copied!'); });
      }
    });

    backdrop.querySelector('#appimg-print').addEventListener('click', function () {
      const dataUrl = canvas.toDataURL('image/png');
      const win = window.open('', '_blank', 'width=840,height=640');
      if (!win) { window.print(); return; }
      win.document.write(`<!DOCTYPE html><html><body style="margin:20px;text-align:center;"><img src="${dataUrl}" style="max-width:100%;height:auto;"/></body></html>`);
      win.document.close();
      win.focus();
      win.print();
    });

    backdrop.querySelector('#appimg-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.querySelector('#appimg-close-bottom').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  /* ======================== RECORDS TABLE & FORM ======================== */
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
      if (search && !`${r.propertyName} ${r.productName} ${r.notes} ${r.rateText} ${r.propertyConditions}`.toLowerCase().includes(search)) return false;
      return true;
    });

    const totalArea = filteredRecords.reduce(function (s, r) { return s + (Number(r.areaSqFt) || 0); }, 0);
    const totalCost = filteredRecords.reduce(function (s, r) { return s + (Number(r.cost) || 0); }, 0);
    const paidCost = filteredRecords.reduce(function (s, r) { return s + (r.paid ? (Number(r.cost) || 0) : 0); }, 0);
    const paidCount = filteredRecords.filter(function (r) { return !!r.paid; }).length;

    document.getElementById('rec-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Logged Records</div>
        <div class="kpi-value">${filteredRecords.length}</div>
        <div class="kpi-note">Matching current filters</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Area Treated</div>
        <div class="kpi-value">${u.fmt(totalArea, 0)} sq ft</div>
        <div class="kpi-note">${u.fmt(u.fromSqFt(totalArea, 'acre'), 2)} acres total</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Total Billed / Cost</div>
        <div class="kpi-value">${u.money(totalCost)}</div>
        <div class="kpi-note">Across ${filteredRecords.length} record(s)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Paid / Unpaid</div>
        <div class="kpi-value" style="color:var(--primary-text);">${u.money(paidCost)}</div>
        <div class="kpi-note">${paidCount} paid • ${u.money(totalCost - paidCost)} open</div>
      </div>
    `;

    const tbody = document.getElementById('rec-tbody');
    if (!filteredRecords.length) {
      tbody.innerHTML = '<tr><td colspan="10" style="text-align:center; padding:1.5rem;" class="muted">No records found. Auto-populate from a program or log an application above.</td></tr>';
      return;
    }

    tbody.innerHTML = filteredRecords.map(function (r) {
      const wxParts = [];
      if (r.weatherTemp) wxParts.push(`${r.weatherTemp}°F`);
      if (r.weatherWind) wxParts.push(r.weatherWind);
      const condLine = [r.propertyConditions, r.conditionNotes].filter(Boolean).join(' • ');

      return `
        <tr data-id="${esc(r.id)}">
          <td style="white-space:nowrap;">${esc(r.date)}</td>
          <td><strong>${esc(r.propertyName || 'Custom Site')}</strong></td>
          <td><span class="badge ${typeBadgeClass(r.type)}">${esc(r.type)}</span></td>
          <td>
            <strong>${esc(r.productName)}</strong>
            <div class="small muted">${esc(r.rateText || '')}${r.totalAppliedText ? ' • ' + esc(r.totalAppliedText) : ''}</div>
            ${r.notes ? `<div class="small muted">${esc(r.notes)}</div>` : ''}
          </td>
          <td class="num">${u.fmt(r.areaSqFt, 0)} sq ft</td>
          <td>
            <div class="small">${wxParts.length ? esc(wxParts.join(' / ')) : '—'}</div>
            ${condLine ? `<div class="small muted">${esc(condLine)}</div>` : ''}
          </td>
          <td class="num">${u.money(r.cost || 0)}</td>
          <td>
            <label class="row small" style="cursor:pointer; gap:0.3rem;">
              <input type="checkbox" class="rec-paid-toggle" data-id="${esc(r.id)}" ${r.paid ? 'checked' : ''} />
              <span>${r.paid ? 'Paid' : 'Open'}</span>
            </label>
          </td>
          <td>${esc(r.crewMember || '—')}</td>
          <td class="no-print">
            <div class="row" style="gap:0.3rem;">
              <button type="button" class="btn btn-sm btn-soft rec-img-btn" data-id="${esc(r.id)}" title="Generate Summary Image">🖼</button>
              <button type="button" class="btn btn-sm btn-danger rec-del-btn" data-id="${esc(r.id)}" title="Delete">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function exportCSV() {
    const headers = ['Date', 'Client', 'Type', 'Product', 'AreaSqFt', 'Rate', 'TotalApplied', 'TempF', 'Wind', 'PropertyConditions', 'Amount', 'Paid', 'CrewMember', 'Notes'];
    const csvCell = function (val) {
      const s = String(val == null ? '' : val).replace(/"/g, '""');
      return `"${s}"`;
    };
    const rows = [headers.join(',')].concat(filteredRecords.map(function (r) {
      return [
        r.date, r.propertyName, r.type, r.productName, r.areaSqFt,
        r.rateText, r.totalAppliedText, r.weatherTemp || '', r.weatherWind || '',
        [r.propertyConditions, r.conditionNotes].filter(Boolean).join(' - '),
        r.cost, r.paid ? 'Paid' : 'Unpaid', r.crewMember, r.notes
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

  function readDraftFormAsRecord() {
    const propId = document.getElementById('rec-property').value;
    const prop = store.getProperties().find(function (p) { return p.id === propId; });
    return {
      date: document.getElementById('rec-date').value || store.todayISO(0),
      propertyId: propId,
      propertyName: prop ? prop.name : 'Custom Site',
      type: document.getElementById('rec-type').value,
      productName: document.getElementById('rec-product').value.trim() || 'Draft Application',
      areaSqFt: Number(document.getElementById('rec-area').value) || 0,
      rateText: document.getElementById('rec-rate').value.trim(),
      totalAppliedText: document.getElementById('rec-total').value.trim(),
      weatherTemp: document.getElementById('rec-temp').value ? Number(document.getElementById('rec-temp').value) : '',
      weatherWind: document.getElementById('rec-wind').value.trim(),
      propertyConditions: document.getElementById('rec-conditions').value,
      conditionNotes: document.getElementById('rec-cond-notes').value.trim(),
      cost: Number(document.getElementById('rec-cost').value) || 0,
      paid: document.getElementById('rec-paid').checked,
      crewMember: document.getElementById('rec-crew').value,
      notes: document.getElementById('rec-notes').value.trim()
    };
  }

  async function pullCurrentWeather() {
    const btn = document.getElementById('rec-pull-weather');
    const data = store.load();
    let lat = data.weatherLocation && data.weatherLocation.lat;
    let lon = data.weatherLocation && data.weatherLocation.lon;

    btn.disabled = true;
    btn.textContent = 'Fetching...';
    try {
      if (lat == null || lon == null) {
        if (navigator.geolocation) {
          const pos = await new Promise(function (res, rej) {
            navigator.geolocation.getCurrentPosition(res, rej, { timeout: 6000 });
          });
          lat = pos.coords.latitude;
          lon = pos.coords.longitude;
        }
      }
      if (lat == null || lon == null) {
        layout.toast('Set your weather location on the Home page first.');
        return;
      }
      const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=temperature_2m,wind_speed_10m,wind_direction_10m&temperature_unit=fahrenheit&wind_speed_unit=mph`;
      const resp = await fetch(url);
      const json = await resp.json();
      if (json && json.current) {
        document.getElementById('rec-temp').value = Math.round(json.current.temperature_2m);
        const windMph = Math.round(json.current.wind_speed_10m);
        const dir = degToCompass(json.current.wind_direction_10m);
        document.getElementById('rec-wind').value = `${windMph} mph ${dir}`;
        layout.toast('Weather conditions filled!');
      }
    } catch (_) {
      layout.toast('Could not pull live weather right now.');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Pull Current Weather';
    }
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

    renderDraftSteps();
    renderProgramBreakdown();
    renderSavedPrograms();
    render();

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      renderSavedPrograms();
      render();
    });

    /* Program Builder Listeners */
    document.getElementById('prog-toggle-btn').addEventListener('click', function (e) {
      const body = document.getElementById('prog-builder-body');
      const hidden = body.style.display === 'none';
      body.style.display = hidden ? 'block' : 'none';
      e.target.textContent = hidden ? 'Hide Builder' : 'Show Builder';
    });

    document.getElementById('prog-clear-btn').addEventListener('click', clearProgramForm);

    document.getElementById('prog-property').addEventListener('change', function (e) {
      const prop = store.getProperties().find(function (p) { return p.id === e.target.value; });
      if (prop) {
        document.getElementById('prog-area').value = prop.netSqFt || 10000;
        document.getElementById('prog-area-unit').value = 'sqft';
        renderProgramBreakdown();
      }
    });

    document.getElementById('prog-step-inv').addEventListener('change', function (e) {
      const item = store.getInventory().find(function (i) { return i.id === e.target.value; });
      if (!item) return;
      document.getElementById('prog-step-name').value = item.name;
      const rateLabel = u.DRY_RATE_LABELS[item.rateUnit] || u.LIQUID_RATE_LABELS[item.rateUnit] || item.rateUnit || '';
      document.getElementById('prog-step-rate').value = item.rateValue ? `${item.rateValue} ${rateLabel}` : '';
      const c1k = calcInventoryCostPer1000(item);
      document.getElementById('prog-step-cost1000').value = c1k ? c1k.toFixed(2) : '0.00';
    });

    document.getElementById('prog-add-step-btn').addEventListener('click', function () {
      const name = document.getElementById('prog-step-name').value.trim();
      if (!name) {
        layout.toast('Enter a product or step name.');
        return;
      }
      draftSteps.push({
        invId: document.getElementById('prog-step-inv').value || '',
        name: name,
        rate: document.getElementById('prog-step-rate').value.trim(),
        costPer1000: Math.max(0, Number(document.getElementById('prog-step-cost1000').value) || 0)
      });
      document.getElementById('prog-step-inv').value = '';
      document.getElementById('prog-step-name').value = '';
      document.getElementById('prog-step-rate').value = '';
      renderDraftSteps();
      renderProgramBreakdown();
    });

    document.getElementById('prog-steps-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.prog-del-step');
      if (!btn) return;
      draftSteps.splice(Number(btn.dataset.idx), 1);
      renderDraftSteps();
      renderProgramBreakdown();
    });

    ['prog-area', 'prog-area-unit', 'prog-fee', 'prog-markup', 'prog-unit-pref'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderProgramBreakdown);
      document.getElementById(id).addEventListener('change', renderProgramBreakdown);
    });

    document.getElementById('prog-save-btn').addEventListener('click', function () {
      const name = document.getElementById('prog-name').value.trim();
      if (!name) {
        layout.toast('Enter a Program Name before saving.');
        return;
      }
      const prog = store.upsertProgram({
        id: document.getElementById('prog-id').value || undefined,
        name: name,
        type: document.getElementById('prog-type').value,
        areaSqFt: getProgramAreaSqFt(),
        fee: Number(document.getElementById('prog-fee').value) || 0,
        markupPct: Number(document.getElementById('prog-markup').value) || 0,
        unitPref: document.getElementById('prog-unit-pref').value,
        steps: draftSteps.slice()
      });
      layout.toast(`Program "${prog.name}" saved!`);
      populateDropdowns();
      renderSavedPrograms();
    });

    document.getElementById('prog-autofill-current-btn').addEventListener('click', function () {
      applyProgramToRecordForm({
        id: document.getElementById('prog-id').value,
        name: document.getElementById('prog-name').value.trim() || 'Custom Program',
        type: document.getElementById('prog-type').value,
        areaSqFt: getProgramAreaSqFt(),
        fee: Number(document.getElementById('prog-fee').value) || 0,
        markupPct: Number(document.getElementById('prog-markup').value) || 0,
        unitPref: document.getElementById('prog-unit-pref').value,
        steps: draftSteps.slice()
      });
    });

    document.getElementById('prog-saved-list').addEventListener('click', function (e) {
      const applyBtn = e.target.closest('.prog-apply-btn');
      const editBtn = e.target.closest('.prog-edit-btn');
      const delBtn = e.target.closest('.prog-del-btn');
      const progs = store.load().programs || [];

      if (applyBtn) {
        const prog = progs.find(function (p) { return p.id === applyBtn.dataset.id; });
        applyProgramToRecordForm(prog);
      } else if (editBtn) {
        const prog = progs.find(function (p) { return p.id === editBtn.dataset.id; });
        if (!prog) return;
        document.getElementById('prog-id').value = prog.id;
        document.getElementById('prog-name').value = prog.name;
        document.getElementById('prog-type').value = prog.type || 'Fertilizing';
        document.getElementById('prog-area').value = prog.areaSqFt || 10000;
        document.getElementById('prog-area-unit').value = 'sqft';
        document.getElementById('prog-fee').value = prog.fee || 0;
        document.getElementById('prog-markup').value = prog.markupPct || 0;
        document.getElementById('prog-unit-pref').value = prog.unitPref || 'sqft';
        draftSteps = (prog.steps || []).map(function (s) { return Object.assign({}, s); });
        renderDraftSteps();
        renderProgramBreakdown();
        document.getElementById('prog-builder-body').style.display = 'block';
        document.getElementById('prog-toggle-btn').textContent = 'Hide Builder';
      } else if (delBtn) {
        if (confirm('Delete this saved turf program?')) {
          store.deleteProgram(delBtn.dataset.id);
          populateDropdowns();
          renderSavedPrograms();
        }
      }
    });

    /* Record Form Listeners */
    document.getElementById('rec-program-select').addEventListener('change', function (e) {
      const id = e.target.value;
      if (!id) return;
      const prog = (store.load().programs || []).find(function (p) { return p.id === id; });
      if (prog) applyProgramToRecordForm(prog);
    });

    document.getElementById('rec-property').addEventListener('change', function (e) {
      const prop = store.getProperties().find(function (p) { return p.id === e.target.value; });
      if (prop) document.getElementById('rec-area').value = prop.netSqFt;
    });

    document.getElementById('rec-pull-weather').addEventListener('click', pullCurrentWeather);

    document.getElementById('rec-preview-img-btn').addEventListener('click', function () {
      openAppSummaryModal(readDraftFormAsRecord());
    });

    ['rec-search', 'rec-filter-prop', 'rec-filter-type', 'rec-filter-crew'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', render);
      document.getElementById(id).addEventListener('change', render);
    });

    document.getElementById('rec-form').addEventListener('submit', function (e) {
      e.preventDefault();
      store.addRecord(readDraftFormAsRecord());

      document.getElementById('rec-product').value = '';
      document.getElementById('rec-rate').value = '';
      document.getElementById('rec-total').value = '';
      document.getElementById('rec-notes').value = '';
      document.getElementById('rec-cond-notes').value = '';
      document.getElementById('rec-paid').checked = false;
      layout.toast('Application record saved!');
      render();
    });

    document.getElementById('rec-tbody').addEventListener('change', function (e) {
      if (e.target.classList.contains('rec-paid-toggle')) {
        const id = e.target.dataset.id;
        store.updateRecord(id, { paid: e.target.checked });
        layout.toast(e.target.checked ? 'Marked as Paid.' : 'Marked as Unpaid.');
        render();
      }
    });

    document.getElementById('rec-tbody').addEventListener('click', function (e) {
      const imgBtn = e.target.closest('.rec-img-btn');
      const delBtn = e.target.closest('.rec-del-btn');
      if (imgBtn) {
        const rec = (store.load().records || []).find(function (r) { return r.id === imgBtn.dataset.id; });
        if (rec) openAppSummaryModal(rec);
      } else if (delBtn) {
        if (confirm('Delete this application record?')) {
          store.deleteRecord(delBtn.dataset.id);
          render();
        }
      }
    });

    document.getElementById('rec-export-csv').addEventListener('click', exportCSV);
    const reportBtn = document.getElementById('rec-report-btn');
    if (reportBtn) {
      reportBtn.addEventListener('click', function () {
        if (window.TurfReports) window.TurfReports.openReportModal({ preset: 'weekly' });
      });
    }
  });
})();
