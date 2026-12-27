let state = {
  admin: null,
  activeTab: 'dashboard',
  bookingFilter: 'all',
  bookingSearch: '',
  bookings: [],
  menu: [],
  spaces: [],
  messages: [],
  settings: {}
};

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => el.classList.add('hidden'), 3200);
}

function statusLabel(s) {
  const map = {
    pending: 'Menunggu',
    confirmed: 'Terkonfirmasi',
    completed: 'Selesai',
    cancelled: 'Dibatalkan'
  };
  return map[s] || s;
}

function spaceCatLabel(c) {
  if (c === 'scenic') return 'Pemandangan';
  if (c === 'indoor') return 'Indoor';
  if (c === 'outdoor') return 'Outdoor';
  return c;
}

async function api(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !url.includes('/login')) {
    showLogin();
    throw new Error(data.error || 'Sesi berakhir');
  }
  if (!res.ok) throw new Error(data.error || 'Permintaan gagal');
  return data;
}

function showLogin() {
  document.getElementById('loginView').classList.remove('hidden');
  document.getElementById('adminApp').classList.add('hidden');
}

function showAdminApp(admin) {
  state.admin = admin;
  document.getElementById('loginView').classList.add('hidden');
  document.getElementById('adminApp').classList.remove('hidden');
  document.getElementById('adminGreeting').textContent = `Login sebagai ${admin.display_name} (@${admin.username})`;
  loadAllAdminData();
}

function switchTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('#sidebarNav .nav-item').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.tab-panel').forEach((panel) => {
    panel.classList.toggle('hidden', panel.id !== `tab-${tab}`);
  });

  const titles = {
    dashboard: 'Ringkasan Operasional',
    bookings: 'Kelola Booking Tempat',
    menu: 'Kelola Pilihan Menu',
    spaces: 'Kelola Area Indoor, Outdoor & Pemandangan',
    messages: 'Pesan Masuk & Pertanyaan Event',
    settings: 'Pengaturan Tempat & Kontak'
  };
  document.getElementById('pageTitle').textContent = titles[tab] || 'Admin Panel';
}

async function loadAllAdminData() {
  try {
    const [dash, bRes, mRes, sRes, msgRes, setRes] = await Promise.all([
      api('/api/admin/dashboard'),
      api('/api/admin/bookings'),
      api('/api/admin/menu'),
      api('/api/admin/spaces'),
      api('/api/admin/messages'),
      api('/api/admin/settings')
    ]);

    state.bookings = bRes.bookings || [];
    state.menu = mRes.menu || [];
    state.spaces = sRes.spaces || [];
    state.messages = msgRes.messages || [];
    state.settings = setRes.settings || {};

    renderDashboard(dash);
    renderBookings();
    renderMenuTable();
    renderSpacesTable();
    renderMessagesTable();
    populateSettingsForm();
  } catch (err) {
    showToast(err.message);
  }
}

