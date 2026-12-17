import { useState } from 'react';
import {
  ArrowLeft,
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

interface PickedVariantItem {
  uid: string;
  imageIdx: number;
  image: string;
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
  const [lightboxZoom, setLightboxZoom] = useState<{ active: boolean; xPct: number; yPct: number }>({
    active: false,
    xPct: 50,
    yPct: 50,
  });
  const [zoomLens, setZoomLens] = useState<{
    active: boolean;
    x: number;
    y: number;
    w: number;
    h: number;
  }>({ active: false, x: 0, y: 0, w: 0, h: 0 });

  const rawColors = product.colors.length > 0 ? product.colors : ['Standard'];
  const getColorLabelForImage = (idx: number): string => {
    const named = rawColors[idx];
    if (named && named.trim() && named.trim().toLowerCase() !== 'standard') {
      return named.trim();
    }
    if (product.images.length > 1) {
      return lang === 'bn' ? `কালার ${idx + 1}` : `Color ${idx + 1}`;
    }
    return rawColors[0] || 'Standard';
  };

  const displayColors =
    product.images.length > 1 &&
    rawColors.length === 1 &&
    rawColors[0].toLowerCase() === 'standard'
      ? product.images.map((_, idx) => getColorLabelForImage(idx))
      : rawColors;

  const sizes = product.sizes.length > 0 ? product.sizes : ['Free Size'];

  const [selectedColor, setSelectedColor] = useState(displayColors[0] || 'Standard');
  const [selectedSize, setSelectedSize] = useState(sizes[0]);
  const [singleQty, setSingleQty] = useState(1);

  // Multi-photo / multi-color + independent size queue
  const [pickedItems, setPickedItems] = useState<PickedVariantItem[]>([]);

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

  const LENS_SIZE = 180;
  const ZOOM_FACTOR = 2.6;

  const isFinePointerDesktop = () =>
    typeof window !== 'undefined' &&
    window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  const handleGalleryMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!isFinePointerDesktop() || showVideo || !product.images[activeImageIdx]) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = Math.max(0, Math.min(rect.width, e.clientX - rect.left));
    const y = Math.max(0, Math.min(rect.height, e.clientY - rect.top));
    setZoomLens({ active: true, x, y, w: rect.width, h: rect.height });
  };

  const handleGalleryMouseLeave = () => {
    setZoomLens((prev) => (prev.active ? { ...prev, active: false } : prev));
  };

  const handleTogglePickPhoto = (imgIdx: number) => {
    const img = product.images[imgIdx] || '';
    const colorLabel = getColorLabelForImage(imgIdx);
    setShowVideo(false);
    setActiveImageIdx(imgIdx);
    setSelectedColor(colorLabel);

    setPickedItems((prev) => {
      const hasAnyForPhoto = prev.some((item) => item.imageIdx === imgIdx);
      if (hasAnyForPhoto) {
        return prev.filter((item) => item.imageIdx !== imgIdx);
      }
      return [
        ...prev,
        {
          uid: `${imgIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          imageIdx: imgIdx,
          image: img,
          color: colorLabel,
          size: selectedSize,
          quantity: 1,
        },
      ];
    });
  };

  const handleAddActivePhotoWithNextSize = () => {
    const imgIdx = activeImageIdx;
    const img = product.images[imgIdx] || product.images[0] || '';
    const colorLabel = getColorLabelForImage(imgIdx);
    setPickedItems((prev) => {
      const existingSizes = prev.filter((p) => p.imageIdx === imgIdx).map((p) => p.size);
      const nextSize = sizes.find((s) => !existingSizes.includes(s)) || selectedSize;
      return [
        ...prev,
        {
          uid: `${imgIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          imageIdx: imgIdx,
          image: img,
          color: colorLabel,
          size: nextSize,
          quantity: 1,
        },
      ];
    });
  };

  const handleDuplicatePhotoWithDifferentSize = (item: PickedVariantItem) => {
    setPickedItems((prev) => {
      const existingSizes = prev.filter((p) => p.imageIdx === item.imageIdx).map((p) => p.size);
      const nextSize = sizes.find((s) => !existingSizes.includes(s)) || sizes.find((s) => s !== item.size) || item.size;
      return [
        ...prev,
        {
          uid: `${item.imageIdx}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          imageIdx: item.imageIdx,
          image: item.image,
          color: item.color,
          size: nextSize,
          quantity: 1,
        },
      ];
    });
  };

  const handlePickedSizeChange = (uid: string, size: string) => {
    setPickedItems((prev) =>
      prev.map((item) => (item.uid === uid ? { ...item, size } : item))
    );
  };

  const handlePickedQtyChange = (uid: string, delta: number) => {
    setPickedItems((prev) =>
      prev.map((item) =>
        item.uid === uid
          ? {
              ...item,
              quantity: Math.max(1, Math.min(product.stock || 99, item.quantity + delta)),
            }
          : item
      )
    );
  };

  const handleRemovePicked = (uid: string) => {
    setPickedItems((prev) => prev.filter((item) => item.uid !== uid));
  };

  const buildCartItems = (): CartItem[] => {
    if (pickedItems.length > 0) {
      const mergedMap = new Map<string, CartItem>();
      for (const item of pickedItems) {
        const key = `${product.id}__${item.imageIdx}__${item.color}__${item.size}`;
        const existing = mergedMap.get(key);
        if (existing) {
          existing.quantity = Math.min(product.stock || 99, existing.quantity + item.quantity);
        } else {
          mergedMap.set(key, {
            key,
            productId: product.id,
            titleBn: product.titleBn,
            titleEn: product.titleEn,
            image: item.image || product.images[0] || '',
            price: product.price,
            color: item.color,
            size: item.size,
            quantity: item.quantity,
            stock: product.stock,
          });
        }
      }
      return Array.from(mergedMap.values());
    }

    const activeImg = product.images[activeImageIdx] || product.images[0] || '';
    return [
      {
        key: `${product.id}__${activeImageIdx}__${selectedColor}__${selectedSize}`,
        productId: product.id,
        titleBn: product.titleBn,
        titleEn: product.titleEn,
        image: activeImg,
        price: product.price,
        color: selectedColor,
        size: selectedSize,
        quantity: singleQty,
        stock: product.stock,
      },
    ];
  };

  const totalPickedPieces = pickedItems.reduce((sum, item) => sum + item.quantity, 0);
  const pickedTotalAmount = product.price * totalPickedPieces;
  const hasDiscount = product.comparePrice > product.price && product.comparePrice > 0;
  const discountPct = hasDiscount
    ? Math.round(((product.comparePrice - product.price) / product.comparePrice) * 100)
    : 0;
  const activePhotoLabel = getColorLabelForImage(activeImageIdx);
  const isActivePhotoPicked = pickedItems.some((item) => item.imageIdx === activeImageIdx);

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
    <section className="max-w-6xl mx-auto px-4 sm:px-6 py-5 sm:py-8">
      {/* Clean Top Breadcrumb Bar (Matches Dedicated Full Page View) */}
      <nav className="flex flex-wrap items-center gap-1.5 text-xs sm:text-sm text-slate-500 mb-4">
        <button
          type="button"
          onClick={onClose}
          className="inline-flex items-center gap-1 font-medium hover:text-[#111827] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span>{lang === 'bn' ? 'হোম' : 'Home'}</span>
        </button>
        <span>/</span>
        <button
          type="button"
          onClick={onClose}
          className="hover:text-[#111827] cursor-pointer"
        >
          {lang === 'bn' ? 'সব পণ্য' : 'All Products'}
        </button>
        <span>/</span>
        <span className="text-[#111827] font-semibold truncate">{title}</span>
      </nav>

      <div className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-8 shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
            {/* Left: Gallery + Per-Photo "+ নিন" Multi-Color Selector + YouTube Video */}
            <div>
              <div
                onMouseMove={handleGalleryMouseMove}
                onMouseLeave={handleGalleryMouseLeave}
                className="relative aspect-square sm:aspect-[4/3] w-full bg-[#F4F4F5] rounded-2xl overflow-hidden border border-slate-200 select-none"
              >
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
                      onClick={() => {
                        setLightboxZoom({ active: false, xPct: 50, yPct: 50 });
                        setLightboxOpen(true);
                      }}
                      className="w-full h-full object-cover cursor-zoom-in"
                    />

                    {/* Desktop High-Res Magnifying Glass Loupe */}
                    {zoomLens.active && zoomLens.w > 0 && zoomLens.h > 0 && (
                      <div
                        style={{
                          width: LENS_SIZE,
                          height: LENS_SIZE,
                          left: zoomLens.x - LENS_SIZE / 2,
                          top: zoomLens.y - LENS_SIZE / 2,
                        }}
                        className="hidden md:block pointer-events-none absolute z-20 rounded-full overflow-hidden border-[3px] border-white shadow-[0_14px_38px_rgba(0,0,0,0.35)] ring-1 ring-black/20 bg-white"
                      >
                        <img
                          src={product.images[activeImageIdx]}
                          alt=""
                          aria-hidden="true"
                          referrerPolicy="no-referrer"
                          style={{
                            width: zoomLens.w * ZOOM_FACTOR,
                            height: zoomLens.h * ZOOM_FACTOR,
                            maxWidth: 'none',
                            transform: `translate3d(${LENS_SIZE / 2 - zoomLens.x * ZOOM_FACTOR}px, ${LENS_SIZE / 2 - zoomLens.y * ZOOM_FACTOR}px, 0)`,
                          }}
                          className="object-cover pointer-events-none select-none"
                        />
                        <div className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_20px_rgba(0,0,0,0.16)]" />
                        <span className="pointer-events-none absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rounded-full border border-white/80 shadow-xs" />
                        <span className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/75 text-white text-[10px] font-bold font-mono-nums tracking-wide">
                          {ZOOM_FACTOR}×
                        </span>
                      </div>
                    )}

                    <button
                      type="button"
                      onMouseEnter={handleGalleryMouseLeave}
                      onClick={() => {
                        setLightboxZoom({ active: false, xPct: 50, yPct: 50 });
                        setLightboxOpen(true);
                      }}
                      aria-label="Zoom image"
                      className="z-30 absolute bottom-3 left-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-black/75 text-white text-xs font-semibold rounded-lg shadow-sm hover:bg-black cursor-pointer"
                    >
                      <ZoomIn className="w-3.5 h-3.5" />
                      <span>{lang === 'bn' ? 'জুম' : 'Zoom'}</span>
                    </button>
                    {product.images.length > 1 && (
                      <span
                        onMouseEnter={handleGalleryMouseLeave}
                        className="z-30 absolute bottom-3 right-3 px-2.5 py-1 bg-black/75 text-white text-xs font-semibold font-mono-nums rounded-lg"
                      >
                        {activeImageIdx + 1}/{product.images.length}
                      </span>
                    )}
                  </>
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-slate-400 text-sm">
                    No Image
                  </div>
                )}
              </div>

              {/* Thumbnails with "+ নিন" / "✓ ১টি" button under each photo */}
              <div className="mt-4 space-y-3">
                <div className="flex flex-wrap gap-2.5">
                  {product.images.map((img, idx) => {
                    const countForPhoto = pickedItems
                      .filter((item) => item.imageIdx === idx)
                      .reduce((s, i) => s + i.quantity, 0);
                    const isPicked = countForPhoto > 0;
                    const colorLabel = getColorLabelForImage(idx);
                    return (
                      <div key={idx} className="w-20 sm:w-22 shrink-0 flex flex-col gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setShowVideo(false);
                            setActiveImageIdx(idx);
                            setSelectedColor(colorLabel);
                          }}
                          className={`relative w-full aspect-square rounded-xl overflow-hidden border-2 bg-[#F4F4F5] cursor-pointer ${
                            isPicked
                              ? 'border-emerald-700'
                              : !showVideo && activeImageIdx === idx
                                ? 'border-[#111827]'
                                : 'border-slate-200'
                          }`}
                        >
                          <img
                            src={img}
                            alt={colorLabel}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleTogglePickPhoto(idx)}
                          disabled={product.stock <= 0}
                          className={`w-full py-1.5 px-2 text-xs font-bold rounded-lg border flex items-center justify-center gap-1 transition-colors cursor-pointer disabled:opacity-40 ${
                            isPicked
                              ? 'bg-emerald-700 text-white border-emerald-700 hover:bg-emerald-800'
                              : 'bg-white text-[#111827] border-slate-300 hover:bg-[#111827] hover:text-white'
                          }`}
                        >
                          {isPicked ? (
                            <>
                              <Check className="w-3.5 h-3.5 shrink-0" />
                              <span>
                                {lang === 'bn'
                                  ? countForPhoto > 1
                                    ? `নেওয়া হয়েছে (${countForPhoto})`
                                    : 'নেওয়া হয়েছে'
                                  : `Selected (${countForPhoto})`}
                              </span>
                            </>
                          ) : (
                            <span>{lang === 'bn' ? 'এটা নিন' : 'Take This'}</span>
                          )}
                        </button>
                      </div>
                    );
                  })}

                  {embedUrl && (
                    <button
                      type="button"
                      onClick={() => setShowVideo(true)}
                      className={`w-20 h-20 rounded-xl border flex flex-col items-center justify-center gap-1 text-xs font-semibold cursor-pointer ${
                        showVideo
                          ? 'border-[#B91C1C] bg-red-50 text-[#B91C1C]'
                          : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                      }`}
                    >
                      <PlayCircle className="w-6 h-6" />
                      <span>Video</span>
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-500">
                  {lang === 'bn'
                    ? 'ছবির নিচে "এটা নিন" ক্লিক করে একাধিক কালার ও আলাদা আলাদা সাইজ একসাথে নিতে পারবেন'
                    : 'Click "Take This" below photos to select multiple colors with separate sizes'}
                </p>

                {product.images.length > 0 && (
                  <button
                    type="button"
                    disabled={product.stock <= 0}
                    onClick={() => handleTogglePickPhoto(activeImageIdx)}
                    className={`w-full sm:w-auto px-4 py-2.5 text-xs sm:text-sm font-semibold rounded-xl border transition-colors cursor-pointer disabled:opacity-40 ${
                      isActivePhotoPicked
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-900 hover:bg-red-50 hover:border-red-300 hover:text-[#B91C1C]'
                        : 'bg-white border-slate-300 text-[#111827] hover:bg-slate-50'
                    }`}
                  >
                    {isActivePhotoPicked
                      ? lang === 'bn'
                        ? `✓ "${activePhotoLabel}" নির্বাচিত (সরাতে ক্লিক)`
                        : `✓ "${activePhotoLabel}" Selected (Click to remove)`
                      : lang === 'bn'
                        ? `+ এই ছবি/কালার (${activePhotoLabel}) অর্ডারে নিন`
                        : `+ Add this photo/color (${activePhotoLabel}) to order`}
                  </button>
                )}
              </div>
            </div>

            {/* Right: Contiguous Purchase Module */}
            <div>
              <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5 mb-2">
                <span>{catName}</span>
                {product.sku && (
                  <>
                    <span>·</span>
                    <span className="font-mono-nums">SKU: {product.sku}</span>
                  </>
                )}
              </div>

              <h1 className="text-2xl sm:text-3xl font-bold text-[#111827] leading-snug mb-3">
                {title}
              </h1>

              <div className="flex flex-wrap items-baseline gap-3 mb-2">
                <span className="text-2xl sm:text-3xl font-bold text-[#111827] font-mono-nums">
                  ৳{product.price.toLocaleString()}
                </span>
                {hasDiscount && (
                  <>
                    <span className="text-base text-slate-400 line-through font-mono-nums">
                      ৳{product.comparePrice.toLocaleString()}
                    </span>
                    <span className="text-xs font-bold text-[#B91C1C] font-mono-nums">
                      -{discountPct}%
                    </span>
                  </>
                )}
              </div>

              <p
                className={`text-xs font-bold mb-4 ${
                  product.stock > 0 ? 'text-emerald-700' : 'text-[#B91C1C]'
                }`}
              >
                {product.stock > 0
                  ? `${t(lang, 'inStock')} (${product.stock})`
                  : t(lang, 'outOfStock')}
              </p>

              {/* Size & Multi-Color Picker Controls */}
              <div className="space-y-4 border-t border-slate-200 pt-4">
                {displayColors.length > 1 && pickedItems.length === 0 && (
                  <div>
                    <p className="text-xs font-semibold text-slate-600 mb-2">
                      {lang === 'bn' ? 'কালার' : 'Color'}:{' '}
                      <span className="text-[#111827]">{selectedColor}</span>
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {displayColors.map((c, idx) => (
                        <button
                          key={`${c}-${idx}`}
                          type="button"
                          onClick={() => {
                            setSelectedColor(c);
                            if (idx < product.images.length) {
                              setShowVideo(false);
                              setActiveImageIdx(idx);
                            }
                          }}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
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
                )}

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <p className="text-xs sm:text-sm font-bold text-[#111827]">
                      {lang === 'bn' ? 'সাইজ নির্বাচন করুন' : 'Select Size'}{' '}
                      <span className="text-[#B91C1C]">*</span>
                    </p>
                    {sizes.length > 1 && (
                      <button
                        type="button"
                        onClick={handleAddActivePhotoWithNextSize}
                        className="px-3 py-1 text-xs font-bold text-[#B91C1C] border border-dashed border-[#B91C1C] rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                      >
                        {lang === 'bn' ? '+ একাধিক ভিন্ন সাইজ নিন' : '+ Add Different Sizes'}
                      </button>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {sizes.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSelectedSize(s)}
                        className={`min-w-[52px] px-4 py-2 text-xs sm:text-sm font-semibold rounded-xl border transition-colors cursor-pointer ${
                          selectedSize === s
                            ? 'bg-[#111827] text-white border-[#111827]'
                            : 'bg-white text-slate-800 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Picked Multi-Color & Independent Size Box */}
                {pickedItems.length > 0 && (
                  <div className="bg-slate-50 border border-slate-200 rounded-2xl p-3.5 sm:p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <p className="text-xs sm:text-sm font-bold text-[#111827]">
                        {lang === 'bn'
                          ? `নির্বাচিত আইটেম (${pickedItems.length} ধরন, মোট ${totalPickedPieces} পিস)`
                          : `Selected Items (${pickedItems.length} items, ${totalPickedPieces} pcs)`}
                      </p>
                      <span className="text-sm font-bold font-mono-nums text-[#111827]">
                        ৳{pickedTotalAmount.toLocaleString()}
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {pickedItems.map((item) => (
                        <div
                          key={item.uid}
                          className="bg-white border border-slate-200 rounded-xl p-3 space-y-2.5"
                        >
                          <div className="flex items-center justify-between gap-2.5">
                            <div className="flex items-center gap-3 min-w-0">
                              {item.image && (
                                <img
                                  src={item.image}
                                  alt={item.color}
                                  referrerPolicy="no-referrer"
                                  className="w-12 h-12 rounded-lg object-cover border border-slate-200 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <p className="text-xs sm:text-sm font-bold text-[#111827] truncate">
                                  {item.color}
                                </p>
                                <p className="text-xs text-slate-500 font-mono-nums">
                                  ৳{product.price.toLocaleString()} × {item.quantity} ={' '}
                                  <span className="font-bold text-[#111827]">
                                    ৳{(product.price * item.quantity).toLocaleString()}
                                  </span>
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              <div className="flex items-center border border-slate-200 rounded-lg">
                                <button
                                  type="button"
                                  onClick={() => handlePickedQtyChange(item.uid, -1)}
                                  className="px-2.5 py-1.5 text-slate-600 hover:text-[#111827] cursor-pointer"
                                >
                                  <Minus className="w-3 h-3" />
                                </button>
                                <span className="px-2 text-xs font-semibold font-mono-nums">
                                  {item.quantity}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handlePickedQtyChange(item.uid, 1)}
                                  className="px-2.5 py-1.5 text-slate-600 hover:text-[#111827] cursor-pointer"
                                >
                                  <Plus className="w-3 h-3" />
                                </button>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemovePicked(item.uid)}
                                aria-label="Remove"
                                className="p-1.5 text-slate-400 hover:text-[#B91C1C] border border-slate-200 rounded-lg cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Independent Size Picker for THIS specific photo/color */}
                          <div className="space-y-2 pt-2 border-t border-slate-100">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-xs font-bold text-[#B91C1C] mr-1">
                                {lang === 'bn' ? 'সাইজ বাছুন *:' : 'Pick Size *:'}
                              </span>
                              {sizes.map((s) => (
                                <button
                                  key={s}
                                  type="button"
                                  onClick={() => handlePickedSizeChange(item.uid, s)}
                                  className={`px-3 py-1 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                                    item.size === s
                                      ? 'bg-[#111827] text-white border-[#111827]'
                                      : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                                  }`}
                                >
                                  {s}
                                </button>
                              ))}
                            </div>

                            {sizes.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleDuplicatePhotoWithDifferentSize(item)}
                                className="px-3 py-1.5 text-xs font-bold text-[#B91C1C] border border-dashed border-[#B91C1C]/60 rounded-lg hover:bg-red-50 transition-colors cursor-pointer"
                              >
                                {lang === 'bn' ? '+ আরেকটি সাইজ' : '+ Another Size'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* Quantity & CTAs */}
                <div className="flex flex-wrap items-center gap-3 pt-2">
                  {pickedItems.length === 0 && (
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
                    }}
                    className="flex-1 min-w-[135px] min-h-[44px] touch-manipulation inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white rounded-lg disabled:opacity-40 cursor-pointer"
                    style={{ backgroundColor: settings.primaryColor || '#111827' }}
                  >
                    <ShoppingBag className="w-4 h-4" />
                    <span>
                      {pickedItems.length > 0
                        ? `${t(lang, 'addSelectedToCart')} (${totalPickedPieces})`
                        : t(lang, 'addToCart')}
                    </span>
                  </button>

                  <button
                    type="button"
                    disabled={product.stock <= 0}
                    onClick={() => {
                      onAddMultipleToCart(buildCartItems(), true);
                    }}
                    className="flex-1 sm:flex-initial min-w-[135px] min-h-[44px] touch-manipulation px-5 py-3 text-sm font-semibold text-white rounded-lg disabled:opacity-40 cursor-pointer"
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

      {/* Image Lightbox with High-Res Click-to-Zoom */}
      {lightboxOpen && product.images[activeImageIdx] && (
        <div
          onClick={() => setLightboxOpen(false)}
          className="fixed inset-0 z-[60] bg-black/92 flex items-center justify-center p-4"
        >
          <button
            type="button"
            onClick={() => setLightboxOpen(false)}
            aria-label="Close lightbox"
            className="absolute top-4 right-4 z-10 p-2 text-white hover:bg-white/15 rounded-full cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <div
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
              const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
              setLightboxZoom((prev) => ({
                active: !prev.active,
                xPct,
                yPct,
              }));
            }}
            onMouseMove={(e) => {
              if (!lightboxZoom.active || !isFinePointerDesktop()) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const xPct = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
              const yPct = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
              setLightboxZoom({ active: true, xPct, yPct });
            }}
            className={`relative overflow-hidden rounded-lg max-w-full max-h-[90vh] ${
              lightboxZoom.active ? 'cursor-zoom-out' : 'cursor-zoom-in'
            }`}
          >
            <img
              src={product.images[activeImageIdx]}
              alt={title}
              referrerPolicy="no-referrer"
              style={
                lightboxZoom.active
                  ? {
                      transform: 'scale(2.2)',
                      transformOrigin: `${lightboxZoom.xPct}% ${lightboxZoom.yPct}%`,
                    }
                  : undefined
              }
              className="max-w-full max-h-[90vh] object-contain transition-transform duration-150 ease-out select-none"
            />
          </div>
        </div>
      )}
    </section>
  );
}
