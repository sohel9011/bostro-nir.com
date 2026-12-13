import { useState } from 'react';
import { ArrowLeft, Check, Copy, Download, Printer, CheckCircle2 } from 'lucide-react';
import type {
  CartItem,
  Language,
  Order,
  PaymentMethod,
  SiteSettings,
} from '../types/store';
import { BANGLADESH_DISTRICTS } from '../data/bangladesh';
import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import { t } from '../data/i18n';
import { downloadOrderInvoiceHtml } from '../lib/invoiceDownload';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { doc, serverTimestamp, setDoc } from 'firebase/firestore';

interface CheckoutModalProps {
  open: boolean;
  items: CartItem[];
  lang: Language;
  settings: SiteSettings;
  onClose: () => void;
  onOrderSuccess: (order: Order) => void;
  onGoToTrack: (orderId: string, phone: string) => void;
}

export function CheckoutModal({
  open,
  items,
  lang,
  settings,
  onClose,
  onOrderSuccess,
  onGoToTrack,
}: CheckoutModalProps) {
  const [customerName, setCustomerName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [district, setDistrict] = useState('');
  const [thana, setThana] = useState('');
  const [address, setAddress] = useState('');
  const [note, setNote] = useState('');

  const [couponCode, setCouponCode] = useState('');
  const [appliedCoupon, setAppliedCoupon] = useState<{ code: string; discount: number } | null>(null);
  const [couponError, setCouponError] = useState('');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('cod');
  const [trxId, setTrxId] = useState('');
  const [copiedField, setCopiedField] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [completedOrder, setCompletedOrder] = useState<Order | null>(null);

  if (!open) return null;

  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0);
  const districtObj = BANGLADESH_DISTRICTS.find((d) => d.en === district);
  const isDhaka = districtObj ? districtObj.isDhaka : false;
  const baseDelivery = !district ? 0 : isDhaka ? settings.deliveryDhaka : settings.deliveryOutside;
  const deliveryFee =
    !district
      ? 0
      : settings.freeDeliveryThreshold > 0 && subtotal >= settings.freeDeliveryThreshold
        ? 0
        : baseDelivery;
  const discount = appliedCoupon ? appliedCoupon.discount : 0;
  const total = Math.max(0, subtotal - discount + deliveryFee);

  const handleCopy = async (label: string, val: string) => {
    try {
      await navigator.clipboard.writeText(val);
      setCopiedField(label);
      setTimeout(() => setCopiedField(''), 1800);
    } catch {
      // ignore clipboard restrictions
    }
  };

  const handleApplyCoupon = async () => {
    setCouponError('');
    const clean = couponCode.trim().toUpperCase();
    if (!clean) return;
    try {
      const res = await fetch('/api/coupons/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: clean, subtotal }),
      });
      const isJson = res.headers.get('content-type')?.includes('application/json');
      if (isJson) {
        const data = (await res.json()) as {
          valid?: boolean;
          code?: string;
          discount?: number;
          error?: string;
        };
        if (!res.ok || !data.valid) {
          setAppliedCoupon(null);
          setCouponError(data.error || 'Invalid coupon');
          return;
        }
        setAppliedCoupon({ code: data.code || clean, discount: data.discount || 0 });
        return;
      }
      setCouponError(lang === 'bn' ? 'কুপন যাচাই করা যায়নি।' : 'Coupon could not be verified');
    } catch {
      setCouponError('Failed to verify coupon');
    }
  };

  const saveOrderLocally = (order: Order) => {
    try {
      const raw = localStorage.getItem('bostronir_recent_orders');
      const prev = raw ? (JSON.parse(raw) as Order[]) : [];
      const next = [order, ...prev.filter((o) => o.id !== order.id)].slice(0, 25);
      localStorage.setItem('bostronir_recent_orders', JSON.stringify(next));
    } catch {
      // ignore storage errors
    }
  };

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    const cleanName = customerName.trim();
    const cleanPhone = phone.trim();
    const cleanThana = thana.trim();
    const cleanAddress = address.trim();
    if (!district || cleanThana.length < 2) {
      setErrorMsg(
        lang === 'bn'
          ? 'অনুগ্রহ করে জেলা নির্বাচন করুন এবং আপনার থানার নাম লিখুন।'
          : 'Please select a district and enter your Thana / Upazila.'
      );
      return;
    }
    if (cleanName.length < 2 || cleanPhone.length < 6 || cleanAddress.length < 3) {
      setErrorMsg(
        lang === 'bn'
          ? 'অনুগ্রহ করে নাম, মোবাইল নম্বর এবং পূর্ণ ঠিকানা সঠিকভাবে দিন।'
          : 'Please complete all required delivery fields.'
      );
      return;
    }

    if (paymentMethod !== 'cod' && trxId.trim().length < 4) {
      setErrorMsg(
        lang === 'bn'
          ? 'অনুগ্রহ করে পেমেন্ট ট্রানজেকশন আইডি (TrxID) দিন।'
          : 'Please enter the Transaction ID (TrxID).'
      );
      return;
    }

    setSubmitting(true);
    try {
      const currentUser = auth.currentUser;
      const safeUid = currentUser && currentUser.emailVerified ? currentUser.uid : 'guest';
      let placedOrder: Order | null = null;
      let serverRespondedJson = false;

      try {
        const res = await fetch('/api/orders', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            userId: safeUid,
            customerName: cleanName,
            phone: cleanPhone,
            email: (email || currentUser?.email || '').trim(),
            district,
            thana: cleanThana,
            address: cleanAddress,
            note: note.trim(),
            paymentMethod,
            trxId: paymentMethod === 'cod' ? '' : trxId.trim(),
            couponCode: appliedCoupon?.code || '',
            items: items.map((i) => ({
              productId: i.productId,
              quantity: i.quantity,
              size: i.size,
              color: i.color,
              image: i.image,
            })),
          }),
        });
        const isJson = res.headers.get('content-type')?.includes('application/json');
        if (isJson) {
          serverRespondedJson = true;
          const data = (await res.json()) as { order?: Order; error?: string };
          if (!res.ok || !data.order) {
            setErrorMsg(data.error || 'Could not place order');
            return;
          }
          placedOrder = data.order;
        }
      } catch {
        // Static host or network fallback -> continue to direct Firestore order creation
      }

      if (placedOrder) {
        // Mirror confirmed server order to Firestore (non-blocking)
        try {
          await setDoc(doc(db, 'orders', placedOrder.id), {
            ...placedOrder,
            userId: safeUid,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch {
          // Non-fatal: server order is already persisted
        }
        saveOrderLocally(placedOrder);
        setCompletedOrder(placedOrder);
        onOrderSuccess(placedOrder);
        return;
      }

      if (!serverRespondedJson) {
        // Direct Firestore checkout for static hosts (e.g., GitHub Pages without /api backend)
        const orderId = `BN-${Math.floor(10000 + Math.random() * 89999)}`;
        const nowIso = new Date().toISOString();
        const directOrder: Order = {
          id: orderId,
          userId: safeUid,
          customerName: cleanName.slice(0, 100),
          phone: cleanPhone.slice(0, 30),
          email: (email || currentUser?.email || '').trim().slice(0, 120),
          district: district.slice(0, 60),
          thana: cleanThana.slice(0, 80),
          address: cleanAddress.slice(0, 300),
          note: note.trim().slice(0, 300),
          items: items.slice(0, 50).map((i) => ({
            productId: i.productId,
            titleBn: i.titleBn,
            titleEn: i.titleEn,
            image: i.image || '',
            price: i.price,
            quantity: i.quantity,
            size: i.size,
            color: i.color,
          })),
          subtotal,
          deliveryFee,
          discount,
          couponCode: (appliedCoupon?.code || '').slice(0, 32),
          total,
          paymentMethod,
          trxId: (paymentMethod === 'cod' ? '' : trxId.trim()).slice(0, 80),
          status: 'pending',
          steadfastConsignmentId: '',
          steadfastTrackingCode: '',
          steadfastStatus: '',
          createdAt: nowIso,
          updatedAt: nowIso,
        };

        try {
          await setDoc(doc(db, 'orders', directOrder.id), {
            ...directOrder,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (fsErr) {
          try {
            handleFirestoreError(fsErr, OperationType.CREATE, `orders/${directOrder.id}`);
          } catch {
            throw new Error(
              lang === 'bn'
                ? 'স্ট্যাটিক হোস্টে অর্ডার সংরক্ষণ করা যায়নি (Firestore Rules আপডেট প্রয়োজন)। অনুগ্রহ করে লাইভ সাইট ব্যবহার করুন অথবা WhatsApp-এ অর্ডার করুন।'
                : 'Could not save guest order on static host (Firestore rules update needed). Please use the live site or order via WhatsApp.'
            );
          }
        }

        saveOrderLocally(directOrder);
        setCompletedOrder(directOrder);
        onOrderSuccess(directOrder);
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : lang === 'bn'
            ? 'অর্ডার সম্পন্ন করা যায়নি। আবার চেষ্টা করুন।'
            : 'Checkout failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <button
        type="button"
        onClick={() => {
          setCompletedOrder(null);
          onClose();
        }}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#111827] mb-6 no-print cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Store'}</span>
      </button>

      <div className="bg-white w-full border border-slate-200 rounded-2xl shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between no-print">
          <h1 className="text-lg font-bold text-[#111827]">
            {completedOrder ? t(lang, 'invoiceTitle') : t(lang, 'checkout')}
          </h1>
        </div>

        <div className="p-6">
          {completedOrder ? (
            <div className="space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-emerald-50 border border-emerald-200 rounded-xl p-4 no-print">
                <div className="flex items-center gap-3">
                  <CheckCircle2 className="w-6 h-6 text-emerald-700 shrink-0" />
                  <div>
                    <p className="text-sm font-bold text-emerald-900">
                      {t(lang, 'orderConfirmed')}
                    </p>
                    <p className="text-xs text-emerald-700 font-mono-nums">
                      Order ID: {completedOrder.id}
                    </p>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => downloadOrderInvoiceHtml(completedOrder, settings, lang)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-[#B91C1C] rounded-lg cursor-pointer"
                  >
                    <Download className="w-4 h-4" />
                    <span>{lang === 'bn' ? 'ইনভয়েস ডাউনলোড' : 'Download Invoice'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => window.print()}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-white border border-emerald-300 text-emerald-900 rounded-lg cursor-pointer"
                  >
                    <Printer className="w-4 h-4" />
                    <span>{t(lang, 'printInvoice')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const oid = completedOrder.id;
                      const ph = completedOrder.phone;
                      setCompletedOrder(null);
                      onClose();
                      onGoToTrack(oid, ph);
                    }}
                    className="px-4 py-2 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
                  >
                    {t(lang, 'trackOrder')}
                  </button>
                </div>
              </div>

              {/* Printable Invoice Body */}
              <div className="border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex items-start justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="flex items-center gap-3">
                    <img
                      src={settings.logoDataUrl || DEFAULT_SITE_SETTINGS.logoDataUrl}
                      alt={settings.brandNameEn}
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-1 shrink-0"
                    />
                    <div>
                      <h3 className="font-brand-display text-2xl font-bold text-[#111827]">
                        {settings.brandNameBn} ({settings.brandNameEn})
                      </h3>
                      <p className="text-xs text-slate-500 mt-0.5">
                        WhatsApp: {settings.whatsappNumber}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs text-slate-500">INVOICE</p>
                    <p className="text-base font-bold font-mono-nums text-[#111827]">
                      #{completedOrder.id}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {new Date(completedOrder.createdAt).toLocaleString()}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
                  <div>
                    <p className="text-xs font-semibold text-slate-500 mb-1">
                      {lang === 'bn' ? 'গ্রাহকের তথ্য' : 'Customer Details'}
                    </p>
                    <p className="font-semibold text-[#111827]">{completedOrder.customerName}</p>
                    <p className="text-slate-600 font-mono-nums">{completedOrder.phone}</p>
                    <p className="text-slate-600">
                      {[completedOrder.address, completedOrder.thana, completedOrder.district].filter(Boolean).join(', ')}
                    </p>
                  </div>
                  <div className="sm:text-right">
                    <p className="text-xs font-semibold text-slate-500 mb-1">
                      {lang === 'bn' ? 'পেমেন্ট' : 'Payment'}
                    </p>
                    <p className="font-semibold uppercase text-[#111827]">
                      {completedOrder.paymentMethod}
                    </p>
                    {completedOrder.trxId && (
                      <p className="text-xs text-slate-600 font-mono-nums">
                        TrxID: {completedOrder.trxId}
                      </p>
                    )}
                  </div>
                </div>

                <table className="w-full text-sm border-t border-b border-slate-200">
                  <thead>
                    <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
                      <th className="py-2">Item</th>
                      <th className="py-2">Variant</th>
                      <th className="py-2 text-right">Qty</th>
                      <th className="py-2 text-right">Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {completedOrder.items.map((it, idx) => (
                      <tr key={idx} className="border-b border-slate-100 last:border-b-0">
                        <td className="py-2.5 font-medium text-[#111827]">
                          <div className="flex items-center gap-2.5">
                            {it.image && (
                              <img
                                src={it.image}
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-9 h-9 rounded-md object-cover border border-slate-200 shrink-0"
                              />
                            )}
                            <span>{lang === 'bn' ? it.titleBn : it.titleEn}</span>
                          </div>
                        </td>
                        <td className="py-2.5 text-xs text-slate-500">
                          {it.color} · {it.size}
                        </td>
                        <td className="py-2.5 text-right font-mono-nums">{it.quantity}</td>
                        <td className="py-2.5 text-right font-mono-nums">
                          ৳{(it.price * it.quantity).toLocaleString()}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>

                <div className="flex flex-col items-end space-y-1 text-sm">
                  <div className="flex justify-between w-56">
                    <span className="text-slate-500">{t(lang, 'subtotal')}</span>
                    <span className="font-mono-nums">৳{completedOrder.subtotal.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between w-56">
                    <span className="text-slate-500">{t(lang, 'deliveryFee')}</span>
                    <span className="font-mono-nums">
                      {completedOrder.deliveryFee === 0
                        ? t(lang, 'free')
                        : `৳${completedOrder.deliveryFee.toLocaleString()}`}
                    </span>
                  </div>
                  {completedOrder.discount > 0 && (
                    <div className="flex justify-between w-56 text-emerald-700">
                      <span>{t(lang, 'discount')}</span>
                      <span className="font-mono-nums">-৳{completedOrder.discount.toLocaleString()}</span>
                    </div>
                  )}
                  <div className="flex justify-between w-56 pt-2 border-t border-slate-200 text-base font-bold text-[#111827]">
                    <span>{t(lang, 'total')}</span>
                    <span className="font-mono-nums">৳{completedOrder.total.toLocaleString()}</span>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <form onSubmit={handleSubmitOrder} className="grid grid-cols-1 lg:grid-cols-12 gap-7">
              {/* Left: Delivery Details */}
              <div className="lg:col-span-7 space-y-4">
                <h3 className="text-sm font-bold text-[#111827]">
                  {lang === 'bn' ? 'ডেলিভারি তথ্য' : 'Delivery Information'}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {t(lang, 'customerName')} *
                    </label>
                    <input
                      type="text"
                      required
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {t(lang, 'phone')} *
                    </label>
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="01XXXXXXXXX"
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {t(lang, 'district')} *
                    </label>
                    <select
                      required
                      value={district}
                      onChange={(e) => setDistrict(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg bg-white focus:outline-none focus:border-[#111827]"
                    >
                      <option value="">
                        {lang === 'bn' ? '-- জেলা নির্বাচন করুন --' : '-- Select District --'}
                      </option>
                      {BANGLADESH_DISTRICTS.map((d) => (
                        <option key={d.en} value={d.en}>
                          {lang === 'bn' ? `${d.bn} (${d.en})` : d.en}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {lang === 'bn' ? 'ইমেইল (ঐচ্ছিক)' : 'Email (Optional)'}
                    </label>
                    <input
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                    />
                  </div>
                </div>

                {district ? (
                  <div>
                    <label className="block text-xs font-medium text-slate-600 mb-1">
                      {lang === 'bn' ? 'থানা / উপজেলা' : 'Thana / Upazila'} *
                    </label>
                    <input
                      type="text"
                      required
                      value={thana}
                      onChange={(e) => setThana(e.target.value)}
                      placeholder={
                        lang === 'bn'
                          ? 'আপনার থানার নাম লিখুন (যেমন: মিরপুর, উত্তরা)'
                          : 'Enter your Thana / Upazila name'
                      }
                      className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                    />
                  </div>
                ) : (
                  <p className="text-xs text-slate-500 bg-slate-50 border border-dashed border-slate-200 rounded-lg px-3 py-2">
                    {lang === 'bn'
                      ? 'জেলা নির্বাচন করলে আপনার থানার নাম লেখার ঘর আসবে।'
                      : 'Select a district above to enter your Thana / Upazila.'}
                  </p>
                )}

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {t(lang, 'address')} *
                  </label>
                  <textarea
                    required
                    rows={2}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-600 mb-1">
                    {t(lang, 'note')}
                  </label>
                  <input
                    type="text"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    className="w-full px-3.5 py-2.5 text-sm border border-slate-200 rounded-lg focus:outline-none focus:border-[#111827]"
                  />
                </div>

                {/* Payment Method */}
                <div className="pt-2 space-y-3">
                  <h3 className="text-sm font-bold text-[#111827]">{t(lang, 'paymentMethod')}</h3>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {(
                      [
                        { id: 'cod', label: 'COD' },
                        { id: 'bkash', label: 'bKash' },
                        { id: 'nagad', label: 'Nagad' },
                        { id: 'rocket', label: 'Rocket' },
                        ...(settings.bankEnabled ? [{ id: 'bank', label: 'Bank' }] : []),
                      ] as Array<{ id: PaymentMethod; label: string }>
                    ).map((pm) => (
                      <button
                        key={pm.id}
                        type="button"
                        onClick={() => setPaymentMethod(pm.id)}
                        className={`py-2.5 px-3 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                          paymentMethod === pm.id
                            ? 'bg-[#111827] text-white border-[#111827]'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {pm.label}
                      </button>
                    ))}
                  </div>

                  {paymentMethod === 'cod' ? (
                    <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
                      {t(lang, 'cod')}
                    </p>
                  ) : (
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                      {paymentMethod === 'bkash' && (
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-xs text-slate-500">
                              bKash ({settings.bkashType || 'Personal'})
                            </p>
                            <p className="text-base font-bold font-mono-nums text-[#111827]">
                              {settings.bkashNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy('bkash', settings.bkashNumber)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"
                          >
                            {copiedField === 'bkash' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedField === 'bkash' ? t(lang, 'copied') : t(lang, 'copyNumber')}
                            </span>
                          </button>
                        </div>
                      )}

                      {paymentMethod === 'nagad' && (
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-xs text-slate-500">
                              Nagad ({settings.nagadType || 'Personal'})
                            </p>
                            <p className="text-base font-bold font-mono-nums text-[#111827]">
                              {settings.nagadNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy('nagad', settings.nagadNumber)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"
                          >
                            {copiedField === 'nagad' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedField === 'nagad' ? t(lang, 'copied') : t(lang, 'copyNumber')}
                            </span>
                          </button>
                        </div>
                      )}

                      {paymentMethod === 'rocket' && (
                        <div className="flex items-center justify-between">
                          <div>
                            <p className="text-xs text-slate-500">
                              Rocket ({settings.rocketType || 'Personal'})
                            </p>
                            <p className="text-base font-bold font-mono-nums text-[#111827]">
                              {settings.rocketNumber}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleCopy('rocket', settings.rocketNumber)}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-white border border-slate-200 rounded-lg cursor-pointer"
                          >
                            {copiedField === 'rocket' ? (
                              <Check className="w-3.5 h-3.5 text-emerald-600" />
                            ) : (
                              <Copy className="w-3.5 h-3.5" />
                            )}
                            <span>
                              {copiedField === 'rocket' ? t(lang, 'copied') : t(lang, 'copyNumber')}
                            </span>
                          </button>
                        </div>
                      )}

                      {paymentMethod === 'bank' && (
                        <div className="text-xs space-y-1 text-slate-700">
                          {settings.bankAccountNumber ? (
                            <>
                              <p className="font-bold text-[#111827]">{settings.bankName}</p>
                              <p>Account: {settings.bankAccountName}</p>
                              <div className="flex items-center justify-between pt-1">
                                <span className="font-mono-nums font-bold text-sm text-[#111827]">
                                  {settings.bankAccountNumber}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleCopy('bank', settings.bankAccountNumber)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 bg-white border border-slate-200 rounded-md cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>
                                    {copiedField === 'bank' ? t(lang, 'copied') : t(lang, 'copyNumber')}
                                  </span>
                                </button>
                              </div>
                              {settings.bankBranch && <p>Branch: {settings.bankBranch}</p>}
                            </>
                          ) : (
                            <p>
                              {lang === 'bn'
                                ? 'ব্যাংক একাউন্ট তথ্য অ্যাডমিন প্যানেল থেকে যুক্ত করা হবে।'
                                : 'Bank account details can be configured in Admin Payment Settings.'}
                            </p>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-medium text-slate-600 mb-1">
                          {t(lang, 'trxId')} *
                        </label>
                        <input
                          type="text"
                          required
                          value={trxId}
                          onChange={(e) => setTrxId(e.target.value)}
                          placeholder="e.g. 9K7A2B1C4D"
                          className="w-full px-3.5 py-2 text-sm bg-white border border-slate-200 rounded-lg font-mono-nums focus:outline-none focus:border-[#111827]"
                        />
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Summary & Coupon */}
              <div className="lg:col-span-5">
                <div className="bg-slate-50 border border-slate-200 rounded-xl p-5 space-y-4">
                  <h3 className="text-sm font-bold text-[#111827]">
                    {lang === 'bn' ? 'অর্ডার সামারি' : 'Order Summary'}
                  </h3>

                  <div className="space-y-2.5 max-h-56 overflow-y-auto pr-1">
                    {items.map((item) => (
                      <div key={item.key} className="flex items-center justify-between gap-2.5 text-xs">
                        <div className="flex items-center gap-2.5 min-w-0">
                          {item.image && (
                            <img
                              src={item.image}
                              alt={lang === 'bn' ? item.titleBn : item.titleEn}
                              referrerPolicy="no-referrer"
                              className="w-11 h-11 rounded-lg object-contain bg-white p-0.5 border border-slate-200 shrink-0"
                            />
                          )}
                          <div className="min-w-0">
                            <p className="font-semibold text-[#111827] truncate">
                              {lang === 'bn' ? item.titleBn : item.titleEn}
                            </p>
                            <p className="text-slate-500">
                              {item.color} · {item.size} × {item.quantity}
                            </p>
                          </div>
                        </div>
                        <span className="font-mono-nums font-semibold text-[#111827] shrink-0">
                          ৳{(item.price * item.quantity).toLocaleString()}
                        </span>
                      </div>
                    ))}
                  </div>

                  {/* Coupon */}
                  <div className="pt-3 border-t border-slate-200">
                    <div className="flex gap-2">
                      <input
                        type="text"
                        value={couponCode}
                        onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                        placeholder={t(lang, 'couponPlaceholder')}
                        className="flex-1 px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg uppercase font-mono-nums focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={handleApplyCoupon}
                        className="px-3 py-2 text-xs font-semibold bg-[#111827] text-white rounded-lg cursor-pointer"
                      >
                        {t(lang, 'applyCoupon')}
                      </button>
                    </div>
                    {couponError && <p className="text-xs text-[#B91C1C] mt-1">{couponError}</p>}
                    {appliedCoupon && (
                      <p className="text-xs text-emerald-700 font-medium mt-1">
                        {appliedCoupon.code}: -৳{appliedCoupon.discount.toLocaleString()}
                      </p>
                    )}
                  </div>

                  {/* Totals */}
                  <div className="pt-3 border-t border-slate-200 space-y-2 text-sm">
                    <div className="flex justify-between">
                      <span className="text-slate-600">{t(lang, 'subtotal')}</span>
                      <span className="font-mono-nums">৳{subtotal.toLocaleString()}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">
                        {t(lang, 'deliveryFee')}
                        {district ? ` (${isDhaka ? (lang === 'bn' ? 'ঢাকা' : 'Dhaka') : (lang === 'bn' ? 'ঢাকার বাইরে' : 'Outside')})` : ''}
                      </span>
                      <span className="font-mono-nums">
                        {!district
                          ? lang === 'bn'
                            ? 'জেলা সিলেক্ট করুন'
                            : 'Select District'
                          : deliveryFee === 0
                            ? t(lang, 'free')
                            : `৳${deliveryFee.toLocaleString()}`}
                      </span>
                    </div>
                    {discount > 0 && (
                      <div className="flex justify-between text-emerald-700">
                        <span>{t(lang, 'discount')}</span>
                        <span className="font-mono-nums">-৳{discount.toLocaleString()}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-bold text-[#111827]">
                      <span>{t(lang, 'total')}</span>
                      <span className="font-mono-nums">৳{total.toLocaleString()}</span>
                    </div>
                  </div>

                  {errorMsg && (
                    <p className="text-xs text-[#B91C1C] bg-red-50 border border-red-200 rounded-lg p-2.5">
                      {errorMsg}
                    </p>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || items.length === 0}
                    className="w-full py-3 text-sm font-semibold text-white rounded-lg disabled:opacity-50 cursor-pointer"
                    style={{ backgroundColor: settings.accentColor || '#B91C1C' }}
                  >
                    {submitting ? '...' : t(lang, 'confirmOrder')}
                  </button>
                </div>
              </div>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
