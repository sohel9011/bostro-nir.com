import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Send,
  Smartphone,
} from 'lucide-react';
import type { Language, SiteSettings } from '../types/store';
import { t } from '../data/i18n';
import {
  FacebookOfficialIcon,
  InstagramOfficialIcon,
  TikTokOfficialIcon,
  WhatsAppOfficialIcon,
  YouTubeOfficialIcon,
} from './SocialBrandIcons';

interface StoreFooterProps {
  lang: Language;
  settings: SiteSettings;
  onNavigate: (route: string) => void;
}

export function StoreFooter({ lang, settings, onNavigate }: StoreFooterProps) {
  const [email, setEmail] = useState('');
  const [subStatus, setSubStatus] = useState<'idle' | 'ok' | 'err'>('idle');
  const [copiedKey, setCopiedKey] = useState('');

  // Hidden 3-tap/click trigger on footer logo to open Admin Panel
  const tapCountRef = useRef(0);
  const tapTimerRef = useRef<number | null>(null);

  const handleFooterLogoTap = () => {
    tapCountRef.current += 1;
    if (tapTimerRef.current !== null) {
      window.clearTimeout(tapTimerRef.current);
    }
    if (tapCountRef.current >= 3) {
      tapCountRef.current = 0;
      onNavigate('admin');
      return;
    }
    tapTimerRef.current = window.setTimeout(() => {
      tapCountRef.current = 0;
    }, 1500);
  };

  const whatsappClean = settings.whatsappNumber.replace(/\D/g, '');
  const whatsappLink = whatsappClean.startsWith('88')
    ? `https://wa.me/${whatsappClean}`
    : `https://wa.me/88${whatsappClean}`;

  const handleCopy = async (key: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1800);
    } catch {
      // ignore
    }
  };

  const handleNewsletter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim()) return;
    try {
      const res = await fetch('/api/newsletter', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim() }),
      });
      if (res.ok) {
        setEmail('');
        setSubStatus('ok');
      } else {
        setSubStatus('err');
      }
    } catch {
      setSubStatus('err');
    }
  };

  return (
    <footer className="bg-[#111827] text-slate-300 border-t border-slate-800 no-print mt-16">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-8">
        {/* Brand Block (3-tap on Logo/Title opens Admin) */}
        <div>
          <button
            type="button"
            onClick={handleFooterLogoTap}
            className="inline-flex items-center gap-3 text-left mb-3 select-none cursor-default focus:outline-none"
          >
            {settings.logoDataUrl && (
              <img
                src={settings.logoDataUrl}
                alt={lang === 'bn' ? settings.brandNameBn : settings.brandNameEn}
                referrerPolicy="no-referrer"
                className="h-11 w-11 rounded-lg object-contain bg-white p-1 shrink-0"
              />
            )}
            <span className="font-brand-display text-3xl text-white leading-none pt-1">
              {lang === 'bn' ? settings.brandNameBn : settings.brandNameEn}
            </span>
          </button>
          <p className="text-sm text-slate-400 mb-3 leading-relaxed">
            {lang === 'bn' ? settings.taglineBn : settings.taglineEn}
          </p>
          <p className="text-xs text-slate-400">
            {lang === 'bn'
              ? `ডেলিভারি: ঢাকা ${settings.deliveryDhaka}৳ · বাইরে ${settings.deliveryOutside}৳ · ${settings.freeDeliveryThreshold}৳+ ফ্রি`
              : `Delivery: Dhaka ৳${settings.deliveryDhaka} · Outside ৳${settings.deliveryOutside} · Free ৳${settings.freeDeliveryThreshold}+`}
          </p>
        </div>

        {/* Social & Direct Contact Buttons (Official Brand Colors) */}
        <div>
          <h3 className="text-sm font-semibold text-white mb-4">
            {lang === 'bn' ? 'যোগাযোগ ও সোশ্যাল মিডিয়া' : 'Connect With Us'}
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <a
              href={whatsappLink}
              target="_blank"
              rel="noopener noreferrer"
              className="col-span-2 flex items-center justify-center gap-2 px-3 py-2.5 rounded-xl bg-[#25D366] text-white hover:bg-[#1EBE5D] text-xs font-semibold transition-colors shadow-sm"
            >
              <WhatsAppOfficialIcon className="w-4 h-4 shrink-0" />
              <span>WhatsApp</span>
            </a>

            <a
              href={settings.facebookUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#1877F2] text-white hover:bg-[#166FE5] text-xs font-semibold transition-colors shadow-sm"
            >
              <FacebookOfficialIcon className="w-4 h-4 shrink-0" />
              <span>Facebook</span>
            </a>

            <a
              href={settings.instagramUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[radial-gradient(circle_at_30%_107%,#fdf497_0%,#fdf497_5%,#fd5949_45%,#d6249f_60%,#285AEB_90%)] text-white hover:brightness-105 text-xs font-semibold transition-all shadow-sm"
            >
              <InstagramOfficialIcon className="w-4 h-4 shrink-0" />
              <span>Instagram</span>
            </a>

            <a
              href={settings.youtubeUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#FF0000] text-white hover:bg-[#CC0000] text-xs font-semibold transition-colors shadow-sm"
            >
              <YouTubeOfficialIcon className="w-4 h-4 shrink-0" />
              <span>YouTube</span>
            </a>

            <a
              href={settings.tiktokUrl || '#'}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-2 px-3 py-2.5 rounded-xl bg-[#010101] text-white border border-slate-700 hover:bg-neutral-900 text-xs font-semibold transition-colors shadow-sm"
            >
              <TikTokOfficialIcon className="w-4 h-4 shrink-0" />
              <span>TikTok</span>
            </a>
          </div>
          <p className="text-xs text-slate-400 mt-3 font-mono-nums">
            Hotline / WhatsApp: {settings.whatsappNumber}
          </p>
        </div>

        {/* bKash, Nagad & Rocket Payment Buttons (Official Brand Colors + 1-Click Copy) */}
        <div>
          <h3 className="text-sm font-semibold text-white mb-4">
            {lang === 'bn' ? 'পেমেন্ট নম্বরসমূহ (কপি করুন)' : 'Payment Channels (Tap to Copy)'}
          </h3>
          <div className="space-y-2">
            <button
              type="button"
              onClick={() => handleCopy('bkash', settings.bkashNumber)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#E2136E] text-white hover:bg-[#C81061] text-xs transition-colors cursor-pointer shadow-sm"
            >
              <span className="flex items-center gap-2 font-semibold font-mono-nums">
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>bKash: {settings.bkashNumber}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                {copiedKey === 'bkash' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{t(lang, 'copied')}</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleCopy('nagad', settings.nagadNumber)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#F6921E] text-white hover:bg-[#E08112] text-xs transition-colors cursor-pointer shadow-sm"
            >
              <span className="flex items-center gap-2 font-semibold font-mono-nums">
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>Nagad: {settings.nagadNumber}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                {copiedKey === 'nagad' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{t(lang, 'copied')}</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </span>
            </button>

            <button
              type="button"
              onClick={() => handleCopy('rocket', settings.rocketNumber)}
              className="w-full flex items-center justify-between px-3.5 py-2.5 rounded-lg bg-[#8C3494] text-white hover:bg-[#772A7E] text-xs transition-colors cursor-pointer shadow-sm"
            >
              <span className="flex items-center gap-2 font-semibold font-mono-nums">
                <Smartphone className="w-4 h-4 shrink-0" />
                <span>Rocket: {settings.rocketNumber}</span>
              </span>
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold">
                {copiedKey === 'rocket' ? (
                  <>
                    <Check className="w-3.5 h-3.5" />
                    <span>{t(lang, 'copied')}</span>
                  </>
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
              </span>
            </button>
          </div>
        </div>

        {/* Newsletter & Links (Zero Admin Link) */}
        <div>
          <h3 className="text-sm font-semibold text-white mb-3">{t(lang, 'newsletterTitle')}</h3>
          <form onSubmit={handleNewsletter} className="flex gap-2 mb-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="flex-1 min-w-0 px-3 py-2 text-xs bg-slate-800 border border-slate-700 rounded-lg text-white placeholder:text-slate-500 focus:outline-none focus:border-slate-500"
            />
            <button
              type="submit"
              aria-label={t(lang, 'newsletterBtn')}
              className="px-3 py-2 bg-[#B91C1C] text-white text-xs font-semibold rounded-lg hover:bg-red-700 transition-colors shrink-0 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
            </button>
          </form>
          {subStatus === 'ok' && (
            <p className="text-xs text-emerald-400 mb-3">
              {lang === 'bn' ? 'সাবস্ক্রিপশন সম্পন্ন হয়েছে।' : 'Subscribed successfully.'}
            </p>
          )}
          <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-slate-400">
            <button
              type="button"
              onClick={() => onNavigate('track')}
              className="hover:text-white cursor-pointer"
            >
              {t(lang, 'trackOrder')}
            </button>
            <button
              type="button"
              onClick={() => onNavigate('account')}
              className="hover:text-white cursor-pointer"
            >
              {t(lang, 'account')}
            </button>
          </div>
        </div>
      </div>

      <div className="border-t border-slate-800 py-4 px-4 sm:px-6 text-center text-xs text-slate-500">
        © {new Date().getFullYear()} {settings.brandNameBn} ({settings.brandNameEn}). All rights reserved.
      </div>
    </footer>
  );
}
