let closeCurrent = null;

function getFocusable(root) {
  return [...root.querySelectorAll(
    'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((el) => el.offsetParent !== null || el === document.activeElement);
}

function trapFocus(event, modal) {
  const focusable = getFocusable(modal);
  if (focusable.length === 0) {
    event.preventDefault();
    modal.focus();
    return;
  }
  const first = focusable[0];
  const last = focusable[focusable.length - 1];
  const active = document.activeElement;

  if (event.shiftKey && (active === first || !modal.contains(active))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && (active === last || !modal.contains(active))) {
    event.preventDefault();
    first.focus();
  }
}

/** Tutup modal yang sedang terbuka (jika ada). */
export function closeModal() {
  if (!closeCurrent) return;
  const close = closeCurrent;
  closeCurrent = null;
  close();
}

/**
 * Buka modal.
 * @param {string} innerHTML isi modal (tanpa backdrop)
 * @param {{ className?: string, onMount?: (modal: HTMLElement, close: () => void) => void, closeOnBackdrop?: boolean }} options
 */
export function openModal(innerHTML, { className = '', onMount, closeOnBackdrop = true } = {}) {
  closeModal();

  const root = document.getElementById('modal-root');
  const lastFocused = document.activeElement;

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.innerHTML = `<div class="modal ${className}" role="dialog" aria-modal="true" tabindex="-1">${innerHTML}</div>`;
  root.appendChild(backdrop);

  const modal = backdrop.querySelector('.modal');
  document.body.classList.add('modal-open');

  let downOnBackdrop = false;

  const onKeyDown = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      closeModal();
    } else if (event.key === 'Tab') {
      trapFocus(event, modal);
    }
  };
  document.addEventListener('keydown', onKeyDown);

  const cleanup = () => {
    document.removeEventListener('keydown', onKeyDown);
    backdrop.remove();
    document.body.classList.remove('modal-open');
    if (lastFocused && typeof lastFocused.focus === 'function' && lastFocused.isConnected) {
      lastFocused.focus({ preventScroll: true });
    }
  };

  const close = () => {
    if (closeCurrent === close) closeCurrent = null;
    cleanup();
  };

  closeCurrent = close;

  backdrop.addEventListener('mousedown', (event) => {
    downOnBackdrop = event.target === backdrop;
  });
  backdrop.addEventListener('click', (event) => {
    if (closeOnBackdrop && event.target === backdrop && downOnBackdrop) {
      closeModal();
      return;
    }
    const closer = event.target.closest('[data-close]');
    if (closer && backdrop.contains(closer)) closeModal();
  });

  if (typeof onMount === 'function') onMount(modal, closeModal);

  requestAnimationFrame(() => {
    if (!modal.isConnected) return;
    const target = modal.querySelector('[data-autofocus]') || getFocusable(modal)[0] || modal;
    target.focus({ preventScroll: true });
  });

  return closeModal;
}
