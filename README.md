# TurfOps Pro — Turf Management, Seeding & Fertilizing

A zero-build, modular turf management web app hosted on **GitHub**, deployed on **Vercel**, and backed by **Supabase Auth + Postgres** with **Whop membership gating**.

## Folder Structure

- `api/` — Vercel Serverless Functions (`/api/config`, `/api/whop/verify`, `/api/whop/webhook`)
- `home/` — Daily To-Do list + Interactive Calendar + KPIs
- `seeding/` — Seeding calculator with area units, weight differences, bag sizes, and PLS %
- `fertilizing/` — Granular & Liquid fertilizer calculators (NPK target N, liquid sizes, sprayer tank mixing)
- `measurements/` — Add turf sq ft and subtract trees, landscape beds, playgrounds, hardscapes
- `inventory/` — Add fertilizers/seeds/rates/costs + searchable stock table
- `calendar/` — Full-width Month/Week/Day turf schedule synced with Home
- `records/` — Filterable application & service history with CSV export and print view
- `properties/` — Site/property directory with net turf area
- `shared/` — Shared styles, unit conversions, cloud-synced store, topbar layout, and Auth/Whop paywall gate

## Supabase + Whop Setup

### 1. Vercel Environment Variables
In **Vercel Dashboard → `turf-ops-pro` → Settings → Environment Variables**, ensure these are set (for **Production**, **Preview**, and **Development**):

- `SUPABASE_URL` = `https://ycxutzamibabycwsqvnp.supabase.co` *(already configured)*
- `SUPABASE_PUBLISHABLE_KEY` = `sb_publishable_UO42hZGuKL2pWnM7im-l8Q_cT6iM8U0` *(already configured)*
- `SUPABASE_SERVICE_ROLE_KEY` = your Supabase secret/service role key (**Supabase Dashboard → Project Settings → API Keys**)
- `WHOP_API_KEY` = your Whop API key (**Whop Dashboard → Developers → API Keys**, with `member:basic:read` and `member:email:read` permissions)
- `WHOP_WEBHOOK_SECRET` = your Whop webhook signing secret (`ws_...` from **Whop Dashboard → Developers → Webhooks**)
- `WHOP_CHECKOUT_URL` = your Whop product/plan checkout link (e.g. `https://whop.com/checkout/plan_...`)
- *(Optional)* `ADMIN_EMAILS` = comma-separated owner/comp emails that bypass the Whop paywall for free access
- *(Optional)* `WHOP_PLAN_ID` = comma-separated `plan_...` IDs if you want to restrict access to specific plans
- *(Optional)* `WHOP_PRODUCT_ID` = comma-separated `prod_...` IDs if you want to restrict access to specific products

### 2. Whop Webhook Endpoint
In **Whop Dashboard → Developers → Webhooks → Create Webhook**:
- **URL:** `https://turf-ops-pro.vercel.app/api/whop/webhook`
- **Events:** `membership.activated`, `membership.deactivated`, `membership.went_valid`, `membership.went_invalid`, `membership.updated`

### 3. Supabase Auth Redirect URLs
In **Supabase Dashboard → Authentication → URL Configuration**:
- **Site URL:** `https://turf-ops-pro.vercel.app/home`
- **Redirect URLs:** `https://turf-ops-pro.vercel.app/**`
