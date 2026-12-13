import { useEffect, useState } from 'react';
import { ArrowLeft, CheckCircle2, Package, Search, Truck } from 'lucide-react';
import { collection, getDocs, limit, query as fsQuery, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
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
  const [query, setQuery] = useState(initialOrderId || initialPhone || '');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);

  const matchOrderByQuery = (ord: Order, clean: string): boolean => {
    const upper = clean.toUpperCase();
    const qDigits = clean.replace(/\D/g, '');
    if (ord.id.toUpperCase() === upper) return true;
    if (ord.steadfastTrackingCode?.trim().toUpperCase() === upper) return true;
    if (ord.steadfastConsignmentId?.trim().toUpperCase() === upper) return true;
    if (qDigits.length >= 6) {
      const sDigits = ord.phone.replace(/\D/g, '');
      if (
        sDigits === qDigits ||
        sDigits.slice(-10) === qDigits.slice(-10) ||
        sDigits.endsWith(qDigits)
      ) {
        return true;
      }
    }
    return false;
  };

  const fetchOrders = async (searchValue: string) => {
    const clean = searchValue.trim();
    if (!clean) return;
    setError('');
    setLoading(true);
    try {
      let apiHandled = false;
      try {
        const res = await fetch(`/api/orders/track?q=${encodeURIComponent(clean)}`);
        const isJson = res.headers.get('content-type')?.includes('application/json');
        if (isJson) {
          apiHandled = true;
          const data = (await res.json()) as { order?: Order; orders?: Order[]; error?: string };
          const list = data.orders && data.orders.length > 0 ? data.orders : data.order ? [data.order] : [];
          if (res.ok && list.length > 0) {
            setOrders(list);
            return;
          }
          if (!res.ok && res.status === 400) {
            setOrders([]);
            setError(data.error || '');
            return;
          }
        }
      } catch {
        // Static host fallback below
      }

      // Fallback: check local recent orders + authenticated customer Firestore orders
      const matched: Order[] = [];
      try {
        const raw = localStorage.getItem('bostronir_recent_orders');
        const localOrders = raw ? (JSON.parse(raw) as Order[]) : [];
        for (const o of localOrders) {
          if (matchOrderByQuery(o, clean)) matched.push(o);
        }
      } catch {
        // ignore localStorage error
      }

      const currentUser = auth.currentUser;
      if (currentUser && currentUser.emailVerified) {
        try {
          const snap = await getDocs(
            fsQuery(collection(db, 'orders'), where('userId', '==', currentUser.uid), limit(25))
          );
          for (const d of snap.docs) {
            const ord = d.data() as Order;
            if (matchOrderByQuery(ord, clean) && !matched.some((m) => m.id === ord.id)) {
              matched.push(ord);
            }
          }
        } catch {
          // ignore
        }
      }

      if (matched.length > 0) {
        setOrders(matched);
        return;
      }

      setOrders([]);
      setError(
        apiHandled
          ? lang === 'bn'
            ? 'কোনো অর্ডার পাওয়া যায়নি। নম্বর বা ট্র্যাকিং আইডি যাচাই করুন।'
            : 'Order not found. Please check your phone number or tracking ID.'
          : lang === 'bn'
            ? 'এই নম্বর বা ট্র্যাকিং আইডিতে কোনো অর্ডার পাওয়া যায়নি।'
            : 'No order found for this phone number or tracking ID.'
      );
    } catch {
      setError(
        lang === 'bn'
          ? 'অর্ডার তথ্য আনতে সমস্যা হয়েছে।'
          : 'Failed to check order status'
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const initial = (initialOrderId || initialPhone || '').trim();
    if (initial) {
      setQuery(initial);
      fetchOrders(initial);
    }
  }, [initialOrderId, initialPhone]);

  const handleTrack = async (e: React.FormEvent) => {
    e.preventDefault();
    await fetchOrders(query);
  };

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

      <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <Package className="w-6 h-6 text-[#B91C1C]" />
          <h1 className="text-2xl font-bold text-[#111827]">
            {lang === 'bn' ? 'লাইভ অর্ডার ট্র্যাকিং' : 'Live Order Tracking'}
          </h1>
        </div>
        <p className="text-sm text-slate-500 mb-6">
          {lang === 'bn'
            ? 'আপনার মোবাইল নম্বর অথবা অর্ডার / কুরিয়ার ট্র্যাকিং আইডি—যেকোনো একটি দিয়েই বর্তমান আপডেট জানুন।'
            : 'Enter either your Phone Number, Order ID (BN-...), or Courier Tracking ID to check live status.'}
        </p>

        <form onSubmit={handleTrack} className="flex flex-col sm:flex-row gap-3 mb-6">
          <input
            type="text"
            required
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={
              lang === 'bn'
                ? 'মোবাইল নম্বর অথবা অর্ডার / ট্র্যাকিং আইডি (যেমন: 017... বা BN-12345)'
                : 'Phone Number or Order / Tracking ID (e.g. 017... or BN-12345)'
            }
            className="flex-1 px-4 py-2.5 text-sm border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
          />
          <button
            type="submit"
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-slate-800 cursor-pointer shrink-0"
          >
            <Search className="w-4 h-4" />
            <span>{loading ? '...' : lang === 'bn' ? 'ট্র্যাক করুন' : 'Track Order'}</span>
          </button>
        </form>

        {error && (
          <p className="text-sm text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-3 mb-4">
            {error}
          </p>
        )}

        {orders.length > 0 && (
          <div className="space-y-6">
            {orders.length > 1 && (
              <p className="text-xs font-semibold text-slate-500">
                {lang === 'bn'
                  ? `মোট ${orders.length}টি অর্ডার পাওয়া গেছে`
                  : `Found ${orders.length} orders`}
              </p>
            )}

            {orders.map((order) => {
              const currentStepIdx = STEPS.indexOf(order.status as (typeof STEPS)[number]);
              return (
                <div key={order.id} className="border border-slate-200 rounded-xl p-5 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="text-xs text-slate-500">Order ID</p>
                      <p className="text-lg font-bold font-mono-nums text-[#111827]">{order.id}</p>
                      <p className="text-[11px] text-slate-400">
                        {new Date(order.createdAt).toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs text-slate-500">Status</p>
                      <p className="text-sm font-bold uppercase text-[#B91C1C]">{order.status}</p>
                    </div>
                    {(order.steadfastTrackingCode || order.steadfastConsignmentId || order.steadfastStatus) && (
                      <div>
                        <p className="text-xs text-slate-500 flex items-center gap-1">
                          <Truck className="w-3.5 h-3.5" />{' '}
                          {lang === 'bn' ? 'কুরিয়ার ট্র্যাকিং' : 'Courier Tracking'}
                        </p>
                        <p className="text-sm font-bold font-mono-nums text-[#111827]">
                          {order.steadfastTrackingCode || order.steadfastConsignmentId || 'Updated'}
                          {order.steadfastStatus ? ` (${order.steadfastStatus})` : ''}
                        </p>
                      </div>
                    )}
                  </div>

                  {order.status !== 'cancelled' ? (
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
                  ) : (
                    <div className="bg-red-50 border border-red-200 text-[#B91C1C] text-xs font-semibold rounded-lg p-3">
                      {lang === 'bn' ? 'এই অর্ডারটি বাতিল করা হয়েছে।' : 'This order has been cancelled.'}
                    </div>
                  )}

                  {/* Ordered Items with Images */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-slate-500">
                      {lang === 'bn' ? 'অর্ডারকৃত পণ্যসমূহ' : 'Ordered Items'}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {order.items.map((it, idx) => (
                        <div
                          key={idx}
                          className="flex items-center gap-3 p-2.5 bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          {it.image && (
                            <img
                              src={it.image}
                              alt=""
                              referrerPolicy="no-referrer"
                              className="w-12 h-12 rounded-md object-cover border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1">
                            <p className="text-xs font-semibold text-[#111827] truncate">
                              {lang === 'bn' ? it.titleBn : it.titleEn}
                            </p>
                            <p className="text-[11px] text-slate-500">
                              {it.color} · {lang === 'bn' ? 'সাইজ:' : 'Size:'} {it.size} × {it.quantity}
                            </p>
                            <p className="text-xs font-bold font-mono-nums text-[#111827]">
                              ৳{(it.price * it.quantity).toLocaleString()}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 text-sm space-y-2">
                    <div className="flex items-center gap-2 font-semibold text-[#111827]">
                      <CheckCircle2 className="w-4 h-4 text-emerald-700" />
                      <span>{order.customerName}</span>
                      <span className="text-slate-400">·</span>
                      <span className="font-mono-nums">{[order.thana, order.district].filter(Boolean).join(', ')}</span>
                    </div>
                    <p className="text-xs text-slate-600">{order.address}</p>
                    <div className="pt-2 border-t border-slate-200 flex justify-between font-bold text-[#111827]">
                      <span>{lang === 'bn' ? 'সর্বমোট বিল' : 'Total Bill'}</span>
                      <span className="font-mono-nums">৳{order.total.toLocaleString()}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
