import { useEffect, useState } from 'react';
import { ArrowLeft, Heart, LogOut, Package, UserCheck } from 'lucide-react';
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  where,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import type { CustomerProfile, Language, Order, Product } from '../types/store';
import { BANGLADESH_DISTRICTS } from '../data/bangladesh';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogleSmart,
  signOutFirebase,
} from '../lib/firebase';

interface CustomerAccountViewProps {
  lang: Language;
  user: User | null;
  products: Product[];
  wishlistIds: string[];
  onBack: () => void;
  onOpenProduct: (p: Product) => void;
}

export function CustomerAccountView({
  lang,
  user,
  products,
  wishlistIds,
  onBack,
  onOpenProduct,
}: CustomerAccountViewProps) {
  const [profile, setProfile] = useState<CustomerProfile | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [district, setDistrict] = useState('Dhaka');
  const [address, setAddress] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    if (!user || !user.emailVerified) return;
    const uid = user.uid;

    getDoc(doc(db, 'users', uid))
      .then((snap) => {
        if (snap.exists()) {
          const data = snap.data() as CustomerProfile;
          setProfile(data);
          setName(data.name || user.displayName || '');
          setPhone(data.phone || '');
          setDistrict(data.district || 'Dhaka');
          setAddress(data.address || '');
        } else {
          setName(user.displayName || '');
        }
      })
      .catch((err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`));

    getDocs(query(collection(db, 'orders'), where('userId', '==', uid), limit(30)))
      .then((snap) => {
        setOrders(snap.docs.map((d) => d.data() as Order));
      })
      .catch((err) => handleFirestoreError(err, OperationType.LIST, 'orders'));
  }, [user]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      const payload = {
        uid: user.uid,
        name: name.trim(),
        email: user.email || '',
        phone: phone.trim(),
        district,
        address: address.trim(),
        wishlist: wishlistIds.slice(0, 50),
        createdAt: profile?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      await setDoc(doc(db, 'users', user.uid), payload, { merge: true });
      setSavedNotice(true);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${user.uid}`);
    } finally {
      setSaving(false);
    }
  };

  const wishlistProducts = products.filter((p) => wishlistIds.includes(p.id));

  return (
    <section className="max-w-5xl mx-auto px-4 sm:px-6 py-10">
      <button
        type="button"
        onClick={onBack}
        className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-[#111827] mb-6 cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{lang === 'bn' ? 'স্টোরে ফিরে যান' : 'Back to Store'}</span>
      </button>

      {!user ? (
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center max-w-md mx-auto">
          <UserCheck className="w-10 h-10 text-[#111827] mx-auto mb-3" />
          <h1 className="text-xl font-bold text-[#111827] mb-2">
            {lang === 'bn' ? 'কাস্টমার অ্যাকাউন্ট' : 'Customer Account'}
          </h1>
          <p className="text-sm text-slate-500 mb-6">
            {lang === 'bn'
              ? 'আপনার অর্ডার ইতিহাস, সেভ করা ঠিকানা এবং উইশলিস্ট দেখতে Google দিয়ে সাইন-ইন করুন।'
              : 'Sign in with Google to view your synced order history, saved address, and wishlist.'}
          </p>
          <button
            type="button"
            onClick={() => signInWithGoogleSmart('popup')}
            className="w-full py-3 px-4 text-sm font-semibold text-white bg-[#111827] rounded-lg hover:bg-slate-800 cursor-pointer"
          >
            {lang === 'bn' ? 'Google দিয়ে সাইন-ইন করুন' : 'Sign in with Google'}
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Profile Form */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-lg font-bold text-[#111827]">{user.displayName || user.email}</h2>
                <p className="text-xs text-slate-500">{user.email}</p>
              </div>
              <button
                type="button"
                onClick={() => signOutFirebase()}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#B91C1C] hover:underline cursor-pointer"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{lang === 'bn' ? 'লগআউট' : 'Sign out'}</span>
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-3">
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={lang === 'bn' ? 'নাম' : 'Full Name'}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={lang === 'bn' ? 'মোবাইল নম্বর' : 'Phone'}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <select
                value={district}
                onChange={(e) => setDistrict(e.target.value)}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg bg-white"
              >
                {BANGLADESH_DISTRICTS.map((d) => (
                  <option key={d.en} value={d.en}>
                    {lang === 'bn' ? d.bn : d.en}
                  </option>
                ))}
              </select>
              <textarea
                rows={2}
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder={lang === 'bn' ? 'ডেলিভারি ঠিকানা' : 'Saved Address'}
                className="w-full px-3.5 py-2 text-sm border border-slate-200 rounded-lg"
              />
              <button
                type="submit"
                disabled={saving}
                className="w-full py-2.5 text-xs font-semibold text-white bg-[#111827] rounded-lg cursor-pointer"
              >
                {saving ? '...' : lang === 'bn' ? 'প্রোফাইল সেভ করুন' : 'Save Profile'}
              </button>
              {savedNotice && (
                <p className="text-xs text-emerald-700 font-medium">
                  {lang === 'bn' ? 'তথ্য সংরক্ষণ করা হয়েছে।' : 'Profile saved.'}
                </p>
              )}
            </form>
          </div>

          {/* Orders & Wishlist */}
          <div className="lg:col-span-7 space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Package className="w-5 h-5 text-[#111827]" />
                <h3 className="text-base font-bold text-[#111827]">
                  {lang === 'bn' ? 'আপনার অর্ডারসমূহ' : 'Your Orders'} ({orders.length})
                </h3>
              </div>
              {orders.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {lang === 'bn' ? 'এখনো কোনো অর্ডার নেই।' : 'No orders found for this account.'}
                </p>
              ) : (
                <div className="space-y-3">
                  {orders.map((ord) => (
                    <div
                      key={ord.id}
                      className="flex items-center justify-between p-3.5 border border-slate-200 rounded-xl text-sm"
                    >
                      <div>
                        <p className="font-bold font-mono-nums text-[#111827]">{ord.id}</p>
                        <p className="text-xs text-slate-500">
                          {ord.items?.length || 0} items · {ord.paymentMethod.toUpperCase()}
                        </p>
                      </div>
                      <div className="text-right">
                        <p className="font-bold font-mono-nums">৳{ord.total.toLocaleString()}</p>
                        <p className="text-xs font-semibold uppercase text-[#B91C1C]">{ord.status}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-6">
              <div className="flex items-center gap-2 mb-4">
                <Heart className="w-5 h-5 text-[#B91C1C]" />
                <h3 className="text-base font-bold text-[#111827]">
                  {lang === 'bn' ? 'উইশলিস্ট' : 'Saved Wishlist'} ({wishlistProducts.length})
                </h3>
              </div>
              {wishlistProducts.length === 0 ? (
                <p className="text-sm text-slate-500">
                  {lang === 'bn' ? 'উইশলিস্ট খালি।' : 'Your wishlist is empty.'}
                </p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {wishlistProducts.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onOpenProduct(p)}
                      className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-xl text-left hover:border-slate-400 cursor-pointer"
                    >
                      {p.images[0] && (
                        <img
                          src={p.images[0]}
                          alt=""
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-lg object-cover shrink-0"
                        />
                      )}
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#111827] truncate">
                          {lang === 'bn' ? p.titleBn : p.titleEn}
                        </p>
                        <p className="text-xs font-mono-nums font-bold text-[#B91C1C]">
                          ৳{p.price.toLocaleString()}
                        </p>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
