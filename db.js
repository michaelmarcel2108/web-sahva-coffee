const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');

const isVercel = !!process.env.VERCEL;
const SOURCE_DB_PATH = path.join(__dirname, 'data', 'sahva.db');

let DATA_DIR;
let DB_PATH;

if (isVercel) {
  // Di Vercel hanya folder /tmp yang boleh ditulis
  DATA_DIR = '/tmp';
  DB_PATH = path.join(DATA_DIR, 'sahva.db');

  // Salin database asli ke /tmp jika belum ada
  if (!fs.existsSync(DB_PATH) && fs.existsSync(SOURCE_DB_PATH)) {
    fs.copyFileSync(SOURCE_DB_PATH, DB_PATH);
  }
} else {
  // Di komputer lokal tetap pakai folder data/sahva.db
  DATA_DIR = path.join(__dirname, 'data');
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  DB_PATH = path.join(DATA_DIR, 'sahva.db');
}

const db = new DatabaseSync(DB_PATH);

db.exec(`
  PRAGMA journal_mode = ${isVercel ? 'DELETE' : 'WAL'};
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS spaces (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK(category IN ('scenic', 'indoor', 'outdoor')),
    capacity TEXT NOT NULL DEFAULT '',
    highlights TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    is_featured INTEGER NOT NULL DEFAULT 0,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS menu_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    category TEXT NOT NULL,
    price INTEGER NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    image_url TEXT NOT NULL DEFAULT '',
    badge TEXT NOT NULL DEFAULT '',
    is_available INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    booking_code TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    booking_date TEXT NOT NULL,
    booking_time TEXT NOT NULL,
    guests INTEGER NOT NULL DEFAULT 2,
    area_preference TEXT NOT NULL DEFAULT 'Outdoor',
    notes TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'confirmed', 'completed', 'cancelled')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS contact_messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    contact TEXT NOT NULL,
    subject TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL,
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT 'Administrator'
  );
`);

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash).split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(keyHex, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

function seedDatabase() {
  // Seed default admin if none exists
  const adminCount = db.prepare('SELECT COUNT(*) AS count FROM admins').get().count;
  if (adminCount === 0) {
    db.prepare('INSERT INTO admins (username, password_hash, display_name) VALUES (?, ?, ?)').run(
      'admin',
      hashPassword('sahva2026'),
      'Sahva Manager'
    );
  }

  // Seed default settings if empty
  const settingsCount = db.prepare('SELECT COUNT(*) AS count FROM settings').get().count;
  if (settingsCount === 0) {
    const defaultSettings = {
      shop_name: 'Sahva Coffee & Eatery',
      tagline: 'Coffee & Eatery · A Place to Connect',
      hero_title: 'Sahva Coffee & Eatery — A Place to Connect',
      hero_subtitle:
        'Hadir di Jl. Raya Kerobokan No. 19, Kec. Sawan, Buleleng, Bali. Menyajikan kopi signature, minuman segar, hidangan main course, pasta, hingga dessert & bakery dalam suasana hangat untuk terhubung.',
      about_title: 'A Place to Connect',
      about_text:
        'Sahva Coffee & Eatery berlokasi di Jl. Raya Kerobokan No. 19, Kerobokan, Kec. Sawan, Kabupaten Buleleng, Bali 81119. Dirancang sebagai ruang berkumpul yang nyaman dengan perpaduan kopi specialty, signature drinks, hidangan eatery lengkap, serta area indoor dan outdoor yang asri.',
      address: 'Jl. Raya Kerobokan No.19, Kerobokan, Kec. Sawan, Kabupaten Buleleng, Bali 81119, Indonesia',
      phone: 'DM Instagram @sahvacoffee',
      whatsapp: '',
      email: '',
      instagram: '@sahvacoffee',
      tiktok: '@sahva.coffee',
      gopay_bio_url: 'https://bio.gopay.co.id/sahva',
      menu_drive_url: 'https://drive.google.com/drive/folders/1U7zWGg7cu4LsbHXUykTJkwACnQaR00E4',
      maps_url: 'https://www.google.com/maps/search/?api=1&query=-8.09105,115.122722',
      open_hours_weekday: 'Opening Soon',
      open_hours_weekend: 'Opening Soon',
      location_note: 'Kerobokan, Kec. Sawan, Kab. Buleleng, Bali · Koordinat: -8.09105, 115.122722'
    };

    const insertSetting = db.prepare('INSERT INTO settings (key, value) VALUES (?, ?)');
    for (const [key, value] of Object.entries(defaultSettings)) {
      insertSetting.run(key, value);
    }
  }

  // Seed spaces (Scenic, Indoor, Outdoor)
  const spaceCount = db.prepare('SELECT COUNT(*) AS count FROM spaces').get().count;
  if (spaceCount === 0) {
    const defaultSpaces = [
      {
        name: 'Identitas & Suasana Sahva',
        category: 'scenic',
        capacity: 'Kerobokan, Buleleng',
        highlights: 'A Place to Connect, Coffee & Eatery, Bali Utara',
        description:
          'Sahva Coffee & Eatery hadir di Jl. Raya Kerobokan No. 19, Sawan, Buleleng sebagai ruang singgah dan temu yang hangat—menggabungkan sajian kopi artisan, menu eatery lengkap, dan atmosfer santai khas Bali Utara.',
        image_url: '/images/hero-sahva.jpg',
        is_featured: 1,
        sort_order: 1
      },
      {
        name: 'Main Indoor Lounge & Coffee Bar',
        category: 'indoor',
        capacity: 'Area Indoor',
        highlights: 'Full AC, Coffee Bar, Nyaman untuk Kumpul & WFC',
        description:
          'Ruang indoor utama dengan pencahayaan alami, meja kayu yang nyaman, serta coffee bar tempat barista meracik menu kopi dan minuman signature Sahva secara langsung.',
        image_url: '/images/indoor-area.jpg',
        is_featured: 1,
        sort_order: 2
      },
      {
        name: 'Cozy Corner & Gathering Space',
        category: 'indoor',
        capacity: 'Area Indoor',
        highlights: 'Sofa Nyaman, Suasana Hangat, Cocok untuk Diskusi',
        description:
          'Sudut indoor yang tenang untuk bekerja, berbincang santai, maupun pertemuan komunitas kecil bersama teman dan keluarga.',
        image_url: '/images/indoor-slowbar.svg',
        is_featured: 0,
        sort_order: 3
      },
      {
        name: 'Teras Taman & Courtyard Terbuka',
        category: 'outdoor',
        capacity: 'Area Outdoor',
        highlights: 'Udara Segar Buleleng, Area Santai, Lampu Senja',
        description:
          'Area outdoor asri yang dikelilingi tanaman hijau dengan kursi santai dan tata lampu hangat saat sore hingga malam hari.',
        image_url: '/images/outdoor-area.jpg',
        is_featured: 1,
        sort_order: 4
      },
      {
        name: 'Outdoor Timber Deck',
        category: 'outdoor',
        capacity: 'Area Outdoor',
        highlights: 'Open Air, Spot Foto, Cocok untuk Rombongan',
        description:
          'Dek terbuka yang lapang untuk menikmati sajian kopi, mocktail, dan hidangan eatery bersama sahabat maupun rombongan.',
        image_url: '/images/outdoor-deck.svg',
        is_featured: 1,
        sort_order: 5
      }
    ];

    const insertSpace = db.prepare(
      'INSERT INTO spaces (name, category, capacity, highlights, description, image_url, is_featured, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const s of defaultSpaces) {
      insertSpace.run(
        s.name,
        s.category,
        s.capacity,
        s.highlights,
        s.description,
        s.image_url,
        s.is_featured,
        s.sort_order
      );
    }
  }

  // Seed menu items (Lengkap sesuai Drink Menu & Food Menu Sahva Coffee & Eatery)
  const menuCount = db.prepare('SELECT COUNT(*) AS count FROM menu_items').get().count;
  if (menuCount === 0) {
    const defaultMenu = [
      // === DRINK MENU: COFFEE ===
      { name: 'Espresso', category: 'Coffee', price: 12000, description: 'Ekstraksi kopi murni bercita rasa pekat dan aromatik.', image_url: '/images/menu-kopi-aren.svg', badge: 'Drink Menu', is_available: 1, sort_order: 1 },
      { name: 'Americano', category: 'Coffee', price: 19000, description: 'Espresso segar berpadu dengan air mineral dingin atau panas.', image_url: '/images/menu-kopi-aren.svg', badge: '', is_available: 1, sort_order: 2 },
      { name: 'Cappuccino', category: 'Coffee', price: 21000, description: 'Perpaduan seimbang espresso, susu segar, dan foam lembut.', image_url: '/images/menu-kopi-aren.svg', badge: '', is_available: 1, sort_order: 3 },
      { name: 'Latte', category: 'Coffee', price: 21000, description: 'Espresso lembut dengan susu creamy untuk dinikmati kapan saja.', image_url: '/images/menu-kopi-aren.svg', badge: '', is_available: 1, sort_order: 4 },
      { name: 'Mochaccino', category: 'Coffee', price: 22000, description: 'Kombinasi espresso, cokelat rich, dan susu hangat atau dingin.', image_url: '/images/menu-kopi-aren.svg', badge: '', is_available: 1, sort_order: 5 },

      // === DRINK MENU: SIGNATURE ===
      { name: 'Berrycano', category: 'Signature', price: 24000, description: 'Racikan signature espresso dengan kesegaran rasa berry.', image_url: '/images/menu-kopi-aren.svg', badge: 'Signature', is_available: 1, sort_order: 6 },
      { name: 'Sahva Latte', category: 'Signature', price: 24000, description: 'Kopi susu andalan Sahva Coffee & Eatery yang creamy dan seimbang.', image_url: '/images/menu-kopi-aren.svg', badge: 'House Signature', is_available: 1, sort_order: 7 },
      { name: 'NFT (North Fruit Tea)', category: 'Signature', price: 24000, description: 'Teh buah signature khas Bali Utara dengan aroma segar menyegarkan.', image_url: '/images/menu-matcha-v60.svg', badge: 'Signature', is_available: 1, sort_order: 8 },
      { name: 'Strawberry Matcha', category: 'Signature', price: 24000, description: 'Perpaduan manis segar stroberi dengan matcha creamy pilihan.', image_url: '/images/menu-matcha-v60.svg', badge: 'Signature', is_available: 1, sort_order: 9 },
      { name: 'Chocolate Mint', category: 'Signature', price: 24000, description: 'Cokelat pekat dengan sensasi daun mint yang dingin menyegarkan.', image_url: '/images/menu-kopi-aren.svg', badge: 'Signature', is_available: 1, sort_order: 10 },

      // === DRINK MENU: NON COFFEE ===
      { name: 'Matcha', category: 'Non Coffee', price: 22000, description: 'Minuman matcha lembut dan creamy tanpa kopi.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 11 },
      { name: 'Chocolate', category: 'Non Coffee', price: 22000, description: 'Cokelat klasik yang rich dan menenangkan, tersedia panas atau dingin.', image_url: '/images/menu-kopi-aren.svg', badge: '', is_available: 1, sort_order: 12 },
      { name: 'Taro', category: 'Non Coffee', price: 22000, description: 'Minuman talas ungu manis lembut dengan tekstur creamy.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 13 },
      { name: 'Milkshake', category: 'Non Coffee', price: 22000, description: 'Milkshake dingin creamy yang digemari segala usia.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 14 },
      { name: 'Tea (Lemon, Lychee, Peach)', category: 'Non Coffee', price: 18000, description: 'Pilihan teh segar rasa Lemon, Lychee, atau Peach.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 15 },

      // === DRINK MENU: FRESH & BEER ===
      { name: 'Squash (Orange, Apple, Lychee)', category: 'Fresh & Beer', price: 20000, description: 'Minuman soda buah menyegarkan pilihan rasa Orange, Apple, atau Lychee.', image_url: '/images/menu-matcha-v60.svg', badge: 'Refreshing', is_available: 1, sort_order: 16 },
      { name: 'Yakult Fusion (Orange, Mango)', category: 'Fresh & Beer', price: 22000, description: 'Perpaduan Yakult dengan kesegaran rasa Orange atau Mango.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 17 },
      { name: 'Bintang (Small, Radler, Crystal)', category: 'Fresh & Beer', price: 35000, description: 'Pilihan Bintang Small, Bintang Radler, atau Bintang Crystal dingin.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 18 },

      // === DRINK MENU: JUICE ===
      { name: 'Watermelon', category: 'Juice', price: 20000, description: 'Jus semangka segar alami.', image_url: '/images/menu-matcha-v60.svg', badge: 'Fresh Juice', is_available: 1, sort_order: 19 },
      { name: 'Dragon Fruit', category: 'Juice', price: 20000, description: 'Jus buah naga segar kaya antioksidan.', image_url: '/images/menu-matcha-v60.svg', badge: 'Fresh Juice', is_available: 1, sort_order: 20 },
      { name: 'Pineapple', category: 'Juice', price: 20000, description: 'Jus nanas segar dengan rasa manis asam alami.', image_url: '/images/menu-matcha-v60.svg', badge: 'Fresh Juice', is_available: 1, sort_order: 21 },
      { name: 'Mixed Juice', category: 'Juice', price: 23000, description: 'Jus kombinasi buah segar pilihan.', image_url: '/images/menu-matcha-v60.svg', badge: '', is_available: 1, sort_order: 22 },

      // === DRINK MENU: COCKTAIL ===
      { name: 'Bali', category: 'Cocktail', price: 85000, description: 'Racikan cocktail khas Bali.', image_url: '/images/menu-matcha-v60.svg', badge: 'Cocktail', is_available: 1, sort_order: 23 },
      { name: 'Tokyo', category: 'Cocktail', price: 85000, description: 'Racikan cocktail terinspirasi cita rasa Tokyo.', image_url: '/images/menu-matcha-v60.svg', badge: 'Cocktail', is_available: 1, sort_order: 24 },
      { name: 'Sydney', category: 'Cocktail', price: 85000, description: 'Racikan cocktail modern bergaya Sydney.', image_url: '/images/menu-matcha-v60.svg', badge: 'Cocktail', is_available: 1, sort_order: 25 },

      // === DRINK MENU: ADD ON ===
      { name: 'Syrup (Add On)', category: 'Add On', price: 4000, description: 'Tambahan sirup perasa untuk minuman.', image_url: '/images/menu-kopi-aren.svg', badge: 'Add On Drink', is_available: 1, sort_order: 26 },
      { name: 'Ice Cream (Add On)', category: 'Add On', price: 6000, description: 'Tambahan satu scoop es krim untuk minuman.', image_url: '/images/menu-pastry.svg', badge: 'Add On Drink', is_available: 1, sort_order: 27 },
      { name: 'Extra Shot Espresso', category: 'Add On', price: 8000, description: 'Tambahan satu shot espresso untuk rasa kopi lebih kuat.', image_url: '/images/menu-kopi-aren.svg', badge: 'Add On Drink', is_available: 1, sort_order: 28 },

      // === FOOD MENU: SNACK ===
      { name: 'Kentang Goreng', category: 'Snack', price: 17000, description: 'French fries renyah disajikan hangat dengan saus.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 29 },
      { name: 'Kulit Ayam', category: 'Snack', price: 17000, description: 'Kulit ayam goreng renyah gurih teman santai.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 30 },
      { name: 'Ati Ampela', category: 'Snack', price: 18000, description: 'Sajian ati ampela berbumbu gurih nikmat.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 31 },
      { name: 'Chicken Karage', category: 'Snack', price: 20000, description: 'Potongan ayam goreng tepung renyah ala Jepang.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 32 },
      { name: 'Chicken Wings', category: 'Snack', price: 20000, description: 'Sayap ayam berbumbu gurih dan renyah.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 33 },
      { name: 'Snack Platter', category: 'Snack', price: 30000, description: 'Paket camilan campur porsi berbagi untuk teman nongkrong.', image_url: '/images/menu-pastry.svg', badge: 'Sharing', is_available: 1, sort_order: 34 },

      // === FOOD MENU: MAIN COURSE ===
      { name: 'Indomie Goreng', category: 'Main Course', price: 15000, description: 'Indomie goreng klasik hangat nikmat.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 35 },
      { name: 'Indomie Kuah Soto', category: 'Main Course', price: 15000, description: 'Indomie kuah rasa soto hangat dan gurih.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 36 },
      { name: 'Nasi Goreng Ayam', category: 'Main Course', price: 20000, description: 'Nasi goreng bumbu spesial dengan potongan daging ayam.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 37 },
      { name: 'Ayam Goreng/Bakar', category: 'Main Course', price: 24000, description: 'Pilihan ayam goreng gurih atau ayam bakar manis berbumbu.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 38 },
      { name: 'Ayam Geprek', category: 'Main Course', price: 24000, description: 'Ayam goreng renyah dengan sambal geprek pedas mantap.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 39 },
      { name: 'Rice Bowl Katsu', category: 'Main Course', price: 25000, description: 'Nasi hangat dengan chicken katsu renyah.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 40 },
      { name: 'Rice Bowl Sambal Matah', category: 'Main Course', price: 25000, description: 'Rice bowl ayam berpadu sambal matah segar khas Bali.', image_url: '/images/menu-pastry.svg', badge: 'Bali Favorite', is_available: 1, sort_order: 41 },
      { name: 'Chicken Burger', category: 'Main Course', price: 30000, description: 'Burger ayam renyah dengan sayuran segar dan saus spesial.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 42 },
      { name: 'Chicken Cordon Blue', category: 'Main Course', price: 36000, description: 'Dada ayam isi keju dan daging asap goreng renyah.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 43 },
      { name: 'Chicken Parmigiana', category: 'Main Course', price: 36000, description: 'Fillet ayam renyah dengan saus tomat dan lelehan keju.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 44 },

      // === FOOD MENU: PASTA ===
      { name: 'Aglio Olio', category: 'Pasta', price: 28000, description: 'Spaghetti tumis bawang putih, minyak zaitun, dan cabai kering.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 45 },
      { name: 'Carbonara', category: 'Pasta', price: 28000, description: 'Pasta saus krim keju yang gurih dan lembut.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 46 },
      { name: 'Bolognese', category: 'Pasta', price: 28000, description: 'Pasta dengan saus daging cincang tomat klasik.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 47 },

      // === FOOD MENU: SALAD ===
      { name: 'Caesar Salad', category: 'Salad', price: 24000, description: 'Selada segar dengan crouton, keju, dan dressing Caesar.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 48 },
      { name: 'Wrap Salad', category: 'Salad', price: 26000, description: 'Salad sayuran segar dibalut tortilla wrap praktis.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 49 },
      { name: 'Fruit Platter', category: 'Salad', price: 24000, description: 'Potongan buah segar musiman disajikan dingin.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 50 },

      // === FOOD MENU: DESSERT & BAKERY ===
      { name: 'Ice Cream Vanila', category: 'Dessert & Bakery', price: 15000, description: 'Es krim vanila lembut dan manis menyegarkan.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 51 },
      { name: 'Pancake', category: 'Dessert & Bakery', price: 15000, description: 'Pancake hangat lembut cocok untuk teman kopi.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 52 },
      { name: 'Risol Matcha/Coklat', category: 'Dessert & Bakery', price: 15000, description: 'Risol manis renyah dengan isian lumer rasa Matcha atau Coklat.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 53 },
      { name: 'Donat', category: 'Dessert & Bakery', price: 15000, description: 'Donat empuk pilihan manis untuk teman bersantai.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 54 },
      { name: 'Croissant', category: 'Dessert & Bakery', price: 15000, description: 'Croissant butter berlapis renyah.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 55 },
      { name: 'Almond Croissant', category: 'Dessert & Bakery', price: 20000, description: 'Croissant renyah dengan topping kacang almond panggang.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 56 },
      { name: 'Creme Brulee', category: 'Dessert & Bakery', price: 20000, description: 'Custard vanila lembut dengan lapisan karamel renyah.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 57 },
      { name: 'Banana Cake', category: 'Dessert & Bakery', price: 20000, description: 'Kue pisang lembut harum dengan manis yang pas.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 58 },
      { name: 'Cheesecake', category: 'Dessert & Bakery', price: 20000, description: 'Kue keju lembut dengan cita rasa creamy.', image_url: '/images/menu-pastry.svg', badge: '', is_available: 1, sort_order: 59 },

      // === FOOD MENU: ADD ON ===
      { name: 'Sayur (Add On)', category: 'Add On', price: 4000, description: 'Tambahan porsi sayuran pelengkap makanan.', image_url: '/images/menu-pastry.svg', badge: 'Add On Food', is_available: 1, sort_order: 60 },
      { name: 'Telor (Add On)', category: 'Add On', price: 5000, description: 'Tambahan telur pelengkap hidangan utama.', image_url: '/images/menu-pastry.svg', badge: 'Add On Food', is_available: 1, sort_order: 61 },
      { name: 'Katsu (Add On)', category: 'Add On', price: 10000, description: 'Tambahan potongan chicken katsu renyah.', image_url: '/images/menu-pastry.svg', badge: 'Add On Food', is_available: 1, sort_order: 62 }
    ];

    const insertMenu = db.prepare(
      'INSERT INTO menu_items (name, category, price, description, image_url, badge, is_available, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const m of defaultMenu) {
      insertMenu.run(m.name, m.category, m.price, m.description, m.image_url, m.badge, m.is_available, m.sort_order);
    }
  }

  // Seed sample bookings
  const bookingCount = db.prepare('SELECT COUNT(*) AS count FROM bookings').get().count;
  if (bookingCount === 0) {
    const today = new Date().toISOString().slice(0, 10);
    const tomorrow = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
    const sampleBookings = [
      {
        booking_code: 'SHV-2026-101',
        customer_name: 'Nadia Kusuma',
        phone: '081298765432',
        email: 'nadia.kusuma@email.com',
        booking_date: today,
        booking_time: '16:30',
        guests: 4,
        area_preference: 'Outdoor - Outdoor Timber Deck',
        notes: 'Mohon meja area outdoor untuk santai sore.',
        status: 'confirmed'
      },
      {
        booking_code: 'SHV-2026-102',
        customer_name: 'Raka Pratama',
        phone: '085611223344',
        email: 'raka.p@studio.id',
        booking_date: today,
        booking_time: '10:00',
        guests: 2,
        area_preference: 'Indoor - Cozy Corner & Gathering Space',
        notes: 'Need power outlet for laptop meeting.',
        status: 'pending'
      },
      {
        booking_code: 'SHV-2026-103',
        customer_name: 'Citra & Keluarga',
        phone: '081344556677',
        email: 'citra.wijaya@mail.com',
        booking_date: tomorrow,
        booking_time: '09:00',
        guests: 6,
        area_preference: 'Outdoor - Teras Taman & Courtyard Terbuka',
        notes: 'Acara sarapan keluarga, butuh 1 baby chair.',
        status: 'pending'
      },
      {
        booking_code: 'SHV-2026-104',
        customer_name: 'Dimas Hendrawan',
        phone: '082177889900',
        email: '',
        booking_date: tomorrow,
        booking_time: '14:00',
        guests: 3,
        area_preference: 'Indoor - Main Indoor Lounge & Coffee Bar',
        notes: '',
        status: 'confirmed'
      }
    ];

    const insertBooking = db.prepare(
      'INSERT INTO bookings (booking_code, customer_name, phone, email, booking_date, booking_time, guests, area_preference, notes, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    for (const b of sampleBookings) {
      insertBooking.run(
        b.booking_code,
        b.customer_name,
        b.phone,
        b.email,
        b.booking_date,
        b.booking_time,
        b.guests,
        b.area_preference,
        b.notes,
        b.status
      );
    }
  }

  // Seed sample contact message
  const msgCount = db.prepare('SELECT COUNT(*) AS count FROM contact_messages').get().count;
  if (msgCount === 0) {
    db.prepare('INSERT INTO contact_messages (name, contact, subject, message, is_read) VALUES (?, ?, ?, ?, ?)').run(
      'Arif Rahman',
      '081900112233',
      'Reservasi Private Gathering 20 Orang',
      'Halo tim Sahva Coffee, kami berencana mengadakan intimate acoustic dinner bulan depan untuk 20 orang di area Skyline Deck. Apakah tersedia paket khusus?',
      0
    );
  }
}

seedDatabase();

function getSettingsMap() {
  const rows = db.prepare('SELECT key, value FROM settings').all();
  const map = {};
  for (const r of rows) map[r.key] = r.value;
  return map;
}

module.exports = {
  db,
  getSettingsMap,
  hashPassword,
  verifyPassword
};