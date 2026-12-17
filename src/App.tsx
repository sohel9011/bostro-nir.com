import { useCallback, useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import type {
  Banner,
  CartItem,
  Category,
  Language,
  Product,
  ProductSection,
  Review,
  SiteSettings,
} from './types/store';
import { DEFAULT_BANNERS, DEFAULT_CATEGORIES, DEFAULT_SITE_SETTINGS } from './data/defaults';
import { SECTION_LABELS, t } from './data/i18n';
import { auth, checkGoogleRedirectResult, testConnection } from './lib/firebase';
import { checkAndHydrateFromFirestore, fetchServerCatalog } from './lib/cloudSync';
import { StoreHeader } from './components/StoreHeader';
import { HeroAndCategories } from './components/HeroAndCategories';
import { ProductCard } from './components/ProductCard';
import { ProductCarousel } from './components/ProductCarousel';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutModal } from './components/CheckoutModal';
import { TrackOrderView } from './components/TrackOrderView';
import { CustomerAccountView } from './components/CustomerAccountView';
import { CompareModal } from './components/CompareModal';
import { StoreFooter } from './components/StoreFooter';
import { FloatingActions } from './components/FloatingActions';
import { AdminLogin } from './components/admin/AdminLogin';
import { AdminDashboard } from './components/admin/AdminDashboard';

const SECTION_ORDER: ProductSection[] = [
  'new_arrivals',
  'best_sellers',
  'special',
  'featured',
  'trending',
  'discount_deals',
  'you_may_like',
];

const ADMIN_SESSION_KEY = 'bostronir_admin_session';

interface PersistedAdminSession {
  token: string;
  email: string;
  tab: string;
  stayInAdmin: boolean;
  loggedOut: boolean;
}

function loadAdminSession(): PersistedAdminSession | null {
  try {
    const raw =
      window.sessionStorage.getItem(ADMIN_SESSION_KEY) ||
      window.localStorage.getItem(ADMIN_SESSION_KEY);
    return raw ? (JSON.parse(raw) as PersistedAdminSession) : null;
  } catch {
    return null;
  }
}

function saveAdminSession(patch: Partial<PersistedAdminSession>) {
  try {
    const prev = loadAdminSession() || {
      token: '',
      email: '',
      tab: 'overview',
      stayInAdmin: false,
      loggedOut: false,
    };
    const next: PersistedAdminSession = { ...prev, ...patch };
    const serialized = JSON.stringify(next);
    window.sessionStorage.setItem(ADMIN_SESSION_KEY, serialized);
    window.localStorage.setItem(ADMIN_SESSION_KEY, serialized);
  } catch {
    // ignore storage limits
  }
}

function safeSetStorage(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // ignore storage quota errors
  }
}

