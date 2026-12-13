import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import type {
  Banner,
  Category,
  Coupon,
  Product,
  PublicCatalogPayload,
  Review,
  SiteSettings,
} from '../types/store';

import { DEFAULT_BANNERS, DEFAULT_CATEGORIES, DEFAULT_SITE_SETTINGS, isLegacyCategoryImage } from '../data/defaults';

function normalizeCategories(list: Category[]): Category[] {
  const defMap = new Map(DEFAULT_CATEGORIES.map((d) => [d.id, d]));
  return (Array.isArray(list) ? list : []).map((c) => {
    const def = defMap.get(c.id);
    const rawImg = String(c.image || '').trim();
    if (def && isLegacyCategoryImage(rawImg)) {
      return { ...c, image: def.image };
    }
    return c;
  });
}

export async function fetchServerCatalog(): Promise<PublicCatalogPayload> {
  try {
    const res = await fetch('/api/catalog', { cache: 'no-store' });
    const isJson = res.headers.get('content-type')?.includes('application/json');
    if (res.ok && isJson) {
      const data = (await res.json()) as PublicCatalogPayload;
      return { ...data, categories: normalizeCategories(data.categories) };
    }
  } catch {
    // Fallback below for static hosts
  }
  return {
    version: 1,
    cloudVersion: 0,
    hydratedFromCloud: false,
    updatedAt: new Date().toISOString(),
    settings: DEFAULT_SITE_SETTINGS,
    categories: DEFAULT_CATEGORIES,
    banners: DEFAULT_BANNERS,
    products: [],
    reviews: [],
  };
}

export async function checkAndHydrateFromFirestore(
  currentCatalog: PublicCatalogPayload,
  force = false
): Promise<PublicCatalogPayload> {
  // Zero visitor Firestore reads once Express RAM/disk cache is warm
  if (!force && currentCatalog.hydratedFromCloud) {
    return currentCatalog;
  }
  try {
    const metaSnap = await getDoc(doc(db, 'meta', 'catalog_sync'));
    const cloudExists = metaSnap.exists();
    if (!cloudExists) {
      try {
        await fetch('/api/catalog/hydrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ markOnly: true, cloudVersion: 1 }),
        });
        return await fetchServerCatalog();
      } catch {
        return currentCatalog;
      }
    }

    const cloudVersion = Number(metaSnap.data()?.version || 1);
    const serverCloudVersion = currentCatalog.cloudVersion || 0;

    if (force || !currentCatalog.hydratedFromCloud || cloudVersion > serverCloudVersion) {
      const [settingsSnap, catSnap, bannerSnap, prodSnap, revSnap] = await Promise.all([
        getDoc(doc(db, 'site_settings', 'main')),
        getDocs(query(collection(db, 'categories'), where('active', '==', true), limit(50))),
        getDocs(query(collection(db, 'banners'), where('active', '==', true), limit(20))),
        getDocs(query(collection(db, 'products'), where('active', '==', true), limit(150))),
        getDocs(query(collection(db, 'reviews'), where('approved', '==', true), limit(100))),
      ]);

      const payload = {
        force,
        cloudVersion,
        settings: settingsSnap.exists() ? (settingsSnap.data() as SiteSettings) : currentCatalog.settings,
        categories: catSnap.empty
          ? normalizeCategories(currentCatalog.categories)
          : normalizeCategories(catSnap.docs.map((d) => d.data() as Category).sort((a, b) => a.sortOrder - b.sortOrder)),
        banners: bannerSnap.empty
          ? currentCatalog.banners
          : (bannerSnap.docs.map((d) => d.data() as Banner).sort((a, b) => a.sortOrder - b.sortOrder)),
        products: prodSnap.docs.map((d) => d.data() as Product),
        reviews: revSnap.docs.map((d) => d.data() as Review),
      };

      try {
        const res = await fetch('/api/catalog/hydrate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (res.ok && res.headers.get('content-type')?.includes('application/json')) {
          return await fetchServerCatalog();
        }
      } catch {
        // Static host fallback returns hydrated payload directly
      }

      return {
        version: Math.max(currentCatalog.version + 1, cloudVersion),
        cloudVersion,
        hydratedFromCloud: true,
        updatedAt: new Date().toISOString(),
        settings: payload.settings,
        categories: payload.categories,
        banners: payload.banners,
        products: payload.products,
        reviews: payload.reviews,
      };
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Missing or insufficient permissions')) {
      handleFirestoreError(err, OperationType.GET, 'meta/catalog_sync');
    }
  }
  return currentCatalog;
}

