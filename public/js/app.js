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
  '/laporan': { title: 'Laporan Bulanan', render: renderLaporan },
};

const view = document.getElementById('view');
const sidebar = document.getElementById('sidebar');
const sidebarBackdrop = document.getElementById('sidebar-backdrop');
const navToggle = document.getElementById('nav-toggle');

let cleanup = null;

/* --------------------------------- sidebar -------------------------------- */

function openSidebar() {
  sidebar.classList.add('open');
  sidebarBackdrop.classList.add('show');
  document.body.classList.add('nav-open');
}

function closeSidebar() {
  sidebar.classList.remove('open');
  sidebarBackdrop.classList.remove('show');
  document.body.classList.remove('nav-open');
}

navToggle?.addEventListener('click', openSidebar);
sidebarBackdrop?.addEventListener('click', closeSidebar);
sidebar.querySelectorAll('.nav-item, .brand').forEach((link) => {
  link.addEventListener('click', closeSidebar);
});

/* ---------------------------------- topbar -------------------------------- */

const topbarDate = document.getElementById('topbar-date');
if (topbarDate) topbarDate.textContent = formatDateShort(localDateString());

/* ---------------------------------- router -------------------------------- */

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
  closeSidebar();

  document.querySelectorAll('.nav-item').forEach((link) => {
    const active = link.dataset.route === path;
    link.classList.toggle('active', active);
    if (active) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  });

  document.title = `${routes[path].title} • paylo`;
  window.scrollTo(0, 0);

  cleanup = routes[path].render(view) || null;
}

window.addEventListener('hashchange', handleRoute);

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') closeSidebar();
});

handleRoute();
