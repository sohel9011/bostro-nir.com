import { useState } from 'react';
import { ArrowLeft, CheckCircle2, Package, Search, Truck } from 'lucide-react';
import type { Language, Order } from '../types/store';

interface TrackOrderViewProps {
  lang: Language;
  initialOrderId?: string;
  initialPhone?: string;
  onBack: () => void;
}

const STEPS = ['pending', 'confirmed', 'processing', 'shipped', 'delivered'] as const;

export function TrackOrderView({
  lang,
  initialOrderId = '',
  initialPhone = '',
  onBack,
}: TrackOrderViewProps) {
  const [orderId, setOrderId] = useState(initialOrderId);
  const [phone, setPhone] = useState(initialPhone);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [order, setOrder] = useState<Order | null>(null);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const res = await fetch(
        `/api/orders/track?orderId=${encodeURIComponent(orderId.trim())}&phone=${encodeURIComponent(phone.trim())}`
      );
      const data = (await res.json()) as { order?: Order; error?: string };
      if (!res.ok || !data.order) {
        setOrder(null);
        setError(data.error || 'Order not found');
        return;
      }
      setOrder(data.order);
    } catch {
      setError('Failed to check order status');
    } finally {
      setLoading(false);
    }
  };

  const currentStepIdx = order ? STEPS.indexOf(order.status as (typeof STEPS)[number]) : -1;

  return (
    <section className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#111827] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Store'}</span>
      </button>

      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8">
        <div className="flex items-center gap-3 mb-2">
          <Package className="w-6 h-6 text-[#B91C1C]" />
          <h1 className="text-2xl font-bold text-[#111827]">
            {lang === 'bn' ? 'লাইভ অর্ডার ট্র্যাকিং' : 'Live Order Tracking'}
          </h1>
        </div>
        <p className="text-sm text-slate-500 mb-6">
          {lang === 'bn'
            ? 'আপনার অর্ডার আইডি (যেমন: BN-12345) এবং মোবাইল নম্বর দিয়ে বর্তমান অবস্থা দেখুন।'
            : 'Enter your Order ID (e.g. BN-12345) and phone number to view live delivery status.'}
        </p>

        <form onSubmit={handleTrack} className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6">
          <input
            type="text"
            required
            value={orderId}
            onChange={(e) => setOrderId(e.target.value.toUpperCase())}
            placeholder="Order ID (BN-...)"
            className="px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums uppercase focus:outline-none focus:border-[#111827]"
          />
          <input
            type="tel"
            required
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            placeholder={lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone Number'}
            className="px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? '...' : lang === 'bn' ? 'ট্র্যাক করুন' : 'Track'}</span>
          </button>
        </form>

        {error && (
          <p className="text-sm text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
            {error}
          </p>
        )}

        {order && (
          <div className="border-t border-slate-200 pt-6 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <p className="text-xs text-slate-500">Order ID</p>
                <p className="text-lg font-bold font-mono-nums text-[#111827]">{order.id}</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Status</p>
                <p className="text-sm font-bold uppercase text-[#B91C1C]">{order.status}</p>
              </div>
              {order.steadfastTrackingCode && (
                <div>
                  <p className="text-xs text-slate-500 flex items-center gap-1">
                    <Truck className="w-3.5 h-3.5" /> Steadfast Tracking
                  </p>
                  <p className="text-sm font-bold font-mono-nums text-[#111827]">
                    {order.steadfastTrackingCode} ({order.steadfastStatus})
                  </p>
                </div>
              )}
            </div>

            {order.status !== 'cancelled' && (
              <div className="grid grid-cols-5 gap-2">
                {STEPS.map((st, idx) => {
                  const done = currentStepIdx >= idx;
                  return (
                    <div key={st} className="text-center">
                      <div
                        className={`h-2 rounded-full mb-2 ${
                          done ? 'bg-[#111827]' : 'bg-slate-200'
                        }`}
                      />
                      <span
                        className={`text-[11px] font-semibold capitalize ${
                          done ? 'text-[#111827]' : 'text-slate-400'
                        }`}
                      >
                        {st}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm space-y-2">
              <div className="flex items-center gap-2 font-semibold text-[#111827]">
                <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                <span>{order.customerName}</span>
                <span className="text-slate-400">·</span>
                <span className="font-mono-nums">{order.district}</span>
              </div>
              <p className="text-xs text-slate-600">{order.address}</p>
              <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-[#111827]">
                <span>{lang === 'bn' ? 'সর্বমোট বিল' : 'Total Bill'}</span>
                <span className="font-mono-nums">৳{order.total.toLocaleString()}</span>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
