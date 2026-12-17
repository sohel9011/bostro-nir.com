import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CreditCard,
  Download,
  Edit3,
  Eye,
  FolderTree,
  Globe,
  Image as ImageIcon,
  Layers,
  LogOut,
  Mail,
  Menu,
  MessageSquare,
  Package,
  Palette,
  Phone,
  Plus,
  Printer,
  RefreshCw,
  Share2,
  Shield,
  ShoppingBag,
  Tag,
  Trash2,
  Truck,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  Banner,
  Category,
  Coupon,
  CustomerProfile,
  Language,
  NewsletterSubscriber,
  Order,
  OrderStatus,
  Product,
  Review,
  SiteSettings,
} from '../../types/store';
import { AdminProductForm } from './AdminProductForm';
import { DEFAULT_SITE_SETTINGS } from '../../data/defaults';
import { compressImageToDataUrl } from '../../lib/imageUtils';
import { downloadOrderInvoiceHtml } from '../../lib/invoiceDownload';
import {
  deleteBannerFromCloud,
  deleteCategoryFromCloud,
  deleteCouponFromCloud,
  deleteProductFromCloud,
  isGoogleAdminConnected,
  pushAdminRamSync,
  saveBannerToCloud,
  saveCategoryToCloud,
  saveCouponToCloud,
  saveProductToCloud,
  saveSettingsToCloud,
} from '../../lib/cloudSync';
import { auth, db, signInWithGoogleSmart, signOutFirebase } from '../../lib/firebase';
import { EmailAuthProvider, linkWithCredential, updatePassword } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs, limit, query, serverTimestamp, updateDoc } from 'firebase/firestore';

type AdminTab =
  | 'overview'
  | 'products'
  | 'add_product'
  | 'categories'
  | 'orders'
  | 'customers'
  | 'inventory'
  | 'coupons'
  | 'reviews'
  | 'banners'
  | 'branding'
  | 'website'
  | 'shipping'
  | 'payments'
  | 'social'
  | 'newsletter'
  | 'reports'
  | 'security';

const TABS: Array<{ id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: BarChart3 },
  { id: 'products', label: 'Products', icon: Package },
  { id: 'add_product', label: 'Add/Edit Product', icon: Plus },
  { id: 'categories', label: 'Categories', icon: FolderTree },
  { id: 'orders', label: 'Orders', icon: ShoppingBag },
  { id: 'customers', label: 'Customers', icon: Users },
  { id: 'inventory', label: 'Inventory', icon: Layers },
  { id: 'coupons', label: 'Coupons', icon: Tag },
  { id: 'reviews', label: 'Reviews', icon: MessageSquare },
  { id: 'banners', label: 'Banners', icon: ImageIcon },
  { id: 'branding', label: 'Logo & Branding', icon: Palette },
  { id: 'website', label: 'Website Settings', icon: Globe },
  { id: 'shipping', label: 'Shipping & Steadfast', icon: Truck },
  { id: 'payments', label: 'Payment Settings', icon: CreditCard },
  { id: 'social', label: 'Social Media', icon: Share2 },
  { id: 'newsletter', label: 'Newsletter', icon: Mail },
  { id: 'reports', label: 'Reports & CSV', icon: Download },
  { id: 'security', label: 'Security & Backup', icon: Shield },
];

const VALID_ADMIN_TABS = new Set<AdminTab>(TABS.map((t) => t.id));
const ADMIN_SESSION_KEY = 'bostronir_admin_session';

function loadSavedAdminTab(): AdminTab {
  try {
    const raw =
      window.sessionStorage.getItem(ADMIN_SESSION_KEY) ||
      window.localStorage.getItem(ADMIN_SESSION_KEY);
    if (!raw) return 'overview';
    const parsed = JSON.parse(raw) as { tab?: string };
    if (parsed.tab && VALID_ADMIN_TABS.has(parsed.tab as AdminTab)) {
      return parsed.tab as AdminTab;
    }
  } catch {
    // ignore
  }
  return 'overview';
}

function saveAdminTabPreference(tab: AdminTab) {
  try {
    const raw =
      window.sessionStorage.getItem(ADMIN_SESSION_KEY) ||
      window.localStorage.getItem(ADMIN_SESSION_KEY);
    const prev = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
    const serialized = JSON.stringify({ ...prev, tab, stayInAdmin: true });
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, serialized);
    window.localStorage.setItem(ADMIN_SESSION_KEY, serialized);
  } catch {
    // ignore
  }
}

interface AdminDashboardProps {
  lang: Language;
  adminToken: string;
  adminEmail: string;
  catalogVersion: number;
  settings: SiteSettings;
  categories: Category[];
  banners: Banner[];
  products: Product[];
  onRefreshCatalog: () => Promise<void>;
  onTokenRefreshed?: (token: string, email: string) => void;
  onTokenExpired?: () => void;
  onLogout: () => void;
  onBackToStore: () => void;
}

