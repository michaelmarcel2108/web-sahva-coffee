let siteData = {
  settings: {},
  spaces: [],
  menu: []
};

let activeSpaceFilter = 'all';
let activeMenuFilter = 'all';
let menuSearchQuery = '';

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function categoryLabel(cat) {
  if (cat === 'scenic') return 'Pemandangan';
  if (cat === 'indoor') return 'Area Indoor';
  if (cat === 'outdoor') return 'Area Outdoor';
  return cat;
}

function statusInfo(status) {
  const map = {
    pending: { label: 'Menunggu Konfirmasi', cls: 'status-pending' },
    confirmed: { label: 'Terkonfirmasi', cls: 'status-confirmed' },
    completed: { label: 'Selesai', cls: 'status-completed' },
    cancelled: { label: 'Dibatalkan', cls: 'status-cancelled' }
  };
  return map[status] || { label: status, cls: 'status-pending' };
}

function applySettings(s) {
  if (!s) return;
  const setText = (id, val) => {
    const el = document.getElementById(id);
    if (el && val) el.textContent = val;
  };
  setText('navShopName', s.shop_name);
  setText('footerShopName', s.shop_name);
  setText('heroTagline', s.tagline);
  setText('heroTitle', s.hero_title);
  setText('heroSubtitle', s.hero_subtitle);
  setText('heroWeekday', s.open_hours_weekday);
  setText('heroWeekend', s.open_hours_weekend);
  setText('aboutTitle', s.about_title);
  setText('aboutText', s.about_text);
  setText('contactAddress', s.address);
  setText('contactPhone', s.phone);
  setText('contactWeekday', s.open_hours_weekday);
  setText('contactWeekend', s.open_hours_weekend);
  setText('contactInstagram', s.instagram);
  setText('contactTiktok', s.tiktok);
  setText('locationNote', s.location_note);

  const emailWrap = document.getElementById('contactEmailWrap');
  const emailEl = document.getElementById('contactEmail');
  if (emailWrap && emailEl) {
    if (s.email) {
      emailEl.textContent = s.email;
      emailWrap.style.display = 'inline';
    } else {
      emailWrap.style.display = 'none';
    }
  }

  if (s.address) {
    const parts = s.address.split(',');
    const shortLoc = parts.slice(1, 4).join(',').trim() || s.address;
    setText('heroLocationShort', shortLoc);
  }

  const igLink = document.getElementById('contactInstagramLink');
  if (igLink && s.instagram) {
    const handle = s.instagram.replace(/^@/, '');
    igLink.href = `https://instagram.com/${encodeURIComponent(handle)}`;
  }
  const ttLink = document.getElementById('contactTiktokLink');
  if (ttLink && s.tiktok) {
    const handle = s.tiktok.startsWith('@') ? s.tiktok : `@${s.tiktok}`;
    ttLink.href = `https://tiktok.com/${handle}`;
  }
  const mapsBtn = document.getElementById('mapsBtn');
  if (mapsBtn && s.maps_url) mapsBtn.href = s.maps_url;
  const mapsDirectionBtn = document.getElementById('mapsDirectionBtn');
  if (mapsDirectionBtn && s.maps_url) mapsDirectionBtn.href = s.maps_url;
  const mapFrame = document.getElementById('googleMapFrame');
  if (mapFrame) {
    const coordMatch = (s.maps_url || '').match(/(-?\d+\.\d+)\s*,\s*(-?\d+\.\d+)/);
    const query = coordMatch ? `${coordMatch[1]},${coordMatch[2]}` : s.address || '-8.09105,115.122722';
    mapFrame.src = `https://maps.google.com/maps?q=${encodeURIComponent(query)}&z=16&output=embed`;
  }
  const contactBioBtn = document.getElementById('contactBioBtn');
  if (contactBioBtn && s.gopay_bio_url) contactBioBtn.href = s.gopay_bio_url;

  const waBtn = document.getElementById('directWaBtn');
  if (waBtn) {
    const cleanWa = (s.whatsapp || '').replace(/[^0-9]/g, '');
    if (cleanWa) {
      const msg = encodeURIComponent(`Halo ${s.shop_name || 'Sahva Coffee & Eatery'}, saya ingin menanyakan ketersediaan tempat.`);
      waBtn.href = `https://wa.me/${cleanWa}?text=${msg}`;
      waBtn.style.display = 'inline-flex';
    } else {
      waBtn.style.display = 'none';
    }
  }
}

