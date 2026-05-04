import { supabase } from './supabase.js';

let _currentUser = null;

export function getCurrentUser() {
  return _currentUser;
}

export async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  _currentUser = session?.user ?? null;

  supabase.auth.onAuthStateChange((event, sess) => {
    if (event === 'PASSWORD_RECOVERY') {
      _showOverlay();
      _setupForms();
      _showNewPasswordForm();
      return;
    }
    _currentUser = sess?.user ?? null;
  });

  if (_currentUser) {
    _hideOverlay();
  } else {
    _showOverlay();
    _setupForms();
  }
  return _currentUser;
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signUp(email, password) {
  const { data, error } = await supabase.auth.signUp({ email, password });
  if (error) throw error;
  return data.user;
}

export async function signOut() {
  await supabase.auth.signOut();
  window.location.reload();
}

export async function resetPassword(email) {
  const { error } = await supabase.auth.resetPasswordForEmail(email, {
    redirectTo: window.location.origin + window.location.pathname,
  });
  if (error) throw error;
}

export async function updatePassword(newPassword) {
  const { error } = await supabase.auth.updateUser({ password: newPassword });
  if (error) throw error;
}

// ---- UI Helpers ----

function _showNewPasswordForm() {
  // Hide tabs and main/forgot sections, show new-password section
  document.querySelector('.auth-tabs').classList.add('hidden');
  document.getElementById('auth-main-fields').classList.add('hidden');
  document.getElementById('auth-forgot-section').classList.add('hidden');
  document.getElementById('auth-newpass-section').classList.remove('hidden');
  setTimeout(() => document.getElementById('auth-newpass-input').focus(), 50);
}

function _showOverlay() {
  document.getElementById('auth-overlay').classList.remove('hidden');
}

function _hideOverlay() {
  document.getElementById('auth-overlay').classList.add('hidden');
}

function _showAuthError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.style.display = '';
}

function _clearAuthError() {
  const el = document.getElementById('auth-error');
  el.textContent = '';
  el.style.display = 'none';
}

function _setLoading(loading) {
  const btn = document.getElementById('auth-submit-btn');
  btn.disabled = loading;
  btn.textContent = loading ? 'Loading…' : document.getElementById('auth-tab-login').classList.contains('active') ? 'Sign In' : 'Create Account';
}

