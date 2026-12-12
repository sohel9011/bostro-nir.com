import { Minus, Plus, ShoppingBag, Trash2, X } from 'lucide-react';
import type { CartItem, Language, SiteSettings } from '../types/store';
import { t } from '../data/i18n';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  lang: Language;
  settings: SiteSettings;
  onClose: () => void;
  onUpdateQty: (key: string, delta: number) => void;
  onRemoveItem: (key: string) => void;
  onProceedCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  lang,
  settings,
  onClose,
  onUpdateQty,
  onRemoveItem,
  onProceedCheckout,
}: CartDrawerProps) {
  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const threshold = settings.freeDeliveryThreshold || 4000;
  const remainingForFree = Math.max(0, threshold - subtotal);

  return (
    <div className="fixed inset-0 z-50 flex justify-end no-print">
      <div className="fixed inset-0 bg-black/50" onClick={onClose} />
      <aside className="relative w-full max-w-md bg-white h-full flex flex-col shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-[#111827]" />
            <h2 className="text-base font-bold text-[#111827]">
              {t(lang, 'cart')} ({items.reduce((s, i) => s + i.quantity, 0)})
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close bag"
            className="p-1.5 text-slate-500 hover:text-[#111827] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Free Delivery Progress */}
        {threshold > 0 && (
          <div className="px-5 py-2.5 bg-slate-50 border-b border-slate-200 text-xs text-slate-700">
            {remainingForFree > 0 ? (
              <span>
                {lang === 'bn'
                  ? `ফ্রি ডেলিভারি পেতে আর ৳${remainingForFree.toLocaleString()} যোগ করুন`
                  : `Add ৳${remainingForFree.toLocaleString()} more for free delivery`}
              </span>
            ) : (
              <span className="font-semibold text-emerald-700">
                {lang === 'bn'
                  ? 'আপনার অর্ডারে ফ্রি ডেলিভারি আনলক হয়েছে!'
                  : 'You unlocked FREE nationwide delivery!'}
              </span>
            )}
          </div>
        )}

        {/* Items */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {items.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="w-10 h-10 text-slate-300 mb-3" />
              <p className="text-sm font-medium text-slate-600">
                {lang === 'bn' ? 'আপনার শপিং ব্যাগ খালি' : 'Your shopping bag is empty'}
              </p>
            </div>
          ) : (
            items.map((item) => (
              <div
                key={item.key}
                className="flex gap-3.5 pb-4 border-b border-slate-100 last:border-b-0"
              >
                <div className="w-20 h-20 rounded-lg bg-[#F4F4F5] overflow-hidden shrink-0 border border-slate-200">
                  {item.image ? (
                    <img
                      src={item.image}
                      alt={lang === 'bn' ? item.titleBn : item.titleEn}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-slate-400">
                      Item
                    </div>
                  )}
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-2">
                    <h4 className="text-sm font-semibold text-[#111827] truncate">
                      {lang === 'bn' ? item.titleBn : item.titleEn}
                    </h4>
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.key)}
                      aria-label="Remove item"
                      className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                  <p className="text-xs text-slate-500 mt-0.5">
                    {item.color} · {item.size}
                  </p>
                  <div className="flex items-center justify-between mt-3">
                    <div className="flex items-center border border-slate-200 rounded-md">
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.key, -1)}
                        className="px-2 py-1 text-slate-600 hover:text-[#111827] cursor-pointer"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                      <span className="px-2.5 text-xs font-semibold font-mono-nums">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => onUpdateQty(item.key, 1)}
                        className="px-2 py-1 text-slate-600 hover:text-[#111827] cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <span className="text-sm font-bold text-[#111827] font-mono-nums">
                      ৳{(item.price * item.quantity).toLocaleString()}
                    </span>
                  </div>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Footer */}
        {items.length > 0 && (
          <div className="p-5 border-t border-slate-200 bg-white space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-600">{t(lang, 'subtotal')}</span>
              <span className="text-lg font-bold text-[#111827] font-mono-nums">
                ৳{subtotal.toLocaleString()}
              </span>
            </div>
            <button
              type="button"
              onClick={onProceedCheckout}
              className="w-full py-3 text-sm font-semibold text-white rounded-lg transition-colors cursor-pointer"
              style={{ backgroundColor: settings.accentColor || '#B91C1C' }}
            >
              {t(lang, 'checkout')}
            </button>
          </div>
        )}
      </aside>
    </div>
  );
}