function renderSpaces() {
  const grid = document.getElementById('spacesGrid');
  if (!grid) return;

  const filtered = siteData.spaces.filter((space) => {
    if (activeSpaceFilter === 'all') return true;
    return space.category === activeSpaceFilter;
  });

  if (filtered.length === 0) {
    grid.innerHTML = '<p style="color:var(--ink-muted)">Belum ada area pada kategori ini.</p>';
    return;
  }

  grid.innerHTML = filtered
    .map((space) => {
      const tags = (space.highlights || '')
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean);

      return `
        <article class="space-card">
          <div class="space-img-wrap">
            <img
              src="${escapeHtml(space.image_url || '/images/hero-scenic.jpg')}"
              alt="${escapeHtml(space.name)}"
              data-lightbox="true"
              data-caption="${escapeHtml(space.name)} (${escapeHtml(categoryLabel(space.category))})"
              data-area="${escapeHtml(space.name)}"
              loading="lazy"
            />
            <span class="space-cat-pill ${escapeHtml(space.category)}">${escapeHtml(categoryLabel(space.category))}</span>
          </div>
          <div class="space-body">
            <div class="space-meta">
              <h3 class="space-title">${escapeHtml(space.name)}</h3>
              ${space.capacity ? `<span class="space-cap">${escapeHtml(space.capacity)}</span>` : ''}
            </div>
            <p class="space-desc">${escapeHtml(space.description)}</p>
            ${tags.length
          ? `<div class="space-tags">${tags.map((t) => `<span class="space-tag">${escapeHtml(t)}</span>`).join('')}</div>`
          : ''
        }
            <div>
              <button
                type="button"
                class="btn btn-outline btn-sm book-space-btn"
                data-area="${escapeHtml(space.category === 'indoor' ? 'Indoor - ' + space.name : space.category === 'outdoor' ? 'Outdoor - ' + space.name : 'Outdoor - Skyline Timber Deck')}"
              >
                Booking Area Ini →
              </button>
            </div>
          </div>
        </article>
      `;
    })
    .join('');

  // Update scenic highlight image if scenic space exists
  const scenicSpace = siteData.spaces.find((s) => s.category === 'scenic');
  if (scenicSpace) {
    const scenicImg = document.getElementById('scenicImage');
    const heroBg = document.getElementById('heroBg');
    const scenicBadge = document.getElementById('scenicBadge');
    if (scenicImg && scenicSpace.image_url) {
      scenicImg.src = scenicSpace.image_url;
      scenicImg.dataset.caption = scenicSpace.name;
    }
    if (heroBg && scenicSpace.image_url) {
      heroBg.src = scenicSpace.image_url;
    }
    if (scenicBadge) {
      scenicBadge.textContent = `${scenicSpace.capacity || 'Panorama'} · ${scenicSpace.highlights || scenicSpace.name}`;
    }
  }
}

function renderMenuFilters() {
  const container = document.getElementById('menuFilters');
  if (!container) return;
  const categories = [];
  for (const item of siteData.menu) {
    if (item.category && !categories.includes(item.category)) {
      categories.push(item.category);
    }
  }
  container.innerHTML = [
    `<button class="filter-tab ${activeMenuFilter === 'all' ? 'active' : ''}" data-menu-filter="all" type="button">Semua Menu (${siteData.menu.length})</button>`,
    ...categories.map(
      (cat) =>
        `<button class="filter-tab ${activeMenuFilter === cat ? 'active' : ''}" data-menu-filter="${escapeHtml(cat)}" type="button">${escapeHtml(cat)}</button>`
    )
  ].join('');
}

function renderMenu() {
  const grid = document.getElementById('menuGrid');
  if (!grid) return;

  const q = menuSearchQuery.toLowerCase();
  const filtered = siteData.menu.filter((item) => {
    const catOk = activeMenuFilter === 'all' || item.category === activeMenuFilter;
    const searchOk =
      !q ||
      item.name.toLowerCase().includes(q) ||
      (item.description || '').toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q);
    return catOk && searchOk;
  });

  if (filtered.length === 0) {
    grid.innerHTML =
      '<div class="card" style="grid-column:1/-1; text-align:center; color:var(--ink-muted)">Tidak ada menu yang cocok dengan pencarian Anda.</div>';
    return;
  }

  grid.innerHTML = filtered
    .map((item) => {
      const available = Number(item.is_available) === 1;
      return `
        <article class="menu-card ${available ? '' : 'sold-out'}">
          <img
            src="${escapeHtml(item.image_url || '/images/menu-kopi-aren.svg')}"
            alt="${escapeHtml(item.name)}"
            class="menu-thumb"
            loading="lazy"
          />
          <div class="menu-info">
            <div class="menu-top">
              <h3 class="menu-name">${escapeHtml(item.name)}</h3>
            </div>
            <div class="menu-cat-row">
              <span>${escapeHtml(item.category)}</span>
              ${item.badge ? `<span class="menu-badge">${escapeHtml(item.badge)}</span>` : ''}
              ${!available ? '<span class="menu-badge sold">Sedang Habis</span>' : ''}
            </div>
            <p class="menu-desc">${escapeHtml(item.description)}</p>
          </div>
        </article>
      `;
    })
    .join('');
}

