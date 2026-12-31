import { renderKasir } from './views/kasir.js';
import { renderRiwayat } from './views/riwayat.js';
import { renderMenu } from './views/menu.js';
import { renderLaporan } from './views/laporan.js';
import { closeModal } from './components/modal.js';
import { formatDateShort, localDateString } from './utils.js';

const routes = {
  '/kasir': { title: 'Kasir', render: renderKasir },
  '/riwayat': { title: 'Riwayat Transaksi', render: renderRiwayat },
  '/menu': { title: 'Kelola Menu', render: renderMenu },
  '/laporan': { title: 'Laporan Keuangan', render: renderLaporan },
};

const view = document.getElementById('view');
const navToggle = document.getElementById('nav-toggle');
const phoneMenu = document.getElementById('phone-menu');
const phoneSheet = phoneMenu?.querySelector('.phone-menu-sheet');

let cleanup = null;
let lastFocusedBeforeMenu = null;

/* ------------------------------- phone menu ------------------------------- */

function focusableIn(root) {
  return [...root.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
    (el) => el.offsetParent !== null
  );
}

function openMenu() {
  if (!phoneMenu) return;
  lastFocusedBeforeMenu = document.activeElement;
  phoneMenu.hidden = false;
  requestAnimationFrame(() => phoneMenu.classList.add('open'));
  navToggle?.setAttribute('aria-expanded', 'true');
  document.body.classList.add('menu-open');
  const first = focusableIn(phoneSheet)[0];
  first?.focus({ preventScroll: true });
}

function closeMenu({ restoreFocus = false } = {}) {
  if (!phoneMenu || phoneMenu.hidden) return;
  phoneMenu.classList.remove('open');
  navToggle?.setAttribute('aria-expanded', 'false');
  document.body.classList.remove('menu-open');
  const finish = () => {
    if (!phoneMenu.classList.contains('open')) phoneMenu.hidden = true;
  };
  window.setTimeout(finish, 350);
  if (restoreFocus && lastFocusedBeforeMenu instanceof HTMLElement) {
    lastFocusedBeforeMenu.focus({ preventScroll: true });
  }
}

navToggle?.addEventListener('click', () => {
  if (phoneMenu?.hidden) openMenu();
  else closeMenu({ restoreFocus: true });
});

phoneMenu?.addEventListener('click', (event) => {
  if (event.target.closest('[data-menu-close]')) closeMenu({ restoreFocus: true });
});

document.addEventListener('keydown', (event) => {
  if (phoneMenu?.hidden) return;
  if (event.key === 'Escape') {
    closeMenu({ restoreFocus: true });
    return;
  }
  if (event.key === 'Tab' && phoneSheet) {
    const items = focusableIn(phoneSheet);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    if (event.shiftKey && (document.activeElement === first || !phoneSheet.contains(document.activeElement))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }
});

/* ---------------------------------- topbar -------------------------------- */

const topbarDate = document.getElementById('topbar-date');
if (topbarDate) topbarDate.textContent = formatDateShort(localDateString());

/* ---------------------------------- router -------------------------------- */

function markActive(path) {
  document.querySelectorAll('[data-route]').forEach((link) => {
    const active = link.dataset.route === path;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });
}

function handleRoute() {
  const raw = location.hash.replace(/^#/, '') || '/kasir';
  const path = routes[raw] ? raw : '/kasir';

  if (!routes[raw]) {
    history.replaceState(null, '', '#/kasir');
  }

  if (typeof cleanup === 'function') {
    try {
      cleanup();
    } catch (error) {
      console.error(error);
    }
    cleanup = null;
  }

  closeModal();
  closeMenu();
  markActive(path);

  document.title = `${routes[path].title} • paylo`;
  window.scrollTo(0, 0);

  cleanup = routes[path].render(view) || null;
}

window.addEventListener('hashchange', handleRoute);

handleRoute();
