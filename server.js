const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { URL } = require('node:url');
const { db, getSettingsMap, hashPassword, verifyPassword } = require('./db');

const PORT = Number(process.env.PORT) || 3000;
const PUBLIC_DIR = path.join(__dirname, 'public');
const UPLOADS_DIR = path.join(PUBLIC_DIR, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

// Persistent session signing secret stored alongside DB or env
const SECRET_FILE = path.join(__dirname, 'data', '.session-secret');
let SESSION_SECRET = process.env.SESSION_SECRET;
if (!SESSION_SECRET) {
  if (fs.existsSync(SECRET_FILE)) {
    SESSION_SECRET = fs.readFileSync(SECRET_FILE, 'utf8').trim();
  } else {
    SESSION_SECRET = crypto.randomBytes(32).toString('hex');
    fs.writeFileSync(SECRET_FILE, SESSION_SECRET, 'utf8');
  }
}

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2'
};

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...extraHeaders
  });
  res.end(body);
}

function parseJsonBody(req, maxBytes = 8 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('Payload too large'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (chunks.length === 0) return resolve({});
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error('Invalid JSON body'));
      }
    });
    req.on('error', reject);
  });
}

function parseCookies(req) {
  const header = req.headers.cookie || '';
  const result = {};
  for (const part of header.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    result[k] = decodeURIComponent(v);
  }
  return result;
}

function signSession(payload) {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  return `${data}.${sig}`;
}

