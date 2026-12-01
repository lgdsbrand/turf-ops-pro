# TurfOps Pro — Turf Management, Seeding & Fertilizing

A zero-build, modular turf management web app ready to host on **GitHub** and deploy on **Vercel**. Each tab has its own dedicated folder so you can edit or expand individual sections directly in GitHub.

## Folder Structure (One Folder per Tab)

- `home/` — Daily To-Do list (with individual crew updates & carry-over) + Interactive Calendar + KPIs
- `seeding/` — Seeding calculator with area measurement dropdowns, weight units, bag sizes, PLS %, and cost
- `fertilizing/` — Granular & Liquid fertilizer calculators (NPK target N, liquid sizes, sprayer tank mixing, liquid density/weight differences)
- `measurements/` — Add turf square footage (rectangles, circles, triangles, direct area) and subtract exclusions (trees, landscape beds, playgrounds, hardscapes)
- `inventory/` — Top form to add fertilizers/seeds/rates/costs + searchable stock table with cost per 1,000 sq ft
- `calendar/` — Full monthly turf schedule & job calendar synced with the Home page
- `records/` — Filterable application & service history with CSV export and printable view
- `properties/` — Site/property directory with net turf area and quick-jump buttons to calculators
- `shared/` — Shared styles (`styles.css`), unit conversions (`units.js`), storage/backup (`store.js`), and top navigation (`layout.js`)

---

## Deploying to GitHub & Vercel (No Local Build Tools Needed)

### 1. Push to GitHub
**Option A — Directly in GitHub's Web UI (no Git CLI needed):**
1. Create a new repository on [github.com](https://github.com/new) (e.g. `turf-ops-pro`).
2. Click **uploading an existing file** (or drag and drop all folders/files from `turf-manager/` into the repo).
3. Commit to `main`.

**Option B — With Git CLI:**
```bash
cd turf-manager
git init
git add .
git commit -m "Initial TurfOps Pro website"
git branch -M main
git remote add origin https://github.com/<your-username>/turf-ops-pro.git
git push -u origin main
```

### 2. Deploy on Vercel
1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub.
2. Select your `turf-ops-pro` repository and click **Import**.
3. Leave **Framework Preset** as `Other` (no build command or output directory override needed — root serves everything statically).
4. Click **Deploy**. Your site will be live in seconds, and every future edit you commit in any tab folder on GitHub will automatically redeploy on Vercel!
