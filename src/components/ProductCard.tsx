import { useState } from 'react';
import { GitCompareArrows, Heart, ShoppingBag } from 'lucide-react';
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
  onQuickAdd: (product: Product) => void;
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
  const [imgError, setImgError] = useState(false);

  const title = lang === 'bn' ? product.titleBn : product.titleEn;
  const catName = lang === 'bn' ? product.categoryNameBn : product.categoryNameEn;
  const hasDiscount = product.comparePrice > product.price && product.comparePrice > 0;
  const discountPct = hasDiscount
    ? Math.round(((product.comparePrice - product.price) / product.comparePrice) * 100)
    : 0;

  return (
    <article className="group bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between transition-transform duration-200 hover:-translate-y-0.5">
      <div>
        {/* Product Image Container */}
        <div
          onClick={() => onOpenDetail(product)}
          className="relative aspect-square w-full bg-[#F8FAFC] overflow-hidden cursor-pointer border-b border-slate-100"
        >
          {product.images[0] && !imgError ? (
            <img
              src={product.images[0]}
              alt={title}
              referrerPolicy="no-referrer"
              onError={() => setImgError(true)}
              className="w-full h-full object-contain p-1.5 group-hover:scale-105 transition-transform duration-300"
            />
          ) : (
            <div className="w-full h-full flex flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200 text-slate-500 p-4 text-center">
              <span className="font-brand-display text-lg font-bold text-slate-700">
                {lang === 'bn' ? settings.brandNameBn : settings.brandNameEn}
              </span>
              <span className="text-xs mt-1">{title}</span>
            </div>
          )}

          {/* Subtle Action Buttons */}
          <div className="absolute top-2.5 right-2.5 flex flex-col gap-1.5">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleWishlist(product.id);
              }}
              aria-label={t(lang, 'wishlist')}
              className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                isWishlisted
                  ? 'bg-[#B91C1C] border-[#B91C1C] text-white'
                  : 'bg-white/90 border-slate-200 text-slate-700 hover:bg-white'
              }`}
            >
              <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-current' : ''}`} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onToggleCompare(product.id);
              }}
              aria-label={t(lang, 'compare')}
              className={`w-8 h-8 rounded-full flex items-center justify-center border transition-colors cursor-pointer ${
                isCompared
                  ? 'bg-[#111827] border-[#111827] text-white'
                  : 'bg-white/90 border-slate-200 text-slate-700 hover:bg-white'
              }`}
            >
              <GitCompareArrows className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Clean Unboxed Metadata & Title */}
        <div className="p-4">
          <div className="flex items-center gap-1.5 text-xs text-slate-500 mb-1.5">
            <span className="truncate">{catName}</span>
            <span aria-hidden="true">·</span>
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
            className="text-base font-semibold text-[#111827] leading-snug line-clamp-2 cursor-pointer hover:text-[#B91C1C] transition-colors"
          >
            {title}
          </h3>

          {product.sizes?.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1">
              <span className="text-[11px] text-slate-500">{lang === 'bn' ? 'সাইজ:' : 'Sizes:'}</span>
              {product.sizes.map((sz) => (
                <span key={sz} className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-800 font-semibold">
                  {sz}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Price & Action Baseline */}
      <div className="px-4 pb-4 pt-1 flex items-center justify-between gap-2">
        <div className="flex items-baseline gap-2">
          <span className="text-base font-bold text-[#111827] font-mono-nums">
            ৳{product.price.toLocaleString()}
          </span>
          {hasDiscount && (
            <span className="text-xs text-red-600 font-semibold line-through font-mono-nums">
              ৳{product.comparePrice.toLocaleString()}
            </span>
          )}
        </div>

        <button
          type="button"
          disabled={product.stock <= 0}
          onClick={() => onQuickAdd(product)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white rounded-lg disabled:opacity-40 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          style={{ backgroundColor: settings.primaryColor || '#111827' }}
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          <span>{t(lang, 'addToCart')}</span>
        </button>
      </div>
    </article>
  );
}
