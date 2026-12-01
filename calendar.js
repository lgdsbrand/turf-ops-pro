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

  let selectedDate = store.todayISO(0);
  let calYear, calMonth;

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

  function renderCalendar() {
    const data = store.load();
    const monthNames = ['January', 'February', 'March', 'April', 'May', 'June',
      'July', 'August', 'September', 'October', 'November', 'December'];
    document.getElementById('cal-month-label').textContent = `${monthNames[calMonth]} ${calYear}`;

    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const prevDays = new Date(calYear, calMonth, 0).getDate();
    const today = store.todayISO(0);

    const byDate = {};
    data.calendarEvents.forEach(function (ev) {
      if (!byDate[ev.date]) byDate[ev.date] = [];
      byDate[ev.date].push(ev);
    });

    const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map(function (d) { return `<div class="cal-dow">${d}</div>`; }).join('');

    const cells = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      cells.push(`<div class="cal-day muted" style="min-height:84px;"><span class="cal-day-num">${prevDays - i}</span></div>`);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const evs = byDate[iso] || [];
      const cls = ['cal-day'];
      if (iso === today) cls.push('today');
      if (iso === selectedDate) cls.push('selected');

      const badges = evs.slice(0, 3).map(function (ev) {
        const color = EVENT_COLORS[ev.type] || '#64748b';
        return `<div style="font-size:0.68rem; line-height:1.2; padding:2px 4px; border-radius:4px; background:${color}18; color:${color}; border-left:2px solid ${color}; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; ${ev.status === 'completed' ? 'text-decoration:line-through; opacity:0.6;' : ''}">${esc(ev.title)}</div>`;
      }).join('');
      const extra = evs.length > 3 ? `<div class="small muted" style="font-size:0.65rem;">+${evs.length - 3} more</div>` : '';

      cells.push(`
        <div class="${cls.join(' ')}" data-date="${iso}" style="min-height:84px; justify-content:flex-start; gap:0.25rem;">
          <span class="cal-day-num">${day}</span>
          ${badges}${extra}
        </div>
      `);
    }

    const trailing = (7 - ((startWeekday + daysInMonth) % 7)) % 7;
    for (let t = 1; t <= trailing; t++) {
      cells.push(`<div class="cal-day muted" style="min-height:84px;"><span class="cal-day-num">${t}</span></div>`);
    }

    document.getElementById('cal-grid').innerHTML = dows + cells.join('');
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

    document.getElementById('day-panel-title').textContent = `Events for ${selectedDate}`;
    const dayEvs = data.calendarEvents.filter(function (e) { return e.date === selectedDate; });
    document.getElementById('day-events-list').innerHTML = dayEvs.length
      ? dayEvs.map(function (ev) { return renderEventCard(ev, propMap); }).join('')
      : `<div class="empty-state">No events scheduled on ${esc(selectedDate)}.</div>`;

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

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('calendar');
    populateDropdowns();
    initMonth(selectedDate);
    document.getElementById('ev-date').value = selectedDate;
    renderCalendar();

    document.getElementById('cal-prev').addEventListener('click', function () {
      calMonth--;
      if (calMonth < 0) { calMonth = 11; calYear--; }
      renderCalendar();
    });
    document.getElementById('cal-next').addEventListener('click', function () {
      calMonth++;
      if (calMonth > 11) { calMonth = 0; calYear++; }
      renderCalendar();
    });
    document.getElementById('cal-today').addEventListener('click', function () {
      selectedDate = store.todayISO(0);
      document.getElementById('ev-date').value = selectedDate;
      initMonth(selectedDate);
      renderCalendar();
    });

    document.getElementById('cal-grid').addEventListener('click', function (e) {
      const cell = e.target.closest('.cal-day[data-date]');
      if (!cell) return;
      selectedDate = cell.dataset.date;
      document.getElementById('ev-date').value = selectedDate;
      renderCalendar();
    });

    document.getElementById('cal-event-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const date = document.getElementById('ev-date').value || selectedDate;
      store.addCalendarEvent({
        date: date,
        type: document.getElementById('ev-type').value,
        title: document.getElementById('ev-title').value.trim(),
        propertyId: document.getElementById('ev-property').value,
        assignedTo: document.getElementById('ev-crew').value,
        notes: document.getElementById('ev-notes').value.trim()
      });
      selectedDate = date;
      initMonth(date);
      document.getElementById('ev-title').value = '';
      document.getElementById('ev-notes').value = '';
      layout.toast('Scheduled on calendar!');
      renderCalendar();
    });

    document.getElementById('day-events-list').addEventListener('click', handleListAction);
    document.getElementById('upcoming-events-list').addEventListener('click', handleListAction);
  });
})();
