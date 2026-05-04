let _count = 0;
let _bar = null;
let _hideTimer = null;
let _resetTimer = null;

let _overlay = null;

function _getOverlay() {
  if (!_overlay) {
    _overlay = document.createElement('div');
    _overlay.id = 'page-loading-overlay';
    document.body.appendChild(_overlay);
  }
  return _overlay;
}

export function showPageOverlay() {
  const el = _getOverlay();
  el.offsetWidth; // force reflow for transition
  el.classList.add('visible');
}

export function hidePageOverlay() {
  _getOverlay().classList.remove('visible');
}

function _getBar() {
  if (!_bar) {
    _bar = document.createElement('div');
    _bar.id = 'loading-bar';
    document.body.prepend(_bar);
  }
  return _bar;
}

export function showLoading() {
  if (_hideTimer)  { clearTimeout(_hideTimer);  _hideTimer  = null; }
  if (_resetTimer) { clearTimeout(_resetTimer); _resetTimer = null; }
  _count++;
  const bar = _getBar();
  if (_count === 1) {
    bar.style.transition = 'none';
    bar.style.width = '0%';
    bar.style.opacity = '1';
    bar.offsetWidth; // force reflow
  }
  bar.style.transition = 'width 3s cubic-bezier(0.05, 0.5, 0.1, 1)';
  bar.style.width = '85%';
}

export function hideLoading() {
  _count = Math.max(0, _count - 1);
  if (_count > 0) return;
  const bar = _getBar();
  bar.style.transition = 'width 0.12s ease';
  bar.style.width = '100%';
  _hideTimer = setTimeout(() => {
    bar.style.transition = 'opacity 0.22s ease';
    bar.style.opacity = '0';
    _resetTimer = setTimeout(() => {
      bar.style.width = '0%';
    }, 240);
  }, 120);
}
