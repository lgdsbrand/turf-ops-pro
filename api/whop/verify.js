'use strict';

const {
  sendJson,
  getAuthenticatedUser,
  findMembershipByUserOrEmail,
  upsertMembershipRecord,
  isWhopMembershipMatch,
  getSupabaseConfig
} = require('../_shared');

async function whopFetch(path) {
  const apiKey = process.env.WHOP_API_KEY;
  if (!apiKey) throw new Error('Missing WHOP_API_KEY environment variable.');

  const resp = await fetch(`https://api.whop.com${path}`, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json'
    }
  });
  const text = await resp.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch (e) {
    json = null;
  }
  if (!resp.ok) {
    const msg = (json && (json.message || json.error)) || `Whop API returned ${resp.status}`;
    throw new Error(msg);
  }
  return json;
}

async function lookupActiveWhopMemberByEmail(email) {
  const cleanEmail = String(email || '').trim().toLowerCase();
  if (!cleanEmail) return null;

  const accountParam = process.env.WHOP_COMPANY_ID
    ? `&account_id=${encodeURIComponent(process.env.WHOP_COMPANY_ID)}`
    : '';

  const membersRes = await whopFetch(
    `/api/v1/members?query=${encodeURIComponent(cleanEmail)}&membership_status=active${accountParam}`
  );
  const members = (membersRes && membersRes.data) || [];
  const exactMember = members.find(function (m) {
    return String(m.email || '').trim().toLowerCase() === cleanEmail;
  });
  if (!exactMember) return null;

  const whopUserId = exactMember.user && exactMember.user.id ? exactMember.user.id : '';
  let matchedMembership = null;

  if (whopUserId) {
    const msRes = await whopFetch(
      `/api/v1/memberships?user_id=${encodeURIComponent(whopUserId)}&statuses=active&statuses=trialing${accountParam}`
    );
    const list = (msRes && msRes.data) || [];
    matchedMembership = list.find(isWhopMembershipMatch) || null;
  }

  // If no plan/product restriction is set and Whop already filtered membership_status=active
  const hasRestrictions = Boolean(process.env.WHOP_PLAN_ID || process.env.WHOP_PRODUCT_ID);
  if (!matchedMembership && !hasRestrictions && exactMember.status === 'joined') {
    matchedMembership = {
      id: exactMember.id,
      status: 'active',
      user_id: whopUserId,
      product_id: null,
      variant_id: null,
      manage_url: null,
      current_period_end: null
    };
  }

  if (!matchedMembership) return null;

  return {
    email: cleanEmail,
    whop_membership_id: matchedMembership.id || exactMember.id,
    whop_user_id: whopUserId || matchedMembership.user_id || null,
    whop_product_id: matchedMembership.product_id || null,
    whop_plan_id: matchedMembership.variant_id || matchedMembership.plan_id || null,
    status: String(matchedMembership.status || 'active').toLowerCase(),
    is_active: true,
    manage_url: matchedMembership.manage_url || null,
    current_period_end: matchedMembership.current_period_end || null
  };
}

function isOwnerOrCompEmail(email) {
  const clean = String(email || '').trim().toLowerCase();
  if (!clean) return false;
  const list = String(process.env.ADMIN_EMAILS || '')
    .split(',')
    .map(function (s) { return s.trim().toLowerCase(); })
    .filter(Boolean);
  return list.includes(clean);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST' && req.method !== 'GET') {
    res.setHeader('Allow', 'GET, POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  if (!token) {
    return sendJson(res, 401, { active: false, error: 'Sign in with Supabase first.' });
  }

  const supaCfg = getSupabaseConfig();
  const missingEnv = [];
  if (!supaCfg.serviceRoleKey) missingEnv.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!process.env.WHOP_API_KEY) missingEnv.push('WHOP_API_KEY');

  try {
    const user = await getAuthenticatedUser(token);
    if (!user || !user.id || !user.email) {
      return sendJson(res, 401, { active: false, error: 'Invalid or expired session.' });
    }

    if (missingEnv.length) {
      return sendJson(res, 200, {
        active: false,
        email: user.email,
        setupRequired: true,
        missingEnv: missingEnv,
        message: `Server setup incomplete: add ${missingEnv.join(', ')} in Vercel Environment Variables.`
      });
    }

    const forceRefresh = req.query && req.query.refresh === '1';
    let cached = await findMembershipByUserOrEmail(user.id, user.email);

    const isComped = isOwnerOrCompEmail(user.email) ||
      (cached && cached.is_active && (cached.status === 'owner' || cached.status === 'comped'));

    if (isComped) {
      const savedOwner = (!cached || !cached.is_active || !cached.user_id)
        ? await upsertMembershipRecord({
            user_id: user.id,
            email: user.email,
            status: (cached && cached.status === 'comped') ? 'comped' : 'owner',
            is_active: true
          })
        : cached;
      return sendJson(res, 200, {
        active: true,
        source: 'owner',
        membership: {
          status: savedOwner.status || 'owner',
          manageUrl: null,
          currentPeriodEnd: null
        }
      });
    }

    if (cached && cached.is_active && !forceRefresh) {
      if (!cached.user_id) {
        cached = await upsertMembershipRecord(Object.assign({}, cached, { user_id: user.id }));
      }
      return sendJson(res, 200, {
        active: true,
        source: 'database',
        membership: {
          status: cached.status,
          manageUrl: cached.manage_url,
          currentPeriodEnd: cached.current_period_end
        }
      });
    }

    const whopMatch = await lookupActiveWhopMemberByEmail(user.email);
    if (whopMatch) {
      const saved = await upsertMembershipRecord(Object.assign({}, whopMatch, { user_id: user.id }));
      return sendJson(res, 200, {
        active: true,
        source: 'whop_api',
        membership: {
          status: saved.status,
          manageUrl: saved.manage_url,
          currentPeriodEnd: saved.current_period_end
        }
      });
    }

    if (cached && cached.is_active && forceRefresh) {
      await upsertMembershipRecord({
        user_id: user.id,
        email: user.email,
        status: 'inactive',
        is_active: false
      });
    }

    return sendJson(res, 200, {
      active: false,
      email: user.email,
      message: 'No active Whop membership found for this email yet.'
    });
  } catch (err) {
    return sendJson(res, 500, {
      active: false,
      error: err.message || 'Could not verify Whop membership.'
    });
  }
};
