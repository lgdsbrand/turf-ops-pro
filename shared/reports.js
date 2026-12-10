/* TurfOps Pro - Report Generator Modal (Daily/Weekly Tasks, Pest Apps, Lawn Service, Seeding) */
(function () {
  const store = window.TurfStore;
  const units = window.TurfUnits;

  function esc(str) {
    return window.TurfLayout ? window.TurfLayout.escapeHtml(str) : String(str == null ? '' : str);
  }

  function toast(msg) {
    if (window.TurfLayout) window.TurfLayout.toast(msg);
  }

  function addDaysISO(iso, days) {
    const parts = String(iso || store.todayISO(0)).split('-').map(Number);
    const dt = new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1);
    dt.setDate(dt.getDate() + days);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getRangeBounds(preset, customStart, customEnd) {
    const today = store.todayISO(0);
    if (preset === 'daily') return { start: today, end: today, label: `Today (${today})` };
    if (preset === 'weekly') {
      const start = addDaysISO(today, -6);
      return { start, end: today, label: `Last 7 Days (${start} to ${today})` };
    }
    if (preset === 'monthly') {
      const start = addDaysISO(today, -29);
      return { start, end: today, label: `Last 30 Days (${start} to ${today})` };
    }
    if (preset === 'yearly') {
      const start = addDaysISO(today, -364);
      return { start, end: today, label: `Last 365 Days (${start} to ${today})` };
    }
    const start = customStart || addDaysISO(today, -6);
    const end = customEnd || today;
    return { start: start <= end ? start : end, end: start <= end ? end : start, label: `${start} to ${end}` };
  }

  function buildReportData(opts) {
    const data = store.load();
    const propMap = {};
    (data.properties || []).forEach(function (p) { propMap[p.id] = p; });

    const bounds = getRangeBounds(opts.preset, opts.customStart, opts.customEnd);
    const inRange = function (d) {
      if (!d) return false;
      return d >= bounds.start && d <= bounds.end;
    };
    const matchProp = function (pid) {
      return !opts.propertyId || opts.propertyId === 'all' || pid === opts.propertyId;
    };

    const todos = opts.includeTasks
      ? (data.todos || []).filter(function (t) { return inRange(t.date) && matchProp(t.propertyId); })
      : [];

    const allRecords = (data.records || []).filter(function (r) {
      return inRange(r.date) && matchProp(r.propertyId);
    });

    const pestFertRecords = opts.includePestFert
      ? allRecords.filter(function (r) { return !/seeding/i.test(r.type || ''); })
      : [];

    const seedingRecords = opts.includeSeeding
      ? allRecords.filter(function (r) { return /seeding/i.test(r.type || ''); })
      : [];

    const lawnEvents = opts.includeLawn
      ? (data.calendarEvents || []).filter(function (ev) {
          if (!inRange(ev.date) || !matchProp(ev.propertyId)) return false;
          return ev.type === 'mowing' || /mow|lawn|weed\s*eat|edg/i.test(ev.title || '');
        })
      : [];

    const filteredRecords = pestFertRecords.concat(seedingRecords);
    const totalCost = filteredRecords.reduce(function (s, r) { return s + (Number(r.cost) || 0); }, 0);
    const paidCost = filteredRecords.reduce(function (s, r) { return s + (r.paid ? (Number(r.cost) || 0) : 0); }, 0);
    const unpaidCost = totalCost - paidCost;
    const paidCount = filteredRecords.filter(function (r) { return !!r.paid; }).length;

    return {
      data,
      propMap,
      bounds,
      todos,
      pestFertRecords,
      seedingRecords,
      lawnEvents,
      filteredRecords,
      totalCost,
      paidCost,
      unpaidCost,
      paidCount
    };
  }

  function renderReportText(rep, opts) {
    const companyName = (rep.data.companyProfile && rep.data.companyProfile.companyName) || 'TurfOps Pro';
    const propName = opts.propertyId && opts.propertyId !== 'all' && rep.propMap[opts.propertyId]
      ? rep.propMap[opts.propertyId].name
      : 'All Clients';

    const lines = [
      `${companyName} — Operations Report`,
      `Range: ${rep.bounds.label} | Client: ${propName}`,
      `Generated: ${new Date().toLocaleString()}`,
      ''
    ];

    if (opts.includeTasks) {
      const doneCount = rep.todos.filter(function (t) { return t.done; }).length;
      lines.push(`=== DAILY / WEEKLY TASKS (${doneCount}/${rep.todos.length} Done) ===`);
      if (!rep.todos.length) lines.push('  No tasks in range.');
      rep.todos.forEach(function (t) {
        const pName = t.propertyId && rep.propMap[t.propertyId] ? ` @ ${rep.propMap[t.propertyId].name}` : '';
        const due = t.dueDate ? ` [Due: ${t.dueDate}]` : '';
        lines.push(`  [${t.done ? 'x' : ' '}] ${t.date} — ${t.title}${pName}${due} (${t.assignedTo || 'Unassigned'})`);
      });
      lines.push('');
    }

    if (opts.includePestFert) {
      lines.push(`=== PEST & FERTILIZER APPLICATIONS (${rep.pestFertRecords.length}) ===`);
      if (!rep.pestFertRecords.length) lines.push('  No applications in range.');
      rep.pestFertRecords.forEach(function (r) {
        const pName = r.propertyId && rep.propMap[r.propertyId] ? rep.propMap[r.propertyId].name : (r.propertyName || 'Unassigned');
        const paidTag = r.paid ? 'PAID' : 'UNPAID';
        const wx = opts.includeWeather && (r.weatherTemp || r.weatherWind || r.propertyConditions)
          ? ` | Wx: ${r.weatherTemp || '--'}°F, Wind: ${r.weatherWind || '--'}, Cond: ${r.propertyConditions || '--'}`
          : '';
        lines.push(`  • ${r.date} | ${pName} | ${r.productName || r.type} | ${units.fmt(r.areaSqFt, 0)} sq ft | ${r.totalAppliedText || r.totalProductDisplay || ''} | ${units.money(r.cost)} [${paidTag}]${wx}`);
      });
      lines.push('');
    }

    if (opts.includeSeeding) {
      lines.push(`=== SEEDING APPLICATIONS (${rep.seedingRecords.length}) ===`);
      if (!rep.seedingRecords.length) lines.push('  No seeding logs in range.');
      rep.seedingRecords.forEach(function (r) {
        const pName = r.propertyId && rep.propMap[r.propertyId] ? rep.propMap[r.propertyId].name : (r.propertyName || 'Unassigned');
        lines.push(`  • ${r.date} | ${pName} | ${r.productName || 'Seed'} | ${units.fmt(r.areaSqFt, 0)} sq ft | ${r.totalAppliedText || r.totalProductDisplay || ''} | ${units.money(r.cost)} [${r.paid ? 'PAID' : 'UNPAID'}]`);
      });
      lines.push('');
    }

    if (opts.includeLawn) {
      lines.push(`=== LAWN SERVICE / MOWING (${rep.lawnEvents.length}) ===`);
      if (!rep.lawnEvents.length) lines.push('  No lawn service visits in range.');
      rep.lawnEvents.forEach(function (ev) {
        const pName = ev.propertyId && rep.propMap[ev.propertyId] ? rep.propMap[ev.propertyId].name : 'General';
        lines.push(`  • ${ev.date} ${ev.time ? ev.time + ' ' : ''}| ${pName} | ${ev.title} (${ev.crew || 'Anyone'}) [${ev.status || 'scheduled'}]`);
      });
      lines.push('');
    }

    if (opts.includeFinancials) {
      lines.push('=== FINANCIAL / PAID TOTALS ===');
      lines.push(`  Total Logged Value: ${units.money(rep.totalCost)} (${rep.filteredRecords.length} records)`);
      lines.push(`  Paid:               ${units.money(rep.paidCost)} (${rep.paidCount} paid)`);
      lines.push(`  Unpaid / Open:      ${units.money(rep.unpaidCost)} (${rep.filteredRecords.length - rep.paidCount} open)`);
    }

    return lines.join('\n');
  }

  function renderReportHTML(rep, opts) {
    const companyName = (rep.data.companyProfile && rep.data.companyProfile.companyName) || 'TurfOps Pro';
    const propName = opts.propertyId && opts.propertyId !== 'all' && rep.propMap[opts.propertyId]
      ? rep.propMap[opts.propertyId].name
      : 'All Clients';

    const sections = [];

    if (opts.includeFinancials) {
      sections.push(`
        <div class="grid grid-3" style="margin-bottom:0.85rem;">
          <div style="background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.6rem;">
            <div class="small muted">Logged Material / App Value</div>
            <div style="font-size:1.15rem; font-weight:700;">${units.money(rep.totalCost)}</div>
          </div>
          <div style="background:var(--primary-soft); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.6rem;">
            <div class="small muted">Paid (${rep.paidCount})</div>
            <div style="font-size:1.15rem; font-weight:700; color:var(--primary-text);">${units.money(rep.paidCost)}</div>
          </div>
          <div style="background:var(--warn-soft); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.6rem;">
            <div class="small muted">Unpaid (${rep.filteredRecords.length - rep.paidCount})</div>
            <div style="font-size:1.15rem; font-weight:700;">${units.money(rep.unpaidCost)}</div>
          </div>
        </div>
      `);
    }

    if (opts.includeTasks) {
      const done = rep.todos.filter(function (t) { return t.done; }).length;
      const rows = rep.todos.map(function (t) {
        const pName = t.propertyId && rep.propMap[t.propertyId] ? rep.propMap[t.propertyId].name : '—';
        return `<tr>
          <td>${esc(t.date)}</td>
          <td>${esc(t.title)}</td>
          <td>${esc(pName)}</td>
          <td>${esc(t.dueDate || '—')}</td>
          <td>${esc(t.assignedTo || 'Anyone')}</td>
          <td><span class="badge ${t.done ? 'badge-green' : 'badge-amber'}">${t.done ? 'Done' : 'Open'}</span></td>
        </tr>`;
      }).join('');
      sections.push(`
        <div style="margin-bottom:0.9rem;">
          <h4 style="margin:0 0 0.4rem;">✅ Daily / Weekly Tasks (${done}/${rep.todos.length} Done)</h4>
          ${rows ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Task</th><th>Client</th><th>Due Date</th><th>Assignee</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="small muted">No tasks matched this range.</p>'}
        </div>
      `);
    }

    if (opts.includePestFert) {
      const rows = rep.pestFertRecords.map(function (r) {
        const pName = r.propertyId && rep.propMap[r.propertyId] ? rep.propMap[r.propertyId].name : (r.propertyName || 'Unassigned');
        const wxCell = opts.includeWeather
          ? `<td>${esc(r.weatherTemp ? r.weatherTemp + '°F' : '—')} / ${esc(r.weatherWind || '—')}<br><span class="small muted">${esc(r.propertyConditions || '')}</span></td>`
          : '';
        return `<tr>
          <td>${esc(r.date)}</td>
          <td>${esc(pName)}</td>
          <td><strong>${esc(r.productName || r.type)}</strong><br><span class="small muted">${esc(r.type)}</span></td>
          <td>${units.fmt(r.areaSqFt, 0)} sq ft</td>
          <td>${esc(r.totalAppliedText || r.totalProductDisplay || '—')}</td>
          ${wxCell}
          <td>${units.money(r.cost)}</td>
          <td><span class="badge ${r.paid ? 'badge-green' : 'badge-amber'}">${r.paid ? 'Paid' : 'Unpaid'}</span></td>
        </tr>`;
      }).join('');
      sections.push(`
        <div style="margin-bottom:0.9rem;">
          <h4 style="margin:0 0 0.4rem;">🧪 Pest & Fertilizer Applications (${rep.pestFertRecords.length})</h4>
          ${rows ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Client</th><th>Product</th><th>Area</th><th>Total Applied</th>${opts.includeWeather ? '<th>Weather & Site</th>' : ''}<th>Cost</th><th>Payment</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="small muted">No pest/fertilizer applications matched this range.</p>'}
        </div>
      `);
    }

    if (opts.includeSeeding) {
      const rows = rep.seedingRecords.map(function (r) {
        const pName = r.propertyId && rep.propMap[r.propertyId] ? rep.propMap[r.propertyId].name : (r.propertyName || 'Unassigned');
        return `<tr>
          <td>${esc(r.date)}</td>
          <td>${esc(pName)}</td>
          <td>${esc(r.productName || 'Seed')}</td>
          <td>${units.fmt(r.areaSqFt, 0)} sq ft</td>
          <td>${esc(r.totalAppliedText || r.totalProductDisplay || '—')}</td>
          <td>${units.money(r.cost)}</td>
        </tr>`;
      }).join('');
      sections.push(`
        <div style="margin-bottom:0.9rem;">
          <h4 style="margin:0 0 0.4rem;">🌱 Seeding Applications (${rep.seedingRecords.length})</h4>
          ${rows ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Client</th><th>Seed / Cultivar</th><th>Area</th><th>Total Seed</th><th>Cost</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="small muted">No seeding logs matched this range.</p>'}
        </div>
      `);
    }

    if (opts.includeLawn) {
      const rows = rep.lawnEvents.map(function (ev) {
        const pName = ev.propertyId && rep.propMap[ev.propertyId] ? rep.propMap[ev.propertyId].name : 'General';
        return `<tr>
          <td>${esc(ev.date)} ${esc(ev.time || '')}</td>
          <td>${esc(pName)}</td>
          <td>${esc(ev.title)}</td>
          <td>${esc(ev.crew || 'Anyone')}</td>
          <td><span class="badge badge-green">${esc(ev.status || 'scheduled')}</span></td>
        </tr>`;
      }).join('');
      sections.push(`
        <div style="margin-bottom:0.9rem;">
          <h4 style="margin:0 0 0.4rem;">🚜 Lawn Service / Mowing (${rep.lawnEvents.length})</h4>
          ${rows ? `<div class="table-wrap"><table><thead><tr><th>Date</th><th>Client</th><th>Visit</th><th>Crew</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>` : '<p class="small muted">No lawn service visits matched this range.</p>'}
        </div>
      `);
    }

    return `
      <div style="border-bottom:1px solid var(--border); padding-bottom:0.6rem; margin-bottom:0.85rem;">
        <div style="font-weight:700; font-size:1.05rem;">${esc(companyName)} — Custom Operations Report</div>
        <div class="small muted">${esc(rep.bounds.label)} • Client: ${esc(propName)}</div>
      </div>
      ${sections.length ? sections.join('') : '<p class="muted">Select at least one section above to preview the report.</p>'}
    `;
  }

  function exportReportCSV(rep, opts) {
    const rows = [['Section', 'Date', 'Client', 'Item / Title', 'Area (sq ft)', 'Quantity / Details', 'Weather / Site', 'Assignee / Crew', 'Cost', 'Status / Paid']];
    const pushRow = function (arr) {
      rows.push(arr.map(function (val) {
        return `"${String(val == null ? '' : val).replace(/"/g, '""')}"`;
      }));
    };

    if (opts.includeTasks) {
      rep.todos.forEach(function (t) {
        const pName = t.propertyId && rep.propMap[t.propertyId] ? rep.propMap[t.propertyId].name : '';
        pushRow(['Task', t.date, pName, t.title, '', t.dueDate ? `Due ${t.dueDate}` : '', '', t.assignedTo || '', '', t.done ? 'Done' : 'Open']);
      });
    }
    if (opts.includePestFert) {
      rep.pestFertRecords.forEach(function (r) {
        const pName = r.propertyId && rep.propMap[r.propertyId] ? rep.propMap[r.propertyId].name : (r.propertyName || '');
        const wx = [r.weatherTemp ? r.weatherTemp + 'F' : '', r.weatherWind || '', r.propertyConditions || ''].filter(Boolean).join(' / ');
        pushRow(['Pest/Fert App', r.date, pName, r.productName || r.type, r.areaSqFt || '', r.totalAppliedText || r.totalProductDisplay || '', wx, r.crewMember || r.crew || '', Number(r.cost || 0).toFixed(2), r.paid ? 'Paid' : 'Unpaid']);
      });
    }
    if (opts.includeSeeding) {
      rep.seedingRecords.forEach(function (r) {
        const pName = r.propertyId && rep.propMap[r.propertyId] ? rep.propMap[r.propertyId].name : (r.propertyName || '');
        pushRow(['Seeding', r.date, pName, r.productName || 'Seed', r.areaSqFt || '', r.totalAppliedText || r.totalProductDisplay || '', '', r.crewMember || r.crew || '', Number(r.cost || 0).toFixed(2), r.paid ? 'Paid' : 'Unpaid']);
      });
    }
    if (opts.includeLawn) {
      rep.lawnEvents.forEach(function (ev) {
        const pName = ev.propertyId && rep.propMap[ev.propertyId] ? rep.propMap[ev.propertyId].name : '';
        pushRow(['Lawn Service', ev.date, pName, ev.title, '', ev.time || '', ev.notes || '', ev.crew || '', '', ev.status || 'scheduled']);
      });
    }

    const csv = rows.map(function (r) { return r.join(','); }).join('\n');
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `turfops-report-${rep.bounds.start}-to-${rep.bounds.end}.csv`;
    a.click();
    toast('Report CSV downloaded.');
  }

  function printReportHTML(htmlContent) {
    const win = window.open('', '_blank', 'width=920,height=720');
    if (!win) {
      window.print();
      return;
    }
    win.document.write(`<!DOCTYPE html><html><head><title>TurfOps Pro Report</title>
      <style>
        body { font-family: system-ui, -apple-system, sans-serif; color: #1a241c; padding: 24px; line-height: 1.45; }
        h4 { margin: 14px 0 6px; font-size: 14px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 14px; font-size: 12px; }
        th, td { border: 1px solid #d5ded5; padding: 6px 8px; text-align: left; }
        th { background: #f1f5f1; font-weight: 700; }
        .grid { display: grid; gap: 10px; }
        .grid-3 { grid-template-columns: repeat(3, 1fr); }
        .small { font-size: 11px; }
        .muted { color: #5b6e5e; }
        .badge { display: inline-block; padding: 2px 6px; border-radius: 99px; font-size: 11px; font-weight: 600; border: 1px solid #ccc; }
      </style></head><body>${htmlContent}</body></html>`);
    win.document.close();
    win.focus();
    win.print();
  }

  function openReportModal(initialOpts) {
    const data = store.load();
    const defaults = Object.assign({
      preset: 'weekly',
      propertyId: 'all',
      includeTasks: true,
      includePestFert: true,
      includeLawn: true,
      includeSeeding: true,
      includeFinancials: true,
      includeWeather: true
    }, initialOpts || {});

    const propOptions = '<option value="all">All Clients</option>' +
      (data.properties || []).map(function (p) {
        return `<option value="${esc(p.id)}" ${defaults.propertyId === p.id ? 'selected' : ''}>${esc(p.name)}</option>`;
      }).join('');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:780px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <h3 style="margin:0;">📊 Generate Operations Report</h3>
          <button class="btn btn-ghost btn-sm" id="rep-close">✕</button>
        </div>

        <div class="form-grid" style="margin-bottom:0.85rem;">
          <div class="field">
            <label for="rep-preset">Time Period</label>
            <select id="rep-preset" class="input">
              <option value="daily" ${defaults.preset === 'daily' ? 'selected' : ''}>Daily (Today)</option>
              <option value="weekly" ${defaults.preset === 'weekly' ? 'selected' : ''}>Weekly (Last 7 Days)</option>
              <option value="monthly" ${defaults.preset === 'monthly' ? 'selected' : ''}>Monthly (Last 30 Days)</option>
              <option value="yearly" ${defaults.preset === 'yearly' ? 'selected' : ''}>Yearly (Last 365 Days)</option>
              <option value="custom">Custom Date Range</option>
            </select>
          </div>
          <div class="field">
            <label for="rep-property">Client Filter</label>
            <select id="rep-property" class="input">${propOptions}</select>
          </div>
          <div class="field" id="rep-custom-start-wrap" style="display:none;">
            <label for="rep-start">Start Date</label>
            <input type="date" id="rep-start" class="input" value="${addDaysISO(store.todayISO(0), -6)}" />
          </div>
          <div class="field" id="rep-custom-end-wrap" style="display:none;">
            <label for="rep-end">End Date</label>
            <input type="date" id="rep-end" class="input" value="${store.todayISO(0)}" />
          </div>
        </div>

        <div style="background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.75rem; margin-bottom:0.9rem;">
          <div class="small muted" style="font-weight:700; margin-bottom:0.45rem; text-transform:uppercase; letter-spacing:0.04em;">Include in Report</div>
          <div class="grid grid-3" style="gap:0.5rem;">
            <label class="row small" style="cursor:pointer;"><input type="checkbox" id="rep-inc-tasks" ${defaults.includeTasks ? 'checked' : ''}> Daily / Weekly Tasks</label>
            <label class="row small" style="cursor:pointer;"><input type="checkbox" id="rep-inc-pest" ${defaults.includePestFert ? 'checked' : ''}> Pest & Fertilizer Apps</label>
            <label class="row small" style="cursor:pointer;"><input type="checkbox" id="rep-inc-lawn" ${defaults.includeLawn ? 'checked' : ''}> Lawn Service / Mowing</label>
            <label class="row small" style="cursor:pointer;"><input type="checkbox" id="rep-inc-seed" ${defaults.includeSeeding ? 'checked' : ''}> Seeding Logs</label>
            <label class="row small" style="cursor:pointer;"><input type="checkbox" id="rep-inc-fin" ${defaults.includeFinancials ? 'checked' : ''}> Financial / Paid Totals</label>
            <label class="row small" style="cursor:pointer;"><input type="checkbox" id="rep-inc-wx" ${defaults.includeWeather ? 'checked' : ''}> Weather & Site Conditions</label>
          </div>
        </div>

        <div id="rep-preview" style="max-height:340px; overflow-y:auto; border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.85rem; background:var(--surface); margin-bottom:0.9rem;"></div>

        <div class="row" style="justify-content:space-between;">
          <div class="row">
            <button type="button" class="btn btn-soft" id="rep-copy">📋 Copy Text Summary</button>
            <button type="button" class="btn btn-soft" id="rep-csv">⬇ Download CSV</button>
            <button type="button" class="btn btn-primary" id="rep-print">🖨 Print / Save PDF</button>
          </div>
          <button type="button" class="btn btn-ghost" id="rep-close-bottom">Close</button>
        </div>
      </div>
    `;

    document.body.appendChild(backdrop);

    function readOpts() {
      return {
        preset: backdrop.querySelector('#rep-preset').value,
        propertyId: backdrop.querySelector('#rep-property').value,
        customStart: backdrop.querySelector('#rep-start').value,
        customEnd: backdrop.querySelector('#rep-end').value,
        includeTasks: backdrop.querySelector('#rep-inc-tasks').checked,
        includePestFert: backdrop.querySelector('#rep-inc-pest').checked,
        includeLawn: backdrop.querySelector('#rep-inc-lawn').checked,
        includeSeeding: backdrop.querySelector('#rep-inc-seed').checked,
        includeFinancials: backdrop.querySelector('#rep-inc-fin').checked,
        includeWeather: backdrop.querySelector('#rep-inc-wx').checked
      };
    }

    function refresh() {
      const opts = readOpts();
      const showCustom = opts.preset === 'custom';
      backdrop.querySelector('#rep-custom-start-wrap').style.display = showCustom ? 'flex' : 'none';
      backdrop.querySelector('#rep-custom-end-wrap').style.display = showCustom ? 'flex' : 'none';
      const rep = buildReportData(opts);
      backdrop.querySelector('#rep-preview').innerHTML = renderReportHTML(rep, opts);
      return { opts, rep };
    }

    refresh();

    backdrop.querySelectorAll('select, input').forEach(function (el) {
      el.addEventListener('change', refresh);
    });

    backdrop.querySelector('#rep-copy').addEventListener('click', function () {
      const state = refresh();
      const txt = renderReportText(state.rep, state.opts);
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(txt).then(function () { toast('Report copied to clipboard!'); });
      } else {
        toast('Clipboard unavailable.');
      }
    });

    backdrop.querySelector('#rep-csv').addEventListener('click', function () {
      const state = refresh();
      exportReportCSV(state.rep, state.opts);
    });

    backdrop.querySelector('#rep-print').addEventListener('click', function () {
      const state = refresh();
      printReportHTML(renderReportHTML(state.rep, state.opts));
    });

    backdrop.querySelector('#rep-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.querySelector('#rep-close-bottom').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  window.TurfReports = {
    openReportModal,
    buildReportData,
    renderReportText
  };
})();
