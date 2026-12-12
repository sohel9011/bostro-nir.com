import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  BarChart3,
  Check,
  CreditCard,
  Download,
  Edit3,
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
import { compressImageToDataUrl } from '../../lib/imageUtils';
import {
  deleteBannerFromCloud,
  deleteCategoryFromCloud,
  deleteCouponFromCloud,
  deleteProductFromCloud,
  pushAdminRamSync,
  saveBannerToCloud,
  saveCategoryToCloud,
  saveCouponToCloud,
  saveProductToCloud,
  saveSettingsToCloud,
} from '../../lib/cloudSync';
import { auth, db, handleFirestoreError, OperationType, signInWithGoogleSmart, signOutFirebase } from '../../lib/firebase';
import { deleteDoc, doc, serverTimestamp, setDoc } from 'firebase/firestore';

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
  onLogout,
  onBackToStore,
}: AdminDashboardProps) {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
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

  // Category Form State
  const [catNameBn, setCatNameBn] = useState('');
  const [catNameEn, setCatNameEn] = useState('');
  const [catImage, setCatImage] = useState('');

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

  const loadAdminDashboard = async () => {
    try {
      const res = await fetch('/api/admin/dashboard', {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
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
      setSettings(data.settings);
      setCategories(data.categories);
      setBanners(data.banners);
      setProducts(data.products);
      setCoupons(data.coupons);
      setReviews(data.reviews);
      setOrders(data.orders);
      setCustomers(data.customers);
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

  const handleAddCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!catNameBn.trim() && !catNameEn.trim()) return;
    const id = `cat-${Date.now()}`;
    const slug =
      (catNameEn || id)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || id;
    const newCat: Category = {
      id,
      nameBn: catNameBn.trim() || catNameEn.trim(),
      nameEn: catNameEn.trim() || catNameBn.trim(),
      slug,
      image: catImage,
      descriptionBn: '',
      descriptionEn: '',
      sortOrder: categories.length + 1,
      active: true,
    };
    const next = [...categories, newCat];
    setCategories(next);
    setCatNameBn('');
    setCatNameEn('');
    setCatImage('');
    await syncAllToServerAndRefresh({ categories: next });
    await saveCategoryToCloud(newCat, catalogVersion + 1);
    showToast('Category added');
  };

  const handleDeleteCategory = async (id: string) => {
    const next = categories.filter((c) => c.id !== id);
    setCategories(next);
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

  const handleOrderStatusChange = async (orderId: string, status: OrderStatus) => {
    const res = await fetch(`/api/admin/orders/${encodeURIComponent(orderId)}/status`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ status }),
    });
    const data = (await res.json()) as { order?: Order };
    if (res.ok && data.order) {
      setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
      if (auth.currentUser?.email?.toLowerCase() === 'sohel901190@gmail.com') {
        try {
          await setDoc(
            doc(db, 'orders', orderId),
            { status, updatedAt: serverTimestamp() },
            { merge: true }
          );
        } catch (err) {
          handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
        }
      }
      showToast('Order status updated');
    }
  };

  const handleBookSteadfast = async (orderId: string) => {
    setErrorBanner('');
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
    setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
    showToast(`Steadfast Booked! CID: ${data.order.steadfastConsignmentId}`);
  };

  const handleCheckSteadfastStatus = async (orderId: string) => {
    setErrorBanner('');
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
    setOrders((prev) => prev.map((o) => (o.id === orderId ? data.order! : o)));
    showToast(`Steadfast Status: ${data.order.steadfastStatus}`);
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
    const res = await fetch('/api/admin/change-password', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${adminToken}`,
      },
      body: JSON.stringify({ newPassword }),
    });
    if (res.ok) {
      setNewPassword('');
      showToast('Admin password updated');
    }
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
      <div className="flex-1 min-w-0 flex flex-col">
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
              onClick={loadAdminDashboard}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync</span>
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
                onSubmit={handleAddCategory}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 h-fit"
              >
                <h2 className="text-sm font-bold text-[#111827]">Add Category</h2>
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
                <input
                  type="file"
                  accept="image/*"
                  onChange={async (e) => {
                    const f = e.target.files?.[0];
                    if (f) setCatImage(await compressImageToDataUrl(f, 600, 0.78));
                  }}
                  className="w-full text-xs"
                />
                <button
                  type="submit"
                  className="w-full py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  Save Category
                </button>
              </form>

              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                <h2 className="text-sm font-bold text-[#111827] mb-3">
                  Active Categories ({categories.length})
                </h2>
                {categories.map((cat) => (
                  <div
                    key={cat.id}
                    className="flex items-center justify-between p-3 border border-slate-200 rounded-xl"
                  >
                    <div className="flex items-center gap-3">
                      {cat.image && (
                        <img src={cat.image} alt="" className="w-10 h-10 rounded-lg object-cover" />
                      )}
                      <div>
                        <p className="text-sm font-semibold text-[#111827]">{cat.nameBn}</p>
                        <p className="text-xs text-slate-500">{cat.nameEn}</p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDeleteCategory(cat.id)}
                      className="p-1.5 text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* 5. ORDERS & STEADFAST COURIER */}
          {activeTab === 'orders' && (
            <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
              <div className="p-4 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-bold text-[#111827]">Orders ({orders.length})</p>
                <span className="text-xs text-slate-500">
                  Steadfast API: {steadfastConfigured || (sfApiKey && sfSecretKey) ? 'Ready' : 'Configure keys in Shipping tab'}
                </span>
              </div>

              {orders.length === 0 ? (
                <div className="p-10 text-center text-sm text-slate-500">No orders yet.</div>
              ) : (
                <div className="divide-y divide-slate-100">
                  {orders.map((ord) => (
                    <div key={ord.id} className="p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold font-mono-nums text-[#111827]">{ord.id}</span>
                          <span className="text-xs text-slate-500">
                            {new Date(ord.createdAt).toLocaleString()}
                          </span>
                        </div>
                        <p className="text-sm font-medium text-slate-800 mt-0.5">
                          {ord.customerName} · <span className="font-mono-nums">{ord.phone}</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {ord.address}, {ord.district} · {ord.paymentMethod.toUpperCase()}
                          {ord.trxId ? ` (${ord.trxId})` : ''}
                        </p>
                        {ord.steadfastConsignmentId && (
                          <p className="text-xs font-mono-nums text-emerald-700 mt-1">
                            Steadfast CID: {ord.steadfastConsignmentId} · Tracking: {ord.steadfastTrackingCode} · Status: {ord.steadfastStatus}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-bold font-mono-nums text-sm mr-2">
                          ৳{ord.total.toLocaleString()}
                        </span>

                        <select
                          value={ord.status}
                          onChange={(e) =>
                            handleOrderStatusChange(ord.id, e.target.value as OrderStatus)
                          }
                          className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
                        >
                          {['pending', 'confirmed', 'processing', 'shipped', 'delivered', 'cancelled'].map(
                            (st) => (
                              <option key={st} value={st}>
                                {st}
                              </option>
                            )
                          )}
                        </select>

                        {!ord.steadfastConsignmentId ? (
                          <button
                            type="button"
                            onClick={() => handleBookSteadfast(ord.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                          >
                            <Truck className="w-3.5 h-3.5" />
                            <span>Book Steadfast</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleCheckSteadfastStatus(ord.id)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
                          >
                            <RefreshCw className="w-3.5 h-3.5" />
                            <span>Steadfast Status</span>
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
                        <th className="py-3 px-4">District</th>
                        <th className="py-3 px-4">Address</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {customers.map((c, idx) => (
                        <tr key={idx}>
                          <td className="py-3 px-4 font-semibold">{c.name}</td>
                          <td className="py-3 px-4 font-mono-nums">{c.phone}</td>
                          <td className="py-3 px-4">{c.district}</td>
                          <td className="py-3 px-4 text-xs text-slate-600">{c.address}</td>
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
                <h2 className="text-base font-bold text-[#111827]">Update Admin Passcode</h2>
                <p className="text-xs text-slate-500">
                  Authorized Email: {adminEmail}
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
                  Update Passcode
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

      {/* Printable Invoice Modal from Orders Tab */}
      {invoiceOrder && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white w-full max-w-xl rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between no-print">
              <h3 className="text-base font-bold text-[#111827]">Invoice #{invoiceOrder.id}</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print</span>
                </button>
                <button
                  type="button"
                  onClick={() => setInvoiceOrder(null)}
                  className="p-1.5 text-slate-500"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="border border-slate-200 rounded-xl p-5 space-y-3 text-sm">
              <div className="flex justify-between">
                <div>
                  <p className="font-brand-display text-xl font-bold">{settings.brandNameBn}</p>
                  <p className="text-xs text-slate-500">{settings.whatsappNumber}</p>
                </div>
                <div className="text-right">
                  <p className="font-mono-nums font-bold">{invoiceOrder.id}</p>
                  <p className="text-xs text-slate-500">
                    {new Date(invoiceOrder.createdAt).toLocaleDateString()}
                  </p>
                </div>
              </div>
              <div className="border-t border-slate-200 pt-2">
                <p className="font-semibold">{invoiceOrder.customerName}</p>
                <p className="text-xs text-slate-600">
                  {invoiceOrder.phone} · {invoiceOrder.address}, {invoiceOrder.district}
                </p>
              </div>
              <div className="border-t border-slate-200 pt-2 space-y-1">
                {invoiceOrder.items.map((it, i) => (
                  <div key={i} className="flex justify-between text-xs">
                    <span>
                      {it.titleBn} ({it.color} · {it.size}) × {it.quantity}
                    </span>
                    <span className="font-mono-nums">৳{(it.price * it.quantity).toLocaleString()}</span>
                  </div>
                ))}
              </div>
              <div className="border-t border-slate-200 pt-2 flex justify-between font-bold">
                <span>Total ({invoiceOrder.paymentMethod.toUpperCase()})</span>
                <span className="font-mono-nums">৳{invoiceOrder.total.toLocaleString()}</span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
