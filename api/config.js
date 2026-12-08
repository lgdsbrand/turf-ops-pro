'use strict';

const { getSupabaseConfig, sendJson } = require('./_shared');

module.exports = async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: 'Method not allowed' });
  }

  const supa = getSupabaseConfig();
  let whopCheckoutUrl = (process.env.WHOP_CHECKOUT_URL || '').trim();
  if (whopCheckoutUrl && !/^https?:\/\//i.test(whopCheckoutUrl)) {
    whopCheckoutUrl = `https://${whopCheckoutUrl}`;
  }
  const missingServerEnv = [];
  if (!supa.serviceRoleKey) missingServerEnv.push('SUPABASE_SERVICE_ROLE_KEY');
  if (!process.env.WHOP_API_KEY) missingServerEnv.push('WHOP_API_KEY');
  if (!process.env.WHOP_WEBHOOK_SECRET) missingServerEnv.push('WHOP_WEBHOOK_SECRET');
  if (!whopCheckoutUrl) missingServerEnv.push('WHOP_CHECKOUT_URL');

  return sendJson(res, 200, {
    supabaseUrl: supa.url,
    supabasePublishableKey: supa.publishableKey,
    whopCheckoutUrl: whopCheckoutUrl,
    readyForPayments: missingServerEnv.length === 0,
    missingServerEnv: missingServerEnv
  });
};
