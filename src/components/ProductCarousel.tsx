import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import type { Language, Product, SiteSettings } from '../types/store';
import { ProductCard } from './ProductCard';

interface ProductCarouselProps {
  products: Product[];
  lang: Language;
  settings: SiteSettings;
  wishlist: string[];
  compareIds: string[];
  onToggleWishlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onOpenDetail: (product: Product) => void;
  onQuickAdd: (product: Product, imageIdx?: number) => void;
  autoIntervalMs?: number;
}

function useVisibleCols(): number {
  const computeCols = () => {
    if (typeof window === 'undefined') return 3;
    const w = window.innerWidth;
    if (w < 768) return 2;
    if (w < 1280) return 3;
    return 4;
  };

  const [cols, setCols] = useState(computeCols);

  useEffect(() => {
    const onResize = () => setCols(computeCols());
    onResize();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  return cols;
}

export function ProductCarousel({
  products,
  lang,
  settings,
  wishlist,
  compareIds,
  onToggleWishlist,
  onToggleCompare,
  onOpenDetail,
  onQuickAdd,
  autoIntervalMs = 4500,
}: ProductCarouselProps) {
  const count = products.length;
  const visibleCols = useVisibleCols();
  const canSlide = count > 1;

  const [slideIdx, setSlideIdx] = useState(0);
  const [animateTransition, setAnimateTransition] = useState(true);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setAnimateTransition(false);
    setSlideIdx(0);
  }, [count, visibleCols]);

  const handleNext = useCallback(() => {
    if (!canSlide) return;
    setAnimateTransition(true);
    setSlideIdx((prev) => {
      if (prev >= count) return 1;
      return prev + 1;
    });
  }, [canSlide, count]);

  const handlePrev = useCallback(() => {
    if (!canSlide) return;
    if (slideIdx <= 0) {
      setAnimateTransition(false);
      setSlideIdx(count);
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setAnimateTransition(true);
          setSlideIdx(count - 1);
        });
      });
    } else {
      setAnimateTransition(true);
      setSlideIdx((prev) => prev - 1);
    }
  }, [canSlide, count, slideIdx]);

  useEffect(() => {
    if (!canSlide || paused) return;
    const timer = setInterval(() => {
      handleNext();
    }, autoIntervalMs);
    return () => clearInterval(timer);
  }, [canSlide, paused, autoIntervalMs, handleNext]);

  const handleTransitionEnd = () => {
    if (slideIdx >= count) {
      setAnimateTransition(false);
      setSlideIdx(0);
    }
  };

  if (count === 0) return null;

  const repeatCopies = canSlide ? Math.max(2, Math.ceil((visibleCols + count) / count)) : 1;
  const trackProducts = canSlide
    ? Array.from({ length: repeatCopies }, () => products).flat()
    : products;
  const activeDot = count > 0 ? slideIdx % count : 0;

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onTouchStart={() => setPaused(true)}
      onTouchEnd={() => setPaused(false)}
    >
      <div className="overflow-hidden -mx-1 sm:-mx-2.5">
        <div
          onTransitionEnd={handleTransitionEnd}
          className={`flex ${animateTransition ? 'transition-transform duration-700 ease-out' : ''}`}
          style={{
            transform: canSlide
              ? `translateX(-${(slideIdx * 100) / visibleCols}%)`
              : 'translateX(0%)',
          }}
        >
          {trackProducts.map((product, idx) => (
            <div
              key={`${product.id}-${idx}`}
              className="shrink-0 px-1 sm:px-2.5"
              style={{ width: `${100 / visibleCols}%` }}
            >
              <ProductCard
                product={product}
                lang={lang}
                settings={settings}
                isWishlisted={wishlist.includes(product.id)}
                isCompared={compareIds.includes(product.id)}
                onToggleWishlist={onToggleWishlist}
                onToggleCompare={onToggleCompare}
                onOpenDetail={onOpenDetail}
                onQuickAdd={onQuickAdd}
              />
            </div>
          ))}
        </div>
      </div>

      {canSlide && (
        <>
          <button
            type="button"
            onClick={handlePrev}
            aria-label="Previous product"
            className="hidden sm:flex absolute -left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 items-center justify-center rounded-full bg-white/95 border border-slate-200 text-[#111827] shadow-md hover:bg-[#111827] hover:text-white transition-colors cursor-pointer"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            aria-label="Next product"
            className="hidden sm:flex absolute -right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 items-center justify-center rounded-full bg-white/95 border border-slate-200 text-[#111827] shadow-md hover:bg-[#111827] hover:text-white transition-colors cursor-pointer"
          >
            <ChevronRight className="w-5 h-5" />
          </button>

          <div className="flex items-center justify-center gap-1.5 mt-5">
            {products.map((p, idx) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setAnimateTransition(true);
                  setSlideIdx(idx);
                }}
                aria-label={`Product slide ${idx + 1}`}
                className={`h-1.5 rounded-full transition-all cursor-pointer ${
                  idx === activeDot ? 'w-6 bg-[#B91C1C]' : 'w-2 bg-slate-300 hover:bg-slate-400'
                }`}
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
