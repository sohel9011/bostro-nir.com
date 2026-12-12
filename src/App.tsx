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

function getRouteFromHash(): string {
  const h = window.location.hash.replace(/^#/, '').trim().toLowerCase();
  if (h === 'track' || h === 'account' || h === 'admin') return h;
  return '';
}

export default function App() {
  const [route, setRoute] = useState<string>(getRouteFromHash);
  const [lang, setLang] = useState<Language>(() => {
    const saved = localStorage.getItem('bostronir_lang');
    return saved === 'en' || saved === 'bn' ? saved : 'bn';
  });

  // Catalog state (loaded from Express RAM Cache + SSE + Firestore 1-doc hydration)
  const [catalogVersion, setCatalogVersion] = useState(1);
  const [settings, setSettings] = useState<SiteSettings>(DEFAULT_SITE_SETTINGS);
  const [categories, setCategories] = useState<Category[]>(DEFAULT_CATEGORIES);
  const [banners, setBanners] = useState<Banner[]>(DEFAULT_BANNERS);
  const [products, setProducts] = useState<Product[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  // Storefront filters & modals
  const [selectedCategoryId, setSelectedCategoryId] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeProduct, setActiveProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [compareOpen, setCompareOpen] = useState(false);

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

  // Firebase Auth & Admin Session Token (strictly held in React memory only)
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [adminToken, setAdminToken] = useState<string | null>(null);
  const [adminEmail, setAdminEmail] = useState<string>('');

  const navigate = useCallback((nextRoute: string) => {
    window.location.hash = nextRoute ? `#${nextRoute}` : '';
    setRoute(nextRoute);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  useEffect(() => {
    const onHashChange = () => setRoute(getRouteFromHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Persist customer preferences
  useEffect(() => {
    localStorage.setItem('bostronir_cart', JSON.stringify(cart));
  }, [cart]);

  useEffect(() => {
    localStorage.setItem('bostronir_wishlist', JSON.stringify(wishlist));
  }, [wishlist]);

  useEffect(() => {
    localStorage.setItem('bostronir_compare', JSON.stringify(compareIds));
  }, [compareIds]);

  useEffect(() => {
    localStorage.setItem('bostronir_lang', lang);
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

  // Firebase Auth listener + Mobile Google Redirect handler
  useEffect(() => {
    checkGoogleRedirectResult().then(async (redirectedUser) => {
      if (redirectedUser && redirectedUser.email?.toLowerCase() === 'sohel901190@gmail.com') {
        try {
          const idToken = await redirectedUser.getIdToken();
          const res = await fetch('/api/admin/google-session', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ idToken }),
          });
          const data = (await res.json()) as { token?: string; email?: string };
          if (res.ok && data.token) {
            setAdminToken(data.token);
            setAdminEmail(data.email || redirectedUser.email || '');
          }
        } catch {
          // ignore
        }
      }
    });

    const unsub = onAuthStateChanged(auth, (u) => {
      setFirebaseUser(u);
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
    if (openCheckoutAfter) {
      setCheckoutOpen(true);
    } else {
      setCartOpen(true);
    }
  };

  const handleQuickAdd = (product: Product) => {
    const color = product.colors[0] || 'Standard';
    const size = product.sizes[0] || 'Free Size';
    handleAddMultipleToCart(
      [
        {
          key: `${product.id}__${color}__${size}`,
          productId: product.id,
          titleBn: product.titleBn,
          titleEn: product.titleEn,
          image: product.images[0] || '',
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

  // Admin Route View
  if (route === 'admin') {
    if (!adminToken) {
      return (
        <AdminLogin
          lang={lang}
          onSuccess={(token, email) => {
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
        onLogout={() => {
          setAdminToken(null);
          setAdminEmail('');
        }}
        onBackToStore={() => navigate('')}
      />
    );
  }

  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);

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
        onOpenCart={() => setCartOpen(true)}
        onOpenCompare={() => setCompareOpen(true)}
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
            onOpenProduct={(p) => setActiveProduct(p)}
          />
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
            <section id="catalog-section" className="max-w-7xl mx-auto px-4 sm:px-6 pb-12 space-y-12">
              {loadingCatalog ? (
                <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
                  {Array.from({ length: 4 }).map((_, i) => (
                    <div
                      key={i}
                      className="h-72 bg-slate-100 border border-slate-200 rounded-xl animate-pulse"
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
                  {/* Filtered / All Products Grid */}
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
                      <span className="text-xs font-mono-nums text-slate-500">
                        {filteredProducts.length} {lang === 'bn' ? 'টি পণ্য' : 'items'}
                      </span>
                    </div>

                    {filteredProducts.length === 0 ? (
                      <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-500">
                        {lang === 'bn'
                          ? 'এই ফিল্টারে কোনো প্রোডাক্ট পাওয়া যায়নি।'
                          : 'No products match this filter.'}
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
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
                            onOpenDetail={(p) => setActiveProduct(p)}
                            onQuickAdd={handleQuickAdd}
                          />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Curated Homepage Sections (when browsing all products without search) */}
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
                          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6">
                            {sectionItems.slice(0, 8).map((product) => (
                              <ProductCard
                                key={`${sectionKey}-${product.id}`}
                                product={product}
                                lang={lang}
                                settings={settings}
                                isWishlisted={wishlist.includes(product.id)}
                                isCompared={compareIds.includes(product.id)}
                                onToggleWishlist={toggleWishlist}
                                onToggleCompare={toggleCompare}
                                onOpenDetail={(p) => setActiveProduct(p)}
                                onQuickAdd={handleQuickAdd}
                              />
                            ))}
                          </div>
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
      <FloatingActions settings={settings} />

      {/* Product Detail Modal */}
      {activeProduct && (
        <ProductDetailModal
          product={activeProduct}
          lang={lang}
          settings={settings}
          reviews={reviews}
          isWishlisted={wishlist.includes(activeProduct.id)}
          isCompared={compareIds.includes(activeProduct.id)}
          onClose={() => setActiveProduct(null)}
          onToggleWishlist={toggleWishlist}
          onToggleCompare={toggleCompare}
          onAddMultipleToCart={handleAddMultipleToCart}
          onSubmitReview={handleSubmitReview}
        />
      )}

      {/* Slide-in Cart Drawer */}
      <CartDrawer
        open={cartOpen}
        items={cart}
        lang={lang}
        settings={settings}
        onClose={() => setCartOpen(false)}
        onUpdateQty={handleUpdateCartQty}
        onRemoveItem={handleRemoveCartItem}
        onProceedCheckout={() => {
          setCartOpen(false);
          setCheckoutOpen(true);
        }}
      />

      {/* 1-Page Checkout & Printable Invoice */}
      <CheckoutModal
        open={checkoutOpen}
        items={cart}
        lang={lang}
        settings={settings}
        onClose={() => setCheckoutOpen(false)}
        onOrderSuccess={() => {
          setCart([]);
          refreshFromServer();
        }}
        onGoToTrack={(orderId, phone) => {
          setTrackPrefill({ orderId, phone });
          navigate('track');
        }}
      />

      {/* Product Comparison Modal */}
      <CompareModal
        open={compareOpen}
        products={compareProducts}
        lang={lang}
        onClose={() => setCompareOpen(false)}
        onRemove={(id) => setCompareIds((prev) => prev.filter((x) => x !== id))}
        onOpenProduct={(p) => setActiveProduct(p)}
      />
    </div>
  );
}
