/* Cute minimal pink-and-white Firebase Authentication screens for Mochi AI. */
(function () {
  'use strict';

  var EYE_OPEN = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
  var EYE_OFF = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/><path d="M10.73 5.08A10.43 10.43 0 0 1 12 5c6.5 0 10 7 10 7a13.16 13.16 0 0 1-1.67 2.68"/><path d="M6.61 6.61A13.526 13.526 0 0 0 2 12s3.5 7 10 7a9.74 9.74 0 0 0 5.39-1.61"/><line x1="2" y1="2" x2="22" y2="22"/></svg>';
  var GOOGLE_G = '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/><path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/><path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>';

  var screen = null;
  var currentView = 'signin';
  var busy = false;
  var verifyEmail = '';

  function friendlyError(err) {
    var msg = String(err && (err.code || err.message || err) || '').toLowerCase();
    if (msg.indexOf('invalid-credential') !== -1 || msg.indexOf('wrong-password') !== -1 || msg.indexOf('user-not-found') !== -1 || msg.indexOf('invalid_login') !== -1) {
      return 'Incorrect email or password.';
    }
    if (msg.indexOf('email-already-in-use') !== -1) {
      return 'An account with this email already exists. Try signing in.';
    }
    if (msg.indexOf('weak-password') !== -1) {
      return 'Please choose a password with at least 6 characters.';
    }
    if (msg.indexOf('invalid-email') !== -1) {
      return 'Please enter a valid email address.';
    }
    if (msg.indexOf('network') !== -1 || msg.indexOf('offline') !== -1) {
      return 'Network error. Please check your internet connection.';
    }
    if (msg.indexOf('too-many-requests') !== -1) {
      return 'Too many attempts. Please wait a moment and try again.';
    }
    if (msg.indexOf('cancel') !== -1 || msg.indexOf('12501') !== -1 || msg.indexOf('popup-closed') !== -1) {
      return 'Sign-in was cancelled.';
    }
    return String(err && err.message || 'Could not complete sign-in. Please try again.').slice(0, 180);
  }

  function showMessage(text, kind) {
    var box = screen && screen.querySelector('#authMsg');
    if (!box) return;
    if (!text) {
      box.hidden = true;
      box.textContent = '';
      box.className = 'auth-msg';
      return;
    }
    box.textContent = text;
    box.className = 'auth-msg ' + (kind === 'info' ? 'info' : 'error');
    box.hidden = false;
  }

  function setBusy(state) {
    busy = state;
    if (!screen) return;
    screen.querySelectorAll('button, input').forEach(function (el) {
      el.disabled = state;
    });
  }

  function wirePasswordToggle(btn, input) {
    if (!btn || !input) return;
    btn.onclick = function () {
      var show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.innerHTML = show ? EYE_OFF : EYE_OPEN;
      btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
    };
  }

  function renderView(view, opts) {
    currentView = view;
    if (!screen) return;
    opts = opts || {};
    var card = screen.querySelector('.auth-card');
    if (view === 'loading') {
      card.innerHTML = [
        '<div class="auth-mascot"><img src="mochi-icon.png" alt="Mochi"></div>',
        '<h1>Mochi<span style="color:#B5456C">.</span></h1>',
        '<p class="auth-loading">Checking your account…</p>'
      ].join('');
      return;
    }

    if (view === 'signin') {
      card.innerHTML = [
        '<div class="auth-mascot"><img src="mochi-icon.png" alt="Mochi"></div>',
        '<h1>Welcome back</h1>',
        '<p class="auth-sub">Sign in to your Mochi workspace.</p>',
        '<form class="auth-form" id="authSignInForm">',
        '  <div class="auth-field"><label for="authEmail">Email</label><input id="authEmail" type="email" autocomplete="email" placeholder="you@example.com" required></div>',
        '  <div class="auth-field"><label for="authPassword">Password</label><div class="auth-pw-wrap"><input id="authPassword" type="password" autocomplete="current-password" placeholder="Enter your password" required><button type="button" class="auth-pw-toggle" id="authPwToggle" aria-label="Show password">' + EYE_OPEN + '</button></div></div>',
        '  <div class="auth-row-end"><button type="button" class="auth-link" id="authGoForgot">Forgot password?</button></div>',
        '  <button type="submit" class="auth-btn auth-btn-primary">Sign in</button>',
        '</form>',
        '<div id="authMsg" class="auth-msg" role="alert" hidden></div>',
        '<div class="auth-divider">or</div>',
        '<button type="button" class="auth-btn auth-btn-google" id="authGoogle">' + GOOGLE_G + '<span>Continue with Google</span></button>',
        '<p class="auth-switch">New to Mochi? <button type="button" class="auth-link" id="authGoSignUp">Create an account</button></p>'
      ].join('');

      wirePasswordToggle(card.querySelector('#authPwToggle'), card.querySelector('#authPassword'));
      card.querySelector('#authGoForgot').onclick = function () { renderView('forgot'); };
      card.querySelector('#authGoSignUp').onclick = function () { renderView('signup'); };
      card.querySelector('#authGoogle').onclick = handleGoogle;
      card.querySelector('#authSignInForm').onsubmit = async function (e) {
        e.preventDefault();
        if (busy) return;
        var email = card.querySelector('#authEmail').value.trim();
        var password = card.querySelector('#authPassword').value;
        showMessage('', 'error');
        setBusy(true);
        try {
          await window.MochiAuth.signInWithEmail(email, password);
        } catch (err) {
          showMessage(friendlyError(err), 'error');
        } finally {
          setBusy(false);
        }
      };
      if (opts.message) showMessage(opts.message, opts.kind || 'info');
      return;
    }

    if (view === 'signup') {
      card.innerHTML = [
        '<div class="auth-mascot"><img src="mochi-icon.png" alt="Mochi"></div>',
        '<h1>Create account</h1>',
        '<p class="auth-sub">Start your personal Mochi space.</p>',
        '<form class="auth-form" id="authSignUpForm">',
        '  <div class="auth-field"><label for="authName">Name</label><input id="authName" type="text" maxlength="60" autocomplete="name" placeholder="Your name" required></div>',
        '  <div class="auth-field"><label for="authEmail">Email</label><input id="authEmail" type="email" autocomplete="email" placeholder="you@example.com" required></div>',
        '  <div class="auth-field"><label for="authPassword">Password</label><div class="auth-pw-wrap"><input id="authPassword" type="password" minlength="6" autocomplete="new-password" placeholder="At least 6 characters" required><button type="button" class="auth-pw-toggle" id="authPwToggle" aria-label="Show password">' + EYE_OPEN + '</button></div></div>',
        '  <button type="submit" class="auth-btn auth-btn-primary">Create account</button>',
        '</form>',
        '<div id="authMsg" class="auth-msg" role="alert" hidden></div>',
        '<div class="auth-divider">or</div>',
        '<button type="button" class="auth-btn auth-btn-google" id="authGoogle">' + GOOGLE_G + '<span>Continue with Google</span></button>',
        '<p class="auth-switch">Already have an account? <button type="button" class="auth-link" id="authGoSignIn">Sign in</button></p>'
      ].join('');

      wirePasswordToggle(card.querySelector('#authPwToggle'), card.querySelector('#authPassword'));
      card.querySelector('#authGoSignIn').onclick = function () { renderView('signin'); };
      card.querySelector('#authGoogle').onclick = handleGoogle;
      card.querySelector('#authSignUpForm').onsubmit = async function (e) {
        e.preventDefault();
        if (busy) return;
        var name = card.querySelector('#authName').value.trim();
        var email = card.querySelector('#authEmail').value.trim();
        var password = card.querySelector('#authPassword').value;
        showMessage('', 'error');
        setBusy(true);
        try {
          await window.MochiAuth.signUpWithEmail(name, email, password);
        } catch (err) {
          showMessage(friendlyError(err), 'error');
        } finally {
          setBusy(false);
        }
      };
      return;
    }

    if (view === 'forgot') {
      card.innerHTML = [
        '<div class="auth-mascot"><img src="mochi-icon.png" alt="Mochi"></div>',
        '<h1>Reset password</h1>',
        '<p class="auth-sub">We’ll email you a link to reset your password.</p>',
        '<form class="auth-form" id="authForgotForm">',
        '  <div class="auth-field"><label for="authEmail">Email</label><input id="authEmail" type="email" autocomplete="email" placeholder="you@example.com" required></div>',
        '  <button type="submit" class="auth-btn auth-btn-primary">Send reset link</button>',
        '</form>',
        '<div id="authMsg" class="auth-msg" role="status" hidden></div>',
        '<p class="auth-switch"><button type="button" class="auth-link" id="authGoSignIn">Back to sign in</button></p>'
      ].join('');

      card.querySelector('#authGoSignIn').onclick = function () { renderView('signin'); };
      card.querySelector('#authForgotForm').onsubmit = async function (e) {
        e.preventDefault();
        if (busy) return;
        var email = card.querySelector('#authEmail').value.trim();
        showMessage('', 'error');
        setBusy(true);
        try {
          await window.MochiAuth.sendPasswordResetEmail(email);
          showMessage('Reset link sent! Check your inbox and spam folder.', 'info');
        } catch (err) {
          showMessage(friendlyError(err), 'error');
        } finally {
          setBusy(false);
        }
      };
      return;
    }

    if (view === 'verify') {
      verifyEmail = opts.email || verifyEmail;
      card.innerHTML = [
        '<div class="auth-mascot"><img src="mochi-icon.png" alt="Mochi"></div>',
        '<h1>Verify your email</h1>',
        '<p class="auth-sub">We sent a verification link to your email address. Open it, then tap below.</p>',
        verifyEmail ? '<div class="auth-email-pill"></div>' : '',
        '<div class="auth-verify-actions">',
        '  <button type="button" class="auth-btn auth-btn-primary" id="authCheckVerify">I’ve verified — Continue</button>',
        '  <button type="button" class="auth-btn auth-btn-soft" id="authResendVerify">Resend verification email</button>',
        '  <button type="button" class="auth-link" id="authVerifySignOut" style="margin-top:6px">Sign out</button>',
        '</div>',
        '<div id="authMsg" class="auth-msg" role="status" hidden></div>'
      ].join('');

      var pill = card.querySelector('.auth-email-pill');
      if (pill) pill.textContent = verifyEmail;

      card.querySelector('#authCheckVerify').onclick = async function () {
        if (busy) return;
        showMessage('', 'info');
        setBusy(true);
        try {
          var updated = await window.MochiAuth.reloadUser();
          if (updated && updated.emailVerified) {
            await window.MochiAuth.getIdToken(true);
            if (typeof window.onMochiAuthVerified === 'function') {
              window.onMochiAuthVerified(updated);
            }
          } else {
            showMessage('Not verified yet. Please open the link in your inbox and try again.', 'info');
          }
        } catch (err) {
          showMessage(friendlyError(err), 'error');
        } finally {
          setBusy(false);
        }
      };

      card.querySelector('#authResendVerify').onclick = async function () {
        if (busy) return;
        showMessage('', 'info');
        setBusy(true);
        try {
          await window.MochiAuth.sendEmailVerification();
          showMessage('Verification email sent again. Check your inbox.', 'info');
        } catch (err) {
          showMessage(friendlyError(err), 'error');
        } finally {
          setBusy(false);
        }
      };

      card.querySelector('#authVerifySignOut').onclick = async function () {
        if (busy) return;
        setBusy(true);
        try {
          await window.MochiAuth.signOut();
        } finally {
          setBusy(false);
        }
      };
    }
  }

  async function handleGoogle() {
    if (busy) return;
    showMessage('', 'error');
    setBusy(true);
    try {
      await window.MochiAuth.signInWithGoogle();
    } catch (err) {
      showMessage(friendlyError(err), 'error');
    } finally {
      setBusy(false);
    }
  }

  function ensureScreen() {
    if (screen) return screen;
    screen = document.createElement('div');
    screen.id = 'authScreen';
    screen.className = 'auth-screen';
    screen.innerHTML = '<div class="auth-card"></div>';
    document.body.appendChild(screen);
    return screen;
  }

  window.MochiAuthUI = {
    showLoading: function () {
      ensureScreen().hidden = false;
      renderView('loading');
    },
    showSignIn: function (opts) {
      ensureScreen().hidden = false;
      renderView('signin', opts);
    },
    showVerify: function (email) {
      ensureScreen().hidden = false;
      renderView('verify', { email: email });
    },
    hide: function () {
      if (screen) screen.hidden = true;
    },
    getCurrentView: function () {
      return currentView;
    }
  };
})();
