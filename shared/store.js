(function (global) {
  'use strict';

  const STORAGE_BASE_KEY = 'turfops_pro_data_v2';
  let activeStorageKey = STORAGE_BASE_KEY;
  let supabaseClient = null;
  let currentUser = null;
  let syncTimer = null;

  function todayISO(offsetDays) {
    const d = new Date();
    if (offsetDays) d.setDate(d.getDate() + offsetDays);
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function uid(prefix) {
    return (prefix || 'id') + '_' + Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);
  }

  function createEmptyData() {
    return {
      version: 2,
      activeCrewMember: 'Owner',
      crewMembers: ['Owner'],
      theme: 'light',
      themePreset: 'spraye',
      uiDensity: 'comfortable',
      weatherLocation: null,
      weatherUnit: 'F',
      companyProfile: {
        companyName: '',
        location: '',
        staffCount: 1,
        profitGoal: 0,
        budgets: {
          fertilizer: 0,
          seed: 0,
          chemical: 0,
          equipment: 0,
          labor: 0,
          other: 0
        },
        completed: false
      },
      programs: [],
      inventoryUsage: [],
      mapPins: [],
      properties: [],
      inventory: [],
      todos: [],
      dailyUpdates: [],
      calendarEvents: [],
      records: [],
      supply: {
        locations: [{ id: 'loc_main', name: 'Main Warehouse', address: '' }],
        products: [],
        catalog: [],
        customers: [],
        salesmen: [],
        orders: [],
        purchases: [],
        auditLogs: []
      }
    };
  }

  function load() {
    try {
      const raw = global.localStorage.getItem(activeStorageKey);
      if (!raw) {
        const empty = createEmptyData();
        global.localStorage.setItem(activeStorageKey, JSON.stringify(empty));
        return empty;
      }
      const parsed = JSON.parse(raw);
      return Object.assign(createEmptyData(), parsed);
    } catch (e) {
      return createEmptyData();
    }
  }

  function scheduleCloudPush(data) {
    if (!supabaseClient || !currentUser) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(function () {
      pushToCloud(data).catch(function () {});
    }, 350);
  }

  async function pushToCloud(data) {
    if (!supabaseClient || !currentUser) return;
    await supabaseClient
      .from('turf_workspaces')
      .upsert({
        user_id: currentUser.id,
        data: data,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });
  }

  async function syncFromCloud(client, user) {
    supabaseClient = client;
    currentUser = user;
    activeStorageKey = user && user.id ? `${STORAGE_BASE_KEY}_${user.id}` : STORAGE_BASE_KEY;

    if (!supabaseClient || !currentUser) return;
    try {
      const res = await supabaseClient
        .from('turf_workspaces')
        .select('data, updated_at')
        .eq('user_id', currentUser.id)
        .maybeSingle();

      if (res && res.data && res.data.data && typeof res.data.data === 'object') {
        const merged = Object.assign(createEmptyData(), res.data.data);
        global.localStorage.setItem(activeStorageKey, JSON.stringify(merged));
        global.dispatchEvent(new CustomEvent('turfops:synced', { detail: merged }));
      } else {
        const localData = load();
        await pushToCloud(localData);
        global.dispatchEvent(new CustomEvent('turfops:synced', { detail: localData }));
      }
    } catch (e) {
      // Keep cached local data if offline
    }
  }

  function save(data) {
    global.localStorage.setItem(activeStorageKey, JSON.stringify(data));
    scheduleCloudPush(data);
    return data;
  }

  function update(mutator) {
    const data = load();
    mutator(data);
    return save(data);
  }

  function getActiveCrew() {
    return load().activeCrewMember || 'Owner';
  }

  function setActiveCrew(name) {
    update(function (d) {
      d.activeCrewMember = name;
      if (!d.crewMembers.includes(name)) d.crewMembers.push(name);
    });
  }

  function addCrewMember(name) {
    const clean = (name || '').trim();
    if (!clean) return;
    update(function (d) {
      if (!d.crewMembers.includes(clean)) d.crewMembers.push(clean);
      d.activeCrewMember = clean;
    });
  }

  function getProperties() {
    return load().properties || [];
  }

  function upsertProperty(prop) {
    let savedProp;
    update(function (d) {
      const idx = d.properties.findIndex(function (p) { return p.id === prop.id; });
      savedProp = Object.assign({
        id: prop.id || uid('prop'),
        measurementAdditions: [],
        measurementExclusions: [],
        updatedAt: todayISO(0)
      }, prop, { updatedAt: todayISO(0) });
      if (idx >= 0) d.properties[idx] = savedProp;
      else d.properties.unshift(savedProp);
    });
    return savedProp;
  }

  function deleteProperty(id) {
    update(function (d) {
      d.properties = d.properties.filter(function (p) { return p.id !== id; });
    });
  }

  function getInventory() {
    return load().inventory || [];
  }

  function upsertInventory(item) {
    let savedItem;
    update(function (d) {
      const idx = d.inventory.findIndex(function (i) { return i.id === item.id; });
      savedItem = Object.assign({ id: item.id || uid('inv') }, item);
      if (idx >= 0) d.inventory[idx] = savedItem;
      else d.inventory.unshift(savedItem);
    });
    return savedItem;
  }

  function deleteInventory(id) {
    update(function (d) {
      d.inventory = d.inventory.filter(function (i) { return i.id !== id; });
    });
  }

  function adjustInventoryQty(id, delta, sourceLabel) {
    update(function (d) {
      const item = d.inventory.find(function (i) { return i.id === id; });
      if (item) {
        item.quantity = Math.max(0, Number(((Number(item.quantity) || 0) + delta).toFixed(2)));
        if (delta < 0) {
          if (!Array.isArray(d.inventoryUsage)) d.inventoryUsage = [];
          const usedQty = Math.abs(Number(delta));
          d.inventoryUsage.unshift({
            id: uid('use'),
            date: todayISO(0),
            itemId: item.id,
            itemName: item.name,
            category: item.category || '',
            packageUnit: item.packageUnit || '',
            qtyUsed: Number(usedQty.toFixed(2)),
            cost: Number((usedQty * (Number(item.costPerUnit) || 0)).toFixed(2)),
            source: sourceLabel || 'Manual adjustment'
          });
        }
      }
    });
  }

  function addRecord(rec) {
    let saved;
    update(function (d) {
      saved = Object.assign({
        id: uid('rec'),
        date: todayISO(0),
        paid: false,
        crewMember: d.activeCrewMember || 'Owner'
      }, rec);
      d.records.unshift(saved);
    });
    return saved;
  }

  function updateRecord(id, patch) {
    update(function (d) {
      const r = d.records.find(function (x) { return x.id === id; });
      if (r) Object.assign(r, patch);
    });
  }

  function upsertProgram(prog) {
    let saved;
    update(function (d) {
      if (!Array.isArray(d.programs)) d.programs = [];
      const idx = d.programs.findIndex(function (p) { return p.id === prog.id; });
      saved = Object.assign({ id: prog.id || uid('prog'), updatedAt: todayISO(0) }, prog, { updatedAt: todayISO(0) });
      if (idx >= 0) d.programs[idx] = saved;
      else d.programs.unshift(saved);
    });
    return saved;
  }

  function deleteProgram(id) {
    update(function (d) {
      d.programs = (d.programs || []).filter(function (p) { return p.id !== id; });
    });
  }

  function deleteRecord(id) {
    update(function (d) {
      d.records = d.records.filter(function (r) { return r.id !== id; });
    });
  }

  function addCalendarEvent(ev) {
    let saved;
    update(function (d) {
      saved = Object.assign({
        id: uid('ev'),
        status: 'scheduled',
        assignedTo: d.activeCrewMember || 'Tyler'
      }, ev);
      d.calendarEvents.push(saved);
    });
    return saved;
  }

  function updateCalendarEvent(id, patch) {
    update(function (d) {
      const ev = d.calendarEvents.find(function (e) { return e.id === id; });
      if (ev) Object.assign(ev, patch);
    });
  }

  function deleteCalendarEvent(id) {
    update(function (d) {
      d.calendarEvents = d.calendarEvents.filter(function (e) { return e.id !== id; });
    });
  }

  function getMapPins() {
    return load().mapPins || [];
  }

  function upsertMapPin(pin) {
    let saved = null;
    update(function (d) {
      if (!Array.isArray(d.mapPins)) d.mapPins = [];
      const existingIdx = pin.id ? d.mapPins.findIndex(function (x) { return x.id === pin.id; }) : -1;
      if (existingIdx >= 0) {
        saved = Object.assign({}, d.mapPins[existingIdx], pin, { updatedAt: todayISO(0) });
        d.mapPins[existingIdx] = saved;
      } else {
        saved = Object.assign({
          id: uid('pin'),
          label: 'Mow Stop',
          address: '',
          propertyId: '',
          serviceSide: 'mowing',
          status: 'scheduled',
          crew: d.activeCrewMember || 'Owner',
          notes: '',
          lat: 0,
          lng: 0,
          createdAt: todayISO(0)
        }, pin);
        d.mapPins.push(saved);
      }
    });
    return saved;
  }

  function deleteMapPin(id) {
    update(function (d) {
      d.mapPins = (d.mapPins || []).filter(function (x) { return x.id !== id; });
    });
  }

  function exportJSON() {
    return JSON.stringify(load(), null, 2);
  }

  function importJSON(jsonStr) {
    const parsed = JSON.parse(jsonStr);
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.properties)) {
      throw new Error('Invalid TurfOps backup file.');
    }
    save(parsed);
    return parsed;
  }

  function resetDemoData() {
    return save(createEmptyData());
  }

  function getQueryParam(name) {
    return new URLSearchParams(global.location.search).get(name);
  }

  global.TurfStore = {
    todayISO,
    uid,
    load,
    save,
    update,
    syncFromCloud,
    getActiveCrew,
    setActiveCrew,
    addCrewMember,
    getProperties,
    upsertProperty,
    deleteProperty,
    getInventory,
    upsertInventory,
    deleteInventory,
    adjustInventoryQty,
    addRecord,
    updateRecord,
    deleteRecord,
    upsertProgram,
    deleteProgram,
    addCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
    getMapPins,
    upsertMapPin,
    deleteMapPin,
    exportJSON,
    importJSON,
    resetDemoData,
    getQueryParam
  };
})(window);
