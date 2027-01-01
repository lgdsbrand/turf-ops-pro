(function () {
  'use strict';

  const store = window.TurfStore;
  const u = window.TurfUnits;

  const TAB_TITLES = {
    dashboard: '📊 Dashboard',
    inventory: '📦 Inventory',
    catalog: '📚 Catalog',
    'new-order': '🛒 New Order',
    orders: '🚚 Orders',
    purchasing: '📥 Purchasing',
    customers: '👥 Clients & Reps',
    reports: '📊 Reports'
  };

  let activeSubTab = 'dashboard';
  let draftOrderLines = [];
  let draftPOLines = [];
  let selectedCatalogIds = new Set();
  let tempSpImgData = '';
  let tempCatImgData = '';

  function isOwnerUser() {
    if (window.__TURF_IS_OWNER__) return true;
    try {
      const cached = JSON.parse(window.sessionStorage.getItem('turfops_whop_verified_v1') || 'null');
      if (cached && cached.membership && (cached.membership.status === 'owner' || cached.membership.isAdmin)) return true;
    } catch (e) {}
    return false;
  }

  function renderImgPreview(boxId, src) {
    const box = document.getElementById(boxId);
    if (!box) return;
    if (src) {
      box.innerHTML = `<img src="${esc(src)}" alt="Preview" />`;
    } else {
      box.innerHTML = '<span class="muted small">No img</span>';
    }
  }

  function compressImageFile(file, callback) {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = function () {
      const img = new Image();
      img.onload = function () {
        try {
          const maxDim = 420;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w >= h) { h = Math.round((h * maxDim) / w); w = maxDim; }
            else { w = Math.round((w * maxDim) / h); h = maxDim; }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, w, h);
          callback(canvas.toDataURL('image/jpeg', 0.72));
        } catch (err) {
          callback(String(reader.result || ''));
        }
      };
      img.onerror = function () {
        toast('Could not read that image file.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  }

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function toast(message) {
    let el = document.getElementById('turf-toast');
    if (!el) {
      el = document.createElement('div');
      el.id = 'turf-toast';
      el.className = 'toast';
      document.body.appendChild(el);
    }
    el.textContent = message;
    el.classList.add('show');
    clearTimeout(el._timer);
    el._timer = setTimeout(function () { el.classList.remove('show'); }, 2600);
  }

  function applyLgdsMode(mode) {
    const m = mode === 'light' ? 'light' : 'dark';
    document.documentElement.setAttribute('data-lgds-mode', m);
    try { window.localStorage.setItem('lgds_mode_v1', m); } catch (e) {}
  }

  try {
    applyLgdsMode(window.localStorage.getItem('lgds_mode_v1') || 'dark');
  } catch (e) {}

  function ensureSupplyStructure(d) {
    if (!d.supply || typeof d.supply !== 'object') d.supply = {};
    const s = d.supply;
    if (!Array.isArray(s.locations) || !s.locations.length) {
      s.locations = [{ id: 'loc_main', name: 'Main Warehouse', address: '' }];
    }
    if (!Array.isArray(s.products)) s.products = [];
    if (!Array.isArray(s.catalog)) s.catalog = [];
    if (!Array.isArray(s.customers)) s.customers = [];
    if (!Array.isArray(s.salesmen)) s.salesmen = [];
    if (!Array.isArray(s.orders)) s.orders = [];
    if (!Array.isArray(s.purchases)) s.purchases = [];
    if (!Array.isArray(s.auditLogs)) s.auditLogs = [];
    return s;
  }

  function getSupply() {
    return ensureSupplyStructure(store.load());
  }

  function updateSupply(fn) {
    store.update(function (d) {
      const s = ensureSupplyStructure(d);
      fn(s, d);
    });
  }

  function logAudit(s, d, action, targetName, details, delta) {
    s.auditLogs.unshift({
      id: store.uid('aud'),
      timestamp: new Date().toLocaleString(),
      date: store.todayISO(0),
      user: d.activeCrewMember || 'Owner',
      action: action,
      target: targetName,
      details: details || '',
      delta: delta != null ? delta : ''
    });
    if (s.auditLogs.length > 400) s.auditLogs = s.auditLogs.slice(0, 400);
  }

  function getOnHandForLocation(prod, locFilter) {
    const map = prod.stockByLocation || {};
    if (locFilter && locFilter !== 'all') {
      return Number(map[locFilter]) || 0;
    }
    return Object.keys(map).reduce(function (sum, k) { return sum + (Number(map[k]) || 0); }, 0);
  }

  function getSoldForProduct(prodId, orders, locFilter) {
    return (orders || []).reduce(function (sum, ord) {
      if (ord.status === 'cancelled') return sum;
      if (locFilter && locFilter !== 'all' && ord.locationId !== locFilter) return sum;
      const lineSum = (ord.lines || []).reduce(function (ls, ln) {
        return ln.productId === prodId ? ls + (Number(ln.qtyOrdered) || 0) : ls;
      }, 0);
      return sum + lineSum;
    }, 0);
  }

  function calcOrderMetrics(ord) {
    const lines = ord.lines || [];
    const rawSubtotal = lines.reduce(function (s, l) { return s + (Number(l.qtyOrdered) || 0) * (Number(l.unitPrice) || 0); }, 0);
    const discPct = Math.max(0, Math.min(95, Number(ord.discountPct) || 0));
    const discountAmt = rawSubtotal * (discPct / 100);
    const deliveryFee = Math.max(0, Number(ord.deliveryFee) || 0);
    const revenue = Math.max(0, rawSubtotal - discountAmt + deliveryFee);
    const cogs = lines.reduce(function (s, l) { return s + (Number(l.qtyOrdered) || 0) * (Number(l.unitCost) || 0); }, 0);
    const profit = revenue - cogs;
    const marginPct = revenue > 0 ? (profit / revenue) * 100 : 0;
    return { rawSubtotal, discountAmt, deliveryFee, revenue, cogs, profit, marginPct };
  }

  /* ============================================================================
     WORKFLOW: Order -> Immediately deduct inventory from Store -> Current Orders
               -> Salesman Analytics & Profit Reports
     ============================================================================ */
  function reconcileOrderInventory(s, d, order, isCancelled) {
    // 1. Restore any previously deducted lines cleanly (supports editing/cancelling without drift)
    if (Array.isArray(order.deductedLines) && order.deductedLines.length) {
      order.deductedLines.forEach(function (dl) {
        const prod = s.products.find(function (p) { return p.id === dl.productId; });
        if (!prod) return;
        if (!prod.stockByLocation) prod.stockByLocation = {};
        prod.stockByLocation[dl.locationId] = (Number(prod.stockByLocation[dl.locationId]) || 0) + (Number(dl.qty) || 0);
      });
      if (isCancelled) {
        logAudit(s, d, 'Order Cancelled', order.orderNumber, 'Restored stock to store inventory');
      }
      order.deductedLines = [];
      order.stockDeducted = false;
    }

    // 2. If order is active (not cancelled), immediately deduct ordered quantities from Store inventory
    if (!isCancelled) {
      const locId = order.locationId || (s.locations[0] && s.locations[0].id) || 'loc_main';
      const newDeducted = [];
      (order.lines || []).forEach(function (ln) {
        const prod = s.products.find(function (p) { return p.id === ln.productId; });
        if (!prod) return;
        if (!prod.stockByLocation) prod.stockByLocation = {};
        const qtyToRemove = Number(ln.qtyOrdered) || 0;
        if (qtyToRemove <= 0) return;
        prod.stockByLocation[locId] = Math.max(0, (Number(prod.stockByLocation[locId]) || 0) - qtyToRemove);
        newDeducted.push({ productId: prod.id, locationId: locId, qty: qtyToRemove });
        logAudit(s, d, 'Order Sold / Deducted', prod.name, `${order.orderNumber} (${order.customerName})`, -qtyToRemove);
      });
      order.deductedLines = newDeducted;
      order.stockDeducted = true;
    }
  }

  function switchSubTab(key) {
    activeSubTab = key;
    document.querySelectorAll('.lgds-nav-btn[data-stab]').forEach(function (b) {
      b.classList.toggle('active', b.dataset.stab === key);
    });
    document.querySelectorAll('.supply-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === `stab-${key}`);
    });
    const titleLabel = TAB_TITLES[key] || key;
    const desktopTitleEl = document.getElementById('desktop-active-title');
    if (desktopTitleEl) desktopTitleEl.textContent = titleLabel.replace(/^[^\w]+/, '').trim();
    const mobileBtn = document.getElementById('mobile-nav-btn');
    if (mobileBtn) mobileBtn.textContent = `${titleLabel} ▾`;
    const mobileDrop = document.getElementById('mobile-nav-dropdown');
    if (mobileDrop) mobileDrop.classList.remove('open');
  }

  /* ======================== DASHBOARD (Mockup Match) ======================== */
  function sparklineSvg(strokeColor, fillId, points) {
    const pts = points && points.length >= 2 ? points : [14, 18, 12, 22, 16, 26, 20, 30];
    const max = Math.max.apply(null, pts) || 1;
    const step = 200 / (pts.length - 1);
    const coords = pts.map(function (v, idx) {
      const x = (idx * step).toFixed(1);
      const y = (36 - (v / max) * 26).toFixed(1);
      return `${x},${y}`;
    });
    const linePath = 'M ' + coords.join(' L ');
    const areaPath = `${linePath} L 200,40 L 0,40 Z`;
    return `
      <svg class="lgds-spark-svg" viewBox="0 0 200 40" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id="${fillId}" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.32" />
            <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0" />
          </linearGradient>
        </defs>
        <path d="${areaPath}" fill="url(#${fillId})" />
        <path d="${linePath}" fill="none" stroke="${strokeColor}" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
      </svg>
    `;
  }

  function formatCompactMoney(val) {
    if (Math.abs(val) >= 1000) {
      return '$' + Math.round(val).toLocaleString();
    }
    return u.money(val);
  }

  function renderSalesTrendChart(orders, locFilter) {
    const el = document.getElementById('dash-sales-chart');
    if (!el) return;
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const now = new Date();
    const months = [];
    for (let i = 5; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const rev = orders.filter(function (o) {
        if (o.status === 'cancelled') return false;
        if (locFilter !== 'all' && o.locationId !== locFilter) return false;
        return String(o.date || '').startsWith(ym);
      }).reduce(function (s, o) { return s + calcOrderMetrics(o).revenue; }, 0);
      months.push({ label: monthNames[dt.getMonth()], ym, rev });
    }

    const maxRev = Math.max.apply(null, months.map(function (m) { return m.rev; })) || 1000;
    const niceMax = Math.ceil(maxRev / 1000) * 1000 || 1000;
    const w = 520;
    const h = 195;
    const padL = 48;
    const padB = 28;
    const plotW = w - padL - 12;
    const plotH = h - padB - 14;

    const gridLines = [0, 0.33, 0.66, 1].map(function (frac) {
      const y = (14 + plotH * (1 - frac)).toFixed(1);
      const valLabel = niceMax * frac >= 1000
        ? `$${Math.round((niceMax * frac) / 1000)}k`
        : `$${Math.round(niceMax * frac)}`;
      return `
        <line x1="${padL}" y1="${y}" x2="${w - 8}" y2="${y}" stroke="rgba(148,163,184,0.16)" stroke-dasharray="3,3" />
        <text x="${padL - 8}" y="${Number(y) + 4}" text-anchor="end" fill="#8ea699" font-size="11" font-family="inherit">${valLabel}</text>
      `;
    }).join('');

    const barSlot = plotW / months.length;
    const barW = Math.min(34, barSlot * 0.48);
    const bars = months.map(function (m, idx) {
      const barH = Math.max(m.rev > 0 ? 6 : 2, (m.rev / niceMax) * plotH);
      const x = padL + idx * barSlot + (barSlot - barW) / 2;
      const y = 14 + plotH - barH;
      return `
        <g>
          <title>${m.label} (${m.ym}): ${u.money(m.rev)}</title>
          <rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${barW.toFixed(1)}" height="${barH.toFixed(1)}" rx="6" fill="url(#lgdsBarGrad)" opacity="${m.rev > 0 ? '1' : '0.28'}" />
          <text x="${(x + barW / 2).toFixed(1)}" y="${h - 6}" text-anchor="middle" fill="#8ea699" font-size="11.5" font-weight="600" font-family="inherit">${m.label}</text>
        </g>
      `;
    }).join('');

    el.innerHTML = `
      <svg viewBox="0 0 ${w} ${h}" style="width:100%; height:auto; max-height:220px;">
        <defs>
          <linearGradient id="lgdsBarGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#4ade80" />
            <stop offset="100%" stop-color="#15803d" />
          </linearGradient>
        </defs>
        ${gridLines}
        ${bars}
      </svg>
    `;
  }

  function catIcon(cat) {
    if (/seed/i.test(cat)) return '🌱';
    if (/mulch|soil/i.test(cat)) return '🪵';
    if (/rock/i.test(cat)) return '🪨';
    if (/salt|ice/i.test(cat)) return '🧂';
    if (/fert|weed|pest/i.test(cat)) return '🧪';
    return '📦';
  }

  function renderDashboard(s) {
    const locFilter = document.getElementById('global-loc-filter').value || 'all';
    const period = document.getElementById('dash-period-filter').value || 'month';
    const today = store.todayISO(0);
    const nowDt = new Date();
    const curMonth = today.slice(0, 7);
    const prevDt = new Date(nowDt.getFullYear(), nowDt.getMonth() - 1, 1);
    const lastMonth = `${prevDt.getFullYear()}-${String(prevDt.getMonth() + 1).padStart(2, '0')}`;
    const curYear = today.slice(0, 4);

    const locOrders = s.orders.filter(function (o) {
      if (o.status === 'cancelled') return false;
      return locFilter === 'all' || o.locationId === locFilter;
    });

    const periodOrders = locOrders.filter(function (o) {
      const d = String(o.date || '');
      if (period === 'month') return d.startsWith(curMonth);
      if (period === 'lastmonth') return d.startsWith(lastMonth);
      if (period === 'year') return d.startsWith(curYear);
      return true;
    });

    const prevOrders = locOrders.filter(function (o) {
      const d = String(o.date || '');
      if (period === 'month') return d.startsWith(lastMonth);
      if (period === 'year') return d.startsWith(String(Number(curYear) - 1));
      return false;
    });

    const periodRev = periodOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
    const prevRev = prevOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
    const periodProfit = periodOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).profit; }, 0);
    const marginPct = periodRev > 0 ? (periodProfit / periodRev) * 100 : 0;

    let revCompareText = `${periodOrders.length} order(s) in period`;
    if (prevRev > 0) {
      const pctDiff = ((periodRev - prevRev) / prevRev) * 100;
      revCompareText = `${pctDiff >= 0 ? '↑ +' : '↓ '}${pctDiff.toFixed(1)}% vs prior period`;
    }

    const openOrdersCount = locOrders.filter(function (o) {
      return o.status !== 'delivered' && o.status !== 'invoiced';
    }).length;

    const lowProds = s.products.filter(function (p) {
      return getOnHandForLocation(p, locFilter) <= (Number(p.reorderPoint) || 0);
    });

    const periodLabel = period === 'month' ? 'Monthly Sales'
      : (period === 'lastmonth' ? 'Last Month Sales' : (period === 'year' ? 'YTD Sales' : 'Total Sales'));
    const locName = locFilter === 'all'
      ? 'Across all locations'
      : ((s.locations.find(function (l) { return l.id === locFilter; }) || {}).name || 'Selected store');

    // Build real sparkline points from recent orders
    const revPts = periodOrders.slice(0, 8).reverse().map(function (o) { return calcOrderMetrics(o).revenue; });
    const profPts = periodOrders.slice(0, 8).reverse().map(function (o) { return Math.max(0, calcOrderMetrics(o).profit); });

    document.getElementById('dash-kpis').innerHTML = `
      <div class="lgds-kpi-card">
        <div>
          <div class="lgds-kpi-top">
            <div class="lgds-kpi-icon" style="background:var(--lgds-green-soft); color:var(--lgds-green);">$</div>
            <div class="lgds-kpi-title">${periodLabel}</div>
          </div>
          <div class="lgds-kpi-val">${formatCompactMoney(periodRev)}</div>
          <div class="lgds-kpi-sub" style="color:var(--lgds-green);">${esc(revCompareText)}</div>
        </div>
        ${sparklineSvg('#22c55e', 'spGrad1', revPts)}
      </div>

      <div class="lgds-kpi-card">
        <div>
          <div class="lgds-kpi-top">
            <div class="lgds-kpi-icon" style="background:var(--lgds-green-soft); color:var(--lgds-green);">📈</div>
            <div class="lgds-kpi-title">Gross Profit</div>
          </div>
          <div class="lgds-kpi-val">${formatCompactMoney(periodProfit)}</div>
          <div class="lgds-kpi-sub" style="color:var(--lgds-green);">${marginPct.toFixed(1)}% margin</div>
        </div>
        ${sparklineSvg('#22c55e', 'spGrad2', profPts)}
      </div>

      <div class="lgds-kpi-card">
        <div>
          <div class="lgds-kpi-top">
            <div class="lgds-kpi-icon" style="background:var(--lgds-blue-soft); color:var(--lgds-blue);">🛒</div>
            <div class="lgds-kpi-title">Open Orders</div>
          </div>
          <div class="lgds-kpi-val">${openOrdersCount}</div>
          <div class="lgds-kpi-sub" style="color:var(--lgds-muted);">${esc(locName)}</div>
        </div>
        ${sparklineSvg('#3b82f6', 'spGrad3', [3, 5, 4, 7, 6, 9, 8, Math.max(4, openOrdersCount)])}
      </div>

      <div class="lgds-kpi-card">
        <div>
          <div class="lgds-kpi-top">
            <div class="lgds-kpi-icon" style="background:var(--lgds-amber-soft); color:var(--lgds-amber);">⚠</div>
            <div class="lgds-kpi-title">Low Stock Alerts</div>
          </div>
          <div class="lgds-kpi-val">${lowProds.length}</div>
          <div class="lgds-kpi-sub" style="color:${lowProds.length ? 'var(--lgds-amber)' : 'var(--lgds-green)'};">${lowProds.length ? 'Require attention' : 'All stocked'}</div>
        </div>
        ${sparklineSvg('#f59e0b', 'spGrad4', [2, 3, 2, 4, 3, 5, 4, Math.max(2, lowProds.length)])}
      </div>
    `;

    renderSalesTrendChart(s.orders, locFilter);

    // Inventory Highlights
    const hiEl = document.getElementById('dash-inventory-highlights');
    if (!s.products.length) {
      hiEl.innerHTML = '<div class="empty-state">No products in stock yet. Open Inventory to add fertilizer, grass seed, or mulch.</div>';
    } else {
      const sorted = s.products.slice().sort(function (a, b) {
        const aLow = getOnHandForLocation(a, locFilter) <= (Number(a.reorderPoint) || 0) ? 0 : 1;
        const bLow = getOnHandForLocation(b, locFilter) <= (Number(b.reorderPoint) || 0) ? 0 : 1;
        return aLow - bLow;
      });
      hiEl.innerHTML = sorted.slice(0, 5).map(function (p) {
        const qty = getOnHandForLocation(p, locFilter);
        const reorder = Number(p.reorderPoint) || 0;
        const badgeCls = qty <= 0 ? 'badge-red' : (qty <= reorder ? 'badge-amber' : 'badge-green');
        const badgeTxt = qty <= 0 ? 'Out' : (qty <= reorder ? 'Low Stock' : 'OK');
        return `
          <div class="inv-hi-row">
            <div class="row" style="gap:0.65rem;">
              <span style="font-size:1.25rem;">${catIcon(p.category)}</span>
              <div>
                <div style="font-weight:700; font-size:0.9rem;">${esc(p.name)}</div>
                <div class="small muted">${esc(p.category)} • ${u.money(p.sellPrice)}</div>
              </div>
            </div>
            <div class="row" style="gap:0.6rem;">
              <strong style="font-variant-numeric:tabular-nums;">${qty} ${esc(p.unitLabel || 'units')}</strong>
              <span class="badge ${badgeCls}">${badgeTxt}</span>
            </div>
          </div>
        `;
      }).join('');
    }

    // Salesmen Analytics (includes saved salesmen + Owner if orders attributed to Owner)
    const repsEl = document.getElementById('dash-salesmen-list');
    const analyticsRows = s.salesmen.map(function (r) { return Object.assign({ isOwnerFallback: false }, r); });
    const ownerFallbackOrders = periodOrders.filter(function (o) {
      return !o.salesmanId || !s.salesmen.some(function (r) { return r.id === o.salesmanId; });
    });
    if (ownerFallbackOrders.length || !analyticsRows.length) {
      analyticsRows.push({
        id: '__owner__',
        name: 'Owner / Direct House Sales',
        yearGoal: 0,
        profitGoal: 0,
        isOwnerFallback: true
      });
    }

    repsEl.innerHTML = analyticsRows.map(function (rep) {
      const repOrds = periodOrders.filter(function (o) {
        if (rep.isOwnerFallback) {
          return !o.salesmanId || !s.salesmen.some(function (r) { return r.id === o.salesmanId; });
        }
        return o.salesmanId === rep.id;
      });
      const repRev = repOrds.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
      const repProf = repOrds.reduce(function (sum, o) { return sum + calcOrderMetrics(o).profit; }, 0);
      const repUnpaid = repOrds.filter(function (o) { return o.payStatus !== 'paid'; }).length;
      const pct = rep.yearGoal > 0 ? Math.min(100, Math.round((repRev / rep.yearGoal) * 100)) : 0;

      return `
        <div class="inv-hi-row" style="flex-direction:column; align-items:stretch; gap:0.35rem;">
          <div class="row" style="justify-content:space-between;">
            <strong>👔 ${esc(rep.name)}</strong>
            <span class="small"><strong>${u.money(repRev)}</strong>${rep.yearGoal ? ` / ${u.money(rep.yearGoal)} goal (${pct}%)` : ''}</span>
          </div>
          ${rep.yearGoal > 0 ? `<div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%;"></div></div>` : ''}
          <div class="small muted">
            Profit: <strong style="color:var(--lgds-green);">${u.money(repProf)}</strong> • ${repOrds.length} order(s) • ${repUnpaid} unpaid
          </div>
        </div>
      `;
    }).join('');

    // Paid vs Unpaid + Recent Orders
    const paidOrds = locOrders.filter(function (o) { return o.payStatus === 'paid'; });
    const unpaidOrds = locOrders.filter(function (o) { return o.payStatus !== 'paid'; });
    const paidTot = paidOrds.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
    const unpaidTot = unpaidOrds.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);

    document.getElementById('dash-invoices-summary').innerHTML = `
      <div class="result-row"><span>Paid Invoices (${paidOrds.length})</span><strong style="color:var(--lgds-green);">${u.money(paidTot)}</strong></div>
      <div class="result-row"><span>Unpaid Invoices (${unpaidOrds.length})</span><strong style="color:var(--lgds-amber);">${u.money(unpaidTot)}</strong></div>
    `;

    const recEl = document.getElementById('dash-recent-orders');
    if (!locOrders.length) {
      recEl.innerHTML = '<div class="empty-state">No orders yet. Click "+ New Order" to create one.</div>';
    } else {
      recEl.innerHTML = locOrders.slice(0, 4).map(function (o) {
        const m = calcOrderMetrics(o);
        return `
          <div class="inv-hi-row">
            <div class="small">
              <strong>${esc(o.orderNumber)} — ${esc(o.customerName)}</strong>
              <div class="muted">${esc(o.date)} • Rep: ${esc(o.salesmanName || 'Owner')} • ${esc(o.status)}</div>
            </div>
            <div style="text-align:right;">
              <strong>${u.money(m.revenue)}</strong>
              <div><span class="badge ${o.payStatus === 'paid' ? 'badge-green' : 'badge-amber'}">${o.payStatus === 'paid' ? 'Paid' : 'Unpaid'}</span></div>
            </div>
          </div>
        `;
      }).join('');
    }
  }

  /* ======================== INVENTORY & STORES RENDER ======================== */
  function renderInventoryTab(s) {
    document.getElementById('sup-loc-pills').innerHTML = s.locations.map(function (loc) {
      return `
        <span class="badge badge-blue" style="padding:0.35rem 0.65rem; font-size:0.8rem;">
          🏪 ${esc(loc.name)}${loc.address ? ' (' + esc(loc.address) + ')' : ''}
          ${s.locations.length > 1 ? `<button type="button" class="sup-del-loc" data-id="${esc(loc.id)}" style="background:none;border:none;color:inherit;cursor:pointer;margin-left:0.35rem;font-weight:800;">✕</button>` : ''}
        </span>
      `;
    }).join('');

    const globalLoc = document.getElementById('global-loc-filter');
    const prevGlobalLoc = globalLoc.value || 'all';
    globalLoc.innerHTML = '<option value="all">📍 All Locations</option>' +
      s.locations.map(function (l) { return `<option value="${esc(l.id)}">📍 ${esc(l.name)}</option>`; }).join('');
    globalLoc.value = prevGlobalLoc;

    const locFilterSel = document.getElementById('sup-inv-filter-loc');
    const prevLocFilter = locFilterSel.value || 'all';
    locFilterSel.innerHTML = '<option value="all">All Stores</option>' +
      s.locations.map(function (l) { return `<option value="${esc(l.id)}">${esc(l.name)}</option>`; }).join('');
    locFilterSel.value = prevLocFilter;

    const editingId = document.getElementById('sp-id').value;
    const editingProd = editingId ? s.products.find(function (p) { return p.id === editingId; }) : null;
    document.getElementById('sp-location-qty-grid').innerHTML = s.locations.map(function (loc) {
      const val = editingProd && editingProd.stockByLocation ? (Number(editingProd.stockByLocation[loc.id]) || 0) : 0;
      return `
        <div class="field">
          <label for="sp-loc-qty-${esc(loc.id)}">${esc(loc.name)} Qty</label>
          <input type="number" class="input sp-loc-qty-input" data-loc-id="${esc(loc.id)}" id="sp-loc-qty-${esc(loc.id)}" min="0" step="1" value="${val}" />
        </div>
      `;
    }).join('');

    const q = (document.getElementById('sup-inv-search').value || '').trim().toLowerCase();
    const catF = document.getElementById('sup-inv-filter-cat').value;
    const locF = document.getElementById('sup-inv-filter-loc').value;

    const filtered = s.products.filter(function (p) {
      if (catF !== 'all' && p.category !== catF) return false;
      if (locF !== 'all' && (Number((p.stockByLocation || {})[locF]) || 0) <= 0) return false;
      if (q && !`${p.sku} ${p.name} ${p.barcode} ${p.supplier} ${p.category}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const tbody = document.getElementById('sup-inv-tbody');
    if (!filtered.length) {
      tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:1.5rem;" class="muted">No products match your filter. Add a product above or import a CSV.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (p) {
      const inStock = getOnHandForLocation(p, locF);
      const sold = getSoldForProduct(p.id, s.orders, locF);
      const cost = Number(p.landedCost) || Number(p.unitCost) || 0;
      const price = Number(p.sellPrice) || 0;
      const profitUnit = price - cost;
      const marginPct = price > 0 ? (profitUnit / price) * 100 : 0;
      const isLow = inStock <= (Number(p.reorderPoint) || 0);

      const isOwner = isOwnerUser();
      const locBreakdown = s.locations.map(function (loc) {
        const qty = Number((p.stockByLocation || {})[loc.id]) || 0;
        return `<span class="badge ${qty > 0 ? 'badge-blue' : ''}" style="margin:1px;">${esc(loc.name)}: ${qty}</span>`;
      }).join(' ');

      return `
        <tr>
          <td>
            <div class="row" style="gap:0.55rem; align-items:center; flex-wrap:nowrap;">
              ${p.imageUrl ? `<img src="${esc(p.imageUrl)}" alt="" style="width:40px; height:40px; object-fit:cover; border-radius:8px; border:1px solid var(--lgds-border); flex-shrink:0;" />` : ''}
              <div>
                <strong>${esc(p.name)}</strong>
                <div class="small muted">SKU: ${esc(p.sku)}${p.madeBy ? ' • Made By: ' + esc(p.madeBy) : ''}${p.barcode ? ' • UPC: ' + esc(p.barcode) : ''} • ${esc(p.category)}</div>
                ${p.description ? `<div class="small muted" style="max-width:290px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${esc(p.description)}</div>` : ''}
              </div>
            </div>
          </td>
          <td>${locBreakdown}</td>
          <td class="num"><span class="badge ${inStock <= 0 ? 'badge-red' : (isLow ? 'badge-amber' : 'badge-green')}">${inStock} ${esc(p.unitLabel || '')}</span></td>
          <td class="num"><strong>${sold}</strong></td>
          <td class="num">${u.money(p.unitCost)}<div class="small muted">Landed: ${u.money(p.landedCost)}</div></td>
          <td class="num"><strong>${u.money(price)}</strong></td>
          <td class="num">
            <strong style="color:${marginPct < (Number(p.minMarginPct) || 0) ? 'var(--lgds-red)' : 'var(--lgds-green)'};">${u.money(profitUnit)}</strong>
            <div class="small muted">${marginPct.toFixed(1)}%</div>
          </td>
          <td>
            <div class="small">${esc(p.supplier || '—')}</div>
            <div class="small muted">Min: ${p.reorderPoint || 0} • ${esc(p.lastPurchaseDate || 'No PO')}</div>
          </td>
          <td>
            ${isOwner ? `<div class="row" style="gap:0.25rem;">
              <button type="button" class="btn btn-sm sp-adj-btn" data-id="${esc(p.id)}" title="Adjust Stock">±</button>
              <button type="button" class="btn btn-sm sp-edit-btn" data-id="${esc(p.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-danger sp-del-btn" data-id="${esc(p.id)}">✕</button>
            </div>` : '<span class="small muted">Owner only</span>'}
          </td>
        </tr>
      `;
    }).join('');
    const addInvBtn = document.getElementById('sup-open-add-modal-btn');
    if (addInvBtn) addInvBtn.style.display = isOwnerUser() ? 'inline-flex' : 'none';
  }

  function updateProductMarginPreview() {
    const landed = Number(document.getElementById('sp-landed').value) || Number(document.getElementById('sp-cost').value) || 0;
    const price = Number(document.getElementById('sp-price').value) || 0;
    const minM = Number(document.getElementById('sp-min-margin').value) || 0;
    const prof = price - landed;
    const marg = price > 0 ? (prof / price) * 100 : 0;
    document.getElementById('sp-live-margin-preview').innerHTML =
      `Gross Profit / Unit: <strong>${u.money(prof)}</strong> • Gross Margin: <strong style="color:${marg < minM ? 'var(--lgds-red)' : 'var(--lgds-green)'};">${marg.toFixed(1)}%</strong>` +
      (marg < minM ? ` (⚠️ Below ${minM}% target!)` : '');
  }

  /* ======================== NEW ORDER & DOCS ======================== */
  function populateOrderDropdowns(s) {
    const custSel = document.getElementById('no-customer');
    const prevC = custSel.value;
    custSel.innerHTML = '<option value="">-- Select Customer (or Walk-In) --</option>' +
      s.customers.map(function (c) { return `<option value="${esc(c.id)}">${esc(c.name)}${c.discountPct ? ` (${c.discountPct}% off)` : ''}</option>`; }).join('');
    if (prevC) custSel.value = prevC;

    const repSel = document.getElementById('no-salesman');
    const prevRep = repSel.value;
    const repFilter = document.getElementById('ord-filter-rep');
    const prevRepF = repFilter.value;
    repSel.innerHTML = '<option value="">Owner / House</option>' + s.salesmen.map(function (r) {
      return `<option value="${esc(r.id)}">${esc(r.name)}</option>`;
    }).join('');
    if (prevRep) repSel.value = prevRep;

    repFilter.innerHTML = '<option value="all">All Salesmen</option>' + s.salesmen.map(function (r) {
      return `<option value="${esc(r.id)}">${esc(r.name)}</option>`;
    }).join('');
    if (prevRepF) repFilter.value = prevRepF;

    const locSel = document.getElementById('no-location');
    const poLocSel = document.getElementById('po-location');
    const locOpts = s.locations.map(function (l) { return `<option value="${esc(l.id)}">${esc(l.name)}</option>`; }).join('');
    locSel.innerHTML = locOpts;
    poLocSel.innerHTML = locOpts;

    const selectedOrderLoc = locSel.value || (s.locations[0] && s.locations[0].id) || 'loc_main';
    const prodOpts = '<option value="">-- Select Product --</option>' + s.products.map(function (p) {
      const storeQty = getOnHandForLocation(p, selectedOrderLoc);
      return `<option value="${esc(p.id)}">${esc(p.sku)} — ${esc(p.name)} (${u.money(p.sellPrice)} | ${storeQty} in stock)</option>`;
    }).join('');
    document.getElementById('no-item-prod').innerHTML = prodOpts;
    document.getElementById('po-item-prod').innerHTML = prodOpts;
  }

  function renderDraftOrderLines() {
    const wrap = document.getElementById('no-lines-wrap');
    if (!draftOrderLines.length) {
      wrap.innerHTML = '<div class="small muted">No items added yet. Pick a product above and click "+ Add Item".</div>';
    } else {
      wrap.innerHTML = `
        <table>
          <thead><tr><th>SKU / Product</th><th class="num">Ordered</th><th class="num">Loaded</th><th class="num">Backorder</th><th class="num">Unit Price</th><th class="num">Line Total</th><th class="num">Margin</th><th></th></tr></thead>
          <tbody>
            ${draftOrderLines.map(function (l, i) {
              const lineTot = (Number(l.qtyOrdered) || 0) * (Number(l.unitPrice) || 0);
              const lineCost = (Number(l.qtyOrdered) || 0) * (Number(l.unitCost) || 0);
              const margin = lineTot > 0 ? ((lineTot - lineCost) / lineTot) * 100 : 0;
              const bo = Math.max(0, (Number(l.qtyOrdered) || 0) - (Number(l.qtyLoaded) || 0));
              return `
                <tr>
                  <td><strong>${esc(l.name)}</strong><div class="small muted">${esc(l.sku)}</div></td>
                  <td class="num">${l.qtyOrdered}</td>
                  <td class="num">${l.qtyLoaded}</td>
                  <td class="num">${bo > 0 ? `<span class="badge badge-amber">${bo}</span>` : '0'}</td>
                  <td class="num">${u.money(l.unitPrice)}</td>
                  <td class="num"><strong>${u.money(lineTot)}</strong></td>
                  <td class="num" style="color:${margin < (Number(l.minMarginPct) || 0) ? 'var(--lgds-red)' : 'var(--lgds-green)'};">${margin.toFixed(1)}%</td>
                  <td><button type="button" class="btn btn-sm btn-danger no-del-line" data-idx="${i}">✕</button></td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      `;
    }

    const fakeOrd = {
      lines: draftOrderLines,
      discountPct: document.getElementById('no-discount-pct').value,
      deliveryFee: document.getElementById('no-delivery-fee').value
    };
    const m = calcOrderMetrics(fakeOrd);
    document.getElementById('no-totals-panel').innerHTML = `
      <div class="result-label">Order Total &amp; Profit Summary</div>
      <div class="result-main">${u.money(m.revenue)}</div>
      <div class="result-sub">Gross Profit: <strong>${u.money(m.profit)}</strong> (${m.marginPct.toFixed(1)}% margin)</div>
      <div class="result-row"><span>Items Subtotal</span><strong>${u.money(m.rawSubtotal)}</strong></div>
      <div class="result-row"><span>Contractor Discount</span><strong>−${u.money(m.discountAmt)}</strong></div>
      <div class="result-row"><span>Delivery Fee</span><strong>+${u.money(m.deliveryFee)}</strong></div>
      <div class="result-row"><span>Estimated COGS</span><strong>${u.money(m.cogs)}</strong></div>
    `;
  }

  function readDraftOrderObject() {
    const s = getSupply();
    const cust = s.customers.find(function (c) { return c.id === document.getElementById('no-customer').value; });
    const rep = s.salesmen.find(function (r) { return r.id === document.getElementById('no-salesman').value; });
    const loc = s.locations.find(function (l) { return l.id === document.getElementById('no-location').value; });
    return {
      id: document.getElementById('no-id').value || store.uid('ord'),
      orderNumber: document.getElementById('no-id').value
        ? ((s.orders.find(function (x) { return x.id === document.getElementById('no-id').value; }) || {}).orderNumber || ('ORD-' + (1000 + s.orders.length + 1)))
        : ('ORD-' + (1000 + s.orders.length + 1)),
      date: document.getElementById('no-date').value || store.todayISO(0),
      customerId: cust ? cust.id : '',
      customerName: cust ? cust.name : 'Walk-In Customer',
      customerType: cust ? (cust.clientType || 'LLC / Contractor') : 'Walk-In',
      customerEmail: cust ? (cust.email || '') : '',
      customerPhone: cust ? (cust.phone || '') : '',
      customerAddress: cust ? (cust.address || '') : '',
      salesmanId: rep ? rep.id : '',
      salesmanName: rep ? rep.name : 'Owner',
      locationId: loc ? loc.id : 'loc_main',
      locationName: loc ? loc.name : 'Main Warehouse',
      fulfillment: document.getElementById('no-fulfillment').value,
      deliveryDate: document.getElementById('no-delivery-date').value,
      driver: document.getElementById('no-driver').value.trim(),
      deliveryFee: Number(document.getElementById('no-delivery-fee').value) || 0,
      discountPct: Number(document.getElementById('no-discount-pct').value) || 0,
      status: document.getElementById('no-status').value,
      payStatus: document.getElementById('no-pay-status').value,
      payMethod: document.getElementById('no-pay-method').value,
      notes: document.getElementById('no-notes').value.trim(),
      lines: draftOrderLines.map(function (x) { return Object.assign({}, x); })
    };
  }

  /* ======================== DUAL FORMS MODAL (CUSTOMER + EMPLOYEE LOADER) ======================== */
  function openOrderDocModal(order, docKind) {
    const companyName = ((store.load().companyProfile || {}).companyName) || 'LGDS Supply & Turf Co.';
    const m = calcOrderMetrics(order);
    const isLoader = docKind === 'loader';

    const tableHtml = isLoader
      ? `<table><thead><tr><th>SKU / Barcode</th><th>Product Name</th><th class="num">Ordered</th><th class="num">Load Now</th><th class="num">Backorder</th><th>Loaded [ ]</th></tr></thead><tbody>${
          (order.lines || []).map(function (l) {
            const bo = Math.max(0, (Number(l.qtyOrdered) || 0) - (Number(l.qtyLoaded) || 0));
            return `<tr><td>${esc(l.sku || '—')}<div class="small muted">${esc(l.barcode || '')}</div></td><td><strong>${esc(l.name)}</strong></td><td class="num"><strong>${l.qtyOrdered}</strong></td><td class="num">${l.qtyLoaded}</td><td class="num">${bo}</td><td style="text-align:center;">☐ Verified</td></tr>`;
          }).join('')
        }</tbody></table>`
      : `<table><thead><tr><th>SKU</th><th>Product</th><th class="num">Qty</th><th class="num">Unit Price</th><th class="num">Line Total</th></tr></thead><tbody>${
          (order.lines || []).map(function (l) {
            return `<tr><td>${esc(l.sku || '—')}</td><td><strong>${esc(l.name)}</strong></td><td class="num">${l.qtyOrdered}</td><td class="num">${u.money(l.unitPrice)}</td><td class="num"><strong>${u.money((Number(l.qtyOrdered) || 0) * (Number(l.unitPrice) || 0))}</strong></td></tr>`;
          }).join('')
        }</tbody></table>`;

    const docBodyHtml = `
      <div style="border-bottom:2px solid #22c55e; padding-bottom:0.65rem; margin-bottom:0.85rem; display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
          <h2 style="margin:0; font-size:1.25rem;">${esc(companyName)}</h2>
          <div class="small muted">${isLoader ? 'EMPLOYEE LOADING TICKET / PICK SHEET (NO PRICING)' : 'CUSTOMER ORDER FORM / INVOICE'}</div>
        </div>
        <div style="text-align:right;">
          <strong style="font-size:1.05rem;">${esc(order.orderNumber)}</strong>
          <div class="small muted">Date: ${esc(order.date)} • Store: ${esc(order.locationName || 'Main Warehouse')}</div>
        </div>
      </div>

      <div class="grid grid-2" style="margin-bottom:0.85rem; background:var(--lgds-surface-2); border:1px solid var(--lgds-border); border-radius:8px; padding:0.7rem;">
        <div class="small">
          <strong>Customer:</strong> ${esc(order.customerName)}<br>
          ${order.customerAddress ? `${esc(order.customerAddress)}<br>` : ''}
          ${order.customerPhone ? `Phone: ${esc(order.customerPhone)} ` : ''}${order.customerEmail ? `• ${esc(order.customerEmail)}` : ''}
        </div>
        <div class="small">
          <strong>Fulfillment:</strong> ${order.fulfillment === 'delivery' ? 'Delivery' : 'Customer Pickup'} ${order.deliveryDate ? `(${esc(order.deliveryDate)})` : ''}<br>
          <strong>Driver / Loader:</strong> ${esc(order.driver || 'Unassigned')}<br>
          ${!isLoader ? `<strong>Payment:</strong> ${esc(order.payStatus.toUpperCase())} (${esc(order.payMethod || '')})` : `<strong>Status:</strong> ${esc(order.status.toUpperCase())}`}
        </div>
      </div>

      <div class="table-wrap">${tableHtml}</div>

      ${!isLoader ? `
        <div style="margin-top:0.85rem; display:flex; justify-content:flex-end;">
          <div style="min-width:250px;">
            <div class="result-row"><span>Subtotal</span><strong>${u.money(m.rawSubtotal)}</strong></div>
            ${m.discountAmt > 0 ? `<div class="result-row"><span>Discount (${order.discountPct}%)</span><strong>−${u.money(m.discountAmt)}</strong></div>` : ''}
            ${m.deliveryFee > 0 ? `<div class="result-row"><span>Delivery Fee</span><strong>+${u.money(m.deliveryFee)}</strong></div>` : ''}
            <div class="result-row" style="font-size:1.05rem;"><span>Total Amount</span><strong>${u.money(m.revenue)}</strong></div>
          </div>
        </div>
      ` : ''}

      ${order.notes ? `<div class="small" style="margin-top:0.75rem; padding:0.55rem; background:var(--lgds-surface-2); border:1px solid var(--lgds-border); border-radius:6px;"><strong>Notes:</strong> ${esc(order.notes)}</div>` : ''}
    `;

    const plainText = isLoader
      ? `LOADING TICKET ${order.orderNumber} (${order.locationName})\nCustomer: ${order.customerName} | ${order.fulfillment} ${order.deliveryDate || ''}\nDriver: ${order.driver || 'TBD'}\nItems:\n` +
        (order.lines || []).map(function (l) { return `- [${l.sku}] ${l.name} | Ordered: ${l.qtyOrdered} | Load Now: ${l.qtyLoaded}`; }).join('\n')
      : `${companyName} — Order ${order.orderNumber}\nCustomer: ${order.customerName}\nItems:\n` +
        (order.lines || []).map(function (l) { return `- ${l.name} x${l.qtyOrdered} @ ${u.money(l.unitPrice)} = ${u.money((Number(l.qtyOrdered) || 0) * (Number(l.unitPrice) || 0))}`; }).join('\n') +
        `\nTotal: ${u.money(m.revenue)} (${order.payStatus.toUpperCase()})`;

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:780px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <h3 style="margin:0;">${isLoader ? '🚚 Employee Loading Form' : '📄 Customer Order Form / Invoice'}</h3>
          <button type="button" class="btn btn-sm" id="docm-close">✕</button>
        </div>
        <div style="border:1px solid var(--lgds-border); border-radius:8px; padding:1rem;">${docBodyHtml}</div>
        <div class="row" style="justify-content:space-between; margin-top:0.9rem;">
          <div class="row">
            <button type="button" class="btn btn-primary btn-sm" id="docm-print">🖨 Print / PDF</button>
            <button type="button" class="btn btn-sm" id="docm-copy">📋 Copy</button>
            ${order.customerEmail && !isLoader ? `<a class="btn btn-sm" href="mailto:${encodeURIComponent(order.customerEmail)}?subject=${encodeURIComponent('Order ' + order.orderNumber + ' - ' + companyName)}&body=${encodeURIComponent(plainText)}">📧 Email Customer</a>` : ''}
          </div>
          <button type="button" class="btn btn-sm" id="docm-done">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.querySelector('#docm-print').addEventListener('click', function () {
      const win = window.open('', '_blank', 'width=880,height=700');
      if (!win) { window.print(); return; }
      win.document.write(`<!DOCTYPE html><html><head><title>${esc(order.orderNumber)}</title><style>body{font-family:system-ui,sans-serif;padding:24px;color:#111;} table{width:100%;border-collapse:collapse;margin-top:10px;font-size:13px;} th,td{border:1px solid #cbd5e1;padding:7px;text-align:left;} th{background:#f1f5f9;} .num{text-align:right;} .grid-2{display:grid;grid-template-columns:1fr 1fr;gap:12px;} .result-row{display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #eee;} .small{font-size:12px;} .muted{color:#555;}</style></head><body>${docBodyHtml}</body></html>`);
      win.document.close();
      win.focus();
      win.print();
    });
    backdrop.querySelector('#docm-copy').addEventListener('click', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(plainText).then(function () { toast('Copied to clipboard!'); });
    });
    backdrop.querySelector('#docm-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.querySelector('#docm-done').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  /* ======================== ORDERS TRACKING ======================== */
  function renderOrdersTab(s) {
    const q = (document.getElementById('ord-search').value || '').trim().toLowerCase();
    const stF = document.getElementById('ord-filter-status').value;
    const payF = document.getElementById('ord-filter-pay').value;
    const repF = document.getElementById('ord-filter-rep').value;

    const list = s.orders.filter(function (o) {
      if (stF !== 'all' && o.status !== stF) return false;
      if (payF === 'paid' && o.payStatus !== 'paid') return false;
      if (payF === 'unpaid' && o.payStatus === 'paid') return false;
      if (repF !== 'all' && o.salesmanId !== repF) return false;
      if (q) {
        const itemsStr = (o.lines || []).map(function (l) { return l.name + ' ' + l.sku; }).join(' ');
        if (!`${o.orderNumber} ${o.customerName} ${itemsStr} ${o.driver}`.toLowerCase().includes(q)) return false;
      }
      return true;
    });

    const tbody = document.getElementById('ord-tbody');
    if (!list.length) {
      tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:1.5rem;" class="muted">No orders match these filters.</td></tr>';
      return;
    }

    tbody.innerHTML = list.map(function (o) {
      const m = calcOrderMetrics(o);
      const itemSummary = (o.lines || []).map(function (l) { return `${l.qtyOrdered}× ${l.name}`; }).join(', ');
      return `
        <tr>
          <td><strong>${esc(o.orderNumber)}</strong><div class="small muted">${esc(o.date)}</div></td>
          <td><strong>${esc(o.customerName)}</strong><div class="small muted">${o.fulfillment === 'delivery' ? '🚚 Delivery' : '🏪 Pickup'}${o.deliveryDate ? ' • ' + esc(o.deliveryDate) : ''}${o.driver ? ' • Driver: ' + esc(o.driver) : ''}</div></td>
          <td><div class="small">${esc(itemSummary || 'No items')}</div><div class="small muted">Store: ${esc(o.locationName || 'Main')}</div></td>
          <td>${esc(o.salesmanName || 'Owner')}</td>
          <td class="num"><strong>${u.money(m.revenue)}</strong><div class="small" style="color:var(--lgds-green);">+${u.money(m.profit)} (${m.marginPct.toFixed(0)}%)</div></td>
          <td>
            <select class="input ord-status-sel" data-id="${esc(o.id)}" style="padding:0.3rem; font-size:0.8rem;">
              <option value="pending" ${o.status === 'pending' ? 'selected' : ''}>Pending</option>
              <option value="confirmed" ${o.status === 'confirmed' ? 'selected' : ''}>Confirmed</option>
              <option value="ready" ${o.status === 'ready' ? 'selected' : ''}>Ready for Pickup</option>
              <option value="delivered" ${o.status === 'delivered' ? 'selected' : ''}>Delivered / Picked Up</option>
              <option value="invoiced" ${o.status === 'invoiced' ? 'selected' : ''}>Invoiced</option>
              <option value="cancelled" ${o.status === 'cancelled' ? 'selected' : ''}>Cancelled / Returned</option>
            </select>
          </td>
          <td>
            <button type="button" class="btn btn-sm ord-pay-btn ${o.payStatus === 'paid' ? 'btn-primary' : ''}" data-id="${esc(o.id)}">
              ${o.payStatus === 'paid' ? '✓ Paid' : 'Mark Paid'}
            </button>
          </td>
          <td>
            <div class="row" style="gap:0.25rem;">
              <button type="button" class="btn btn-sm ord-cust-doc" data-id="${esc(o.id)}" title="Customer Form">📄</button>
              <button type="button" class="btn btn-sm ord-load-doc" data-id="${esc(o.id)}" title="Loading Ticket">🚚</button>
              <button type="button" class="btn btn-sm ord-edit-btn" data-id="${esc(o.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-danger ord-del-btn" data-id="${esc(o.id)}">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  /* ======================== PURCHASING & RECEIVING ======================== */
  function renderDraftPOLines() {
    const el = document.getElementById('po-lines-list');
    if (!draftPOLines.length) {
      el.innerHTML = '<div class="small muted">No purchase lines added yet.</div>';
      return;
    }
    el.innerHTML = draftPOLines.map(function (ln, i) {
      return `
        <div class="todo-item" style="justify-content:space-between; padding:0.45rem 0.65rem;">
          <div class="small"><strong>${esc(ln.name)}</strong> (${esc(ln.sku)}) • Qty: <strong>${ln.qty}</strong> @ ${u.money(ln.unitCost)} = <strong>${u.money(ln.qty * ln.unitCost)}</strong></div>
          <button type="button" class="btn btn-sm btn-danger po-del-line" data-idx="${i}">✕</button>
        </div>
      `;
    }).join('');
  }

  function renderPurchasingTab(s) {
    const tbody = document.getElementById('po-tbody');
    if (!s.purchases.length) {
      tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:1.5rem;" class="muted">No incoming purchase orders recorded yet.</td></tr>';
      return;
    }
    tbody.innerHTML = s.purchases.map(function (po) {
      const itemsText = (po.lines || []).map(function (l) { return `${l.qty}× ${l.name}`; }).join(', ');
      const itemsCost = (po.lines || []).reduce(function (sum, l) { return sum + (Number(l.qty) || 0) * (Number(l.unitCost) || 0); }, 0);
      const totalPo = itemsCost + (Number(po.freightCost) || 0);
      return `
        <tr>
          <td><strong>${esc(po.orderDate)}</strong><div class="small muted">Arrival: ${esc(po.arrivalDate || 'TBD')}</div></td>
          <td><strong>${esc(po.supplier)}</strong><div class="small muted">Inv #: ${esc(po.invoiceNumber || '—')}</div></td>
          <td>${esc(po.locationName || 'Main Warehouse')}</td>
          <td class="small">${esc(itemsText)}</td>
          <td class="num">${u.money(po.freightCost || 0)}</td>
          <td class="num"><strong>${u.money(totalPo)}</strong></td>
          <td>
            <div class="row" style="gap:0.3rem;">
              ${po.received
                ? '<span class="badge badge-green">✓ Received</span>'
                : `<button type="button" class="btn btn-sm btn-primary po-receive-btn" data-id="${esc(po.id)}">Receive Stock</button>`}
              <button type="button" class="btn btn-sm btn-danger po-del-btn" data-id="${esc(po.id)}">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function applyPOReceipt(s, d, po) {
    if (po.received) return;
    const totalUnits = (po.lines || []).reduce(function (sum, l) { return sum + (Number(l.qty) || 0); }, 0);
    const freightPerUnit = totalUnits > 0 ? (Number(po.freightCost) || 0) / totalUnits : 0;
    const locId = po.locationId || (s.locations[0] && s.locations[0].id) || 'loc_main';

    (po.lines || []).forEach(function (ln) {
      const prod = s.products.find(function (p) { return p.id === ln.productId; });
      if (!prod) return;
      if (!prod.stockByLocation) prod.stockByLocation = {};
      prod.stockByLocation[locId] = (Number(prod.stockByLocation[locId]) || 0) + (Number(ln.qty) || 0);
      prod.unitCost = Number(ln.unitCost) || prod.unitCost;
      prod.landedCost = Number(((Number(ln.unitCost) || 0) + freightPerUnit).toFixed(2));
      prod.lastPurchaseDate = po.arrivalDate || po.orderDate || store.todayISO(0);
      if (po.supplier) prod.supplier = po.supplier;
      logAudit(s, d, 'PO Received', prod.name, `${po.supplier} (${po.invoiceNumber || 'PO'}) @ ${po.locationName}`, +(Number(ln.qty) || 0));
    });
    po.received = true;
  }

  /* ======================== CUSTOMERS & SALESMEN ======================== */
  function renderCustomersTab(s) {
    const today = store.todayISO(0);
    const curYear = today.slice(0, 4);
    const curMonth = today.slice(0, 7);
    const q = (document.getElementById('sc-search').value || '').trim().toLowerCase();
    const typeF = document.getElementById('sc-filter-type') ? document.getElementById('sc-filter-type').value : 'all';

    const custFiltered = s.customers.filter(function (c) {
      if (typeF !== 'all' && (c.clientType || 'LLC / Contractor') !== typeF) return false;
      return !q || `${c.name} ${c.clientType || ''} ${c.contact} ${c.email} ${c.phone}`.toLowerCase().includes(q);
    });

    const custEl = document.getElementById('sc-list');
    if (!custFiltered.length) {
      custEl.innerHTML = '<div class="empty-state">No customers match this filter. Create your first customer above.</div>';
    } else {
      custEl.innerHTML = custFiltered.map(function (c) {
        const custOrders = s.orders.filter(function (o) { return o.customerId === c.id && o.status !== 'cancelled'; });
        const ytdSpend = custOrders.filter(function (o) { return String(o.date || '').startsWith(curYear); })
          .reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
        const monthSpend = custOrders.filter(function (o) { return String(o.date || '').startsWith(curMonth); })
          .reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
        const unpaidAmt = custOrders.filter(function (o) { return o.payStatus !== 'paid'; })
          .reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);

        const emailBody = `Customer Summary for ${c.name}\nYTD Spend: ${u.money(ytdSpend)}\nThis Month: ${u.money(monthSpend)}\nOpen Balance: ${u.money(unpaidAmt)}\nTotal Orders: ${custOrders.length}`;

        return `
          <div class="inv-hi-row" style="flex-direction:column; align-items:stretch;">
            <div class="row" style="justify-content:space-between;">
              <div>
                <strong>${esc(c.name)}</strong>
                <span class="badge" style="margin-left:0.35rem;">${esc(c.clientType || 'LLC / Contractor')}</span>
                <span class="badge badge-blue" style="margin-left:0.25rem;">${esc(c.payMethod || 'Net 30')}</span>
                ${c.discountPct ? `<span class="badge badge-green">${c.discountPct}% Off</span>` : ''}
                <div class="small muted">${esc(c.contact || '')} ${c.phone ? '• ' + esc(c.phone) : ''} ${c.email ? '• ' + esc(c.email) : ''}</div>
              </div>
              <div class="row" style="gap:0.25rem;">
                ${c.email ? `<a class="btn btn-sm" href="mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent('Account Summary - ' + c.name)}&body=${encodeURIComponent(emailBody)}" title="Email Customer Summary">📧</a>` : ''}
                <button type="button" class="btn btn-sm sc-edit-btn" data-id="${esc(c.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger sc-del-btn" data-id="${esc(c.id)}">✕</button>
              </div>
            </div>
            <div class="small" style="display:flex; gap:1rem; flex-wrap:wrap;">
              <span>YTD Spend: <strong>${u.money(ytdSpend)}</strong></span>
              <span>Month: <strong>${u.money(monthSpend)}</strong></span>
              <span>Orders: <strong>${custOrders.length}</strong></span>
              <span style="color:${unpaidAmt > 0 ? 'var(--lgds-red)' : 'var(--lgds-green)'};">Unpaid: <strong>${u.money(unpaidAmt)}</strong></span>
            </div>
          </div>
        `;
      }).join('');
    }

    const repEl = document.getElementById('sr-list');
    if (!s.salesmen.length) {
      repEl.innerHTML = '<div class="empty-state">No salesmen added yet. Add a salesman and revenue/profit goals above.</div>';
    } else {
      repEl.innerHTML = s.salesmen.map(function (r) {
        const repOrders = s.orders.filter(function (o) { return o.salesmanId === r.id && o.status !== 'cancelled'; });
        const monthRev = repOrders.filter(function (o) { return String(o.date || '').startsWith(curMonth); })
          .reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
        const yearRev = repOrders.filter(function (o) { return String(o.date || '').startsWith(curYear); })
          .reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
        const yearProfit = repOrders.filter(function (o) { return String(o.date || '').startsWith(curYear); })
          .reduce(function (sum, o) { return sum + calcOrderMetrics(o).profit; }, 0);
        return `
          <div class="inv-hi-row" style="flex-direction:column; align-items:stretch;">
            <div class="row" style="justify-content:space-between;">
              <strong>👔 ${esc(r.name)}</strong>
              <div class="row" style="gap:0.25rem;">
                <button type="button" class="btn btn-sm sr-edit-btn" data-id="${esc(r.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger sr-del-btn" data-id="${esc(r.id)}">✕</button>
              </div>
            </div>
            <div class="small">
              Month Sales: <strong>${u.money(monthRev)}</strong> / ${u.money(r.monthGoal)} • Year Sales: <strong>${u.money(yearRev)}</strong> / ${u.money(r.yearGoal)}
            </div>
            <div class="small muted">YTD Profit: <strong style="color:var(--lgds-green);">${u.money(yearProfit)}</strong> (Goal: ${u.money(r.profitGoal)}) • Orders: ${repOrders.length}</div>
          </div>
        `;
      }).join('');
    }
  }

  /* ======================== REPORTS & FORECASTING ======================== */
  function renderReportsTab(s) {
    const period = document.getElementById('rep-sup-period').value;
    const today = store.todayISO(0);
    const curMonth = today.slice(0, 7);
    const curYearNum = Number(today.slice(0, 4));
    const lastYearStr = String(curYearNum - 1);

    const periodOrders = s.orders.filter(function (o) {
      if (o.status === 'cancelled') return false;
      const d = String(o.date || '');
      if (period === 'month') return d.startsWith(curMonth);
      if (period === 'year') return d.startsWith(String(curYearNum));
      if (period === 'last30') {
        const dt = new Date();
        dt.setDate(dt.getDate() - 30);
        return d >= dt.toISOString().slice(0, 10);
      }
      return true;
    });

    const totals = periodOrders.reduce(function (acc, o) {
      const m = calcOrderMetrics(o);
      acc.rev += m.revenue;
      acc.cogs += m.cogs;
      acc.profit += m.profit;
      if (o.payStatus === 'paid') acc.paid += m.revenue;
      else acc.unpaid += m.revenue;
      return acc;
    }, { rev: 0, cogs: 0, profit: 0, paid: 0, unpaid: 0 });
    const gm = totals.rev > 0 ? (totals.profit / totals.rev) * 100 : 0;

    document.getElementById('rep-sup-kpis').innerHTML = `
      <div class="kpi"><div class="kpi-label">Gross Sales</div><div class="kpi-value">${u.money(totals.rev)}</div><div class="kpi-note">${periodOrders.length} orders</div></div>
      <div class="kpi"><div class="kpi-label">Cost of Goods Sold</div><div class="kpi-value">${u.money(totals.cogs)}</div><div class="kpi-note">Material + Freight</div></div>
      <div class="kpi"><div class="kpi-label">Gross Profit &amp; Margin</div><div class="kpi-value" style="color:var(--lgds-green);">${u.money(totals.profit)}</div><div class="kpi-note">${gm.toFixed(1)}% Margin</div></div>
      <div class="kpi"><div class="kpi-label">Paid / Unpaid AR</div><div class="kpi-value">${u.money(totals.paid)}</div><div class="kpi-note">${u.money(totals.unpaid)} open</div></div>
    `;

    const byProd = {};
    const byCust = {};
    periodOrders.forEach(function (o) {
      const m = calcOrderMetrics(o);
      const ck = o.customerName || 'Walk-In';
      if (!byCust[ck]) byCust[ck] = { name: ck, orders: 0, rev: 0, cogs: 0, profit: 0 };
      byCust[ck].orders++;
      byCust[ck].rev += m.revenue;
      byCust[ck].cogs += m.cogs;
      byCust[ck].profit += m.profit;

      (o.lines || []).forEach(function (l) {
        const pk = l.name || 'Item';
        if (!byProd[pk]) byProd[pk] = { name: pk, qty: 0, rev: 0, cogs: 0 };
        const q = Number(l.qtyOrdered) || 0;
        byProd[pk].qty += q;
        byProd[pk].rev += q * (Number(l.unitPrice) || 0);
        byProd[pk].cogs += q * (Number(l.unitCost) || 0);
      });
    });

    const prodRows = Object.values(byProd).sort(function (a, b) { return b.rev - a.rev; });
    document.getElementById('rep-by-product').innerHTML = prodRows.length
      ? `<table><thead><tr><th>Product</th><th class="num">Qty Sold</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead><tbody>${
          prodRows.map(function (r) {
            const p = r.rev - r.cogs;
            const mg = r.rev > 0 ? (p / r.rev) * 100 : 0;
            return `<tr><td><strong>${esc(r.name)}</strong></td><td class="num">${u.fmt(r.qty, 0)}</td><td class="num">${u.money(r.rev)}</td><td class="num">${u.money(p)}</td><td class="num">${mg.toFixed(1)}%</td></tr>`;
          }).join('')
        }</tbody></table>`
      : '<p class="small muted">No product sales in selected period.</p>';

    const custRows = Object.values(byCust).sort(function (a, b) { return b.rev - a.rev; });
    document.getElementById('rep-by-customer').innerHTML = custRows.length
      ? `<table><thead><tr><th>Customer</th><th class="num">Orders</th><th class="num">Sales</th><th class="num">Profit</th><th class="num">Margin</th></tr></thead><tbody>${
          custRows.map(function (r) {
            const mg = r.rev > 0 ? (r.profit / r.rev) * 100 : 0;
            return `<tr><td><strong>${esc(r.name)}</strong></td><td class="num">${r.orders}</td><td class="num">${u.money(r.rev)}</td><td class="num">${u.money(r.profit)}</td><td class="num">${mg.toFixed(1)}%</td></tr>`;
          }).join('')
        }</tbody></table>`
      : '<p class="small muted">No customer sales in selected period.</p>';

    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    document.getElementById('rep-yoy-table').innerHTML = `
      <table>
        <thead><tr><th>Month</th><th class="num">${lastYearStr} Sales</th><th class="num">${curYearNum} Sales</th><th class="num">${curYearNum} Profit</th><th class="num">YoY Δ</th></tr></thead>
        <tbody>
          ${monthNames.map(function (mn, idx) {
            const mm = String(idx + 1).padStart(2, '0');
            const curPrefix = `${curYearNum}-${mm}`;
            const prevPrefix = `${lastYearStr}-${mm}`;
            const prevRev = s.orders.filter(function (o) { return o.status !== 'cancelled' && String(o.date || '').startsWith(prevPrefix); })
              .reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
            const curOrd = s.orders.filter(function (o) { return o.status !== 'cancelled' && String(o.date || '').startsWith(curPrefix); });
            const curRev = curOrd.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
            const curProf = curOrd.reduce(function (sum, o) { return sum + calcOrderMetrics(o).profit; }, 0);
            const diff = curRev - prevRev;
            return `<tr><td><strong>${mn}</strong></td><td class="num">${u.money(prevRev)}</td><td class="num"><strong>${u.money(curRev)}</strong></td><td class="num">${u.money(curProf)}</td><td class="num" style="color:${diff >= 0 ? 'var(--lgds-green)' : 'var(--lgds-red)'};">${diff >= 0 ? '+' : ''}${u.money(diff)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
    `;

    const alerts = [];
    s.products.forEach(function (p) {
      const inStock = getOnHandForLocation(p, 'all');
      const sold = getSoldForProduct(p.id, s.orders, 'all');
      if (inStock <= (Number(p.reorderPoint) || 0)) {
        alerts.push(`<div class="todo-item" style="border-left:4px solid var(--lgds-red); justify-content:space-between;"><div class="small"><strong>Reorder Recommended: ${esc(p.name)}</strong><div class="muted">${inStock} in stock (min ${p.reorderPoint || 0}) • Supplier: ${esc(p.supplier || 'TBD')}</div></div><span class="badge badge-red">Buy Stock</span></div>`);
      } else if (sold === 0 && inStock > 0) {
        alerts.push(`<div class="todo-item" style="border-left:4px solid var(--lgds-amber); justify-content:space-between;"><div class="small"><strong>Slow-Moving Stock: ${esc(p.name)}</strong><div class="muted">${inStock} in stock with 0 sold${p.lastPurchaseDate ? ' (Last bought ' + esc(p.lastPurchaseDate) + ')' : ''}</div></div><span class="badge badge-amber">Slow Mover</span></div>`);
      }
    });
    document.getElementById('rep-forecast-alerts').innerHTML = alerts.length
      ? alerts.join('')
      : '<div class="empty-state">Inventory turns &amp; stock levels look healthy!</div>';

    document.getElementById('rep-audit-table').innerHTML = s.auditLogs.length
      ? `<table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Item / Target</th><th>Details</th><th class="num">Qty Δ</th></tr></thead><tbody>${
          s.auditLogs.slice(0, 80).map(function (a) {
            return `<tr><td class="small">${esc(a.timestamp)}</td><td class="small">${esc(a.user)}</td><td><span class="badge">${esc(a.action)}</span></td><td><strong>${esc(a.target)}</strong></td><td class="small muted">${esc(a.details)}</td><td class="num">${a.delta !== '' ? (Number(a.delta) > 0 ? '+' + a.delta : a.delta) : '—'}</td></tr>`;
          }).join('')
        }</tbody></table>`
      : '<div class="empty-state">No audit trail events recorded yet.</div>';
  }

  /* ======================== GOOGLE SHEETS BACKUP & AUTO-SYNC ======================== */
  const APPS_SCRIPT_SNIPPET = `function doPost(e) {
  var data = JSON.parse(e.postData.contents);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (data.inventoryRows) {
    var invSheet = ss.getSheetByName('Inventory') || ss.insertSheet('Inventory');
    invSheet.clearContents();
    invSheet.getRange(1, 1, data.inventoryRows.length, data.inventoryRows[0].length).setValues(data.inventoryRows);
  }
  if (data.ordersRows) {
    var ordSheet = ss.getSheetByName('Orders') || ss.insertSheet('Orders');
    ordSheet.clearContents();
    ordSheet.getRange(1, 1, data.ordersRows.length, data.ordersRows[0].length).setValues(data.ordersRows);
  }
  return ContentService.createTextOutput(JSON.stringify({ ok: true })).setMimeType(ContentService.MimeType.JSON);
}`;

  function buildSheetsPayload() {
    const s = getSupply();
    const invRows = [['SKU', 'Product Name', 'Category', 'Store Stock Breakdown', 'Total In Stock', 'Units Sold', 'Purchase Cost', 'Landed Cost', 'Sell Price', 'Margin %', 'Reorder Point', 'Supplier', 'Last Purchase Date']];
    s.products.forEach(function (p) {
      const inStock = getOnHandForLocation(p, 'all');
      const sold = getSoldForProduct(p.id, s.orders, 'all');
      const cost = Number(p.landedCost) || Number(p.unitCost) || 0;
      const price = Number(p.sellPrice) || 0;
      const margin = price > 0 ? (((price - cost) / price) * 100).toFixed(1) : '0.0';
      const breakdown = s.locations.map(function (l) {
        return `${l.name}: ${Number((p.stockByLocation || {})[l.id]) || 0}`;
      }).join(' | ');
      invRows.push([p.sku, p.name, p.category, breakdown, inStock, sold, Number(p.unitCost || 0).toFixed(2), Number(p.landedCost || 0).toFixed(2), price.toFixed(2), margin, p.reorderPoint || 0, p.supplier || '', p.lastPurchaseDate || '']);
    });

    const ordRows = [['Order #', 'Date', 'Customer', 'Client Type', 'Salesman', 'Store', 'Fulfillment', 'Delivery Date', 'Status', 'Payment Status', 'Items', 'Revenue', 'COGS', 'Gross Profit', 'Margin %']];
    s.orders.forEach(function (o) {
      const m = calcOrderMetrics(o);
      const itemsText = (o.lines || []).map(function (l) { return `${l.qtyOrdered}x ${l.name}`; }).join('; ');
      ordRows.push([o.orderNumber, o.date, o.customerName, o.customerType || '', o.salesmanName || 'Owner', o.locationName || '', o.fulfillment || '', o.deliveryDate || '', o.status, o.payStatus, itemsText, m.revenue.toFixed(2), m.cogs.toFixed(2), m.profit.toFixed(2), m.marginPct.toFixed(1)]);
    });

    return {
      syncedAt: new Date().toISOString(),
      inventoryRows: invRows,
      ordersRows: ordRows
    };
  }

  async function pushBackupToGoogleSheets(silent) {
    const s = getSupply();
    const url = (s.sheetsWebhookUrl || '').trim();
    if (!url) {
      if (!silent) toast('Paste your Google Apps Script Web App URL first.');
      return false;
    }
    try {
      const payload = buildSheetsPayload();
      await fetch(url, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(payload)
      });
      updateSupply(function (sup) {
        sup.lastSheetsBackupAt = new Date().toLocaleString();
      });
      if (!silent) toast('Inventory & Orders backed up to Google Sheets!');
      return true;
    } catch (e) {
      if (!silent) toast('Could not reach Google Sheets URL.');
      return false;
    }
  }

  function maybeAutoBackupToSheets() {
    const s = getSupply();
    if (s.sheetsAutoBackup && s.sheetsWebhookUrl) {
      pushBackupToGoogleSheets(true);
    }
  }

  function downloadRowsAsCSV(rows, filename) {
    const csv = rows.map(function (r) {
      return r.map(function (v) { return `"${String(v == null ? '' : v).replace(/"/g, '""')}"`; }).join(',');
    }).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    a.download = filename;
    a.click();
  }

  function openGoogleSheetsBackupModal() {
    const s = getSupply();
    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:720px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <h3 style="margin:0;">📊 Google Sheets Backup (Inventory &amp; Orders)</h3>
          <button type="button" class="btn btn-sm" id="gsb-close">✕</button>
        </div>

        <div class="stack" style="gap:0.9rem;">
          <div style="background:var(--lgds-surface-2); border:1px solid var(--lgds-border); border-radius:10px; padding:0.85rem;">
            <div class="field">
              <label for="gsb-url">Google Apps Script Web App URL (Live Backup Sync)</label>
              <input type="url" id="gsb-url" class="input" value="${esc(s.sheetsWebhookUrl || '')}" placeholder="https://script.google.com/macros/s/.../exec" />
            </div>
            <label class="row small" style="cursor:pointer; margin-top:0.55rem;">
              <input type="checkbox" id="gsb-auto" ${s.sheetsAutoBackup ? 'checked' : ''} />
              <strong>Auto-backup to Google Sheets whenever an Order or Inventory item is saved</strong>
            </label>
            <div class="small muted" id="gsb-last-sync" style="margin-top:0.4rem;">
              ${s.lastSheetsBackupAt ? `Last backed up: ${esc(s.lastSheetsBackupAt)}` : 'Not synced to a live sheet URL yet.'}
            </div>
            <div class="row" style="margin-top:0.7rem;">
              <button type="button" class="btn btn-primary btn-sm" id="gsb-save-push">☁ Save &amp; Backup Now</button>
              <a class="btn btn-sm" href="https://sheets.new" target="_blank" rel="noopener noreferrer">🔗 Open Blank Google Sheet</a>
            </div>
          </div>

          <details style="background:var(--lgds-surface-2); border:1px solid var(--lgds-border); border-radius:10px; padding:0.75rem;">
            <summary style="cursor:pointer; font-weight:700; font-size:0.86rem;">⚡ 60-Second Live Google Sheet Setup Instructions</summary>
            <ol class="small muted" style="margin:0.55rem 0 0.65rem; padding-left:1.25rem; line-height:1.5;">
              <li>Open your Google Sheet (or click <strong>Open Blank Google Sheet</strong> above).</li>
              <li>Click <strong>Extensions → Apps Script</strong> and paste the script below.</li>
              <li>Click <strong>Deploy → New deployment → Web app</strong> (Execute as: <em>Me</em>, Who has access: <em>Anyone</em>).</li>
              <li>Copy the Web App URL and paste it above, then click <strong>Save &amp; Backup Now</strong>. It updates <code>Inventory</code> &amp; <code>Orders</code> tabs automatically!</li>
            </ol>
            <pre style="white-space:pre-wrap; font-size:0.76rem; background:var(--lgds-surface); border:1px solid var(--lgds-border); padding:0.6rem; border-radius:8px; margin:0 0 0.5rem;">${esc(APPS_SCRIPT_SNIPPET)}</pre>
            <button type="button" class="btn btn-sm" id="gsb-copy-script">📋 Copy Apps Script Code</button>
          </details>

          <div style="border-top:1px solid var(--lgds-border); padding-top:0.75rem;">
            <div class="small muted" style="font-weight:700; margin-bottom:0.45rem;">Instant CSV Export for Google Sheets (File → Import → Upload)</div>
            <div class="row">
              <button type="button" class="btn btn-sm" id="gsb-dl-inv">⬇ Download Inventory CSV (${s.products.length} items)</button>
              <button type="button" class="btn btn-sm" id="gsb-dl-ord">⬇ Download Orders CSV (${s.orders.length} orders)</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    backdrop.querySelector('#gsb-save-push').addEventListener('click', async function () {
      const urlVal = backdrop.querySelector('#gsb-url').value.trim();
      const autoVal = backdrop.querySelector('#gsb-auto').checked;
      updateSupply(function (sup) {
        sup.sheetsWebhookUrl = urlVal;
        sup.sheetsAutoBackup = autoVal;
      });
      if (urlVal) {
        const ok = await pushBackupToGoogleSheets(false);
        if (ok) {
          backdrop.querySelector('#gsb-last-sync').textContent = `Last backed up: ${getSupply().lastSheetsBackupAt}`;
        }
      } else {
        toast('Google Sheets settings saved.');
      }
    });

    backdrop.querySelector('#gsb-copy-script').addEventListener('click', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(APPS_SCRIPT_SNIPPET).then(function () { toast('Apps Script copied!'); });
    });
    backdrop.querySelector('#gsb-dl-inv').addEventListener('click', function () {
      downloadRowsAsCSV(buildSheetsPayload().inventoryRows, `lgds-inventory-sheets-${store.todayISO(0)}.csv`);
      toast('Inventory CSV downloaded!');
    });
    backdrop.querySelector('#gsb-dl-ord').addEventListener('click', function () {
      downloadRowsAsCSV(buildSheetsPayload().ordersRows, `lgds-orders-sheets-${store.todayISO(0)}.csv`);
      toast('Orders CSV downloaded!');
    });
    backdrop.querySelector('#gsb-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  /* ======================== DAILY EMAIL DIGEST MODAL ======================== */
  function openDailyOrderReportModal() {
    const s = getSupply();
    const today = store.todayISO(0);
    const openOrds = s.orders.filter(function (o) { return o.status !== 'cancelled' && o.status !== 'delivered' && o.status !== 'invoiced'; });
    const unpaidOrds = s.orders.filter(function (o) { return o.status !== 'cancelled' && o.payStatus !== 'paid'; });
    const todayOrds = s.orders.filter(function (o) { return o.date === today; });

    const txt = [
      `LGDS Analytics Daily Order Report — ${today}`,
      `Today's Orders: ${todayOrds.length} | Open Fulfillment: ${openOrds.length} | Unpaid Invoices: ${unpaidOrds.length}`,
      '',
      '--- OPEN / READY ORDERS ---',
      openOrds.length ? openOrds.map(function (o) {
        return `• ${o.orderNumber} | ${o.customerName} | ${o.status.toUpperCase()} | ${o.fulfillment} ${o.deliveryDate || ''} | Total ${u.money(calcOrderMetrics(o).revenue)}`;
      }).join('\n') : 'None',
      '',
      '--- UNPAID INVOICES ---',
      unpaidOrds.length ? unpaidOrds.map(function (o) {
        return `• ${o.orderNumber} | ${o.customerName} | ${u.money(calcOrderMetrics(o).revenue)} (${o.payStatus})`;
      }).join('\n') : 'All invoices paid!'
    ].join('\n');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:680px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.75rem;">
          <h3 style="margin:0;">📧 Daily Order &amp; Invoice Report</h3>
          <button type="button" class="btn btn-sm" id="dor-close">✕</button>
        </div>
        <pre style="white-space:pre-wrap; font-family:inherit; font-size:0.86rem; background:var(--lgds-surface-2); border:1px solid var(--lgds-border); border-radius:8px; padding:0.85rem; margin:0 0 0.85rem;">${esc(txt)}</pre>
        <div class="row" style="justify-content:space-between;">
          <div class="row">
            <a class="btn btn-primary btn-sm" href="mailto:?subject=${encodeURIComponent('LGDS Analytics Daily Report - ' + today)}&body=${encodeURIComponent(txt)}">📧 Open Email App</a>
            <button type="button" class="btn btn-sm" id="dor-copy">📋 Copy Report</button>
          </div>
          <button type="button" class="btn btn-sm" id="dor-done">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.querySelector('#dor-copy').addEventListener('click', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { toast('Daily report copied!'); });
    });
    backdrop.querySelector('#dor-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.querySelector('#dor-done').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  /* ======================== CATALOG TAB & SEND MODAL ======================== */
  function categoryPlaceholderEmoji(cat) {
    const map = {
      Pesticides: '🧪',
      Seed: '🌱',
      Fertilizer: '🌾',
      Topsoil: '🪨',
      Mulch: '🪵',
      Rock: '🪨',
      Sand: '🏖️',
      Compost: '🍂',
      'Sports Field Supplies': '🏟️',
      Hydroseeding: '💦',
      'Accessories & Tools': '🛠️',
      'Ice Melt / Salt': '❄️'
    };
    return map[cat] || '📦';
  }

  function renderCatalogTab(s) {
    const isOwner = isOwnerUser();
    const addBtn = document.getElementById('cat-open-add-btn');
    const syncBtn = document.getElementById('cat-sync-inv-btn');
    if (addBtn) addBtn.style.display = isOwner ? 'inline-flex' : 'none';
    if (syncBtn) syncBtn.style.display = isOwner ? 'inline-flex' : 'none';

    const catF = (document.getElementById('cat-filter-type') && document.getElementById('cat-filter-type').value) || 'all';
    const q = ((document.getElementById('cat-search') && document.getElementById('cat-search').value) || '').trim().toLowerCase();

    const filtered = (s.catalog || []).filter(function (item) {
      if (catF !== 'all' && item.category !== catF) return false;
      if (q && !`${item.name} ${item.madeBy} ${item.category} ${item.sku} ${item.description}`.toLowerCase().includes(q)) return false;
      return true;
    });

    const selBadge = document.getElementById('cat-selected-count');
    if (selBadge) selBadge.textContent = `${selectedCatalogIds.size} selected`;

    const grid = document.getElementById('cat-grid');
    if (!grid) return;
    if (!filtered.length) {
      grid.innerHTML = `<div class="card empty-state" style="grid-column:1 / -1; text-align:center; padding:2rem;">No products in this catalog view yet.${isOwner ? ' Click <strong>+ Add Product</strong> or <strong>Sync from Inventory</strong> to add items.' : ''}</div>`;
      return;
    }

    grid.innerHTML = filtered.map(function (item) {
      const isChecked = selectedCatalogIds.has(item.id);
      return `
        <article class="cat-card ${isChecked ? 'selected' : ''}" data-id="${esc(item.id)}">
          <div class="cat-card-media">
            ${item.imageUrl
              ? `<img src="${esc(item.imageUrl)}" alt="${esc(item.name)}" />`
              : `<div class="cat-card-placeholder">${categoryPlaceholderEmoji(item.category)}</div>`
            }
            <label class="cat-select-pill">
              <input type="checkbox" class="cat-select-cb" data-id="${esc(item.id)}" ${isChecked ? 'checked' : ''} />
              <span>Select</span>
            </label>
          </div>
          <div class="cat-card-body">
            <div class="row" style="justify-content:space-between; align-items:flex-start; gap:0.4rem;">
              <span class="badge badge-blue">${esc(item.category || 'Other')}</span>
              ${item.sku ? `<span class="small muted">${esc(item.sku)}</span>` : ''}
            </div>
            <h3 style="margin:0.15rem 0 0; font-size:1.05rem;">${esc(item.name)}</h3>
            <div class="small" style="color:var(--lgds-green); font-weight:700;">Made By: ${esc(item.madeBy || '—')}</div>
            <div style="font-size:1.1rem; font-weight:800; margin:0.1rem 0;">
              ${Number(item.price) > 0 ? `${u.money(item.price)} <span class="small muted">/ ${esc(item.unit || 'unit')}</span>` : `<span class="small muted">Call for Quote</span>`}
            </div>
            <p class="small muted" style="margin:0; line-height:1.45; flex:1;">${esc(item.description || 'No description added.')}</p>
            ${isOwner ? `
              <div class="row" style="justify-content:flex-end; gap:0.35rem; margin-top:0.5rem; padding-top:0.5rem; border-top:1px solid var(--lgds-border);">
                <button type="button" class="btn btn-sm cat-edit-btn" data-id="${esc(item.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger cat-del-btn" data-id="${esc(item.id)}">Delete</button>
              </div>
            ` : ''}
          </div>
        </article>
      `;
    }).join('');
  }

  function openSendCatalogModal() {
    const s = getSupply();
    if (!s.catalog.length) {
      toast('Add products to the Catalog first (or click Sync from Inventory).');
      return;
    }

    const cats = ['Pesticides', 'Seed', 'Fertilizer', 'Topsoil', 'Mulch', 'Rock', 'Sand', 'Compost', 'Sports Field Supplies', 'Hydroseeding', 'Accessories & Tools', 'Ice Melt / Salt', 'Other'];
    const curFilter = (document.getElementById('cat-filter-type') && document.getElementById('cat-filter-type').value) || 'all';
    const defaultScope = selectedCatalogIds.size > 0 ? 'specific' : (curFilter !== 'all' ? 'category' : 'full');

    const backdrop = document.createElement('div');
    backdrop.className = 'modal-backdrop open';
    backdrop.innerHTML = `
      <div class="modal" style="max-width:760px;">
        <div class="row" style="justify-content:space-between; margin-bottom:0.8rem;">
          <div>
            <h3 style="margin:0;">📤 Send Product Catalog to Customer</h3>
            <div class="small muted">Send the full catalog, a single category, or specific hand-picked products.</div>
          </div>
          <button type="button" class="btn btn-sm" id="send-cat-close">✕ Close</button>
        </div>

        <div class="stack" style="gap:0.85rem;">
          <div class="form-grid">
            <div class="field">
              <label for="send-cat-cust">Select Customer</label>
              <select id="send-cat-cust" class="input">
                <option value="">-- Optional / Custom Recipient --</option>
                ${s.customers.map(function (c) {
                  return `<option value="${esc(c.id)}">${esc(c.name)}${c.clientType ? ' (' + esc(c.clientType) + ')' : ''}${c.discountPct ? ' • ' + c.discountPct + '% Off' : ''}</option>`;
                }).join('')}
              </select>
            </div>
            <div class="field">
              <label for="send-cat-email">Recipient Email</label>
              <input type="email" id="send-cat-email" class="input" placeholder="customer@company.com" />
            </div>
          </div>

          <div class="form-grid">
            <div class="field">
              <label for="send-cat-scope">What to Send</label>
              <select id="send-cat-scope" class="input">
                <option value="full" ${defaultScope === 'full' ? 'selected' : ''}>Full Catalog (All Products)</option>
                <option value="category" ${defaultScope === 'category' ? 'selected' : ''}>Specific Category</option>
                <option value="specific" ${defaultScope === 'specific' ? 'selected' : ''}>Specific Products (${selectedCatalogIds.size} selected)</option>
              </select>
            </div>
            <div class="field" id="send-cat-cat-wrap" style="display:${defaultScope === 'category' ? 'flex' : 'none'};">
              <label for="send-cat-category">Choose Category</label>
              <select id="send-cat-category" class="input">
                ${cats.map(function (c) {
                  return `<option value="${esc(c)}" ${curFilter === c ? 'selected' : ''}>${esc(c)}</option>`;
                }).join('')}
              </select>
            </div>
            <div class="field" style="justify-content:flex-end;">
              <label class="row small" style="gap:0.45rem; cursor:pointer; font-weight:700; margin-top:1.35rem;">
                <input type="checkbox" id="send-cat-price" checked />
                <span>Include Pricing (with Customer Discount)</span>
              </label>
            </div>
          </div>

          <div id="send-cat-specific-wrap" style="display:${defaultScope === 'specific' ? 'block' : 'none'}; background:var(--lgds-surface-2); border:1px solid var(--lgds-border); border-radius:10px; padding:0.75rem; max-height:210px; overflow-y:auto;">
            <div class="row" style="justify-content:space-between; margin-bottom:0.45rem;">
              <strong class="small">Pick Specific Products to Include:</strong>
              <div class="row" style="gap:0.35rem;">
                <button type="button" class="btn btn-sm" id="send-cat-all-chk">Check All</button>
                <button type="button" class="btn btn-sm" id="send-cat-none-chk">Uncheck All</button>
              </div>
            </div>
            <div style="display:grid; grid-template-columns:repeat(auto-fill, minmax(220px, 1fr)); gap:0.35rem;" id="send-cat-chk-grid">
              ${s.catalog.map(function (item) {
                const chk = selectedCatalogIds.size === 0 || selectedCatalogIds.has(item.id);
                return `
                  <label class="row small" style="gap:0.4rem; padding:0.3rem 0.45rem; background:var(--lgds-surface); border:1px solid var(--lgds-border); border-radius:7px; cursor:pointer;">
                    <input type="checkbox" class="send-cat-item-cb" value="${esc(item.id)}" ${chk ? 'checked' : ''} />
                    <span style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(item.name)}</span>
                  </label>
                `;
              }).join('')}
            </div>
          </div>

          <div class="field">
            <label for="send-cat-note">Message / Quote Note for Customer (Optional)</label>
            <textarea id="send-cat-note" class="input" rows="2" placeholder="Thank you for partnering with LGDS Turf &amp; Landscape Supply! Reply with quantities or delivery dates."></textarea>
          </div>

          <div class="row" style="justify-content:space-between; align-items:center; padding-top:0.35rem; border-top:1px solid var(--lgds-border); flex-wrap:wrap; gap:0.5rem;">
            <span class="badge badge-green" id="send-cat-count-badge">0 products ready to send</span>
            <div class="row" style="gap:0.45rem;">
              <button type="button" class="btn btn-sm" id="send-cat-copy">📋 Copy Text</button>
              <button type="button" class="btn btn-sm" id="send-cat-print">🖨 Print / Save PDF</button>
              <button type="button" class="btn btn-primary btn-sm" id="send-cat-email-btn">📧 Email Customer</button>
            </div>
          </div>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);

    const custEl = backdrop.querySelector('#send-cat-cust');
    const emailEl = backdrop.querySelector('#send-cat-email');
    const scopeEl = backdrop.querySelector('#send-cat-scope');
    const catWrapEl = backdrop.querySelector('#send-cat-cat-wrap');
    const catSelEl = backdrop.querySelector('#send-cat-category');
    const specWrapEl = backdrop.querySelector('#send-cat-specific-wrap');
    const priceChkEl = backdrop.querySelector('#send-cat-price');
    const noteEl = backdrop.querySelector('#send-cat-note');
    const countBadge = backdrop.querySelector('#send-cat-count-badge');

    custEl.addEventListener('change', function () {
      const cust = s.customers.find(function (c) { return c.id === custEl.value; });
      if (cust && cust.email) emailEl.value = cust.email;
    });

    function getSelectedCustomer() {
      return s.customers.find(function (c) { return c.id === custEl.value; }) || null;
    }

    function getChosenProducts() {
      const scope = scopeEl.value;
      if (scope === 'full') return s.catalog.slice();
      if (scope === 'category') {
        return s.catalog.filter(function (i) { return i.category === catSelEl.value; });
      }
      const ids = new Set();
      backdrop.querySelectorAll('.send-cat-item-cb:checked').forEach(function (cb) { ids.add(cb.value); });
      return s.catalog.filter(function (i) { return ids.has(i.id); });
    }

    function refreshSummary() {
      const scope = scopeEl.value;
      catWrapEl.style.display = scope === 'category' ? 'flex' : 'none';
      specWrapEl.style.display = scope === 'specific' ? 'block' : 'none';
      const items = getChosenProducts();
      countBadge.textContent = `${items.length} product${items.length === 1 ? '' : 's'} ready to send`;
    }

    scopeEl.addEventListener('change', refreshSummary);
    catSelEl.addEventListener('change', refreshSummary);
    backdrop.querySelector('#send-cat-chk-grid').addEventListener('change', refreshSummary);
    backdrop.querySelector('#send-cat-all-chk').addEventListener('click', function () {
      backdrop.querySelectorAll('.send-cat-item-cb').forEach(function (cb) { cb.checked = true; });
      refreshSummary();
    });
    backdrop.querySelector('#send-cat-none-chk').addEventListener('click', function () {
      backdrop.querySelectorAll('.send-cat-item-cb').forEach(function (cb) { cb.checked = false; });
      refreshSummary();
    });
    refreshSummary();

    function formatPriceLine(item, cust, includePrice) {
      if (!includePrice) return '';
      const base = Number(item.price) || 0;
      if (base <= 0) return ' | Call for Quote';
      const disc = cust ? (Number(cust.discountPct) || 0) : 0;
      const finalPrice = base * (1 - disc / 100);
      return disc > 0
        ? ` | ${u.money(finalPrice)} / ${item.unit || 'unit'} (${disc}% customer pricing; List ${u.money(base)})`
        : ` | ${u.money(base)} / ${item.unit || 'unit'}`;
    }

    function buildCatalogText() {
      const items = getChosenProducts();
      const cust = getSelectedCustomer();
      const includePrice = priceChkEl.checked;
      const note = noteEl.value.trim();
      const title = scopeEl.value === 'category'
        ? `LGDS Turf & Landscape Supply — ${catSelEl.value} Catalog`
        : (scopeEl.value === 'specific' ? 'LGDS Turf & Landscape Supply — Custom Product Quote' : 'LGDS Turf & Landscape Supply — Full Product Catalog');

      const lines = [title];
      if (cust) lines.push(`Prepared For: ${cust.name}${cust.contact ? ' (' + cust.contact + ')' : ''}`);
      lines.push(`Date: ${store.todayISO(0)} | Products: ${items.length}`);
      if (note) lines.push('', note);
      lines.push('');

      items.forEach(function (item, idx) {
        lines.push(`${idx + 1}. ${item.name}${item.sku ? ' [' + item.sku + ']' : ''}`);
        lines.push(`   Category: ${item.category || 'Other'} | Made By: ${item.madeBy || '—'}${formatPriceLine(item, cust, includePrice)}`);
        if (item.description) lines.push(`   ${item.description}`);
        lines.push('');
      });
      return { title: title, text: lines.join('\n'), items: items, cust: cust, includePrice: includePrice, note: note };
    }

    backdrop.querySelector('#send-cat-copy').addEventListener('click', function () {
      const payload = buildCatalogText();
      if (!payload.items.length) { toast('Select at least 1 product to send.'); return; }
      if (navigator.clipboard) navigator.clipboard.writeText(payload.text).then(function () { toast('Catalog copied to clipboard!'); });
    });

    backdrop.querySelector('#send-cat-email-btn').addEventListener('click', function () {
      const payload = buildCatalogText();
      if (!payload.items.length) { toast('Select at least 1 product to send.'); return; }
      const to = emailEl.value.trim();
      window.location.href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(payload.title)}&body=${encodeURIComponent(payload.text)}`;
    });

    backdrop.querySelector('#send-cat-print').addEventListener('click', function () {
      const payload = buildCatalogText();
      if (!payload.items.length) { toast('Select at least 1 product to print.'); return; }
      const disc = payload.cust ? (Number(payload.cust.discountPct) || 0) : 0;
      const w = window.open('', '_blank', 'width=940,height=780');
      if (!w) { toast('Pop-up blocked — allow pop-ups to print Catalog PDF.'); return; }
      w.document.write(`<!doctype html><html><head><title>${esc(payload.title)}</title>
        <style>
          body{font-family:system-ui,-apple-system,sans-serif;padding:28px;color:#0f172a;max-width:960px;margin:0 auto;}
          .hdr{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #16a34a;padding-bottom:12px;margin-bottom:18px;}
          .grid{display:grid;grid-template-columns:repeat(2,1fr);gap:14px;}
          .card{border:1px solid #cbd5e1;border-radius:10px;padding:12px;display:flex;gap:12px;page-break-inside:avoid;}
          .pic{width:96px;height:96px;object-fit:cover;border-radius:8px;border:1px solid #e2e8f0;background:#f8fafc;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:28px;}
          .cat{display:inline-block;background:#dcfce7;color:#166534;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;}
          @media print{.no-print{display:none;}}
        </style></head><body>
        <div class="hdr">
          <div>
            <h1 style="margin:0;color:#15803d;font-size:22px;">LGDS Turf &amp; Landscape Supply</h1>
            <div style="font-size:14px;font-weight:600;margin-top:3px;">${esc(payload.title)}</div>
          </div>
          <div style="text-align:right;font-size:12px;color:#475569;">
            ${payload.cust ? `<div><strong>Prepared For:</strong> ${esc(payload.cust.name)}</div>` : ''}
            <div>Date: ${esc(store.todayISO(0))} • ${payload.items.length} Products</div>
          </div>
        </div>
        ${payload.note ? `<p style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:8px;padding:10px 12px;font-size:13px;">${esc(payload.note)}</p>` : ''}
        <div class="grid">
          ${payload.items.map(function (item) {
            const base = Number(item.price) || 0;
            const finalP = base * (1 - disc / 100);
            return `
              <div class="card">
                ${item.imageUrl ? `<img class="pic" src="${esc(item.imageUrl)}" alt="" />` : `<div class="pic">${categoryPlaceholderEmoji(item.category)}</div>`}
                <div style="flex:1;min-width:0;">
                  <div style="display:flex;justify-content:space-between;gap:6px;align-items:center;">
                    <span class="cat">${esc(item.category || 'Other')}</span>
                    <span style="font-size:11px;color:#64748b;">${esc(item.sku || '')}</span>
                  </div>
                  <h3 style="margin:4px 0 2px;font-size:15px;">${esc(item.name)}</h3>
                  <div style="font-size:12px;color:#15803d;font-weight:700;">Made By: ${esc(item.madeBy || '—')}</div>
                  ${payload.includePrice ? `<div style="font-size:14px;font-weight:800;margin:4px 0;">${base > 0 ? `${u.money(finalP)} <span style="font-weight:500;color:#64748b;font-size:12px;">/ ${esc(item.unit || 'unit')}</span>` : 'Call for Quote'}</div>` : ''}
                  <div style="font-size:12px;color:#334155;line-height:1.4;">${esc(item.description || '')}</div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
        <div class="no-print" style="margin-top:18px;text-align:center;">
          <button onclick="window.print()" style="padding:10px 22px;font-size:14px;font-weight:700;background:#16a34a;color:#fff;border:none;border-radius:8px;cursor:pointer;">🖨 Print / Save as PDF</button>
        </div>
        </body></html>`);
      w.document.close();
    });

    backdrop.querySelector('#send-cat-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  function renderAll() {
    const s = getSupply();
    renderInventoryTab(s);
    renderCatalogTab(s);
    populateOrderDropdowns(s);
    renderDashboard(s);
    renderDraftOrderLines();
    renderOrdersTab(s);
    renderDraftPOLines();
    renderPurchasingTab(s);
    renderCustomersTab(s);
    renderReportsTab(s);
  }

  function checkAndMountOwnerHQ(detail) {
    let isOwner = Boolean(window.__TURF_IS_OWNER__) || Boolean(detail && detail.isOwner);
    let email = (detail && detail.user && detail.user.email) || '';
    if (!isOwner) {
      try {
        const cached = JSON.parse(window.sessionStorage.getItem('turfops_whop_verified_v1') || 'null');
        if (cached && cached.membership && cached.membership.status === 'owner') isOwner = true;
      } catch (e) {}
    }
    const emailEl = document.getElementById('lgds-account-email');
    if (emailEl && email) emailEl.textContent = email;

    const guard = document.getElementById('supply-owner-guard');
    const app = document.getElementById('supply-app');
    if (isOwner) {
      guard.style.display = 'none';
      app.style.display = 'block';
      renderAll();
    } else {
      app.style.display = 'none';
      guard.style.display = 'flex';
    }
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.getElementById('no-date').value = store.todayISO(0);
    document.getElementById('po-order-date').value = store.todayISO(0);

    checkAndMountOwnerHQ();
    window.addEventListener('turfops:unlocked', function (e) { checkAndMountOwnerHQ(e.detail); });
    window.addEventListener('turfops:synced', function () { checkAndMountOwnerHQ(); });

    // Mobile dropdown toggle & Profile dropdown
    const mobBtn = document.getElementById('mobile-nav-btn');
    const mobDrop = document.getElementById('mobile-nav-dropdown');
    const profBtn = document.getElementById('lgds-profile-btn');
    const profDrop = document.getElementById('lgds-profile-dropdown');

    mobBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      profDrop.classList.remove('open');
      mobDrop.classList.toggle('open');
    });
    profBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      mobDrop.classList.remove('open');
      profDrop.classList.toggle('open');
    });
    document.addEventListener('click', function () {
      mobDrop.classList.remove('open');
      profDrop.classList.remove('open');
    });

    document.getElementById('lgds-mode-toggle').addEventListener('click', function () {
      const cur = document.documentElement.getAttribute('data-lgds-mode') || 'dark';
      applyLgdsMode(cur === 'dark' ? 'light' : 'dark');
    });
    document.getElementById('lgds-signout-btn').addEventListener('click', function () {
      if (window.TurfAuth && window.TurfAuth.signOut) window.TurfAuth.signOut();
    });

    // Shared click handler for BOTH desktop sidebar & mobile dropdown
    document.querySelectorAll('.lgds-nav-btn[data-stab]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        switchSubTab(btn.dataset.stab);
      });
    });

    document.getElementById('global-loc-filter').addEventListener('change', function () {
      renderDashboard(getSupply());
    });
    document.getElementById('dash-period-filter').addEventListener('change', function () {
      renderDashboard(getSupply());
    });

    document.getElementById('sup-quick-new-order').addEventListener('click', function () { switchSubTab('new-order'); });
    document.getElementById('sidebar-new-order-btn').addEventListener('click', function () { switchSubTab('new-order'); });
    document.getElementById('dash-manage-reps-btn').addEventListener('click', function () { switchSubTab('customers'); });
    document.getElementById('dash-view-unpaid-btn').addEventListener('click', function () { switchSubTab('orders'); });
    document.getElementById('dash-go-inv-btn').addEventListener('click', function () { switchSubTab('inventory'); });
    document.getElementById('dash-view-reports-btn').addEventListener('click', function () { switchSubTab('reports'); });
    document.getElementById('sup-daily-email-btn').addEventListener('click', openDailyOrderReportModal);
    ['sup-sheets-backup-btn', 'inv-sheets-backup-btn', 'ord-sheets-backup-btn'].forEach(function (id) {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', openGoogleSheetsBackupModal);
    });

    /* Store Locations */
    document.getElementById('sup-loc-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const name = document.getElementById('sup-loc-name').value.trim();
      if (!name) return;
      const addr = document.getElementById('sup-loc-addr').value.trim();
      updateSupply(function (s, d) {
        s.locations.push({ id: store.uid('loc'), name: name, address: addr });
        logAudit(s, d, 'Store Added', name, addr || 'Warehouse / Store');
      });
      document.getElementById('sup-loc-name').value = '';
      document.getElementById('sup-loc-addr').value = '';
      toast(`Added store "${name}"!`);
      renderAll();
    });

    document.getElementById('sup-loc-pills').addEventListener('click', function (e) {
      const btn = e.target.closest('.sup-del-loc');
      if (!btn) return;
      if (!confirm('Remove this store location?')) return;
      updateSupply(function (s) {
        s.locations = s.locations.filter(function (l) { return l.id !== btn.dataset.id; });
      });
      renderAll();
    });

    /* Product Form & Margin Preview */
    ['sp-cost', 'sp-landed', 'sp-price', 'sp-min-margin'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', updateProductMarginPreview);
    });
    updateProductMarginPreview();

    function openProdModal() {
      const m = document.getElementById('sup-prod-modal');
      if (m) m.classList.add('open');
    }
    function closeProdModal() {
      const m = document.getElementById('sup-prod-modal');
      if (m) m.classList.remove('open');
    }

    function clearProductForm() {
      document.getElementById('sp-id').value = '';
      document.getElementById('sp-sku').value = '';
      document.getElementById('sp-name').value = '';
      document.getElementById('sp-made-by').value = '';
      document.getElementById('sp-barcode').value = '';
      document.getElementById('sp-img-file').value = '';
      document.getElementById('sp-img-url').value = '';
      document.getElementById('sp-desc').value = '';
      tempSpImgData = '';
      renderImgPreview('sp-img-preview', '');
      document.getElementById('sp-add-to-catalog').checked = true;
      document.getElementById('sp-supplier').value = '';
      document.getElementById('sp-last-purch').value = '';
      document.getElementById('sup-prod-form-title').textContent = '➕ Add Item to Inventory';
      renderInventoryTab(getSupply());
    }

    document.getElementById('sp-img-file').addEventListener('change', function (e) {
      const f = e.target.files[0];
      if (!f) return;
      compressImageFile(f, function (dataUrl) {
        tempSpImgData = dataUrl;
        document.getElementById('sp-img-url').value = '';
        renderImgPreview('sp-img-preview', dataUrl);
      });
    });
    document.getElementById('sp-img-url').addEventListener('input', function () {
      const val = this.value.trim();
      if (val) tempSpImgData = '';
      renderImgPreview('sp-img-preview', val || tempSpImgData);
    });
    document.getElementById('sp-img-clear').addEventListener('click', function () {
      tempSpImgData = '';
      document.getElementById('sp-img-file').value = '';
      document.getElementById('sp-img-url').value = '';
      renderImgPreview('sp-img-preview', '');
    });

    document.getElementById('sup-open-add-modal-btn').addEventListener('click', function () {
      if (!isOwnerUser()) { toast('Only the owner can add products.'); return; }
      clearProductForm();
      updateProductMarginPreview();
      openProdModal();
    });
    document.getElementById('sup-prod-cancel').addEventListener('click', function () {
      closeProdModal();
      clearProductForm();
    });
    document.getElementById('sup-prod-modal').addEventListener('click', function (e) {
      if (e.target === document.getElementById('sup-prod-modal')) {
        closeProdModal();
        clearProductForm();
      }
    });

    document.getElementById('sup-prod-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!isOwnerUser()) { toast('Owner access required to save products.'); return; }
      const id = document.getElementById('sp-id').value;
      const stockMap = {};
      document.querySelectorAll('.sp-loc-qty-input').forEach(function (inp) {
        stockMap[inp.dataset.locId] = Math.max(0, Number(inp.value) || 0);
      });
      const picUrl = tempSpImgData || document.getElementById('sp-img-url').value.trim();
      const prodObj = {
        id: id || store.uid('sp'),
        sku: document.getElementById('sp-sku').value.trim(),
        name: document.getElementById('sp-name').value.trim(),
        madeBy: document.getElementById('sp-made-by').value.trim(),
        category: document.getElementById('sp-cat').value,
        barcode: document.getElementById('sp-barcode').value.trim(),
        imageUrl: picUrl,
        description: document.getElementById('sp-desc').value.trim(),
        unitCost: Number(document.getElementById('sp-cost').value) || 0,
        landedCost: Number(document.getElementById('sp-landed').value) || 0,
        sellPrice: Number(document.getElementById('sp-price').value) || 0,
        minMarginPct: Number(document.getElementById('sp-min-margin').value) || 0,
        reorderPoint: Number(document.getElementById('sp-reorder').value) || 0,
        supplier: document.getElementById('sp-supplier').value.trim(),
        lastPurchaseDate: document.getElementById('sp-last-purch').value,
        unitLabel: document.getElementById('sp-unit-label').value.trim() || 'units',
        stockByLocation: stockMap
      };
      const addToCat = document.getElementById('sp-add-to-catalog').checked;
      updateSupply(function (s, d) {
        const idx = s.products.findIndex(function (x) { return x.id === prodObj.id; });
        if (idx >= 0) {
          s.products[idx] = Object.assign({}, s.products[idx], prodObj);
          logAudit(s, d, 'Product Updated', prodObj.name, `Total stock: ${getOnHandForLocation(prodObj, 'all')}`);
        } else {
          s.products.push(prodObj);
          logAudit(s, d, 'Product Added', prodObj.name, `Initial stock: ${getOnHandForLocation(prodObj, 'all')}`, getOnHandForLocation(prodObj, 'all'));
        }
        if (addToCat) {
          const cIdx = s.catalog.findIndex(function (c) {
            return c.productId === prodObj.id || (prodObj.sku && c.sku && c.sku === prodObj.sku);
          });
          const catEntry = {
            id: cIdx >= 0 ? s.catalog[cIdx].id : store.uid('cat'),
            productId: prodObj.id,
            name: prodObj.name,
            madeBy: prodObj.madeBy,
            category: prodObj.category,
            sku: prodObj.sku,
            price: prodObj.sellPrice,
            unit: prodObj.unitLabel,
            imageUrl: prodObj.imageUrl,
            description: prodObj.description
          };
          if (cIdx >= 0) s.catalog[cIdx] = Object.assign({}, s.catalog[cIdx], catEntry);
          else s.catalog.unshift(catEntry);
        }
      });
      toast(id ? 'Product updated!' : 'Product added to inventory!');
      closeProdModal();
      clearProductForm();
      renderAll();
      maybeAutoBackupToSheets();
    });

    ['sup-inv-search', 'sup-inv-filter-loc', 'sup-inv-filter-cat'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function () { renderInventoryTab(getSupply()); });
      document.getElementById(id).addEventListener('change', function () { renderInventoryTab(getSupply()); });
    });

    document.getElementById('sup-inv-tbody').addEventListener('click', function (e) {
      const adjBtn = e.target.closest('.sp-adj-btn');
      const editBtn = e.target.closest('.sp-edit-btn');
      const delBtn = e.target.closest('.sp-del-btn');
      if ((adjBtn || editBtn || delBtn) && !isOwnerUser()) {
        toast('Owner access required to edit inventory products.');
        return;
      }
      const s = getSupply();
      if (adjBtn) {
        const prod = s.products.find(function (p) { return p.id === adjBtn.dataset.id; });
        if (!prod) return;
        const locId = (s.locations[0] && s.locations[0].id) || 'loc_main';
        const curQty = Number((prod.stockByLocation || {})[locId]) || 0;
        const deltaStr = prompt(`Adjust "${prod.name}" stock at ${s.locations[0].name} (current: ${curQty}). Enter + or - number:`, '0');
        if (deltaStr === null) return;
        const delta = Number(deltaStr);
        if (!delta) return;
        const reason = prompt('Reason (damage, return, audit):', 'Manual adjustment') || 'Manual adjustment';
        updateSupply(function (sup, d) {
          const item = sup.products.find(function (p) { return p.id === prod.id; });
          if (!item.stockByLocation) item.stockByLocation = {};
          item.stockByLocation[locId] = Math.max(0, (Number(item.stockByLocation[locId]) || 0) + delta);
          logAudit(sup, d, 'Stock Adjustment', item.name, `${reason} @ ${sup.locations[0].name}`, delta);
        });
        renderAll();
      } else if (editBtn) {
        const p = s.products.find(function (x) { return x.id === editBtn.dataset.id; });
        if (!p) return;
        document.getElementById('sp-id').value = p.id;
        document.getElementById('sp-sku').value = p.sku || '';
        document.getElementById('sp-name').value = p.name || '';
        document.getElementById('sp-made-by').value = p.madeBy || '';
        document.getElementById('sp-cat').value = p.category || 'Fertilizer';
        document.getElementById('sp-barcode').value = p.barcode || '';
        tempSpImgData = (p.imageUrl && p.imageUrl.startsWith('data:')) ? p.imageUrl : '';
        document.getElementById('sp-img-url').value = (p.imageUrl && !p.imageUrl.startsWith('data:')) ? p.imageUrl : '';
        renderImgPreview('sp-img-preview', p.imageUrl || '');
        document.getElementById('sp-desc').value = p.description || '';
        document.getElementById('sp-cost').value = p.unitCost || 0;
        document.getElementById('sp-landed').value = p.landedCost || 0;
        document.getElementById('sp-price').value = p.sellPrice || 0;
        document.getElementById('sp-min-margin').value = p.minMarginPct || 0;
        document.getElementById('sp-reorder').value = p.reorderPoint || 0;
        document.getElementById('sp-supplier').value = p.supplier || '';
        document.getElementById('sp-last-purch').value = p.lastPurchaseDate || '';
        document.getElementById('sp-unit-label').value = p.unitLabel || 'units';
        document.getElementById('sup-prod-form-title').textContent = `Editing: ${p.name}`;
        renderInventoryTab(s);
        updateProductMarginPreview();
        openProdModal();
      } else if (delBtn) {
        if (!confirm('Delete this product from catalog?')) return;
        updateSupply(function (sup, d) {
          const item = sup.products.find(function (x) { return x.id === delBtn.dataset.id; });
          sup.products = sup.products.filter(function (x) { return x.id !== delBtn.dataset.id; });
          if (item) logAudit(sup, d, 'Product Deleted', item.name, 'Removed from catalog');
        });
        renderAll();
      }
    });

    /* CSV Import & Export */
    document.getElementById('sup-csv-export').addEventListener('click', function () {
      const s = getSupply();
      const rows = [['SKU', 'Name', 'Category', 'OnHand', 'UnitCost', 'LandedCost', 'SellPrice', 'MinMarginPct', 'ReorderPoint', 'Supplier', 'LastPurchaseDate']];
      s.products.forEach(function (p) {
        rows.push([p.sku, p.name, p.category, getOnHandForLocation(p, 'all'), p.unitCost, p.landedCost, p.sellPrice, p.minMarginPct, p.reorderPoint, p.supplier, p.lastPurchaseDate || '']);
      });
      const csv = rows.map(function (r) { return r.map(function (v) { return `"${String(v == null ? '' : v).replace(/"/g, '""')}"`; }).join(','); }).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `lgds-inventory-${store.todayISO(0)}.csv`;
      a.click();
    });

    document.getElementById('sup-csv-import').addEventListener('change', function (e) {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = function () {
        const lines = String(reader.result || '').split(/\r?\n/).filter(Boolean);
        if (lines.length < 2) return;
        let imported = 0;
        updateSupply(function (s, d) {
          const locId = (s.locations[0] && s.locations[0].id) || 'loc_main';
          for (let i = 1; i < lines.length; i++) {
            const cols = lines[i].split(',').map(function (c) { return c.replace(/^"|"$/g, '').trim(); });
            if (!cols[1]) continue;
            const qty = Math.max(0, Number(cols[3]) || 0);
            const st = {};
            st[locId] = qty;
            s.products.push({
              id: store.uid('sp'),
              sku: cols[0] || ('SKU-' + i),
              name: cols[1],
              category: cols[2] || 'Fertilizer',
              unitCost: Number(cols[4]) || 0,
              landedCost: Number(cols[5]) || Number(cols[4]) || 0,
              sellPrice: Number(cols[6]) || 0,
              minMarginPct: Number(cols[7]) || 20,
              reorderPoint: Number(cols[8]) || 5,
              supplier: cols[9] || '',
              lastPurchaseDate: cols[10] || '',
              unitLabel: 'units',
              stockByLocation: st
            });
            imported++;
          }
          if (imported) logAudit(s, d, 'CSV Import', `${imported} products`, file.name);
        });
        toast(`Imported ${imported} products!`);
        renderAll();
      };
      reader.readAsText(file);
    });

    /* Order Entry */
    document.getElementById('no-location').addEventListener('change', function () {
      populateOrderDropdowns(getSupply());
    });

    document.getElementById('no-customer').addEventListener('change', function (e) {
      const c = getSupply().customers.find(function (x) { return x.id === e.target.value; });
      if (c) {
        document.getElementById('no-discount-pct').value = c.discountPct || 0;
        if (c.payMethod) document.getElementById('no-pay-method').value = c.payMethod;
        renderDraftOrderLines();
      }
    });

    function checkLineMarginWarning() {
      const pid = document.getElementById('no-item-prod').value;
      const p = getSupply().products.find(function (x) { return x.id === pid; });
      const warnEl = document.getElementById('no-margin-warning');
      if (!p) { warnEl.textContent = ''; return; }
      const price = Number(document.getElementById('no-item-price').value) || 0;
      const cost = Number(p.landedCost) || Number(p.unitCost) || 0;
      const m = price > 0 ? ((price - cost) / price) * 100 : -100;
      warnEl.textContent = m < (Number(p.minMarginPct) || 0)
        ? `⚠️ Warning: Price ${u.money(price)} yields ${m.toFixed(1)}% margin (minimum target: ${p.minMarginPct || 0}%, landed cost: ${u.money(cost)}).`
        : '';
    }

    document.getElementById('no-item-prod').addEventListener('change', function (e) {
      const p = getSupply().products.find(function (x) { return x.id === e.target.value; });
      if (!p) return;
      document.getElementById('no-item-price').value = Number(p.sellPrice || 0).toFixed(2);
      checkLineMarginWarning();
    });
    document.getElementById('no-item-qty').addEventListener('input', function (e) {
      document.getElementById('no-item-loaded').value = e.target.value;
    });
    document.getElementById('no-item-price').addEventListener('input', checkLineMarginWarning);

    document.getElementById('no-add-line-btn').addEventListener('click', function () {
      const pid = document.getElementById('no-item-prod').value;
      const p = getSupply().products.find(function (x) { return x.id === pid; });
      if (!p) { toast('Select a product first.'); return; }
      draftOrderLines.push({
        productId: p.id,
        sku: p.sku,
        barcode: p.barcode || '',
        name: p.name,
        qtyOrdered: Math.max(0.01, Number(document.getElementById('no-item-qty').value) || 1),
        qtyLoaded: Math.max(0, Number(document.getElementById('no-item-loaded').value) || 0),
        unitPrice: Math.max(0, Number(document.getElementById('no-item-price').value) || 0),
        unitCost: Number(p.landedCost) || Number(p.unitCost) || 0,
        minMarginPct: Number(p.minMarginPct) || 0
      });
      renderDraftOrderLines();
    });

    document.getElementById('no-lines-wrap').addEventListener('click', function (e) {
      const btn = e.target.closest('.no-del-line');
      if (!btn) return;
      draftOrderLines.splice(Number(btn.dataset.idx), 1);
      renderDraftOrderLines();
    });

    ['no-discount-pct', 'no-delivery-fee'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', renderDraftOrderLines);
    });

    document.getElementById('no-preview-cust-btn').addEventListener('click', function () {
      openOrderDocModal(readDraftOrderObject(), 'customer');
    });
    document.getElementById('no-preview-load-btn').addEventListener('click', function () {
      openOrderDocModal(readDraftOrderObject(), 'loader');
    });

    function clearOrderForm() {
      document.getElementById('no-id').value = '';
      document.getElementById('no-customer').value = '';
      document.getElementById('no-notes').value = '';
      document.getElementById('no-driver').value = '';
      document.getElementById('no-delivery-fee').value = '0.00';
      document.getElementById('no-discount-pct').value = '0';
      document.getElementById('no-status').value = 'confirmed';
      document.getElementById('no-pay-status').value = 'unpaid';
      document.getElementById('no-form-title').textContent = '🛒 Create Customer Sales Order';
      draftOrderLines = [];
      renderDraftOrderLines();
    }
    document.getElementById('no-clear-btn').addEventListener('click', clearOrderForm);

    document.getElementById('sup-order-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!draftOrderLines.length) {
        toast('Add at least one item to the order.');
        return;
      }
      const ordObj = readDraftOrderObject();
      updateSupply(function (s, d) {
        const idx = s.orders.findIndex(function (x) { return x.id === ordObj.id; });
        if (idx >= 0) {
          const updated = Object.assign({}, s.orders[idx], ordObj);
          reconcileOrderInventory(s, d, updated, updated.status === 'cancelled');
          s.orders[idx] = updated;
          logAudit(s, d, 'Order Edited', updated.orderNumber, `${updated.customerName} (${updated.status})`);
        } else {
          ordObj.deductedLines = [];
          reconcileOrderInventory(s, d, ordObj, ordObj.status === 'cancelled');
          s.orders.unshift(ordObj);
          logAudit(s, d, 'Order Created', ordObj.orderNumber, `${ordObj.customerName} (${u.money(calcOrderMetrics(ordObj).revenue)})`);
        }
      });
      toast(`${ordObj.orderNumber} saved — stock deducted & analytics updated!`);
      clearOrderForm();
      renderAll();
      switchSubTab('orders');
      maybeAutoBackupToSheets();
    });

    /* Orders Tracking Listeners */
    ['ord-search', 'ord-filter-status', 'ord-filter-pay', 'ord-filter-rep'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function () { renderOrdersTab(getSupply()); });
      document.getElementById(id).addEventListener('change', function () { renderOrdersTab(getSupply()); });
    });

    document.getElementById('ord-tbody').addEventListener('change', function (e) {
      if (!e.target.classList.contains('ord-status-sel')) return;
      const oid = e.target.dataset.id;
      const nextStatus = e.target.value;
      updateSupply(function (s, d) {
        const ord = s.orders.find(function (x) { return x.id === oid; });
        if (!ord) return;
        reconcileOrderInventory(s, d, ord, nextStatus === 'cancelled');
        ord.status = nextStatus;
        logAudit(s, d, 'Order Status', ord.orderNumber, `Changed to ${nextStatus}`);
      });
      toast('Order status & inventory updated!');
      renderAll();
    });

    document.getElementById('ord-tbody').addEventListener('click', function (e) {
      const payBtn = e.target.closest('.ord-pay-btn');
      const custDocBtn = e.target.closest('.ord-cust-doc');
      const loadDocBtn = e.target.closest('.ord-load-doc');
      const editBtn = e.target.closest('.ord-edit-btn');
      const delBtn = e.target.closest('.ord-del-btn');
      const s = getSupply();

      if (payBtn) {
        updateSupply(function (sup, d) {
          const ord = sup.orders.find(function (x) { return x.id === payBtn.dataset.id; });
          if (!ord) return;
          ord.payStatus = ord.payStatus === 'paid' ? 'unpaid' : 'paid';
          logAudit(sup, d, 'Payment Toggle', ord.orderNumber, `Marked ${ord.payStatus}`);
        });
        renderAll();
      } else if (custDocBtn) {
        const ord = s.orders.find(function (x) { return x.id === custDocBtn.dataset.id; });
        if (ord) openOrderDocModal(ord, 'customer');
      } else if (loadDocBtn) {
        const ord = s.orders.find(function (x) { return x.id === loadDocBtn.dataset.id; });
        if (ord) openOrderDocModal(ord, 'loader');
      } else if (editBtn) {
        const o = s.orders.find(function (x) { return x.id === editBtn.dataset.id; });
        if (!o) return;
        document.getElementById('no-id').value = o.id;
        document.getElementById('no-customer').value = o.customerId || '';
        document.getElementById('no-salesman').value = o.salesmanId || '';
        document.getElementById('no-location').value = o.locationId || '';
        document.getElementById('no-date').value = o.date || store.todayISO(0);
        document.getElementById('no-fulfillment').value = o.fulfillment || 'pickup';
        document.getElementById('no-delivery-date').value = o.deliveryDate || '';
        document.getElementById('no-driver').value = o.driver || '';
        document.getElementById('no-delivery-fee').value = o.deliveryFee || 0;
        document.getElementById('no-discount-pct').value = o.discountPct || 0;
        document.getElementById('no-status').value = o.status || 'confirmed';
        document.getElementById('no-pay-status').value = o.payStatus || 'unpaid';
        document.getElementById('no-pay-method').value = o.payMethod || 'Invoice / Net 30';
        document.getElementById('no-notes').value = o.notes || '';
        draftOrderLines = (o.lines || []).map(function (l) { return Object.assign({}, l); });
        document.getElementById('no-form-title').textContent = `Editing Order ${o.orderNumber}`;
        renderDraftOrderLines();
        switchSubTab('new-order');
      } else if (delBtn) {
        if (!confirm('Delete this order and restore deducted stock?')) return;
        updateSupply(function (sup, d) {
          const ord = sup.orders.find(function (x) { return x.id === delBtn.dataset.id; });
          if (ord) {
            reconcileOrderInventory(sup, d, ord, true);
            logAudit(sup, d, 'Order Deleted', ord.orderNumber, ord.customerName);
          }
          sup.orders = sup.orders.filter(function (x) { return x.id !== delBtn.dataset.id; });
        });
        renderAll();
      }
    });

    /* Purchasing & Receiving */
    document.getElementById('po-item-prod').addEventListener('change', function (e) {
      const p = getSupply().products.find(function (x) { return x.id === e.target.value; });
      if (p) document.getElementById('po-item-cost').value = Number(p.unitCost || 0).toFixed(2);
    });
    document.getElementById('po-add-line-btn').addEventListener('click', function () {
      const p = getSupply().products.find(function (x) { return x.id === document.getElementById('po-item-prod').value; });
      if (!p) { toast('Select a product first.'); return; }
      draftPOLines.push({
        productId: p.id,
        sku: p.sku,
        name: p.name,
        qty: Math.max(1, Number(document.getElementById('po-item-qty').value) || 1),
        unitCost: Math.max(0, Number(document.getElementById('po-item-cost').value) || 0)
      });
      renderDraftPOLines();
    });
    document.getElementById('po-lines-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.po-del-line');
      if (!btn) return;
      draftPOLines.splice(Number(btn.dataset.idx), 1);
      renderDraftPOLines();
    });
    document.getElementById('sup-po-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!draftPOLines.length) { toast('Add at least one purchased item.'); return; }
      const locSel = document.getElementById('po-location');
      const po = {
        id: store.uid('po'),
        supplier: document.getElementById('po-supplier').value.trim(),
        invoiceNumber: document.getElementById('po-invoice').value.trim(),
        locationId: locSel.value,
        locationName: locSel.options[locSel.selectedIndex] ? locSel.options[locSel.selectedIndex].text : 'Main',
        orderDate: document.getElementById('po-order-date').value || store.todayISO(0),
        arrivalDate: document.getElementById('po-arrival-date').value,
        freightCost: Math.max(0, Number(document.getElementById('po-freight').value) || 0),
        lines: draftPOLines.slice(),
        received: false
      };
      const receiveNow = document.getElementById('po-receive-now').checked;
      updateSupply(function (s, d) {
        if (receiveNow) applyPOReceipt(s, d, po);
        s.purchases.unshift(po);
      });
      draftPOLines = [];
      document.getElementById('po-supplier').value = '';
      document.getElementById('po-invoice').value = '';
      document.getElementById('po-freight').value = '0';
      toast(receiveNow ? 'Purchase saved & inventory restocked!' : 'Purchase order logged!');
      renderAll();
    });
    document.getElementById('po-tbody').addEventListener('click', function (e) {
      const recBtn = e.target.closest('.po-receive-btn');
      const delBtn = e.target.closest('.po-del-btn');
      if (recBtn) {
        updateSupply(function (s, d) {
          const po = s.purchases.find(function (x) { return x.id === recBtn.dataset.id; });
          if (po) applyPOReceipt(s, d, po);
        });
        toast('Stock received into warehouse!');
        renderAll();
      } else if (delBtn) {
        if (!confirm('Delete this purchase record?')) return;
        updateSupply(function (s) {
          s.purchases = s.purchases.filter(function (x) { return x.id !== delBtn.dataset.id; });
        });
        renderAll();
      }
    });

    /* Customers & Salesmen */
    document.getElementById('sc-search').addEventListener('input', function () { renderCustomersTab(getSupply()); });
    if (document.getElementById('sc-filter-type')) {
      document.getElementById('sc-filter-type').addEventListener('change', function () { renderCustomersTab(getSupply()); });
    }
    document.getElementById('sc-clear-btn').addEventListener('click', function () {
      document.getElementById('sc-id').value = '';
      document.getElementById('sc-name').value = '';
      document.getElementById('sc-type').value = 'LLC / Contractor';
      document.getElementById('sc-contact').value = '';
      document.getElementById('sc-phone').value = '';
      document.getElementById('sc-email').value = '';
      document.getElementById('sc-address').value = '';
      document.getElementById('sc-discount').value = '0';
      document.getElementById('sc-clear-btn').style.display = 'none';
    });
    document.getElementById('sup-cust-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('sc-id').value || store.uid('sc');
      const cust = {
        id: id,
        name: document.getElementById('sc-name').value.trim(),
        clientType: document.getElementById('sc-type').value,
        contact: document.getElementById('sc-contact').value.trim(),
        phone: document.getElementById('sc-phone').value.trim(),
        email: document.getElementById('sc-email').value.trim(),
        payMethod: document.getElementById('sc-pay').value,
        discountPct: Number(document.getElementById('sc-discount').value) || 0,
        address: document.getElementById('sc-address').value.trim()
      };
      updateSupply(function (s) {
        const idx = s.customers.findIndex(function (x) { return x.id === id; });
        if (idx >= 0) s.customers[idx] = cust;
        else s.customers.push(cust);
      });
      document.getElementById('sc-clear-btn').click();
      toast('Customer saved!');
      renderAll();
    });
    document.getElementById('sc-list').addEventListener('click', function (e) {
      const editBtn = e.target.closest('.sc-edit-btn');
      const delBtn = e.target.closest('.sc-del-btn');
      if (editBtn) {
        const c = getSupply().customers.find(function (x) { return x.id === editBtn.dataset.id; });
        if (!c) return;
        document.getElementById('sc-id').value = c.id;
        document.getElementById('sc-name').value = c.name || '';
        document.getElementById('sc-type').value = c.clientType || 'LLC / Contractor';
        document.getElementById('sc-contact').value = c.contact || '';
        document.getElementById('sc-phone').value = c.phone || '';
        document.getElementById('sc-email').value = c.email || '';
        document.getElementById('sc-pay').value = c.payMethod || 'Invoice / Net 30';
        document.getElementById('sc-discount').value = c.discountPct || 0;
        document.getElementById('sc-address').value = c.address || '';
        document.getElementById('sc-clear-btn').style.display = 'inline-flex';
      } else if (delBtn) {
        if (!confirm('Delete this customer?')) return;
        updateSupply(function (s) { s.customers = s.customers.filter(function (x) { return x.id !== delBtn.dataset.id; }); });
        renderAll();
      }
    });

    document.getElementById('sr-clear-btn').addEventListener('click', function () {
      document.getElementById('sr-id').value = '';
      document.getElementById('sr-name').value = '';
      document.getElementById('sr-clear-btn').style.display = 'none';
    });
    document.getElementById('sup-rep-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('sr-id').value || store.uid('rep');
      const rep = {
        id: id,
        name: document.getElementById('sr-name').value.trim(),
        monthGoal: Number(document.getElementById('sr-month-goal').value) || 0,
        yearGoal: Number(document.getElementById('sr-year-goal').value) || 0,
        profitGoal: Number(document.getElementById('sr-profit-goal').value) || 0
      };
      updateSupply(function (s) {
        const idx = s.salesmen.findIndex(function (x) { return x.id === id; });
        if (idx >= 0) s.salesmen[idx] = rep;
        else s.salesmen.push(rep);
      });
      document.getElementById('sr-clear-btn').click();
      toast('Salesman goal saved!');
      renderAll();
    });
    document.getElementById('sr-list').addEventListener('click', function (e) {
      const editBtn = e.target.closest('.sr-edit-btn');
      const delBtn = e.target.closest('.sr-del-btn');
      if (editBtn) {
        const r = getSupply().salesmen.find(function (x) { return x.id === editBtn.dataset.id; });
        if (!r) return;
        document.getElementById('sr-id').value = r.id;
        document.getElementById('sr-name').value = r.name || '';
        document.getElementById('sr-month-goal').value = r.monthGoal || 0;
        document.getElementById('sr-year-goal').value = r.yearGoal || 0;
        document.getElementById('sr-profit-goal').value = r.profitGoal || 0;
        document.getElementById('sr-clear-btn').style.display = 'inline-flex';
      } else if (delBtn) {
        if (!confirm('Remove this salesman?')) return;
        updateSupply(function (s) { s.salesmen = s.salesmen.filter(function (x) { return x.id !== delBtn.dataset.id; }); });
        renderAll();
      }
    });

    /* Reports & CSV Export */
    document.getElementById('rep-sup-period').addEventListener('change', function () { renderReportsTab(getSupply()); });
    function downloadSalesCSV() {
      const s = getSupply();
      const rows = [['OrderNumber', 'Date', 'Customer', 'Salesman', 'Store', 'Status', 'PayStatus', 'Revenue', 'COGS', 'GrossProfit', 'MarginPct']];
      s.orders.forEach(function (o) {
        const m = calcOrderMetrics(o);
        rows.push([o.orderNumber, o.date, o.customerName, o.salesmanName, o.locationName, o.status, o.payStatus, m.revenue.toFixed(2), m.cogs.toFixed(2), m.profit.toFixed(2), m.marginPct.toFixed(1)]);
      });
      const csv = rows.map(function (r) { return r.map(function (v) { return `"${String(v == null ? '' : v).replace(/"/g, '""')}"`; }).join(','); }).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `lgds-sales-profit-${store.todayISO(0)}.csv`;
      a.click();
    }
    document.getElementById('sup-export-all-csv').addEventListener('click', downloadSalesCSV);
    document.getElementById('rep-sup-csv').addEventListener('click', downloadSalesCSV);

    /* ======================== CATALOG EVENT LISTENERS ======================== */
    function clearCatalogForm() {
      document.getElementById('cat-id').value = '';
      document.getElementById('cat-name').value = '';
      document.getElementById('cat-made-by').value = '';
      document.getElementById('cat-category').value = 'Pesticides';
      document.getElementById('cat-sku').value = '';
      document.getElementById('cat-price').value = '0.00';
      document.getElementById('cat-unit').value = 'unit';
      document.getElementById('cat-img-file').value = '';
      document.getElementById('cat-img-url').value = '';
      document.getElementById('cat-desc').value = '';
      tempCatImgData = '';
      renderImgPreview('cat-img-preview', '');
      document.getElementById('cat-modal-title').textContent = '➕ Add Catalog Product';
    }
    function openCatModal() {
      const m = document.getElementById('cat-item-modal');
      if (m) m.classList.add('open');
    }
    function closeCatModal() {
      const m = document.getElementById('cat-item-modal');
      if (m) m.classList.remove('open');
    }

    document.getElementById('cat-img-file').addEventListener('change', function (e) {
      const f = e.target.files[0];
      if (!f) return;
      compressImageFile(f, function (dataUrl) {
        tempCatImgData = dataUrl;
        document.getElementById('cat-img-url').value = '';
        renderImgPreview('cat-img-preview', dataUrl);
      });
    });
    document.getElementById('cat-img-url').addEventListener('input', function () {
      const val = this.value.trim();
      if (val) tempCatImgData = '';
      renderImgPreview('cat-img-preview', val || tempCatImgData);
    });
    document.getElementById('cat-img-clear').addEventListener('click', function () {
      tempCatImgData = '';
      document.getElementById('cat-img-file').value = '';
      document.getElementById('cat-img-url').value = '';
      renderImgPreview('cat-img-preview', '');
    });

    document.getElementById('cat-open-add-btn').addEventListener('click', function () {
      if (!isOwnerUser()) { toast('Only the owner can add products to the catalog.'); return; }
      clearCatalogForm();
      openCatModal();
    });
    document.getElementById('cat-modal-close').addEventListener('click', function () {
      closeCatModal();
      clearCatalogForm();
    });
    document.getElementById('cat-item-modal').addEventListener('click', function (e) {
      if (e.target === document.getElementById('cat-item-modal')) {
        closeCatModal();
        clearCatalogForm();
      }
    });

    document.getElementById('cat-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!isOwnerUser()) { toast('Owner access required to add or edit catalog items.'); return; }
      const id = document.getElementById('cat-id').value;
      const itemObj = {
        id: id || store.uid('cat'),
        name: document.getElementById('cat-name').value.trim(),
        madeBy: document.getElementById('cat-made-by').value.trim(),
        category: document.getElementById('cat-category').value,
        sku: document.getElementById('cat-sku').value.trim(),
        price: Number(document.getElementById('cat-price').value) || 0,
        unit: document.getElementById('cat-unit').value.trim() || 'unit',
        imageUrl: tempCatImgData || document.getElementById('cat-img-url').value.trim(),
        description: document.getElementById('cat-desc').value.trim()
      };
      updateSupply(function (s, d) {
        const idx = s.catalog.findIndex(function (x) { return x.id === itemObj.id; });
        if (idx >= 0) {
          s.catalog[idx] = Object.assign({}, s.catalog[idx], itemObj);
          logAudit(s, d, 'Catalog Updated', itemObj.name, `Made By: ${itemObj.madeBy}`);
        } else {
          s.catalog.unshift(itemObj);
          logAudit(s, d, 'Catalog Added', itemObj.name, `Made By: ${itemObj.madeBy}`);
        }
      });
      toast(id ? 'Catalog product updated!' : 'Product added to catalog!');
      closeCatModal();
      clearCatalogForm();
      renderCatalogTab(getSupply());
    });

    document.getElementById('cat-sync-inv-btn').addEventListener('click', function () {
      if (!isOwnerUser()) { toast('Only the owner can sync products into the catalog.'); return; }
      let added = 0;
      let updated = 0;
      updateSupply(function (s, d) {
        s.products.forEach(function (p) {
          const idx = s.catalog.findIndex(function (c) {
            return c.productId === p.id || (p.sku && c.sku && c.sku === p.sku);
          });
          if (idx >= 0) {
            s.catalog[idx] = Object.assign({}, s.catalog[idx], {
              productId: p.id,
              name: p.name,
              madeBy: p.madeBy || s.catalog[idx].madeBy || '',
              category: p.category || s.catalog[idx].category || 'Other',
              sku: p.sku || s.catalog[idx].sku || '',
              price: p.sellPrice != null ? p.sellPrice : s.catalog[idx].price,
              unit: p.unitLabel || s.catalog[idx].unit || 'unit',
              imageUrl: p.imageUrl || s.catalog[idx].imageUrl || '',
              description: p.description || s.catalog[idx].description || ''
            });
            updated += 1;
          } else {
            s.catalog.push({
              id: store.uid('cat'),
              productId: p.id,
              name: p.name,
              madeBy: p.madeBy || '',
              category: p.category || 'Other',
              sku: p.sku || '',
              price: p.sellPrice || 0,
              unit: p.unitLabel || 'unit',
              imageUrl: p.imageUrl || '',
              description: p.description || ''
            });
            added += 1;
          }
        });
        logAudit(s, d, 'Catalog Synced', `${added} added, ${updated} updated`, 'Synced from Inventory');
      });
      renderCatalogTab(getSupply());
      toast(`Synced inventory to catalog (${added} new, ${updated} updated)!`);
    });

    ['cat-filter-type', 'cat-search'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function () { renderCatalogTab(getSupply()); });
      document.getElementById(id).addEventListener('change', function () { renderCatalogTab(getSupply()); });
    });

    document.getElementById('cat-select-visible-btn').addEventListener('click', function () {
      document.querySelectorAll('#cat-grid .cat-select-cb').forEach(function (cb) {
        selectedCatalogIds.add(cb.dataset.id);
      });
      renderCatalogTab(getSupply());
    });
    document.getElementById('cat-clear-sel-btn').addEventListener('click', function () {
      selectedCatalogIds.clear();
      renderCatalogTab(getSupply());
    });
    document.getElementById('cat-open-send-btn').addEventListener('click', openSendCatalogModal);

    document.getElementById('cat-grid').addEventListener('change', function (e) {
      const cb = e.target.closest('.cat-select-cb');
      if (!cb) return;
      if (cb.checked) selectedCatalogIds.add(cb.dataset.id);
      else selectedCatalogIds.delete(cb.dataset.id);
      renderCatalogTab(getSupply());
    });

    document.getElementById('cat-grid').addEventListener('click', function (e) {
      const editBtn = e.target.closest('.cat-edit-btn');
      const delBtn = e.target.closest('.cat-del-btn');
      if (!editBtn && !delBtn) return;
      if (!isOwnerUser()) { toast('Owner access required.'); return; }
      const s = getSupply();
      if (editBtn) {
        const item = s.catalog.find(function (x) { return x.id === editBtn.dataset.id; });
        if (!item) return;
        document.getElementById('cat-id').value = item.id;
        document.getElementById('cat-name').value = item.name || '';
        document.getElementById('cat-made-by').value = item.madeBy || '';
        document.getElementById('cat-category').value = item.category || 'Pesticides';
        document.getElementById('cat-sku').value = item.sku || '';
        document.getElementById('cat-price').value = Number(item.price) || 0;
        document.getElementById('cat-unit').value = item.unit || 'unit';
        tempCatImgData = (item.imageUrl && item.imageUrl.startsWith('data:')) ? item.imageUrl : '';
        document.getElementById('cat-img-url').value = (item.imageUrl && !item.imageUrl.startsWith('data:')) ? item.imageUrl : '';
        renderImgPreview('cat-img-preview', item.imageUrl || '');
        document.getElementById('cat-desc').value = item.description || '';
        document.getElementById('cat-modal-title').textContent = `Editing: ${item.name}`;
        openCatModal();
      } else if (delBtn) {
        if (!confirm('Remove this item from Catalog?')) return;
        selectedCatalogIds.delete(delBtn.dataset.id);
        updateSupply(function (sup, d) {
          const item = sup.catalog.find(function (x) { return x.id === delBtn.dataset.id; });
          sup.catalog = sup.catalog.filter(function (x) { return x.id !== delBtn.dataset.id; });
          if (item) logAudit(sup, d, 'Catalog Deleted', item.name, 'Removed from catalog');
        });
        renderCatalogTab(getSupply());
      }
    });
  });
})();
