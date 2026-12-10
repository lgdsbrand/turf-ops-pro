(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const esc = layout.escapeHtml;

  const EVENT_COLORS = {
    seeding: '#16a34a',
    fertilizing: '#0284c7',
    mowing: '#d97706',
    aeration: '#0d9488',
    inspection: '#64748b'
  };

  const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'];
  const DAY_NAMES_FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  let selectedDate = store.todayISO(0);
  let calYear, calMonth;
  let viewMode = 'month';

  function parseISO(iso) {
    const p = iso.split('-').map(Number);
    return new Date(p[0], p[1] - 1, p[2]);
  }

  function toISO(dateObj) {
    const y = dateObj.getFullYear();
    const m = String(dateObj.getMonth() + 1).padStart(2, '0');
    const d = String(dateObj.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getFrequencyInterval(freqStr) {
    const f = String(freqStr || '').toLowerCase();
    if (!f || f.includes('one-time') || f.includes('as needed')) return null;
    if (f.includes('bi-weekly') || f.includes('biweekly')) return { days: 14, label: 'every 2 weeks' };
    if (f.includes('10 days')) return { days: 10, label: 'every 10 days' };
    if (f.includes('weekly')) return { days: 7, label: 'weekly' };
    if (f.includes('6-8 weeks')) return { days: 49, label: 'every 7 weeks' };
    if (f.includes('4-6 weeks')) return { days: 35, label: 'every 5 weeks' };
    if (f.includes('monthly')) return { months: 1, label: 'monthly' };
    if (f.includes('quarterly') || f.includes('seasonal')) return { months: 3, label: 'quarterly' };
    return null;
  }

  function advanceDateISO(iso, interval, step) {
    const dt = parseISO(iso);
    if (interval.days) dt.setDate(dt.getDate() + interval.days * step);
    else if (interval.months) dt.setMonth(dt.getMonth() + interval.months * step);
    return toISO(dt);
  }

  function resolveClientFrequency(prop, evType, sideMode) {
    if (!prop) return null;
    if (sideMode === 'lawn') return prop.lawnFreq ? { freq: prop.lawnFreq, side: 'Lawncare' } : null;
    if (sideMode === 'pest') return prop.pestFreq ? { freq: prop.pestFreq, side: 'Pest Apps' } : null;
    if (evType === 'mowing' && prop.lawnFreq) return { freq: prop.lawnFreq, side: 'Lawncare' };
    if (prop.pestFreq && prop.serviceType !== 'lawncare') return { freq: prop.pestFreq, side: 'Pest Apps' };
    if (prop.lawnFreq) return { freq: prop.lawnFreq, side: 'Lawncare' };
    return null;
  }

  function updateAutoPopulatePreview() {
    const chk = document.getElementById('ev-auto-populate');
    const optsBox = document.getElementById('ev-auto-options');
    const previewEl = document.getElementById('ev-auto-preview');
    if (!chk || !optsBox || !previewEl) return;
    optsBox.style.display = chk.checked ? 'grid' : 'none';

    const propId = document.getElementById('ev-property').value;
    const prop = store.getProperties().find(function (p) { return p.id === propId; });
    if (!prop) {
      previewEl.textContent = 'Select a client above to use their saved frequency.';
      return;
    }
    const sideMode = document.getElementById('ev-auto-side').value;
    const evType = document.getElementById('ev-type').value;
    const resolved = resolveClientFrequency(prop, evType, sideMode);
    if (!resolved) {
      previewEl.textContent = `${prop.name} has no saved recurring frequency yet.`;
      return;
    }
    const interval = getFrequencyInterval(resolved.freq);
    const count = Number(document.getElementById('ev-auto-count').value) || 8;
    if (!interval) {
      previewEl.textContent = `${resolved.side}: "${resolved.freq}" schedules a single visit.`;
      return;
    }
    const startDate = document.getElementById('ev-date').value || selectedDate;
    const endDate = advanceDateISO(startDate, interval, count - 1);
    previewEl.textContent = chk.checked
      ? `Will create ${count} ${resolved.side} visits (${resolved.freq}, ${interval.label}) from ${startDate} to ${endDate}.`
      : `Client ${resolved.side} frequency: ${resolved.freq} (check box to auto-populate ${count} visits).`;
  }

  function initMonth(dateStr) {
    const parts = dateStr.split('-').map(Number);
    calYear = parts[0];
    calMonth = parts[1] - 1;
  }

  function populateDropdowns() {
    const data = store.load();
    document.getElementById('ev-property').innerHTML =
      '<option value="">General / All Properties</option>' +
      data.properties.map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)}</option>`;
      }).join('');

    document.getElementById('ev-crew').innerHTML =
      data.crewMembers.map(function (c) {
        const sel = c === data.activeCrewMember ? 'selected' : '';
        return `<option value="${esc(c)}" ${sel}>${esc(c)}</option>`;
      }).join('');
  }

  function groupByDate(data) {
    const eventsByDate = {};
    (data.calendarEvents || []).forEach(function (ev) {
      if (!eventsByDate[ev.date]) eventsByDate[ev.date] = [];
      eventsByDate[ev.date].push(ev);
    });
    const todosByDate = {};
    (data.todos || []).forEach(function (t) {
      if (!todosByDate[t.date]) todosByDate[t.date] = [];
      todosByDate[t.date].push(t);
    });
    return { eventsByDate, todosByDate };
  }

  function renderMonthView(data, grouped) {
    document.getElementById('cal-month-label').textContent = `${MONTH_NAMES[calMonth]} ${calYear}`;

    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevDays = new Date(calYear, calMonth, 0).getDate();
    const today = store.todayISO(0);

    const dows = DAY_NAMES_FULL.map(function (d) {
      return `<div class="cal-dow">${d}</div>`;
    }).join('');

    const cells = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const prevDate = new Date(calYear, calMonth - 1, prevDays - i);
      const iso = toISO(prevDate);
      cells.push(`
        <div class="cal-day cal-day-full muted" data-date="${iso}">
          <div class="cal-day-top"><span class="cal-day-num">${prevDays - i}</span></div>
        </div>
      `);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const evs = grouped.eventsByDate[iso] || [];
      const todos = grouped.todosByDate[iso] || [];
      const openTodos = todos.filter(function (t) { return !t.done; }).length;
      const cls = ['cal-day', 'cal-day-full'];
      if (iso === today) cls.push('today');
      if (iso === selectedDate) cls.push('selected');

      const chips = evs.slice(0, 3).map(function (ev) {
        const color = EVENT_COLORS[ev.type] || '#64748b';
        const strike = ev.status === 'completed' ? 'text-decoration:line-through; opacity:0.6;' : '';
        return `<div class="cal-chip" style="background:${color}18; color:${color}; border-left:3px solid ${color}; ${strike}" title="${esc(ev.title)}">${esc(ev.title)}</div>`;
      }).join('');

      const todoChip = openTodos > 0
        ? `<div class="cal-chip" style="background:#ede9fe; color:#6d28d9; border-left:3px solid #7c3aed;">✓ ${openTodos} to-do${openTodos > 1 ? 's' : ''}</div>`
        : '';

      const extra = evs.length > 3
        ? `<div class="small muted" style="font-size:0.68rem;">+${evs.length - 3} more event(s)</div>`
        : '';

      cells.push(`
        <div class="${cls.join(' ')}" data-date="${iso}">
          <div class="cal-day-top">
            <span class="cal-day-num">${day}</span>
            ${iso === today ? '<span class="cal-today-pill">Today</span>' : ''}
          </div>
          ${chips}${todoChip}${extra}
        </div>
      `);
    }

    const trailing = (7 - ((startWeekday + daysInMonth) % 7)) % 7;
    for (let t = 1; t <= trailing; t++) {
      const nextDate = new Date(calYear, calMonth + 1, t);
      const iso = toISO(nextDate);
      cells.push(`
        <div class="cal-day cal-day-full muted" data-date="${iso}">
          <div class="cal-day-top"><span class="cal-day-num">${t}</span></div>
        </div>
      `);
    }

    document.getElementById('cal-grid').innerHTML = `<div class="cal-grid">${dows}${cells.join('')}</div>`;
  }

  function renderWeekView(data, grouped) {
    const sel = parseISO(selectedDate);
    const startOfWeek = new Date(sel);
    startOfWeek.setDate(sel.getDate() - sel.getDay());
    const endOfWeek = new Date(startOfWeek);
    endOfWeek.setDate(startOfWeek.getDate() + 6);

    document.getElementById('cal-month-label').textContent =
      `Week of ${MONTH_NAMES[startOfWeek.getMonth()].slice(0, 3)} ${startOfWeek.getDate()} – ${MONTH_NAMES[endOfWeek.getMonth()].slice(0, 3)} ${endOfWeek.getDate()}, ${endOfWeek.getFullYear()}`;

    const today = store.todayISO(0);
    const cols = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(startOfWeek);
      d.setDate(startOfWeek.getDate() + i);
      const iso = toISO(d);
      const evs = grouped.eventsByDate[iso] || [];
      const todos = grouped.todosByDate[iso] || [];

      const cls = ['cal-week-col'];
      if (iso === today) cls.push('today');
      if (iso === selectedDate) cls.push('selected');

      const evHtml = evs.map(function (ev) {
        const color = EVENT_COLORS[ev.type] || '#64748b';
        return `<div class="cal-chip" style="white-space:normal; background:${color}18; color:${color}; border-left:3px solid ${color}; ${ev.status === 'completed' ? 'text-decoration:line-through; opacity:0.6;' : ''}">${esc(ev.title)}</div>`;
      }).join('');

      const todoHtml = todos.map(function (t) {
        return `<div class="cal-chip" style="white-space:normal; background:#ede9fe; color:#6d28d9; border-left:3px solid #7c3aed; ${t.done ? 'text-decoration:line-through; opacity:0.55;' : ''}">☑ ${esc(t.title)}</div>`;
      }).join('');

      cols.push(`
        <div class="${cls.join(' ')}" data-date="${iso}">
          <div class="cal-day-top" style="border-bottom:1px solid var(--border); padding-bottom:0.35rem;">
            <strong>${DAY_NAMES_SHORT[d.getDay()]} ${MONTH_NAMES[d.getMonth()].slice(0, 3)} ${d.getDate()}</strong>
            ${iso === today ? '<span class="cal-today-pill">Today</span>' : ''}
          </div>
          ${evHtml}${todoHtml}
          ${!evs.length && !todos.length ? '<div class="small muted" style="margin-top:0.35rem;">Open day</div>' : ''}
        </div>
      `);
    }

    document.getElementById('cal-grid').innerHTML = `<div class="cal-grid cal-week-grid">${cols.join('')}</div>`;
  }

  function renderDayView(data, grouped) {
    const d = parseISO(selectedDate);
    document.getElementById('cal-month-label').textContent =
      `${DAY_NAMES_FULL[d.getDay()]}, ${MONTH_NAMES[d.getMonth()]} ${d.getDate()}, ${d.getFullYear()}`;

    const evs = grouped.eventsByDate[selectedDate] || [];
    const todos = grouped.todosByDate[selectedDate] || [];
    const propMap = {};
    data.properties.forEach(function (p) { propMap[p.id] = p.name; });

    document.getElementById('cal-grid').innerHTML = `
      <div class="grid grid-2">
        <div class="stack">
          <h3 class="card-title">Scheduled Jobs (${evs.length})</h3>
          ${evs.length ? evs.map(function (ev) { return renderEventCard(ev, propMap); }).join('') : '<div class="empty-state">No scheduled jobs for this day.</div>'}
        </div>
        <div class="stack">
          <h3 class="card-title">Daily To-Dos (${todos.length})</h3>
          ${todos.length ? todos.map(function (t) {
            return `<div class="todo-item ${t.done ? 'done' : ''}"><div class="todo-body"><div class="todo-title">${t.done ? '✓ ' : '○ '}${esc(t.title)}</div><div class="todo-meta"><span>Assigned: <strong>${esc(t.assignedTo || 'Anyone')}</strong></span></div></div></div>`;
          }).join('') : '<div class="empty-state">No daily to-do tasks on this day.</div>'}
        </div>
      </div>
    `;
  }

  function renderCalendar() {
    const data = store.load();
    const grouped = groupByDate(data);

    if (viewMode === 'month') renderMonthView(data, grouped);
    else if (viewMode === 'week') renderWeekView(data, grouped);
    else renderDayView(data, grouped);

    renderLists();
  }

  function renderEventCard(ev, propMap) {
    const color = EVENT_COLORS[ev.type] || '#64748b';
    const propName = ev.propertyId && propMap[ev.propertyId] ? propMap[ev.propertyId] : 'General';
    const done = ev.status === 'completed';

    return `
      <div class="todo-item ${done ? 'done' : ''}" style="border-left:4px solid ${color};">
        <div class="todo-body">
          <div class="todo-title">${esc(ev.title)}</div>
          <div class="todo-meta">
            <span><strong>${esc(ev.date)}</strong></span>
            <span class="badge">${esc(ev.type)}</span>
            <span>${esc(propName)}</span>
            <span>Crew: <strong>${esc(ev.assignedTo || 'Unassigned')}</strong></span>
          </div>
          ${ev.notes ? `<div class="small muted" style="margin-top:0.2rem;">${esc(ev.notes)}</div>` : ''}
        </div>
        <div class="row" style="gap:0.3rem;">
          <button type="button" class="btn btn-sm ev-toggle-btn" data-id="${esc(ev.id)}">${done ? 'Reopen' : 'Done'}</button>
          ${!done ? `<button type="button" class="btn btn-sm btn-soft ev-log-btn" data-id="${esc(ev.id)}" title="Complete &amp; Log to Records">Log</button>` : ''}
          <button type="button" class="btn btn-sm btn-danger ev-del-btn" data-id="${esc(ev.id)}">✕</button>
        </div>
      </div>
    `;
  }

  function renderLists() {
    const data = store.load();
    const propMap = {};
    data.properties.forEach(function (p) { propMap[p.id] = p.name; });

    const selObj = parseISO(selectedDate);
    document.getElementById('day-panel-title').textContent =
      `${DAY_NAMES_FULL[selObj.getDay()]}, ${MONTH_NAMES[selObj.getMonth()]} ${selObj.getDate()}, ${selObj.getFullYear()}`;

    const dayEvs = data.calendarEvents.filter(function (e) { return e.date === selectedDate; });
    document.getElementById('day-events-list').innerHTML = dayEvs.length
      ? dayEvs.map(function (ev) { return renderEventCard(ev, propMap); }).join('')
      : `<div class="empty-state">No events scheduled on ${esc(selectedDate)}.</div>`;

    const dayTodos = (data.todos || []).filter(function (t) { return t.date === selectedDate; });
    document.getElementById('day-todos-list').innerHTML = dayTodos.length
      ? dayTodos.map(function (t) {
        return `<div class="todo-item ${t.done ? 'done' : ''}"><div class="todo-body"><div class="todo-title">${t.done ? '✓ ' : '○ '}${esc(t.title)}</div><div class="todo-meta"><span>Assigned: <strong>${esc(t.assignedTo || 'Anyone')}</strong></span></div></div></div>`;
      }).join('')
      : `<div class="small muted">No daily to-do tasks for ${esc(selectedDate)}.</div>`;

    const today = store.todayISO(0);
    const upcoming = data.calendarEvents
      .filter(function (e) { return e.date >= today && e.status !== 'completed'; })
      .sort(function (a, b) { return a.date.localeCompare(b.date); })
      .slice(0, 8);
    document.getElementById('upcoming-events-list').innerHTML = upcoming.length
      ? upcoming.map(function (ev) { return renderEventCard(ev, propMap); }).join('')
      : '<div class="empty-state">No upcoming scheduled jobs.</div>';
  }

  function handleListAction(e) {
    const toggle = e.target.closest('.ev-toggle-btn');
    const logBtn = e.target.closest('.ev-log-btn');
    const del = e.target.closest('.ev-del-btn');

    if (toggle) {
      const id = toggle.dataset.id;
      store.update(function (d) {
        const ev = d.calendarEvents.find(function (x) { return x.id === id; });
        if (ev) ev.status = ev.status === 'completed' ? 'scheduled' : 'completed';
      });
      renderCalendar();
    } else if (logBtn) {
      const id = logBtn.dataset.id;
      const data = store.load();
      const ev = data.calendarEvents.find(function (x) { return x.id === id; });
      if (!ev) return;
      const prop = data.properties.find(function (p) { return p.id === ev.propertyId; });
      const typeMap = {
        seeding: 'Seeding',
        fertilizing: 'Fertilizing',
        mowing: 'Mowing',
        aeration: 'Aeration',
        inspection: 'Other'
      };
      store.addRecord({
        date: ev.date,
        propertyId: ev.propertyId || '',
        propertyName: prop ? prop.name : 'General',
        type: typeMap[ev.type] || 'Other',
        productName: ev.title,
        areaSqFt: prop ? prop.netSqFt : 0,
        rateText: ev.notes || '',
        totalAppliedText: '',
        cost: 0,
        crewMember: ev.assignedTo || data.activeCrewMember,
        notes: 'Logged from Calendar event'
      });
      store.updateCalendarEvent(id, { status: 'completed' });
      layout.toast('Event completed and logged to Records!');
      renderCalendar();
    } else if (del) {
      store.deleteCalendarEvent(del.dataset.id);
      renderCalendar();
    }
  }

  function stepNavigation(direction) {
    if (viewMode === 'month') {
      calMonth += direction;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      if (calMonth > 11) { calMonth = 0; calYear++; }
    } else {
      const d = parseISO(selectedDate);
      d.setDate(d.getDate() + (viewMode === 'week' ? 7 * direction : direction));
      selectedDate = toISO(d);
      document.getElementById('ev-date').value = selectedDate;
      initMonth(selectedDate);
    }
    renderCalendar();
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('calendar');
    populateDropdowns();
    initMonth(selectedDate);
    document.getElementById('ev-date').value = selectedDate;
    renderCalendar();

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      renderCalendar();
    });

    document.getElementById('cal-view-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-view]');
      if (!btn) return;
      viewMode = btn.dataset.view;
      document.querySelectorAll('#cal-view-tabs button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderCalendar();
    });

    document.getElementById('cal-prev').addEventListener('click', function () { stepNavigation(-1); });
    document.getElementById('cal-next').addEventListener('click', function () { stepNavigation(1); });
    document.getElementById('cal-today').addEventListener('click', function () {
      selectedDate = store.todayISO(0);
      document.getElementById('ev-date').value = selectedDate;
      initMonth(selectedDate);
      renderCalendar();
    });

    document.getElementById('cal-grid').addEventListener('click', function (e) {
      if (e.target.closest('.ev-toggle-btn, .ev-log-btn, .ev-del-btn')) {
        handleListAction(e);
        return;
      }
      const cell = e.target.closest('[data-date]');
      if (!cell) return;
      selectedDate = cell.dataset.date;
      initMonth(selectedDate);
      document.getElementById('ev-date').value = selectedDate;
      renderCalendar();
    });

    document.getElementById('cal-event-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const date = document.getElementById('ev-date').value || selectedDate;
      const type = document.getElementById('ev-type').value;
      const title = document.getElementById('ev-title').value.trim();
      const propertyId = document.getElementById('ev-property').value;
      const assignedTo = document.getElementById('ev-crew').value;
      const notes = document.getElementById('ev-notes').value.trim();
      const autoCheck = document.getElementById('ev-auto-populate') && document.getElementById('ev-auto-populate').checked;

      if (autoCheck && propertyId) {
        const prop = store.getProperties().find(function (p) { return p.id === propertyId; });
        const sideMode = document.getElementById('ev-auto-side').value;
        const resolved = resolveClientFrequency(prop, type, sideMode);
        const interval = resolved ? getFrequencyInterval(resolved.freq) : null;
        const count = interval ? (Number(document.getElementById('ev-auto-count').value) || 8) : 1;

        for (let i = 0; i < count; i++) {
          const visitDate = interval ? advanceDateISO(date, interval, i) : date;
          store.addCalendarEvent({
            date: visitDate,
            type: type,
            title: title,
            propertyId: propertyId,
            assignedTo: assignedTo,
            notes: notes ? `${notes} (${resolved ? resolved.freq : ''})` : (resolved ? `Auto-scheduled (${resolved.freq})` : '')
          });
        }
        layout.toast(`Auto-populated ${count} visit${count > 1 ? 's' : ''} on calendar!`);
      } else {
        store.addCalendarEvent({
          date: date,
          type: type,
          title: title,
          propertyId: propertyId,
          assignedTo: assignedTo,
          notes: notes
        });
        layout.toast('Scheduled on calendar!');
      }

      selectedDate = date;
      initMonth(date);
      document.getElementById('ev-title').value = '';
      document.getElementById('ev-notes').value = '';
      renderCalendar();
    });

    ['ev-auto-populate', 'ev-auto-side', 'ev-auto-count', 'ev-property', 'ev-type', 'ev-date'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('change', updateAutoPopulatePreview);
    });
    updateAutoPopulatePreview();

    document.getElementById('day-events-list').addEventListener('click', handleListAction);
    document.getElementById('upcoming-events-list').addEventListener('click', handleListAction);
  });
})();
