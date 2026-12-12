import { useState } from 'react';
import {
  Heart,
  Menu,
  Search,
  ShoppingBag,
  User,
  X,
  PackageSearch,
} from 'lucide-react';
import type { Category, Language, SiteSettings } from '../types/store';
import { t } from '../data/i18n';

interface StoreHeaderProps {
  settings: SiteSettings;
  categories: Category[];
  lang: Language;
  onToggleLang: () => void;
  searchQuery: string;
  onSearchChange: (val: string) => void;
  cartCount: number;
  wishlistCount: number;
  compareCount: number;
  onOpenCart: () => void;
  onOpenCompare: () => void;
  onSelectCategory: (categoryId: string) => void;
  onNavigate: (route: string) => void;
}

export function StoreHeader({
  settings,
  categories,
  lang,
  onToggleLang,
  searchQuery,
  onSearchChange,
  cartCount,
  wishlistCount,
  compareCount,
  onOpenCart,
  onOpenCompare,
  onSelectCategory,
  onNavigate,
}: StoreHeaderProps) {
  const [showAnnouncement, setShowAnnouncement] = useState(true);
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const announcement = lang === 'bn' ? settings.announcementBn : settings.announcementEn;
  const brandName = lang === 'bn' ? settings.brandNameBn : settings.brandNameEn;

  return (
    <div className="sticky top-0 z-40 no-print">
      {showAnnouncement && announcement && (
        <div
          className="text-white text-xs py-1.5 px-4 flex items-center justify-between"
          style={{ backgroundColor: settings.primaryColor || '#111827' }}
        >
          <span className="w-6" />
          <p className="truncate text-center font-medium tracking-wide">{announcement}</p>
          <button
            type="button"
            onClick={() => setShowAnnouncement(false)}
            aria-label="Close announcement"
            className="p-1 text-white/70 hover:text-white transition-colors"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      <header className="bg-white/95 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          {/* Zone 1: Brand Wordmark + Mobile Trigger */}
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open menu"
              className="lg:hidden p-2 -ml-2 text-slate-700 hover:text-[#111827] rounded-lg"
            >
              <Menu className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() => {
                onSelectCategory('all');
                onNavigate('');
              }}
              className="flex items-center gap-2.5 text-left whitespace-nowrap shrink-0 cursor-pointer"
            >
              {settings.logoDataUrl && (
                <img
                  src={settings.logoDataUrl}
                  alt={brandName}
                  referrerPolicy="no-referrer"
                  className="h-9 w-9 rounded-lg object-contain shrink-0"
                />
              )}
              <span
                className="font-brand-display text-2xl sm:text-3xl leading-none pt-1"
                style={{ color: settings.primaryColor || '#111827' }}
              >
                {brandName}
              </span>
            </button>
          </div>

          {/* Zone 2: Clean Single-Line Navigation Links */}
          <nav className="hidden lg:flex items-center gap-6 text-sm font-medium text-slate-600">
            <button
              type="button"
              onClick={() => {
                onSelectCategory('all');
                onNavigate('');
              }}
              className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'shop')}
            </button>
            {categories.slice(0, 4).map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onSelectCategory(cat.id);
                  onNavigate('');
                  document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {lang === 'bn' ? cat.nameBn : cat.nameEn}
              </button>
            ))}
            <button
              type="button"
              onClick={() => onNavigate('track')}
              className="hover:text-[#111827] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t(lang, 'trackOrder')}
            </button>
          </nav>

          {/* Zone 3: Actions & Primary Bag CTA */}
          <div className="flex items-center gap-1.5 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onToggleLang}
              className="px-2.5 py-1.5 text-xs font-semibold border border-slate-200 rounded-md text-slate-700 hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'EN' : 'বাংলা'}
            </button>

            <button
              type="button"
              onClick={() => setShowSearchBar((v) => !v)}
              aria-label="Search"
              className="p-2 text-slate-700 hover:text-[#111827] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <Search className="w-4.5 h-4.5" />
            </button>

            {compareCount > 0 && (
              <button
                type="button"
                onClick={onOpenCompare}
                className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {t(lang, 'compare')} ({compareCount})
              </button>
            )}

            <button
              type="button"
              onClick={() => onNavigate('account')}
              aria-label={t(lang, 'account')}
              className="relative p-2 text-slate-700 hover:text-[#111827] hover:bg-slate-100 rounded-lg transition-colors cursor-pointer"
            >
              <User className="w-4.5 h-4.5" />
              {wishlistCount > 0 && (
                <span className="sr-only">{wishlistCount}</span>
              )}
            </button>

            <button
              type="button"
              onClick={onOpenCart}
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              style={{ backgroundColor: settings.primaryColor || '#111827' }}
            >
              <ShoppingBag className="w-4 h-4" />
              <span>{t(lang, 'cart')}</span>
              <span className="font-mono-nums">({cartCount})</span>
            </button>
          </div>
        </div>

        {/* Expandable Search Bar */}
        {showSearchBar && (
          <div className="border-t border-slate-100 bg-white px-4 py-3">
            <div className="max-w-3xl mx-auto flex items-center gap-2">
              <Search className="w-4 h-4 text-slate-400 shrink-0" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => {
                  onSearchChange(e.target.value);
                  onNavigate('');
                }}
                placeholder={t(lang, 'searchPlaceholder')}
                className="w-full text-sm text-[#111827] placeholder:text-slate-400 focus:outline-none"
                autoFocus
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => onSearchChange('')}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Clear
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowSearchBar(false)}
                className="p-1 text-slate-500 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        )}
      </header>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div
            className="fixed inset-0 bg-black/50"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative w-80 max-w-[85vw] bg-white h-full flex flex-col justify-between p-6 overflow-y-auto shadow-xl">
            <div>
              <div className="flex items-center justify-between pb-4 border-b border-slate-100">
                <span className="font-brand-display text-2xl font-bold text-[#111827]">
                  {brandName}
                </span>
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  className="p-2 text-slate-500 hover:text-slate-900"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="mt-5">
                <p className="text-xs font-semibold text-slate-400 mb-3">
                  {t(lang, 'categories')}
                </p>
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      onSelectCategory('all');
                      onNavigate('');
                      setMobileMenuOpen(false);
                    }}
                    className="text-left px-3 py-2.5 text-sm font-medium text-slate-800 hover:bg-slate-50 rounded-lg"
                  >
                    {t(lang, 'allProducts')}
                  </button>
                  {categories.map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => {
                        onSelectCategory(cat.id);
                        onNavigate('');
                        setMobileMenuOpen(false);
                        setTimeout(() => {
                          document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                        }, 80);
                      }}
                      className="text-left px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
                    >
                      {lang === 'bn' ? cat.nameBn : cat.nameEn}
                    </button>
                  ))}
                </div>
              </div>

              <div className="mt-6 pt-6 border-t border-slate-100 flex flex-col gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('track');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
                >
                  <PackageSearch className="w-4 h-4" />
                  <span>{t(lang, 'trackOrder')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onNavigate('account');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 rounded-lg"
                >
                  <Heart className="w-4 h-4" />
                  <span>{t(lang, 'account')} ({wishlistCount})</span>
                </button>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={onToggleLang}
                className="w-full py-2.5 text-sm font-semibold border border-slate-200 rounded-lg text-slate-800 hover:bg-slate-50"
              >
                {lang === 'bn' ? 'Switch to English' : 'বাংলা ভাষায় দেখুন'}
              </button>
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}
