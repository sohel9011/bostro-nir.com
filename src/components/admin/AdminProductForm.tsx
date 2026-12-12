import { useState } from 'react';
import { ImagePlus, Plus, Trash2 } from 'lucide-react';
import type { Category, Language, Product, ProductSection } from '../../types/store';
import { SECTION_LABELS } from '../../data/i18n';
import { compressImageToDataUrl } from '../../lib/imageUtils';

interface AdminProductFormProps {
  lang: Language;
  categories: Category[];
  products?: Product[];
  editingProduct: Product | null;
  onSave: (product: Product) => Promise<void>;
  onCancelEdit: () => void;
}

function generateNextSku(products: Product[], excludeId = ''): string {
  let maxNum = 0;
  const used = new Set<string>();
  for (const p of products) {
    if (excludeId && p.id === excludeId) continue;
    const s = String(p.sku || '').trim().toUpperCase();
    if (s) used.add(s);
    const m = s.match(/^BN-(?:[A-Z]+-)?(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  let nextNum = Math.max(
    maxNum + 1,
    products.filter((p) => !excludeId || p.id !== excludeId).length + 1
  );
  let candidate = `BN-${String(nextNum).padStart(3, '0')}`;
  while (used.has(candidate)) {
    nextNum += 1;
    candidate = `BN-${String(nextNum).padStart(3, '0')}`;
  }
  return candidate;
}

const ALL_SECTIONS: ProductSection[] = [
  'new_arrivals',
  'best_sellers',
  'special',
  'featured',
  'trending',
  'discount_deals',
  'you_may_like',
];

export function AdminProductForm({
  lang,
  categories,
  products = [],
  editingProduct,
  onSave,
  onCancelEdit,
}: AdminProductFormProps) {
  // Strictly NO dummy/default price, stock, sizes, or colors on new product creation
  const [titleBn, setTitleBn] = useState(editingProduct?.titleBn || '');
  const [titleEn, setTitleEn] = useState(editingProduct?.titleEn || '');
  const [categoryId, setCategoryId] = useState(editingProduct?.categoryId || '');
  const [price, setPrice] = useState(editingProduct ? String(editingProduct.price) : '');
  const [comparePrice, setComparePrice] = useState(
    editingProduct && editingProduct.comparePrice > 0 ? String(editingProduct.comparePrice) : ''
  );
  const [stock, setStock] = useState(editingProduct ? String(editingProduct.stock) : '');
  const [sku, setSku] = useState(
    () => (editingProduct?.sku && editingProduct.sku.trim()) || generateNextSku(products, editingProduct?.id || '')
  );
  const [sizesInput, setSizesInput] = useState(editingProduct?.sizes.join(', ') || '');
  const [colorsInput, setColorsInput] = useState(editingProduct?.colors.join(', ') || '');
  const [images, setImages] = useState<string[]>(editingProduct?.images || []);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState(editingProduct?.youtubeUrl || '');
  const [descriptionBn, setDescriptionBn] = useState(editingProduct?.descriptionBn || '');
  const [descriptionEn, setDescriptionEn] = useState(editingProduct?.descriptionEn || '');
  const [sections, setSections] = useState<ProductSection[]>(editingProduct?.sections || []);
  const [badgeText, setBadgeText] = useState(editingProduct?.badgeText || '');
  const [active, setActive] = useState(editingProduct ? editingProduct.active : true);

  const [compressing, setCompressing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');

  const handleFilesUpload = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setCompressing(true);
    setFormError('');
    try {
      const remaining = Math.max(0, 8 - images.length);
      const selected = Array.from(files).slice(0, remaining);
      const compressed = await Promise.all(
        selected.map((file) => compressImageToDataUrl(file, 800, 0.78))
      );
      setImages((prev) => [...prev, ...compressed].slice(0, 8));
    } catch {
      setFormError('Failed to process uploaded image(s)');
    } finally {
      setCompressing(false);
    }
  };

  const handleAddImageUrl = () => {
    const clean = imageUrlInput.trim();
    if (!clean) return;
    if (!/^https?:\/\//i.test(clean) && !clean.startsWith('/')) {
      setFormError('Please enter a valid http/https image URL');
      return;
    }
    setImages((prev) => [...prev, clean].slice(0, 8));
    setImageUrlInput('');
  };

  const toggleSection = (sec: ProductSection) => {
    setSections((prev) =>
      prev.includes(sec) ? prev.filter((s) => s !== sec) : [...prev, sec]
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');

    const numPrice = Number(price);
    const numCompare = comparePrice.trim() ? Number(comparePrice) : 0;
    const numStock = Number(stock);

    if (!titleBn.trim() && !titleEn.trim()) {
      setFormError(lang === 'bn' ? 'প্রোডাক্টের নাম লিখুন।' : 'Product title is required.');
      return;
    }
    if (!categoryId) {
      setFormError(lang === 'bn' ? 'ক্যাটাগরি নির্বাচন করুন।' : 'Please select a category.');
      return;
    }
    if (Number.isNaN(numPrice) || numPrice <= 0) {
      setFormError(lang === 'bn' ? 'সঠিক বিক্রয়মূল্য লিখুন।' : 'Enter a valid selling price.');
      return;
    }
    if (Number.isNaN(numStock) || numStock < 0) {
      setFormError(lang === 'bn' ? 'সঠিক স্টক সংখ্যা লিখুন।' : 'Enter a valid stock count.');
      return;
    }
    if (images.length === 0) {
      setFormError(lang === 'bn' ? 'কমপক্ষে ১টি প্রোডাক্ট ছবি যোগ করুন।' : 'Upload at least 1 product image.');
      return;
    }

    const cat = categories.find((c) => c.id === categoryId);
    const finalTitleBn = titleBn.trim() || titleEn.trim();
    const finalTitleEn = titleEn.trim() || titleBn.trim();
    const id = editingProduct?.id || `prod-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const slug =
      (finalTitleEn || id)
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '') || id;

    const parsedSizes = sizesInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 15);
    const parsedColors = colorsInput
      .split(',')
      .map((c) => c.trim())
      .filter(Boolean)
      .slice(0, 15);

    const product: Product = {
      id,
      titleBn: finalTitleBn,
      titleEn: finalTitleEn,
      slug,
      categoryId,
      categoryNameBn: cat?.nameBn || '',
      categoryNameEn: cat?.nameEn || '',
      price: numPrice,
      comparePrice: numCompare,
      stock: numStock,
      sku: sku.trim() || generateNextSku(products, editingProduct?.id || ''),
      sizes: parsedSizes,
      colors: parsedColors,
      images,
      youtubeUrl: youtubeUrl.trim(),
      descriptionBn: descriptionBn.trim(),
      descriptionEn: descriptionEn.trim(),
      sections,
      badgeText: badgeText.trim(),
      active,
      createdAt: editingProduct?.createdAt,
      updatedAt: new Date().toISOString(),
    };

    setSaving(true);
    try {
      await onSave(product);
      if (!editingProduct) {
        // Reset completely blank after publish, advancing serial SKU automatically
        setTitleBn('');
        setTitleEn('');
        setCategoryId('');
        setPrice('');
        setComparePrice('');
        setStock('');
        setSku(generateNextSku([product, ...products]));
        setSizesInput('');
        setColorsInput('');
        setImages([]);
        setYoutubeUrl('');
        setDescriptionBn('');
        setDescriptionEn('');
        setSections([]);
        setBadgeText('');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 space-y-6">
      <div className="flex items-center justify-between border-b border-slate-200 pb-4">
        <div>
          <h2 className="text-lg font-bold text-[#111827]">
            {editingProduct
              ? lang === 'bn'
                ? 'প্রোডাক্ট এডিট করুন'
                : 'Edit Product'
              : lang === 'bn'
                ? 'নতুন প্রোডাক্ট যোগ করুন (ম্যানুয়াল এন্ট্রি)'
                : 'Add New Product (Manual Entry)'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {lang === 'bn'
              ? 'সব তথ্য ও ছবি নিজ হাতে পূরণ করে পাবলিশ করুন — কোনো ডামি বা ডিফল্ট ডাটা থাকবে না।'
              : 'Fill all fields and upload compressed portable photos manually before publishing.'}
          </p>
        </div>
        {editingProduct && (
          <button
            type="button"
            onClick={onCancelEdit}
            className="text-xs font-semibold text-slate-600 hover:text-[#111827] cursor-pointer"
          >
            {lang === 'bn' ? 'নতুন ফর্মে ফিরে যান' : 'Cancel Edit'}
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'প্রোডাক্টের নাম (বাংলা) *' : 'Product Title (Bangla) *'}
          </label>
          <input
            type="text"
            value={titleBn}
            onChange={(e) => setTitleBn(e.target.value)}
            placeholder="যেমন: প্রিমিয়াম চিনো ট্রাউজার"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'প্রোডাক্টের নাম (ইংরেজি)' : 'Product Title (English)'}
          </label>
          <input
            type="text"
            value={titleEn}
            onChange={(e) => setTitleEn(e.target.value)}
            placeholder="e.g. Premium Stretch Chino Trouser"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'ক্যাটাগরি *' : 'Category *'}
          </label>
          <select
            required
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#111827]"
          >
            <option value="">{lang === 'bn' ? '-- নির্বাচন করুন --' : '-- Select --'}</option>
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.nameBn} ({cat.nameEn})
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'বিক্রয়মূল্য (৳) *' : 'Selling Price (৳) *'}
          </label>
          <input
            type="number"
            min="1"
            required
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="৳"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'পূর্বের দাম (৳)' : 'Compare Price (৳)'}
          </label>
          <input
            type="number"
            min="0"
            value={comparePrice}
            onChange={(e) => setComparePrice(e.target.value)}
            placeholder="৳"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
          />
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'স্টক পরিমাণ *' : 'Stock Qty *'}
          </label>
          <input
            type="number"
            min="0"
            required
            value={stock}
            onChange={(e) => setStock(e.target.value)}
            placeholder="0"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'সাইজ (কমা দিয়ে লিখুন)' : 'Sizes (comma separated)'}
          </label>
          <input
            type="text"
            value={sizesInput}
            onChange={(e) => setSizesInput(e.target.value)}
            placeholder="M, L, XL, XXL"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'কালার (কমা দিয়ে লিখুন)' : 'Colors (comma separated)'}
          </label>
          <input
            type="text"
            value={colorsInput}
            onChange={(e) => setColorsInput(e.target.value)}
            placeholder="Black, Navy, Olive"
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'SKU (অটো সিরিয়াল)' : 'SKU (Auto Serial)'}
          </label>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={sku}
              onChange={(e) => setSku(e.target.value)}
              placeholder="BN-001"
              className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
            />
            <button
              type="button"
              onClick={() => setSku(generateNextSku(products, editingProduct?.id || ''))}
              className="px-3 py-2 text-xs font-semibold border border-slate-200 rounded-lg bg-slate-50 hover:bg-slate-100 text-[#111827] shrink-0 cursor-pointer"
            >
              {lang === 'bn' ? 'অটো' : 'Auto'}
            </button>
          </div>
        </div>
      </div>

      {/* Multi-Photo Upload (Compact Portable Format) */}
      <div className="border border-slate-200 rounded-xl p-4 space-y-3 bg-slate-50/50">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-bold text-[#111827]">
              {lang === 'bn'
                ? `প্রোডাক্ট ছবি (${images.length}/8) — পোর্টেবল কমপ্যাক্ট ফরম্যাট`
                : `Product Photos (${images.length}/8) — Compact Portable Upload`}
            </p>
            <p className="text-[11px] text-slate-500">
              {lang === 'bn'
                ? 'একাধিক ছবি একসাথে সিলেক্ট করলে অটো-কমপ্রেস হয়ে ক্লাউডে সেভ হবে।'
                : 'Selected photos are auto-compressed for instant loading across all devices.'}
            </p>
          </div>

          <label className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg hover:bg-slate-800 cursor-pointer">
            <ImagePlus className="w-4 h-4" />
            <span>{compressing ? '...' : lang === 'bn' ? 'ছবি আপলোড করুন' : 'Upload Photos'}</span>
            <input
              type="file"
              accept="image/*"
              multiple
              onChange={(e) => handleFilesUpload(e.target.files)}
              className="hidden"
            />
          </label>
        </div>

        <div className="flex gap-2">
          <input
            type="url"
            value={imageUrlInput}
            onChange={(e) => setImageUrlInput(e.target.value)}
            placeholder="https://... (Optional direct image URL)"
            className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none"
          />
          <button
            type="button"
            onClick={handleAddImageUrl}
            className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold border border-slate-200 bg-white rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add URL</span>
          </button>
        </div>

        {images.length > 0 && (
          <div className="grid grid-cols-4 sm:grid-cols-8 gap-2.5 pt-1">
            {images.map((img, idx) => (
              <div
                key={idx}
                className="relative aspect-square rounded-lg overflow-hidden border border-slate-200 bg-white"
              >
                <img src={img} alt="" className="w-full h-full object-cover" />
                <button
                  type="button"
                  onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                  className="absolute top-1 right-1 p-1 bg-black/70 text-white rounded-full hover:bg-[#B91C1C] cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Storefront Sections */}
      <div>
        <label className="block text-xs font-semibold text-slate-600 mb-2">
          {lang === 'bn' ? 'হোমপেইজ সেকশন নির্বাচন' : 'Homepage Sections'}
        </label>
        <div className="flex flex-wrap gap-2">
          {ALL_SECTIONS.map((sec) => {
            const selected = sections.includes(sec);
            return (
              <button
                key={sec}
                type="button"
                onClick={() => toggleSection(sec)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                  selected
                    ? 'bg-[#111827] text-white border-[#111827]'
                    : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                }`}
              >
                {SECTION_LABELS[sec][lang]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'ইউটিউব ভিডিও লিংক (ঐচ্ছিক)' : 'YouTube Video URL (Optional)'}
          </label>
          <input
            type="url"
            value={youtubeUrl}
            onChange={(e) => setYoutubeUrl(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
        <div className="flex items-end pb-2">
          <label className="inline-flex items-center gap-2 text-sm font-medium text-[#111827] cursor-pointer">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="w-4 h-4 accent-[#111827]"
            />
            <span>{lang === 'bn' ? 'স্টোরফ্রন্টে পাবলিশ ও সক্রিয় রাখুন' : 'Published & Active on Storefront'}</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'বিস্তারিত বিবরণ (বাংলা)' : 'Description (Bangla)'}
          </label>
          <textarea
            rows={3}
            value={descriptionBn}
            onChange={(e) => setDescriptionBn(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            {lang === 'bn' ? 'বিস্তারিত বিবরণ (ইংরেজি)' : 'Description (English)'}
          </label>
          <textarea
            rows={3}
            value={descriptionEn}
            onChange={(e) => setDescriptionEn(e.target.value)}
            className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
          />
        </div>
      </div>

      {formError && (
        <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-3">
          {formError}
        </p>
      )}

      <div className="flex justify-end gap-3 pt-2">
        <button
          type="submit"
          disabled={saving || compressing}
          className="px-6 py-2.5 text-sm font-semibold text-white bg-[#B91C1C] rounded-lg hover:bg-red-700 disabled:opacity-50 cursor-pointer"
        >
          {saving
            ? '...'
            : editingProduct
              ? lang === 'bn'
                ? 'আপডেট সেভ করুন'
                : 'Save Product Changes'
              : lang === 'bn'
                ? 'প্রোডাক্ট পাবলিশ করুন'
                : 'Publish Product'}
        </button>
      </div>
    </form>
  );
}