export function AdminDashboard({
  lang,
  adminToken,
  adminEmail,
  catalogVersion,
  settings: initialSettings,
  categories: initialCategories,
  banners: initialBanners,
  products: initialProducts,
  onRefreshCatalog,
  onTokenRefreshed,
  onTokenExpired,
  onLogout,
  onBackToStore,
}: AdminDashboardProps) {
  const [activeTab, setActiveTabState] = useState<AdminTab>(loadSavedAdminTab);
  const setActiveTab = (tab: AdminTab) => {
    setActiveTabState(tab);
    saveAdminTabPreference(tab);
  };
  const [sidebarOpen, setSidebarOpen] = useState(false);

  const [settings, setSettings] = useState<SiteSettings>(initialSettings);
  const [categories, setCategories] = useState<Category[]>(initialCategories);
  const [banners, setBanners] = useState<Banner[]>(initialBanners);
  const [products, setProducts] = useState<Product[]>(initialProducts);
  const [coupons, setCoupons] = useState<Coupon[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [customers, setCustomers] = useState<CustomerProfile[]>([]);
  const [newsletter, setNewsletter] = useState<NewsletterSubscriber[]>([]);
  const [steadfastConfigured, setSteadfastConfigured] = useState(false);

  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [toast, setToast] = useState('');
  const [errorBanner, setErrorBanner] = useState('');

  // Runtime Steadfast override keys (kept in memory only, never saved to public Firestore)
  const [sfApiKey, setSfApiKey] = useState('');
  const [sfSecretKey, setSfSecretKey] = useState('');
  const [invoiceOrder, setInvoiceOrder] = useState<Order | null>(null);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  // Courier update form state for full-page order view
  const [courierTrackingInput, setCourierTrackingInput] = useState('');
  const [courierCidInput, setCourierCidInput] = useState('');
  const [courierStatusInput, setCourierStatusInput] = useState('');
  const [courierSaving, setCourierSaving] = useState(false);
  const [bookingOrderId, setBookingOrderId] = useState('');
  const [checkingOrderId, setCheckingOrderId] = useState('');
  const [statusUpdatingId, setStatusUpdatingId] = useState('');

  // Category Form State
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [catNameBn, setCatNameBn] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catSlug, setCatSlug] = useState('');
  const [catSortOrder, setCatSortOrder] = useState('');
  const [catDescBn, setCatDescBn] = useState('');
  const [catDescEn, setCatDescEn] = useState('');
  const [catActive, setCatActive] = useState(true);
  const [catImage, setCatImage] = useState('');
  const [catImageUrlInput, setCatImageUrlInput] = useState('');

  // Banner Form State
  const [banTitleBn, setBanTitleBn] = useState('');
  const [banTitleEn, setBanTitleEn] = useState('');
  const [banSubBn, setBanSubBn] = useState('');
  const [banSubEn, setBanSubEn] = useState('');
  const [banImage, setBanImage] = useState('');

  // Coupon Form State
  const [coupCode, setCoupCode] = useState('');
  const [coupType, setCoupType] = useState<'percent' | 'fixed'>('percent');
  const [coupValue, setCoupValue] = useState('');
  const [coupMin, setCoupMin] = useState('');

  // Security password change
  const [newPassword, setNewPassword] = useState('');

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(''), 2600);
  };

  const loadAdminDashboard = async (overrideToken?: string) => {
    const activeToken = overrideToken || adminToken;
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${activeToken}` },
      });
      if ((res.status === 401 || res.status === 403) && !overrideToken) {
        const currentUser = auth.currentUser;
        if (currentUser && currentUser.email?.toLowerCase() === 'sohel901190@gmail.com') {
          try {
            const idToken = await currentUser.getIdToken();
            const gRes = await fetch('/api/admin/google-session', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ idToken }),
            });
            const gData = (await gRes.json().catch(() => ({}))) as {
              token?: string;
              email?: string;
            };
            if (gRes.ok && gData.token) {
              onTokenRefreshed?.(gData.token, gData.email || currentUser.email || adminEmail);
              await loadAdminDashboard(gData.token);
              return;
            }
          } catch {
            // fall through to expiration handler
          }
        }
        onTokenExpired?.();
        return;
      }
      if (!res.ok) throw new Error('Session expired');
      const data = (await res.json()) as {
        settings: SiteSettings;
        categories: Category[];
        banners: Banner[];
        products: Product[];
        coupons: Coupon[];
        reviews: Review[];
        orders: Order[];
        customers: CustomerProfile[];
        newsletter: NewsletterSubscriber[];
        steadfastConfigured: boolean;
      };
      let mergedOrders = data.orders;
      if (isGoogleAdminConnected()) {
        try {
          const fsSnap = await getDocs(query(collection(db, 'orders'), limit(150)));
          const orderMap = new Map<string, Order>(mergedOrders.map((o) => [o.id, o]));
          for (const d of fsSnap.docs) {
            const raw = d.data() as Record<string, unknown>;
            const toIso = (val: unknown): string => {
              if (typeof val === 'string' && val) return val;
              if (val && typeof (val as { toDate?: () => Date }).toDate === 'function') {
                return (val as { toDate: () => Date }).toDate().toISOString();
              }
              return new Date().toISOString();
            };
            const fsOrder: Order = {
              ...(raw as unknown as Order),
              id: String(raw.id || d.id),
              createdAt: toIso(raw.createdAt),
              updatedAt: toIso(raw.updatedAt),
            };
            if (!orderMap.has(fsOrder.id)) {
              orderMap.set(fsOrder.id, fsOrder);
            }
          }
          mergedOrders = Array.from(orderMap.values()).sort((a, b) =>
            b.createdAt.localeCompare(a.createdAt)
          );
        } catch {
          // Ignore non-fatal Firestore merge errors
        }
      }

      const mergeCustomersWithOrders = (
        custList: CustomerProfile[],
        ordList: Order[]
      ): CustomerProfile[] => {
        const map = new Map<string, CustomerProfile>();
        for (const c of custList || []) {
          const key = String(c.phone || '').replace(/\D/g, '') || c.uid || c.email;
          if (!key) continue;
          map.set(key, {
            ...c,
            ordersCount: c.ordersCount || 0,
            totalSpent: c.totalSpent || 0,
          });
        }
        const sortedOrds = [...(ordList || [])].sort((a, b) =>
          String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
        );
        for (const o of sortedOrds) {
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
      };

      setSettings(data.settings);
      setCategories(data.categories);
      setBanners(data.banners);
      setProducts(data.products);
      setCoupons(data.coupons);
      setReviews(data.reviews);
      setOrders(mergedOrders);
      setCustomers(mergeCustomersWithOrders(data.customers, mergedOrders));
      setNewsletter(data.newsletter);
      setSteadfastConfigured(data.steadfastConfigured);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Failed to load admin data');
    }
  };

  useEffect(() => {
    loadAdminDashboard();
  }, [adminToken]);

  const syncAllToServerAndRefresh = async (partial: {
    settings?: SiteSettings;
    categories?: Category[];
    banners?: Banner[];
    products?: Product[];
    coupons?: Coupon[];
    reviews?: Review[];
  }) => {
    await pushAdminRamSync(adminToken, partial);
    await onRefreshCatalog();
  };

  // --- Handlers ---
  const handleSaveProduct = async (product: Product) => {
    const exists = products.some((p) => p.id === product.id);
    const nextProducts = exists
      ? products.map((p) => (p.id === product.id ? product : p))
      : [product, ...products];
    setProducts(nextProducts);
    await syncAllToServerAndRefresh({ products: nextProducts });
    await saveProductToCloud(product, catalogVersion + 1);
    setEditingProduct(null);
    setActiveTab('products');
    showToast(lang === 'bn' ? 'প্রোডাক্ট লাইভ সিঙ্ক হয়েছে!' : 'Product synced live!');
  };

  const handleDeleteProduct = async (id: string) => {
    const next = products.filter((p) => p.id !== id);
    setProducts(next);
    await syncAllToServerAndRefresh({ products: next });
    await deleteProductFromCloud(id, catalogVersion + 1);
    showToast('Product deleted');
  };

  const handleSaveSettings = async (nextSettings: SiteSettings) => {
    setSettings(nextSettings);
    await syncAllToServerAndRefresh({ settings: nextSettings });
    await saveSettingsToCloud(nextSettings, catalogVersion + 1);
    showToast(lang === 'bn' ? 'সেটিংস সেভ ও সিঙ্ক হয়েছে!' : 'Settings saved & synced!');
  };

  const handleEditCategory = (cat: Category) => {
    setEditingCategoryId(cat.id);
    setCatNameBn(cat.nameBn || '');
    setCatNameEn(cat.nameEn || '');
    setCatSlug(cat.slug || cat.id);
    setCatSortOrder(String(cat.sortOrder ?? 1));
    setCatDescBn(cat.descriptionBn || '');
    setCatDescEn(cat.descriptionEn || '');
    setCatActive(cat.active !== false);
    setCatImage(cat.image || '');
    setCatImageUrlInput(cat.image && !cat.image.startsWith('data:') ? cat.image : '');
  };

  const handleCancelEditCategory = () => {
    setEditingCategoryId(null);
    setCatNameBn('');
    setCatNameEn('');
    setCatSlug('');
    setCatSortOrder('');
    setCatDescBn('');
    setCatDescEn('');
    setCatActive(true);
    setCatImage('');
    setCatImageUrlInput('');
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameBn.trim() && !catNameEn.trim()) return;
    const isEditing = Boolean(editingCategoryId);
    const id = editingCategoryId || `cat-${Date.now()}`;
    const rawSlug = catSlug.trim() || catNameEn.trim() || id;
    const slug =
      rawSlug
        .toLowerCase()
        .replace(/[^a-z0-9-]+/g, '-')
        .replace(/(^-|-$)/g, '') || id.toLowerCase().replace(/[^a-z0-9-]+/g, '-');
    const resolvedImage = catImageUrlInput.trim() || catImage;
    const savedCat: Category = {
      id,
      nameBn: catNameBn.trim() || catNameEn.trim(),
      nameEn: catNameEn.trim() || catNameBn.trim(),
      slug,
      image: resolvedImage,
      descriptionBn: catDescBn.trim(),
      descriptionEn: catDescEn.trim(),
      sortOrder: Math.max(0, Number(catSortOrder || (isEditing ? 1 : categories.length + 1) || 0)),
      active: catActive,
    };
    const next = (
      isEditing
        ? categories.map((c) => (c.id === editingCategoryId ? savedCat : c))
        : [...categories, savedCat]
    )
      .slice()
      .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0));
    setCategories(next);
    handleCancelEditCategory();
    await syncAllToServerAndRefresh({ categories: next });
    if (isGoogleAdminConnected()) {
      try {
        const snap = await getDocs(collection(db, 'categories'));
        const existingIds = new Set(snap.docs.map((d) => d.id));
        for (const c of next) {
          if (c.id !== savedCat.id && !existingIds.has(c.id)) {
            await saveCategoryToCloud(c, catalogVersion + 1);
          }
        }
      } catch {
        // Non-fatal
      }
      await saveCategoryToCloud(savedCat, catalogVersion + 1);
    }
    showToast(isEditing ? 'Category updated' : 'Category added');
  };

  const handleDeleteCategory = async (id: string) => {
    const next = categories.filter((c) => c.id !== id);
    setCategories(next);
    if (editingCategoryId === id) {
      handleCancelEditCategory();
    }
    await syncAllToServerAndRefresh({ categories: next });
    await deleteCategoryFromCloud(id, catalogVersion + 1);
    showToast('Category deleted');
  };

  const handleAddBanner = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!banTitleBn.trim() && !banTitleEn.trim()) return;
    const newBan: Banner = {
      id: `banner-${Date.now()}`,
      titleBn: banTitleBn.trim() || banTitleEn.trim(),
      titleEn: banTitleEn.trim() || banTitleBn.trim(),
      subtitleBn: banSubBn.trim(),
      subtitleEn: banSubEn.trim(),
      ctaTextBn: 'কালেকশন দেখুন',
      ctaTextEn: 'Shop Now',
      ctaLink: '#catalog',
      image: banImage,
      sortOrder: banners.length + 1,
      active: true,
    };
    const next = [...banners, newBan];
    setBanners(next);
    setBanTitleBn('');
    setBanTitleEn('');
    setBanSubBn('');
    setBanSubEn('');
    setBanImage('');
    await syncAllToServerAndRefresh({ banners: next });
    await saveBannerToCloud(newBan, catalogVersion + 1);
    showToast('Banner published');
  };

  const handleDeleteBanner = async (id: string) => {
    const next = banners.filter((b) => b.id !== id);
    setBanners(next);
    await syncAllToServerAndRefresh({ banners: next });
    await deleteBannerFromCloud(id, catalogVersion + 1);
    showToast('Banner deleted');
  };

  const handleAddCoupon = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanCode = coupCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    const val = Number(coupValue);
    if (!cleanCode || Number.isNaN(val) || val <= 0) return;
    const newCoupon: Coupon = {
      id: cleanCode,
      code: cleanCode,
      discountType: coupType,
      discountValue: val,
      minOrder: Number(coupMin || 0),
      maxDiscount: 0,
      active: true,
    };
    const next = [...coupons.filter((c) => c.id !== cleanCode), newCoupon];
    setCoupons(next);
    setCoupCode('');
    setCoupValue('');
    setCoupMin('');
    await syncAllToServerAndRefresh({ coupons: next });
    await saveCouponToCloud(newCoupon);
    showToast('Coupon saved');
  };

  const handleDeleteCoupon = async (id: string) => {
    const next = coupons.filter((c) => c.id !== id);
    setCoupons(next);
    await syncAllToServerAndRefresh({ coupons: next });
    await deleteCouponFromCloud(id);
    showToast('Coupon removed');
  };

  const syncOrderLocally = (updated: Order) => {
    setOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
    setSelectedOrder((prev) => (prev && prev.id === updated.id ? updated : prev));
    setInvoiceOrder((prev) => (prev && prev.id === updated.id ? updated : prev));
  };

  const openOrderDetail = (ord: Order) => {
    setErrorBanner('');
    setSelectedOrder(ord);
    setCourierTrackingInput(ord.steadfastTrackingCode || '');
    setCourierCidInput(ord.steadfastConsignmentId || '');
    setCourierStatusInput(ord.steadfastStatus || '');
  };

  const handleOrderStatusChange = async (orderId: string, status: OrderStatus) => {
    setErrorBanner('');
    setStatusUpdatingId(orderId);
    try {
      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({ status }),
      });
      const data = (await res.json()) as { order?: Order; error?: string };
      if (!res.ok || !data.order) {
        setErrorBanner(data.error || 'Failed to update order status');
        return;
      }
      syncOrderLocally(data.order);
      if (auth.currentUser?.email?.toLowerCase() === 'sohel901190@gmail.com') {
        try {
          await updateDoc(doc(db, 'orders', orderId), { status, updatedAt: serverTimestamp() });
        } catch {
          // Guest orders reside on server RAM if not mirrored by a signed-in user
        }
      }
      showToast(lang === 'bn' ? 'অর্ডার স্ট্যাটাস আপডেট হয়েছে' : 'Order status updated');
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Status update failed');
    } finally {
      setStatusUpdatingId('');
    }
  };

  const handleUpdateCourier = async (
    orderId: string,
    markShipped = false
  ) => {
    setErrorBanner('');
    setCourierSaving(true);
    try {
      const payload: {
        trackingCode: string;
        consignmentId: string;
        courierStatus: string;
        status?: OrderStatus;
      } = {
        trackingCode: courierTrackingInput.trim(),
        consignmentId: courierCidInput.trim(),
        courierStatus: courierStatusInput.trim(),
      };
      if (markShipped) {
        payload.status = 'shipped';
      }

      const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/courier`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = (await res.json()) as { order?: Order; error?: string };
      if (!res.ok || !data.order) {
        setErrorBanner(data.error || 'Failed to update courier info');
        return;
      }
      syncOrderLocally(data.order);
      setCourierTrackingInput(data.order.steadfastTrackingCode || '');
      setCourierCidInput(data.order.steadfastConsignmentId || '');
      setCourierStatusInput(data.order.steadfastStatus || '');

      if (auth.currentUser?.email?.toLowerCase() === 'sohel901190@gmail.com') {
        try {
          await updateDoc(doc(db, 'orders', orderId), {
            steadfastTrackingCode: data.order.steadfastTrackingCode.slice(0, 64),
            steadfastConsignmentId: data.order.steadfastConsignmentId.slice(0, 64),
            steadfastStatus: data.order.steadfastStatus.slice(0, 64),
            status: data.order.status,
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Ignore if order is server-RAM only
        }
      }

      showToast(
        lang === 'bn' ? 'কুরিয়ার তথ্য আপডেট হয়েছে!' : 'Courier details updated!'
      );
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Courier update failed');
    } finally {
      setCourierSaving(false);
    }
  };

  const handleBookSteadfast = async (orderId: string) => {
    setErrorBanner('');
    setBookingOrderId(orderId);
    try {
      const res = await fetch('/api/admin/steadfast/book', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          orderId,
          apiKeyOverride: sfApiKey,
          secretKeyOverride: sfSecretKey,
        }),
      });
      const data = (await res.json()) as { order?: Order; error?: string };
      if (!res.ok || !data.order) {
        setErrorBanner(data.error || 'Steadfast booking failed');
        return;
      }
      syncOrderLocally(data.order);
      if (selectedOrder?.id === orderId) {
        setCourierTrackingInput(data.order.steadfastTrackingCode || '');
        setCourierCidInput(data.order.steadfastConsignmentId || '');
        setCourierStatusInput(data.order.steadfastStatus || '');
      }
      showToast(`Steadfast Booked! CID: ${data.order.steadfastConsignmentId}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Steadfast booking failed');
    } finally {
      setBookingOrderId('');
    }
  };

  const handleCheckSteadfastStatus = async (orderId: string) => {
    setErrorBanner('');
    setCheckingOrderId(orderId);
    try {
      const res = await fetch('/api/admin/steadfast/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${adminToken}`,
        },
        body: JSON.stringify({
          orderId,
          apiKeyOverride: sfApiKey,
          secretKeyOverride: sfSecretKey,
        }),
      });
      const data = (await res.json()) as { order?: Order; error?: string };
      if (!res.ok || !data.order) {
        setErrorBanner(data.error || 'Status check failed');
        return;
      }
      syncOrderLocally(data.order);
      if (selectedOrder?.id === orderId) {
        setCourierStatusInput(data.order.steadfastStatus || '');
      }
      showToast(`Steadfast Status: ${data.order.steadfastStatus}`);
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Status check failed');
    } finally {
      setCheckingOrderId('');
    }
  };

  const handleApproveReview = async (rev: Review, approved: boolean) => {
    const next = reviews.map((r) => (r.id === rev.id ? { ...r, approved } : r));
    setReviews(next);
    await syncAllToServerAndRefresh({ reviews: next });
    showToast(approved ? 'Review approved' : 'Review hidden');
  };

  const handleDeleteReview = async (id: string) => {
    const next = reviews.filter((r) => r.id !== id);
    setReviews(next);
    await syncAllToServerAndRefresh({ reviews: next });
    if (auth.currentUser?.email?.toLowerCase() === 'sohel901190@gmail.com') {
      try {
        await deleteDoc(doc(db, 'reviews', id));
      } catch {
        // ignore if server-only
      }
    }
    showToast('Review deleted');
  };

  const handleDownloadCsv = async (type: 'orders' | 'inventory') => {
    const res = await fetch(`/api/admin/reports/csv?type=${type}`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bostronir-${type}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBackup = async () => {
    const res = await fetch('/api/admin/backup/export', {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const json = await res.text();
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bostronir-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleImportBackup = async (file: File | undefined) => {
    if (!file) return;
    const text = await file.text();
    const parsed = JSON.parse(text);
    const res = await fetch('/api/admin/backup/import', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify(parsed),
    });
    if (res.ok) {
      await loadAdminDashboard();
      await onRefreshCatalog();
      showToast('Backup restored & synced live!');
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorBanner('');
    const res = await fetch('/api/admin/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ newPassword }),
    });
    if (!res.ok) {
      const errData = (await res.json().catch(() => ({}))) as { error?: string };
      setErrorBanner(errData.error || 'Failed to update admin password');
      return;
    }

    let firebaseLinked = false;
    let firebaseNotice = '';
    if (auth.currentUser) {
      try {
        const hasPasswordProvider = auth.currentUser.providerData.some(
          (p) => p.providerId === 'password'
        );
        if (hasPasswordProvider) {
          await updatePassword(auth.currentUser, newPassword);
        } else {
          const cred = EmailAuthProvider.credential(
            auth.currentUser.email || adminEmail,
            newPassword
          );
          await linkWithCredential(auth.currentUser, cred);
        }
        firebaseLinked = true;
      } catch (err: unknown) {
        const code = (err as { code?: string })?.code || '';
        if (code === 'auth/operation-not-allowed') {
          firebaseNotice =
            lang === 'bn'
              ? 'সার্ভার পাসওয়ার্ড সেভ হয়েছে। অন্য ডিভাইস থেকেও Email+Password লগইন চালু করতে Firebase Console > Authentication > Sign-in method থেকে Email/Password Enable করুন (অথবা Secrets-এ ADMIN_PASSCODE সেট করুন)।'
              : 'Server password updated. To use Email+Password on other devices, enable Email/Password in Firebase Console > Authentication > Sign-in method (or set ADMIN_PASSCODE in Secrets).';
        } else if (code === 'auth/requires-recent-login') {
          firebaseNotice =
            lang === 'bn'
              ? 'অন্য ডিভাইসে সিঙ্ক করতে অনুগ্রহ করে একবার Sign Out করে পুনরায় Google দিয়ে লগইন করে পাসওয়ার্ড সেট করুন।'
              : 'Please Sign Out and sign back in with Google once, then update password to link it across devices.';
        } else {
          firebaseNotice = err instanceof Error ? err.message : 'Firebase password link failed';
        }
      }
    }

    setNewPassword('');
    if (firebaseNotice) {
      setErrorBanner(firebaseNotice);
    }
    showToast(
      firebaseLinked
        ? lang === 'bn'
          ? 'পাসওয়ার্ড আপডেট ও সব ডিভাইসের জন্য সিঙ্ক হয়েছে!'
          : 'Password updated & synced for all devices!'
        : lang === 'bn'
          ? 'সার্ভার পাসওয়ার্ড আপডেট হয়েছে'
          : 'Admin password updated'
    );
  };

  const totalRevenue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + o.total, 0);
  const lowStockCount = products.filter((p) => p.stock <= 5).length;

  return (
    <div className="min-h-screen bg-[#F8FAFC] flex">
      {/* Slide-out 3-Line Menu Drawer (Mobile + Toggleable) */}
      {sidebarOpen && (
        <div
          className="fixed inset-0 z-40 bg-black/50 lg:hidden"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside
        className={`fixed lg:sticky top-0 left-0 z-50 h-screen w-64 bg-[#111827] text-slate-200 flex flex-col shrink-0 transition-transform duration-200 no-print ${
          sidebarOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="h-16 px-5 flex items-center justify-between border-b border-slate-800">
          <div>
            <p className="font-brand-display text-lg font-bold text-white">
              {settings.brandNameBn}
            </p>
            <p className="text-[11px] text-slate-400 truncate max-w-[160px]">{adminEmail}</p>
          </div>
          <button
            type="button"
            onClick={() => setSidebarOpen(false)}
            className="lg:hidden p-1.5 text-slate-400 hover:text-white"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="flex-1 overflow-y-auto py-3 px-3 space-y-0.5">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  if (tab.id !== 'add_product') setEditingProduct(null);
                  setSelectedOrder(null);
                  setActiveTab(tab.id);
                  setSidebarOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#B91C1C] text-white'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{tab.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-1.5">
          <button
            type="button"
            onClick={onBackToStore}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>View Live Storefront</span>
          </button>
          <button
            type="button"
            onClick={async () => {
              await signOutFirebase().catch(() => {});
              onLogout();
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-medium text-red-300 hover:bg-slate-800 rounded-lg cursor-pointer"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className={`flex-1 min-w-0 flex flex-col ${invoiceOrder ? 'no-print' : ''}`}>
        <header className="h-16 bg-white border-b border-slate-200 px-4 sm:px-6 flex items-center justify-between gap-4 sticky top-0 z-30 no-print">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open admin menu"
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:text-[#111827] rounded-lg cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <h1 className="text-base sm:text-lg font-bold text-[#111827]">
              {TABS.find((t) => t.id === activeTab)?.label}
            </h1>
          </div>

          <div className="flex items-center gap-2.5">
            {toast && (
              <span className="text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                {toast}
              </span>
            )}
            {auth.currentUser?.email?.toLowerCase() !== 'sohel901190@gmail.com' && (
              <button
                type="button"
                onClick={async () => {
                  try {
                    const user = await signInWithGoogleSmart('popup');
                    if (user && user.email?.toLowerCase() === 'sohel901190@gmail.com') {
                      await saveSettingsToCloud(settings, catalogVersion + 1);
                      for (const c of categories) await saveCategoryToCloud(c, catalogVersion + 1);
                      for (const b of banners) await saveBannerToCloud(b, catalogVersion + 1);
                      for (const p of products) await saveProductToCloud(p, catalogVersion + 1);
                      showToast('Google Cloud Sync connected & synced!');
                    } else if (user) {
                      setErrorBanner('Please sign in with sohel901190@gmail.com for Cloud Sync');
                    }
                  } catch (err) {
                    setErrorBanner(err instanceof Error ? err.message : 'Google sync failed');
                  }
                }}
                className="px-3 py-1.5 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg hover:bg-red-700 cursor-pointer"
              >
                Connect Google Cloud Sync
              </button>
            )}
            <button
              type="button"
              onClick={() => loadAdminDashboard()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync</span>
            </button>
            <button
              type="button"
              onClick={onBackToStore}
              aria-label="Close Admin Panel"
              title="Close Admin Panel"
              className="inline-flex items-center justify-center w-8 h-8 text-slate-600 hover:text-[#B91C1C] hover:bg-red-50 border border-slate-200 rounded-lg cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </header>

        <main className="p-4 sm:p-6 max-w-6xl w-full mx-auto space-y-6">
          {errorBanner && (
            <div className="bg-red-50 border border-red-200 text-[#B91C1C] text-xs font-medium rounded-xl p-3.5 flex items-center justify-between">
              <span>{errorBanner}</span>
              <button type="button" onClick={() => setErrorBanner('')} className="p-1">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* 1. OVERVIEW */}
          {activeTab === 'overview' && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Revenue</p>
                  <p className="text-2xl font-bold font-mono-nums text-[#111827] mt-1">
                    ৳{totalRevenue.toLocaleString()}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Total Orders</p>
                  <p className="text-2xl font-bold font-mono-nums text-[#111827] mt-1">
                    {orders.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Published Products</p>
                  <p className="text-2xl font-bold font-mono-nums text-[#111827] mt-1">
                    {products.length}
                  </p>
                </div>
                <div className="bg-white border border-slate-200 rounded-xl p-5">
                  <p className="text-xs text-slate-500">Low Stock Alerts (≤5)</p>
                  <p className="text-2xl font-bold font-mono-nums text-[#B91C1C] mt-1">
                    {lowStockCount}
                  </p>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-base font-bold text-[#111827]">
                    High-Traffic Ad Mode & Cross-Device Live Sync
                  </h2>
                  <p className="text-xs text-slate-500 mt-1">
                    Visitors read from Server RAM Cache & SSE (Catalog v{catalogVersion}). Firestore Cloud Sync:{' '}
                    {auth.currentUser?.email?.toLowerCase() === 'sohel901190@gmail.com'
                      ? 'Connected via Verified Google Admin'
                      : 'RAM Cache Active (Sign in with Google to enable permanent Firestore sync)'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('add_product')}
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg hover:bg-red-700 cursor-pointer"
                >
                  + Add New Product
                </button>
              </div>
            </div>
          )}

          {/* 2. PRODUCTS LIST */}
          {activeTab === 'products' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex items-center justify-between">
                <p className="text-sm font-bold text-[#111827]">
                  All Products ({products.length})
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingProduct(null);
                    setActiveTab('add_product');
                  }}
                  className="px-3.5 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  + Add Product
                </button>
              </div>

              {products.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  No products published yet. Click "+ Add Product" to enter your first item manually.
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Product</th>
                        <th className="py-3 px-4">Category</th>
                        <th className="py-3 px-4">Price</th>
                        <th className="py-3 px-4">Stock</th>
                        <th className="py-3 px-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {products.map((p) => (
                        <tr key={p.id}>
                          <td className="py-3 px-4 flex items-center gap-3">
                            {p.images[0] && (
                              <img
                                src={p.images[0]}
                                alt=""
                                className="w-10 h-10 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            )}
                            <div>
                              <p className="font-semibold text-[#111827]">{p.titleBn}</p>
                              <p className="text-xs text-slate-500">
                                {p.titleEn}
                                {p.sku ? ` · ${p.sku}` : ''}
                              </p>
                            </div>
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{p.categoryNameBn}</td>
                          <td className="py-3 px-4 font-mono-nums font-semibold">
                            ৳{p.price.toLocaleString()}
                          </td>
                          <td className="py-3 px-4 font-mono-nums">{p.stock}</td>
                          <td className="py-3 px-4 text-right space-x-2">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingProduct(p);
                                setActiveTab('add_product');
                              }}
                              className="p-1.5 text-slate-600 hover:text-[#111827] cursor-pointer"
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteProduct(p.id)}
                              className="p-1.5 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 3. ADD/EDIT PRODUCT */}
          {activeTab === 'add_product' && (
            <AdminProductForm
              key={editingProduct?.id || `new-product-${products.length}`}
              lang={lang}
              categories={categories}
              products={products}
              editingProduct={editingProduct}
              onSave={handleSaveProduct}
              onCancelEdit={() => {
                setEditingProduct(null);
                setActiveTab('products');
              }}
            />
          )}

          {/* 4. CATEGORIES */}
          {activeTab === 'categories' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleSaveCategory}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 h-fit"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-bold text-[#111827]">
                    {editingCategoryId ? 'Edit Category' : 'Add Category'}
                  </h2>
                  {editingCategoryId && (
                    <button
                      type="button"
                      onClick={handleCancelEditCategory}
                      className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                      <span>Cancel</span>
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3 p-3 bg-slate-50 border border-slate-200 rounded-xl">
                  {(catImageUrlInput || catImage) ? (
                    <img
                      src={catImageUrlInput || catImage}
                      alt=""
                      className="w-16 h-16 rounded-lg object-contain bg-white border border-slate-200 shrink-0"
                    />
                  ) : (
                    <div className="w-16 h-16 rounded-lg bg-slate-200 text-slate-500 text-[11px] flex items-center justify-center shrink-0">
                      No Image
                    </div>
                  )}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          const compressed = await compressImageToDataUrl(f, 600, 0.78);
                          setCatImage(compressed);
                          setCatImageUrlInput('');
                        }
                        e.target.value = '';
                      }}
                      className="w-full text-xs"
                    />
                    <input
                      type="text"
                      value={catImageUrlInput}
                      onChange={(e) => setCatImageUrlInput(e.target.value)}
                      placeholder={
                        catImage.startsWith('data:')
                          ? 'Uploaded photo ready (or paste new https:// URL)'
                          : 'https://... image URL (optional)'
                      }
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                    />
                    {(catImage || catImageUrlInput) && (
                      <button
                        type="button"
                        onClick={() => {
                          setCatImage('');
                          setCatImageUrlInput('');
                        }}
                        className="text-[11px] font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                      >
                        Remove Photo
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    required
                    value={catNameBn}
                    onChange={(e) => setCatNameBn(e.target.value)}
                    placeholder="Category Name (Bangla)"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={catNameEn}
                    onChange={(e) => setCatNameEn(e.target.value)}
                    placeholder="Category Name (English)"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={catSlug}
                    onChange={(e) => setCatSlug(e.target.value)}
                    placeholder="URL Slug (e.g. trouser)"
                    className="w-full px-3 py-2 text-sm font-mono-nums border border-slate-200 rounded-lg"
                  />
                  <input
                    type="number"
                    min="0"
                    value={catSortOrder}
                    onChange={(e) => setCatSortOrder(e.target.value)}
                    placeholder="Sort Order"
                    className="w-full px-3 py-2 text-sm font-mono-nums border border-slate-200 rounded-lg"
                  />
                </div>

                <input
                  type="text"
                  value={catDescBn}
                  onChange={(e) => setCatDescBn(e.target.value)}
                  placeholder="Description (Bangla, optional)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={catDescEn}
                  onChange={(e) => setCatDescEn(e.target.value)}
                  placeholder="Description (English, optional)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={catActive}
                    onChange={(e) => setCatActive(e.target.checked)}
                  />
                  <span>Show on Storefront (Active)</span>
                </label>

                <button
                  type="submit"
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  {editingCategoryId ? 'Save Changes' : 'Save Category'}
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                <h2 className="text-sm font-bold text-[#111827] mb-3">
                  Categories ({categories.length})
                </h2>
                {categories
                  .slice()
                  .sort((a, b) => Number(a.sortOrder || 0) - Number(b.sortOrder || 0))
                  .map((cat) => (
                    <div
                      key={cat.id}
                      className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-xl"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {cat.image ? (
                          <img
                            src={cat.image}
                            alt=""
                            className="w-12 h-12 rounded-lg object-contain bg-slate-50 border border-slate-100 shrink-0"
                          />
                        ) : (
                          <div className="w-12 h-12 rounded-lg bg-slate-100 shrink-0" />
                        )}
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-sm font-semibold text-[#111827]">{cat.nameBn}</p>
                            <span className="text-xs text-slate-500">({cat.nameEn})</span>
                            {cat.active === false && (
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-red-100 text-[#B91C1C] font-semibold">
                                Hidden
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] font-mono-nums text-slate-400">
                            Order: {cat.sortOrder} · /{cat.slug || cat.id}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleEditCategory(cat)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          <span>Edit</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCategory(cat.id)}
                          className="p-1.5 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                          aria-label="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ))}
              </div>
            </div>
          )}

          {/* 5. ORDERS & STEADFAST COURIER */}
          {activeTab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#111827]">
                  {lang === 'bn' ? `সকল অর্ডার (${orders.length})` : `Orders (${orders.length})`}
                </p>
                <span className="text-xs text-slate-500">
                  Steadfast API:{' '}
                  {steadfastConfigured || (sfApiKey && sfSecretKey)
                    ? 'Ready'
                    : 'Manual update available (or set keys in Shipping tab)'}
                </span>
              </div>

              {orders.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">
                  {lang === 'bn' ? 'এখনো কোনো অর্ডার আসেনি।' : 'No orders yet.'}
                </div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4 hover:bg-slate-50/60 transition-colors"
                    >
                      <div className="flex items-start gap-3.5 min-w-0">
                        {/* Ordered Item Thumbnail Preview */}
                        {ord.items[0]?.image && (
                          <div className="relative w-14 h-14 rounded-xl overflow-hidden border border-slate-200 bg-slate-100 shrink-0">
                            <img
                              src={ord.items[0].image}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                            {ord.items.length > 1 && (
                              <span className="absolute bottom-0.5 right-0.5 px-1.5 py-0.2 bg-[#111827]/85 text-white text-[10px] font-bold rounded font-mono-nums">
                                +{ord.items.length - 1}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              type="button"
                              onClick={() => openOrderDetail(ord)}
                              className="font-bold font-mono-nums text-[#111827] hover:text-[#B91C1C] underline-offset-2 hover:underline cursor-pointer"
                            >
                              {ord.id}
                            </button>
                            <span
                              className={`px-2 py-0.5 text-[10px] font-bold uppercase rounded-md ${
                                ord.status === 'delivered'
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : ord.status === 'cancelled'
                                    ? 'bg-red-50 text-[#B91C1C] border border-red-200'
                                    : ord.status === 'shipped'
                                      ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                      : 'bg-amber-50 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {ord.status}
                            </span>
                            <span className="text-xs text-slate-500">
                              {new Date(ord.createdAt).toLocaleString()}
                            </span>
                          </div>
                          <p className="text-sm font-medium text-slate-800 mt-0.5">
                            {ord.customerName} · <span className="font-mono-nums">{ord.phone}</span>
                          </p>
                          <p className="text-xs text-slate-500">
                            {[ord.address, ord.thana, ord.district].filter(Boolean).join(', ')} · {ord.paymentMethod.toUpperCase()}
                            {ord.trxId ? ` (${ord.trxId})` : ''} ·{' '}
                            {ord.items.reduce((s, i) => s + i.quantity, 0)} pcs
                          </p>
                          {(ord.steadfastConsignmentId || ord.steadfastTrackingCode || ord.steadfastStatus) && (
                            <p className="text-xs font-mono-nums text-emerald-700 mt-1">
                              {ord.steadfastConsignmentId ? `CID: ${ord.steadfastConsignmentId} · ` : ''}
                              {ord.steadfastTrackingCode ? `Tracking: ${ord.steadfastTrackingCode} · ` : ''}
                              {ord.steadfastStatus ? `Courier: ${ord.steadfastStatus}` : ''}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        <span className="font-bold font-mono-nums text-sm mr-1">
                          ৳{ord.total.toLocaleString()}
                        </span>

                        <button
                          type="button"
                          onClick={() => openOrderDetail(ord)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-bold text-white bg-[#B91C1C] hover:bg-red-700 rounded-lg cursor-pointer"
                        >
                          <Eye className="w-3.5 h-3.5" />
                          <span>{lang === 'bn' ? 'ওপেন' : 'Open'}</span>
                        </button>

                        <select
                          value={ord.status}
                          disabled={statusUpdatingId === ord.id}
                          onChange={(e) =>
                            handleOrderStatusChange(ord.id, e.target.value as OrderStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white cursor-pointer"
                        >
                          {['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map(
                            (st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            )
                          )}
                        </select>

                        <button
                          type="button"
                          disabled={statusUpdatingId === ord.id}
                          onClick={() => openOrderDetail(ord)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold text-white bg-[#111827] hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <span>{lang === 'bn' ? 'স্ট্যাটাস আপডেট' : 'Update Status'}</span>
                        </button>

                        {!ord.steadfastConsignmentId ? (
                          <button
                            type="button"
                            disabled={bookingOrderId === ord.id}
                            onClick={() => handleBookSteadfast(ord.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#111827] rounded-lg disabled:opacity-50 cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>{bookingOrderId === ord.id ? '...' : 'Book Steadfast'}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={checkingOrderId === ord.id}
                            onClick={() => handleCheckSteadfastStatus(ord.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>{checkingOrderId === ord.id ? '...' : 'Steadfast Status'}</span>
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={() => setInvoiceOrder(ord)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                        >
                          <Printer className="w-3.5 h-3.5" />
                          <span>Invoice</span>
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 6. CUSTOMERS */}
          {activeTab === 'customers' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200">
                <p className="text-sm font-bold text-[#111827]">Customers ({customers.length})</p>
              </div>
              {customers.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">No customers recorded yet.</div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-slate-50 text-xs text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-3 px-4">Name</th>
                        <th className="py-3 px-4">Phone</th>
                        <th className="py-3 px-4">District / Thana</th>
                        <th className="py-3 px-4">Address</th>
                        <th className="py-3 px-4">Orders</th>
                        <th className="py-3 px-4">Total Spent</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customers.map((c, idx) => (
                        <tr key={idx}>
                          <td className="py-3 px-4 font-semibold">
                            <div>{c.name}</div>
                            {c.email && <div className="text-xs font-normal text-slate-500">{c.email}</div>}
                          </td>
                          <td className="py-3 px-4 font-mono-nums">{c.phone}</td>
                          <td className="py-3 px-4">
                            {[c.district, c.thana].filter(Boolean).join(', ')}
                          </td>
                          <td className="py-3 px-4 text-xs text-slate-600">{c.address}</td>
                          <td className="py-3 px-4 font-mono-nums">{c.ordersCount || 0}</td>
                          <td className="py-3 px-4 font-mono-nums font-semibold">
                            ৳{Number(c.totalSpent || 0).toLocaleString()}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          {/* 7. INVENTORY */}
          {activeTab === 'inventory' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#111827]">Inventory Stock Control</h2>
              {products.length === 0 ? (
                <p className="text-sm text-slate-500">No products in inventory.</p>
              ) : (
                products.map((p) => (
                  <div
                    key={p.id}
                    className="flex items-center justify-between gap-4 p-3 border border-slate-200 rounded-xl"
                  >
                    <div>
                      <p className="text-sm font-semibold text-[#111827]">{p.titleBn}</p>
                      <p className="text-xs text-slate-500 font-mono-nums">SKU: {p.sku || p.id}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        min="0"
                        value={p.stock}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value || 0));
                          setProducts((prev) =>
                            prev.map((item) => (item.id === p.id ? { ...item, stock: val } : item))
                          );
                        }}
                        className="w-24 px-2.5 py-1.5 text-sm border border-slate-200 rounded-lg font-mono-nums"
                      />
                      <button
                        type="button"
                        onClick={() => handleSaveProduct(p)}
                        className="px-3 py-1.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                      >
                        Save
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 8. COUPONS */}
          {activeTab === 'coupons' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleAddCoupon}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 h-fit"
              >
                <h2 className="text-sm font-bold text-[#111827]">Create Coupon</h2>
                <input
                  type="text"
                  required
                  value={coupCode}
                  onChange={(e) => setCoupCode(e.target.value.toUpperCase())}
                  placeholder="Code (e.g. BOSTRO10)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg uppercase font-mono-nums"
                />
                <div className="grid grid-cols-2 gap-2">
                  <select
                    value={coupType}
                    onChange={(e) => setCoupType(e.target.value as 'percent' | 'fixed')}
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="percent">Percent (%)</option>
                    <option value="fixed">Fixed (৳)</option>
                  </select>
                  <input
                    type="number"
                    required
                    min="1"
                    value={coupValue}
                    onChange={(e) => setCoupValue(e.target.value)}
                    placeholder="Value"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <input
                  type="number"
                  min="0"
                  value={coupMin}
                  onChange={(e) => setCoupMin(e.target.value)}
                  placeholder="Min Order (৳)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  Save Coupon
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                <h2 className="text-sm font-bold text-[#111827]">Active Coupons ({coupons.length})</h2>
                {coupons.length === 0 ? (
                  <p className="text-sm text-slate-500">No coupons created yet.</p>
                ) : (
                  coupons.map((c) => (
                    <div
                      key={c.id}
                      className="flex items-center justify-between p-3 border border-slate-200 rounded-xl"
                    >
                      <div>
                        <p className="font-bold font-mono-nums text-[#111827]">{c.code}</p>
                        <p className="text-xs text-slate-500">
                          {c.discountType === 'percent' ? `${c.discountValue}%` : `৳${c.discountValue}`} off · Min ৳{c.minOrder}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleDeleteCoupon(c.id)}
                        className="p-1.5 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* 9. REVIEWS */}
          {activeTab === 'reviews' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <h2 className="text-sm font-bold text-[#111827]">Customer Reviews ({reviews.length})</h2>
              {reviews.length === 0 ? (
                <p className="text-sm text-slate-500">No reviews submitted yet.</p>
              ) : (
                reviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="flex flex-wrap items-center justify-between gap-3 p-3.5 border border-slate-200 rounded-xl"
                  >
                    <div>
                      <p className="text-sm font-bold text-[#111827]">
                        {rev.customerName} ({rev.rating}★)
                      </p>
                      <p className="text-xs text-slate-600 mt-0.5">{rev.comment}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleApproveReview(rev, !rev.approved)}
                        className={`px-3 py-1.5 text-xs font-semibold rounded-lg cursor-pointer ${
                          rev.approved
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                            : 'bg-[#111827] text-white'
                        }`}
                      >
                        {rev.approved ? 'Approved' : 'Approve'}
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(rev.id)}
                        className="p-1.5 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          )}

          {/* 10. BANNERS */}
          {activeTab === 'banners' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              <form
                onSubmit={handleAddBanner}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 h-fit"
              >
                <h2 className="text-sm font-bold text-[#111827]">Add Hero Banner</h2>
                <input
                  type="text"
                  required
                  value={banTitleBn}
                  onChange={(e) => setBanTitleBn(e.target.value)}
                  placeholder="Headline (Bangla)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={banTitleEn}
                  onChange={(e) => setBanTitleEn(e.target.value)}
                  placeholder="Headline (English)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={banSubBn}
                  onChange={(e) => setBanSubBn(e.target.value)}
                  placeholder="Subtitle (Bangla)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="text"
                  value={banSubEn}
                  onChange={(e) => setBanSubEn(e.target.value)}
                  placeholder="Subtitle (English)"
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setBanImage(await compressImageToDataUrl(f, 1200, 0.8));
                  }}
                  className="w-full text-xs"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  Publish Banner
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                <h2 className="text-sm font-bold text-[#111827]">Active Banners ({banners.length})</h2>
                {banners.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-3 p-3 border border-slate-200 rounded-xl"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {b.image && (
                        <img src={b.image} alt="" className="w-16 h-10 rounded-lg object-cover shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#111827] truncate">{b.titleBn}</p>
                        <p className="text-xs text-slate-500 truncate">{b.titleEn}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteBanner(b.id)}
                      className="p-1.5 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 11. LOGO & BRANDING */}
          {activeTab === 'branding' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="text-base font-bold text-[#111827]">Logo & Brand Identity</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Brand Name (BN)</label>
                  <input
                    type="text"
                    value={settings.brandNameBn}
                    onChange={(e) => setSettings({ ...settings, brandNameBn: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Brand Name (EN)</label>
                  <input
                    type="text"
                    value={settings.brandNameEn}
                    onChange={(e) => setSettings({ ...settings, brandNameEn: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tagline (BN)</label>
                  <input
                    type="text"
                    value={settings.taglineBn}
                    onChange={(e) => setSettings({ ...settings, taglineBn: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Tagline (EN)</label>
                  <input
                    type="text"
                    value={settings.taglineEn}
                    onChange={(e) => setSettings({ ...settings, taglineEn: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Primary Color</label>
                  <input
                    type="color"
                    value={settings.primaryColor}
                    onChange={(e) => setSettings({ ...settings, primaryColor: e.target.value })}
                    className="w-full h-10 border border-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Accent Color</label>
                  <input
                    type="color"
                    value={settings.accentColor}
                    onChange={(e) => setSettings({ ...settings, accentColor: e.target.value })}
                    className="w-full h-10 border border-slate-200 rounded-lg cursor-pointer"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Upload Custom Logo (Optional)</label>
                <div className="flex items-center gap-3">
                  <input
                    type="file"
                    accept="image/*"
                    onChange={async (e) => {
                      const f = e.target.files?.[0];
                      if (f) setSettings({ ...settings, logoDataUrl: await compressImageToDataUrl(f, 400, 0.85) });
                    }}
                    className="text-xs"
                  />
                  {settings.logoDataUrl && (
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, logoDataUrl: '' })}
                      className="text-xs text-[#B91C1C] font-semibold"
                    >
                      Remove Logo
                    </button>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveSettings(settings)}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                Save & Sync Branding
              </button>
            </div>
          )}

          {/* 12. WEBSITE SETTINGS */}
          {activeTab === 'website' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="text-base font-bold text-[#111827]">Website & Announcement Settings</h2>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Announcement Bar (BN)</label>
                <input
                  type="text"
                  value={settings.announcementBn}
                  onChange={(e) => setSettings({ ...settings, announcementBn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Announcement Bar (EN)</label>
                <input
                  type="text"
                  value={settings.announcementEn}
                  onChange={(e) => setSettings({ ...settings, announcementEn: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Default Storefront Language</label>
                <select
                  value={settings.defaultLang}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultLang: e.target.value as Language })
                  }
                  className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                >
                  <option value="bn">Bangla (বাংলা)</option>
                  <option value="en">English</option>
                </select>
              </div>
              <label className="flex items-center gap-2 text-sm font-medium text-[#111827]">
                <input
                  type="checkbox"
                  checked={settings.highTrafficMode}
                  onChange={(e) =>
                    setSettings({ ...settings, highTrafficMode: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#111827]"
                />
                <span>High-Traffic Ad Mode (RAM Cache + SSE Live Sync)</span>
              </label>
              <button
                type="button"
                onClick={() => handleSaveSettings(settings)}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                Save Website Settings
              </button>
            </div>
          )}

          {/* 13. SHIPPING & STEADFAST */}
          {activeTab === 'shipping' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-5 max-w-2xl">
              <h2 className="text-base font-bold text-[#111827]">Delivery Charges & Steadfast Courier</h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Dhaka Charge (৳)</label>
                  <input
                    type="number"
                    value={settings.deliveryDhaka}
                    onChange={(e) =>
                      setSettings({ ...settings, deliveryDhaka: Number(e.target.value || 0) })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Outside Dhaka (৳)</label>
                  <input
                    type="number"
                    value={settings.deliveryOutside}
                    onChange={(e) =>
                      setSettings({ ...settings, deliveryOutside: Number(e.target.value || 0) })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Free Delivery (৳+)</label>
                  <input
                    type="number"
                    value={settings.freeDeliveryThreshold}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        freeDeliveryThreshold: Number(e.target.value || 0),
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <h3 className="text-sm font-bold text-[#111827]">Steadfast Courier & Cloudflare Relay</h3>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Cloudflare Worker Relay URL (Optional HTTPS)
                  </label>
                  <input
                    type="url"
                    value={settings.steadfastRelayUrl}
                    onChange={(e) => setSettings({ ...settings, steadfastRelayUrl: e.target.value })}
                    placeholder="https://your-relay.workers.dev"
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Session Api-Key (if not in Secrets)
                    </label>
                    <input
                      type="password"
                      value={sfApiKey}
                      onChange={(e) => setSfApiKey(e.target.value)}
                      placeholder="Steadfast Api-Key"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      Session Secret-Key (if not in Secrets)
                    </label>
                    <input
                      type="password"
                      value={sfSecretKey}
                      onChange={(e) => setSfSecretKey(e.target.value)}
                      placeholder="Steadfast Secret-Key"
                      className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                    />
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSaveSettings(settings)}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                Save Shipping Settings
              </button>
            </div>
          )}

          {/* 14. PAYMENT SETTINGS */}
          {activeTab === 'payments' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="text-base font-bold text-[#111827]">Mobile Banking & Bank Account</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">bKash Number</label>
                  <input
                    type="text"
                    value={settings.bkashNumber}
                    onChange={(e) => setSettings({ ...settings, bkashNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">bKash Type</label>
                  <input
                    type="text"
                    value={settings.bkashType}
                    onChange={(e) => setSettings({ ...settings, bkashType: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Nagad Number</label>
                  <input
                    type="text"
                    value={settings.nagadNumber}
                    onChange={(e) => setSettings({ ...settings, nagadNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Rocket Number</label>
                  <input
                    type="text"
                    value={settings.rocketNumber}
                    onChange={(e) => setSettings({ ...settings, rocketNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
              </div>

              <div className="pt-4 border-t border-slate-200 space-y-3">
                <label className="flex items-center gap-2 text-sm font-bold text-[#111827]">
                  <input
                    type="checkbox"
                    checked={settings.bankEnabled}
                    onChange={(e) => setSettings({ ...settings, bankEnabled: e.target.checked })}
                    className="w-4 h-4 accent-[#111827]"
                  />
                  <span>Enable Bank Transfer Option</span>
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    value={settings.bankName}
                    onChange={(e) => setSettings({ ...settings, bankName: e.target.value })}
                    placeholder="Bank Name"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={settings.bankAccountName}
                    onChange={(e) => setSettings({ ...settings, bankAccountName: e.target.value })}
                    placeholder="Account Holder Name"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                  <input
                    type="text"
                    value={settings.bankAccountNumber}
                    onChange={(e) => setSettings({ ...settings, bankAccountNumber: e.target.value })}
                    placeholder="Account Number"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                  <input
                    type="text"
                    value={settings.bankBranch}
                    onChange={(e) => setSettings({ ...settings, bankBranch: e.target.value })}
                    placeholder="Branch & Routing"
                    className="px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>

              <button
                type="button"
                onClick={() => handleSaveSettings(settings)}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                Save Payment Settings
              </button>
            </div>
          )}

          {/* 15. SOCIAL MEDIA */}
          {activeTab === 'social' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-2xl">
              <h2 className="text-base font-bold text-[#111827]">WhatsApp & Social Media Links</h2>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">WhatsApp Number</label>
                  <input
                    type="text"
                    value={settings.whatsappNumber}
                    onChange={(e) => setSettings({ ...settings, whatsappNumber: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Facebook Page URL</label>
                  <input
                    type="url"
                    value={settings.facebookUrl}
                    onChange={(e) => setSettings({ ...settings, facebookUrl: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">YouTube Channel URL</label>
                  <input
                    type="url"
                    value={settings.youtubeUrl}
                    onChange={(e) => setSettings({ ...settings, youtubeUrl: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">TikTok Page URL</label>
                  <input
                    type="url"
                    value={settings.tiktokUrl}
                    onChange={(e) => setSettings({ ...settings, tiktokUrl: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Instagram URL</label>
                  <input
                    type="url"
                    value={settings.instagramUrl}
                    onChange={(e) => setSettings({ ...settings, instagramUrl: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg"
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={() => handleSaveSettings(settings)}
                className="px-5 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                Save Social Links
              </button>
            </div>
          )}

          {/* 16. NEWSLETTER */}
          {activeTab === 'newsletter' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3">
              <h2 className="text-base font-bold text-[#111827]">
                Newsletter Subscribers ({newsletter.length})
              </h2>
              {newsletter.length === 0 ? (
                <p className="text-sm text-slate-500">No subscribers yet.</p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {newsletter.map((n) => (
                    <div key={n.id} className="py-2.5 flex justify-between text-sm">
                      <span className="font-medium text-[#111827]">{n.email}</span>
                      <span className="text-xs text-slate-500">
                        {new Date(n.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 17. REPORTS & CSV */}
          {activeTab === 'reports' && (
            <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4 max-w-xl">
              <h2 className="text-base font-bold text-[#111827]">Export Reports & CSV</h2>
              <p className="text-xs text-slate-500">
                Download spreadsheet-ready UTF-8 CSV reports for accounting and inventory audits.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => handleDownloadCsv('orders')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Orders CSV</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownloadCsv('inventory')}
                  className="inline-flex items-center gap-2 px-4 py-2.5 text-xs font-semibold border border-slate-200 text-[#111827] rounded-lg hover:bg-slate-50 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Download Inventory CSV</span>
                </button>
              </div>
            </div>
          )}

          {/* 18. SECURITY & BACKUP */}
          {activeTab === 'security' && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <form
                onSubmit={handleChangePassword}
                className="bg-white border border-slate-200 rounded-2xl p-6 space-y-3"
              >
                <h2 className="text-base font-bold text-[#111827]">
                  {lang === 'bn' ? 'অ্যাডমিন পাসওয়ার্ড সেট / পরিবর্তন' : 'Update Admin Passcode'}
                </h2>
                <p className="text-xs text-slate-500">
                  Authorized Email: <span className="font-mono-nums font-semibold text-[#111827]">{adminEmail}</span>
                </p>
                <p className="text-xs text-slate-500 leading-relaxed">
                  {auth.currentUser?.providerData.some((p) => p.providerId === 'password')
                    ? lang === 'bn'
                      ? 'আপনার Email + Password লগইন সব ডিভাইসের জন্য Cloud-এ যুক্ত আছে।'
                      : 'Email + Password login is linked in Firebase Cloud for all devices.'
                    : lang === 'bn'
                      ? 'যেকোনো ডিভাইস থেকে শুধু Email ও Password দিয়ে লগইন করতে Google দিয়ে লগইন অবস্থায় এখানে পাসওয়ার্ড সেট করুন (Firebase Console-এ Email/Password চালু থাকতে হবে অথবা Secrets-এ ADMIN_PASSCODE দিন)।'
                      : 'Set a password while signed in with Google to enable Email + Password login across devices (requires Email/Password enabled in Firebase Console, or ADMIN_PASSCODE in Secrets).'}
                </p>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="New Passcode (min 6 chars)"
                  className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
                />
                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  {lang === 'bn' ? 'পাসওয়ার্ড আপডেট করুন' : 'Update Passcode'}
                </button>
              </form>

              <div className="bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
                <h2 className="text-base font-bold text-[#111827]">Full Store Backup & Restore</h2>
                <div className="flex flex-wrap gap-3">
                  <button
                    type="button"
                    onClick={handleExportBackup}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>Export JSON Backup</span>
                  </button>
                  <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>Restore JSON Backup</span>
                    <input
                      type="file"
                      accept="application/json"
                      onChange={(e) => handleImportBackup(e.target.files?.[0])}
                      className="hidden"
                    />
                  </label>
                </div>
                <div className="pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={async () => {
                      await saveSettingsToCloud(settings, catalogVersion + 1);
                      for (const c of categories) await saveCategoryToCloud(c, catalogVersion + 1);
                      for (const b of banners) await saveBannerToCloud(b, catalogVersion + 1);
                      for (const p of products) await saveProductToCloud(p, catalogVersion + 1);
                      showToast('Full Firestore Cloud Sync complete!');
                    }}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg cursor-pointer"
                  >
                    <Check className="w-4 h-4" />
                    <span>Push All Data to Firestore Cloud</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>

      {/* Dedicated Full-Page Order Detail Overlay View */}
      {selectedOrder && (
        <div
          className={`fixed inset-0 z-40 bg-[#F8FAFC] overflow-y-auto ${
            invoiceOrder ? 'no-print' : ''
          }`}
        >
          <header className="sticky top-0 z-30 h-16 bg-white border-b border-slate-200 px-4 sm:px-8 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              <button
                type="button"
                onClick={() => setSelectedOrder(null)}
                className="inline-flex items-center gap-2 px-3 py-1.5 text-xs sm:text-sm font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer shrink-0"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>{lang === 'bn' ? 'সব অর্ডারে ফিরে যান' : 'Back to Orders'}</span>
              </button>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 className="text-base sm:text-lg font-bold font-mono-nums text-[#111827] truncate">
                    #{selectedOrder.id}
                  </h2>
                  <span className="px-2 py-0.5 text-[11px] font-bold uppercase rounded bg-[#111827] text-white">
                    {selectedOrder.status}
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 truncate">
                  {new Date(selectedOrder.createdAt).toLocaleString()}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {toast && (
                <span className="hidden sm:inline-block text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-lg">
                  {toast}
                </span>
              )}
              <button
                type="button"
                onClick={() => downloadOrderInvoiceHtml(selectedOrder, settings, lang)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-red-700 rounded-lg cursor-pointer"
              >
                <Download className="w-4 h-4" />
                <span>{lang === 'bn' ? 'ইনভয়েস ডাউনলোড' : 'Download Invoice'}</span>
              </button>
              <button
                type="button"
                onClick={() => setInvoiceOrder(selectedOrder)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111827] hover:bg-slate-800 rounded-lg cursor-pointer"
              >
                <Printer className="w-4 h-4" />
                <span>{lang === 'bn' ? 'ইনভয়েস প্রিন্ট' : 'Print Invoice'}</span>
              </button>
            </div>
          </header>

          <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 space-y-6">
            {errorBanner && (
              <div className="bg-red-50 border border-red-200 text-[#B91C1C] text-xs font-medium rounded-xl p-3.5 flex items-center justify-between">
                <span>{errorBanner}</span>
                <button type="button" onClick={() => setErrorBanner('')} className="p-1 cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Ordered Products Showcase with All Images, Colors & Sizes */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                <h3 className="text-base font-bold text-[#111827]">
                  {lang === 'bn'
                    ? `অর্ডারকৃত পণ্য ও ছবি (${selectedOrder.items.length}টি আইটেম · মোট ${selectedOrder.items.reduce((s, i) => s + i.quantity, 0)} পিস)`
                    : `Ordered Products & Photos (${selectedOrder.items.length} items)`}
                </h3>
                <span className="text-lg font-bold font-mono-nums text-[#111827]">
                  ৳{selectedOrder.total.toLocaleString()}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {selectedOrder.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="flex gap-4 p-3.5 rounded-xl border border-slate-200 bg-slate-50/70"
                  >
                    <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-xl overflow-hidden border border-slate-200 bg-white shrink-0">
                      {item.image ? (
                        <img
                          src={item.image}
                          alt={item.titleBn}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                          No Photo
                        </div>
                      )}
                    </div>

                    <div className="flex-1 min-w-0 flex flex-col justify-between">
                      <div>
                        <p className="text-sm font-bold text-[#111827] leading-snug">
                          {item.titleBn}
                        </p>
                        <p className="text-xs text-slate-500 truncate">{item.titleEn}</p>

                        <div className="flex flex-wrap items-center gap-1.5 mt-2">
                          <span className="px-2 py-0.5 text-xs font-semibold bg-white border border-slate-200 text-[#111827] rounded-md">
                            {lang === 'bn' ? 'কালার:' : 'Color:'} {item.color || 'Standard'}
                          </span>
                          <span className="px-2 py-0.5 text-xs font-bold bg-[#111827] text-white rounded-md">
                            {lang === 'bn' ? 'সাইজ:' : 'Size:'} {item.size || 'Free'}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2 mt-2 border-t border-slate-200 text-xs">
                        <span className="font-mono-nums text-slate-600">
                          ৳{item.price.toLocaleString()} × {item.quantity}
                        </span>
                        <span className="text-sm font-bold font-mono-nums text-[#B91C1C]">
                          ৳{(item.price * item.quantity).toLocaleString()}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
              {/* Left: Order Status & Courier Updates */}
              <div className="lg:col-span-7 space-y-6">
                {/* 1-Click Order Status Buttons */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 shadow-sm">
                  <h3 className="text-sm font-bold text-[#111827]">
                    {lang === 'bn' ? 'অর্ডার স্ট্যাটাস আপডেট করুন' : 'Update Order Status'}
                  </h3>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {(['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'] as OrderStatus[]).map(
                      (st) => {
                        const active = selectedOrder.status === st;
                        return (
                          <button
                            key={st}
                            type="button"
                            disabled={statusUpdatingId === selectedOrder.id}
                            onClick={() => handleOrderStatusChange(selectedOrder.id, st)}
                            className={`py-2.5 px-3 text-xs font-bold uppercase rounded-xl border transition-colors cursor-pointer disabled:opacity-50 ${
                              active
                                ? st === 'cancelled'
                                  ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                                  : 'bg-[#111827] text-white border-[#111827]'
                                : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                            }`}
                          >
                            {st}
                          </button>
                        );
                      }
                    )}
                  </div>
                </div>

                {/* Courier & Steadfast Panel */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2">
                      <Truck className="w-4 h-4 text-[#B91C1C]" />
                      <h3 className="text-sm font-bold text-[#111827]">
                        {lang === 'bn' ? 'কুরিয়ার ও Steadfast আপডেট' : 'Courier & Steadfast Update'}
                      </h3>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {!selectedOrder.steadfastConsignmentId ? (
                        <button
                          type="button"
                          disabled={bookingOrderId === selectedOrder.id}
                          onClick={() => handleBookSteadfast(selectedOrder.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-[#111827] hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
                        >
                          <Truck className="w-3.5 h-3.5" />
                          <span>
                            {bookingOrderId === selectedOrder.id ? '...' : 'Auto Book Steadfast'}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={checkingOrderId === selectedOrder.id}
                          onClick={() => handleCheckSteadfastStatus(selectedOrder.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>
                            {checkingOrderId === selectedOrder.id ? '...' : 'Refresh Steadfast Status'}
                          </span>
                        </button>
                      )}
                      {!(steadfastConfigured || (sfApiKey && sfSecretKey)) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedOrder(null);
                            setActiveTab('shipping');
                          }}
                          className="text-xs font-semibold text-[#B91C1C] hover:underline cursor-pointer"
                        >
                          {lang === 'bn' ? 'API সেট করুন' : 'Configure API'}
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Manual Courier Update Fields */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        {lang === 'bn' ? 'ট্র্যাকিং কোড (Tracking Code)' : 'Tracking Code'}
                      </label>
                      <input
                        type="text"
                        value={courierTrackingInput}
                        onChange={(e) => setCourierTrackingInput(e.target.value)}
                        placeholder="e.g. SF-123456"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-slate-600 mb-1">
                        {lang === 'bn' ? 'কনসাইনমেন্ট আইডি (Consignment ID)' : 'Consignment ID'}
                      </label>
                      <input
                        type="text"
                        value={courierCidInput}
                        onChange={(e) => setCourierCidInput(e.target.value)}
                        placeholder="e.g. 9876543"
                        className="w-full px-3 py-2 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
                      />
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {lang === 'bn' ? 'কুরিয়ার ডেলিভারি স্ট্যাটাস' : 'Courier Delivery Status'}
                    </label>
                    <div className="flex flex-col sm:flex-row gap-2">
                      <select
                        value={courierStatusInput}
                        onChange={(e) => setCourierStatusInput(e.target.value)}
                        className="px-3 py-2 text-sm border border-slate-200 rounded-lg bg-white"
                      >
                        <option value="">
                          {lang === 'bn' ? '-- স্ট্যাটাস বেছে নিন --' : '-- Select Status --'}
                        </option>
                        <option value="in_review">in_review (প্রসেসিং)</option>
                        <option value="pending">pending (পেন্ডিং)</option>
                        <option value="in_transit">in_transit (পথে আছে)</option>
                        <option value="hold">hold (হোল্ড)</option>
                        <option value="delivered">delivered (ডেলিভার্ড)</option>
                        <option value="partial_delivered">partial_delivered</option>
                        <option value="cancelled">cancelled (ক্যানসেল)</option>
                      </select>
                      <input
                        type="text"
                        value={courierStatusInput}
                        onChange={(e) => setCourierStatusInput(e.target.value)}
                        placeholder={
                          lang === 'bn' ? 'অথবা কাস্টম কুরিয়ার নোট লিখুন...' : 'Or enter custom courier status...'
                        }
                        className="flex-1 px-3 py-2 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-2.5 pt-1">
                    <button
                      type="button"
                      disabled={courierSaving}
                      onClick={() => handleUpdateCourier(selectedOrder.id, false)}
                      className="px-4 py-2 text-xs font-bold text-white bg-[#111827] hover:bg-slate-800 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {courierSaving
                        ? '...'
                        : lang === 'bn'
                          ? 'কুরিয়ার তথ্য সেভ করুন'
                          : 'Save Courier Update'}
                    </button>
                    <button
                      type="button"
                      disabled={courierSaving}
                      onClick={() => handleUpdateCourier(selectedOrder.id, true)}
                      className="px-4 py-2 text-xs font-bold text-white bg-emerald-700 hover:bg-emerald-800 rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {courierSaving
                        ? '...'
                        : lang === 'bn'
                          ? 'সেভ ও Shipped মার্ক করুন'
                          : 'Save & Mark Shipped'}
                    </button>
                  </div>
                </div>
              </div>

              {/* Right: Customer, Delivery & Payment Summary */}
              <div className="lg:col-span-5 space-y-6">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4 shadow-sm">
                  <h3 className="text-sm font-bold text-[#111827] border-b border-slate-100 pb-2.5">
                    {lang === 'bn' ? 'কাস্টমার ও ডেলিভারি তথ্য' : 'Customer & Delivery Details'}
                  </h3>

                  <div className="space-y-2 text-sm">
                    <div>
                      <p className="text-xs text-slate-500">{lang === 'bn' ? 'নাম' : 'Name'}</p>
                      <p className="font-bold text-[#111827]">{selectedOrder.customerName}</p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">{lang === 'bn' ? 'মোবাইল' : 'Phone'}</p>
                      <a
                        href={`tel:${selectedOrder.phone}`}
                        className="inline-flex items-center gap-1.5 font-mono-nums font-bold text-[#B91C1C] hover:underline"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{selectedOrder.phone}</span>
                      </a>
                    </div>
                    {selectedOrder.email && (
                      <div>
                        <p className="text-xs text-slate-500">Email</p>
                        <p className="text-slate-700">{selectedOrder.email}</p>
                      </div>
                    )}
                    <div>
                      <p className="text-xs text-slate-500">
                        {lang === 'bn' ? 'জেলা, থানা ও ঠিকানা' : 'District, Thana & Address'}
                      </p>
                      <p className="text-slate-800 font-medium">
                        {selectedOrder.district}
                        {selectedOrder.thana ? ` · ${selectedOrder.thana}` : ''}
                      </p>
                      <p className="text-slate-600 text-xs mt-0.5">{selectedOrder.address}</p>
                    </div>
                    {selectedOrder.note && (
                      <div className="bg-amber-50 border border-amber-200 rounded-lg p-2.5 text-xs text-amber-900">
                        <span className="font-bold">Note:</span> {selectedOrder.note}
                      </div>
                    )}
                  </div>

                  <div className="border-t border-slate-200 pt-3 space-y-1.5 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-500">{lang === 'bn' ? 'পেমেন্ট মাধ্যম' : 'Payment'}</span>
                      <span className="font-bold uppercase text-[#111827]">
                        {selectedOrder.paymentMethod}
                      </span>
                    </div>
                    {selectedOrder.trxId && (
                      <div className="flex justify-between">
                        <span className="text-slate-500">TrxID</span>
                        <span className="font-mono-nums font-semibold">{selectedOrder.trxId}</span>
                      </div>
                    )}
                    <div className="flex justify-between">
                      <span className="text-slate-500">Subtotal</span>
                      <span className="font-mono-nums">৳{selectedOrder.subtotal.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">Delivery Fee</span>
                      <span className="font-mono-nums">৳{selectedOrder.deliveryFee.toLocaleString()}</span>
                    </div>
                    {selectedOrder.discount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>Discount {selectedOrder.couponCode ? `(${selectedOrder.couponCode})` : ''}</span>
                        <span className="font-mono-nums">-৳{selectedOrder.discount.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-[#111827]">
                      <span>{lang === 'bn' ? 'সর্বমোট' : 'Total'}</span>
                      <span className="font-mono-nums">৳{selectedOrder.total.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Printable Invoice Modal from Orders Tab or Order Detail View */}
      {invoiceOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white w-full max-w-2xl rounded-2xl p-6 space-y-4 my-auto">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-bold text-[#111827]">Invoice #{invoiceOrder.id}</h3>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => downloadOrderInvoiceHtml(invoiceOrder, settings, lang)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] hover:bg-red-700 rounded-lg cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'ইনভয়েস ডাউনলোড' : 'Download Invoice'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{lang === 'bn' ? 'প্রিন্ট করুন' : 'Print'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceOrder(null)}
                  className="p-1.5 text-slate-500 hover:text-[#111827] cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="border border-slate-200 rounded-xl p-6 space-y-4 text-sm">
              <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                <div className="flex items-center gap-3">
                  <img
                    src={settings.logoDataUrl || DEFAULT_SITE_SETTINGS.logoDataUrl}
                    alt={settings.brandNameEn}
                    referrerPolicy="no-referrer"
                    className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                  />
                  <div>
                    <p className="font-brand-display text-2xl font-bold text-[#111827]">
                      {settings.brandNameBn} ({settings.brandNameEn})
                    </p>
                    <p className="text-xs text-slate-500">WhatsApp: {settings.whatsappNumber}</p>
                  </div>
                </div>
                <div className="text-right shrink-0">
                  <p className="text-[11px] uppercase tracking-wider text-slate-400">INVOICE</p>
                  <p className="font-mono-nums text-base font-bold text-[#111827]">#{invoiceOrder.id}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(invoiceOrder.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <p className="text-slate-500 font-semibold mb-0.5">Customer</p>
                  <p className="text-sm font-bold text-[#111827]">{invoiceOrder.customerName}</p>
                  <p className="text-slate-600 font-mono-nums">{invoiceOrder.phone}</p>
                  <p className="text-slate-600">
                    {[invoiceOrder.address, invoiceOrder.thana, invoiceOrder.district].filter(Boolean).join(', ')}
                  </p>
                </div>
                <div className="sm:text-right">
                  <p className="text-slate-500 font-semibold mb-0.5">Payment & Courier</p>
                  <p className="font-bold uppercase text-[#111827]">{invoiceOrder.paymentMethod}</p>
                  {invoiceOrder.trxId && (
                    <p className="font-mono-nums text-slate-600">TrxID: {invoiceOrder.trxId}</p>
                  )}
                  {invoiceOrder.steadfastTrackingCode && (
                    <p className="font-mono-nums text-slate-600">
                      Tracking: {invoiceOrder.steadfastTrackingCode}
                    </p>
                  )}
                </div>
              </div>

              <table className="w-full text-xs border-t border-b border-slate-200">
                <thead>
                  <tr className="text-left text-slate-500 border-b border-slate-200">
                    <th className="py-2">Product</th>
                    <th className="py-2">Color & Size</th>
                    <th className="py-2 text-right">Qty</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {invoiceOrder.items.map((it, i) => (
                    <tr key={i} className="border-b border-slate-100 last:border-b-0">
                      <td className="py-2 font-medium text-[#111827]">
                        <div className="flex items-center gap-2">
                          {it.image && (
                            <img
                              src={it.image}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-8 h-8 rounded object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <span>{it.titleBn}</span>
                        </div>
                      </td>
                      <td className="py-2 text-slate-600">
                        {it.color} · {it.size}
                      </td>
                      <td className="py-2 text-right font-mono-nums">{it.quantity}</td>
                      <td className="py-2 text-right font-mono-nums font-semibold">
                        ৳{(it.price * it.quantity).toLocaleString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>

              <div className="flex flex-col items-end space-y-1 text-xs">
                <div className="flex justify-between w-52">
                  <span className="text-slate-500">Subtotal</span>
                  <span className="font-mono-nums">৳{invoiceOrder.subtotal.toLocaleString()}</span>
                </div>
                <div className="flex justify-between w-52">
                  <span className="text-slate-500">Delivery Fee</span>
                  <span className="font-mono-nums">৳{invoiceOrder.deliveryFee.toLocaleString()}</span>
                </div>
                {invoiceOrder.discount > 0 && (
                  <div className="flex justify-between w-52 text-emerald-700">
                    <span>Discount</span>
                    <span className="font-mono-nums">-৳{invoiceOrder.discount.toLocaleString()}</span>
                  </div>
                )}
                <div className="flex justify-between w-52 pt-2 border-t border-slate-200 text-sm font-bold text-[#111827]">
                  <span>Total ({invoiceOrder.paymentMethod.toUpperCase()})</span>
                  <span className="font-mono-nums">৳{invoiceOrder.total.toLocaleString()}</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