function preselectBookingArea(areaLabel) {
  const select = document.getElementById('bArea');
  if (select && areaLabel) {
    const exists = Array.from(select.options).some((opt) => opt.value === areaLabel);
    if (!exists) {
      const opt = document.createElement('option');
      opt.value = areaLabel;
      opt.textContent = areaLabel;
      select.appendChild(opt);
    }
    select.value = areaLabel;
  }
  document.getElementById('booking')?.scrollIntoView({ behavior: 'smooth' });
}

function openLightbox(src, caption, area) {
  const lb = document.getElementById('lightbox');
  const img = document.getElementById('lightboxImg');
  const cap = document.getElementById('lightboxCaption');
  const btn = document.getElementById('lightboxBookBtn');
  if (!lb || !img) return;
  img.src = src;
  img.alt = caption || 'Sahva Coffee & Eatery';
  cap.textContent = caption || '';
  if (btn) {
    btn.style.display = area ? 'inline-flex' : 'none';
    btn.onclick = () => {
      lb.classList.remove('open');
      if (area) preselectBookingArea(area);
    };
  }
  lb.classList.add('open');
}

async function loadPublicData() {
  try {
    const res = await fetch('/api/public/data');
    if (!res.ok) throw new Error('Gagal memuat data');
    const data = await res.json();
    siteData = data;
    applySettings(data.settings);
    renderSpaces();
    renderMenuFilters();
    renderMenu();
  } catch (err) {
    console.error(err);
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // Set min booking date to today
  const dateInput = document.getElementById('bDate');
  if (dateInput) {
    const today = new Date().toISOString().slice(0, 10);
    dateInput.min = today;
    dateInput.value = today;
  }

  // Sticky header scroll behavior
  const header = document.getElementById('siteHeader');
  const onScroll = () => {
    if (window.scrollY > 40) header.classList.add('scrolled');
    else header.classList.remove('scrolled');
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  // Mobile nav toggle
  const mobileBtn = document.getElementById('mobileMenuBtn');
  const navLinks = document.getElementById('navLinks');
  mobileBtn?.addEventListener('click', () => navLinks.classList.toggle('open'));
  navLinks?.querySelectorAll('a').forEach((a) => {
    a.addEventListener('click', () => navLinks.classList.remove('open'));
  });

  // Space filters
  document.getElementById('spaceFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-space-filter]');
    if (!btn) return;
    document.querySelectorAll('[data-space-filter]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeSpaceFilter = btn.dataset.spaceFilter;
    renderSpaces();
  });

  // Menu filters & search
  document.getElementById('menuFilters')?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-menu-filter]');
    if (!btn) return;
    document.querySelectorAll('[data-menu-filter]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    activeMenuFilter = btn.dataset.menuFilter;
    renderMenu();
  });

  document.getElementById('menuSearch')?.addEventListener('input', (e) => {
    menuSearchQuery = e.target.value.trim();
    renderMenu();
  });

  // Delegated clicks for "Booking Area Ini" & Lightbox
  document.addEventListener('click', (e) => {
    const bookBtn = e.target.closest('.book-space-btn');
    if (bookBtn) {
      preselectBookingArea(bookBtn.dataset.area);
      return;
    }
    const lbImg = e.target.closest('img[data-lightbox="true"]');
    if (lbImg) {
      openLightbox(lbImg.src, lbImg.dataset.caption, lbImg.dataset.area);
    }
  });

  const lb = document.getElementById('lightbox');
  document.getElementById('lightboxClose')?.addEventListener('click', () => lb.classList.remove('open'));
  lb?.addEventListener('click', (e) => {
    if (e.target === lb) lb.classList.remove('open');
  });

  // Booking form submit
  document.getElementById('bookingForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const feedback = document.getElementById('bookingFeedback');
    const submitBtn = form.querySelector('button[type="submit"]');
    submitBtn.disabled = true;
    submitBtn.textContent = 'Mengirim Reservasi...';
    feedback.innerHTML = '';

    const payload = Object.fromEntries(new FormData(form).entries());
    try {
      const res = await fetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal membuat reservasi');

      const b = data.booking;
      const waNumber = (siteData.settings.whatsapp || '').replace(/[^0-9]/g, '');
      const waText = encodeURIComponent(
        `Halo ${siteData.settings.shop_name || 'Sahva Coffee & Eatery'}, saya baru saja melakukan booking tempat:\n` +
        `Kode: ${b.booking_code}\n` +
        `Nama: ${b.customer_name}\n` +
        `Tanggal & Jam: ${b.booking_date} pukul ${b.booking_time}\n` +
        `Jumlah Tamu: ${b.guests} orang\n` +
        `Area: ${b.area_preference}`
      );

      feedback.innerHTML = `
        <div class="booking-success-box">
          <strong>Reservasi Berhasil Diterima!</strong>
          <div class="booking-code-display">${escapeHtml(b.booking_code)}</div>
          <p style="margin:4px 0 12px; font-size:0.9rem">
            Simpan kode booking di atas untuk mengecek status konfirmasi. Tim kami akan segera memverifikasi meja
            <strong>${escapeHtml(b.area_preference)}</strong> untuk <strong>${b.guests} tamu</strong> pada
            <strong>${escapeHtml(b.booking_date)} (${escapeHtml(b.booking_time)})</strong>.
          </p>
          ${waNumber
          ? `<a href="https://wa.me/${waNumber}?text=${waText}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Kirim Ringkasan ke WhatsApp Admin</a>`
          : `<a href="https://instagram.com/${encodeURIComponent((siteData.settings.instagram || 'sahvacoffee').replace(/^@/, ''))}" target="_blank" rel="noopener noreferrer" class="btn btn-primary btn-sm">Hubungi Instagram @sahvacoffee</a>`
        }
        </div>
      `;
      form.reset();
      if (dateInput) dateInput.value = new Date().toISOString().slice(0, 10);
    } catch (err) {
      feedback.innerHTML = `<div class="alert-msg alert-error">${escapeHtml(err.message)}</div>`;
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Kirim Permintaan Booking';
    }
  });

  // Check booking status
  const checkBtn = document.getElementById('checkBookingBtn');
  checkBtn?.addEventListener('click', async () => {
    const code = document.getElementById('checkBookingCode').value.trim();
    const out = document.getElementById('checkBookingResult');
    if (!code) {
      out.innerHTML = '<div class="alert-msg alert-error">Masukkan kode booking terlebih dahulu.</div>';
      return;
    }
    out.innerHTML = '<div style="margin-top:10px; font-size:0.88rem">Memeriksa status...</div>';
    try {
      const res = await fetch(`/api/bookings/check?code=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Tidak ditemukan');
      const b = data.booking;
      const st = statusInfo(b.status);
      out.innerHTML = `
        <div class="alert-msg alert-success" style="background:var(--bg); border:1px solid var(--border); color:var(--ink)">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px">
            <strong>${escapeHtml(b.booking_code)} · ${escapeHtml(b.customer_name)}</strong>
            <span class="status-pill ${st.cls}">${st.label}</span>
          </div>
          <div style="font-size:0.86rem; color:var(--ink-muted)">
            ${escapeHtml(b.booking_date)} pukul ${escapeHtml(b.booking_time)} · ${b.guests} tamu · ${escapeHtml(b.area_preference)}
          </div>
        </div>
      `;
    } catch (err) {
      out.innerHTML = `<div class="alert-msg alert-error">${escapeHtml(err.message)}</div>`;
    }
  });

  // Contact inquiry form
  document.getElementById('contactForm')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const form = e.target;
    const feedback = document.getElementById('contactFeedback');
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    btn.textContent = 'Mengirim...';
    feedback.innerHTML = '';

    try {
      const payload = Object.fromEntries(new FormData(form).entries());
      const res = await fetch('/api/contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Gagal mengirim pesan');
      feedback.innerHTML =
        '<div class="alert-msg alert-success">Terima kasih! Pesan Anda telah masuk ke tim Sahva Coffee dan akan segera kami balas.</div>';
      form.reset();
    } catch (err) {
      feedback.innerHTML = `<div class="alert-msg alert-error">${escapeHtml(err.message)}</div>`;
    } finally {
      btn.disabled = false;
      btn.textContent = 'Kirim Pesan';
    }
  });

  loadPublicData();
});