export async function pushAdminRamSync(
  adminToken: string,
  payload: {
    settings?: SiteSettings;
    categories?: Category[];
    banners?: Banner[];
    products?: Product[];
    coupons?: Coupon[];
    reviews?: Review[];
  }
): Promise<void> {
  const res = await fetch('/api/admin/cache-sync', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error || 'Failed to sync cache');
  }
}

export function isGoogleAdminConnected(): boolean {
  const u = auth.currentUser;
  return Boolean(
    u &&
      u.emailVerified &&
      u.email?.toLowerCase() === 'sohel901190@gmail.com'
  );
}

export async function bumpCloudSyncTimestamp(nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await setDoc(doc(db, 'meta', 'catalog_sync'), {
      version: Math.max(1, nextVersion),
      updatedBy: auth.currentUser?.email || 'admin',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'meta/catalog_sync');
  }
}

async function upsertTimestampedDoc(
  collectionName: string,
  docId: string,
  data: Record<string, unknown>
): Promise<void> {
  const ref = doc(db, collectionName, docId);
  const existing = await getDoc(ref);
  const payload = { ...data };
  delete payload.createdAt;
  delete payload.updatedAt;

  if (existing.exists()) {
    await setDoc(ref, {
      ...payload,
      createdAt: existing.data().createdAt || serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  } else {
    await setDoc(ref, {
      ...payload,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }
}

export async function saveProductToCloud(product: Product, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await upsertTimestampedDoc('products', product.id, product as unknown as Record<string, unknown>);
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `products/${product.id}`);
  }
}

export async function deleteProductFromCloud(productId: string, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await deleteDoc(doc(db, 'products', productId));
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
  }
}

export async function saveCategoryToCloud(category: Category, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await upsertTimestampedDoc('categories', category.id, category as unknown as Record<string, unknown>);
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `categories/${category.id}`);
  }
}

export async function deleteCategoryFromCloud(categoryId: string, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await deleteDoc(doc(db, 'categories', categoryId));
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `categories/${categoryId}`);
  }
}

export async function saveBannerToCloud(banner: Banner, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await upsertTimestampedDoc('banners', banner.id, banner as unknown as Record<string, unknown>);
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `banners/${banner.id}`);
  }
}

export async function deleteBannerFromCloud(bannerId: string, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await deleteDoc(doc(db, 'banners', bannerId));
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `banners/${bannerId}`);
  }
}

export async function saveSettingsToCloud(settings: SiteSettings, nextVersion: number): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    const clean = { ...settings };
    delete clean.updatedAt;
    await setDoc(doc(db, 'site_settings', 'main'), {
      ...clean,
      updatedAt: serverTimestamp(),
    });
    await bumpCloudSyncTimestamp(nextVersion);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'site_settings/main');
  }
}

export async function saveCouponToCloud(coupon: Coupon): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await upsertTimestampedDoc('coupons', coupon.id, coupon as unknown as Record<string, unknown>);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `coupons/${coupon.id}`);
  }
}

export async function deleteCouponFromCloud(couponId: string): Promise<void> {
  if (!isGoogleAdminConnected()) return;
  try {
    await deleteDoc(doc(db, 'coupons', couponId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `coupons/${couponId}`);
  }
}
