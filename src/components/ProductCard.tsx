import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, GitCompareArrows, Heart, ShoppingBag } from 'lucide-react';
import type { Language, Product, SiteSettings } from '../types/store';
import { t } from '../data/i18n';

interface ProductCardProps {
  product: Product;
  lang: Language;
  settings: SiteSettings;
  isWishlisted: boolean;
  isCompared: boolean;
  onToggleWishlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onOpenDetail: (product: Product) => void;
  onQuickAdd: (product: Product, imageIdx?: number) => void;
}

export function ProductCard({
  product,
  lang,
  settings,
  isWishlisted,
  isCompared,
  onToggleWishlist,
  onToggleCompare,
  onOpenDetail,
  onQuickAdd,
}: ProductCardProps) {
  const [activeImgIdx, setActiveImgIdx] = useState(0);
  const [animateSlide, setAnimateSlide] = useState(true);
  const [isHovered, setIsHovered] = useState(false);
  const [failedIndices, setFailedIndices] = useState<Record<number, boolean>>({});
  const [hoverZoom, setHoverZoom] = useState<{ active: boolean; xPct: number; yPct: number }>({
    active: false,
    xPct: 50,
    yPct: 50,
  });

  const handleImageMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (
      typeof window === 'undefined' ||
      !window.matchMedia('(hover: hover) and (pointer: fine)').matches
    ) {
      return;
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
    const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
    setHoverZoom({ active: true, xPct, yPct });
  };

  const resetHoverZoom = () => {
    setHoverZoom((prev) => (prev.active ? { ...prev, active: false } : prev));
  };

  const images = product.images || [];
  const imageCount = images.length;

  useEffect(() => {
    setAnimateSlide(false);
    setActiveImgIdx(0);
    setFailedIndices({});
  }, [product.id]);

  useEffect(() => {
    if (imageCount <= 1 || isHovered) return;
    const timer = setInterval(() => {
      setAnimateSlide(true);
      setActiveImgIdx((prev) => (prev >= imageCount ? 1 : prev + 1));
    }, 2500);
    return () => clearInterval(timer);
  }, [imageCount, isHovered]);

  const safeImgIdx = imageCount > 0 ? activeImgIdx % imageCount : 0;
  const trackImages = imageCount > 1 ? [...images, images[0]] : images;

  const title = lang === 'bn' ? product.titleBn : product.titleEn;
  const catName = lang === 'bn' ? product.categoryNameBn : product.categoryNameEn;
  const hasDiscount = product.comparePrice > product.price && product.comparePrice > 0;
  const discountPct = hasDiscount
    ? Math.round(((product.comparePrice - product.price) / product.comparePrice) * 100)
    : 0;

  return (
    <article
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5 h-full"
    >
      <div>
        {/* Product Image Container with Banner-Style Right-to-Left Auto-Slider */}
        <div
          onClick={() => onOpenDetail(product)}
          onMouseMove={handleImageMouseMove}
          onMouseLeave={resetHoverZoom}
          className="relative aspect-square w-full bg-[#F8FAFC] overflow-hidden cursor-pointer md:cursor-zoom-in border-b border-slate-100"
        >
          {imageCount > 0 ? (
            <div
              onTransitionEnd={() => {
                if (activeImgIdx >= imageCount) {
                  setAnimateSlide(false);
                  setActiveImgIdx(0);
                }
              }}
              className={`flex h-full w-full ${animateSlide ? 'transition-transform duration-700 ease-out' : ''}`}
              style={{ transform: `translateX(-${activeImgIdx * 100}%)` }}
            >
              {trackImages.map((img, idx) => {
                const realIdx = idx % imageCount;
                const isZoomTarget = hoverZoom.active && realIdx === safeImgIdx;
                return (
                  <div key={idx} className="w-full h-full shrink-0 flex items-center justify-center p-1.5">
                    {!failedIndices[realIdx] ? (
                      <img
                        src={img}
                        alt={`${title} ${realIdx + 1}`}
                        referrerPolicy="no-referrer"
                        onError={() =>
                          setFailedIndices((prev) => ({ ...prev, [realIdx]: true }))
                        }
                        style={
                          isZoomTarget
                            ? {
                                transform: 'scale(1.65)',
                                transformOrigin: `${hoverZoom.xPct}% ${hoverZoom.yPct}%`,
                              }
                            : undefined
                        }
                        className="w-full h-full object-contain transition-transform duration-150 ease-out"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-4 text-center rounded-lg">
                        <span className="font-brand-display text-lg font-bold text-slate-700">
                          {lang === 'bn' ? settings.brandNameBn : settings.brandNameEn}
                        </span>
                        <span className="text-xs mt-1">{title}</span>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-4 text-center">
              <span className="font-brand-display text-lg font-bold text-slate-700">
                {lang === 'bn' ? settings.brandNameBn : settings.brandNameEn}
              </span>
              <span className="text-xs mt-1">{title}</span>
            </div>
          )}

          {/* Color/Design Count Badge + Slide Arrows & Dots when multiple images exist */}
          {imageCount > 1 && (
            <>
              <span className="absolute top-1 left-1 sm:top-2.5 sm:left-2.5 px-1 sm:px-2 py-0.5 text-[9px] sm:text-[10px] font-bold bg-[#111827]/85 text-white rounded sm:rounded-md font-mono-nums">
                {safeImgIdx + 1}/{imageCount}
                <span className="hidden sm:inline"> {lang === 'bn' ? 'কালার' : 'Colors'}</span>
              </span>
              <button
                type="button"
                onMouseEnter={resetHoverZoom}
                onClick={(e) => {
                  e.stopPropagation();
                  setAnimateSlide(true);
                  setActiveImgIdx((prev) => ((prev % imageCount) - 1 + imageCount) % imageCount);
                }}
                aria-label="Previous photo"
                className="hidden sm:flex opacity-0 sm:group-hover:opacity-100 absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 border border-slate-200 text-[#111827] items-center justify-center shadow-sm hover:bg-white transition-opacity cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onMouseEnter={resetHoverZoom}
                onClick={(e) => {
                  e.stopPropagation();
                  setAnimateSlide(true);
                  setActiveImgIdx((prev) => (prev >= imageCount ? 1 : prev + 1));
                }}
                aria-label="Next photo"
                className="hidden sm:flex opacity-0 sm:group-hover:opacity-100 absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-white/90 border border-slate-200 text-[#111827] items-center justify-center shadow-sm hover:bg-white transition-opacity cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <div
                onMouseEnter={resetHoverZoom}
                className="absolute bottom-1 sm:bottom-2 left-1/2 -translate-x-1/2 flex items-center gap-0.5 sm:gap-1 bg-white/85 backdrop-blur-xs px-1.5 py-0.5 sm:px-2 sm:py-1 rounded-full border border-slate-200/70"
              >
                {images.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setAnimateSlide(true);
                      setActiveImgIdx(idx);
                    }}
                    aria-label={`Photo ${idx + 1}`}
                    className={`h-1 sm:h-1.5 rounded-full transition-all cursor-pointer ${
                      idx === safeImgIdx ? 'w-2.5 sm:w-4 bg-[#B91C1C]' : 'w-1 sm:w-1.5 bg-slate-400/70'
                    }`}
                  />
                ))}
              </div>
            </>
          )}

          {/* Subtle Action Buttons */}
          <div
            onMouseEnter={resetHoverZoom}
            className="absolute top-1 right-1 sm:top-2.5 sm:right-2.5 flex flex-col gap-1 sm:gap-1.5"
          >
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist(product.id);
              }}
              aria-label={t(lang, 'wishlist')}
              className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                isWishlisted
                  ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                  : 'bg-white/90 border-slate-200 text-slate-700 hover:bg-white'
              }`}
            >
              <Heart className={`w-3 h-3 sm:w-4 sm:h-4 ${isWishlisted ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare(product.id);
              }}
              aria-label={t(lang, 'compare')}
              className={`w-6 h-6 sm:w-8 sm:h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                isCompared
                  ? 'bg-[#111827] border-[#111827] text-white'
                  : 'bg-white/90 border-slate-200 text-slate-700 hover:bg-white'
              }`}
            >
              <GitCompareArrows className="w-3 h-3 sm:w-4 sm:h-4" />
            </button>
          </div>
        </div>

        {/* Mini Thumbnail Strip so customers instantly see all available colors/designs inside */}
        {imageCount > 1 && (
          <div className="px-1.5 pt-1.5 sm:px-3 sm:pt-2.5 flex items-center gap-1 sm:gap-1.5 overflow-x-auto">
            {images.slice(0, 6).map((thumb, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setAnimateSlide(true);
                  setActiveImgIdx(idx);
                }}
                className={`w-5 h-5 sm:w-8 sm:h-8 rounded sm:rounded-md overflow-hidden border shrink-0 cursor-pointer transition-all ${
                  idx === safeImgIdx
                    ? 'border-[#B91C1C] ring-1 ring-[#B91C1C]'
                    : 'border-slate-200 opacity-75 hover:opacity-100'
                }`}
              >
                <img
                  src={thumb}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </button>
            ))}
          </div>
        )}

        {/* Clean Unboxed Metadata & Title */}
        <div className="p-1.5 sm:p-4">
          <div className="flex flex-wrap items-center gap-1 sm:gap-1.5 text-[9px] sm:text-xs text-slate-500 mb-0.5 sm:mb-1.5">
            <span className="hidden sm:inline truncate">{catName}</span>
            <span className="hidden sm:inline" aria-hidden="true">·</span>
            <span className={product.stock > 0 ? 'text-emerald-700 font-medium' : 'text-[#B91C1C] font-medium'}>
              {product.stock > 0 ? t(lang, 'inStock') : t(lang, 'outOfStock')}
            </span>
            {hasDiscount && (
              <>
                <span aria-hidden="true">·</span>
                <span className="text-red-600 font-semibold">-{discountPct}%</span>
              </>
            )}
          </div>

          <h3
            onClick={() => onOpenDetail(product)}
            className="text-[11px] sm:text-base font-semibold text-[#111827] leading-tight sm:leading-snug line-clamp-2 cursor-pointer hover:text-[#B91C1C] transition-colors"
          >
            {title}
          </h3>

          {product.sizes?.length > 0 && (
            <div className="mt-1 sm:mt-2 flex flex-wrap items-center gap-0.5 sm:gap-1">
              <span className="hidden sm:inline text-[11px] text-slate-500">
                {lang === 'bn' ? 'সাইজ:' : 'Sizes:'}
              </span>
              {product.sizes.map((sz) => (
                <span
                  key={sz}
                  className="text-[9px] sm:text-[11px] px-1 sm:px-1.5 py-0 sm:py-0.5 rounded bg-slate-100 text-slate-800 font-semibold"
                >
                  {sz}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Price & Action Baseline */}
      <div className="px-1.5 pb-2 pt-0.5 sm:px-4 sm:pb-4 sm:pt-1 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 sm:gap-2">
        <div className="flex items-baseline gap-1 sm:gap-2 flex-wrap">
          <span className="text-xs sm:text-base font-bold text-[#111827] font-mono-nums">
            ৳{product.price.toLocaleString()}
          </span>
          {hasDiscount && (
            <span className="text-[10px] sm:text-xs text-red-600 font-semibold line-through font-mono-nums">
              ৳{product.comparePrice.toLocaleString()}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={product.stock <= 0}
          onClick={() => onQuickAdd(product, safeImgIdx)}
          className="w-full sm:w-auto justify-center inline-flex items-center gap-1 sm:gap-1.5 px-1.5 py-1 sm:px-3 sm:py-1.5 text-[10px] sm:text-xs font-semibold text-white rounded-md sm:rounded-lg disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{ backgroundColor: settings.primaryColor || '#111827' }}
        >
          <ShoppingBag className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
          <span className="truncate">{t(lang, 'addToCart')}</span>
        </button>
      </div>
    </article>
  );
}
