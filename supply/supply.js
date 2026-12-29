(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let activeSubTab = 'dashboard';
  let draftOrderLines = [];
  let draftPOLines = [];

  function ensureSupplyStructure(d) {
    if (!d.supply || typeof d.supply !== 'object') d.supply = {};
    const s = d.supply;
    if (!Array.isArray(s.locations) || !s.locations.length) {
      s.locations = [{ id: 'loc_main', name: 'Main Warehouse', address: '' }];
    }
    if (!Array.isArray(s.products)) s.products = [];
    if (!Array.isArray(s.customers)) s.customers = [];
    if (!Array.isArray(s.salesmen)) s.salesmen = [];
    if (!Array.isArray(s.orders)) s.orders = [];
    if (!Array.isArray(s.purchases)) s.purchases = [];
    if (!Array.isArray(s.auditLogs)) s.auditLogs = [];
    return s;
  }

  function getSupply() {
    const d = store.load();
    return ensureSupplyStructure(d);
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

  function getOnHandTotal(prod) {
    const map = prod.stockByLocation || {};
    return Object.keys(map).reduce(function (sum, k) { return sum + (Number(map[k]) || 0); }, 0);
  }

  function getReservedForProduct(prodId, orders) {
    return (orders || []).reduce(function (sum, ord) {
      if (ord.status === 'delivered' || ord.status === 'invoiced' || ord.status === 'cancelled' || ord.stockDeducted) {
        return sum;
      }
      const lineSum = (ord.lines || []).reduce(function (ls, ln) {
        return ln.productId === prodId ? ls + (Number(ln.qtyOrdered) || 0) : ls;
      }, 0);
      return sum + lineSum;
    }, 0);
  }

  function getSoldForProduct(prodId, orders) {
    return (orders || []).reduce(function (sum, ord) {
      if (ord.status === 'cancelled') return sum;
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

  function switchSubTab(key) {
    activeSubTab = key;
    document.querySelectorAll('#supply-subnav button').forEach(function (b) {
      b.classList.toggle('active', b.dataset.stab === key);
    });
    document.querySelectorAll('.supply-panel').forEach(function (p) {
      p.classList.toggle('active', p.id === `stab-${key}`);
    });
  }

  /* ======================== STOCK RESERVATION & DEDUCTION ======================== */
  function syncOrderStockState(s, d, order, nextStatus) {
    const shouldDeduct = nextStatus === 'delivered' || nextStatus === 'invoiced';
    const locId = order.locationId || (s.locations[0] && s.locations[0].id) || 'loc_main';

    if (shouldDeduct && !order.stockDeducted) {
      (order.lines || []).forEach(function (ln) {
        const prod = s.products.find(function (p) { return p.id === ln.productId; });
        if (!prod) return;
        if (!prod.stockByLocation) prod.stockByLocation = {};
        const deductQty = Number(ln.qtyLoaded) > 0 ? Number(ln.qtyLoaded) : Number(ln.qtyOrdered) || 0;
        prod.stockByLocation[locId] = Math.max(0, (Number(prod.stockByLocation[locId]) || 0) - deductQty);
        logAudit(s, d, 'Sale Fulfilled', prod.name, `Order ${order.orderNumber} (${order.customerName})`, -deductQty);
      });
      order.stockDeducted = true;
    } else if (!shouldDeduct && order.stockDeducted) {
      (order.lines || []).forEach(function (ln) {
        const prod = s.products.find(function (p) { return p.id === ln.productId; });
        if (!prod) return;
        if (!prod.stockByLocation) prod.stockByLocation = {};
        const restoreQty = Number(ln.qtyLoaded) > 0 ? Number(ln.qtyLoaded) : Number(ln.qtyOrdered) || 0;
        prod.stockByLocation[locId] = (Number(prod.stockByLocation[locId]) || 0) + restoreQty;
        logAudit(s, d, 'Stock Restored', prod.name, `Order ${order.orderNumber} status -> ${nextStatus}`, +restoreQty);
      });
      order.stockDeducted = false;
    }
  }

  /* ======================== DASHBOARD RENDER ======================== */
  function renderDashboard(s) {
    const today = store.todayISO(0);
    const curMonth = today.slice(0, 7);
    const curYear = today.slice(0, 4);
    const validOrders = s.orders.filter(function (o) { return o.status !== 'cancelled'; });

    const monthOrders = validOrders.filter(function (o) { return String(o.date || '').startsWith(curMonth); });
    const yearOrders = validOrders.filter(function (o) { return String(o.date || '').startsWith(curYear); });

    const monthRev = monthOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
    const ytdStats = yearOrders.reduce(function (acc, o) {
      const m = calcOrderMetrics(o);
      acc.rev += m.revenue;
      acc.profit += m.profit;
      return acc;
    }, { rev: 0, profit: 0 });
    const ytdMargin = ytdStats.rev > 0 ? (ytdStats.profit / ytdStats.rev) * 100 : 0;

    const unpaidOrders = validOrders.filter(function (o) { return o.payStatus !== 'paid'; });
    const unpaidTotal = unpaidOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
    const openFulfillCount = validOrders.filter(function (o) { return o.status !== 'delivered' && o.status !== 'invoiced'; }).length;

    document.getElementById('dash-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">This Month Sales</div>
        <div class="kpi-value">${u.money(monthRev)}</div>
        <div class="kpi-note">${monthOrders.length} orders in ${curMonth}</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">YTD Gross Profit</div>
        <div class="kpi-value" style="color:var(--primary-text);">${u.money(ytdStats.profit)}</div>
        <div class="kpi-note">${u.money(ytdStats.rev)} revenue • ${ytdMargin.toFixed(1)}% margin</div>
      </div>
      <div class="kpi ${unpaidTotal > 0 ? 'kpi-alert' : ''}">
        <div class="kpi-label">Unpaid Invoices (AR)</div>
        <div class="kpi-value" style="color:${unpaidTotal > 0 ? 'var(--danger)' : 'var(--text)'};">${u.money(unpaidTotal)}</div>
        <div class="kpi-note">${unpaidOrders.length} unpaid/partial order(s)</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Open Fulfillment</div>
        <div class="kpi-value">${openFulfillCount}</div>
        <div class="kpi-note">${s.products.length} SKUs across ${s.locations.length} store(s)</div>
      </div>
    `;

    // Salesman goals summary
    const repsEl = document.getElementById('dash-salesmen-list');
    if (!s.salesmen.length) {
      repsEl.innerHTML = '<div class="empty-state">No salesmen configured yet. Click "Manage Salesmen" to add reps &amp; profit goals.</div>';
    } else {
      repsEl.innerHTML = s.salesmen.map(function (rep) {
        const repOrders = validOrders.filter(function (o) { return o.salesmanId === rep.id && String(o.date || '').startsWith(curYear); });
        const repRev = repOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
        const repProf = repOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).profit; }, 0);
        const repUnpaid = repOrders.filter(function (o) { return o.payStatus !== 'paid'; }).length;
        const pct = rep.yearGoal > 0 ? Math.min(100, Math.round((repRev / rep.yearGoal) * 100)) : 0;
        return `
          <div style="border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.7rem; background:var(--surface-alt);">
            <div class="row" style="justify-content:space-between;">
              <strong>${esc(rep.name)}</strong>
              <span class="small"><strong>${u.money(repRev)}</strong> / ${u.money(rep.yearGoal)} goal (${pct}%)</span>
            </div>
            <div class="progress-bar-wrap"><div class="progress-bar-fill" style="width:${pct}%;"></div></div>
            <div class="small muted" style="margin-top:0.35rem;">
              Profit: <strong>${u.money(repProf)}</strong> (Goal ${u.money(rep.profitGoal)}) • ${repOrders.length} orders • ${repUnpaid} unpaid
            </div>
          </div>
        `;
      }).join('');
    }

    // Invoices summary
    const paidOrders = validOrders.filter(function (o) { return o.payStatus === 'paid'; });
    const paidTotal = paidOrders.reduce(function (sum, o) { return sum + calcOrderMetrics(o).revenue; }, 0);
    document.getElementById('dash-invoices-summary').innerHTML = `
      <div class="result-row"><span>Paid Invoices (${paidOrders.length})</span><strong style="color:var(--primary-text);">${u.money(paidTotal)}</strong></div>
      <div class="result-row"><span>Unpaid / Open Invoices (${unpaidOrders.length})</span><strong style="color:var(--danger);">${u.money(unpaidTotal)}</strong></div>
      <div class="result-row"><span>Pending / Confirmed</span><strong>${validOrders.filter(function (o) { return o.status === 'pending' || o.status === 'confirmed'; }).length}</strong></div>
      <div class="result-row"><span>Ready for Pickup</span><strong>${validOrders.filter(function (o) { return o.status === 'ready'; }).length}</strong></div>
      <div class="result-row"><span>Delivered / Picked Up</span><strong>${validOrders.filter(function (o) { return o.status === 'delivered' || o.status === 'invoiced'; }).length}</strong></div>
    `;

    // Stock alerts
    const lowProds = s.products.filter(function (p) {
      const avail = getOnHandTotal(p) - getReservedForProduct(p.id, s.orders);
      return avail <= (Number(p.reorderPoint) || 0);
    });
    const alertEl = document.getElementById('dash-stock-alerts');
    if (!lowProds.length) {
      alertEl.innerHTML = '<div class="empty-state">All products are above reorder levels!</div>';
    } else {
      alertEl.innerHTML = lowProds.slice(0, 6).map(function (p) {
        const avail = getOnHandTotal(p) - getReservedForProduct(p.id, s.orders);
        return `
          <div class="todo-item" style="justify-content:space-between; border-left:4px solid var(--warn);">
            <div class="small"><strong>${esc(p.name)}</strong> (${esc(p.sku)})<div class="muted">Reorder @ ${p.reorderPoint} • Supplier: ${esc(p.supplier || '—')}</div></div>
            <span class="badge ${avail <= 0 ? 'badge-red' : 'badge-amber'}">${avail} avail</span>
          </div>
        `;
      }).join('');
    }

    // Recent orders
    const recEl = document.getElementById('dash-recent-orders');
    if (!s.orders.length) {
      recEl.innerHTML = '<div class="empty-state">No sales orders entered yet. Click "+ New Order" to start tracking sales &amp; profit.</div>';
    } else {
      recEl.innerHTML = s.orders.slice(0, 5).map(function (o) {
        const m = calcOrderMetrics(o);
        return `
          <div class="todo-item" style="justify-content:space-between;">
            <div class="small">
              <strong>${esc(o.orderNumber)} — ${esc(o.customerName)}</strong>
              <div class="muted">${esc(o.date)} • ${(o.lines || []).length} items • ${esc(o.status)}</div>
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
    // Location pills & filter dropdown & form grid
    document.getElementById('sup-loc-pills').innerHTML = s.locations.map(function (loc) {
      return `
        <span class="badge badge-blue" style="padding:0.35rem 0.65rem; font-size:0.8rem;">
          🏪 ${esc(loc.name)}${loc.address ? ' (' + esc(loc.address) + ')' : ''}
          ${s.locations.length > 1 ? `<button type="button" class="sup-del-loc" data-id="${esc(loc.id)}" style="background:none;border:none;color:inherit;cursor:pointer;margin-left:0.35rem;font-weight:800;">✕</button>` : ''}
        </span>
      `;
    }).join('');

    const locFilterSel = document.getElementById('sup-inv-filter-loc');
    const prevLocFilter = locFilterSel.value || 'all';
    locFilterSel.innerHTML = '<option value="all">All Stores</option>' +
      s.locations.map(function (l) { return `<option value="${esc(l.id)}">${esc(l.name)}</option>`; }).join('');
    locFilterSel.value = prevLocFilter;

    // Render location stock inputs inside Add/Edit product form if empty or count changed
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

    // KPIs
    let totalOnHandCost = 0;
    let totalOnHandRetail = 0;
    let lowCount = 0;
    let totalSoldUnits = 0;
    s.products.forEach(function (p) {
      const onHand = getOnHandTotal(p);
      const res = getReservedForProduct(p.id, s.orders);
      totalOnHandCost += onHand * (Number(p.landedCost) || Number(p.unitCost) || 0);
      totalOnHandRetail += onHand * (Number(p.sellPrice) || 0);
      totalSoldUnits += getSoldForProduct(p.id, s.orders);
      if ((onHand - res) <= (Number(p.reorderPoint) || 0)) lowCount++;
    });

    document.getElementById('sup-inv-kpis').innerHTML = `
      <div class="kpi"><div class="kpi-label">SKUs Tracked</div><div class="kpi-value">${s.products.length}</div><div class="kpi-note">${s.locations.length} store location(s)</div></div>
      <div class="kpi"><div class="kpi-label">Stock Cost Value</div><div class="kpi-value">${u.money(totalOnHandCost)}</div><div class="kpi-note">Retail potential: ${u.money(totalOnHandRetail)}</div></div>
      <div class="kpi"><div class="kpi-label">Total Units Sold</div><div class="kpi-value">${u.fmt(totalSoldUnits, 0)}</div><div class="kpi-note">Across all recorded orders</div></div>
      <div class="kpi"><div class="kpi-label">Low Stock SKUs</div><div class="kpi-value" style="color:${lowCount ? 'var(--warn)' : 'var(--primary)'};">${lowCount}</div><div class="kpi-note">Available ≤ reorder point</div></div>
    `;

    // Table filtering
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
      tbody.innerHTML = '<tr><td colspan="11" style="text-align:center; padding:1.5rem;" class="muted">No products match your filter. Add a product above or import a CSV.</td></tr>';
      return;
    }

    tbody.innerHTML = filtered.map(function (p) {
      const onHand = getOnHandTotal(p);
      const reserved = getReservedForProduct(p.id, s.orders);
      const avail = onHand - reserved;
      const sold = getSoldForProduct(p.id, s.orders);
      const cost = Number(p.landedCost) || Number(p.unitCost) || 0;
      const price = Number(p.sellPrice) || 0;
      const profitUnit = price - cost;
      const marginPct = price > 0 ? (profitUnit / price) * 100 : 0;
      const isLow = avail <= (Number(p.reorderPoint) || 0);

      const locBreakdown = s.locations.map(function (loc) {
        const qty = Number((p.stockByLocation || {})[loc.id]) || 0;
        return `<span class="badge ${qty > 0 ? 'badge-blue' : ''}" style="margin:1px;">${esc(loc.name)}: ${qty}</span>`;
      }).join(' ');

      return `
        <tr>
          <td>
            <strong>${esc(p.name)}</strong>
            <div class="small muted">SKU: ${esc(p.sku)}${p.barcode ? ' • UPC: ' + esc(p.barcode) : ''} • ${esc(p.category)}</div>
          </td>
          <td>${locBreakdown}</td>
          <td class="num"><strong>${onHand}</strong> <span class="small muted">${esc(p.unitLabel || '')}</span></td>
          <td class="num">${reserved}</td>
          <td class="num"><span class="badge ${avail <= 0 ? 'badge-red' : (isLow ? 'badge-amber' : 'badge-green')}">${avail}</span></td>
          <td class="num">${sold}</td>
          <td class="num">${u.money(p.unitCost)}<div class="small muted">Landed: ${u.money(p.landedCost)}</div></td>
          <td class="num"><strong>${u.money(price)}</strong></td>
          <td class="num">
            <strong style="color:${marginPct < (Number(p.minMarginPct) || 0) ? 'var(--danger)' : 'var(--primary-text)'};">${u.money(profitUnit)}</strong>
            <div class="small muted">${marginPct.toFixed(1)}%</div>
          </td>
          <td>
            <div class="small">${esc(p.supplier || '—')}</div>
            <div class="small muted">Min: ${p.reorderPoint || 0} • ${esc(p.lastPurchaseDate || 'No PO')}</div>
          </td>
          <td>
            <div class="row" style="gap:0.25rem;">
              <button type="button" class="btn btn-sm sp-adj-btn" data-id="${esc(p.id)}" title="Quick Stock Adjustment">±</button>
              <button type="button" class="btn btn-sm sp-edit-btn" data-id="${esc(p.id)}">Edit</button>
              <button type="button" class="btn btn-sm btn-danger sp-del-btn" data-id="${esc(p.id)}">✕</button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  }

  function updateProductMarginPreview() {
    const landed = Number(document.getElementById('sp-landed').value) || Number(document.getElementById('sp-cost').value) || 0;
    const price = Number(document.getElementById('sp-price').value) || 0;
    const minM = Number(document.getElementById('sp-min-margin').value) || 0;
    const prof = price - landed;
    const marg = price > 0 ? (prof / price) * 100 : 0;
    const el = document.getElementById('sp-live-margin-preview');
    el.innerHTML = `Gross Profit / Unit: <strong>${u.money(prof)}</strong> • Gross Margin: <strong style="color:${marg < minM ? 'var(--danger)' : 'var(--primary-text)'};">${marg.toFixed(1)}%</strong>` +
      (marg < minM ? ` (⚠️ Below minimum ${minM}% margin!)` : '');
  }

  /* ======================== NEW ORDER & DOCS ======================== */
  function populateOrderDropdowns(s) {
    const custSel = document.getElementById('no-customer');
    const prevC = custSel.value;
    custSel.innerHTML = '<option value="">-- Select Customer --</option>' +
      s.customers.map(function (c) { return `<option value="${esc(c.id)}">${esc(c.name)}${c.discountPct ? ` (${c.discountPct}% off)` : ''}</option>`; }).join('');
    if (prevC) custSel.value = prevC;

    const repSel = document.getElementById('no-salesman');
    const repFilter = document.getElementById('ord-filter-rep');
    const repOpts = '<option value="">House / Owner</option>' + s.salesmen.map(function (r) {
      return `<option value="${esc(r.id)}">${esc(r.name)}</option>`;
    }).join('');
    repSel.innerHTML = repOpts;
    repFilter.innerHTML = '<option value="all">All Salesmen</option>' + s.salesmen.map(function (r) {
      return `<option value="${esc(r.id)}">${esc(r.name)}</option>`;
    }).join('');

    const locSel = document.getElementById('no-location');
    const poLocSel = document.getElementById('po-location');
    const locOpts = s.locations.map(function (l) { return `<option value="${esc(l.id)}">${esc(l.name)}</option>`; }).join('');
    locSel.innerHTML = locOpts;
    poLocSel.innerHTML = locOpts;

    const prodOpts = '<option value="">-- Select Product --</option>' + s.products.map(function (p) {
      const avail = getOnHandTotal(p) - getReservedForProduct(p.id, s.orders);
      return `<option value="${esc(p.id)}">${esc(p.sku)} — ${esc(p.name)} (${u.money(p.sellPrice)} | ${avail} avail)</option>`;
    }).join('');
    document.getElementById('no-item-prod').innerHTML = prodOpts;
    document.getElementById('po-item-prod').innerHTML = prodOpts;
  }

  function renderDraftOrderLines() {
    const wrap = document.getElementById('no-lines-wrap');
    if (!draftOrderLines.length) {
      wrap.innerHTML = '<div class="small muted">No items added to this order yet. Pick a product above and click "+ Add Item".</div>';
    } else {
      wrap.innerHTML = `
        <table>
          <thead><tr><th>SKU / Product</th><th class="num">Ordered</th><th class="num">Loaded Now</th><th class="num">Backorder</th><th class="num">Unit Price</th><th class="num">Line Total</th><th class="num">Margin</th><th></th></tr></thead>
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
                  <td class="num" style="color:${margin < (Number(l.minMarginPct) || 0) ? 'var(--danger)' : 'var(--primary-text)'};">${margin.toFixed(1)}%</td>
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
        ? (s.orders.find(function (x) { return x.id === document.getElementById('no-id').value; }) || {}).orderNumber || ('ORD-' + (1000 + s.orders.length + 1))
        : ('ORD-' + (1000 + s.orders.length + 1)),
      date: document.getElementById('no-date').value || store.todayISO(0),
      customerId: cust ? cust.id : '',
      customerName: cust ? cust.name : 'Walk-In Customer',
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
    const companyName = ((store.load().companyProfile || {}).companyName) || 'TurfOps Supply & Turf Co.';
    const m = calcOrderMetrics(order);
    const isLoader = docKind === 'loader';

    const tableHtml = isLoader
      ? `<table><thead><tr><th>SKU / Barcode</th><th>Product Name</th><th class="num">Ordered</th><th class="num">Load Now</th><th class="num">Backorder</th><th>Loaded Check [ ]</th></tr></thead><tbody>${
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
      <div style="border-bottom:2px solid #16a34a; padding-bottom:0.65rem; margin-bottom:0.85rem; display:flex; justify-content:space-between; align-items:flex-start;">
        <div>
          <h2 style="margin:0; font-size:1.25rem;">${esc(companyName)}</h2>
          <div class="small muted">${isLoader ? 'EMPLOYEE LOADING TICKET / PICK SHEET (NO PRICING)' : 'CUSTOMER ORDER FORM / INVOICE'}</div>
        </div>
        <div style="text-align:right;">
          <strong style="font-size:1.05rem;">${esc(order.orderNumber)}</strong>
          <div class="small muted">Date: ${esc(order.date)} • Store: ${esc(order.locationName || 'Main Warehouse')}</div>
        </div>
      </div>

      <div class="grid grid-2" style="margin-bottom:0.85rem; background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.7rem;">
        <div class="small">
          <strong>Customer:</strong> ${esc(order.customerName)}<br>
          ${order.customerAddress ? `${esc(order.customerAddress)}<br>` : ''}
          ${order.customerPhone ? `Phone: ${esc(order.customerPhone)} ` : ''}${order.customerEmail ? `• ${esc(order.customerEmail)}` : ''}
        </div>
        <div class="small">
          <strong>Fulfillment:</strong> ${order.fulfillment === 'delivery' ? 'Delivery' : 'Customer Pickup'} ${order.deliveryDate ? `(${esc(order.deliveryDate)})` : ''}<br>
          <strong>Driver / Loader:</strong> ${esc(order.driver || 'Unassigned')}<br>
          ${!isLoader ? `<strong>Payment:</strong> ${esc(order.payStatus.toUpperCase())} (${esc(order.payMethod || '')})` : `<strong>Order Status:</strong> ${esc(order.status.toUpperCase())}`}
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

      ${order.notes ? `<div class="small" style="margin-top:0.75rem; padding:0.55rem; background:var(--surface-alt); border:1px solid var(--border); border-radius:6px;"><strong>Notes:</strong> ${esc(order.notes)}</div>` : ''}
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
        <div style="border:1px solid var(--border); border-radius:var(--radius-sm); padding:1rem; background:var(--surface);">${docBodyHtml}</div>
        <div class="row" style="justify-content:space-between; margin-top:0.9rem;">
          <div class="row">
            <button type="button" class="btn btn-primary btn-sm" id="docm-print">🖨 Print / PDF</button>
            <button type="button" class="btn btn-soft btn-sm" id="docm-copy">📋 Copy</button>
            ${order.customerEmail && !isLoader ? `<a class="btn btn-soft btn-sm" href="mailto:${encodeURIComponent(order.customerEmail)}?subject=${encodeURIComponent('Order ' + order.orderNumber + ' - ' + companyName)}&body=${encodeURIComponent(plainText)}">📧 Email Customer</a>` : ''}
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
      if (navigator.clipboard) navigator.clipboard.writeText(plainText).then(function () { layout.toast('Copied to clipboard!'); });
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
          <td class="num"><strong>${u.money(m.revenue)}</strong><div class="small muted" style="color:var(--primary-text);">+${u.money(m.profit)} (${m.marginPct.toFixed(0)}%)</div></td>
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

    const custFiltered = s.customers.filter(function (c) {
      return !q || `${c.name} ${c.contact} ${c.email} ${c.phone}`.toLowerCase().includes(q);
    });

    const custEl = document.getElementById('sc-list');
    if (!custFiltered.length) {
      custEl.innerHTML = '<div class="empty-state">No customers added yet. Create your first customer above.</div>';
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
          <div style="border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.75rem; background:var(--surface-alt);">
            <div class="row" style="justify-content:space-between;">
              <div>
                <strong>${esc(c.name)}</strong>
                <span class="badge badge-blue" style="margin-left:0.35rem;">${esc(c.payMethod || 'Net 30')}</span>
                ${c.discountPct ? `<span class="badge badge-green">${c.discountPct}% Off</span>` : ''}
                <div class="small muted">${esc(c.contact || '')} ${c.phone ? '• ' + esc(c.phone) : ''} ${c.email ? '• ' + esc(c.email) : ''}</div>
              </div>
              <div class="row" style="gap:0.25rem;">
                ${c.email ? `<a class="btn btn-sm btn-soft" href="mailto:${encodeURIComponent(c.email)}?subject=${encodeURIComponent('Account Summary - ' + c.name)}&body=${encodeURIComponent(emailBody)}" title="Email Customer Summary">📧</a>` : ''}
                <button type="button" class="btn btn-sm sc-edit-btn" data-id="${esc(c.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger sc-del-btn" data-id="${esc(c.id)}">✕</button>
              </div>
            </div>
            <div class="small" style="margin-top:0.45rem; display:flex; gap:1rem; flex-wrap:wrap;">
              <span>YTD Spend: <strong>${u.money(ytdSpend)}</strong></span>
              <span>Month: <strong>${u.money(monthSpend)}</strong></span>
              <span>Orders: <strong>${custOrders.length}</strong></span>
              <span style="color:${unpaidAmt > 0 ? 'var(--danger)' : 'var(--primary-text)'};">Unpaid: <strong>${u.money(unpaidAmt)}</strong></span>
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
          <div style="border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.75rem; background:var(--surface-alt);">
            <div class="row" style="justify-content:space-between;">
              <strong>👔 ${esc(r.name)}</strong>
              <div class="row" style="gap:0.25rem;">
                <button type="button" class="btn btn-sm sr-edit-btn" data-id="${esc(r.id)}">Edit</button>
                <button type="button" class="btn btn-sm btn-danger sr-del-btn" data-id="${esc(r.id)}">✕</button>
              </div>
            </div>
            <div class="small" style="margin-top:0.35rem;">
              Month Sales: <strong>${u.money(monthRev)}</strong> / ${u.money(r.monthGoal)} • Year Sales: <strong>${u.money(yearRev)}</strong> / ${u.money(r.yearGoal)}
            </div>
            <div class="small muted">YTD Profit: <strong>${u.money(yearProfit)}</strong> (Goal: ${u.money(r.profitGoal)}) • Total Orders: ${repOrders.length}</div>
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
      <div class="kpi"><div class="kpi-label">Cost of Goods Sold</div><div class="kpi-value">${u.money(totals.cogs)}</div><div class="kpi-note">Material + Landed Freight</div></div>
      <div class="kpi"><div class="kpi-label">Gross Profit &amp; Margin</div><div class="kpi-value" style="color:var(--primary-text);">${u.money(totals.profit)}</div><div class="kpi-note">${gm.toFixed(1)}% Gross Margin</div></div>
      <div class="kpi"><div class="kpi-label">Paid / Unpaid AR</div><div class="kpi-value">${u.money(totals.paid)}</div><div class="kpi-note">${u.money(totals.unpaid)} open balance</div></div>
    `;

    // Breakdown by Product & by Customer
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

    // Year-over-Year Monthly Trend
    const monthNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    document.getElementById('rep-yoy-table').innerHTML = `
      <table>
        <thead><tr><th>Month</th><th class="num">${lastYearStr} Sales</th><th class="num">${curYearNum} Sales</th><th class="num">${curYearNum} Profit</th><th class="num">YoY Change</th></tr></thead>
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
            return `<tr><td><strong>${mn}</strong></td><td class="num">${u.money(prevRev)}</td><td class="num"><strong>${u.money(curRev)}</strong></td><td class="num">${u.money(curProf)}</td><td class="num" style="color:${diff >= 0 ? 'var(--primary-text)' : 'var(--danger)'};">${diff >= 0 ? '+' : ''}${u.money(diff)}</td></tr>`;
          }).join('')}
        </tbody>
      </table>
    `;

    // Forecasting: Slow moving & reorder suggestions
    const alerts = [];
    s.products.forEach(function (p) {
      const onHand = getOnHandTotal(p);
      const res = getReservedForProduct(p.id, s.orders);
      const avail = onHand - res;
      const sold = getSoldForProduct(p.id, s.orders);
      if (avail <= (Number(p.reorderPoint) || 0)) {
        alerts.push(`<div class="todo-item" style="border-left:4px solid var(--danger); justify-content:space-between;"><div class="small"><strong>Reorder Recommended: ${esc(p.name)}</strong><div class="muted">${avail} available (min ${p.reorderPoint || 0}) • Supplier: ${esc(p.supplier || 'TBD')}</div></div><span class="badge badge-red">Buy Stock</span></div>`);
      } else if (sold === 0 && onHand > 0) {
        alerts.push(`<div class="todo-item" style="border-left:4px solid var(--warn); justify-content:space-between;"><div class="small"><strong>Slow-Moving Stock: ${esc(p.name)}</strong><div class="muted">${onHand} on hand with 0 units sold${p.lastPurchaseDate ? ' (Last bought ' + esc(p.lastPurchaseDate) + ')' : ''}</div></div><span class="badge badge-amber">Slow Mover</span></div>`);
      }
    });
    document.getElementById('rep-forecast-alerts').innerHTML = alerts.length
      ? alerts.join('')
      : '<div class="empty-state">Inventory turns &amp; stock levels look healthy!</div>';

    // Audit trail
    document.getElementById('rep-audit-table').innerHTML = s.auditLogs.length
      ? `<table><thead><tr><th>When</th><th>User</th><th>Action</th><th>Item / Target</th><th>Details</th><th class="num">Qty Δ</th></tr></thead><tbody>${
          s.auditLogs.slice(0, 80).map(function (a) {
            return `<tr><td class="small">${esc(a.timestamp)}</td><td class="small">${esc(a.user)}</td><td><span class="badge">${esc(a.action)}</span></td><td><strong>${esc(a.target)}</strong></td><td class="small muted">${esc(a.details)}</td><td class="num">${a.delta !== '' ? (Number(a.delta) > 0 ? '+' + a.delta : a.delta) : '—'}</td></tr>`;
          }).join('')
        }</tbody></table>`
      : '<div class="empty-state">No inventory or order audit entries recorded yet.</div>';
  }

  /* ======================== DAILY EMAIL DIGEST MODAL ======================== */
  function openDailyOrderReportModal() {
    const s = getSupply();
    const today = store.todayISO(0);
    const openOrds = s.orders.filter(function (o) { return o.status !== 'cancelled' && o.status !== 'delivered' && o.status !== 'invoiced'; });
    const unpaidOrds = s.orders.filter(function (o) { return o.status !== 'cancelled' && o.payStatus !== 'paid'; });
    const todayOrds = s.orders.filter(function (o) { return o.date === today; });

    const txt = [
      `Daily Supply & Order Report — ${today}`,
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
        <pre style="white-space:pre-wrap; font-family:inherit; font-size:0.86rem; background:var(--surface-alt); border:1px solid var(--border); border-radius:var(--radius-sm); padding:0.85rem; margin:0 0 0.85rem;">${esc(txt)}</pre>
        <div class="row" style="justify-content:space-between;">
          <div class="row">
            <a class="btn btn-primary btn-sm" href="mailto:?subject=${encodeURIComponent('Daily Supply & Order Report - ' + today)}&body=${encodeURIComponent(txt)}">📧 Open in Email App</a>
            <button type="button" class="btn btn-soft btn-sm" id="dor-copy">📋 Copy Report</button>
          </div>
          <button type="button" class="btn btn-sm" id="dor-done">Close</button>
        </div>
      </div>
    `;
    document.body.appendChild(backdrop);
    backdrop.querySelector('#dor-copy').addEventListener('click', function () {
      if (navigator.clipboard) navigator.clipboard.writeText(txt).then(function () { layout.toast('Daily report copied!'); });
    });
    backdrop.querySelector('#dor-close').addEventListener('click', function () { backdrop.remove(); });
    backdrop.querySelector('#dor-done').addEventListener('click', function () { backdrop.remove(); });
    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) backdrop.remove(); });
  }

  function renderAll() {
    const s = getSupply();
    populateOrderDropdowns(s);
    renderDashboard(s);
    renderInventoryTab(s);
    renderDraftOrderLines();
    renderOrdersTab(s);
    renderDraftPOLines();
    renderPurchasingTab(s);
    renderCustomersTab(s);
    renderReportsTab(s);
  }

  function checkAndMountOwnerHQ() {
    let isOwner = Boolean(window.__TURF_IS_OWNER__);
    if (!isOwner) {
      try {
        const cached = JSON.parse(window.sessionStorage.getItem('turfops_whop_verified_v1') || 'null');
        if (cached && cached.membership && cached.membership.status === 'owner') isOwner = true;
      } catch (e) {}
    }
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
    layout.init('supply');
    document.getElementById('no-date').value = store.todayISO(0);
    document.getElementById('po-order-date').value = store.todayISO(0);

    checkAndMountOwnerHQ();
    window.addEventListener('turfops:unlocked', checkAndMountOwnerHQ);
    window.addEventListener('turfops:synced', checkAndMountOwnerHQ);

    document.getElementById('supply-subnav').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-stab]');
      if (btn) switchSubTab(btn.dataset.stab);
    });

    document.getElementById('sup-quick-new-order').addEventListener('click', function () { switchSubTab('new-order'); });
    document.getElementById('dash-manage-reps-btn').addEventListener('click', function () { switchSubTab('customers'); });
    document.getElementById('dash-view-unpaid-btn').addEventListener('click', function () { switchSubTab('orders'); });
    document.getElementById('dash-go-inv-btn').addEventListener('click', function () { switchSubTab('inventory'); });
    document.getElementById('sup-daily-email-btn').addEventListener('click', openDailyOrderReportModal);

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
      layout.toast(`Added store "${name}"!`);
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

    function clearProductForm() {
      document.getElementById('sp-id').value = '';
      document.getElementById('sp-sku').value = '';
      document.getElementById('sp-name').value = '';
      document.getElementById('sp-barcode').value = '';
      document.getElementById('sp-supplier').value = '';
      document.getElementById('sp-last-purch').value = '';
      document.getElementById('sup-prod-form-title').textContent = '➕ Add Product to Stock Catalog';
      document.getElementById('sup-prod-cancel').style.display = 'none';
      renderInventoryTab(getSupply());
    }
    document.getElementById('sup-prod-cancel').addEventListener('click', clearProductForm);

    document.getElementById('sup-prod-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const id = document.getElementById('sp-id').value;
      const stockMap = {};
      document.querySelectorAll('.sp-loc-qty-input').forEach(function (inp) {
        stockMap[inp.dataset.locId] = Math.max(0, Number(inp.value) || 0);
      });
      const prodObj = {
        id: id || store.uid('sp'),
        sku: document.getElementById('sp-sku').value.trim(),
        name: document.getElementById('sp-name').value.trim(),
        category: document.getElementById('sp-cat').value,
        barcode: document.getElementById('sp-barcode').value.trim(),
        unitCost: Number(document.getElementById('sp-cost').value) || 0,
        landedCost: Number(document.getElementById('sp-landed').value) || 0,
        sellPrice: Number(document.getElementById('sp-price').value) || 0,
        minMarginPct: Number(document.getElementById('sp-min-margin').value) || 0,
        reorderPoint: Number(document.getElementById('sp-reorder').value) || 0,
        supplier: document.getElementById('sp-supplier').value.trim(),
        lastPurchaseDate: document.getElementById('sp-last-purch').value,
        unitLabel: document.getElementById('sp-unit-label').value.trim() || 'unit',
        stockByLocation: stockMap
      };
      updateSupply(function (s, d) {
        const idx = s.products.findIndex(function (x) { return x.id === prodObj.id; });
        if (idx >= 0) {
          s.products[idx] = Object.assign({}, s.products[idx], prodObj);
          logAudit(s, d, 'Product Updated', prodObj.name, `Total stock: ${getOnHandTotal(prodObj)}`);
        } else {
          s.products.push(prodObj);
          logAudit(s, d, 'Product Added', prodObj.name, `Initial stock: ${getOnHandTotal(prodObj)}`, getOnHandTotal(prodObj));
        }
      });
      layout.toast(id ? 'Product updated!' : 'Product added to inventory!');
      clearProductForm();
      renderAll();
    });

    ['sup-inv-search', 'sup-inv-filter-loc', 'sup-inv-filter-cat'].forEach(function (id) {
      document.getElementById(id).addEventListener('input', function () { renderInventoryTab(getSupply()); });
      document.getElementById(id).addEventListener('change', function () { renderInventoryTab(getSupply()); });
    });

    document.getElementById('sup-inv-tbody').addEventListener('click', function (e) {
      const adjBtn = e.target.closest('.sp-adj-btn');
      const editBtn = e.target.closest('.sp-edit-btn');
      const delBtn = e.target.closest('.sp-del-btn');
      const s = getSupply();
      if (adjBtn) {
        const prod = s.products.find(function (p) { return p.id === adjBtn.dataset.id; });
        if (!prod) return;
        const locId = (s.locations[0] && s.locations[0].id) || 'loc_main';
        const curQty = Number((prod.stockByLocation || {})[locId]) || 0;
        const deltaStr = prompt(`Adjust "${prod.name}" stock at ${s.locations[0].name} (current: ${curQty}). Enter + or - number (e.g., -2 damaged, +10 restock):`, '0');
        if (deltaStr === null) return;
        const delta = Number(deltaStr);
        if (!delta) return;
        const reason = prompt('Reason for adjustment (damage, audit, return, manual):', 'Manual correction') || 'Manual adjustment';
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
        document.getElementById('sp-cat').value = p.category || 'Fertilizer';
        document.getElementById('sp-barcode').value = p.barcode || '';
        document.getElementById('sp-cost').value = p.unitCost || 0;
        document.getElementById('sp-landed').value = p.landedCost || 0;
        document.getElementById('sp-price').value = p.sellPrice || 0;
        document.getElementById('sp-min-margin').value = p.minMarginPct || 0;
        document.getElementById('sp-reorder').value = p.reorderPoint || 0;
        document.getElementById('sp-supplier').value = p.supplier || '';
        document.getElementById('sp-last-purch').value = p.lastPurchaseDate || '';
        document.getElementById('sp-unit-label').value = p.unitLabel || 'unit';
        document.getElementById('sup-prod-form-title').textContent = `Editing: ${p.name}`;
        document.getElementById('sup-prod-cancel').style.display = 'inline-flex';
        renderInventoryTab(s);
        updateProductMarginPreview();
        window.scrollTo({ top: 0, behavior: 'smooth' });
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
        rows.push([p.sku, p.name, p.category, getOnHandTotal(p), p.unitCost, p.landedCost, p.sellPrice, p.minMarginPct, p.reorderPoint, p.supplier, p.lastPurchaseDate || '']);
      });
      const csv = rows.map(function (r) { return r.map(function (v) { return `"${String(v == null ? '' : v).replace(/"/g, '""')}"`; }).join(','); }).join('\n');
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }));
      a.download = `supply-inventory-${store.todayISO(0)}.csv`;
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
              unitLabel: 'unit',
              stockByLocation: st
            });
            imported++;
          }
          if (imported) logAudit(s, d, 'CSV Import', `${imported} products`, file.name);
        });
        layout.toast(`Imported ${imported} products!`);
        renderAll();
      };
      reader.readAsText(file);
    });

    /* Order Entry */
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
      if (!p) { layout.toast('Select a product first.'); return; }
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
      document.getElementById('no-status').value = 'pending';
      document.getElementById('no-pay-status').value = 'unpaid';
      document.getElementById('no-form-title').textContent = '🛒 Create Customer Sales Order / Quote';
      draftOrderLines = [];
      renderDraftOrderLines();
    }
    document.getElementById('no-clear-btn').addEventListener('click', clearOrderForm);

    document.getElementById('sup-order-form').addEventListener('submit', function (e) {
      e.preventDefault();
      if (!draftOrderLines.length) {
        layout.toast('Add at least one item to the order.');
        return;
      }
      const ordObj = readDraftOrderObject();
      updateSupply(function (s, d) {
        const idx = s.orders.findIndex(function (x) { return x.id === ordObj.id; });
        if (idx >= 0) {
          const prev = s.orders[idx];
          const updated = Object.assign({}, prev, ordObj);
          syncOrderStockState(s, d, updated, updated.status);
          s.orders[idx] = updated;
          logAudit(s, d, 'Order Edited', updated.orderNumber, `${updated.customerName} (${updated.status})`);
        } else {
          ordObj.stockDeducted = false;
          syncOrderStockState(s, d, ordObj, ordObj.status);
          s.orders.unshift(ordObj);
          logAudit(s, d, 'Order Created', ordObj.orderNumber, `${ordObj.customerName} (${u.money(calcOrderMetrics(ordObj).revenue)})`);
        }
      });
      layout.toast(`Saved ${ordObj.orderNumber}!`);
      clearOrderForm();
      renderAll();
      switchSubTab('orders');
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
        syncOrderStockState(s, d, ord, nextStatus);
        ord.status = nextStatus;
        logAudit(s, d, 'Order Status', ord.orderNumber, `Changed to ${nextStatus}`);
      });
      layout.toast('Order status updated!');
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
        document.getElementById('no-status').value = o.status || 'pending';
        document.getElementById('no-pay-status').value = o.payStatus || 'unpaid';
        document.getElementById('no-pay-method').value = o.payMethod || 'Invoice / Net 30';
        document.getElementById('no-notes').value = o.notes || '';
        draftOrderLines = (o.lines || []).map(function (l) { return Object.assign({}, l); });
        document.getElementById('no-form-title').textContent = `Editing Order ${o.orderNumber}`;
        renderDraftOrderLines();
        switchSubTab('new-order');
      } else if (delBtn) {
        if (!confirm('Delete this order?')) return;
        updateSupply(function (sup, d) {
          const ord = sup.orders.find(function (x) { return x.id === delBtn.dataset.id; });
          if (ord) {
            syncOrderStockState(sup, d, ord, 'cancelled');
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
      if (!p) { layout.toast('Select a product first.'); return; }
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
      if (!draftPOLines.length) { layout.toast('Add at least one purchased item.'); return; }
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
      layout.toast(receiveNow ? 'Purchase saved & inventory restocked!' : 'Purchase order logged!');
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
        layout.toast('Stock received into warehouse!');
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
    document.getElementById('sc-clear-btn').addEventListener('click', function () {
      document.getElementById('sc-id').value = '';
      document.getElementById('sc-name').value = '';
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
      layout.toast('Customer saved!');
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
      layout.toast('Salesman goal saved!');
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
      a.download = `supply-sales-profit-${store.todayISO(0)}.csv`;
      a.click();
    }
    document.getElementById('sup-export-all-csv').addEventListener('click', downloadSalesCSV);
    document.getElementById('rep-sup-csv').addEventListener('click', downloadSalesCSV);
  });
})();
