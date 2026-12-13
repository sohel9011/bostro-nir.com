import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { DEFAULT_BANNERS, DEFAULT_CATEGORIES, DEFAULT_SITE_SETTINGS, isLegacyCategoryImage } from './src/data/defaults.ts';
import { BANGLADESH_DISTRICTS } from './src/data/bangladesh.ts';
import type {
  Banner,
  Category,
  Coupon,
  CustomerProfile,
  NewsletterSubscriber,
  Order,
  OrderItem,
  OrderStatus,
  PaymentMethod,
  Product,
  Review,
  SiteSettings,
} from './src/types/store.ts';

dotenv.config();

const PORT =
  process.env.NODE_ENV === 'production' && !process.env.NGINX_PORT
    ? Number(process.env.PORT || 3000)
    : 3000;
const ADMIN_EMAIL = (process.env.ADMIN_EMAIL || 'sohel901190@gmail.com').trim().toLowerCase();
let runtimeSessionSecret = (process.env.SESSION_SECRET || '').trim();

// Load Firebase project ID safely for ID token audience/issuer verification
let FIREBASE_PROJECT_ID = '';
try {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    const parsed = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    FIREBASE_PROJECT_ID = String(parsed.projectId || '');
  }
} catch {
  FIREBASE_PROJECT_ID = '';
}

// --- In-Memory High-Traffic RAM Cache & Store ---
interface CatalogRamCache {
  version: number;
  cloudVersion: number;
  hydratedFromCloud: boolean;
  updatedAt: string;
  settings: SiteSettings;
  categories: Category[];
  banners: Banner[];
  products: Product[];
  coupons: Coupon[];
  reviews: Review[];
}

const catalogCache: CatalogRamCache = {
  version: 1,
  cloudVersion: 0,
  hydratedFromCloud: false,
  updatedAt: new Date().toISOString(),
  settings: { ...DEFAULT_SITE_SETTINGS },
  categories: [...DEFAULT_CATEGORIES],
  banners: [...DEFAULT_BANNERS],
  products: [],
  coupons: [],
  reviews: [],
};

const ordersStore = new Map<string, Order>();
const customersStore = new Map<string, CustomerProfile>();
const newsletterStore = new Map<string, NewsletterSubscriber>();

// Runtime state file (persists scrypt admin hash, catalog, orders across restarts)
const RUNTIME_STATE_FILE = path.resolve(process.cwd(), '.bostronir-runtime.json');
let claimedAdminHash: string | null = null;

function normalizeCategories(list: Category[]): Category[] {
  const defMap = new Map(DEFAULT_CATEGORIES.map((d) => [d.id, d]));
  const slugMap = new Map(DEFAULT_CATEGORIES.map((d) => [d.slug, d]));
  return list.map((c) => {
    const def = defMap.get(c.id) || slugMap.get(c.slug);
    const rawImg = String(c.image || '').trim();
    if (def && isLegacyCategoryImage(rawImg)) {
      return { ...c, image: def.image };
    }
    return c;
  });
}

function mergeCustomersWithOrders(customers: CustomerProfile[], orders: Order[]): CustomerProfile[] {
  const map = new Map<string, CustomerProfile>();
  for (const c of customers) {
    const key = String(c.phone || '').replace(/\D/g, '') || c.uid || c.email;
    if (!key) continue;
    map.set(key, {
      ...c,
      ordersCount: c.ordersCount || 0,
      totalSpent: c.totalSpent || 0,
    });
  }
  const sortedOrders = [...orders].sort((a, b) =>
    String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
  );
  for (const o of sortedOrders) {
    const key = String(o.phone || '').replace(/\D/g, '') || o.userId || o.id;
    if (!key) continue;
    const prev = map.get(key);
    const orderTotal = o.status === 'cancelled' ? 0 : Number(o.total || 0);
    map.set(key, {
      uid: prev?.uid && prev.uid !== 'guest' ? prev.uid : o.userId || 'guest',
      name: o.customerName || prev?.name || '',
      email: o.email || prev?.email || '',
      phone: o.phone || prev?.phone || '',
      district: o.district || prev?.district || '',
      thana: o.thana || prev?.thana || '',
      address: o.address || prev?.address || '',
      wishlist: prev?.wishlist || [],
      ordersCount: (prev?.ordersCount || 0) + 1,
      totalSpent: (prev?.totalSpent || 0) + orderTotal,
      lastOrderAt: o.createdAt || prev?.lastOrderAt || o.updatedAt,
      createdAt: prev?.createdAt || o.createdAt,
      updatedAt: o.updatedAt || o.createdAt || prev?.updatedAt,
    });
  }
  return Array.from(map.values()).sort((a, b) =>
    String(b.lastOrderAt || b.updatedAt || b.createdAt || '').localeCompare(
      String(a.lastOrderAt || a.updatedAt || a.createdAt || '')
    )
  );
}