function renderDashboard(dash) {
  const s = dash.stats;
  const badgeP = document.getElementById('badgePending');
  badgeP.textContent = s.pendingBookings;
  badgeP.classList.toggle('hidden', s.pendingBookings === 0);

  const badgeU = document.getElementById('badgeUnread');
  badgeU.textContent = s.unreadMessages;
  badgeU.classList.toggle('hidden', s.unreadMessages === 0);

  document.getElementById('statsGrid').innerHTML = `
    <div class="stat-card">
      <div class="stat-label">Menunggu Konfirmasi</div>
      <div class="stat-num" style="color:#b45309">${s.pendingBookings}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Booking Hari Ini</div>
      <div class="stat-num" style="color:var(--pine)">${s.todayBookings}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Menu Tersedia / Total</div>
      <div class="stat-num">${s.availableMenu} / ${s.totalMenu}</div>
    </div>
    <div class="stat-card">
      <div class="stat-label">Area &amp; Spot Aktif</div>
      <div class="stat-num">${s.totalSpaces}</div>
    </div>
  `;

  const tbody = document.getElementById('recentBookingsBody');
  const recent = dash.recentBookings || [];
  if (recent.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6">Belum ada data reservasi.</td></tr>';
    return;
  }

  tbody.innerHTML = recent
    .map(
      (b) => `
      <tr>
        <td><strong>${escapeHtml(b.booking_code)}</strong></td>
        <td>
          <strong>${escapeHtml(b.customer_name)}</strong><br />
          <span style="font-size:0.82rem; color:var(--ink-muted)">${escapeHtml(b.phone)}</span>
        </td>
        <td>${escapeHtml(b.booking_date)}<br /><span style="font-size:0.82rem">${escapeHtml(b.booking_time)} WIB</span></td>
        <td>${escapeHtml(b.area_preference)}<br /><span style="font-size:0.82rem">${b.guests} tamu</span></td>
        <td><span class="pill status-${escapeHtml(b.status)}">${statusLabel(b.status)}</span></td>
        <td>
          <div style="display:flex; gap:6px; flex-wrap:wrap">
            ${
              b.status === 'pending'
                ? `<button class="btn btn-primary btn-sm" onclick="updateBookingStatus(${b.id}, 'confirmed')">Konfirmasi</button>`
                : ''
            }
            ${
              b.status === 'confirmed'
                ? `<button class="btn btn-outline btn-sm" onclick="updateBookingStatus(${b.id}, 'completed')">Selesai</button>`
                : ''
            }
          </div>
        </td>
      </tr>
    `
    )
    .join('');
}

function renderBookings() {
  const tbody = document.getElementById('allBookingsBody');
  const q = state.bookingSearch.toLowerCase();
  const list = state.bookings.filter((b) => {
    const statusOk = state.bookingFilter === 'all' || b.status === state.bookingFilter;
    const searchOk =
      !q ||
      b.booking_code.toLowerCase().includes(q) ||
      b.customer_name.toLowerCase().includes(q) ||
      b.phone.toLowerCase().includes(q);
    return statusOk && searchOk;
  });

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="6" style="color:var(--ink-muted)">Tidak ada booking yang cocok.</td></tr>';
    return;
  }

  tbody.innerHTML = list
    .map((b) => {
      const waPhone = b.phone.replace(/[^0-9]/g, '').replace(/^0/, '62');
      const waMsg = encodeURIComponent(
        `Halo Kak ${b.customer_name}, reservasi Sahva Coffee Anda (${b.booking_code}) untuk ${b.booking_date} pukul ${b.booking_time} di ${b.area_preference} telah kami ${b.status === 'confirmed' ? 'KONFIRMASI' : 'terima'}. Sampai jumpa!`
      );
      return `
        <tr>
          <td><strong>${escapeHtml(b.booking_code)}</strong></td>
          <td>
            <strong>${escapeHtml(b.customer_name)}</strong><br />
            <span style="font-size:0.82rem; color:var(--ink-muted)">${escapeHtml(b.phone)}</span>
            ${b.email ? `<br /><span style="font-size:0.78rem; color:var(--ink-muted)">${escapeHtml(b.email)}</span>` : ''}
          </td>
          <td>${escapeHtml(b.booking_date)}<br /><span style="font-size:0.82rem">${escapeHtml(b.booking_time)} WIB (${b.guests} org)</span></td>
          <td>
            <strong>${escapeHtml(b.area_preference)}</strong>
            ${b.notes ? `<div style="font-size:0.82rem; color:var(--ink-muted); margin-top:4px">"${escapeHtml(b.notes)}"</div>` : ''}
          </td>
          <td>
            <select class="form-control" style="padding:5px 8px; font-size:0.82rem" onchange="updateBookingStatus(${b.id}, this.value)">
              <option value="pending" ${b.status === 'pending' ? 'selected' : ''}>Menunggu</option>
              <option value="confirmed" ${b.status === 'confirmed' ? 'selected' : ''}>Terkonfirmasi</option>
              <option value="completed" ${b.status === 'completed' ? 'selected' : ''}>Selesai</option>
              <option value="cancelled" ${b.status === 'cancelled' ? 'selected' : ''}>Dibatalkan</option>
            </select>
          </td>
          <td>
            <div style="display:flex; gap:6px; flex-wrap:wrap">
              <a href="https://wa.me/${waPhone}?text=${waMsg}" target="_blank" rel="noopener noreferrer" class="btn btn-outline btn-sm">WA</a>
              <button type="button" class="btn btn-danger btn-sm" onclick="deleteBooking(${b.id})">Hapus</button>
            </div>
          </td>
        </tr>
      `;
    })
    .join('');
}

