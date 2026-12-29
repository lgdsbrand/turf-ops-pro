(function (global) {
  'use strict';

  const FALLBACK_CONFIG = {
    supabaseUrl: 'https://ycxutzamibabycwsqvnp.supabase.co',
    supabasePublishableKey: 'sb_publishable_UO42hZGuKL2pWnM7im-l8Q_cT6iM8U0',
    whopCheckoutUrl: ''
  };

  let supabase = null;
  let config = Object.assign({}, FALLBACK_CONFIG);
  let gateEl = null;

  function esc(str) {
    return String(str == null ? '' : str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function ensureGate() {
    if (!gateEl) {
      gateEl = document.createElement('div');
      gateEl.id = 'turf-auth-gate';
      gateEl.className = 'auth-gate';
      document.body.insertBefore(gateEl, document.body.firstChild);
    }
    gateEl.style.display = 'grid';
    document.body.classList.remove('turf-unlocked');
    return gateEl;
  }

  function unlockApp(user, membership) {
    document.body.classList.add('turf-unlocked');
    if (gateEl) gateEl.style.display = 'none';
    const isOwner = Boolean(membership && (membership.status === 'owner' || membership.isAdmin));
    global.__TURF_IS_OWNER__ = isOwner;
    if (global.TurfLayout && typeof global.TurfLayout.setAccountInfo === 'function') {
      global.TurfLayout.setAccountInfo({
        email: user.email,
        isOwner: isOwner,
        manageUrl: membership && membership.manageUrl ? membership.manageUrl : '',
        onSignOut: signOut
      });
    }
    global.dispatchEvent(new CustomEvent('turfops:unlocked', { detail: { user, membership, isOwner } }));
  }

  async function signOut() {
    if (supabase) {
      await supabase.auth.signOut();
    }
    try {
      global.sessionStorage.removeItem('turfops_whop_verified_v1');
    } catch (e) {}
    renderAuthScreen('Signed out.', 'success');
  }

  function renderLoading(message) {
    const el = ensureGate();
    el.innerHTML = `
      <div class="auth-card">
        <div class="auth-brand">
          <span class="brand-badge">🌿</span>
          <div>
            <div style="font-weight:800; font-size:1.2rem;">TurfOps Pro</div>
            <div class="small muted">Member Access Verification</div>
          </div>
        </div>
        <p class="muted" style="margin:0;">${esc(message || 'Checking your member session...')}</p>
      </div>
    `;
  }

  function renderAuthScreen(noticeMsg, noticeType, initialTab) {
    const el = ensureGate();
    let mode = initialTab || 'signin';

    function draw() {
      const alertHtml = noticeMsg
        ? `<div class="auth-alert ${noticeType || 'error'}" style="margin-bottom:0.85rem;">${esc(noticeMsg)}</div>`
        : '';

      const submitLabel = mode === 'signup'
        ? 'Create Member Account'
        : (mode === 'reset' ? 'Send Password Reset Email' : 'Sign In');

      el.innerHTML = `
        <div class="auth-card">
          <div class="auth-brand">
            <span class="brand-badge">🌿</span>
            <div>
              <div style="font-weight:800; font-size:1.25rem;">TurfOps Pro</div>
              <div class="small muted">Turf • Seeding • Fertilizing</div>
            </div>
          </div>

          <div class="segmented" style="width:100%; margin-bottom:1rem;">
            <button type="button" data-auth-tab="signin" class="${mode === 'signin' ? 'active' : ''}" style="flex:1;">Sign In</button>
            <button type="button" data-auth-tab="signup" class="${mode === 'signup' ? 'active' : ''}" style="flex:1;">Sign Up</button>
            <button type="button" data-auth-tab="reset" class="${mode === 'reset' ? 'active' : ''}" style="flex:1;">Reset</button>
          </div>

          ${alertHtml}

          <form id="turf-auth-form" class="stack">
            <div class="field">
              <label for="auth-email">Email Address (use your Whop checkout email)</label>
              <input type="email" id="auth-email" class="input" required autocomplete="email" placeholder="you@company.com" />
            </div>
            ${mode !== 'reset' ? `
              <div class="field">
                <label for="auth-password">Password</label>
                <input type="password" id="auth-password" class="input" required minlength="6" autocomplete="${mode === 'signup' ? 'new-password' : 'current-password'}" placeholder="Minimum 6 characters" />
              </div>
            ` : ''}
            <button type="submit" class="btn btn-primary" id="auth-submit-btn" style="width:100%; padding:0.65rem;">${submitLabel}</button>
          </form>

          <p class="small muted" style="margin:0.9rem 0 0; text-align:center;">
            Active Whop membership is required to access TurfOps Pro.
          </p>
        </div>
      `;

      el.querySelectorAll('[data-auth-tab]').forEach(function (btn) {
        btn.addEventListener('click', function () {
          mode = btn.dataset.authTab;
          noticeMsg = '';
          draw();
        });
      });

      el.querySelector('#turf-auth-form').addEventListener('submit', async function (e) {
        e.preventDefault();
        const email = el.querySelector('#auth-email').value.trim();
        const passwordEl = el.querySelector('#auth-password');
        const password = passwordEl ? passwordEl.value : '';
        const btn = el.querySelector('#auth-submit-btn');
        btn.disabled = true;
        btn.textContent = 'Please wait...';

        try {
          if (mode === 'signup') {
            const { data, error } = await supabase.auth.signUp({
              email: email,
              password: password,
              options: { emailRedirectTo: global.location.origin + '/home' }
            });
            if (error) throw error;
            if (data && data.session) {
              await verifyAndEnter(data.session);
            } else {
              noticeType = 'success';
              noticeMsg = 'Account created! Check your email for the confirmation link, then sign in.';
              mode = 'signin';
              draw();
            }
          } else if (mode === 'reset') {
            const { error } = await supabase.auth.resetPasswordForEmail(email, {
              redirectTo: global.location.origin + '/home'
            });
            if (error) throw error;
            noticeType = 'success';
            noticeMsg = 'Password reset email sent. Check your inbox.';
            draw();
          } else {
            const { data, error } = await supabase.auth.signInWithPassword({
              email: email,
              password: password
            });
            if (error) throw error;
            await verifyAndEnter(data.session);
          }
        } catch (err) {
          noticeType = 'error';
          noticeMsg = err.message || 'Authentication failed.';
          draw();
        }
      });
    }

    draw();
  }

  function renderPaywallScreen(user, verifyRes) {
    const el = ensureGate();
    const checkoutUrl = buildCheckoutUrl(user.email);
    const setupWarn = verifyRes && verifyRes.setupRequired && Array.isArray(verifyRes.missingEnv)
      ? `<div class="auth-alert warn" style="margin-bottom:0.9rem;">
           <strong>Admin Setup Needed:</strong> Add these Environment Variables in Vercel Project Settings:<br />
           <code>${esc(verifyRes.missingEnv.join(', '))}</code>
         </div>`
      : '';

    const statusMsg = verifyRes && verifyRes.message && !verifyRes.setupRequired
      ? `<div class="auth-alert error" style="margin-bottom:0.9rem;">${esc(verifyRes.message)}</div>`
      : '';

    el.innerHTML = `
      <div class="auth-card">
        <div class="auth-brand">
          <span class="brand-badge">🌿</span>
          <div>
            <div style="font-weight:800; font-size:1.25rem;">Membership Required</div>
            <div class="small muted">Signed in as <strong>${esc(user.email)}</strong></div>
          </div>
        </div>

        ${setupWarn}
        ${statusMsg}

        <p class="muted" style="margin-top:0; font-size:0.9rem;">
          To unlock TurfOps Pro calculators, property measurements, inventory, records, and crew schedule, subscribe with the same email address (<strong>${esc(user.email)}</strong>).
        </p>

        <div class="stack">
          ${checkoutUrl
            ? `<a class="btn btn-primary" href="${esc(checkoutUrl)}" target="_blank" rel="noopener noreferrer" style="width:100%; padding:0.65rem;">Subscribe on Whop →</a>`
            : `<div class="auth-alert warn">Checkout link not configured yet — add <code>WHOP_CHECKOUT_URL</code> in Vercel Environment Variables.</div>`
          }
          <button type="button" class="btn btn-soft" id="whop-reverify-btn" style="width:100%; padding:0.6rem;">
            I Already Paid — Verify Membership
          </button>
          <button type="button" class="btn" id="whop-signout-btn" style="width:100%;">
            Sign Out / Switch Email
          </button>
        </div>
      </div>
    `;

    el.querySelector('#whop-reverify-btn').addEventListener('click', async function () {
      const btn = el.querySelector('#whop-reverify-btn');
      btn.disabled = true;
      btn.textContent = 'Checking Whop...';
      const { data } = await supabase.auth.getSession();
      if (data && data.session) {
        await verifyAndEnter(data.session, true);
      } else {
        renderAuthScreen('Session expired. Please sign in again.', 'error');
      }
    });

    el.querySelector('#whop-signout-btn').addEventListener('click', signOut);
  }

  function buildCheckoutUrl(email) {
    let base = (config.whopCheckoutUrl || '').trim();
    if (!base) return '';
    if (!/^https?:\/\//i.test(base)) base = `https://${base}`;
    try {
      const u = new URL(base);
      if (email && !u.searchParams.has('email')) {
        u.searchParams.set('email', email);
      }
      return u.toString();
    } catch (e) {
      return base;
    }
  }

  async function checkWhopMembership(accessToken, forceRefresh) {
    const url = forceRefresh ? '/api/whop/verify?refresh=1' : '/api/whop/verify';
    const resp = await fetch(url, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json'
      }
    });
    return resp.json();
  }

  async function ensureProfile(user) {
    try {
      await supabase.from('turf_profiles').upsert({
        user_id: user.id,
        email: user.email,
        updated_at: new Date().toISOString()
      }, { onConflict: 'user_id' });
    } catch (e) {}
  }

  async function verifyAndEnter(session, forceRefresh) {
    if (!session || !session.access_token || !session.user) {
      renderAuthScreen();
      return;
    }

    const cacheKey = 'turfops_whop_verified_v1';
    if (!forceRefresh) {
      try {
        const cached = JSON.parse(global.sessionStorage.getItem(cacheKey) || 'null');
        if (cached && cached.userId === session.user.id && cached.exp > Date.now()) {
          unlockApp(session.user, cached.membership);
          if (global.TurfStore) {
            global.TurfStore.syncFromCloud(supabase, session.user);
          }
          // Background re-check to catch cancellations
          checkWhopMembership(session.access_token, false).then(function (bgRes) {
            if (!bgRes || !bgRes.active) {
              global.sessionStorage.removeItem(cacheKey);
              renderPaywallScreen(session.user, bgRes);
            }
          }).catch(function () {});
          return;
        }
      } catch (e) {}
    }

    renderLoading('Verifying your Whop membership...');
    try {
      const verifyRes = await checkWhopMembership(session.access_token, forceRefresh);
      if (verifyRes && verifyRes.active) {
        try {
          global.sessionStorage.setItem(cacheKey, JSON.stringify({
            userId: session.user.id,
            membership: verifyRes.membership || {},
            exp: Date.now() + 3 * 60 * 1000
          }));
        } catch (e) {}
        await ensureProfile(session.user);
        if (global.TurfStore) {
          await global.TurfStore.syncFromCloud(supabase, session.user);
        }
        unlockApp(session.user, verifyRes.membership);
      } else {
        renderPaywallScreen(session.user, verifyRes);
      }
    } catch (err) {
      renderPaywallScreen(session.user, {
        active: false,
        message: 'Could not reach verification server. Please try again.'
      });
    }
  }

  async function loadConfig() {
    try {
      const resp = await fetch('/api/config', { cache: 'no-store' });
      if (resp.ok) {
        const json = await resp.json();
        config = Object.assign({}, FALLBACK_CONFIG, json);
      }
    } catch (e) {}
  }

  async function initGate() {
    renderLoading('Loading TurfOps Pro...');
    await loadConfig();

    if (!global.supabase || typeof global.supabase.createClient !== 'function') {
      renderAuthScreen('Could not load Supabase client library. Please check your connection and refresh.', 'error');
      return;
    }

    supabase = global.supabase.createClient(config.supabaseUrl, config.supabasePublishableKey);

    const { data } = await supabase.auth.getSession();
    if (!data || !data.session) {
      renderAuthScreen();
      return;
    }

    // Validate token with Supabase Auth server
    const userCheck = await supabase.auth.getUser();
    if (userCheck.error || !userCheck.data || !userCheck.data.user) {
      await supabase.auth.signOut();
      renderAuthScreen('Please sign in to continue.', 'error');
      return;
    }

    await verifyAndEnter(data.session, false);
  }

  document.addEventListener('DOMContentLoaded', initGate);

  global.TurfAuth = {
    signOut,
    getClient: function () { return supabase; }
  };
})(window);
