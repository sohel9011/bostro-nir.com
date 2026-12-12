import { ArrowLeft, Trash2 } from 'lucide-react';
import type { Language, Product } from '../types/store';

interface CompareModalProps {
  open: boolean;
  products: Product[];
  lang: Language;
  onClose: () => void;
  onRemove: (id: string) => void;
  onOpenProduct: (p: Product) => void;
}

export function CompareModal({
  open,
  products,
  lang,
  onClose,
  onRemove,
  onOpenProduct,
}: CompareModalProps) {
  if (!open) return null;

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <button
        type="button"
        onClick={onClose}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#111827] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Store'}</span>
      </button>

      <div className="bg-white border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
          <h1 className="text-lg font-bold text-[#111827]">
            {lang === 'bn' ? 'পণ্য তুলনা' : 'Compare Products'}
          </h1>
        </div>

        <div className="p-6 overflow-x-auto">
          {products.length === 0 ? (
            <p className="text-sm text-slate-500 text-center py-8">
              {lang === 'bn' ? 'তুলনার জন্য কোনো পণ্য নেই।' : 'No products added to compare.'}
            </p>
          ) : (
            <table className="w-full text-sm text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="py-3 pr-4 text-xs font-semibold text-slate-500 w-32">
                    {lang === 'bn' ? 'বৈশিষ্ট্য' : 'Feature'}
                  </th>
                  {products.map((p) => (
                    <th key={p.id} className="py-3 px-4 min-w-[180px]">
                      <div className="flex items-start justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            onOpenProduct(p);
                          }}
                          className="font-bold text-[#111827] hover:text-[#B91C1C] text-left cursor-pointer"
                        >
                          {lang === 'bn' ? p.titleBn : p.titleEn}
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemove(p.id)}
                          className="text-slate-400 hover:text-[#B91C1C] cursor-pointer"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                <tr>
                  <td className="py-3 pr-4 text-xs text-slate-500">
                    {lang === 'bn' ? 'মূল্য' : 'Price'}
                  </td>
                  {products.map((p) => (
                    <td key={p.id} className="py-3 px-4 font-bold font-mono-nums text-[#111827]">
                      ৳{p.price.toLocaleString()}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 text-xs text-slate-500">
                    {lang === 'bn' ? 'ক্যাটাগরি' : 'Category'}
                  </td>
                  {products.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-slate-700">
                      {lang === 'bn' ? p.categoryNameBn : p.categoryNameEn}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 text-xs text-slate-500">
                    {lang === 'bn' ? 'সাইজ' : 'Sizes'}
                  </td>
                  {products.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-slate-700">
                      {p.sizes.join(', ') || 'Free'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 text-xs text-slate-500">
                    {lang === 'bn' ? 'কালার' : 'Colors'}
                  </td>
                  {products.map((p) => (
                    <td key={p.id} className="py-3 px-4 text-slate-700">
                      {p.colors.join(', ') || 'Standard'}
                    </td>
                  ))}
                </tr>
                <tr>
                  <td className="py-3 pr-4 text-xs text-slate-500">
                    {lang === 'bn' ? 'স্টক' : 'Stock'}
                  </td>
                  {products.map((p) => (
                    <td key={p.id} className="py-3 px-4 font-mono-nums text-slate-700">
                      {p.stock}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          )}
        </div>
      </div>
    </section>
  );
}