window.updateBookingStatus = async (id, status) => {
  try {
    await api(`/api/admin/bookings/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status })
    });
    showToast('Status booking diperbarui');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

window.deleteBooking = async (id) => {
  if (!confirm('Hapus data booking ini secara permanen?')) return;
  try {
    await api(`/api/admin/bookings/${id}`, { method: 'DELETE' });
    showToast('Booking dihapus');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

function renderMenuTable() {
  const tbody = document.getElementById('menuTableBody');
  if (state.menu.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">Belum ada menu.</td></tr>';
    return;
  }

  tbody.innerHTML = state.menu
    .map(
      (m) => `
      <tr>
        <td><img src="${escapeHtml(m.image_url)}" alt="${escapeHtml(m.name)}" class="thumb-sm" /></td>
        <td>
          <strong>${escapeHtml(m.name)}</strong>
          ${m.badge ? `<span class="pill" style="background:#f5e6dc; color:#9a3412; margin-left:6px">${escapeHtml(m.badge)}</span>` : ''}
          <div style="font-size:0.82rem; color:var(--ink-muted); max-width:340px">${escapeHtml(m.description)}</div>
        </td>
        <td>${escapeHtml(m.category)}</td>
        <td>
          <button type="button" class="btn btn-sm ${m.is_available ? 'btn-primary' : 'btn-outline'}" onclick="toggleMenuAvailability(${m.id}, ${m.is_available ? 0 : 1})">
            ${m.is_available ? 'Tersedia' : 'Habis'}
          </button>
        </td>
        <td>
          <div style="display:flex; gap:6px">
            <button type="button" class="btn btn-outline btn-sm" onclick="openMenuModal(${m.id})">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="deleteMenu(${m.id})">Hapus</button>
          </div>
        </td>
      </tr>
    `
    )
    .join('');
}

window.toggleMenuAvailability = async (id, nextVal) => {
  try {
    await api(`/api/admin/menu/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ is_available: Boolean(nextVal) })
    });
    showToast(nextVal ? 'Menu ditandai tersedia' : 'Menu ditandai habis');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

