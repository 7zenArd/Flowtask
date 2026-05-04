import { supabase } from './supabase.js';

let _currentUser = null;

export function getCurrentUser() {
  return _currentUser;
}

export async function initAuth() {
  const { data: { session } } = await supabase.auth.getSession();
  _currentUser = session?.user ?? null;

  supabase.auth.onAuthStateChange((_event, sess) => {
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

// ---- UI Helpers ----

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

function _setupForms() {
  const tabLogin    = document.getElementById('auth-tab-login');
  const tabRegister = document.getElementById('auth-tab-register');
  const submitBtn   = document.getElementById('auth-submit-btn');
  let mode = 'login';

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
    _clearAuthError();
  });

  tabRegister.addEventListener('click', () => {
    mode = 'register';
    tabRegister.classList.add('active');
    tabLogin.classList.remove('active');
    submitBtn.textContent = 'Create Account';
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
