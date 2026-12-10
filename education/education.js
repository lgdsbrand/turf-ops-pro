(function () {
  'use strict';

  const layout = window.TurfLayout;
  const esc = layout.escapeHtml;

  const NUTRIENTS = [
    { name: 'Nitrogen', sym: 'N', cat: 'Primary Macro', role: 'Drives shoot density, leaf blade growth, chlorophyll production, and deep green color.', def: 'Pale yellow-green turf (chlorosis) starting on older leaves, thin canopy, slow recovery.', tip: '0.5–1.0 lb N/1,000 sq ft per app; blend quick + slow release to avoid surge growth or disease.' },
    { name: 'Phosphorus', sym: 'P / P₂O₅', cat: 'Primary Macro', role: 'Essential for root initiation, seedling establishment, ATP energy transfer, and tillering.', def: 'Stunted growth, purplish/reddish leaf tint in cool weather, weak root mass.', tip: 'Use starter fert at seeding/sodding; test soil before routine apps (regulated in some states).' },
    { name: 'Potassium', sym: 'K / K₂O', cat: 'Primary Macro', role: 'Regulates stomata (water retention), cell wall strength, heat/drought tolerance, and winter hardiness.', def: 'Scorched/yellow leaf margins, wilting under mild heat, weak wear tolerance.', tip: 'Apply ahead of summer heat and before winter dormancy; sulfate of potash lowers salt burn.' },
    { name: 'Calcium', sym: 'Ca', cat: 'Secondary Macro', role: 'Strengthens cell walls, displaces excess sodium (Na), and improves soil flocculation and root tips.', def: 'Deformed new leaf tips, poor root elongation, tight/compacted sodic soils.', tip: 'Gypsum supplies Ca without raising pH; calcitic lime raises acidic soil pH.' },
    { name: 'Magnesium', sym: 'Mg', cat: 'Secondary Macro', role: 'Central atom in every chlorophyll molecule; activates phosphorus uptake and enzyme activity.', def: 'Interveinal yellowing/reddish stripes on older blades.', tip: 'Dolomitic lime or magnesium sulfate (Epsom) when soil tests show low Mg.' },
    { name: 'Sulfur', sym: 'S', cat: 'Secondary Macro', role: 'Builds amino acids/proteins, enhances deep green color with N, and helps lower high alkaline soil pH.', def: 'Uniform yellowing on younger leaves (resembles N deficiency but starts on new growth).', tip: 'Ammonium sulfate or elemental sulfur helps lower high pH soils and boost color.' },
    { name: 'Iron', sym: 'Fe', cat: 'Micronutrient', role: 'Catalyst for chlorophyll synthesis and photosynthesis — delivers dark green color without pushing excessive mowing growth.', def: 'Interveinal chlorosis (yellow leaves with green veins) on newest blades; common in high pH (>7.2) soils.', tip: 'Foliar chelated iron (Fe-EDTA/DTPA/EDDHA) or ferrous sulfate gives fast green-up.' },
    { name: 'Manganese', sym: 'Mn', cat: 'Micronutrient', role: 'Supports photosynthesis, oxygen evolution, lignin strength, and natural resistance to diseases like Take-All Patch.', def: 'Grayish-tan speckling or interveinal chlorosis on young leaves.', tip: 'Often paired with Iron in foliar turf programs on sandy or high-pH greens/lawns.' },
    { name: 'Zinc', sym: 'Zn', cat: 'Micronutrient', role: 'Activates auxin (root growth hormone) synthesis and enzyme systems.', def: 'Stunted short leaves, bleached/bronzed patches in high-P or high-pH soils.', tip: 'Small foliar doses (chelated Zn) support spring root push.' },
    { name: 'Copper', sym: 'Cu', cat: 'Micronutrient', role: 'Strengthens lignin/cell walls, aids respiration and protein metabolism.', def: 'Bluish-green curling leaf tips and dieback.', tip: 'Needed in trace amounts; excess Cu is toxic to roots, so soil test first.' },
    { name: 'Boron', sym: 'B', cat: 'Micronutrient', role: 'Regulates cell division, sugar transport, and root tip development.', def: 'Brittle, thick leaf tips and poor root branching in leached sandy soils.', tip: 'Very narrow safety margin — apply only at very low micro-rates.' },
    { name: 'Molybdenum', sym: 'Mo', cat: 'Micronutrient', role: 'Key enzyme cofactor that converts nitrate into usable amino acids inside grass plants.', def: 'Pale mottled leaves resembling N deficiency even when N is present.', tip: 'Availability drops in acidic soils; liming often restores Mo uptake.' },
    { name: 'Chlorine', sym: 'Cl', cat: 'Micronutrient', role: 'Aids osmotic balance and stomatal opening; helps suppress certain root diseases.', def: 'Rare in turf; wilting/bronzing in extremely leached soils.', tip: 'Supplied naturally via muriate of potash (KCl) or irrigation water.' },
    { name: 'Nickel', sym: 'Ni', cat: 'Micronutrient', role: 'Required for urease enzyme to break down urea nitrogen into usable plant ammonia.', def: 'Leaf-tip burn/necrosis after foliar urea applications.', tip: 'Trace levels prevent urea toxicity in intensive foliar programs.' },
    { name: 'Humic & Fulvic Acids', sym: 'C / Carbon', cat: 'Biostimulant', role: 'Increases Cation Exchange Capacity (CEC), chelates bound soil nutrients, and stimulates beneficial soil microbes.', def: 'Poor fertilizer efficiency, hard/compacted low-organic-matter soils.', tip: 'Tank-mix fulvic acid with liquid N/Fe for better foliar penetration; apply humic granularly for soil building.' },
    { name: 'Seaweed / Kelp Extract', sym: 'Cytokinin', cat: 'Biostimulant', role: 'Supplies natural cytokinins, auxins, and betaines that stimulate rooting and heat/drought stress recovery.', def: 'Slow summer recovery and shallow root systems.', tip: 'Ideal in pre-summer stress and overseeding programs.' }
  ];

  const AMINO_ACIDS = [
    { name: 'L-Proline', role: 'Heat, Drought & Salt Osmoprotectant', help: 'Accumulates inside grass cells during drought/heat to maintain turgor pressure, protect cell membranes, and speed recovery after stress.' },
    { name: 'Glycine', role: 'Natural Micronutrient Chelator & Chlorophyll Builder', help: 'Smallest amino acid; forms glycine-chelated Iron/Manganese that penetrates turf leaves rapidly and builds chlorophyll molecules.' },
    { name: 'L-Glutamic Acid', role: 'Nitrogen Assimilation & Stomatal Control', help: 'Central hub for synthesizing all other amino acids inside the plant, boosting chlorophyll and assisting stomata opening/closing.' },
    { name: 'L-Tryptophan', role: 'Root Hormone (Auxin / IAA) Precursor', help: 'Direct precursor to Indole-3-Acetic Acid (auxin), promoting deeper fibrous root growth after aerification, seeding, or sodding.' },
    { name: 'L-Alanine', role: 'Chlorophyll & Cold Tolerance Support', help: 'Supports chlorophyll production, protein synthesis, and resistance to cool-season stress and early frosts.' },
    { name: 'L-Arginine', role: 'Root Development & Polyamine Stress Shield', help: 'High-nitrogen amino acid that produces polyamines to stabilize roots during heat, cold, and salinity stress.' },
    { name: 'L-Methionine', role: 'Root Growth & Ethylene Regulation', help: 'Precursor to ethylene and sulfur-containing compounds; supports root hair formation and balanced maturity.' },
    { name: 'L-Aspartic Acid', role: 'Energy Metabolism & Nitrogen Reserve', help: 'Feeds the Krebs energy cycle and serves as a nitrogen transport molecule during rapid spring/fall recovery.' },
    { name: 'L-Lysine', role: 'Chlorophyll & Disease Defense', help: 'Stimulates chlorophyll formation and activates natural systemic resistance pathways.' },
    { name: 'L-Phenylalanine', role: 'Lignin & Cell Wall Reinforcement', help: 'Precursor to lignin and phenolic compounds that toughen leaf blades against foot traffic and fungal invasion.' },
    { name: 'L-Valine', role: 'Seedling Vigor & Stress Adaptation', help: 'Enhances early germination vigor and helps turf adapt to sudden temperature swings.' },
    { name: 'L-Serine & L-Threonine', role: 'Cell Membrane Integrity', help: 'Supports cell wall proteins and helps plants tolerate heat, mowing stress, and herbicide recovery.' }
  ];

  const PROBLEMS = [
    {
      title: 'Brown Patch (Rhizoctonia solani)',
      cat: 'Disease',
      season: 'Summer (Warm, Humid Nights > 68°F)',
      id: 'Circular brownish-tan patches (6 in to several feet), sometimes with a dark "smoke ring" border in morning dew and irregular lesions on tall fescue blades.',
      chemicals: ['Azoxystrobin (Heritage)', 'Propiconazole (Banner Maxx)', 'Pyraclostrobin (Insignia)', 'Fluoxastrobin'],
      tips: 'Avoid heavy quick-release Nitrogen before hot/humid spells; water early morning (4–8 AM) so leaves dry fast.'
    },
    {
      title: 'Dollar Spot (Clarireedia)',
      cat: 'Disease',
      season: 'Late Spring – Early Fall',
      id: 'Small silver-dollar sized bleached/straw circles that merge into larger patches; hourglass-shaped tan lesions with reddish-brown borders on grass blades.',
      chemicals: ['Propiconazole', 'Thiophanate-methyl (3336)', 'Fluxapyxad (Xzemplar)', 'Boscalid (Emerald)'],
      tips: 'Often triggered by low Nitrogen and heavy morning dew. Light spoon-feeding N (0.25 lb/1,000) helps turf outgrow light infections.'
    },
    {
      title: 'Pythium Blight',
      cat: 'Disease',
      season: 'Extreme Heat + High Humidity / Poor Drainage',
      id: 'Greasy, water-soaked dark streaks following mower paths or drainage swales; white cottony mycelium visible in early morning.',
      chemicals: ['Mefenoxam (Subdue Maxx)', 'Cyazofamid (Segway)', 'Propamocarb (Banol)', 'Azoxystrobin'],
      tips: 'Rotate FRAC groups carefully; improve drainage and stop watering at night immediately.'
    },
    {
      title: 'Red Thread (Laetisaria fuciformis)',
      cat: 'Disease',
      season: 'Cool, Wet Spring / Fall',
      id: 'Irregular tan/pinkish patches with bright coral-pink or red thread-like fungal strands extending from leaf tips.',
      chemicals: ['Azoxystrobin', 'Propiconazole', 'Flutolanil (ProStar)'],
      tips: 'Common on Nitrogen-deficient fescue/ryegrass. Often resolves quickly with a balanced Nitrogen application.'
    },
    {
      title: 'White Grubs (Japanese Beetle, Chafer)',
      cat: 'Pest',
      season: 'Preventative: May–July | Curative: Aug–Oct',
      id: 'Spongy turf that peels back like loose carpet with roots chewed off; C-shaped white larvae with brown heads in top 2 inches of soil; skunks/raccoons digging.',
      chemicals: ['Preventative: Chlorantraniliprole (Acelepryn) or Imidacloprid (Merit)', 'Curative (late summer): Trichlorfon (Dylox)'],
      tips: 'Water in immediately with 0.5 in of irrigation so product reaches the root zone.'
    },
    {
      title: 'Chinch Bugs / Sod Webworms / Armyworms',
      cat: 'Pest',
      season: 'Mid-Summer – Early Fall',
      id: 'Expanding dry/straw patches in full sun (looks like drought stress that doesn\'t recover after watering); chewed/notched blades or moths flying at dusk.',
      chemicals: ['Bifenthrin (Talstar)', 'Lambda-cyhalothrin (Scimitar)', 'Chlorantraniliprole (Acelepryn — caterpillars/armyworms)', 'Carbaryl'],
      tips: 'Soap flush test confirms pests in 5 minutes. Do not water heavily right after foliar contact sprays unless label directs.'
    },
    {
      title: 'Crabgrass & Goosegrass (Annual Grassy Weeds)',
      cat: 'Weed',
      season: 'Pre-Emergent: Soil Temp 55°F | Post: Summer',
      id: 'Coarse, light-green prostrate clumps with wide blades spreading outward from a central crown in thin/hot turf edges.',
      chemicals: ['Pre-Emergent: Prodiamine (Barricade) or Dithiopyr (Dimension)', 'Post-Emergent: Quinclorac (Drive XLR8 + MSO) or Fenoxaprop (Acclaim Extra)'],
      tips: 'Wait 4–8+ weeks after pre-emergent before seeding (or use Mesotrione/Tenacity at seeding time!).'
    },
    {
      title: 'Dandelion, Clover & Ground Ivy (Broadleaf Weeds)',
      cat: 'Weed',
      season: 'Spring & Fall (Best control in Fall)',
      id: 'Yellow puffball flowers, 3-leaflet creeping clover mats, or scalloped-edge creeping ground ivy/wild violet.',
      chemicals: ['3-Way Herbicide (2,4-D + MCPP + Dicamba — e.g., Trimec / SpeedZone)', 'Triclopyr (Turflon Ester — best for Clover, Ground Ivy, Wild Violet)', 'Carfentrazone blends'],
      tips: 'Spray when weeds are actively growing and temps are 60–85°F; avoid spraying stressed turf over 85°F.'
    },
    {
      title: 'Yellow Nutsedge (Nutgrass)',
      cat: 'Weed',
      season: 'Summer (Moist / Low Areas)',
      id: 'Shiny lime-green, stiff triangular stems ("sedges have edges") growing noticeably faster than surrounding lawn after mowing.',
      chemicals: ['Halosulfuron (SedgeHammer)', 'Sulfentrazone (Dismiss)', 'Imazosulfuron (Celero)'],
      tips: 'Never pull nutsedge — pulling breaks off underground nutlets and multiplies shoots!'
    },
    {
      title: 'Poa Annua (Annual Bluegrass)',
      cat: 'Weed',
      season: 'Fall Pre-Emergent / Spring Seedheads',
      id: 'Light apple-green clumps with boat-shaped leaf tips and prolific whitish seedheads even at low mowing heights.',
      chemicals: ['Fall Pre-Emergent: Prodiamine or Dithiopyr (soil temp <70°F)', 'Post/Selective: Ethofumesate (Prograss) or Mesotrione (Tenacity)'],
      tips: 'Fall pre-emergent timing (late summer/early fall) is the most reliable control in cool-season lawns.'
    }
  ];

  function renderNutrients() {
    const q = (document.getElementById('nut-search').value || '').trim().toLowerCase();
    const cat = document.getElementById('nut-cat').value;
    const rows = NUTRIENTS.filter(function (n) {
      if (cat !== 'all' && n.cat !== cat) return false;
      if (q && !`${n.name} ${n.sym} ${n.cat} ${n.role} ${n.def} ${n.tip}`.toLowerCase().includes(q)) return false;
      return true;
    });
    document.getElementById('nut-tbody').innerHTML = rows.length
      ? rows.map(function (n) {
          return `
            <tr>
              <td><strong>${esc(n.name)}</strong></td>
              <td><span class="badge badge-green">${esc(n.sym)}</span></td>
              <td>${esc(n.cat)}</td>
              <td>${esc(n.role)}</td>
              <td class="small muted">${esc(n.def)}</td>
              <td class="small">${esc(n.tip)}</td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="6" style="text-align:center; padding:1.5rem;" class="muted">No nutrients match your search.</td></tr>';
  }

  function renderAminos() {
    const q = (document.getElementById('amino-search').value || '').trim().toLowerCase();
    const rows = AMINO_ACIDS.filter(function (a) {
      return !q || `${a.name} ${a.role} ${a.help}`.toLowerCase().includes(q);
    });
    document.getElementById('amino-tbody').innerHTML = rows.length
      ? rows.map(function (a) {
          return `
            <tr>
              <td><strong>${esc(a.name)}</strong></td>
              <td><span class="badge badge-blue">${esc(a.role)}</span></td>
              <td>${esc(a.help)}</td>
            </tr>
          `;
        }).join('')
      : '<tr><td colspan="3" style="text-align:center; padding:1.5rem;" class="muted">No amino acids match your search.</td></tr>';
  }

  function renderSolver() {
    const q = (document.getElementById('solver-search').value || '').trim().toLowerCase();
    const cat = document.getElementById('solver-cat').value;
    const items = PROBLEMS.filter(function (p) {
      if (cat !== 'all' && p.cat !== cat) return false;
      if (q && !`${p.title} ${p.cat} ${p.season} ${p.id} ${p.chemicals.join(' ')} ${p.tips}`.toLowerCase().includes(q)) return false;
      return true;
    });
    const el = document.getElementById('solver-list');
    if (!items.length) {
      el.innerHTML = '<div class="empty-state" style="grid-column:1/-1;">No matching turf problems found.</div>';
      return;
    }
    el.innerHTML = items.map(function (p) {
      const badgeCls = p.cat === 'Disease' ? 'badge-amber' : (p.cat === 'Pest' ? 'badge-red' : 'badge-green');
      const chems = p.chemicals.map(function (c) {
        return `<li style="margin-bottom:0.2rem;"><strong>${esc(c)}</strong></li>`;
      }).join('');
      return `
        <div class="card stack" style="background:var(--surface-alt);">
          <div class="card-header" style="margin-bottom:0.2rem;">
            <h3 class="card-title">${esc(p.title)}</h3>
            <span class="badge ${badgeCls}">${esc(p.cat)}</span>
          </div>
          <div class="small muted"><strong>Peak Season:</strong> ${esc(p.season)}</div>
          <div class="small"><strong>How to Identify:</strong> ${esc(p.id)}</div>
          <div class="small">
            <strong>Chemical Treatment Options:</strong>
            <ul style="margin:0.3rem 0 0 1.1rem; padding:0;">${chems}</ul>
          </div>
          <div class="small muted" style="border-top:1px dashed var(--border); padding-top:0.45rem;">
            <strong>Pro Tip:</strong> ${esc(p.tips)}
          </div>
        </div>
      `;
    }).join('');
  }

  document.addEventListener('DOMContentLoaded', function () {
    layout.init('education');
    renderNutrients();
    renderAminos();
    renderSolver();

    document.getElementById('edu-section-tabs').addEventListener('click', function (e) {
      const btn = e.target.closest('button[data-sec]');
      if (!btn) return;
      const target = btn.dataset.sec;
      document.querySelectorAll('#edu-section-tabs button').forEach(function (b) {
        b.classList.toggle('active', b === btn);
      });
      document.getElementById('sec-nutrients').style.display = target === 'nutrients' ? 'flex' : 'none';
      document.getElementById('sec-aminos').style.display = target === 'aminos' ? 'flex' : 'none';
      document.getElementById('sec-solver').style.display = target === 'solver' ? 'flex' : 'none';
    });

    document.getElementById('nut-search').addEventListener('input', renderNutrients);
    document.getElementById('nut-cat').addEventListener('change', renderNutrients);
    document.getElementById('amino-search').addEventListener('input', renderAminos);
    document.getElementById('solver-search').addEventListener('input', renderSolver);
    document.getElementById('solver-cat').addEventListener('change', renderSolver);
  });
})();
