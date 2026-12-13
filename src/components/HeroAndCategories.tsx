import { useEffect, useState } from 'react';
import { ArrowRight, ChevronLeft, ChevronRight } from 'lucide-react';
import type { Banner, Category, Language, SiteSettings } from '../types/store';

interface HeroAndCategoriesProps {
  settings: SiteSettings;
  banners: Banner[];
  categories: Category[];
  lang: Language;
  selectedCategoryId: string;
  onSelectCategory: (id: string) => void;
}

export function HeroAndCategories({
  settings,
  banners,
  categories,
  lang,
  selectedCategoryId,
  onSelectCategory,
}: HeroAndCategoriesProps) {
  const [activeSlide, setActiveSlide] = useState(0);

  useEffect(() => {
    if (banners.length <= 1) return;
    const timer = setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % banners.length);
    }, 6000);
    return () => clearInterval(timer);
  }, [banners.length]);

  const safeIndex = banners.length > 0 ? activeSlide % banners.length : 0;
  const currentBanner = banners[safeIndex];

  return (
    <div>
      {/* Hero Banner Slider */}
      {currentBanner && (
        <section className="relative w-full bg-[#111827] overflow-hidden">
          <div className="max-w-7xl mx-auto">
            <div className="relative aspect-[16/10] sm:aspect-[16/7] lg:aspect-[16/6] w-full overflow-hidden">
              {currentBanner.image ? (
                <img
                  src={currentBanner.image}
                  alt={lang === 'bn' ? currentBanner.titleBn : currentBanner.titleEn}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover object-center transition-transform duration-700"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-slate-900 to-slate-800" />
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />

              <div className="absolute inset-0 flex items-end sm:items-center">
                <div className="w-full px-6 sm:px-10 lg:px-14 pb-8 sm:pb-0 max-w-2xl">
                  <p className="text-xs sm:text-sm font-medium text-white/80 mb-2">
                    {lang === 'bn' ? settings.taglineBn : settings.taglineEn}
                  </p>
                  <h1 className="font-brand-display text-2xl sm:text-4xl lg:text-5xl font-bold text-white leading-tight [text-wrap:balance] mb-3">
                    {lang === 'bn' ? currentBanner.titleBn : currentBanner.titleEn}
                  </h1>
                  <p className="text-sm sm:text-base text-white/85 mb-6 max-w-xl leading-relaxed">
                    {lang === 'bn' ? currentBanner.subtitleBn : currentBanner.subtitleEn}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                    }}
                    className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white rounded-lg transition-transform active:scale-[0.98] cursor-pointer"
                    style={{ backgroundColor: settings.accentColor || '#B91C1C' }}
                  >
                    <span>{lang === 'bn' ? currentBanner.ctaTextBn : currentBanner.ctaTextEn}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {banners.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={() =>
                      setActiveSlide((prev) => (prev - 1 + banners.length) % banners.length)
                    }
                    aria-label="Previous slide"
                    className="hidden sm:flex absolute left-4 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/65 transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveSlide((prev) => (prev + 1) % banners.length)}
                    aria-label="Next slide"
                    className="hidden sm:flex absolute right-4 top-1/2 -translate-y-1/2 w-10 h-10 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/65 transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                  <div className="absolute bottom-3 right-6 flex items-center gap-2">
                    {banners.map((b, idx) => (
                      <button
                        key={b.id}
                        type="button"
                        onClick={() => setActiveSlide(idx)}
                        aria-label={`Slide ${idx + 1}`}
                        className={`h-1.5 rounded-full transition-all cursor-pointer ${
                          idx === safeIndex ? 'w-6 bg-white' : 'w-2 bg-white/45'
                        }`}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          </div>
        </section>
      )}

      {/* 6-Category Showcase Grid */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 py-10 sm:py-12">
        <div className="flex items-end justify-between gap-4 mb-6">
          <div>
            <h2 className="text-xl sm:text-2xl font-bold text-[#111827]">
              {lang === 'bn' ? 'প্রোডাক্ট ক্যাটাগরি' : 'Shop by Category'}
            </h2>
            <p className="text-sm text-slate-500 mt-0.5">
              {lang === 'bn'
                ? 'পছন্দের ক্যাটাগরি নির্বাচন করে কালেকশন দেখুন'
                : 'Select a category to filter our curated apparel'}
            </p>
          </div>
          {selectedCategoryId !== 'all' && (
            <button
              type="button"
              onClick={() => onSelectCategory('all')}
              className="text-xs font-semibold text-[#B91C1C] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'সব দেখুন' : 'View All'}
            </button>
          )}
        </div>

        <div className="grid grid-cols-3 lg:grid-cols-6 gap-2 sm:gap-4">
          {categories.map((cat) => {
            const isSelected = selectedCategoryId === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onSelectCategory(isSelected ? 'all' : cat.id);
                  document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className={`group text-left bg-white rounded-xl overflow-hidden border transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#B91C1C] ring-1 ring-[#B91C1C]'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="aspect-square w-full bg-[#F8FAFC] border-b border-slate-100 p-1 sm:p-1.5 overflow-hidden flex items-center justify-center">
                  {cat.image ? (
                    <img
                      src={cat.image}
                      alt={lang === 'bn' ? cat.nameBn : cat.nameEn}
                      width={560}
                      height={560}
                      loading="eager"
                      decoding="sync"
                      fetchPriority="high"
                      referrerPolicy={cat.image.startsWith('http') ? 'no-referrer' : undefined}
                      className="w-full h-full object-contain object-center"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center bg-slate-100 text-slate-400 text-xs font-semibold">
                      {lang === 'bn' ? cat.nameBn : cat.nameEn}
                    </div>
                  )}
                </div>
                <div className="p-2 sm:p-3">
                  <p className="text-xs sm:text-sm font-semibold text-[#111827] truncate">
                    {lang === 'bn' ? cat.nameBn : cat.nameEn}
                  </p>
                  <p className="text-[10.5px] sm:text-xs text-slate-500 truncate mt-0.5">
                    {lang === 'bn' ? cat.nameEn : cat.nameBn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
