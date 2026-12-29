(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const units = window.TurfUnits;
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
  let todoFilter = 'all';

  function initCalendarMonth(dateStr) {
    const parts = dateStr.split('-').map(Number);
    calYear = parts[0];
    calMonth = parts[1] - 1;
  }

  function populateDropdowns() {
    const data = store.load();
    const propOpts = ['<option value="">General / All Properties</option>']
      .concat(data.properties.map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)}</option>`;
      })).join('');
    document.getElementById('todo-property').innerHTML = propOpts;
    document.getElementById('qe-property').innerHTML = propOpts;

    const crewOpts = ['<option value="Anyone">Anyone</option>']
      .concat(data.crewMembers.map(function (c) {
        const sel = c === data.activeCrewMember ? 'selected' : '';
        return `<option value="${esc(c)}" ${sel}>${esc(c)}</option>`;
      })).join('');
    document.getElementById('todo-assignee').innerHTML = crewOpts;
  }

  function renderCompanyBanner() {
    const el = document.getElementById('home-company-banner');
    if (!el) return;
    const data = store.load();
    const cp = data.companyProfile || {};
    const b = cp.budgets || {};
    const totalBudget = (Number(b.fertilizer) || 0) + (Number(b.seed) || 0) + (Number(b.chemical) || 0) + (Number(b.labor) || 0) + (Number(b.equipment) || 0);
    const propCount = (data.properties || []).length;

    if (!cp.completed) {
      el.innerHTML = `
        <div class="card" style="border-left:4px solid var(--primary); padding:0.9rem 1.1rem; display:flex; align-items:center; justify-content:space-between; gap:1rem; flex-wrap:wrap;">
          <div>
            <div style="font-weight:700;">🏢 Complete Your Owner Company Profile</div>
            <div class="small muted">Set your staff count, budget lines (fertilizer, seed, chemical, labor, equipment), profit goal, and business location. Active properties (${propCount}) are tracked automatically.</div>
          </div>
          <button type="button" class="btn btn-primary btn-sm" id="banner-open-profile">Complete Company Profile</button>
        </div>
      `;
      const btn = document.getElementById('banner-open-profile');
      if (btn) btn.addEventListener('click', function () {
        if (layout.openCompanyProfileModal) layout.openCompanyProfileModal();
      });
      return;
    }

    el.innerHTML = `
      <div class="card" style="padding:0.75rem 1.1rem; display:flex; align-items:center; justify-content:space-between; gap:1rem; flex-wrap:wrap;">
        <div class="row" style="gap:1rem; flex-wrap:wrap;">
          <strong>🏢 ${esc(cp.companyName || 'My Turf Company')}</strong>
          <span class="badge badge-blue">📍 ${esc(cp.location || 'Location not set')}</span>
          <span class="badge">👥 Staff: ${esc(String(cp.staffCount || 1))}</span>
          <span class="badge badge-green">🏡 Properties: ${propCount}</span>
          <span class="badge badge-amber">💰 Annual Budget: ${units.money(totalBudget)}</span>
          <span class="badge badge-green">🎯 Profit Goal: ${units.money(cp.profitGoal || 0)}</span>
        </div>
        <button type="button" class="btn btn-sm btn-soft" id="banner-edit-profile">Edit Company Profile</button>
      </div>
    `;
    const editBtn = document.getElementById('banner-edit-profile');
    if (editBtn) editBtn.addEventListener('click', function () {
      if (layout.openCompanyProfileModal) layout.openCompanyProfileModal();
    });
  }

  function renderKPIs() {
    const data = store.load();
    const today = store.todayISO(0);
    const todayTodos = data.todos.filter(function (t) { return t.date === today; });
    const doneCount = todayTodos.filter(function (t) { return t.done; }).length;
    const todayEvents = data.calendarEvents.filter(function (e) { return e.date === today; });
    const totalNetSqFt = data.properties.reduce(function (sum, p) { return sum + (Number(p.netSqFt) || 0); }, 0);
    const lowStock = data.inventory.filter(function (i) {
      return Number(i.quantity) <= Number(i.lowStockThreshold || 0);
    }).length;
    const overdueCount = data.todos.filter(function (t) {
      if (t.done) return false;
      const target = t.dueDate || t.date;
      return target && target < today;
    }).length;

    document.getElementById('home-kpis').innerHTML = `
      <div class="kpi ${overdueCount > 0 ? 'kpi-alert' : ''}">
        <div class="kpi-label">${overdueCount > 0 ? 'Overdue Tasks' : "Today's To-Dos"}</div>
        <div class="kpi-value" style="color:${overdueCount > 0 ? 'var(--danger)' : 'var(--text)'};">${overdueCount > 0 ? overdueCount : `${doneCount} / ${todayTodos.length}`}</div>
        <div class="kpi-note">${overdueCount > 0 ? `${doneCount}/${todayTodos.length} done today` : `${todayTodos.length - doneCount} remaining for ${esc(today)}`}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Scheduled Today</div>
        <div class="kpi-value">${todayEvents.length}</div>
        <div class="kpi-note">${data.calendarEvents.filter(function (e) { return e.status === 'scheduled'; }).length} total upcoming events</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Managed Turf</div>
        <div class="kpi-value">${units.fmt(totalNetSqFt, 0)} sq ft</div>
        <div class="kpi-note">${data.properties.length} properties (${units.fmt(units.fromSqFt(totalNetSqFt, 'acre'), 2)} acres)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Inventory Alerts</div>
        <div class="kpi-value" style="color:${lowStock > 0 ? 'var(--warn)' : 'var(--primary)'};">${lowStock}</div>
        <div class="kpi-note">${data.inventory.length} products tracked in stock</div>
      </div>
    `;
  }

  function renderTodos() {
    const data = store.load();
    const activeCrew = data.activeCrewMember || 'Tyler';
    const propMap = {};
    data.properties.forEach(function (p) { propMap[p.id] = p.name; });

    const today = store.todayISO(0);
    const dayTodos = todoFilter === 'overdue'
      ? data.todos.filter(function (t) {
          if (t.done) return false;
          const targetDate = t.dueDate || t.date;
          return targetDate && targetDate < today;
        })
      : data.todos.filter(function (t) { return t.date === selectedDate || t.dueDate === selectedDate; });

    const filtered = dayTodos.filter(function (t) {
      if (todoFilter === 'open') return !t.done;
      if (todoFilter === 'done') return t.done;
      if (todoFilter === 'mine') return t.assignedTo === activeCrew || t.assignedTo === 'Anyone';
      return true;
    });

    const overdueCount = data.todos.filter(function (t) {
      if (t.done) return false;
      const targetDate = t.dueDate || t.date;
      return targetDate && targetDate < today;
    }).length;
    document.getElementById('todo-count-label').textContent =
      todoFilter === 'overdue'
        ? `${filtered.length} overdue tasks`
        : `${dayTodos.filter(function (t) { return t.done; }).length} of ${dayTodos.length} completed` + (overdueCount ? ` • ${overdueCount} overdue` : '');

    const listEl = document.getElementById('todo-list');
    if (!filtered.length) {
      listEl.innerHTML = todoFilter === 'overdue'
        ? '<div class="empty-state">No overdue tasks. Everything is caught up!</div>'
        : `<div class="empty-state">No tasks matching this filter for <strong>${esc(selectedDate)}</strong>. Add a task above!</div>`;
      return;
    }

    listEl.innerHTML = filtered.map(function (t) {
      const priorityBadge = t.priority === 'high'
        ? '<span class="badge badge-red">High</span>'
        : (t.priority === 'low' ? '<span class="badge">Low</span>' : '');
      const propBadge = t.propertyId && propMap[t.propertyId]
        ? `<span class="badge badge-green">${esc(propMap[t.propertyId])}</span>` : '';
      let dueBadge = '';
      if (t.dueDate) {
        if (!t.done && t.dueDate < today) {
          dueBadge = `<span class="badge badge-red">Overdue (Due ${esc(t.dueDate)})</span>`;
        } else if (!t.done && t.dueDate === today) {
          dueBadge = `<span class="badge badge-amber">Due Today</span>`;
        } else {
          dueBadge = `<span class="badge">Due ${esc(t.dueDate)}</span>`;
        }
      } else if (!t.done && t.date && t.date < today) {
        dueBadge = `<span class="badge badge-amber">From ${esc(t.date)}</span>`;
      }
      const doneMeta = t.done && t.completedBy
        ? `<span class="badge badge-blue">✓ ${esc(t.completedBy)} (${esc(t.completedAt || '')})</span>` : '';
      const noteLine = t.notes
        ? `<div class="small muted" style="margin-top:0.25rem;">📝 ${esc(t.notes)}</div>` : '';

      return `
        <div class="todo-item ${t.done ? 'done' : ''}" data-id="${esc(t.id)}">
          <input type="checkbox" class="todo-check" ${t.done ? 'checked' : ''} aria-label="Toggle task" />
          <div class="todo-body">
            <div class="todo-title">${esc(t.title)}</div>
            ${noteLine}
            <div class="todo-meta">
              <span>Assigned: <strong>${esc(t.assignedTo || 'Anyone')}</strong></span>
              ${priorityBadge}
              ${dueBadge}
              ${propBadge}
              ${doneMeta}
            </div>
          </div>
          <div class="row" style="gap:0.3rem;">
            <button type="button" class="btn btn-sm todo-note-btn" title="Add/edit daily note">Note</button>
            <button type="button" class="btn btn-sm btn-danger todo-del-btn" title="Delete task">✕</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderUpdates() {
    const data = store.load();
    document.getElementById('updates-date-label').textContent = selectedDate;
    const updates = (data.dailyUpdates || []).filter(function (u) { return u.date === selectedDate; });
    const el = document.getElementById('updates-list');
    if (!updates.length) {
      el.innerHTML = `<div class="empty-state">No shift updates posted for ${esc(selectedDate)} yet.</div>`;
      return;
    }
    el.innerHTML = updates.map(function (u) {
      return `
        <div class="todo-item" style="justify-content:space-between;">
          <div>
            <div class="small"><strong>${esc(u.author)}</strong> <span class="muted">• ${esc(u.createdAt || '')}</span></div>
            <div style="margin-top:0.15rem;">${esc(u.note)}</div>
          </div>
          <button type="button" class="btn btn-sm btn-danger upd-del-btn" data-id="${esc(u.id)}">✕</button>
        </div>
      `;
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
    const prevMonthDays = new Date(calYear, calMonth, 0).getDate();
    const today = store.todayISO(0);

    const eventsByDate = {};
    data.calendarEvents.forEach(function (ev) {
      if (!eventsByDate[ev.date]) eventsByDate[ev.date] = [];
      eventsByDate[ev.date].push(ev);
    });
    const openTodosByDate = {};
    data.todos.forEach(function (t) {
      if (!t.done) openTodosByDate[t.date] = (openTodosByDate[t.date] || 0) + 1;
    });

    const dows = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      .map(function (d) { return `<div class="cal-dow">${d}</div>`; }).join('');

    const cells = [];
    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = prevMonthDays - i;
      cells.push(`<div class="cal-day muted"><span class="cal-day-num">${d}</span></div>`);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const iso = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const evs = eventsByDate[iso] || [];
      const openTodos = openTodosByDate[iso] || 0;
      const dots = evs.slice(0, 4).map(function (e) {
        return `<span class="cal-dot" style="background:${EVENT_COLORS[e.type] || '#64748b'};" title="${esc(e.title)}"></span>`;
      });
      if (openTodos > 0) {
        dots.push(`<span class="cal-dot" style="background:#7c3aed;" title="${openTodos} open to-do(s)"></span>`);
      }
      const cls = ['cal-day'];
      if (iso === today) cls.push('today');
      if (iso === selectedDate) cls.push('selected');

      cells.push(`
        <div class="${cls.join(' ')}" data-date="${iso}">
          <div class="cal-day-top">
            <span class="cal-day-num">${day}</span>
            ${iso === today ? '<span class="cal-today-pill">Today</span>' : ''}
          </div>
          <div class="cal-dots">${dots.join('')}</div>
        </div>
      `);
    }

    const totalCells = startWeekday + daysInMonth;
    const trailing = (7 - (totalCells % 7)) % 7;
    for (let t = 1; t <= trailing; t++) {
      cells.push(`<div class="cal-day muted"><span class="cal-day-num">${t}</span></div>`);
    }

    document.getElementById('cal-grid').innerHTML = dows + cells.join('');
    renderSelectedDayEvents();
  }

  function renderSelectedDayEvents() {
    const data = store.load();
    const today = store.todayISO(0);
    const dParts = selectedDate.split('-').map(Number);
    const dObj = new Date(dParts[0], dParts[1] - 1, dParts[2]);
    const dayLabel = dObj.toLocaleDateString(undefined, { weekday: 'long', month: 'short', day: 'numeric', year: 'numeric' });
    document.getElementById('selected-day-title').textContent =
      selectedDate === today ? `Schedule for Today — ${dayLabel}` : `Schedule for ${dayLabel}`;

    const propMap = {};
    data.properties.forEach(function (p) { propMap[p.id] = p.name; });

    const evs = data.calendarEvents.filter(function (e) { return e.date === selectedDate; });
    const container = document.getElementById('selected-day-events');

    if (!evs.length) {
      container.innerHTML = `<div class="empty-state">No calendar events scheduled for ${esc(selectedDate)}. Click "+ Quick Event" to add one.</div>`;
      return;
    }

    container.innerHTML = evs.map(function (ev) {
      const color = EVENT_COLORS[ev.type] || '#64748b';
      const propName = ev.propertyId && propMap[ev.propertyId] ? propMap[ev.propertyId] : 'General';
      const done = ev.status === 'completed';
      return `
        <div class="todo-item ${done ? 'done' : ''}" style="border-left:4px solid ${color};">
          <div class="todo-body">
            <div class="todo-title">${esc(ev.title)}</div>
            <div class="todo-meta">
              <span class="badge">${esc(ev.type)}</span>
              <span>${esc(propName)}</span>
              <span>Crew: <strong>${esc(ev.assignedTo || 'Unassigned')}</strong></span>
            </div>
            ${ev.notes ? `<div class="small muted" style="margin-top:0.2rem;">${esc(ev.notes)}</div>` : ''}
          </div>
          <div class="row" style="gap:0.3rem;">
            <button type="button" class="btn btn-sm ev-toggle-btn" data-id="${esc(ev.id)}">${done ? 'Reopen' : 'Done'}</button>
            <button type="button" class="btn btn-sm btn-danger ev-del-btn" data-id="${esc(ev.id)}">✕</button>
          </div>
        </div>
      `;
    }).join('');
  }

  function renderAll() {
    renderCompanyBanner();
    renderKPIs();
    renderTodos();
    renderUpdates();
    renderCalendar();
  }

  function formatNowTime() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('home', function () {
      populateDropdowns();
      renderTodos();
    });

    initCalendarMonth(selectedDate);
    document.getElementById('todo-date').value = selectedDate;
    populateDropdowns();
    renderAll();

    const reportBtn = document.getElementById('home-report-btn');
    if (reportBtn) {
      reportBtn.addEventListener('click', function () {
        if (window.TurfReports) window.TurfReports.openReportModal({ preset: 'daily' });
      });
    }

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      renderAll();
    });

    document.getElementById('todo-date').addEventListener('change', function (e) {
      if (e.target.value) {
        selectedDate = e.target.value;
        initCalendarMonth(selectedDate);
        renderAll();
      }
    });

    document.getElementById('todo-today-btn').addEventListener('click', function () {
      selectedDate = store.todayISO(0);
      document.getElementById('todo-date').value = selectedDate;
      initCalendarMonth(selectedDate);
      renderAll();
    });

    document.getElementById('todo-carryover-btn').addEventListener('click', function () {
      const dt = new Date(selectedDate + 'T12:00:00');
      dt.setDate(dt.getDate() - 1);
      const prevISO = dt.toISOString().slice(0, 10);
      let moved = 0;
      store.update(function (d) {
        const existingTitles = new Set(
          d.todos.filter(function (t) { return t.date === selectedDate; }).map(function (t) { return t.title; })
        );
        d.todos.forEach(function (t) {
          if (t.date === prevISO && !t.done && !existingTitles.has(t.title)) {
            d.todos.unshift({
              id: store.uid('todo'),
              date: selectedDate,
              title: t.title,
              propertyId: t.propertyId,
              priority: t.priority,
              assignedTo: t.assignedTo,
              done: false,
              completedBy: '',
              completedAt: '',
              notes: t.notes ? `(Carried over) ${t.notes}` : 'Carried over from ' + prevISO,
              createdBy: d.activeCrewMember,
              createdAt: store.todayISO(0)
            });
            moved++;
          }
        });
      });
      layout.toast(moved ? `Carried over ${moved} unfinished task(s) from ${prevISO}.` : `No unfinished tasks from ${prevISO} to carry over.`);
      renderAll();
    });

    document.getElementById('todo-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const titleInput = document.getElementById('todo-title');
      const title = titleInput.value.trim();
      if (!title) return;
      const dueDate = document.getElementById('todo-due') ? document.getElementById('todo-due').value : '';
      store.update(function (d) {
        d.todos.unshift({
          id: store.uid('todo'),
          date: selectedDate,
          dueDate: dueDate || '',
          title: title,
          propertyId: document.getElementById('todo-property').value,
          priority: document.getElementById('todo-priority').value,
          assignedTo: document.getElementById('todo-assignee').value,
          done: false,
          completedBy: '',
          completedAt: '',
          notes: '',
          createdBy: d.activeCrewMember || 'Tyler',
          createdAt: store.todayISO(0)
        });
      });
      if (document.getElementById('todo-due')) document.getElementById('todo-due').value = '';
      titleInput.value = '';
      layout.toast('Task added to daily list.');
      renderAll();
    });

    document.getElementById('todo-filters').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-filter]');
      if (!btn) return;
      todoFilter = btn.dataset.filter;
      document.querySelectorAll('#todo-filters button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderTodos();
    });

    document.getElementById('todo-list').addEventListener('click', function (e) {
      const itemEl = e.target.closest('.todo-item');
      if (!itemEl) return;
      const id = itemEl.dataset.id;

      if (e.target.classList.contains('todo-check')) {
        store.update(function (d) {
          const t = d.todos.find(function (x) { return x.id === id; });
          if (t) {
            t.done = !t.done;
            t.completedBy = t.done ? (d.activeCrewMember || 'Tyler') : '';
            t.completedAt = t.done ? formatNowTime() : '';
          }
        });
        renderAll();
      } else if (e.target.classList.contains('todo-note-btn')) {
        const data = store.load();
        const t = data.todos.find(function (x) { return x.id === id; });
        const next = prompt('Update task note:', t ? (t.notes || '') : '');
        if (next !== null) {
          store.update(function (d) {
            const item = d.todos.find(function (x) { return x.id === id; });
            if (item) item.notes = next.trim();
          });
          renderTodos();
        }
      } else if (e.target.classList.contains('todo-del-btn')) {
        store.update(function (d) {
          d.todos = d.todos.filter(function (x) { return x.id !== id; });
        });
        renderAll();
      }
    });

    document.getElementById('update-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const input = document.getElementById('update-note');
      const note = input.value.trim();
      if (!note) return;
      store.update(function (d) {
        if (!d.dailyUpdates) d.dailyUpdates = [];
        d.dailyUpdates.unshift({
          id: store.uid('upd'),
          date: selectedDate,
          author: d.activeCrewMember || 'Tyler',
          note: note,
          createdAt: formatNowTime()
        });
      });
      input.value = '';
      layout.toast('Daily shift update posted.');
      renderUpdates();
    });

    document.getElementById('updates-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.upd-del-btn');
      if (!btn) return;
      const id = btn.dataset.id;
      store.update(function (d) {
        d.dailyUpdates = (d.dailyUpdates || []).filter(function (u) { return u.id !== id; });
      });
      renderUpdates();
    });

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
      document.getElementById('todo-date').value = selectedDate;
      initCalendarMonth(selectedDate);
      renderAll();
    });

    document.getElementById('cal-grid').addEventListener('click', function (e) {
      const cell = e.target.closest('.cal-day[data-date]');
      if (!cell) return;
      selectedDate = cell.dataset.date;
      document.getElementById('todo-date').value = selectedDate;
      renderAll();
    });

    document.getElementById('toggle-quick-event').addEventListener('click', function () {
      const f = document.getElementById('quick-event-form');
      f.style.display = f.style.display === 'none' ? 'flex' : 'none';
    });

    document.getElementById('quick-event-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const title = document.getElementById('qe-title').value.trim();
      if (!title) return;
      store.addCalendarEvent({
        date: selectedDate,
        title: title,
        type: document.getElementById('qe-type').value,
        propertyId: document.getElementById('qe-property').value,
        notes: ''
      });
      document.getElementById('qe-title').value = '';
      document.getElementById('quick-event-form').style.display = 'none';
      layout.toast('Event added to calendar.');
      renderAll();
    });

    document.getElementById('selected-day-events').addEventListener('click', function (e) {
      const toggle = e.target.closest('.ev-toggle-btn');
      const del = e.target.closest('.ev-del-btn');
      if (toggle) {
        const id = toggle.dataset.id;
        store.update(function (d) {
          const ev = d.calendarEvents.find(function (x) { return x.id === id; });
          if (ev) ev.status = ev.status === 'completed' ? 'scheduled' : 'completed';
        });
        renderAll();
      } else if (del) {
        store.deleteCalendarEvent(del.dataset.id);
        renderAll();
      }
    });
  });
})();
