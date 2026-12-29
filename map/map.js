(function () {
  'use strict';

  const store = window.TurfStore;
  const layout = window.TurfLayout;
  const u = window.TurfUnits;
  const esc = layout.escapeHtml;

  let map = null;
  let baseLayers = {};
  let activeLayerKey = 'hybrid';
  let drawnGroup = null;
  let pinsGroup = null;
  let drawModeKind = 'turf'; // 'turf' | 'exclusion'
  let dropPinMode = false;
  let activeDrawHandler = null;
  let lastSearchResult = null;
  let pinFilter = 'all';

  // Exact geodesic polygon area in square feet (WGS84 sphere R = 6378137m)
  function calcRingSqMeters(latlngs) {
    if (!latlngs || latlngs.length < 3) return 0;
    const rad = Math.PI / 180;
    const R = 6378137;
    let area = 0;
    for (let i = 0; i < latlngs.length; i++) {
      const p1 = latlngs[i];
      const p2 = latlngs[(i + 1) % latlngs.length];
      area += (p2.lng - p1.lng) * rad * (2 + Math.sin(p1.lat * rad) + Math.sin(p2.lat * rad));
    }
    return Math.abs((area * R * R) / 2);
  }

  function calcLayerSqFt(layer) {
    if (!layer || !layer.getLatLngs) return 0;
    let rings = layer.getLatLngs();
    if (!Array.isArray(rings) || !rings.length) return 0;
    const outer = Array.isArray(rings[0]) ? rings[0] : rings;
    const sqM = calcRingSqMeters(outer);
    return sqM * 10.7639104167;
  }

  function setBaseLayer(key) {
    if (!map || !baseLayers[key]) return;
    Object.keys(baseLayers).forEach(function (k) {
      if (map.hasLayer(baseLayers[k])) map.removeLayer(baseLayers[k]);
    });
    baseLayers[key].addTo(map);
    activeLayerKey = key;
    setTimeout(function () { map.invalidateSize({ animate: false }); }, 40);
    document.querySelectorAll('#map-layer-tabs button').forEach(function (btn) {
      btn.classList.toggle('active', btn.dataset.layer === key);
    });
  }

  function populateDropdowns() {
    const data = store.load();
    const sel = document.getElementById('map-client-select');
    const prev = sel.value;
    sel.innerHTML = '<option value="">— Scratch Drawing (Save to Existing or New Client) —</option>' +
      (data.properties || []).map(function (p) {
        return `<option value="${esc(p.id)}">${esc(p.name)} (${u.fmt(p.netSqFt || 0, 0)} sq ft)</option>`;
      }).join('');
    if (prev) sel.value = prev;

    document.getElementById('pin-crew').innerHTML = (data.crewMembers || ['Owner']).map(function (c) {
      const s = c === data.activeCrewMember ? 'selected' : '';
      return `<option value="${esc(c)}" ${s}>${esc(c)}</option>`;
    }).join('');
  }

  function getDrawnShapes() {
    const list = [];
    if (!drawnGroup) return list;
    drawnGroup.eachLayer(function (layer) {
      const sqFt = Math.round(calcLayerSqFt(layer));
      const meta = layer._turfMeta || { kind: 'turf', label: 'Lawn Section' };
      const ring = layer.getLatLngs()[0] || [];
      list.push({
        leafletId: L.stamp(layer),
        kind: meta.kind,
        label: meta.label,
        sqFt: sqFt,
        coords: ring.map(function (pt) { return [Number(pt.lat.toFixed(6)), Number(pt.lng.toFixed(6))]; }),
        layer: layer
      });
    });
    return list;
  }

  function renderMeasureSummary() {
    const shapes = getDrawnShapes();
    const gross = shapes.filter(function (s) { return s.kind !== 'exclusion'; }).reduce(function (sum, s) { return sum + s.sqFt; }, 0);
    const excl = shapes.filter(function (s) { return s.kind === 'exclusion'; }).reduce(function (sum, s) { return sum + s.sqFt; }, 0);
    const net = Math.max(0, gross - excl);

    document.getElementById('map-measure-kpis').innerHTML = `
      <div class="kpi">
        <div class="kpi-label">Turf Traced (+)</div>
        <div class="kpi-value" style="color:var(--primary);">${u.fmt(gross, 0)} sq ft</div>
      </div>
      <div class="kpi">
        <div class="kpi-label">Exclusions (−)</div>
        <div class="kpi-value" style="color:var(--danger);">−${u.fmt(excl, 0)} sq ft</div>
      </div>
      <div class="kpi" style="background:var(--primary-soft); border-color:var(--primary);">
        <div class="kpi-label" style="color:var(--primary-text);">Net Treatable Turf</div>
        <div class="kpi-value" style="color:var(--primary-text);">${u.fmt(net, 0)} sq ft</div>
        <div class="kpi-note">${u.fmt(net / 43560, 3)} acres</div>
      </div>
    `;

    const clientId = document.getElementById('map-client-select').value;
    const calcBtn = document.getElementById('map-to-calc-btn');
    if (clientId) {
      calcBtn.href = `../calculator/index.html?propertyId=${encodeURIComponent(clientId)}`;
    } else if (net > 0) {
      calcBtn.href = `../calculator/index.html?sqft=${Math.round(net)}`;
    } else {
      calcBtn.href = '../calculator/index.html';
    }

    const listEl = document.getElementById('map-shapes-list');
    if (!shapes.length) {
      listEl.innerHTML = '<div class="empty-state" style="padding:1rem;">Zoom onto any US property and click <strong>🟩 + Draw Lawn Area</strong> to trace turf boundaries.</div>';
      return;
    }

    listEl.innerHTML = shapes.map(function (s) {
      const isExcl = s.kind === 'exclusion';
      return `
        <div class="todo-item" style="justify-content:space-between; padding:0.45rem 0.6rem; border-left:4px solid ${isExcl ? 'var(--danger)' : 'var(--primary)'};">
          <div class="small">
            <strong>${esc(s.label)}</strong>
            <span class="badge ${isExcl ? 'badge-red' : 'badge-green'}" style="margin-left:0.35rem;">${isExcl ? '−' : '+'}${u.fmt(s.sqFt, 0)} sq ft</span>
          </div>
          <button type="button" class="btn btn-sm btn-danger map-del-shape" data-lid="${s.leafletId}">✕</button>
        </div>
      `;
    }).join('');
  }

  function loadClientPolygons(propId) {
    if (!drawnGroup) return;
    drawnGroup.clearLayers();
    if (!propId) {
      renderMeasureSummary();
      return;
    }
    const prop = store.getProperties().find(function (p) { return p.id === propId; });
    if (!prop) {
      renderMeasureSummary();
      return;
    }

    if (Array.isArray(prop.mapPolygons) && prop.mapPolygons.length) {
      prop.mapPolygons.forEach(function (poly) {
        if (!Array.isArray(poly.coords) || poly.coords.length < 3) return;
        const isExcl = poly.kind === 'exclusion';
        const layer = L.polygon(poly.coords, {
          color: isExcl ? '#dc2626' : '#16a34a',
          fillColor: isExcl ? '#ef4444' : '#22c55e',
          fillOpacity: 0.28,
          weight: 3
        });
        layer._turfMeta = { kind: poly.kind || 'turf', label: poly.label || (isExcl ? 'Exclusion' : 'Lawn Area') };
        layer.bindTooltip(`${layer._turfMeta.label} (${u.fmt(calcLayerSqFt(layer), 0)} sq ft)`);
        drawnGroup.addLayer(layer);
      });
      if (drawnGroup.getLayers().length) {
        map.fitBounds(drawnGroup.getBounds().pad(0.25), { maxZoom: 19 });
      }
    } else if (prop.lat && prop.lng) {
      map.setView([prop.lat, prop.lng], 19);
    } else if (prop.address) {
      searchUSAddress(prop.address, true);
    }
    renderMeasureSummary();
  }

  function openPinForm(opts) {
    const form = document.getElementById('map-pin-form');
    form.style.display = 'flex';
    document.getElementById('pin-id').value = opts.id || '';
    document.getElementById('pin-lat').value = opts.lat;
    document.getElementById('pin-lng').value = opts.lng;
    document.getElementById('pin-label').value = opts.label || '';
    document.getElementById('pin-address').value = opts.address || '';
    document.getElementById('pin-service').value = opts.serviceSide || 'mowing';
    if (opts.crew) document.getElementById('pin-crew').value = opts.crew;
    document.getElementById('pin-notes').value = opts.notes || '';
    document.getElementById('pin-coords-label').textContent = `${Number(opts.lat).toFixed(5)}, ${Number(opts.lng).toFixed(5)}`;
    document.getElementById('pin-label').focus();
  }

  function renderPins() {
    if (!pinsGroup) return;
    pinsGroup.clearLayers();
    const pins = store.getMapPins();
    const filtered = pins.filter(function (p) {
      if (pinFilter === 'mowing') return p.serviceSide === 'mowing' || p.serviceSide === 'both';
      if (pinFilter === 'pest') return p.serviceSide === 'pest' || p.serviceSide === 'both';
      return true;
    });

    document.getElementById('pin-count-label').textContent = `${filtered.length} marked house(s)`;

    filtered.forEach(function (pin, index) {
      const color = pin.status === 'done'
        ? '#16a34a'
        : (pin.serviceSide === 'pest' ? '#0284c7' : (pin.serviceSide === 'both' ? '#7c3aed' : '#d97706'));
      const icon = L.divIcon({
        className: '',
        html: `<div class="pin-marker" style="background:${color};"><span>${index + 1}</span></div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 28],
        popupAnchor: [0, -26]
      });

      const marker = L.marker([Number(pin.lat), Number(pin.lng)], { icon: icon });
      marker.bindPopup(`
        <div style="min-width:190px; font-family:inherit;">
          <strong>#${index + 1} ${esc(pin.label)}</strong>
          ${pin.address ? `<div style="font-size:12px; color:#555; margin-top:2px;">${esc(pin.address)}</div>` : ''}
          <div style="font-size:12px; margin-top:4px;">Service: <strong>${esc(pin.serviceSide)}</strong> • Crew: ${esc(pin.crew || 'Owner')}</div>
          ${pin.notes ? `<div style="font-size:12px; color:#555; margin-top:2px;">${esc(pin.notes)}</div>` : ''}
          <div style="display:flex; gap:6px; margin-top:8px;">
            <button type="button" onclick="window.__turfMapPinZoomMeasure('${esc(pin.id)}')" style="padding:4px 8px; border-radius:4px; border:1px solid #16a34a; background:#dcfce7; color:#14532d; cursor:pointer; font-size:12px; font-weight:700;">Measure</button>
            <button type="button" onclick="window.__turfMapPinToggle('${esc(pin.id)}')" style="padding:4px 8px; border-radius:4px; border:1px solid #cbd5e1; background:#fff; cursor:pointer; font-size:12px;">${pin.status === 'done' ? 'Reopen' : '✓ Done'}</button>
          </div>
        </div>
      `);
      pinsGroup.addLayer(marker);
    });

    const listEl = document.getElementById('map-pins-list');
    if (!filtered.length) {
      listEl.innerHTML = '<div class="empty-state" style="padding:1rem;">No marked houses yet. Click <strong>📍 Drop House / Mow Pin</strong> or search an address to pin houses for mowing/spraying.</div>';
      return;
    }

    listEl.innerHTML = filtered.map(function (pin, idx) {
      const sideBadge = pin.serviceSide === 'pest'
        ? '<span class="badge badge-blue">Pest Apps</span>'
        : (pin.serviceSide === 'both' ? '<span class="badge badge-green">Both</span>' : '<span class="badge badge-amber">Mow</span>');
      return `
        <div class="todo-item ${pin.status === 'done' ? 'done' : ''}" style="justify-content:space-between; padding:0.55rem 0.65rem;">
          <div style="min-width:0;">
            <div class="small"><strong>#${idx + 1} ${esc(pin.label)}</strong> ${sideBadge}</div>
            ${pin.address ? `<div class="small muted">${esc(pin.address)}</div>` : ''}
            <div class="small muted">Crew: ${esc(pin.crew || 'Owner')}${pin.notes ? ' • ' + esc(pin.notes) : ''}</div>
          </div>
          <div class="row" style="gap:0.25rem; flex-shrink:0;">
            <button type="button" class="btn btn-sm pin-fly-btn" data-id="${esc(pin.id)}" title="Zoom to house">🎯</button>
            <button type="button" class="btn btn-sm pin-done-btn" data-id="${esc(pin.id)}" title="Toggle completed">✓</button>
            <button type="button" class="btn btn-sm btn-danger pin-del-btn" data-id="${esc(pin.id)}" title="Remove pin">✕</button>
          </div>
        </div>
      `;
    }).join('');
  }

  window.__turfMapPinZoomMeasure = function (pinId) {
    const pin = store.getMapPins().find(function (p) { return p.id === pinId; });
    if (!pin) return;
    map.setView([Number(pin.lat), Number(pin.lng)], 19);
    map.closePopup();
    startDrawPolygon('turf');
  };

  window.__turfMapPinToggle = function (pinId) {
    const pin = store.getMapPins().find(function (p) { return p.id === pinId; });
    if (!pin) return;
    store.upsertMapPin({ id: pin.id, status: pin.status === 'done' ? 'scheduled' : 'done' });
    renderPins();
  };

  async function searchUSAddress(query, flyImmediately) {
    const resultsEl = document.getElementById('map-search-results');
    const pinBtn = document.getElementById('map-pin-search-btn');
    resultsEl.innerHTML = '<div class="small muted">Searching US map...</div>';
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&limit=5&addressdetails=1&q=${encodeURIComponent(query)}`;
      const res = await fetch(url, { headers: { Accept: 'application/json' } });
      const data = await res.json();
      if (!Array.isArray(data) || !data.length) {
        resultsEl.innerHTML = '<div class="small muted">No matching US address found. Try including city and state.</div>';
        return;
      }

      if (flyImmediately && data[0]) {
        const hit = data[0];
        lastSearchResult = { lat: Number(hit.lat), lng: Number(hit.lon), display: hit.display_name };
        map.setView([lastSearchResult.lat, lastSearchResult.lng], 19);
        pinBtn.style.display = 'inline-flex';
        resultsEl.innerHTML = '';
        return;
      }

      resultsEl.innerHTML = data.map(function (item, idx) {
        return `<button type="button" class="map-search-hit" data-idx="${idx}">📍 ${esc(item.display_name)}</button>`;
      }).join('');

      resultsEl.querySelectorAll('.map-search-hit').forEach(function (btn) {
        btn.addEventListener('click', function () {
          const item = data[Number(btn.dataset.idx)];
          if (!item) return;
          lastSearchResult = { lat: Number(item.lat), lng: Number(item.lon), display: item.display_name };
          map.setView([lastSearchResult.lat, lastSearchResult.lng], 19);
          pinBtn.style.display = 'inline-flex';
          resultsEl.innerHTML = '';
        });
      });
    } catch (e) {
      resultsEl.innerHTML = '<div class="small muted">Address lookup unavailable right now. Pan/zoom the map manually.</div>';
    }
  }

  function startDrawPolygon(kind) {
    dropPinMode = false;
    drawModeKind = kind;
    if (activeDrawHandler) {
      try { activeDrawHandler.disable(); } catch (_) {}
    }
    const isExcl = kind === 'exclusion';
    document.getElementById('map-mode-hint').textContent = isExcl
      ? 'Click points around a house roof, driveway, or landscape bed to subtract (double-click to finish).'
      : 'Click points around the lawn perimeter on the map (double-click or click first point to finish).';

    activeDrawHandler = new L.Draw.Polygon(map, {
      allowIntersection: false,
      showArea: true,
      shapeOptions: {
        color: isExcl ? '#dc2626' : '#16a34a',
        fillColor: isExcl ? '#ef4444' : '#22c55e',
        fillOpacity: 0.28,
        weight: 3
      }
    });
    activeDrawHandler.enable();
  }

  function initMap() {
    if (typeof L === 'undefined') {
      document.getElementById('turf-map').innerHTML = '<div class="empty-state">Map library could not load. Check internet connection and refresh.</div>';
      return;
    }

    // Center on continental US by default
    map = L.map('turf-map', { maxZoom: 21 }).setView([39.8283, -98.5795], 5);

    const esriSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imagery © Esri',
      maxNativeZoom: 18,
      maxZoom: 21
    });

    const esriRoadsOverlay = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Transportation/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 18,
      maxZoom: 21
    });

    const esriPlacesOverlay = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}', {
      maxNativeZoom: 18,
      maxZoom: 21
    });

    const hybridSat = L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}', {
      attribution: 'Imagery © Esri',
      maxNativeZoom: 18,
      maxZoom: 21
    });

    const osmStreets = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '© OpenStreetMap',
      maxNativeZoom: 19,
      maxZoom: 21
    });

    baseLayers = {
      hybrid: L.layerGroup([hybridSat, esriRoadsOverlay, esriPlacesOverlay]),
      satellite: esriSat,
      streets: osmStreets
    };
    setBaseLayer('hybrid');

    drawnGroup = new L.FeatureGroup().addTo(map);
    pinsGroup = new L.FeatureGroup().addTo(map);

    if (L.Control && L.Control.Draw) {
      const drawControl = new L.Control.Draw({
        position: 'topright',
        draw: {
          polyline: false,
          circle: false,
          circlemarker: false,
          marker: false,
          polygon: {
            allowIntersection: false,
            shapeOptions: { color: '#16a34a', fillColor: '#22c55e', fillOpacity: 0.28, weight: 3 }
          },
          rectangle: {
            shapeOptions: { color: '#16a34a', fillColor: '#22c55e', fillOpacity: 0.28, weight: 3 }
          }
        },
        edit: { featureGroup: drawnGroup }
      });
      map.addControl(drawControl);
    }

    map.on(L.Draw.Event.CREATED, function (event) {
      const layer = event.layer;
      const isExcl = drawModeKind === 'exclusion';
      const defaultLabel = isExcl
        ? (prompt('Label for this exclusion (e.g., House, Driveway, Tree, Pool):', 'House / Driveway') || 'Exclusion')
        : (prompt('Label for this lawn area (e.g., Front Lawn, Back Yard):', 'Lawn Area') || 'Lawn Area');
      layer.setStyle({
        color: isExcl ? '#dc2626' : '#16a34a',
        fillColor: isExcl ? '#ef4444' : '#22c55e',
        fillOpacity: 0.28,
        weight: 3
      });
      layer._turfMeta = { kind: drawModeKind, label: defaultLabel.trim() };
      layer.bindTooltip(`${layer._turfMeta.label} (${u.fmt(calcLayerSqFt(layer), 0)} sq ft)`);
      drawnGroup.addLayer(layer);
      drawModeKind = 'turf';
      document.getElementById('map-mode-hint').textContent = 'Polygon added! Drag corners via Edit tool or save to a client.';
      renderMeasureSummary();
    });

    map.on(L.Draw.Event.EDITED, renderMeasureSummary);
    map.on(L.Draw.Event.DELETED, renderMeasureSummary);

    map.on('click', function (e) {
      if (!dropPinMode) return;
      dropPinMode = false;
      document.getElementById('map-mode-hint').textContent = 'Fill out house details on the right and click Save Pin.';
      openPinForm({ lat: e.latlng.lat, lng: e.latlng.lng });
    });

    // Fix Leaflet rendering 1/4 screen when initialized while auth-gate hid <main.page>
    function applyInitialView() {
      const paramProp = store.getQueryParam('propertyId');
      const data = store.load();
      if (paramProp) {
        document.getElementById('map-client-select').value = paramProp;
        loadClientPolygons(paramProp);
      } else if (data.weatherLocation && data.weatherLocation.lat && data.weatherLocation.lon) {
        map.setView([data.weatherLocation.lat, data.weatherLocation.lon], 13);
      } else if ((data.mapPins || []).length) {
        const first = data.mapPins[0];
        map.setView([Number(first.lat), Number(first.lng)], 13);
      }
    }

    let resizeTimer = null;
    let didInitialSize = false;
    function syncMapSize() {
      const el = document.getElementById('turf-map');
      if (!el || !map || el.clientWidth === 0 || el.clientHeight === 0) return;
      map.invalidateSize({ animate: false });
      if (!didInitialSize) {
        didInitialSize = true;
        applyInitialView();
      }
    }

    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(function () {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(syncMapSize, 60);
      });
      ro.observe(document.getElementById('turf-map'));
    }

    const mo = new MutationObserver(function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(syncMapSize, 80);
    });
    mo.observe(document.body, { attributes: true, attributeFilter: ['class'] });

    window.addEventListener('resize', function () {
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(syncMapSize, 80);
    });

    // Run immediately if already unlocked, or once after layout settles
    setTimeout(syncMapSize, 120);
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('map');
    populateDropdowns();
    initMap();
    renderMeasureSummary();
    renderPins();

    window.addEventListener('turfops:synced', function () {
      populateDropdowns();
      renderPins();
    });

    document.getElementById('map-layer-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-layer]');
      if (btn) setBaseLayer(btn.dataset.layer);
    });

    document.getElementById('map-loc-btn').addEventListener('click', function () {
      if (!navigator.geolocation) {
        layout.toast('Geolocation is not supported in this browser.');
        return;
      }
      navigator.geolocation.getCurrentPosition(function (pos) {
        map.setView([pos.coords.latitude, pos.coords.longitude], 18);
      }, function () {
        layout.toast('Could not get current location.');
      });
    });

    document.getElementById('map-search-form').addEventListener('submit', function (e) {
      e.preventDefault();
      const q = document.getElementById('map-addr-input').value.trim();
      if (q) searchUSAddress(q, false);
    });

    document.getElementById('map-pin-search-btn').addEventListener('click', function () {
      if (!lastSearchResult) return;
      const parts = lastSearchResult.display.split(',');
      openPinForm({
        lat: lastSearchResult.lat,
        lng: lastSearchResult.lng,
        label: parts[0] ? parts[0].trim() : 'Mow Stop',
        address: parts.slice(0, 3).join(',').trim()
      });
    });

    document.getElementById('map-draw-turf-btn').addEventListener('click', function () {
      startDrawPolygon('turf');
    });

    document.getElementById('map-draw-excl-btn').addEventListener('click', function () {
      startDrawPolygon('exclusion');
    });

    document.getElementById('map-drop-pin-btn').addEventListener('click', function () {
      if (activeDrawHandler) {
        try { activeDrawHandler.disable(); } catch (_) {}
      }
      dropPinMode = true;
      document.getElementById('map-mode-hint').textContent = 'Click directly on any house on the map to place a mow/service pin.';
    });

    document.getElementById('map-client-select').addEventListener('change', function (e) {
      loadClientPolygons(e.target.value);
    });

    document.getElementById('map-shapes-list').addEventListener('click', function (e) {
      const btn = e.target.closest('.map-del-shape');
      if (!btn || !drawnGroup) return;
      const lid = Number(btn.dataset.lid);
      drawnGroup.eachLayer(function (layer) {
        if (L.stamp(layer) === lid) drawnGroup.removeLayer(layer);
      });
      renderMeasureSummary();
    });

    document.getElementById('map-clear-shapes-btn').addEventListener('click', function () {
      if (drawnGroup) drawnGroup.clearLayers();
      renderMeasureSummary();
    });

    document.getElementById('map-save-client-btn').addEventListener('click', function () {
      const shapes = getDrawnShapes();
      if (!shapes.length) {
        layout.toast('Draw at least one lawn area on the map first.');
        return;
      }
      const gross = Math.round(shapes.filter(function (s) { return s.kind !== 'exclusion'; }).reduce(function (sum, s) { return sum + s.sqFt; }, 0));
      const excl = Math.round(shapes.filter(function (s) { return s.kind === 'exclusion'; }).reduce(function (sum, s) { return sum + s.sqFt; }, 0));
      const net = Math.max(0, gross - excl);
      const center = drawnGroup.getBounds().getCenter();

      const additions = shapes.filter(function (s) { return s.kind !== 'exclusion'; }).map(function (s) {
        return { id: store.uid('ma'), label: s.label, shape: 'map', sqFt: s.sqFt, detail: 'Satellite Map Polygon' };
      });
      const exclusions = shapes.filter(function (s) { return s.kind === 'exclusion'; }).map(function (s) {
        return { id: store.uid('me'), label: s.label, category: 'Map Exclusion', shape: 'map', sqFt: s.sqFt, detail: 'Satellite Map Exclusion' };
      });
      const mapPolygons = shapes.map(function (s) {
        return { kind: s.kind, label: s.label, coords: s.coords };
      });

      const clientId = document.getElementById('map-client-select').value;
      if (clientId) {
        const existing = store.getProperties().find(function (p) { return p.id === clientId; });
        if (existing) {
          store.upsertProperty(Object.assign({}, existing, {
            grossSqFt: gross,
            exclusionsSqFt: excl,
            netSqFt: net,
            measurementAdditions: additions,
            measurementExclusions: exclusions,
            mapPolygons: mapPolygons,
            lat: center.lat,
            lng: center.lng
          }));
          layout.toast(`Updated "${existing.name}" — ${u.fmt(net, 0)} net sq ft saved!`);
          populateDropdowns();
          document.getElementById('map-client-select').value = existing.id;
          return;
        }
      }

      const name = prompt('Enter a Client / Property Name to save this measured lawn:', lastSearchResult ? lastSearchResult.display.split(',')[0] : '');
      if (!name || !name.trim()) return;
      const created = store.upsertProperty({
        name: name.trim(),
        address: lastSearchResult ? lastSearchResult.display.split(',').slice(0, 3).join(',').trim() : '',
        grossSqFt: gross,
        exclusionsSqFt: excl,
        netSqFt: net,
        measurementAdditions: additions,
        measurementExclusions: exclusions,
        mapPolygons: mapPolygons,
        lat: center.lat,
        lng: center.lng
      });
      populateDropdowns();
      document.getElementById('map-client-select').value = created.id;
      layout.toast(`Saved "${created.name}" (${u.fmt(net, 0)} net sq ft)!`);
    });

    /* Route Pin Form */
    document.getElementById('pin-cancel-btn').addEventListener('click', function () {
      document.getElementById('map-pin-form').style.display = 'none';
    });

    document.getElementById('map-pin-form').addEventListener('submit', function (e) {
      e.preventDefault();
      store.upsertMapPin({
        id: document.getElementById('pin-id').value || undefined,
        label: document.getElementById('pin-label').value.trim(),
        address: document.getElementById('pin-address').value.trim(),
        serviceSide: document.getElementById('pin-service').value,
        crew: document.getElementById('pin-crew').value,
        notes: document.getElementById('pin-notes').value.trim(),
        lat: Number(document.getElementById('pin-lat').value),
        lng: Number(document.getElementById('pin-lng').value)
      });
      document.getElementById('map-pin-form').style.display = 'none';
      layout.toast('House pin saved to map!');
      renderPins();
    });

    document.getElementById('pin-filter-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-pfilter]');
      if (!btn) return;
      pinFilter = btn.dataset.pfilter;
      document.querySelectorAll('#pin-filter-tabs button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      renderPins();
    });

    document.getElementById('map-pins-list').addEventListener('click', function (e) {
      const flyBtn = e.target.closest('.pin-fly-btn');
      const doneBtn = e.target.closest('.pin-done-btn');
      const delBtn = e.target.closest('.pin-del-btn');
      if (flyBtn) {
        const pin = store.getMapPins().find(function (p) { return p.id === flyBtn.dataset.id; });
        if (pin) map.setView([Number(pin.lat), Number(pin.lng)], 19);
      } else if (doneBtn) {
        window.__turfMapPinToggle(doneBtn.dataset.id);
      } else if (delBtn) {
        if (confirm('Remove this house pin from the map?')) {
          store.deleteMapPin(delBtn.dataset.id);
          renderPins();
        }
      }
    });

    document.getElementById('map-geocode-clients-btn').addEventListener('click', async function () {
      const btn = document.getElementById('map-geocode-clients-btn');
      const props = store.getProperties().filter(function (p) { return p.address && p.address.trim(); });
      if (!props.length) {
        layout.toast('No clients in Client Hub have a street address yet.');
        return;
      }
      const existingPins = store.getMapPins();
      let added = 0;
      btn.disabled = true;
      btn.textContent = 'Syncing...';
      try {
        for (let i = 0; i < props.length; i++) {
          const p = props[i];
          const alreadyPinned = existingPins.some(function (x) { return x.propertyId === p.id || x.label === p.name; });
          if (alreadyPinned) continue;
          let lat = p.lat;
          let lng = p.lng;
          if (!lat || !lng) {
            const url = `https://nominatim.openstreetmap.org/search?format=json&countrycodes=us&limit=1&q=${encodeURIComponent(p.address)}`;
            const r = await fetch(url);
            const arr = await r.json();
            if (arr && arr[0]) {
              lat = Number(arr[0].lat);
              lng = Number(arr[0].lon);
              store.upsertProperty(Object.assign({}, p, { lat, lng }));
            }
          }
          if (lat && lng) {
            store.upsertMapPin({
              propertyId: p.id,
              label: p.name,
              address: p.address,
              serviceSide: p.serviceType || 'both',
              lat: lat,
              lng: lng
            });
            added++;
          }
        }
        renderPins();
        layout.toast(added ? `Added ${added} client pin(s) to the map!` : 'All addressed clients are already pinned.');
      } catch (_) {
        layout.toast('Could not geocode some addresses.');
      } finally {
        btn.disabled = false;
        btn.textContent = 'Sync Clients';
      }
    });
  });
})();