let _formsSetup = false;
function _setupForms() {
  if (_formsSetup) return;
  _formsSetup = true;
  const tabLogin    = document.getElementById('auth-tab-login');
  const tabRegister = document.getElementById('auth-tab-register');
  const submitBtn   = document.getElementById('auth-submit-btn');

  // Forgot password elements
  const forgotLinkWrap  = document.getElementById('auth-forgot-link-wrap');
  const forgotLink      = document.getElementById('auth-forgot-link');
  const mainFields      = document.getElementById('auth-main-fields');
  const forgotSection   = document.getElementById('auth-forgot-section');
  const resetEmailInput = document.getElementById('auth-reset-email');
  const resetBtn        = document.getElementById('auth-reset-btn');
  const resetSuccess    = document.getElementById('auth-reset-success');
  const resetError      = document.getElementById('auth-reset-error');
  const backLink        = document.getElementById('auth-back-link');

  let mode = 'login';

  function _showMainForm() {
    forgotSection.classList.add('hidden');
    mainFields.classList.remove('hidden');
    resetSuccess.classList.add('hidden');
    resetBtn.classList.remove('hidden');
    resetBtn.disabled = false;
    resetBtn.textContent = 'Send Reset Link';
    resetError.style.display = 'none';
    resetError.textContent = '';
  }

  function _showForgotForm() {
    mainFields.classList.add('hidden');
    forgotSection.classList.remove('hidden');
    const savedEmail = document.getElementById('auth-email').value.trim();
    if (savedEmail) resetEmailInput.value = savedEmail;
    setTimeout(() => resetEmailInput.focus(), 50);
  }

  // New password form (after clicking reset link in email)
  const newpassBtn     = document.getElementById('auth-newpass-btn');
  const newpassInput   = document.getElementById('auth-newpass-input');
  const newpassConfirm = document.getElementById('auth-newpass-confirm');
  const newpassError   = document.getElementById('auth-newpass-error');

  newpassBtn.addEventListener('click', async () => {
    const pw  = newpassInput.value;
    const pw2 = newpassConfirm.value;
    if (pw.length < 6) {
      newpassError.textContent = 'Password must be at least 6 characters.';
      newpassError.style.display = '';
      return;
    }
    if (pw !== pw2) {
      newpassError.textContent = 'Passwords do not match.';
      newpassError.style.display = '';
      return;
    }
    newpassError.style.display = 'none';
    newpassBtn.disabled = true;
    newpassBtn.textContent = 'Saving…';
    try {
      await updatePassword(pw);
      window.location.reload();
    } catch (err) {
      newpassError.textContent = err.message;
      newpassError.style.display = '';
      newpassBtn.disabled = false;
      newpassBtn.textContent = 'Set New Password';
    }
  });

  [newpassInput, newpassConfirm].forEach(el => {
    el.addEventListener('keydown', e => { if (e.key === 'Enter') newpassBtn.click(); });
  });

  forgotLink.addEventListener('click', _showForgotForm);

  backLink.addEventListener('click', () => {
    _showMainForm();
    _clearAuthError();
  });

  resetBtn.addEventListener('click', async () => {
    const email = resetEmailInput.value.trim();
    if (!email) { resetError.textContent = 'Enter your email address.'; resetError.style.display = ''; return; }
    resetError.style.display = 'none';
    resetBtn.disabled = true;
    resetBtn.textContent = 'Sending…';
    try {
      await resetPassword(email);
      resetSuccess.classList.remove('hidden');
      resetBtn.classList.add('hidden');
    } catch (err) {
      resetError.textContent = err.message;
      resetError.style.display = '';
      resetBtn.disabled = false;
      resetBtn.textContent = 'Send Reset Link';
    }
  });

  // Pre-fill last used email
  const savedEmail = localStorage.getItem('flowtask_last_email');
  if (savedEmail) {
    document.getElementById('auth-email').value = savedEmail;
    setTimeout(() => document.getElementById('auth-password').focus(), 50);
  }

  // Show/hide password toggle
  document.getElementById('auth-toggle-password').addEventListener('click', () => {
    const input   = document.getElementById('auth-password');
    const isHidden = input.type === 'password';
    input.type = isHidden ? 'text' : 'password';
    document.getElementById('eye-icon-show').style.display = isHidden ? 'none' : '';
    document.getElementById('eye-icon-hide').style.display = isHidden ? '' : 'none';
  });

  tabLogin.addEventListener('click', () => {
    mode = 'login';
    tabLogin.classList.add('active');
    tabRegister.classList.remove('active');
    submitBtn.textContent = 'Sign In';
    forgotLinkWrap.classList.remove('hidden');
    _clearAuthError();
  });

  tabRegister.addEventListener('click', () => {
    mode = 'register';
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    submitBtn.textContent = 'Create Account';
    forgotLinkWrap.classList.add('hidden');
    _showMainForm();
    _clearAuthError();
  });

  submitBtn.addEventListener('click', _handleSubmit);
  document.getElementById('auth-password').addEventListener('keydown', e => {
    if (e.key === 'Enter') _handleSubmit();
  });

  async function _handleSubmit() {
    const email    = document.getElementById('auth-email').value.trim();
    const password = document.getElementById('auth-password').value;
    if (!email || !password) {
      _showAuthError('Email and password are required.');
      return;
    }
    _clearAuthError();
    _setLoading(true);
    try {
      if (mode === 'login') {
        await signIn(email, password);
      } else {
        await signUp(email, password);
      }
      localStorage.setItem('flowtask_last_email', email);
      window.location.reload();
    } catch (err) {
      _showAuthError(err.message);
      _setLoading(false);
    }
  }
}