function getRouteFromHash(): string {
  const raw = window.location.hash.replace(/^#/, '').trim();
  const lower = raw.toLowerCase();
  if (
    lower === 'track' ||
    lower === 'account' ||
    lower === 'admin' ||
    lower === 'cart' ||
    lower === 'checkout' ||
    lower === 'compare'
  ) {
    return lower;
  }
  if (lower.startsWith('product/') && raw.length > 8) {
    return `product/${raw.slice(8)}`;
  }
  return '';
}

function getInitialRoute(): string {
  const hashRoute = getRouteFromHash();
  if (hashRoute) return hashRoute;
  const saved = loadAdminSession();
  if (saved?.stayInAdmin && !saved.loggedOut) {
    try {
      if (window.location.hash !== '#admin') {
        window.history.replaceState(null, '', '#admin');
      }
    } catch {
      window.location.hash = '#admin';
    }
    return 'admin';
  }
  return '';
}

export default function App() {
  const [route, setRoute] = useState<string>(getInitialRoute);
  const [lang, setLang] = useState<Language>(() => {
    try {
      const saved = localStorage.getItem('bostronir_lang');
      return saved === 'en' || saved === 'bn' ? saved : 'bn';
    } catch {
      return 'bn';
    }
  });

  // Catalog state (loaded from Express RAM Cache + SSE + Firestore 1-doc hydration)
  const [catalogVersion, setCatalogVersion] = useState(1);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [banners, setBanners] = useState<Banner[]>(DEFAULT_BANNERS);
  const [products, setProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Storefront filters
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Tracking prefill after order completion
  const [trackPrefill, setTrackPrefill] = useState<{ orderId: string; phone: string }>({
    orderId: '',
    phone: '',
  });

  // Customer Shopping State (localStorage)
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const raw = localStorage.getItem('bostronir_cart');
      return raw ? (JSON.parse(raw) as CartItem[]) : [];
    } catch {
      return [];
    }
  });
  const [wishlist, setWishlist] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('bostronir_wishlist');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });
  const [compareIds, setCompareIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('bostronir_compare');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  // Firebase Auth & Admin Session Token
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(() => {
    const saved = loadAdminSession();
    return saved && !saved.loggedOut && saved.token ? saved.token : null;
  });
  const [adminEmail, setAdminEmail] = useState<string>(() => {
    const saved = loadAdminSession();
    return saved && !saved.loggedOut ? saved.email || '' : '';
  });

  const navigate = useCallback((nextRoute: string) => {
    if (nextRoute === 'admin') {
      saveAdminSession({ stayInAdmin: true });
    } else {
      saveAdminSession({ stayInAdmin: false });
    }
    window.location.hash = nextRoute ? `#${nextRoute}` : '';
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: nextRoute === 'checkout' ? 'auto' : 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => {
      const next = getRouteFromHash();
      if (next === 'admin') {
        saveAdminSession({ stayInAdmin: true });
      } else {
        saveAdminSession({ stayInAdmin: false });
      }
      setRoute(next);
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Persist customer preferences safely without throwing QuotaExceededError on mobile
  useEffect(() => {
    try {
      localStorage.setItem('bostronir_cart', JSON.stringify(cart));
    } catch {
      try {
        const compact = cart.map((item) => ({
          ...item,
          image: item.image && item.image.startsWith('data:') ? '' : item.image,
        }));
        localStorage.setItem('bostronir_cart', JSON.stringify(compact));
      } catch {
        // ignore if storage is completely full
      }
    }
  }, [cart]);

  useEffect(() => {
    safeSetStorage('bostronir_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    safeSetStorage('bostronir_compare', JSON.stringify(compareIds));
  }, [compareIds]);

  useEffect(() => {
    safeSetStorage('bostronir_lang', lang);
  }, [lang]);

  // Apply catalog payload to state
  const applyCatalogPayload = useCallback(
    (payload: {
      version: number;
      settings: SiteSettings;
      categories: Category[];
      banners: Banner[];
      products: Product[];
      reviews: Review[];
    }) => {
      setCatalogVersion(payload.version);
      setSettings(payload.settings);
      setCategories(payload.categories);
      setBanners(payload.banners);
      setProducts(payload.products);
      setReviews(payload.reviews);
    },
    []
  );

  const refreshFromServer = useCallback(async () => {
    try {
      const data = await fetchServerCatalog();
      applyCatalogPayload(data);
    } catch {
      // keep existing catalog on transient error
    }
  }, [applyCatalogPayload]);

  // Initial load: testConnection + RAM Cache + 1-doc Firestore hydration + SSE live stream
  useEffect(() => {
    let mounted = true;
    testConnection();

    (async () => {
      try {
        const ramData = await fetchServerCatalog();
        if (mounted) applyCatalogPayload(ramData);
        const hydrated = await checkAndHydrateFromFirestore(ramData);
        if (mounted && hydrated.version !== ramData.version) {
          applyCatalogPayload(hydrated);
        }
      } catch {
        // fallback to defaults already in state
      } finally {
        if (mounted) setLoadingCatalog(false);
      }
    })();

    const es = new EventSource('/api/stream');
    es.addEventListener('catalog_updated', () => {
      refreshFromServer();
    });

    let lastFocusCheck = Date.now();
    const onVisibilityChange = async () => {
      if (document.visibilityState !== 'visible') return;
      if (Date.now() - lastFocusCheck < 25000) return;
      lastFocusCheck = Date.now();
      try {
        const ramData = await fetchServerCatalog();
        const hydrated = await checkAndHydrateFromFirestore(ramData);
        if (mounted) applyCatalogPayload(hydrated);
      } catch {
        // ignore transient errors
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      mounted = false;
      es.close();
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [applyCatalogPayload, refreshFromServer]);

  // Firebase Auth listener + Mobile Google Redirect handler + Auto Admin Restore
  useEffect(() => {
    const exchangeGoogleUser = async (user: User) => {
      if (user.email?.toLowerCase() !== 'sohel901190@gmail.com') return;
      try {
        const idToken = await user.getIdToken();
        const res = await fetch('/api/admin/google-session', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken }),
        });
        const data = (await res.json()) as { token?: string; email?: string };
        if (res.ok && data.token) {
          const email = data.email || user.email || '';
          setAdminToken(data.token);
          setAdminEmail(email);
          saveAdminSession({ token: data.token, email, loggedOut: false });
        }
      } catch {
        // ignore transient exchange failures
      }
    };

    checkGoogleRedirectResult().then((redirectedUser) => {
      if (redirectedUser) {
        exchangeGoogleUser(redirectedUser);
      }
    });

    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
      if (u && u.email?.toLowerCase() === 'sohel901190@gmail.com') {
        const saved = loadAdminSession();
        const inAdmin = getRouteFromHash() === 'admin' || saved?.stayInAdmin;
        if (inAdmin && !saved?.loggedOut && !saved?.token) {
          exchangeGoogleUser(u);
        }
      }
    });
    return unsub;
  }, []);

  // Cart & Wishlist & Compare Handlers
  const handleAddMultipleToCart = (newItems: CartItem[], openCheckoutAfter = false) => {
    setCart((prev) => {
      const next = [...prev];
      for (const incoming of newItems) {
        const idx = next.findIndex((i) => i.key === incoming.key);
        if (idx >= 0) {
          next[idx] = {
            ...next[idx],
            quantity: Math.min(incoming.stock || 99, next[idx].quantity + incoming.quantity),
          };
        } else {
          next.push(incoming);
        }
      }
      return next;
    });
    navigate(openCheckoutAfter ? 'checkout' : 'cart');
  };

  const [catalogViewMode, setCatalogViewMode] = useState<'slider' | 'grid'>('grid');

  const handleQuickAdd = (product: Product, imageIdx = 0) => {
    const namedColor = product.colors[imageIdx];
    const color =
      namedColor && namedColor.trim() && namedColor.trim().toLowerCase() !== 'standard'
        ? namedColor.trim()
        : product.images.length > 1 &&
            (!product.colors[0] || product.colors[0].toLowerCase() === 'standard')
          ? lang === 'bn'
            ? `কালার ${imageIdx + 1}`
            : `Color ${imageIdx + 1}`
          : product.colors[0] || 'Standard';
    const size = product.sizes[0] || 'Free Size';
    const image = product.images[imageIdx] || product.images[0] || '';
    handleAddMultipleToCart(
      [
        {
          key: `${product.id}__${imageIdx}__${color}__${size}`,
          productId: product.id,
          titleBn: product.titleBn,
          titleEn: product.titleEn,
          image,
          price: product.price,
          color,
          size,
          quantity: 1,
          stock: product.stock,
        },
      ],
      false
    );
  };

  const handleUpdateCartQty = (key: string, delta: number) => {
    setCart((prev) =>
      prev
        .map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + delta } : item
        )
        .filter((item) => item.quantity > 0)
    );
  };

  const handleRemoveCartItem = (key: string) => {
    setCart((prev) => prev.filter((item) => item.key !== key));
  };

  const toggleWishlist = (id: string) => {
    setWishlist((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const toggleCompare = (id: string) => {
    setCompareIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      return [...prev.slice(-2), id];
    });
  };

  const handleSubmitReview = async (rev: {
    productId: string;
    customerName: string;
    rating: number;
    comment: string;
  }) => {
    await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...rev,
        userId: firebaseUser?.uid || 'guest',
      }),
    });
  };

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      if (selectedCategoryId !== 'all' && p.categoryId !== selectedCategoryId) return false;
      if (q) {
        const hay = `${p.titleBn} ${p.titleEn} ${p.categoryNameBn} ${p.categoryNameEn} ${p.sku}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [products, selectedCategoryId, searchQuery]);

  const compareProducts = useMemo(
    () => products.filter((p) => compareIds.includes(p.id)),
    [products, compareIds]
  );

  const activeProductId = route.startsWith('product/')
    ? decodeURIComponent(route.slice('product/'.length))
    : '';

  const activeProduct = useMemo(
    () => (activeProductId ? products.find((p) => p.id === activeProductId) || null : null),
    [activeProductId, products]
  );

  const openProductPage = useCallback(
    (product: Product) => {
      navigate(`product/${encodeURIComponent(product.id)}`);
    },
    [navigate]
  );

  // Admin Route View
  if (route === 'admin') {
    if (!adminToken) {
      return (
        <AdminLogin
          lang={lang}
          onSuccess={(token, email) => {
            saveAdminSession({ token, email, stayInAdmin: true, loggedOut: false });
            setAdminToken(token);
            setAdminEmail(email);
          }}
          onBack={() => navigate('')}
        />
      );
    }
    return (
      <AdminDashboard
        lang={lang}
        adminToken={adminToken}
        adminEmail={adminEmail}
        catalogVersion={catalogVersion}
        settings={settings}
        categories={categories}
        banners={banners}
        products={products}
        onRefreshCatalog={refreshFromServer}
        onTokenRefreshed={(token, email) => {
          saveAdminSession({ token, email, stayInAdmin: true, loggedOut: false });
          setAdminToken(token);
          setAdminEmail(email);
        }}
        onTokenExpired={() => {
          saveAdminSession({ token: '', stayInAdmin: true });
          setAdminToken(null);
        }}
        onLogout={() => {
          saveAdminSession({
            token: '',
            email: '',
            tab: 'overview',
            stayInAdmin: false,
            loggedOut: true,
          });
          setAdminToken(null);
          setAdminEmail('');
        }}
        onBackToStore={() => navigate('')}
      />
    );
  }

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

  const resolvedCart = useMemo(
    () =>
      cart.map((item) => {
        if (item.image) return item;
        const matched = products.find((p) => p.id === item.productId);
        return matched?.images[0] ? { ...item, image: matched.images[0] } : item;
      }),
    [cart, products]
  );

  return (
    <div className="min-h-screen flex flex-col bg-[#FAFAFA] text-[#111827]">
      <StoreHeader
        settings={settings}
        categories={categories}
        lang={lang}
        onToggleLang={() => setLang((l) => (l === 'bn' ? 'en' : 'bn'))}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        cartCount={cartCount}
        wishlistCount={wishlist.length}
        compareCount={compareIds.length}
        onOpenCart={() => navigate('cart')}
        onOpenCompare={() => navigate('compare')}
        onSelectCategory={setSelectedCategoryId}
        onNavigate={navigate}
      />

      <main className="flex-1">
        {route === 'track' ? (
          <TrackOrderView
            lang={lang}
            initialOrderId={trackPrefill.orderId}
            initialPhone={trackPrefill.phone}
            onBack={() => navigate('')}
          />
        ) : route === 'account' ? (
          <CustomerAccountView
            lang={lang}
            user={firebaseUser}
            products={products}
            wishlistIds={wishlist}
            onBack={() => navigate('')}
            onOpenProduct={openProductPage}
          />
        ) : route === 'cart' ? (
          <CartDrawer
            open={true}
            items={resolvedCart}
            lang={lang}
            settings={settings}
            onClose={() => navigate('')}
            onUpdateQty={handleUpdateCartQty}
            onRemoveItem={handleRemoveCartItem}
            onProceedCheckout={() => navigate('checkout')}
          />
        ) : route === 'checkout' ? (
          <CheckoutModal
            open={true}
            items={resolvedCart}
            lang={lang}
            settings={settings}
            onClose={() => navigate('')}
            onOrderSuccess={() => {
              setCart([]);
              refreshFromServer();
            }}
            onGoToTrack={(orderId, phone) => {
              setTrackPrefill({ orderId, phone });
              navigate('track');
            }}
          />
        ) : route === 'compare' ? (
          <CompareModal
            open={true}
            products={compareProducts}
            lang={lang}
            onClose={() => navigate('')}
            onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
            onOpenProduct={openProductPage}
          />
        ) : route.startsWith('product/') ? (
          loadingCatalog && !activeProduct ? (
            <section className="max-w-6xl mx-auto px-4 sm:px-6 py-10">
              <div className="h-96 bg-slate-100 border border-slate-200 rounded-2xl animate-pulse" />
            </section>
          ) : activeProduct ? (
            <ProductDetailModal
              product={activeProduct}
              lang={lang}
              settings={settings}
              reviews={reviews}
              isWishlisted={wishlist.includes(activeProduct.id)}
              isCompared={compareIds.includes(activeProduct.id)}
              onClose={() => navigate('')}
              onToggleWishlist={toggleWishlist}
              onToggleCompare={toggleCompare}
              onAddMultipleToCart={handleAddMultipleToCart}
              onSubmitReview={handleSubmitReview}
            />
          ) : (
            <section className="max-w-3xl mx-auto px-4 sm:px-6 py-16 text-center">
              <div className="bg-white border border-slate-200 rounded-2xl p-8 space-y-4">
                <h1 className="text-xl font-bold text-[#111827]">
                  {lang === 'bn' ? 'পণ্যটি পাওয়া যায়নি' : 'Product not found'}
                </h1>
                <button
                  type="button"
                  onClick={() => navigate('')}
                  className="px-5 py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                >
                  {lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Store'}
                </button>
              </div>
            </section>
          )
        ) : (
          <>
            <HeroAndCategories
              settings={settings}
              banners={banners}
              categories={categories}
              lang={lang}
              selectedCategoryId={selectedCategoryId}
              onSelectCategory={setSelectedCategoryId}
            />

            {/* Main Catalog & Section Showcases */}
            <section id="catalog-section" className="max-w-7xl mx-auto px-2.5 sm:px-6 pb-12 space-y-12">
              {loadingCatalog ? (
                <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-5">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-52 sm:h-72 bg-slate-100 border border-slate-200 rounded-xl animate-pulse"
                    />
                  ))}
                </div>
              ) : products.length === 0 ? (
                /* Clean Empty Storefront until products are published */
                <div className="bg-white border border-slate-200 rounded-2xl p-10 sm:p-14 text-center max-w-2xl mx-auto">
                  {settings.logoDataUrl && (
                    <img
                      src={settings.logoDataUrl}
                      alt={settings.brandNameBn}
                      referrerPolicy="no-referrer"
                      className="h-14 w-14 rounded-xl object-contain mx-auto mb-4"
                    />
                  )}
                  <h2 className="text-xl font-bold text-[#111827] mb-2">
                    {t(lang, 'emptyStoreTitle')}
                  </h2>
                  <p className="text-sm text-slate-500 leading-relaxed">
                    {lang === 'bn'
                      ? 'আমাদের নতুন প্রিমিয়াম কালেকশন খুব শীঘ্রই এখানে যুক্ত হচ্ছে।'
                      : 'Our curated premium apparel collection is launching shortly.'}
                  </p>
                </div>
              ) : (
                <>
                  {/* Filtered / All Products */}
                  <div>
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
                      <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">
                        {selectedCategoryId === 'all'
                          ? t(lang, 'allProducts')
                          : lang === 'bn'
                            ? categories.find((c) => c.id === selectedCategoryId)?.nameBn ||
                              t(lang, 'allProducts')
                            : categories.find((c) => c.id === selectedCategoryId)?.nameEn ||
                              t(lang, 'allProducts')}
                      </h2>
                      <div className="flex items-center gap-3">
                        {selectedCategoryId === 'all' &&
                          !searchQuery.trim() &&
                          filteredProducts.length > 1 && (
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
                              <button
                                type="button"
                                onClick={() => setCatalogViewMode('slider')}
                                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                                  catalogViewMode === 'slider'
                                    ? 'bg-[#111827] text-white'
                                    : 'text-slate-600 hover:text-[#111827]'
                                }`}
                              >
                                {lang === 'bn' ? 'স্লাইডার' : 'Slider'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setCatalogViewMode('grid')}
                                className={`px-2.5 py-1 rounded-md transition-colors cursor-pointer ${
                                  catalogViewMode === 'grid'
                                    ? 'bg-[#111827] text-white'
                                    : 'text-slate-600 hover:text-[#111827]'
                                }`}
                              >
                                {lang === 'bn' ? 'সব গ্রিড' : 'Grid'}
                              </button>
                            </div>
                          )}
                        <span className="text-xs font-mono-nums text-slate-500">
                          {filteredProducts.length} {lang === 'bn' ? 'টি পণ্য' : 'items'}
                        </span>
                      </div>
                    </div>

                    {filteredProducts.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                        {lang === 'bn'
                          ? 'এই ফিল্টারে কোনো প্রোডাক্ট পাওয়া যায়নি।'
                          : 'No products match this filter.'}
                      </div>
                    ) : catalogViewMode === 'slider' &&
                      selectedCategoryId === 'all' &&
                      !searchQuery.trim() &&
                      filteredProducts.length > 1 ? (
                      <ProductCarousel
                        products={filteredProducts}
                        lang={lang}
                        settings={settings}
                        wishlist={wishlist}
                        compareIds={compareIds}
                        onToggleWishlist={toggleWishlist}
                        onToggleCompare={toggleCompare}
                        onOpenDetail={openProductPage}
                        onQuickAdd={handleQuickAdd}
                      />
                    ) : (
                      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-5">
                        {filteredProducts.map((product) => (
                          <ProductCard
                            key={product.id}
                            product={product}
                            lang={lang}
                            settings={settings}
                            isWishlisted={wishlist.includes(product.id)}
                            isCompared={compareIds.includes(product.id)}
                            onToggleWishlist={toggleWishlist}
                            onToggleCompare={toggleCompare}
                            onOpenDetail={openProductPage}
                            onQuickAdd={handleQuickAdd}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Curated Homepage Sections (Auto-Sliding Carousels) */}
                  {selectedCategoryId === 'all' &&
                    !searchQuery.trim() &&
                    SECTION_ORDER.map((sectionKey) => {
                      const sectionItems = products.filter((p) => p.sections.includes(sectionKey));
                      if (sectionItems.length === 0) return null;
                      return (
                        <div key={sectionKey} className="pt-4 border-t border-slate-200">
                          <h2 className="text-xl font-bold text-[#111827] mb-5">
                            {SECTION_LABELS[sectionKey][lang]}
                          </h2>
                          {sectionItems.length > 1 ? (
                            <ProductCarousel
                              products={sectionItems.slice(0, 12)}
                              lang={lang}
                              settings={settings}
                              wishlist={wishlist}
                              compareIds={compareIds}
                              onToggleWishlist={toggleWishlist}
                              onToggleCompare={toggleCompare}
                              onOpenDetail={openProductPage}
                              onQuickAdd={handleQuickAdd}
                              autoIntervalMs={5000}
                            />
                          ) : (
                            <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-4 gap-2.5 sm:gap-5">
                              {sectionItems.map((product) => (
                                <ProductCard
                                  key={`${sectionKey}-${product.id}`}
                                  product={product}
                                  lang={lang}
                                  settings={settings}
                                  isWishlisted={wishlist.includes(product.id)}
                                  isCompared={compareIds.includes(product.id)}
                                  onToggleWishlist={toggleWishlist}
                                  onToggleCompare={toggleCompare}
                                  onOpenDetail={openProductPage}
                                  onQuickAdd={handleQuickAdd}
                                />
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                </>
              )}
            </section>
          </>
        )}
      </main>

      <StoreFooter lang={lang} settings={settings} onNavigate={navigate} />
      {route === '' && <FloatingActions settings={settings} />}
    </div>
  );
}