function verifySession(token) {
  if (!token || !token.includes('.')) return null;
  const [data, sig] = token.split('.');
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(data).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8'));
    if (!parsed.exp || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function requireAdmin(req, res) {
  const cookies = parseCookies(req);
  const session = verifySession(cookies.sahva_session);
  if (!session) {
    sendJson(res, 401, { error: 'Sesi admin tidak valid atau sudah berakhir. Silakan login kembali.' });
    return null;
  }
  return session;
}

function generateBookingCode() {
  const year = new Date().getFullYear();
  const rand = crypto.randomInt(1000, 9999);
  return `SHV-${year}-${rand}`;
}

function sanitizeText(val, maxLen = 500) {
  return String(val ?? '').trim().slice(0, maxLen);
}

function serveStaticFile(res, filePath) {
  const normalized = path.normalize(filePath);
  if (!normalized.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(normalized, (err, content) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(normalized).toLowerCase();
    const isDynamicAsset = ['.html', '.js', '.css'].includes(ext);
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': isDynamicAsset ? 'no-cache' : 'public, max-age=3600'
    });
    res.end(content);
  });
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  const pathname = parsedUrl.pathname;
  const method = req.method.toUpperCase();

  try {
    // ================= PUBLIC APIs =================
    if (method === 'GET' && pathname === '/api/public/data') {
      const settings = getSettingsMap();
      const spaces = db.prepare('SELECT * FROM spaces ORDER BY sort_order ASC, id ASC').all();
      const menu = db.prepare('SELECT * FROM menu_items ORDER BY sort_order ASC, id ASC').all();
      return sendJson(res, 200, { settings, spaces, menu });
    }

    if (method === 'POST' && pathname === '/api/bookings') {
      const body = await parseJsonBody(req);
      const customer_name = sanitizeText(body.customer_name, 100);
      const phone = sanitizeText(body.phone, 30);
      const email = sanitizeText(body.email, 120);
      const booking_date = sanitizeText(body.booking_date, 20);
      const booking_time = sanitizeText(body.booking_time, 10);
      const guests = Math.min(Math.max(parseInt(body.guests, 10) || 2, 1), 40);
      const area_preference = sanitizeText(body.area_preference || 'Outdoor', 80);
      const notes = sanitizeText(body.notes, 500);

      if (!customer_name || !phone || !booking_date || !booking_time) {
        return sendJson(res, 400, {
          error: 'Nama, nomor WhatsApp/telepon, tanggal, dan jam reservasi wajib diisi.'
        });
      }

      let booking_code = generateBookingCode();
      while (db.prepare('SELECT id FROM bookings WHERE booking_code = ?').get(booking_code)) {
        booking_code = generateBookingCode();
      }

      const info = db
        .prepare(
          'INSERT INTO bookings (booking_code, customer_name, phone, email, booking_date, booking_time, guests, area_preference, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
        )
        .run(
          booking_code,
          customer_name,
          phone,
          email,
          booking_date,
          booking_time,
          guests,
          area_preference,
          notes,
          'pending'
        );

      const created = db.prepare('SELECT * FROM bookings WHERE id = ?').get(info.lastInsertRowid);
      return sendJson(res, 201, { booking: created });
    }

    if (method === 'GET' && pathname === '/api/bookings/check') {
      const code = sanitizeText(parsedUrl.searchParams.get('code'), 30).toUpperCase();
      if (!code) {
        return sendJson(res, 400, { error: 'Masukkan kode booking terlebih dahulu.' });
      }
      const booking = db
        .prepare(
          'SELECT booking_code, customer_name, booking_date, booking_time, guests, area_preference, status, created_at FROM bookings WHERE UPPER(booking_code) = ?'
        )
        .get(code);
      if (!booking) {
        return sendJson(res, 404, { error: 'Kode booking tidak ditemukan. Periksa kembali kode Anda.' });
      }
      return sendJson(res, 200, { booking });
    }

    if (method === 'POST' && pathname === '/api/contact') {
      const body = await parseJsonBody(req);
      const name = sanitizeText(body.name, 100);
      const contact = sanitizeText(body.contact, 100);
      const subject = sanitizeText(body.subject, 120);
      const message = sanitizeText(body.message, 1000);

      if (!name || !contact || !message) {
        return sendJson(res, 400, { error: 'Nama, kontak, dan pesan wajib diisi.' });
      }

      const info = db
        .prepare('INSERT INTO contact_messages (name, contact, subject, message) VALUES (?, ?, ?, ?)')
        .run(name, contact, subject || 'Pertanyaan Umum', message);

      return sendJson(res, 201, { id: info.lastInsertRowid, success: true });
    }

    // ================= ADMIN AUTH =================
    if (method === 'POST' && pathname === '/api/admin/login') {
      const body = await parseJsonBody(req);
      const username = sanitizeText(body.username, 60);
      const password = String(body.password || '');

      const admin = db.prepare('SELECT * FROM admins WHERE username = ?').get(username);
      if (!admin || !verifyPassword(password, admin.password_hash)) {
        return sendJson(res, 401, { error: 'Username atau password salah.' });
      }

      const token = signSession({
        id: admin.id,
        username: admin.username,
        display_name: admin.display_name,
        exp: Date.now() + 24 * 60 * 60 * 1000
      });

      return sendJson(
        res,
        200,
        {
          admin: {
            id: admin.id,
            username: admin.username,
            display_name: admin.display_name
          }
        },
        {
          'Set-Cookie': `sahva_session=${encodeURIComponent(token)}; HttpOnly; Path=/; SameSite=Lax; Max-Age=86400`
        }
      );
    }

    if (method === 'POST' && pathname === '/api/admin/logout') {
      return sendJson(
        res,
        200,
        { success: true },
        {
          'Set-Cookie': 'sahva_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0'
        }
      );
    }

    if (method === 'GET' && pathname === '/api/admin/me') {
      const session = requireAdmin(req, res);
      if (!session) return;
      return sendJson(res, 200, {
        admin: {
          id: session.id,
          username: session.username,
          display_name: session.display_name
        }
      });
    }

    // ================= PROTECTED ADMIN APIs =================
    if (pathname.startsWith('/api/admin/')) {
      const session = requireAdmin(req, res);
      if (!session) return;

      // Dashboard overview
      if (method === 'GET' && pathname === '/api/admin/dashboard') {
        const today = new Date().toISOString().slice(0, 10);
        const totalBookings = db.prepare('SELECT COUNT(*) AS c FROM bookings').get().c;
        const pendingBookings = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE status = 'pending'").get().c;
        const confirmedBookings = db.prepare("SELECT COUNT(*) AS c FROM bookings WHERE status = 'confirmed'").get().c;
        const todayBookings = db.prepare('SELECT COUNT(*) AS c FROM bookings WHERE booking_date = ?').get(today).c;
        const totalMenu = db.prepare('SELECT COUNT(*) AS c FROM menu_items').get().c;
        const availableMenu = db.prepare('SELECT COUNT(*) AS c FROM menu_items WHERE is_available = 1').get().c;
        const totalSpaces = db.prepare('SELECT COUNT(*) AS c FROM spaces').get().c;
        const unreadMessages = db.prepare('SELECT COUNT(*) AS c FROM contact_messages WHERE is_read = 0').get().c;
        const recentBookings = db.prepare('SELECT * FROM bookings ORDER BY id DESC LIMIT 6').all();

        return sendJson(res, 200, {
          stats: {
            totalBookings,
            pendingBookings,
            confirmedBookings,
            todayBookings,
            totalMenu,
            availableMenu,
            totalSpaces,
            unreadMessages
          },
          recentBookings
        });
      }

      // Upload image (base64 JSON)
      if (method === 'POST' && pathname === '/api/admin/upload') {
        const body = await parseJsonBody(req, 7 * 1024 * 1024);
        const dataUrl = String(body.dataUrl || '');
        const match = dataUrl.match(/^data:image\/(png|jpeg|jpg|webp);base64,([A-Za-z0-9+/=]+)$/);
        if (!match) {
          return sendJson(res, 400, { error: 'Format gambar tidak valid. Gunakan PNG, JPG, atau WEBP.' });
        }
        const ext = match[1] === 'jpeg' ? 'jpg' : match[1];
        const buffer = Buffer.from(match[2], 'base64');
        if (buffer.length > 5 * 1024 * 1024) {
          return sendJson(res, 400, { error: 'Ukuran gambar maksimal 5 MB.' });
        }
        const filename = `upload-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
        fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
        return sendJson(res, 201, { url: `/uploads/${filename}` });
      }

      // Bookings CRUD
      if (method === 'GET' && pathname === '/api/admin/bookings') {
        const status = parsedUrl.searchParams.get('status');
        let rows;
        if (status && status !== 'all') {
          rows = db.prepare('SELECT * FROM bookings WHERE status = ? ORDER BY booking_date DESC, id DESC').all(status);
        } else {
          rows = db.prepare('SELECT * FROM bookings ORDER BY id DESC').all();
        }
        return sendJson(res, 200, { bookings: rows });
      }

      const bookingIdMatch = pathname.match(/^\/api\/admin\/bookings\/(\d+)$/);
      if (bookingIdMatch) {
        const id = Number(bookingIdMatch[1]);
        if (method === 'PATCH') {
          const body = await parseJsonBody(req);
          const allowed = ['pending', 'confirmed', 'completed', 'cancelled'];
          const status = sanitizeText(body.status, 20);
          if (!allowed.includes(status)) {
            return sendJson(res, 400, { error: 'Status booking tidak valid.' });
          }
          db.prepare('UPDATE bookings SET status = ? WHERE id = ?').run(status, id);
          const updated = db.prepare('SELECT * FROM bookings WHERE id = ?').get(id);
          return sendJson(res, 200, { booking: updated });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM bookings WHERE id = ?').run(id);
          return sendJson(res, 200, { success: true });
        }
      }

      // Menu CRUD
      if (method === 'GET' && pathname === '/api/admin/menu') {
        const items = db.prepare('SELECT * FROM menu_items ORDER BY sort_order ASC, id DESC').all();
        return sendJson(res, 200, { menu: items });
      }

      if (method === 'POST' && pathname === '/api/admin/menu') {
        const body = await parseJsonBody(req);
        const name = sanitizeText(body.name, 100);
        const category = sanitizeText(body.category || 'Signature Coffee', 60);
        const price = Math.max(parseInt(body.price, 10) || 0, 0);
        const description = sanitizeText(body.description, 400);
        const image_url = sanitizeText(body.image_url || '/images/menu-kopi-aren.svg', 300);
        const badge = sanitizeText(body.badge, 40);
        const is_available = body.is_available === false || body.is_available === 0 ? 0 : 1;
        const sort_order = parseInt(body.sort_order, 10) || 0;

        if (!name) {
          return sendJson(res, 400, { error: 'Nama menu wajib diisi.' });
        }

        const info = db
          .prepare(
            'INSERT INTO menu_items (name, category, price, description, image_url, badge, is_available, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(name, category, price, description, image_url, badge, is_available, sort_order);

        const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(info.lastInsertRowid);
        return sendJson(res, 201, { item });
      }

      const menuIdMatch = pathname.match(/^\/api\/admin\/menu\/(\d+)$/);
      if (menuIdMatch) {
        const id = Number(menuIdMatch[1]);
        if (method === 'PUT') {
          const existing = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
          if (!existing) return sendJson(res, 404, { error: 'Menu tidak ditemukan.' });
          const body = await parseJsonBody(req);
          const name = sanitizeText(body.name ?? existing.name, 100);
          const category = sanitizeText(body.category ?? existing.category, 60);
          const price = body.price !== undefined ? Math.max(parseInt(body.price, 10) || 0, 0) : existing.price;
          const description = sanitizeText(body.description ?? existing.description, 400);
          const image_url = sanitizeText(body.image_url ?? existing.image_url, 300);
          const badge = sanitizeText(body.badge ?? existing.badge, 40);
          const is_available =
            body.is_available !== undefined ? (body.is_available ? 1 : 0) : existing.is_available;
          const sort_order =
            body.sort_order !== undefined ? parseInt(body.sort_order, 10) || 0 : existing.sort_order;

          db.prepare(
            'UPDATE menu_items SET name = ?, category = ?, price = ?, description = ?, image_url = ?, badge = ?, is_available = ?, sort_order = ? WHERE id = ?'
          ).run(name, category, price, description, image_url, badge, is_available, sort_order, id);

          const item = db.prepare('SELECT * FROM menu_items WHERE id = ?').get(id);
          return sendJson(res, 200, { item });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM menu_items WHERE id = ?').run(id);
          return sendJson(res, 200, { success: true });
        }
      }

      // Spaces CRUD (Scenic, Indoor, Outdoor)
      if (method === 'GET' && pathname === '/api/admin/spaces') {
        const spaces = db.prepare('SELECT * FROM spaces ORDER BY sort_order ASC, id DESC').all();
        return sendJson(res, 200, { spaces });
      }

      if (method === 'POST' && pathname === '/api/admin/spaces') {
        const body = await parseJsonBody(req);
        const name = sanitizeText(body.name, 120);
        const category = ['scenic', 'indoor', 'outdoor'].includes(body.category) ? body.category : 'indoor';
        const capacity = sanitizeText(body.capacity, 60);
        const highlights = sanitizeText(body.highlights, 200);
        const description = sanitizeText(body.description, 600);
        const image_url = sanitizeText(body.image_url || '/images/hero-scenic.jpg', 300);
        const is_featured = body.is_featured ? 1 : 0;
        const sort_order = parseInt(body.sort_order, 10) || 0;

        if (!name || !description) {
          return sendJson(res, 400, { error: 'Nama area dan deskripsi wajib diisi.' });
        }

        const info = db
          .prepare(
            'INSERT INTO spaces (name, category, capacity, highlights, description, image_url, is_featured, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
          )
          .run(name, category, capacity, highlights, description, image_url, is_featured, sort_order);

        const space = db.prepare('SELECT * FROM spaces WHERE id = ?').get(info.lastInsertRowid);
        return sendJson(res, 201, { space });
      }

      const spaceIdMatch = pathname.match(/^\/api\/admin\/spaces\/(\d+)$/);
      if (spaceIdMatch) {
        const id = Number(spaceIdMatch[1]);
        if (method === 'PUT') {
          const existing = db.prepare('SELECT * FROM spaces WHERE id = ?').get(id);
          if (!existing) return sendJson(res, 404, { error: 'Area tidak ditemukan.' });
          const body = await parseJsonBody(req);
          const name = sanitizeText(body.name ?? existing.name, 120);
          const category = ['scenic', 'indoor', 'outdoor'].includes(body.category)
            ? body.category
            : existing.category;
          const capacity = sanitizeText(body.capacity ?? existing.capacity, 60);
          const highlights = sanitizeText(body.highlights ?? existing.highlights, 200);
          const description = sanitizeText(body.description ?? existing.description, 600);
          const image_url = sanitizeText(body.image_url ?? existing.image_url, 300);
          const is_featured = body.is_featured !== undefined ? (body.is_featured ? 1 : 0) : existing.is_featured;
          const sort_order =
            body.sort_order !== undefined ? parseInt(body.sort_order, 10) || 0 : existing.sort_order;

          db.prepare(
            'UPDATE spaces SET name = ?, category = ?, capacity = ?, highlights = ?, description = ?, image_url = ?, is_featured = ?, sort_order = ? WHERE id = ?'
          ).run(name, category, capacity, highlights, description, image_url, is_featured, sort_order, id);

          const space = db.prepare('SELECT * FROM spaces WHERE id = ?').get(id);
          return sendJson(res, 200, { space });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM spaces WHERE id = ?').run(id);
          return sendJson(res, 200, { success: true });
        }
      }

      // Messages CRUD
      if (method === 'GET' && pathname === '/api/admin/messages') {
        const messages = db.prepare('SELECT * FROM contact_messages ORDER BY id DESC').all();
        return sendJson(res, 200, { messages });
      }

      const msgIdMatch = pathname.match(/^\/api\/admin\/messages\/(\d+)$/);
      if (msgIdMatch) {
        const id = Number(msgIdMatch[1]);
        if (method === 'PATCH') {
          const body = await parseJsonBody(req);
          const is_read = body.is_read ? 1 : 0;
          db.prepare('UPDATE contact_messages SET is_read = ? WHERE id = ?').run(is_read, id);
          return sendJson(res, 200, { success: true });
        }
        if (method === 'DELETE') {
          db.prepare('DELETE FROM contact_messages WHERE id = ?').run(id);
          return sendJson(res, 200, { success: true });
        }
      }

      // Settings update
      if (method === 'GET' && pathname === '/api/admin/settings') {
        return sendJson(res, 200, { settings: getSettingsMap() });
      }

      if (method === 'PUT' && pathname === '/api/admin/settings') {
        const body = await parseJsonBody(req);
        const upsert = db.prepare(
          'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
        );
        for (const [k, v] of Object.entries(body)) {
          if (typeof k === 'string' && k.length <= 50) {
            upsert.run(k, sanitizeText(v, 1000));
          }
        }
        return sendJson(res, 200, { settings: getSettingsMap() });
      }

      // Change admin password
      if (method === 'POST' && pathname === '/api/admin/change-password') {
        const body = await parseJsonBody(req);
        const currentPassword = String(body.current_password || '');
        const newPassword = String(body.new_password || '');
        if (newPassword.length < 6) {
          return sendJson(res, 400, { error: 'Password baru minimal 6 karakter.' });
        }
        const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(session.id);
        if (!admin || !verifyPassword(currentPassword, admin.password_hash)) {
          return sendJson(res, 400, { error: 'Password saat ini tidak sesuai.' });
        }
        db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(hashPassword(newPassword), admin.id);
        return sendJson(res, 200, { success: true });
      }

      return sendJson(res, 404, { error: 'Endpoint admin tidak ditemukan.' });
    }

    // ================= STATIC PAGES =================
    if (method === 'GET') {
      if (pathname === '/' || pathname === '/index.html') {
        return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
      }
      if (pathname === '/admin' || pathname === '/admin/' || pathname === '/admin.html') {
        return serveStaticFile(res, path.join(PUBLIC_DIR, 'admin.html'));
      }
      const candidate = path.join(PUBLIC_DIR, pathname.replace(/^\/+/, ''));
      if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
        return serveStaticFile(res, candidate);
      }
      // Fallback to index.html for clean routes
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }

    sendJson(res, 404, { error: 'Route tidak ditemukan.' });
  } catch (err) {
    console.error('Server error:', err);
    sendJson(res, 500, { error: err.message || 'Terjadi kesalahan pada server.' });
  }
});

server.listen(PORT, () => {
  console.log(`Sahva Coffee server berjalan di http://localhost:${PORT}`);
  console.log(`Admin Panel tersedia di http://localhost:${PORT}/admin`);
});