window.deleteMenu = async (id) => {
  if (!confirm('Hapus menu ini?')) return;
  try {
    await api(`/api/admin/menu/${id}`, { method: 'DELETE' });
    showToast('Menu dihapus');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

function renderSpacesTable() {
  const tbody = document.getElementById('spacesTableBody');
  if (state.spaces.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5">Belum ada area.</td></tr>';
    return;
  }

  tbody.innerHTML = state.spaces
    .map(
      (s) => `
      <tr>
        <td><img src="${escapeHtml(s.image_url)}" alt="${escapeHtml(s.name)}" class="thumb-sm" /></td>
        <td>
          <strong>${escapeHtml(s.name)}</strong>
          <div style="font-size:0.82rem; color:var(--ink-muted); max-width:340px">${escapeHtml(s.description)}</div>
        </td>
        <td><span class="pill" style="background:var(--pine-soft); color:var(--pine)">${spaceCatLabel(s.category)}</span></td>
        <td>
          <strong>${escapeHtml(s.capacity)}</strong>
          <div style="font-size:0.8rem; color:var(--ink-muted)">${escapeHtml(s.highlights)}</div>
        </td>
        <td>
          <div style="display:flex; gap:6px">
            <button type="button" class="btn btn-outline btn-sm" onclick="openSpaceModal(${s.id})">Edit</button>
            <button type="button" class="btn btn-danger btn-sm" onclick="deleteSpace(${s.id})">Hapus</button>
          </div>
        </td>
      </tr>
    `
    )
    .join('');
}

window.deleteSpace = async (id) => {
  if (!confirm('Hapus area ini dari galeri?')) return;
  try {
    await api(`/api/admin/spaces/${id}`, { method: 'DELETE' });
    showToast('Area dihapus');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

function renderMessagesTable() {
  const tbody = document.getElementById('messagesTableBody');
  if (state.messages.length === 0) {
    tbody.innerHTML = '<tr><td colspan="5" style="color:var(--ink-muted)">Belum ada pesan masuk.</td></tr>';
    return;
  }
  tbody.innerHTML = state.messages
    .map(
      (m) => `
      <tr style="${m.is_read ? 'opacity:0.75' : 'background:#fcfaf5'}">
        <td>
          <strong>${escapeHtml(m.name)}</strong><br />
          <span style="font-size:0.82rem; color:var(--ink-muted)">${escapeHtml(m.contact)}</span>
        </td>
        <td>
          <strong>${escapeHtml(m.subject)}</strong>
          <div style="font-size:0.86rem; color:var(--ink-muted); max-width:420px">${escapeHtml(m.message)}</div>
        </td>
        <td style="font-size:0.82rem">${escapeHtml(m.created_at)}</td>
        <td>
          <span class="pill ${m.is_read ? 'status-completed' : 'status-pending'}">
            ${m.is_read ? 'Sudah Dibaca' : 'Baru'}
          </span>
        </td>
        <td>
          <div style="display:flex; gap:6px">
            <button type="button" class="btn btn-outline btn-sm" onclick="toggleMsgRead(${m.id}, ${m.is_read ? 0 : 1})">
              ${m.is_read ? 'Tandai Baru' : 'Tandai Dibaca'}
            </button>
            <button type="button" class="btn btn-danger btn-sm" onclick="deleteMsg(${m.id})">Hapus</button>
          </div>
        </td>
      </tr>
    `
    )
    .join('');
}

window.toggleMsgRead = async (id, is_read) => {
  try {
    await api(`/api/admin/messages/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ is_read: Boolean(is_read) })
    });
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

window.deleteMsg = async (id) => {
  if (!confirm('Hapus pesan ini?')) return;
  try {
    await api(`/api/admin/messages/${id}`, { method: 'DELETE' });
    showToast('Pesan dihapus');
    await loadAllAdminData();
  } catch (err) {
    showToast(err.message);
  }
};

function populateSettingsForm() {
  const form = document.getElementById('settingsForm');
  if (!form) return;
  for (const [k, v] of Object.entries(state.settings)) {
    const input = form.elements.namedItem(k);
    if (input) input.value = v;
  }
}

// Image upload helper inside modal
async function handleFileUpload(fileInput, targetInputId) {
  const file = fileInput.files?.[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const res = await api('/api/admin/upload', {
        method: 'POST',
        body: JSON.stringify({ dataUrl: reader.result })
      });
      document.getElementById(targetInputId).value = res.url;
      showToast('Foto berhasil diupload');
    } catch (err) {
      showToast(err.message);
    }
  };
  reader.readAsDataURL(file);
}

function closeModal() {
  document.getElementById('crudModal').classList.remove('open');
}

window.openMenuModal = (id = null) => {
  const existing = id ? state.menu.find((m) => m.id === id) : null;
  document.getElementById('modalTitle').textContent = existing ? 'Edit Menu' : 'Tambah Menu Baru';
  const form = document.getElementById('modalForm');
  form.innerHTML = `
    <div class="form-group">
      <label>Nama Menu *</label>
      <input name="name" class="form-control" required value="${escapeHtml(existing?.name || '')}" />
    </div>
    <div class="form-group">
      <label>Kategori *</label>
      <select name="category" class="form-control">
        ${(() => {
          const baseCats = [
            'Coffee',
            'Signature',
            'Non Coffee',
            'Fresh & Beer',
            'Juice',
            'Cocktail',
            'Snack',
            'Main Course',
            'Pasta',
            'Salad',
            'Dessert & Bakery',
            'Add On'
          ];
          if (existing?.category && !baseCats.includes(existing.category)) {
            baseCats.unshift(existing.category);
          }
          return baseCats
            .map((c) => `<option value="${escapeHtml(c)}" ${existing?.category === c ? 'selected' : ''}>${escapeHtml(c)}</option>`)
            .join('');
        })()}
      </select>
    </div>
    <div class="form-group">
      <label>Badge (Opsional)</label>
      <input name="badge" class="form-control" placeholder="Best Seller / Seasonal" value="${escapeHtml(existing?.badge || '')}" />
    </div>
    <div class="form-group full">
      <label>URL Foto / Upload Foto Baru</label>
      <div style="display:flex; gap:8px">
        <input id="modalImageUrl" name="image_url" class="form-control" value="${escapeHtml(existing?.image_url || '/images/menu-kopi-aren.svg')}" />
        <input type="file" id="modalFileUpload" accept="image/png,image/jpeg,image/webp" style="max-width:190px" />
      </div>
    </div>
    <div class="form-group full">
      <label>Deskripsi / Catatan Rasa</label>
      <textarea name="description" class="form-control" rows="3">${escapeHtml(existing?.description || '')}</textarea>
    </div>
    <div class="form-group full" style="flex-direction:row; align-items:center; gap:8px">
      <input type="checkbox" id="menuAvailChk" name="is_available" ${!existing || existing.is_available ? 'checked' : ''} />
      <label for="menuAvailChk" style="margin:0">Tersedia untuk dipesan</label>
    </div>
    <div class="form-group full" style="flex-direction:row; justify-content:flex-end; gap:10px">
      <button type="button" class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" class="btn btn-primary">${existing ? 'Simpan Perubahan' : 'Tambahkan Menu'}</button>
    </div>
  `;

  document.getElementById('modalFileUpload').onchange = (e) => handleFileUpload(e.target, 'modalImageUrl');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = {
      name: fd.get('name'),
      category: fd.get('category'),
      badge: fd.get('badge'),
      image_url: fd.get('image_url'),
      description: fd.get('description'),
      is_available: document.getElementById('menuAvailChk').checked
    };
    try {
      if (existing) {
        await api(`/api/admin/menu/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Menu diperbarui');
      } else {
        await api('/api/admin/menu', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Menu baru ditambahkan');
      }
      closeModal();
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message);
    }
  };
  document.getElementById('crudModal').classList.add('open');
};

window.openSpaceModal = (id = null) => {
  const existing = id ? state.spaces.find((s) => s.id === id) : null;
  document.getElementById('modalTitle').textContent = existing ? 'Edit Area / Pemandangan' : 'Tambah Area Baru';
  const form = document.getElementById('modalForm');
  form.innerHTML = `
    <div class="form-group">
      <label>Nama Area *</label>
      <input name="name" class="form-control" required value="${escapeHtml(existing?.name || '')}" />
    </div>
    <div class="form-group">
      <label>Kategori *</label>
      <select name="category" class="form-control">
        <option value="scenic" ${existing?.category === 'scenic' ? 'selected' : ''}>Pemandangan (Scenic)</option>
        <option value="indoor" ${existing?.category === 'indoor' ? 'selected' : ''}>Area Indoor</option>
        <option value="outdoor" ${existing?.category === 'outdoor' ? 'selected' : ''}>Area Outdoor</option>
      </select>
    </div>
    <div class="form-group">
      <label>Kapasitas / Info Singkat</label>
      <input name="capacity" class="form-control" placeholder="Misal: 30 Kursi" value="${escapeHtml(existing?.capacity || '')}" />
    </div>
    <div class="form-group">
      <label>Fasilitas / Highlight (pisah koma)</label>
      <input name="highlights" class="form-control" placeholder="Full AC, Wi-Fi, View Lembah" value="${escapeHtml(existing?.highlights || '')}" />
    </div>
    <div class="form-group full">
      <label>URL Foto / Upload Foto Baru</label>
      <div style="display:flex; gap:8px">
        <input id="spaceImageUrl" name="image_url" class="form-control" value="${escapeHtml(existing?.image_url || '/images/hero-scenic.jpg')}" />
        <input type="file" id="spaceFileUpload" accept="image/png,image/jpeg,image/webp" style="max-width:190px" />
      </div>
    </div>
    <div class="form-group full">
      <label>Deskripsi Suasana *</label>
      <textarea name="description" class="form-control" rows="3" required>${escapeHtml(existing?.description || '')}</textarea>
    </div>
    <div class="form-group full" style="flex-direction:row; justify-content:flex-end; gap:10px">
      <button type="button" class="btn btn-outline" onclick="closeModal()">Batal</button>
      <button type="submit" class="btn btn-primary">${existing ? 'Simpan Perubahan' : 'Tambahkan Area'}</button>
    </div>
  `;

  document.getElementById('spaceFileUpload').onchange = (e) => handleFileUpload(e.target, 'spaceImageUrl');
  form.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(form);
    const payload = Object.fromEntries(fd.entries());
    try {
      if (existing) {
        await api(`/api/admin/spaces/${existing.id}`, { method: 'PUT', body: JSON.stringify(payload) });
        showToast('Area diperbarui');
      } else {
        await api('/api/admin/spaces', { method: 'POST', body: JSON.stringify(payload) });
        showToast('Area baru ditambahkan');
      }
      closeModal();
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message);
    }
  };
  document.getElementById('crudModal').classList.add('open');
};

window.closeModal = closeModal;

document.addEventListener('DOMContentLoaded', async () => {
  // Check existing session
  try {
    const me = await fetch('/api/admin/me');
    if (me.ok) {
      const data = await me.json();
      showAdminApp(data.admin);
    } else {
      showLogin();
    }
  } catch {
    showLogin();
  }

  document.getElementById('fillDemoBtn').addEventListener('click', () => {
    document.getElementById('loginUser').value = 'admin';
    document.getElementById('loginPass').value = 'sahva2026';
  });

  document.getElementById('loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const errEl = document.getElementById('loginError');
    errEl.textContent = '';
    const fd = new FormData(e.target);
    try {
      const res = await api('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify(Object.fromEntries(fd.entries()))
      });
      showAdminApp(res.admin);
    } catch (err) {
      errEl.textContent = err.message;
    }
  });

  document.getElementById('logoutBtn').addEventListener('click', async () => {
    await api('/api/admin/logout', { method: 'POST' });
    showLogin();
  });

  document.getElementById('sidebarNav').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tab]');
    if (btn) switchTab(btn.dataset.tab);
  });

  document.querySelectorAll('[data-goto-tab]').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.gotoTab));
  });

  document.getElementById('refreshBtn').addEventListener('click', loadAllAdminData);

  document.getElementById('bookingStatusFilters').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-bfilter]');
    if (!btn) return;
    document.querySelectorAll('[data-bfilter]').forEach((c) => c.classList.remove('active'));
    btn.classList.add('active');
    state.bookingFilter = btn.dataset.bfilter;
    renderBookings();
  });

  document.getElementById('bookingSearchInput').addEventListener('input', (e) => {
    state.bookingSearch = e.target.value.trim();
    renderBookings();
  });

  document.getElementById('addMenuBtn').addEventListener('click', () => openMenuModal(null));
  document.getElementById('addSpaceBtn').addEventListener('click', () => openSpaceModal(null));
  document.getElementById('closeModalBtn').addEventListener('click', closeModal);
  document.getElementById('crudModal').addEventListener('click', (e) => {
    if (e.target.id === 'crudModal') closeModal();
  });

  document.getElementById('settingsForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api('/api/admin/settings', {
        method: 'PUT',
        body: JSON.stringify(payload)
      });
      showToast('Pengaturan website berhasil disimpan');
      await loadAllAdminData();
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById('passwordForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = Object.fromEntries(new FormData(e.target).entries());
    try {
      await api('/api/admin/change-password', {
        method: 'POST',
        body: JSON.stringify(payload)
      });
      e.target.reset();
      showToast('Password admin berhasil diperbarui');
    } catch (err) {
      showToast(err.message);
    }
  });
});
