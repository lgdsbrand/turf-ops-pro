'use strict';

const DEFAULT_SUPABASE_URL = 'https://ycxutzamibabycwsqvnp.supabase.co';
const DEFAULT_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_UO42hZGuKL2pWnM7im-l8Q_cT6iM8U0';
const ACTIVE_STATUSES = new Set(['active', 'trialing']);

function getSupabaseConfig() {
  return {
    url: (process.env.SUPABASE_URL || DEFAULT_SUPABASE_URL).replace(/\/+$/, ''),
    publishableKey: process.env.SUPABASE_PUBLISHABLE_KEY || DEFAULT_SUPABASE_PUBLISHABLE_KEY,
    serviceRoleKey: process.env.SUPABASE_SERVICE_ROLE_KEY || ''
  };
}

function sendJson(res, statusCode, payload) {
  res.statusCode = statusCode;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(payload));
}

async function getAuthenticatedUser(token) {
  if (!token) return null;
  const cfg = getSupabaseConfig();
  const apiKey = cfg.serviceRoleKey || cfg.publishableKey;
  const resp = await fetch(`${cfg.url}/auth/v1/user`, {
    method: 'GET',
    headers: {
      apikey: apiKey,
      Authorization: `Bearer ${token}`
    }
  });
  if (!resp.ok) return null;
  return resp.json();
}

async function supabaseAdminFetch(path, options) {
  const cfg = getSupabaseConfig();
  if (!cfg.serviceRoleKey) {
    throw new Error('Missing SUPABASE_SERVICE_ROLE_KEY environment variable.');
  }
  const headers = Object.assign({
    apikey: cfg.serviceRoleKey,
    Authorization: `Bearer ${cfg.serviceRoleKey}`,
    'Content-Type': 'application/json'
  }, (options && options.headers) || {});

  const resp = await fetch(`${cfg.url}${path}`, Object.assign({}, options, { headers }));
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (e) {
    json = text;
  }
  if (!resp.ok) {
    const msg = (json && (json.message || json.error_description || json.error)) || `Supabase error ${resp.status}`;
    throw new Error(msg);
  }
  return json;
}

async function findMembershipByUserOrEmail(userId, email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  const filters = [];
  if (userId) filters.push(`user_id.eq.${encodeURIComponent(userId)}`);
  if (cleanEmail) filters.push(`email.ilike.${encodeURIComponent(cleanEmail)}`);
  if (!filters.length) return null;

  const query = `/rest/v1/turf_memberships?select=*&or=(${filters.join(',')})&order=is_active.desc,updated_at.desc&limit=1`;
  const rows = await supabaseAdminFetch(query, { method: 'GET' });
  return Array.isArray(rows) && rows.length ? rows[0] : null;
}

async function upsertMembershipRecord(record) {
  const cleanEmail = String(record.email || '').trim().toLowerCase();
  if (!cleanEmail) throw new Error('Membership email is required.');

  const existing = await findMembershipByUserOrEmail(record.user_id, cleanEmail);
  const payload = Object.assign({}, record, {
    email: cleanEmail,
    updated_at: new Date().toISOString()
  });

  if (existing) {
    const rows = await supabaseAdminFetch(
      `/rest/v1/turf_memberships?id=eq.${encodeURIComponent(existing.id)}`,
      {
        method: 'PATCH',
        headers: { Prefer: 'return=representation' },
        body: JSON.stringify(payload)
      }
    );
    return Array.isArray(rows) ? rows[0] : existing;
  }

  const rows = await supabaseAdminFetch('/rest/v1/turf_memberships', {
    method: 'POST',
    headers: { Prefer: 'return=representation' },
    body: JSON.stringify(payload)
  });
  return Array.isArray(rows) ? rows[0] : payload;
}

function splitEnvList(val) {
  return String(val || '')
    .split(',')
    .map(function (s) { return s.trim(); })
    .filter(Boolean);
}

function isWhopMembershipMatch(membership) {
  if (!membership) return false;
  const status = String(membership.status || '').toLowerCase();
  if (!ACTIVE_STATUSES.has(status)) return false;

  const allowedPlans = splitEnvList(process.env.WHOP_PLAN_ID);
  const allowedProducts = splitEnvList(process.env.WHOP_PRODUCT_ID);

  const planId = membership.variant_id || membership.plan_id || '';
  const productId = membership.product_id || (membership.product && membership.product.id) || '';

  if (allowedPlans.length && !allowedPlans.includes(planId)) return false;
  if (allowedProducts.length && !allowedProducts.includes(productId)) return false;
  return true;
}

module.exports = {
  ACTIVE_STATUSES,
  getSupabaseConfig,
  sendJson,
  getAuthenticatedUser,
  supabaseAdminFetch,
  findMembershipByUserOrEmail,
  upsertMembershipRecord,
  isWhopMembershipMatch
};
