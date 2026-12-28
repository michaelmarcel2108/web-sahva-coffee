const express = require('express');
const path = require('path');
const fs = require('fs');
const Database = require('better-sqlite3');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(express.static(path.join(__dirname, 'public'))); // sesuaikan jika folder HTML Anda bukan 'public'

// ==========================================
// 1. KONEKSI DATABASE SQLITE YANG AMAN
// ==========================================
let db;

function getDb() {
  if (db) return db;

  const dataDir = path.join(__dirname, 'data');
  const dbPath = path.join(dataDir, 'sahva.db');

  // Pastikan folder data ada (hanya untuk lokal/server biasa)
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }

  try {
    db = new Database(dbPath);
    console.log('✅ Database Sahva Coffee terhubung:', dbPath);

    // Pastikan tabel admin ada agar login tidak error
    db.prepare(`
      CREATE TABLE IF NOT EXISTS admins (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        username TEXT UNIQUE NOT NULL,
        password TEXT NOT NULL
      )
    `).run();

    // Buat akun default jika tabel masih kosong
    const adminExists = db.prepare('SELECT * FROM admins WHERE username = ?').get('admin');
    if (!adminExists) {
      db.prepare('INSERT INTO admins (username, password) VALUES (?, ?)').run('admin', 'sahva2026');
    }

    return db;
  } catch (err) {
    console.error('❌ Gagal menghubungkan database:', err);
    throw err;
  }
}

// Jalankan inisialisasi saat server mulai
try {
  getDb();
} catch (err) {
  console.error('Peringatan: DB belum siap saat startup.');
}

// ==========================================
// 2. ENDPOINT LOGIN ADMIN
// (Sesuaikan URL jika di frontend Anda memakai '/api/login' atau '/api/admin/login')
// ==========================================
app.post('/api/admin/login', (req, res) => {
  try {
    const database = getDb();
    const { username, password } = req.body;

    if (!username || !password) {
      return res.status(400).json({ error: 'Username dan password wajib diisi' });
    }

    const admin = database
      .prepare('SELECT * FROM admins WHERE username = ? AND password = ?')
      .get(username, password);

    if (!admin) {
      return res.status(401).json({ error: 'Username atau password salah' });
    }

    return res.json({
      success: true,
      message: 'Login berhasil',
      user: { id: admin.id, username: admin.username }
    });
  } catch (err) {
    console.error('Error saat login:', err);
    return res.status(500).json({ error: err.message });
  }
});

// ==========================================
// 3. JALANKAN SERVER (KOMPATIBEL LOKAL & VERCEL)
// ==========================================
if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Server berjalan di http://localhost:${PORT}`);
  });
}

module.exports = app;