function ensureProductSkus(list: Product[]): Product[] {
  let maxNum = 0;
  const used = new Set<string>();
  for (const p of list) {
    const s = String(p.sku || '').trim().toUpperCase();
    if (s) used.add(s);
    const m = s.match(/^BN-(?:[A-Z]+-)?(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  let nextNum = Math.max(maxNum + 1, 1);
  return list.map((p) => {
    const existingSku = String(p.sku || '').trim();
    if (existingSku) return p;
    let candidate = `BN-${String(nextNum).padStart(3, '0')}`;
    while (used.has(candidate)) {
      nextNum += 1;
      candidate = `BN-${String(nextNum).padStart(3, '0')}`;
    }
    used.add(candidate);
    nextNum += 1;
    return { ...p, sku: candidate };
  });
}

function loadRuntimeState() {
  try {
    if (!fs.existsSync(RUNTIME_STATE_FILE)) return;
    const raw = JSON.parse(fs.readFileSync(RUNTIME_STATE_FILE, 'utf8'));
    if (!runtimeSessionSecret && typeof raw.sessionSecret === 'string' && raw.sessionSecret.length >= 32) {
      runtimeSessionSecret = raw.sessionSecret;
    }
    if (typeof raw.claimedAdminHash === 'string' && raw.claimedAdminHash.includes(':')) {
      claimedAdminHash = raw.claimedAdminHash;
    }
    if (typeof raw.version === 'number' && raw.version > 0) {
      catalogCache.version = raw.version;
    }
    if (typeof raw.cloudVersion === 'number' && raw.cloudVersion >= 0) {
      catalogCache.cloudVersion = raw.cloudVersion;
    }
    if (typeof raw.updatedAt === 'string' && raw.updatedAt) {
      catalogCache.updatedAt = raw.updatedAt;
    }
    if (raw.settings && typeof raw.settings === 'object') {
      catalogCache.settings = { ...DEFAULT_SITE_SETTINGS, ...raw.settings };
    }
    let migratedCategories = false;
    if (Array.isArray(raw.categories) && raw.categories.length > 0) {
      const normalized = normalizeCategories(raw.categories);
      migratedCategories = normalized.some((c, idx) => c.image !== raw.categories[idx]?.image);
      catalogCache.categories = normalized;
    }
    if (Array.isArray(raw.banners) && raw.banners.length > 0) {
      catalogCache.banners = raw.banners;
    }
    if (Array.isArray(raw.products)) {
      catalogCache.products = ensureProductSkus(raw.products);
    }
    if (Boolean(raw.hydratedFromCloud) || catalogCache.products.length > 0) {
      catalogCache.hydratedFromCloud = true;
    }
    if (Array.isArray(raw.coupons)) {
      catalogCache.coupons = raw.coupons;
    }
    if (Array.isArray(raw.reviews)) {
      catalogCache.reviews = raw.reviews;
    }
    if (Array.isArray(raw.orders)) {
      for (const o of raw.orders) {
        if (o && o.id) ordersStore.set(o.id, o);
      }
    }
    if (Array.isArray(raw.customers)) {
      for (const c of raw.customers) {
        const key = String(c.phone || '').replace(/\D/g, '') || c.uid;
        if (key) customersStore.set(key, c);
      }
    }
    const mergedCustomers = mergeCustomersWithOrders(
      Array.from(customersStore.values()),
      Array.from(ordersStore.values())
    );
    customersStore.clear();
    for (const c of mergedCustomers) {
      const key = String(c.phone || '').replace(/\D/g, '') || c.uid;
      if (key) customersStore.set(key, c);
    }
    if (Array.isArray(raw.newsletter)) {
      for (const n of raw.newsletter) {
        if (n && n.id) newsletterStore.set(n.id, n);
      }
    }
    if (migratedCategories) {
      catalogCache.version += 1;
      catalogCache.updatedAt = new Date().toISOString();
      try {
        fs.writeFileSync(
          RUNTIME_STATE_FILE,
          JSON.stringify({
            ...raw,
            version: catalogCache.version,
            updatedAt: catalogCache.updatedAt,
            categories: catalogCache.categories,
          }),
          'utf8'
        );
      } catch {
        // Non-fatal if filesystem is read-only
      }
    }
  } catch {
    // Ignore corrupt runtime file on boot
  }
}

function saveRuntimeState() {
  try {
    const payload = {
      sessionSecret: process.env.SESSION_SECRET ? undefined : runtimeSessionSecret,
      claimedAdminHash,
      version: catalogCache.version,
      cloudVersion: catalogCache.cloudVersion,
      hydratedFromCloud: catalogCache.hydratedFromCloud,
      updatedAt: catalogCache.updatedAt,
      settings: catalogCache.settings,
      categories: catalogCache.categories,
      banners: catalogCache.banners,
      products: catalogCache.products,
      coupons: catalogCache.coupons,
      reviews: catalogCache.reviews,
      orders: Array.from(ordersStore.values()),
      customers: Array.from(customersStore.values()),
      newsletter: Array.from(newsletterStore.values()),
    };
    fs.writeFileSync(RUNTIME_STATE_FILE, JSON.stringify(payload), 'utf8');
  } catch {
    // Non-fatal if filesystem is read-only
  }
}

loadRuntimeState();
if (!runtimeSessionSecret) {
  runtimeSessionSecret = crypto.randomBytes(32).toString('hex');
  saveRuntimeState();
}

function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasscodeHash(passcode: string, stored: string): boolean {
  try {
    const parts = stored.split(':');
    if (parts.length !== 2) return false;
    const [salt, keyHex] = parts;
    if (!salt || !keyHex) return false;
    const derived = crypto.scryptSync(passcode, salt, 64);
    const expected = Buffer.from(keyHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function safeTimingEqualStrings(a: string, b: string): boolean {
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

// --- Admin Token (HMAC-SHA256 Bearer Token, held in React memory on client) ---
interface AdminTokenPayload {
  email: string;
  method: 'password' | 'google';
  exp: number;
}

function signAdminToken(payload: AdminTokenPayload): string {
  const body = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto.createHmac('sha256', runtimeSessionSecret).update(body).digest('base64url');
  return `${body}.${sig}`;
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  try {
    const [body, sig] = token.split('.');
    if (!body || !sig) return null;
    const expectedSig = crypto.createHmac('sha256', runtimeSessionSecret).update(body).digest('base64url');
    if (!safeTimingEqualStrings(sig, expectedSig)) return null;
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    if (String(parsed.email || '').toLowerCase() !== ADMIN_EMAIL) return null;
    return parsed;
  } catch {
    return null;
  }
}

// --- Google Public Cert Cache for Firebase ID Token Verification ---
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

async function getGoogleCerts(): Promise<Record<string, string>> {
  if (cachedGoogleCerts && Date.now() < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }
  const resp = await fetch(
    'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com'
  );
  if (!resp.ok) {
    throw new Error('Failed to load Google token verification certificates');
  }
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const maxAgeSec = maxAgeMatch ? Number(maxAgeMatch[1]) : 3600;
  const certs = (await resp.json()) as Record<string, string>;
  cachedGoogleCerts = {
    certs,
    expiresAt: Date.now() + maxAgeSec * 1000,
  };
  return certs;
}

async function verifyFirebaseIdToken(idToken: string): Promise<{
  uid: string;
  email: string;
  emailVerified: boolean;
}> {
  if (!FIREBASE_PROJECT_ID) {
    throw new Error('Firebase project ID not configured');
  }
  const parts = idToken.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed Firebase ID token');
  }
  const [headerB64, payloadB64, sigB64] = parts;
  const header = JSON.parse(Buffer.from(headerB64, 'base64url').toString('utf8')) as {
    alg?: string;
    kid?: string;
  };
  const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    email?: string;
    email_verified?: boolean;
  };

  if (header.alg !== 'RS256' || !header.kid) {
    throw new Error('Invalid token algorithm or key id');
  }
  let certs = await getGoogleCerts();
  let cert = certs[header.kid];
  if (!cert) {
    cachedGoogleCerts = null;
    certs = await getGoogleCerts();
    cert = certs[header.kid];
  }
  if (!cert) {
    throw new Error('Unknown signing certificate');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  const signatureValid = verifier.verify(cert, Buffer.from(sigB64, 'base64url'));
  if (!signatureValid) {
    throw new Error('Invalid token signature');
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== FIREBASE_PROJECT_ID) {
    throw new Error('Invalid token audience');
  }
  if (payload.iss !== `https://securetoken.google.com/${FIREBASE_PROJECT_ID}`) {
    throw new Error('Invalid token issuer');
  }
  if (!payload.exp || payload.exp <= nowSec) {
    throw new Error('Token expired');
  }
  if (!payload.sub) {
    throw new Error('Missing token subject');
  }

  return {
    uid: payload.sub,
    email: String(payload.email || '').toLowerCase(),
    emailVerified: Boolean(payload.email_verified),
  };
}

// --- SSRF Guard for Steadfast Relay URL ---
function isSafeExternalHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host === '::1' ||
      host.endsWith('.local') ||
      host.endsWith('.internal')
    ) {
      return false;
    }
    const ipv4Match = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
    if (ipv4Match) {
      const a = Number(ipv4Match[1]);
      const b = Number(ipv4Match[2]);
      if (
        a === 10 ||
        a === 127 ||
        (a === 169 && b === 254) ||
        (a === 172 && b >= 16 && b <= 31) ||
        (a === 192 && b === 168)
      ) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

// --- SSE Connected Clients ---
const sseClients = new Set<express.Response>();

function broadcastCatalogUpdate() {
  const payload = JSON.stringify({
    version: catalogCache.version,
    updatedAt: catalogCache.updatedAt,
  });
  for (const res of sseClients) {
    try {
      res.write(`event: catalog_updated\ndata: ${payload}\n\n`);
    } catch {
      sseClients.delete(res);
    }
  }
}

function escapeCsvCell(val: unknown): string {
  let str = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(str)) {
    str = "'" + str;
  }
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

// --- Express App Setup ---
const app = express();
app.set('trust proxy', 1);
app.use(express.json({ limit: '12mb' }));

function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
  const authHeader = req.headers.authorization || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const verified = verifyAdminToken(token);
  if (!verified) {
    res.status(403).json({ error: 'Forbidden' });
    return;
  }
  (req as express.Request & { adminUser?: AdminTokenPayload }).adminUser = verified;
  next();
}

// --- Public High-Traffic Catalog & SSE ---
app.get('/api/catalog', (req, res) => {
  const etag = `"v${catalogCache.version}"`;
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('ETag', etag);
  if (req.headers['if-none-match'] === etag) {
    res.status(304).end();
    return;
  }
  res.json({
    version: catalogCache.version,
    cloudVersion: catalogCache.cloudVersion,
    hydratedFromCloud: catalogCache.hydratedFromCloud,
    updatedAt: catalogCache.updatedAt,
    settings: catalogCache.settings,
    categories: catalogCache.categories.filter((c) => c.active),
    banners: catalogCache.banners.filter((b) => b.active),
    products: catalogCache.products.filter((p) => p.active),
    reviews: catalogCache.reviews.filter((r) => r.approved),
  });
});

app.get('/api/stream', (req, res) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache, no-transform');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  res.write(
    `event: connected\ndata: ${JSON.stringify({
      version: catalogCache.version,
      updatedAt: catalogCache.updatedAt,
    })}\n\n`
  );
  sseClients.add(res);

  const heartbeat = setInterval(() => {
    try {
      res.write(`: heartbeat ${Date.now()}\n\n`);
    } catch {
      clearInterval(heartbeat);
      sseClients.delete(res);
    }
  }, 25000);

  req.on('close', () => {
    clearInterval(heartbeat);
    sseClients.delete(res);
  });
});

// Initial cold-start or newer-cloudVersion cache hydration
app.post('/api/catalog/hydrate', (req, res) => {
  const body = req.body as Partial<CatalogRamCache> & { markOnly?: boolean; force?: boolean };
  if (body.markOnly) {
    catalogCache.hydratedFromCloud = true;
    saveRuntimeState();
    res.json({ ok: true, version: catalogCache.version });
    return;
  }
  const incomingCloudVersion = typeof body.cloudVersion === 'number' ? body.cloudVersion : 0;
  if (!body.force && catalogCache.hydratedFromCloud && incomingCloudVersion <= catalogCache.cloudVersion) {
    res.json({ ok: true, version: catalogCache.version, skipped: true });
    return;
  }
  if (incomingCloudVersion > catalogCache.cloudVersion) {
    catalogCache.cloudVersion = incomingCloudVersion;
  }
  if (body.settings && typeof body.settings === 'object') {
    catalogCache.settings = { ...DEFAULT_SITE_SETTINGS, ...body.settings };
  }
  if (Array.isArray(body.categories) && body.categories.length > 0) {
    catalogCache.categories = normalizeCategories(body.categories.slice(0, 50));
  }
  if (Array.isArray(body.banners) && body.banners.length > 0) {
    catalogCache.banners = body.banners.slice(0, 20);
  }
  if (Array.isArray(body.products)) {
    catalogCache.products = body.products.slice(0, 500);
  }
  if (Array.isArray(body.reviews)) {
    catalogCache.reviews = body.reviews.slice(0, 500);
  }
  catalogCache.hydratedFromCloud = true;
  catalogCache.version += 1;
  catalogCache.updatedAt = new Date().toISOString();
  saveRuntimeState();
  broadcastCatalogUpdate();
  res.json({ ok: true, version: catalogCache.version });
});

// --- Coupon Validation ---
app.post('/api/coupons/validate', (req, res) => {
  const { code, subtotal } = req.body as { code?: string; subtotal?: number };
  const cleanCode = String(code || '').trim().toUpperCase();
  const orderSubtotal = Number(subtotal || 0);
  if (!cleanCode) {
    res.status(400).json({ error: 'Coupon code is required' });
    return;
  }
  const coupon = catalogCache.coupons.find((c) => c.active && c.code.toUpperCase() === cleanCode);
  if (!coupon) {
    res.status(404).json({ error: 'Invalid or expired coupon code' });
    return;
  }
  if (coupon.minOrder && orderSubtotal < coupon.minOrder) {
    res.status(400).json({
      error: `Minimum order of ৳${coupon.minOrder} required for this coupon`,
    });
    return;
  }
  let discount =
    coupon.discountType === 'percent'
      ? Math.round((orderSubtotal * coupon.discountValue) / 100)
      : Math.round(coupon.discountValue);
  if (coupon.maxDiscount && coupon.maxDiscount > 0) {
    discount = Math.min(discount, coupon.maxDiscount);
  }
  discount = Math.min(discount, orderSubtotal);
  res.json({
    valid: true,
    code: coupon.code,
    discount,
    discountType: coupon.discountType,
    discountValue: coupon.discountValue,
  });
});

// --- Public Checkout Order Creation ---
app.post('/api/orders', (req, res) => {
  const body = req.body as {
    userId?: string;
    customerName?: string;
    phone?: string;
    email?: string;
    district?: string;
    address?: string;
    note?: string;
    paymentMethod?: PaymentMethod;
    trxId?: string;
    couponCode?: string;
    items?: Array<{
      productId: string;
      quantity: number;
      size?: string;
      color?: string;
      image?: string;
    }>;
  };

  const customerName = String(body.customerName || '').trim();
  const phone = String(body.phone || '').trim();
  const email = String(body.email || '').trim();
  const district = String(body.district || '').trim();
  const thana = String((body as { thana?: string }).thana || '').trim().slice(0, 80);
  const address = String(body.address || '').trim();
  const note = String(body.note || '').trim();
  const paymentMethod: PaymentMethod = ['cod', 'bkash', 'nagad', 'rocket', 'bank'].includes(
    String(body.paymentMethod)
  )
    ? (body.paymentMethod as PaymentMethod)
    : 'cod';
  const trxId = String(body.trxId || '').trim();

  if (customerName.length < 2 || phone.length < 6 || !district || address.length < 3) {
    res.status(400).json({ error: 'Please complete all required delivery fields' });
    return;
  }
  if (paymentMethod !== 'cod' && trxId.length < 4) {
    res.status(400).json({ error: 'Transaction ID is required for mobile/bank payments' });
    return;
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    res.status(400).json({ error: 'Your cart is empty' });
    return;
  }

  // Server-authoritative price and stock validation
  const verifiedItems: OrderItem[] = [];
  let subtotal = 0;

  for (const item of body.items.slice(0, 50)) {
    const product = catalogCache.products.find((p) => p.id === item.productId && p.active);
    if (!product) {
      res.status(400).json({ error: 'One or more products are unavailable' });
      return;
    }
    const qty = Math.max(1, Math.min(99, Math.floor(Number(item.quantity || 1))));
    if (product.stock < qty) {
      res.status(400).json({ error: `Insufficient stock for ${product.titleEn}` });
      return;
    }
    const validImage =
      typeof item.image === 'string' && product.images.includes(item.image)
        ? item.image
        : product.images[0] || '';
    subtotal += product.price * qty;
    verifiedItems.push({
      productId: product.id,
      titleBn: product.titleBn,
      titleEn: product.titleEn,
      image: validImage,
      price: product.price,
      quantity: qty,
      size: String(item.size || '').slice(0, 30),
      color: String(item.color || '').slice(0, 40),
    });
  }

  // Decrement stock in RAM cache
  for (const vItem of verifiedItems) {
    const prod = catalogCache.products.find((p) => p.id === vItem.productId);
    if (prod) {
      prod.stock = Math.max(0, prod.stock - vItem.quantity);
    }
  }

  // Calculate delivery fee based on 64 districts & free threshold
  const districtObj = BANGLADESH_DISTRICTS.find(
    (d) => d.en.toLowerCase() === district.toLowerCase() || d.bn === district
  );
  const isDhaka = districtObj ? districtObj.isDhaka : district.toLowerCase() === 'dhaka';
  const baseDelivery = isDhaka
    ? catalogCache.settings.deliveryDhaka
    : catalogCache.settings.deliveryOutside;
  const deliveryFee =
    catalogCache.settings.freeDeliveryThreshold > 0 &&
    subtotal >= catalogCache.settings.freeDeliveryThreshold
      ? 0
      : baseDelivery;

  // Coupon discount
  let discount = 0;
  let appliedCoupon = '';
  const cleanCoupon = String(body.couponCode || '').trim().toUpperCase();
  if (cleanCoupon) {
    const coupon = catalogCache.coupons.find(
      (c) => c.active && c.code.toUpperCase() === cleanCoupon
    );
    if (coupon && (!coupon.minOrder || subtotal >= coupon.minOrder)) {
      discount =
        coupon.discountType === 'percent'
          ? Math.round((subtotal * coupon.discountValue) / 100)
          : Math.round(coupon.discountValue);
      if (coupon.maxDiscount && coupon.maxDiscount > 0) {
        discount = Math.min(discount, coupon.maxDiscount);
      }
      discount = Math.min(discount, subtotal);
      appliedCoupon = coupon.code;
    }
  }

  const total = Math.max(0, subtotal - discount + deliveryFee);
  const orderId = `BN-${Math.floor(10000 + Math.random() * 89999)}`;
  const nowIso = new Date().toISOString();

  const order: Order = {
    id: orderId,
    userId: String(body.userId || 'guest').slice(0, 128),
    customerName,
    phone,
    email,
    district,
    thana,
    address,
    note,
    items: verifiedItems,
    subtotal,
    deliveryFee,
    discount,
    couponCode: appliedCoupon,
    total,
    paymentMethod,
    trxId,
    status: 'pending',
    steadfastConsignmentId: '',
    steadfastTrackingCode: '',
    steadfastStatus: '',
    createdAt: nowIso,
    updatedAt: nowIso,
  };

  ordersStore.set(order.id, order);

  const custKey = phone.replace(/\D/g, '') || order.userId;
  customersStore.set(custKey, {
    uid: order.userId,
    name: customerName,
    email,
    phone,
    district,
    thana,
    address,
    wishlist: customersStore.get(custKey)?.wishlist || [],
    createdAt: customersStore.get(custKey)?.createdAt || nowIso,
    updatedAt: nowIso,
  });

  catalogCache.version += 1;
  catalogCache.updatedAt = nowIso;
  saveRuntimeState();
  broadcastCatalogUpdate();

  res.status(201).json({ order });
});

// --- Order Tracking (Supports Phone Number OR Order ID OR Courier Tracking ID) ---
app.get('/api/orders/track', (req, res) => {
  const rawQuery = String(req.query.q || '').trim();
  const orderIdParam = String(req.query.orderId || '').trim().toUpperCase();
  const phoneParam = String(req.query.phone || '').replace(/\D/g, '');
  const query = (rawQuery || orderIdParam || phoneParam).trim();

  if (!query || query.length < 3) {
    res.status(400).json({ error: 'Please enter a valid phone number, Order ID, or Tracking ID' });
    return;
  }

  const normalizedUpper = query.toUpperCase();
  const queryDigits = query.replace(/\D/g, '');
  const isPureNumeric = /^\d+$/.test(query.replace(/[\s+\-()]/g, ''));

  if (isPureNumeric && queryDigits.length < 6) {
    res.status(400).json({ error: 'Please enter at least 6 digits of your phone number or a full Tracking ID' });
    return;
  }

  const allOrders = Array.from(ordersStore.values()).sort((a, b) =>
    b.createdAt.localeCompare(a.createdAt)
  );

  const matched = allOrders.filter((ord) => {
    if (ord.id.toUpperCase() === normalizedUpper) return true;
    if (ord.steadfastTrackingCode && ord.steadfastTrackingCode.trim().toUpperCase() === normalizedUpper) {
      return true;
    }
    if (ord.steadfastConsignmentId && ord.steadfastConsignmentId.trim().toUpperCase() === normalizedUpper) {
      return true;
    }
    if (queryDigits.length >= 6) {
      const storedDigits = ord.phone.replace(/\D/g, '');
      const qLast = queryDigits.slice(-10);
      const sLast = storedDigits.slice(-10);
      if (
        storedDigits === queryDigits ||
        sLast === qLast ||
        storedDigits.endsWith(queryDigits)
      ) {
        return true;
      }
    }
    return false;
  });

  if (matched.length === 0) {
    res.status(404).json({ error: 'Order not found. Please check your phone number or tracking ID.' });
    return;
  }

  res.json({ order: matched[0], orders: matched });
});

// --- Public Newsletter & Review ---
app.post('/api/newsletter', (req, res) => {
  const email = String((req.body as { email?: string }).email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Valid email is required' });
    return;
  }
  const id = `sub-${crypto.createHash('sha1').update(email).digest('hex').slice(0, 12)}`;
  newsletterStore.set(id, {
    id,
    email,
    createdAt: new Date().toISOString(),
  });
  saveRuntimeState();
  res.status(201).json({ ok: true });
});

app.post('/api/reviews', (req, res) => {
  const body = req.body as {
    productId?: string;
    userId?: string;
    customerName?: string;
    rating?: number;
    comment?: string;
  };
  const productId = String(body.productId || '').trim();
  const customerName = String(body.customerName || '').trim();
  const comment = String(body.comment || '').trim();
  const rating = Math.max(1, Math.min(5, Math.round(Number(body.rating || 5))));
  if (!productId || customerName.length < 2 || comment.length < 2) {
    res.status(400).json({ error: 'Name, rating, and comment are required' });
    return;
  }
  const review: Review = {
    id: `rev-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    productId,
    userId: String(body.userId || 'customer').slice(0, 128),
    customerName: customerName.slice(0, 80),
    rating,
    comment: comment.slice(0, 1000),
    approved: false,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  catalogCache.reviews.unshift(review);
  saveRuntimeState();
  res.status(201).json({ review });
});

// --- Admin Auth Routes ---
app.get('/api/admin/auth-status', (_req, res) => {
  const passwordConfigured = Boolean(process.env.ADMIN_PASSCODE || claimedAdminHash);
  res.json({ passwordConfigured });
});

app.post('/api/admin/setup-password', (req, res) => {
  if (process.env.ADMIN_PASSCODE || claimedAdminHash) {
    res.status(409).json({ error: 'Admin password is already configured' });
    return;
  }
  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  if (!safeTimingEqualStrings(cleanEmail, ADMIN_EMAIL)) {
    res.status(403).json({ error: 'Unauthorized admin email' });
    return;
  }
  if (cleanPass.length < 6 || cleanPass.length > 128) {
    res.status(400).json({ error: 'Password must be between 6 and 128 characters' });
    return;
  }
  claimedAdminHash = hashPasscode(cleanPass);
  saveRuntimeState();
  const token = signAdminToken({
    email: ADMIN_EMAIL,
    method: 'password',
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });
  res.json({ token, email: ADMIN_EMAIL });
});

app.post('/api/admin/login', (req, res) => {
  const { email, password } = req.body as { email?: string; password?: string };
  const cleanEmail = String(email || '').trim().toLowerCase();
  const cleanPass = String(password || '');
  if (!cleanEmail || !cleanPass) {
    res.status(400).json({ error: 'Email and password are required' });
    return;
  }
  if (!safeTimingEqualStrings(cleanEmail, ADMIN_EMAIL)) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  let valid = false;
  if (process.env.ADMIN_PASSCODE) {
    valid = safeTimingEqualStrings(cleanPass, process.env.ADMIN_PASSCODE);
  } else if (claimedAdminHash) {
    valid = verifyPasscodeHash(cleanPass, claimedAdminHash);
  } else {
    res.status(412).json({
      error: 'Admin passcode not yet claimed. Use first-run setup or Google Sign-In.',
    });
    return;
  }

  if (!valid) {
    res.status(401).json({ error: 'Invalid credentials' });
    return;
  }

  const token = signAdminToken({
    email: ADMIN_EMAIL,
    method: 'password',
    exp: Date.now() + 12 * 60 * 60 * 1000,
  });
  res.json({ token, email: ADMIN_EMAIL });
});

app.post('/api/admin/google-session', async (req, res) => {
  const { idToken } = req.body as { idToken?: string };
  if (!idToken) {
    res.status(400).json({ error: 'Missing Firebase ID token' });
    return;
  }
  try {
    const verified = await verifyFirebaseIdToken(idToken);
    if (!verified.emailVerified || !safeTimingEqualStrings(verified.email, ADMIN_EMAIL)) {
      res.status(403).json({ error: 'This Google account is not authorized for admin access' });
      return;
    }
    const token = signAdminToken({
      email: verified.email,
      method: 'google',
      exp: Date.now() + 12 * 60 * 60 * 1000,
    });
    res.json({ token, email: verified.email });
  } catch (err) {
    res.status(401).json({
      error: err instanceof Error ? err.message : 'Google token verification failed',
    });
  }
});

app.post('/api/admin/change-password', requireAdmin, (req, res) => {
  const { newPassword } = req.body as { newPassword?: string };
  if (!newPassword || newPassword.length < 6 || newPassword.length > 128) {
    res.status(400).json({ error: 'Password must be 6-128 characters' });
    return;
  }
  claimedAdminHash = hashPasscode(newPassword);
  saveRuntimeState();
  res.json({ ok: true });
});

// --- Protected Admin Data & Sync Routes ---
app.get('/api/admin/dashboard', requireAdmin, (_req, res) => {
  res.json({
    version: catalogCache.version,
    settings: catalogCache.settings,
    categories: catalogCache.categories,
    banners: catalogCache.banners,
    products: catalogCache.products,
    coupons: catalogCache.coupons,
    reviews: catalogCache.reviews,
    orders: Array.from(ordersStore.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt)
    ),
    customers: mergeCustomersWithOrders(
      Array.from(customersStore.values()),
      Array.from(ordersStore.values())
    ),
    newsletter: Array.from(newsletterStore.values()),
    steadfastConfigured: Boolean(
      process.env.STEADFAST_API_KEY && process.env.STEADFAST_SECRET_KEY
    ),
  });
});

app.post('/api/admin/cache-sync', requireAdmin, (req, res) => {
  const body = req.body as Partial<CatalogRamCache> & {
    orders?: Order[];
    customers?: CustomerProfile[];
    newsletter?: NewsletterSubscriber[];
  };
  if (body.settings) {
    catalogCache.settings = { ...catalogCache.settings, ...body.settings };
  }
  if (Array.isArray(body.categories)) {
    catalogCache.categories = normalizeCategories(body.categories);
  }
  if (Array.isArray(body.banners)) {
    catalogCache.banners = body.banners;
  }
  if (Array.isArray(body.products)) {
    catalogCache.products = ensureProductSkus(body.products);
  }
  if (Array.isArray(body.coupons)) {
    catalogCache.coupons = body.coupons;
  }
  if (Array.isArray(body.reviews)) {
    catalogCache.reviews = body.reviews;
  }
  if (Array.isArray(body.orders)) {
    for (const o of body.orders) {
      ordersStore.set(o.id, o);
    }
  }
  if (typeof body.cloudVersion === 'number' && body.cloudVersion > catalogCache.cloudVersion) {
    catalogCache.cloudVersion = body.cloudVersion;
  }
  catalogCache.hydratedFromCloud = true;
  catalogCache.version += 1;
  catalogCache.updatedAt = new Date().toISOString();
  saveRuntimeState();
  broadcastCatalogUpdate();
  res.json({
    ok: true,
    version: catalogCache.version,
    cloudVersion: catalogCache.cloudVersion,
    updatedAt: catalogCache.updatedAt,
  });
});

app.post('/api/admin/orders/:id/status', requireAdmin, (req, res) => {
  const orderId = req.params.id;
  const order = ordersStore.get(orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const status = String((req.body as { status?: string }).status || '') as OrderStatus;
  if (!['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].includes(status)) {
    res.status(400).json({ error: 'Invalid status' });
    return;
  }
  order.status = status;
  order.updatedAt = new Date().toISOString();
  ordersStore.set(orderId, order);
  saveRuntimeState();
  res.json({ order });
});

app.post('/api/admin/orders/:id/courier', requireAdmin, (req, res) => {
  const orderId = req.params.id;
  const order = ordersStore.get(orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }
  const body = req.body as {
    trackingCode?: string;
    consignmentId?: string;
    courierStatus?: string;
    status?: OrderStatus;
  };

  if (typeof body.trackingCode === 'string') {
    order.steadfastTrackingCode = body.trackingCode.trim().slice(0, 64);
  }
  if (typeof body.consignmentId === 'string') {
    order.steadfastConsignmentId = body.consignmentId.trim().slice(0, 64);
  }
  if (typeof body.courierStatus === 'string') {
    order.steadfastStatus = body.courierStatus.trim().slice(0, 64);
  }
  if (
    body.status &&
    ['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].includes(body.status)
  ) {
    order.status = body.status;
  }

  order.updatedAt = new Date().toISOString();
  ordersStore.set(orderId, order);
  saveRuntimeState();
  res.json({ order });
});

// --- Steadfast Courier API Integration ---
app.post('/api/admin/steadfast/book', requireAdmin, async (req, res) => {
  const { orderId, apiKeyOverride, secretKeyOverride } = req.body as {
    orderId?: string;
    apiKeyOverride?: string;
    secretKeyOverride?: string;
  };
  if (!orderId) {
    res.status(400).json({ error: 'Order ID is required' });
    return;
  }
  const order = ordersStore.get(orderId);
  if (!order) {
    res.status(404).json({ error: 'Order not found' });
    return;
  }

  const apiKey = process.env.STEADFAST_API_KEY || String(apiKeyOverride || '').trim();
  const secretKey = process.env.STEADFAST_SECRET_KEY || String(secretKeyOverride || '').trim();
  if (!apiKey || !secretKey) {
    res.status(400).json({
      error: 'Steadfast API Key and Secret Key must be configured in Secrets or entered in Shipping & Steadfast settings.',
    });
    return;
  }

  const relayUrl = String(
    process.env.STEADFAST_RELAY_URL || catalogCache.settings.steadfastRelayUrl || ''
  ).trim();
  let endpoint = 'https://portal.packzy.com/api/v1/create_order';
  if (relayUrl) {
    if (!isSafeExternalHttpsUrl(relayUrl)) {
      res.status(400).json({ error: 'Invalid Steadfast Cloudflare Relay URL (HTTPS public domain required)' });
      return;
    }
    endpoint = `${relayUrl.replace(/\/$/, '')}/create_order`;
  }

  try {
    const codAmount = order.paymentMethod === 'cod' ? order.total : 0;
    const sfRes = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Api-Key': apiKey,
        'Secret-Key': secretKey,
      },
      body: JSON.stringify({
        invoice: order.id,
        recipient_name: order.customerName,
        recipient_phone: order.phone,
        recipient_address: [order.address, order.thana, order.district].filter(Boolean).join(', '),
        cod_amount: codAmount,
        note: order.note || 'Bostronir Apparel Order',
      }),
    });

    const sfData = (await sfRes.json()) as {
      status?: number;
      message?: string;
      consignment?: {
        consignment_id?: number | string;
        tracking_code?: string;
        status?: string;
      };
    };

    if (!sfRes.ok || !sfData.consignment) {
      res.status(400).json({ error: sfData.message || 'Steadfast booking failed' });
      return;
    }

    order.steadfastConsignmentId = String(sfData.consignment.consignment_id || '').slice(0, 64);
    order.steadfastTrackingCode = String(sfData.consignment.tracking_code || '').slice(0, 64);
    order.steadfastStatus = String(sfData.consignment.status || 'in_review').slice(0, 64);
    order.status = 'shipped';
    order.updatedAt = new Date().toISOString();
    ordersStore.set(order.id, order);
    saveRuntimeState();

    res.json({ order });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Steadfast network error',
    });
  }
});

app.post('/api/admin/steadfast/status', requireAdmin, async (req, res) => {
  const { orderId, apiKeyOverride, secretKeyOverride } = req.body as {
    orderId?: string;
    apiKeyOverride?: string;
    secretKeyOverride?: string;
  };
  const order = orderId ? ordersStore.get(orderId) : undefined;
  if (!order || !order.steadfastConsignmentId) {
    res.status(400).json({ error: 'Order has no Steadfast consignment ID' });
    return;
  }

  const apiKey = process.env.STEADFAST_API_KEY || String(apiKeyOverride || '').trim();
  const secretKey = process.env.STEADFAST_SECRET_KEY || String(secretKeyOverride || '').trim();
  if (!apiKey || !secretKey) {
    res.status(400).json({ error: 'Steadfast API credentials required' });
    return;
  }

  const relayUrl = String(
    process.env.STEADFAST_RELAY_URL || catalogCache.settings.steadfastRelayUrl || ''
  ).trim();
  let endpoint = `https://portal.packzy.com/api/v1/status_by_cid/${encodeURIComponent(
    order.steadfastConsignmentId
  )}`;
  if (relayUrl) {
    if (!isSafeExternalHttpsUrl(relayUrl)) {
      res.status(400).json({ error: 'Invalid Relay URL' });
      return;
    }
    endpoint = `${relayUrl.replace(/\/$/, '')}/status_by_cid/${encodeURIComponent(
      order.steadfastConsignmentId
    )}`;
  }

  try {
    const sfRes = await fetch(endpoint, {
      headers: {
        'Api-Key': apiKey,
        'Secret-Key': secretKey,
      },
    });
    const sfData = (await sfRes.json()) as { delivery_status?: string; message?: string };
    if (!sfRes.ok) {
      res.status(400).json({ error: sfData.message || 'Status lookup failed' });
      return;
    }
    order.steadfastStatus = String(sfData.delivery_status || order.steadfastStatus).slice(0, 64);
    if (order.steadfastStatus === 'delivered') {
      order.status = 'delivered';
    }
    order.updatedAt = new Date().toISOString();
    ordersStore.set(order.id, order);
    saveRuntimeState();
    res.json({ order });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Steadfast status error',
    });
  }
});

// --- Admin CSV & JSON Backup ---
app.get('/api/admin/reports/csv', requireAdmin, (req, res) => {
  const type = String(req.query.type || 'orders');
  if (type === 'inventory') {
    const rows = [
      ['ID', 'SKU', 'Title (BN)', 'Title (EN)', 'Category', 'Price', 'Stock', 'Active'],
      ...catalogCache.products.map((p) => [
        p.id,
        p.sku,
        p.titleBn,
        p.titleEn,
        p.categoryNameEn,
        p.price,
        p.stock,
        p.active ? 'Yes' : 'No',
      ]),
    ];
    const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="bostronir-inventory.csv"');
    res.send('\uFEFF' + csv);
    return;
  }

  const rows = [
    ['Order ID', 'Date', 'Customer', 'Phone', 'District', 'Thana', 'Payment', 'TrxID', 'Subtotal', 'Delivery', 'Discount', 'Total', 'Status', 'Steadfast CID'],
    ...Array.from(ordersStore.values()).map((o) => [
      o.id,
      o.createdAt,
      o.customerName,
      o.phone,
      o.district,
      o.thana || '',
      o.paymentMethod,
      o.trxId,
      o.subtotal,
      o.deliveryFee,
      o.discount,
      o.total,
      o.status,
      o.steadfastConsignmentId,
    ]),
  ];
  const csv = rows.map((r) => r.map(escapeCsvCell).join(',')).join('\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="bostronir-orders.csv"');
  res.send('\uFEFF' + csv);
});

app.get('/api/admin/backup/export', requireAdmin, (_req, res) => {
  res.json({
    exportedAt: new Date().toISOString(),
    settings: catalogCache.settings,
    categories: catalogCache.categories,
    banners: catalogCache.banners,
    products: catalogCache.products,
    coupons: catalogCache.coupons,
    reviews: catalogCache.reviews,
    orders: Array.from(ordersStore.values()),
    newsletter: Array.from(newsletterStore.values()),
  });
});

app.post('/api/admin/backup/import', requireAdmin, (req, res) => {
  const data = req.body as Partial<CatalogRamCache> & { orders?: Order[] };
  if (data.settings) catalogCache.settings = { ...DEFAULT_SITE_SETTINGS, ...data.settings };
  if (Array.isArray(data.categories)) catalogCache.categories = normalizeCategories(data.categories);
  if (Array.isArray(data.banners)) catalogCache.banners = data.banners;
  if (Array.isArray(data.products)) catalogCache.products = data.products;
  if (Array.isArray(data.coupons)) catalogCache.coupons = data.coupons;
  if (Array.isArray(data.reviews)) catalogCache.reviews = data.reviews;
  if (Array.isArray(data.orders)) {
    for (const o of data.orders) ordersStore.set(o.id, o);
  }
  catalogCache.hydratedFromCloud = true;
  catalogCache.version += 1;
  catalogCache.updatedAt = new Date().toISOString();
  saveRuntimeState();
  broadcastCatalogUpdate();
  res.json({ ok: true, version: catalogCache.version });
});

// --- Serve Config & Static Assets ---
app.get('/firebase-applet-config.json', (_req, res) => {
  const cfgPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
  if (fs.existsSync(cfgPath)) {
    res.sendFile(cfgPath);
  } else {
    res.status(404).json({ error: 'Firebase config missing' });
  }
});

app.use(
  '/assets/categories',
  express.static(path.resolve(process.cwd(), 'public/assets/categories'), {
    maxAge: '365d',
    immutable: true,
  })
);
app.use('/src/assets', express.static(path.resolve(process.cwd(), 'src/assets')));

// --- Serve Vite Dev Middleware or Built Static Dist ---
async function startServer() {
  const isProd = process.env.NODE_ENV === 'production';
  app.use((req, res, next) => {
    const reqPath = req.path || '';
    if (
      reqPath === '/' ||
      reqPath.endsWith('.html') ||
      (req.originalUrl && req.originalUrl.includes('html-proxy'))
    ) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
    }
    next();
  });
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
          res.setHeader('Pragma', 'no-cache');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Bostronir server listening on port ${PORT}`);
  });
}

startServer();
