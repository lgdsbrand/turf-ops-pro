'use strict';

const crypto = require('node:crypto');
const {
  sendJson,
  upsertMembershipRecord,
  isWhopMembershipMatch
} = require('../_shared');

function readRawBody(req) {
  return new Promise(function (resolve, reject) {
    if (typeof req.body === 'string') return resolve(req.body);
    if (Buffer.isBuffer(req.body)) return resolve(req.body.toString('utf8'));
    if (req.readableEnded && req.body && typeof req.body === 'object') {
      return resolve(JSON.stringify(req.body));
    }
    const chunks = [];
    req.on('data', function (chunk) { chunks.push(chunk); });
    req.on('end', function () { resolve(Buffer.concat(chunks).toString('utf8')); });
    req.on('error', reject);
  });
}

function verifyWhopSignature(rawBody, headers, secret) {
  const msgId = headers['webhook-id'];
  const timestamp = headers['webhook-timestamp'];
  const sigHeader = headers['webhook-signature'];
  if (!msgId || !timestamp || !sigHeader || !secret) return false;

  const tsNum = Number(timestamp);
  if (!Number.isFinite(tsNum) || Math.abs(Math.floor(Date.now() / 1000) - tsNum) > 300) {
    return false;
  }

  const signedContent = `${msgId}.${timestamp}.${rawBody}`;
  const expected = crypto
    .createHmac('sha256', Buffer.from(secret, 'utf8'))
    .update(signedContent, 'utf8')
    .digest('base64');
  const expectedBuf = Buffer.from(expected, 'utf8');

  const candidates = String(sigHeader)
    .split(/\s+/)
    .map(function (part) { return part.split(','); })
    .filter(function (parts) { return parts[0] === 'v1' && parts[1]; })
    .map(function (parts) { return parts[1]; });

  return candidates.some(function (sig) {
    const actualBuf = Buffer.from(sig, 'utf8');
    return actualBuf.length === expectedBuf.length && crypto.timingSafeEqual(actualBuf, expectedBuf);
  });
}

async function resolveMemberEmail(data) {
  const direct = (data.user && data.user.email) || (data.member && data.member.email) || data.email;
  if (direct) return String(direct).trim().toLowerCase();

  const apiKey = process.env.WHOP_API_KEY;
  if (!apiKey) return '';

  if (data.member_id) {
    const resp = await fetch(`https://api.whop.com/api/v1/members/${encodeURIComponent(data.member_id)}`, {
      headers: { Authorization: `Bearer ${apiKey}` }
    });
    if (resp.ok) {
      const member = await resp.json();
      if (member && member.email) return String(member.email).trim().toLowerCase();
    }
  }
  return '';
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const secret = process.env.WHOP_WEBHOOK_SECRET;
  if (!secret) {
    return sendJson(res, 500, { error: 'Missing WHOP_WEBHOOK_SECRET environment variable.' });
  }

  try {
    const rawBody = await readRawBody(req);
    if (!verifyWhopSignature(rawBody, req.headers, secret)) {
      return sendJson(res, 401, { error: 'Invalid webhook signature.' });
    }

    const event = JSON.parse(rawBody);
    const eventType = String(event.type || event.action || '');
    const data = event.data || {};

    const email = await resolveMemberEmail(data);
    if (!email) {
      return sendJson(res, 200, { received: true, skipped: 'No email on membership event.' });
    }

    const active = eventType.includes('deactivated') || eventType.includes('went_invalid')
      ? false
      : isWhopMembershipMatch(data);

    await upsertMembershipRecord({
      email: email,
      whop_membership_id: data.id || null,
      whop_user_id: data.user_id || null,
      whop_product_id: data.product_id || null,
      whop_plan_id: data.variant_id || data.plan_id || null,
      status: String(data.status || (active ? 'active' : 'inactive')).toLowerCase(),
      is_active: active,
      manage_url: data.manage_url || null,
      current_period_end: data.current_period_end || null
    });

    return sendJson(res, 200, { received: true, email: email, active: active });
  } catch (err) {
    return sendJson(res, 500, { error: err.message || 'Webhook processing error' });
  }
};
