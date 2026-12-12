import { useState } from 'react';
import {
  Check,
  GitCompareArrows,
  Heart,
  Minus,
  PlayCircle,
  Plus,
  ShoppingBag,
  Star,
  X,
  ZoomIn,
} from 'lucide-react';
import type { CartItem, Language, Product, Review, SiteSettings } from '../types/store';
import { extractYouTubeEmbedUrl } from '../lib/imageUtils';
import { t } from '../data/i18n';

interface ProductDetailModalProps {
  product: Product;
  lang: Language;
  settings: SiteSettings;
  reviews: Review[];
  isWishlisted: boolean;
  isCompared: boolean;
  onClose: () => void;
  onToggleWishlist: (id: string) => void;
  onToggleCompare: (id: string) => void;
  onAddMultipleToCart: (items: CartItem[], openCheckoutAfter?: boolean) => void;
  onSubmitReview: (review: {
    productId: string;
    customerName: string;
    rating: number;
    comment: string;
  }) => Promise<void>;
}

interface VariantSelection {
  color: string;
  size: string;
  quantity: number;
}

export function ProductDetailModal({
  product,
  lang,
  settings,
  reviews,
  isWishlisted,
  isCompared,
  onClose,
  onToggleWishlist,
  onToggleCompare,
  onAddMultipleToCart,
  onSubmitReview,
}: ProductDetailModalProps) {
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [showVideo, setShowVideo] = useState(false);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const colors = product.colors.length > 0 ? product.colors : ['Standard'];
  const sizes = product.sizes.length > 0 ? product.sizes : ['Free Size'];

  const [selectedColor, setSelectedColor] = useState(colors[0]);
  const [selectedSize, setSelectedSize] = useState(sizes[0]);
  const [singleQty, setSingleQty] = useState(1);

  // Multi-variant selection queue
  const [variantQueue, setVariantQueue] = useState<VariantSelection[]>([]);

  // Review state
  const [revName, setRevName] = useState('');
  const [revRating, setRevRating] = useState(5);
  const [revComment, setRevComment] = useState('');
  const [revSending, setRevSending] = useState(false);
  const [revSuccess, setRevSuccess] = useState(false);

  const embedUrl = extractYouTubeEmbedUrl(product.youtubeUrl || '');
  const title = lang === 'bn' ? product.titleBn : product.titleEn;
  const description = lang === 'bn' ? product.descriptionBn : product.descriptionEn;
  const catName = lang === 'bn' ? product.categoryNameBn : product.categoryNameEn;

  const productReviews = reviews.filter((r) => r.productId === product.id && r.approved);

  const handleToggleVariantInQueue = (color: string, size: string) => {
    setVariantQueue((prev) => {
      const idx = prev.findIndex((v) => v.color === color && v.size === size);
      if (idx >= 0) {
        return prev.filter((_, i) => i !== idx);
      }
      return [...prev, { color, size, quantity: 1 }];
    });
  };

  const updateQueueQty = (idx: number, delta: number) => {
    setVariantQueue((prev) =>
      prev.map((item, i) =>
        i === idx
          ? { ...item, quantity: Math.max(1, Math.min(product.stock || 99, item.quantity + delta)) }
          : item
      )
    );
  };

  const buildCartItems = (): CartItem[] => {
    if (variantQueue.length > 0) {
      return variantQueue.map((v) => ({
        key: `${product.id}__${v.color}__${v.size}`,
        productId: product.id,
        titleBn: product.titleBn,
        titleEn: product.titleEn,
        image: product.images[0] || '',
        price: product.price,
        color: v.color,
        size: v.size,
        quantity: v.quantity,
        stock: product.stock,
      }));
    }
    return [
      {
        key: `${product.id}__${selectedColor}__${selectedSize}`,
        productId: product.id,
        titleBn: product.titleBn,
        titleEn: product.titleEn,
        image: product.images[0] || '',
        price: product.price,
        color: selectedColor,
        size: selectedSize,
        quantity: singleQty,
        stock: product.stock,
      },
    ];
  };

  const handleReviewSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!revName.trim() || !revComment.trim()) return;
    setRevSending(true);
    try {
      await onSubmitReview({
        productId: product.id,
        customerName: revName.trim(),
        rating: revRating,
        comment: revComment.trim(),
      });
      setRevName('');
      setRevComment('');
      setRevSuccess(true);
    } finally {
      setRevSending(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-2 sm:p-6 overflow-y-auto">
      <div className="relative bg-white w-full max-w-5xl rounded-2xl overflow-hidden shadow-2xl max-h-[92vh] flex flex-col">
        {/* Top Modal Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
          <div className="text-xs text-slate-500 flex items-center gap-2 truncate">
            <span>{catName}</span>
            {product.sku && (
              <>
                <span>·</span>
                <span className="font-mono-nums">SKU: {product.sku}</span>
              </>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 text-slate-500 hover:text-[#111827] rounded-lg cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="overflow-y-auto p-5 sm:p-7">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            {/* Left: Gallery + Lightbox + YouTube Video */}
            <div>
              <div className="relative aspect-[4/3] w-full bg-[#F4F4F5] rounded-xl overflow-hidden border border-slate-200">
                {showVideo && embedUrl ? (
                  <iframe
                    src={embedUrl}
                    title={title}
                    className="w-full h-full"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                  />
                ) : product.images[activeImageIdx] ? (
                  <>
                    <img
                      src={product.images[activeImageIdx]}
                      alt={title}
                      referrerPolicy="no-referrer"
                      onClick={() => setLightboxOpen(true)}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />
                    <button
                      type="button"
                      onClick={() => setLightboxOpen(true)}
                      aria-label="Zoom image"
                      className="absolute bottom-3 right-3 p-2 bg-white/90 text-[#111827] rounded-lg shadow-sm hover:bg-white cursor-pointer"
                    >
                      <ZoomIn className="w-4 h-4" />
                    </button>
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
                    No Image
                  </div>
                )}
              </div>

              {/* Thumbnails & Video Switcher */}
              <div className="flex items-center gap-2.5 mt-3 overflow-x-auto pb-1">
                {product.images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setShowVideo(false);
                      setActiveImageIdx(idx);
                    }}
                    className={`w-16 h-16 rounded-lg overflow-hidden border shrink-0 cursor-pointer ${
                      !showVideo && activeImageIdx === idx
                        ? 'border-[#B91C1C] ring-1 ring-[#B91C1C]'
                        : 'border-slate-200'
                    }`}
                  >
                    <img
                      src={img}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
                {embedUrl && (
                  <button
                    type="button"
                    onClick={() => setShowVideo(true)}
                    className={`w-16 h-16 rounded-lg border shrink-0 flex flex-col items-center justify-center gap-1 text-[11px] font-semibold cursor-pointer ${
                      showVideo
                        ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                        : 'border-slate-200 bg-slate-50 text-slate-700'
                    }`}
                  >
                    <PlayCircle className="w-5 h-5" />
                    <span>Video</span>
                  </button>
                )}
              </div>
            </div>

            {/* Right: Contiguous Purchase Module */}
            <div>
              <h2 className="text-2xl font-bold text-[#111827] leading-snug mb-2">{title}</h2>

              <div className="flex items-baseline gap-3 mb-4">
                <span className="text-2xl font-bold text-[#111827] font-mono-nums">
                  ৳{product.price.toLocaleString()}
                </span>
                {product.comparePrice > product.price && (
                  <span className="text-base text-red-600 font-semibold line-through font-mono-nums">
                    ৳{product.comparePrice.toLocaleString()}
                  </span>
                )}
                <span
                  className={`text-xs font-semibold ${
                    product.stock > 0 ? 'text-emerald-700' : 'text-[#B91C1C]'
                  }`}
                >
                  {product.stock > 0
                    ? `${t(lang, 'inStock')} (${product.stock})`
                    : t(lang, 'outOfStock')}
                </span>
              </div>

              {/* Single Variant Quick Select */}
              <div className="space-y-4 border-t border-slate-200 pt-4">
                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-2">
                    {lang === 'bn' ? 'কালার' : 'Color'}: <span className="text-[#111827]">{selectedColor}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {colors.map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => setSelectedColor(c)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          selectedColor === c
                            ? 'bg-[#111827] text-white border-[#111827]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {c}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <p className="text-xs font-semibold text-slate-600 mb-2">
                    {lang === 'bn' ? 'সাইজ' : 'Size'}: <span className="text-[#111827]">{selectedSize}</span>
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {sizes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSelectedSize(s)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                          selectedSize === s
                            ? 'bg-[#111827] text-white border-[#111827]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Multi-Variant Matrix Selection */}
                {(colors.length > 1 || sizes.length > 1) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5">
                    <div className="flex items-center justify-between mb-2">
                      <p className="text-xs font-semibold text-[#111827]">
                        {t(lang, 'selectVariants')}
                      </p>
                      <span className="text-[11px] text-slate-500">
                        {t(lang, 'multiVariantHint')}
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {colors.map((c) =>
                        sizes.map((s) => {
                          const active = variantQueue.some((v) => v.color === c && v.size === s);
                          return (
                            <button
                              key={`${c}-${s}`}
                              type="button"
                              onClick={() => handleToggleVariantInQueue(c, s)}
                              className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs rounded-md border transition-colors cursor-pointer ${
                                active
                                  ? 'bg-[#B91C1C] text-white border-[#B91C1C]'
                                  : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                              }`}
                            >
                              {active && <Check className="w-3 h-3" />}
                              <span>
                                {c} / {s}
                              </span>
                            </button>
                          );
                        })
                      )}
                    </div>

                    {variantQueue.length > 0 && (
                      <div className="mt-3 space-y-2 border-t border-slate-200 pt-2.5">
                        {variantQueue.map((vq, idx) => (
                          <div
                            key={`${vq.color}-${vq.size}`}
                            className="flex items-center justify-between text-xs bg-white px-2.5 py-1.5 rounded-lg border border-slate-200"
                          >
                            <span className="font-medium text-[#111827]">
                              {vq.color} · {vq.size}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => updateQueueQty(idx, -1)}
                                className="p-1 text-slate-600 hover:text-[#111827]"
                              >
                                <Minus className="w-3 h-3" />
                              </button>
                              <span className="font-mono-nums font-semibold w-5 text-center">
                                {vq.quantity}
                              </span>
                              <button
                                type="button"
                                onClick={() => updateQueueQty(idx, 1)}
                                className="p-1 text-slate-600 hover:text-[#111827]"
                              >
                                <Plus className="w-3 h-3" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Quantity & CTAs */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {variantQueue.length === 0 && (
                    <div className="flex items-center border border-slate-200 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setSingleQty((q) => Math.max(1, q - 1))}
                        className="px-3 py-2.5 text-slate-600 hover:text-[#111827] cursor-pointer"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <span className="px-3 text-sm font-semibold font-mono-nums">{singleQty}</span>
                      <button
                        type="button"
                        onClick={() => setSingleQty((q) => Math.min(product.stock || 99, q + 1))}
                        className="px-3 py-2.5 text-slate-600 hover:text-[#111827] cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={product.stock <= 0}
                    onClick={() => {
                      onAddMultipleToCart(buildCartItems(), false);
                      onClose();
                    }}
                    className="flex-1 inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-lg disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: settings.primaryColor || '#111827' }}
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>
                      {variantQueue.length > 0
                        ? `${t(lang, 'addSelectedToCart')} (${variantQueue.length})`
                        : t(lang, 'addToCart')}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={product.stock <= 0}
                    onClick={() => {
                      onAddMultipleToCart(buildCartItems(), true);
                      onClose();
                    }}
                    className="px-5 py-3 text-sm font-semibold text-white rounded-lg disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: settings.accentColor || '#B91C1C' }}
                  >
                    {t(lang, 'buyNow')}
                  </button>
                </div>

                {/* Wishlist & Compare */}
                <div className="flex items-center gap-4 pt-1 text-xs font-medium text-slate-600">
                  <button
                    type="button"
                    onClick={() => onToggleWishlist(product.id)}
                    className="inline-flex items-center gap-1.5 hover:text-[#B91C1C] cursor-pointer"
                  >
                    <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-[#B91C1C] text-[#B91C1C]' : ''}`} />
                    <span>{t(lang, 'wishlist')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleCompare(product.id)}
                    className="inline-flex items-center gap-1.5 hover:text-[#111827] cursor-pointer"
                  >
                    <GitCompareArrows className={`w-4 h-4 ${isCompared ? 'text-[#B91C1C]' : ''}`} />
                    <span>{t(lang, 'compare')}</span>
                  </button>
                </div>

                {description && (
                  <div className="pt-4 border-t border-slate-200">
                    <h3 className="text-sm font-semibold text-[#111827] mb-1.5">
                      {lang === 'bn' ? 'বিস্তারিত বিবরণ' : 'Product Details'}
                    </h3>
                    <p className="text-sm text-slate-600 whitespace-pre-line leading-relaxed">
                      {description}
                    </p>
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Customer Reviews Section */}
          <div className="mt-10 pt-8 border-t border-slate-200 grid grid-cols-1 lg:grid-cols-2 gap-8">
            <div>
              <h3 className="text-base font-bold text-[#111827] mb-4">
                {lang === 'bn' ? 'কাস্টমার রিভিউ' : 'Customer Reviews'} ({productReviews.length})
              </h3>
              {productReviews.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {lang === 'bn' ? 'এখনো কোনো রিভিউ নেই।' : 'No approved reviews yet.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {productReviews.map((rev) => (
                    <div key={rev.id} className="p-3.5 bg-slate-50 border border-slate-200 rounded-xl">
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-sm font-semibold text-[#111827]">
                          {rev.customerName}
                        </span>
                        <div className="flex items-center gap-0.5 text-amber-500">
                          {Array.from({ length: rev.rating }).map((_, i) => (
                            <Star key={i} className="w-3.5 h-3.5 fill-current" />
                          ))}
                        </div>
                      </div>
                      <p className="text-sm text-slate-600">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <form onSubmit={handleReviewSubmit} className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
              <h4 className="text-sm font-bold text-[#111827]">
                {lang === 'bn' ? 'আপনার রিভিউ লিখুন' : 'Write a Review'}
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  required
                  value={revName}
                  onChange={(e) => setRevName(e.target.value)}
                  placeholder={lang === 'bn' ? 'আপনার নাম' : 'Your name'}
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                />
                <select
                  value={revRating}
                  onChange={(e) => setRevRating(Number(e.target.value))}
                  className="px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none"
                >
                  {[5, 4, 3, 2, 1].map((r) => (
                    <option key={r} value={r}>
                      {r} ★
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                required
                rows={2}
                value={revComment}
                onChange={(e) => setRevComment(e.target.value)}
                placeholder={lang === 'bn' ? 'পণ্য সম্পর্কে আপনার মতামত...' : 'Share your experience...'}
                className="w-full px-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
              />
              <button
                type="submit"
                disabled={revSending}
                className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {revSending ? '...' : lang === 'bn' ? 'রিভিউ জমা দিন' : 'Submit Review'}
              </button>
              {revSuccess && (
                <p className="text-xs text-emerald-700 font-medium">
                  {lang === 'bn'
                    ? 'আপনার রিভিউ জমা হয়েছে এবং অ্যাডমিন অনুমোদনের পর প্রদর্শিত হবে।'
                    : 'Review submitted! It will appear once approved.'}
                </p>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* Image Lightbox */}
      {lightboxOpen && product.images[activeImageIdx] && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            className="absolute top-4 right-4 p-2 text-white hover:bg-white/10 rounded-full"
          >
            <X className="w-6 h-6" />
          </button>
          <img
            src={product.images[activeImageIdx]}
            alt={title}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[90vh] object-contain rounded-lg"
          />
        </div>
      )}
    </div>
  );
}
