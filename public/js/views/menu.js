import { api } from '../api.js';
import {
  categoryIcon,
  compressImageFile,
  escapeHtml,
  formatThousands,
  icon,
  parseDigits,
  rupiah,
} from '../utils.js';
import { toast } from '../components/toast.js';
import { openModal } from '../components/modal.js';

export function renderMenu(container) {
  let destroyed = false;

  const state = {
    menus: [],
    category: 'Semua',
    search: '',
    toggling: new Set(),
  };

  async function load(showLoading = true) {
    if (showLoading) {
      container.innerHTML = `
        <div class="loading-block">
          <span class="spinner" aria-hidden="true"></span>
          <span>Memuat daftar menu…</span>
        </div>`;
    }
    try {
      const { menus } = await api.getMenus();
      if (destroyed) return;
      state.menus = menus;
      renderShell();
    } catch (error) {
      if (destroyed) return;
      if (showLoading) renderError(error.message);
      else toast(error.message, 'error');
    }
  }

  function renderError(message) {
    container.innerHTML = `
      <div class="page-head">
        <div class="page-title">
          <p class="kicker">Kelola Menu</p>
          <h1>Daftar <span class="hl">Menu</span></h1>
        </div>
      </div>
      <div class="card">
        <div class="empty-state">
          <div class="es-icon">${icon('alert', 28)}</div>
          <h3>Gagal memuat daftar menu</h3>
          <p>${escapeHtml(message)}</p>
          <button class="btn btn-primary" type="button" id="menu-retry">${icon('refresh', 16)} Coba Lagi</button>
        </div>
      </div>`;
    container.querySelector('#menu-retry')?.addEventListener('click', () => load(true));
  }

  /* -------------------------------- rendering ------------------------------- */

  function renderShell() {
    container.innerHTML = `
      <div class="page-head">
        <div class="page-title">
          <p class="kicker">Kelola Menu</p>
          <h1>Daftar <span class="hl">Menu</span></h1>
          <p class="page-sub">Atur menu makanan &amp; minuman yang tampil di halaman kasir.</p>
        </div>
        <div class="page-actions">
          <button class="btn btn-primary" type="button" id="add-menu-btn">${icon('plus', 17)} Tambah Menu</button>
        </div>
      </div>

      <div class="summary-chips" id="menu-stats"></div>

      <section class="card table-card" aria-label="Tabel menu">
        <div class="table-toolbar">
          <div class="tabs" id="menu-tabs" role="tablist" aria-label="Filter kategori menu"></div>
          <label class="search-box">
            ${icon('search', 17)}
            <input type="search" id="menu-search" placeholder="Cari menu..." autocomplete="off"
              aria-label="Cari menu" value="${escapeHtml(state.search)}" />
          </label>
        </div>
        <div id="menu-table"></div>
      </section>`;

    bindEvents();
    renderStats();
    renderTabs();
    renderTable();
  }

  function renderStats() {
    const total = state.menus.length;
    const available = state.menus.filter((menu) => menu.is_available).length;
    const soldOut = total - available;
    const stats = container.querySelector('#menu-stats');
    if (!stats) return;
    stats.innerHTML = `
      <div class="chip-stat">
        <span class="chip-icon chip-icon-green">${icon('utensils', 17)}</span>
        <div><small>Total menu</small><b class="num">${total}</b></div>
      </div>
      <div class="chip-stat">
        <span class="chip-icon chip-icon-green">${icon('check', 17)}</span>
        <div><small>Tersedia</small><b class="num">${available}</b></div>
      </div>
      <div class="chip-stat">
        <span class="chip-icon chip-icon-amber">${icon('alert', 17)}</span>
        <div><small>Sedang habis</small><b class="num">${soldOut}</b></div>
      </div>`;
  }

  function renderTabs() {
    const counts = {
      Semua: state.menus.length,
      Makanan: state.menus.filter((menu) => menu.category === 'Makanan').length,
      Minuman: state.menus.filter((menu) => menu.category === 'Minuman').length,
    };
    const tabs = container.querySelector('#menu-tabs');
    if (!tabs) return;
    tabs.innerHTML = ['Semua', 'Makanan', 'Minuman']
      .map(
        (category) => `
        <button type="button" role="tab" class="tab ${state.category === category ? 'active' : ''}"
          aria-selected="${state.category === category}" data-category="${category}">
          ${category} <span class="count">${counts[category]}</span>
        </button>`
      )
      .join('');
  }

  function filteredMenus() {
    const keyword = state.search.trim().toLowerCase();
    return state.menus.filter((menu) => {
      const matchCategory = state.category === 'Semua' || menu.category === state.category;
      const matchSearch = !keyword || menu.name.toLowerCase().includes(keyword);
      return matchCategory && matchSearch;
    });
  }

  function renderTable() {
    const wrapper = container.querySelector('#menu-table');
    if (!wrapper) return;

    if (state.menus.length === 0) {
      wrapper.innerHTML = `
        <div class="empty-state">
          <div class="es-icon">${icon('utensils', 28)}</div>
          <h3>Belum ada menu</h3>
          <p>Tambahkan menu makanan atau minuman pertama untuk mulai berjualan.</p>
          <button class="btn btn-primary" type="button" data-add-first>${icon('plus', 16)} Tambah Menu Pertama</button>
        </div>`;
      wrapper.querySelector('[data-add-first]')?.addEventListener('click', () => openForm());
      return;
    }

    const menus = filteredMenus();
    if (menus.length === 0) {
      wrapper.innerHTML = `
        <div class="empty-state">
          <div class="es-icon">${icon('search', 28)}</div>
          <h3>Menu tidak ditemukan</h3>
          <p>Coba kata kunci lain atau pilih kategori yang berbeda.</p>
        </div>`;
      return;
    }

    const rows = menus
      .map((menu) => {
        const isFood = menu.category === 'Makanan';
        return `
          <tr>
            <td data-label="Menu">
              <div class="menu-cell">
                <span class="menu-thumb sm ${isFood ? 'food' : 'drink'}">
                  ${icon(categoryIcon(menu.category), 18)}
                  ${menu.image_url ? `<img src="${escapeHtml(menu.image_url)}" alt="" loading="lazy" onerror="this.remove()" />` : ''}
                </span>
                <div>
                  <div class="cell-strong">${escapeHtml(menu.name)}</div>
                  <div class="cell-sub">ID #${menu.id}</div>
                </div>
              </div>
            </td>
            <td data-label="Kategori">
              <span class="badge badge-category">
                ${icon(categoryIcon(menu.category), 13)}${menu.category}
              </span>
            </td>
            <td class="text-right" data-label="Harga"><b class="num">${rupiah(menu.price)}</b></td>
            <td data-label="Status">
              <button type="button" class="switch ${menu.is_available ? 'on' : ''}" role="switch"
                aria-checked="${menu.is_available}" data-toggle="${menu.id}"
                aria-label="Ubah ketersediaan ${escapeHtml(menu.name)}" ${state.toggling.has(menu.id) ? 'disabled' : ''}>
                <span class="switch-track"></span>
                <span class="switch-label">${menu.is_available ? 'Tersedia' : 'Habis'}</span>
              </button>
            </td>
            <td class="text-right" data-label="Aksi">
              <div class="row-actions">
                <button class="icon-btn" type="button" data-edit="${menu.id}"
                  aria-label="Edit ${escapeHtml(menu.name)}" title="Edit menu">${icon('edit', 16)}</button>
                <button class="icon-btn icon-btn-danger" type="button" data-delete="${menu.id}"
                  aria-label="Hapus ${escapeHtml(menu.name)}" title="Hapus menu">${icon('trash', 16)}</button>
              </div>
            </td>
          </tr>`;
      })
      .join('');

    wrapper.innerHTML = `
      <div class="table-wrap">
        <table class="data-table data-table-stack">
          <thead>
            <tr>
              <th>Menu</th>
              <th>Kategori</th>
              <th class="text-right">Harga</th>
              <th>Status</th>
              <th class="text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
  }

  /* ---------------------------------- form ---------------------------------- */

  function openForm(menu = null) {
    const isEdit = Boolean(menu);
    let selectedCategory = menu?.category || 'Makanan';

    openModal(
      `
      <div class="modal-head">
        <div class="modal-heading">
          <div>
            <h2>${isEdit ? 'Edit Menu' : 'Tambah Menu'}</h2>
            <p>${isEdit ? 'Perbarui informasi menu ini.' : 'Menu baru langsung tampil di halaman kasir.'}</p>
          </div>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Tutup modal">${icon('x', 20)}</button>
      </div>
      <div class="modal-body">
        <form id="menu-form" class="form" novalidate>
          <div class="field">
            <label for="menu-name">Nama Menu</label>
            <input id="menu-name" name="name" type="text" maxlength="80" autocomplete="off"
              placeholder="Contoh: Nasi Goreng Spesial" value="${escapeHtml(menu?.name || '')}" data-autofocus />
          </div>

          <div class="field">
            <span class="field-label">Gambar Menu <span class="field-optional">Opsional</span></span>
            <div class="image-upload">
              <div class="image-preview" id="image-preview"></div>
              <div class="image-upload-side">
                <div class="image-upload-buttons">
                  <input type="file" id="menu-image-input" accept="image/jpeg,image/png,image/webp" hidden />
                  <button type="button" class="btn btn-ghost btn-sm" id="pick-image-btn"></button>
                  <button type="button" class="btn btn-ghost btn-sm image-remove-btn" id="remove-image-btn" hidden>${icon('trash', 15)} Hapus</button>
                </div>
                <small class="image-hint">JPG, PNG, atau WebP. Gambar dikompres otomatis dan dipotong rapi mengikuti kartu menu di kasir.</small>
                <p class="form-error" id="image-error" role="alert" hidden></p>
              </div>
            </div>
          </div>

          <div class="field">
            <span class="field-label">Kategori</span>
            <div class="segmented" id="category-seg" role="group" aria-label="Pilih kategori menu" data-index="${selectedCategory === 'Minuman' ? 1 : 0}">
              <span class="seg-indicator" aria-hidden="true"></span>
              <button type="button" class="seg-btn ${selectedCategory === 'Makanan' ? 'active' : ''}" data-cat="Makanan">
                ${icon('utensils', 16)} Makanan
              </button>
              <button type="button" class="seg-btn ${selectedCategory === 'Minuman' ? 'active' : ''}" data-cat="Minuman">
                ${icon('coffee', 16)} Minuman
              </button>
            </div>
          </div>

          <div class="field">
            <label for="menu-price">Harga</label>
            <div class="money-input">
              <span>Rp</span>
              <input id="menu-price" name="price" inputmode="numeric" autocomplete="off" placeholder="0"
                value="${isEdit ? formatThousands(menu.price) : ''}" />
            </div>
          </div>

          <label class="switch-row">
            <span class="switch-row-text">
              <b>Tersedia untuk dijual</b>
              <small>Matikan jika menu sedang habis.</small>
            </span>
            <input type="checkbox" id="menu-available" class="switch-input" ${!isEdit || menu.is_available ? 'checked' : ''} />
          </label>

          <p class="form-error" id="menu-form-error" role="alert" hidden></p>

          <div class="modal-actions">
            <button type="button" class="btn btn-ghost" data-close>Batal</button>
            <button type="submit" class="btn btn-primary" id="menu-save-btn">
              ${isEdit ? 'Simpan Perubahan' : 'Tambah Menu'}
            </button>
          </div>
        </form>
      </div>`,
      {
        onMount(modal, close) {
          const form = modal.querySelector('#menu-form');
          const nameInput = modal.querySelector('#menu-name');
          const priceInput = modal.querySelector('#menu-price');
          const availableInput = modal.querySelector('#menu-available');
          const errorEl = modal.querySelector('#menu-form-error');
          const saveButton = modal.querySelector('#menu-save-btn');
          const seg = modal.querySelector('#category-seg');

          const imageInput = modal.querySelector('#menu-image-input');
          const pickImageBtn = modal.querySelector('#pick-image-btn');
          const removeImageBtn = modal.querySelector('#remove-image-btn');
          const previewEl = modal.querySelector('#image-preview');
          const imageErrorEl = modal.querySelector('#image-error');

          let imageData = null; // data URL gambar baru yang belum diunggah
          let removeExistingImage = false; // true bila gambar lama akan dihapus
          let processingImage = false;
          let previewSrc = menu?.image_url || null;

          const renderImagePreview = () => {
            previewEl.classList.toggle('has-image', Boolean(previewSrc));
            previewEl.innerHTML = previewSrc
              ? `<img src="${escapeHtml(previewSrc)}" alt="Pratinjau gambar menu" />`
              : `<span class="image-preview-empty">${icon('image', 24)}<small>Belum ada gambar</small></span>`;
            if (!processingImage) {
              pickImageBtn.innerHTML = `${icon(previewSrc ? 'refresh' : 'upload', 15)} <span>${previewSrc ? 'Ganti Gambar' : 'Pilih Gambar'}</span>`;
            }
            removeImageBtn.hidden = !previewSrc;
          };

          const setProcessingImage = (busy) => {
            processingImage = busy;
            pickImageBtn.disabled = busy;
            removeImageBtn.disabled = busy;
            if (busy) {
              pickImageBtn.innerHTML = `<span class="btn-spinner btn-spinner-dark" aria-hidden="true"></span> <span>Memproses…</span>`;
            } else {
              pickImageBtn.innerHTML = `${icon(previewSrc ? 'refresh' : 'upload', 15)} <span>${previewSrc ? 'Ganti Gambar' : 'Pilih Gambar'}</span>`;
            }
          };

          const showImageError = (message) => {
            imageErrorEl.textContent = message;
            imageErrorEl.hidden = !message;
          };

          renderImagePreview();

          pickImageBtn.addEventListener('click', () => imageInput.click());

          imageInput.addEventListener('change', async () => {
            const file = imageInput.files?.[0];
            if (!file) return;
            showImageError('');
            setProcessingImage(true);
            try {
              const dataUrl = await compressImageFile(file);
              if (destroyed) return;
              imageData = dataUrl;
              removeExistingImage = false;
              previewSrc = dataUrl;
              renderImagePreview();
            } catch (error) {
              showImageError(error.message);
            } finally {
              imageInput.value = '';
              if (!destroyed) {
                setProcessingImage(false);
                renderImagePreview();
              }
            }
          });

          removeImageBtn.addEventListener('click', () => {
            showImageError('');
            imageData = null;
            removeExistingImage = Boolean(menu?.image_url);
            previewSrc = null;
            renderImagePreview();
          });

          const showError = (message) => {
            errorEl.textContent = message;
            errorEl.hidden = false;
          };

          seg.addEventListener('click', (event) => {
            const button = event.target.closest('[data-cat]');
            if (!button) return;
            selectedCategory = button.dataset.cat;
            seg.dataset.index = selectedCategory === 'Minuman' ? '1' : '0';
            seg.querySelectorAll('.seg-btn').forEach((btn) => {
              btn.classList.toggle('active', btn.dataset.cat === selectedCategory);
            });
          });

          priceInput.addEventListener('input', () => {
            priceInput.value = formatThousands(priceInput.value);
          });

          let saving = false;
          form.addEventListener('submit', async (event) => {
            event.preventDefault();
            if (saving) return;
            if (processingImage) {
              showError('Gambar masih diproses. Tunggu sebentar lalu simpan lagi.');
              return;
            }

            errorEl.hidden = true;
            const name = nameInput.value.trim().replace(/\s+/g, ' ');
            const price = parseDigits(priceInput.value);

            if (!name) {
              showError('Nama menu wajib diisi.');
              nameInput.focus();
              return;
            }
            if (name.length > 80) {
              showError('Nama menu maksimal 80 karakter.');
              nameInput.focus();
              return;
            }
            if (!price || price <= 0) {
              showError('Harga harus lebih dari 0.');
              priceInput.focus();
              return;
            }
            if (price > 1_000_000_000) {
              showError('Harga terlalu besar.');
              priceInput.focus();
              return;
            }

            saving = true;
            saveButton.disabled = true;
            saveButton.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>Menyimpan…`;

            const payload = {
              name,
              category: selectedCategory,
              price,
              is_available: availableInput.checked,
            };
            if (imageData) payload.image = imageData;
            else if (removeExistingImage) payload.remove_image = true;

            try {
              if (isEdit) await api.updateMenu(menu.id, payload);
              else await api.createMenu(payload);
              if (destroyed) return;
              close();
              toast(isEdit ? `Menu "${name}" berhasil diperbarui.` : `Menu "${name}" berhasil ditambahkan.`);
              await load(false);
            } catch (error) {
              if (destroyed) return;
              saving = false;
              saveButton.disabled = false;
              saveButton.textContent = isEdit ? 'Simpan Perubahan' : 'Tambah Menu';
              showError(error.message);
            }
          });
        },
      }
    );
  }

  function openDeleteConfirm(menu) {
    openModal(
      `
      <div class="modal-head">
        <div class="modal-heading">
          <span class="warn-icon">${icon('trash', 18)}</span>
          <div>
            <h2>Hapus menu?</h2>
            <p>Tindakan ini tidak bisa dibatalkan.</p>
          </div>
        </div>
        <button class="icon-btn" type="button" data-close aria-label="Tutup modal">${icon('x', 20)}</button>
      </div>
      <div class="modal-body">
        <p class="confirm-text">
          Menu <b>${escapeHtml(menu.name)}</b> (${rupiah(menu.price)}) akan dihapus dari daftar menu.
          Riwayat transaksi yang sudah tercatat tetap tersimpan.
        </p>
        <p class="form-error" id="delete-error" role="alert" hidden></p>
        <div class="modal-actions">
          <button type="button" class="btn btn-ghost" data-close>Batal</button>
          <button type="button" class="btn btn-danger" id="confirm-delete" data-autofocus>${icon('trash', 16)} Hapus Menu</button>
        </div>
      </div>`,
      {
        onMount(modal, close) {
          const confirmButton = modal.querySelector('#confirm-delete');
          const errorEl = modal.querySelector('#delete-error');
          let deleting = false;

          confirmButton.addEventListener('click', async () => {
            if (deleting) return;
            deleting = true;
            confirmButton.disabled = true;
            confirmButton.innerHTML = `<span class="btn-spinner" aria-hidden="true"></span>Menghapus…`;
            try {
              await api.deleteMenu(menu.id);
              if (destroyed) return;
              close();
              toast(`Menu "${menu.name}" berhasil dihapus.`);
              await load(false);
            } catch (error) {
              if (destroyed) return;
              deleting = false;
              confirmButton.disabled = false;
              confirmButton.innerHTML = `${icon('trash', 16)} Hapus Menu`;
              errorEl.textContent = error.message;
              errorEl.hidden = false;
            }
          });
        },
      }
    );
  }

  async function toggleAvailability(id, button) {
    const menu = state.menus.find((item) => item.id === id);
    if (!menu || state.toggling.has(id)) return;

    state.toggling.add(id);
    button.disabled = true;
    try {
      const { menu: updated } = await api.updateMenu(id, {
        name: menu.name,
        category: menu.category,
        price: menu.price,
        is_available: !menu.is_available,
      });
      if (destroyed) return;
      state.toggling.delete(id);
      state.menus = state.menus.map((item) => (item.id === id ? updated : item));
      toast(
        updated.is_available
          ? `"${updated.name}" kembali tersedia di kasir.`
          : `"${updated.name}" ditandai habis.`
      );
      renderStats();
      renderTabs();
      renderTable();
    } catch (error) {
      if (destroyed) return;
      state.toggling.delete(id);
      button.disabled = false;
      toast(error.message, 'error');
    }
  }

  /* --------------------------------- events --------------------------------- */

  function bindEvents() {
    container.querySelector('#add-menu-btn')?.addEventListener('click', () => openForm());

    const tabs = container.querySelector('#menu-tabs');
    tabs?.addEventListener('click', (event) => {
      const button = event.target.closest('[data-category]');
      if (!button) return;
      state.category = button.dataset.category;
      renderTabs();
      renderTable();
    });

    const searchInput = container.querySelector('#menu-search');
    searchInput?.addEventListener('input', () => {
      state.search = searchInput.value;
      renderTable();
    });

    const tableArea = container.querySelector('#menu-table');
    tableArea?.addEventListener('click', (event) => {
      const toggle = event.target.closest('[data-toggle]');
      if (toggle) {
        toggleAvailability(Number(toggle.dataset.toggle), toggle);
        return;
      }
      const edit = event.target.closest('[data-edit]');
      if (edit) {
        const menu = state.menus.find((item) => item.id === Number(edit.dataset.edit));
        if (menu) openForm(menu);
        return;
      }
      const remove = event.target.closest('[data-delete]');
      if (remove) {
        const menu = state.menus.find((item) => item.id === Number(remove.dataset.delete));
        if (menu) openDeleteConfirm(menu);
      }
    });
  }

  load(true);

  return () => {
    destroyed = true;
  };
}
