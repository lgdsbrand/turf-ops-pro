(function (global) {
  'use strict';

  const STORAGE_BASE_KEY = 'turfops_pro_data_v1';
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

  function createSeedData() {
    const today = todayISO(0);
    const tomorrow = todayISO(1);
    const plus3 = todayISO(3);
    const yesterday = todayISO(-1);

    return {
      version: 1,
      activeCrewMember: 'Tyler',
      crewMembers: ['Tyler', 'Jordan', 'Alex', 'Sam'],
      properties: [
        {
          id: 'prop_oakridge',
          name: 'Oakridge Park — Field A',
          client: 'City Parks Dept',
          address: '410 Oakridge Blvd',
          turfType: 'Tall Fescue / Bluegrass Mix',
          grossSqFt: 62000,
          exclusionsSqFt: 4500,
          netSqFt: 57500,
          measurementAdditions: [
            { id: 'ma_1', label: 'Main Playing Field', shape: 'rect', sqFt: 62000, detail: '310 ft × 200 ft' }
          ],
          measurementExclusions: [
            { id: 'me_1', label: 'Bleachers & Dugouts', category: 'Hardscape / Building', sqFt: 3200, detail: '2 × 1,600 sq ft' },
            { id: 'me_2', label: 'Perimeter Tree Rings (4)', category: 'Trees', sqFt: 1300, detail: '4 × 325 sq ft' }
          ],
          notes: 'Irrigated 3x/week. Watch compaction along north sideline.',
          updatedAt: today
        },
        {
          id: 'prop_maple',
          name: 'Maple Street Residence',
          client: 'Henderson Family',
          address: '118 Maple St',
          turfType: 'Perennial Ryegrass',
          grossSqFt: 14800,
          exclusionsSqFt: 2600,
          netSqFt: 12200,
          measurementAdditions: [
            { id: 'ma_2', label: 'Front & Back Lawn', shape: 'direct', sqFt: 14800, detail: '14,800 sq ft' }
          ],
          measurementExclusions: [
            { id: 'me_3', label: 'Backyard Playground', category: 'Playgrounds', sqFt: 1400, detail: '35 ft × 40 ft' },
            { id: 'me_4', label: 'Mulch Beds & 3 Trees', category: 'Landscape Beds', sqFt: 1200, detail: '1,200 sq ft' }
          ],
          notes: 'Dog in backyard — use pet-safe granular blends.',
          updatedAt: today
        },
        {
          id: 'prop_westside',
          name: 'Westside Commons HOA',
          client: 'Westside HOA',
          address: '900 Westside Pkwy',
          turfType: 'Kentucky Bluegrass',
          grossSqFt: 92000,
          exclusionsSqFt: 8400,
          netSqFt: 83600,
          measurementAdditions: [
            { id: 'ma_3', label: 'Courtyard & Entry Turf', shape: 'direct', sqFt: 92000, detail: '92,000 sq ft' }
          ],
          measurementExclusions: [
            { id: 'me_5', label: 'Monument Beds & Trees', category: 'Landscape Beds', sqFt: 5200, detail: '5,200 sq ft' },
            { id: 'me_6', label: 'Pavilion & Walkways', category: 'Hardscape / Building', sqFt: 3200, detail: '3,200 sq ft' }
          ],
          notes: 'Priority visibility along entrance road.',
          updatedAt: today
        }
      ],
      inventory: [
        {
          id: 'inv_1',
          name: 'TurfPro 24-0-11 Slow Release',
          category: 'Granular Fertilizer',
          form: 'granular',
          npk: '24-0-11',
          rateValue: 3.1,
          rateUnit: 'lbs_1000',
          packageSize: 50,
          packageUnit: 'lbs',
          costPerUnit: 34.50,
          quantity: 28,
          lowStockThreshold: 6,
          densityLbsPerGal: 0,
          notes: '50% slow-release N, ~0.75 lb N per 1,000 sq ft at 3.1 lbs rate'
        },
        {
          id: 'inv_2',
          name: 'GreenBoost 15-0-0 + 6% Iron Liquid',
          category: 'Liquid Fertilizer',
          form: 'liquid',
          npk: '15-0-0',
          rateValue: 6,
          rateUnit: 'floz_1000',
          packageSize: 2.5,
          packageUnit: 'gal',
          costPerUnit: 58.00,
          quantity: 9,
          lowStockThreshold: 3,
          densityLbsPerGal: 10.6,
          notes: 'Foliar + root uptake, mix 2 gal water per 1,000 sq ft'
        },
        {
          id: 'inv_3',
          name: 'Champion Tall Fescue Blend',
          category: 'Grass Seed',
          form: 'seed',
          npk: '',
          rateValue: 6,
          rateUnit: 'lbs_1000',
          packageSize: 50,
          packageUnit: 'lbs',
          costPerUnit: 138.00,
          quantity: 12,
          lowStockThreshold: 4,
          densityLbsPerGal: 0,
          notes: '98% purity, 90% germ. Overseed 4-6 lbs, new lawn 8-10 lbs/1000'
        },
        {
          id: 'inv_4',
          name: 'Starter 18-24-12 Granular',
          category: 'Granular Fertilizer',
          form: 'granular',
          npk: '18-24-12',
          rateValue: 4,
          rateUnit: 'lbs_1000',
          packageSize: 45,
          packageUnit: 'lbs',
          costPerUnit: 42.00,
          quantity: 4,
          lowStockThreshold: 5,
          densityLbsPerGal: 0,
          notes: 'Use at seeding / overseeding for root establishment'
        }
      ],
      todos: [
        {
          id: 'todo_1',
          date: today,
          title: 'Calibrate spreader for 24-0-11 before Oakridge Park run',
          propertyId: 'prop_oakridge',
          priority: 'high',
          assignedTo: 'Tyler',
          done: false,
          completedBy: '',
          completedAt: '',
          notes: 'Target 3.1 lbs / 1,000 sq ft',
          createdBy: 'Tyler',
          createdAt: today
        },
        {
          id: 'todo_2',
          date: today,
          title: 'Load 6 jugs of GreenBoost 15-0-0 + Iron onto Spray Rig #2',
          propertyId: 'prop_westside',
          priority: 'normal',
          assignedTo: 'Jordan',
          done: true,
          completedBy: 'Jordan',
          completedAt: '07:35 AM',
          notes: 'Tank rinsed and ready',
          createdBy: 'Tyler',
          createdAt: today
        },
        {
          id: 'todo_3',
          date: today,
          title: 'Check Maple St backyard gate & measure mulch bed expansion',
          propertyId: 'prop_maple',
          priority: 'normal',
          assignedTo: 'Alex',
          done: false,
          completedBy: '',
          completedAt: '',
          notes: '',
          createdBy: 'Tyler',
          createdAt: today
        }
      ],
      dailyUpdates: [
        {
          id: 'upd_1',
          date: today,
          author: 'Jordan',
          note: 'Checked morning dew and wind (< 4 mph). Good spray window until noon.',
          createdAt: '07:30 AM'
        }
      ],
      calendarEvents: [
        {
          id: 'ev_1',
          date: today,
          title: 'Granular Fertilize — Oakridge Field A',
          type: 'fertilizing',
          propertyId: 'prop_oakridge',
          assignedTo: 'Tyler',
          status: 'scheduled',
          notes: '24-0-11 @ 3.1 lbs/1,000 sq ft'
        },
        {
          id: 'ev_2',
          date: tomorrow,
          title: 'Overseed Thin Goal Areas — Oakridge Field A',
          type: 'seeding',
          propertyId: 'prop_oakridge',
          assignedTo: 'Jordan',
          status: 'scheduled',
          notes: 'Champion Tall Fescue @ 6 lbs/1,000 sq ft'
        },
        {
          id: 'ev_3',
          date: plus3,
          title: 'Liquid Iron + N Foliar — Westside Commons',
          type: 'fertilizing',
          propertyId: 'prop_westside',
          assignedTo: 'Alex',
          status: 'scheduled',
          notes: 'GreenBoost 15-0-0 @ 6 fl oz/1,000 sq ft'
        }
      ],
      records: [
        {
          id: 'rec_1',
          date: yesterday,
          propertyId: 'prop_maple',
          propertyName: 'Maple Street Residence',
          type: 'Fertilizing',
          productName: 'TurfPro 24-0-11 Slow Release',
          areaSqFt: 12200,
          rateText: '3.1 lbs / 1,000 sq ft',
          totalAppliedText: '37.8 lbs (0.76 bags)',
          cost: 26.09,
          crewMember: 'Tyler',
          notes: 'Blew clippings off patio & playground border after app.'
        }
      ]
    };
  }

  function load() {
    try {
      const raw = global.localStorage.getItem(activeStorageKey);
      if (!raw) {
        const legacyRaw = activeStorageKey !== STORAGE_BASE_KEY
          ? global.localStorage.getItem(STORAGE_BASE_KEY)
          : null;
        if (legacyRaw) {
          const legacyParsed = Object.assign(createSeedData(), JSON.parse(legacyRaw));
          global.localStorage.setItem(activeStorageKey, JSON.stringify(legacyParsed));
          return legacyParsed;
        }
        const seed = createSeedData();
        global.localStorage.setItem(activeStorageKey, JSON.stringify(seed));
        return seed;
      }
      const parsed = JSON.parse(raw);
      return Object.assign(createSeedData(), parsed);
    } catch (e) {
      return createSeedData();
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
        const merged = Object.assign(createSeedData(), res.data.data);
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
    return load().activeCrewMember || 'Tyler';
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

  function adjustInventoryQty(id, delta) {
    update(function (d) {
      const item = d.inventory.find(function (i) { return i.id === id; });
      if (item) {
        item.quantity = Math.max(0, Number(((Number(item.quantity) || 0) + delta).toFixed(2)));
      }
    });
  }

  function addRecord(rec) {
    let saved;
    update(function (d) {
      saved = Object.assign({
        id: uid('rec'),
        date: todayISO(0),
        crewMember: d.activeCrewMember || 'Tyler'
      }, rec);
      d.records.unshift(saved);
    });
    return saved;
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
    return save(createSeedData());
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
    deleteRecord,
    addCalendarEvent,
    updateCalendarEvent,
    deleteCalendarEvent,
    exportJSON,
    importJSON,
    resetDemoData,
    getQueryParam
  };
})(window);
