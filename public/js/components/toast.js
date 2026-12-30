import { escapeHtml, icon } from '../utils.js';

/** Tampilkan notifikasi singkat di pojok layar. type: 'success' | 'error' | 'info' */
export function toast(message, type = 'success') {
  const root = document.getElementById('toast-root');
  if (!root) return;

  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.setAttribute('role', type === 'error' ? 'alert' : 'status');

  const iconName = type === 'error' ? 'alert' : type === 'info' ? 'info' : 'check';
  el.innerHTML = `<span class="toast-icon">${icon(iconName, 18)}</span><span class="toast-msg">${escapeHtml(message)}</span>`;
  root.appendChild(el);

  let removed = false;
  const remove = () => {
    if (removed) return;
    removed = true;
    el.classList.add('toast-out');
    setTimeout(() => el.remove(), 240);
  };

  const timer = setTimeout(remove, type === 'error' ? 4500 : 3000);
  el.addEventListener('click', () => {
    clearTimeout(timer);
    remove();
  });
}
