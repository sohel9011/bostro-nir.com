import { useState } from 'react';
import { ChevronDown, Share2 } from 'lucide-react';
import type { SiteSettings } from '../types/store';
import {
  FacebookOfficialIcon,
  InstagramOfficialIcon,
  TikTokOfficialIcon,
  WhatsAppOfficialIcon,
  YouTubeOfficialIcon,
} from './SocialBrandIcons';

interface FloatingActionsProps {
  settings: SiteSettings;
}

export function FloatingActions({ settings }: FloatingActionsProps) {
  const [expanded, setExpanded] = useState(true);

  const whatsappClean = settings.whatsappNumber.replace(/\D/g, '');
  const whatsappUrl = whatsappClean.startsWith('88')
    ? `https://wa.me/${whatsappClean}`
    : `https://wa.me/88${whatsappClean}`;

  return (
    <div className="fixed bottom-4 right-3 sm:right-4 z-40 flex flex-col items-end gap-2 no-print">
      {expanded && (
        <div className="flex flex-col items-end gap-2">
          {settings.tiktokUrl && (
            <a
              href={settings.tiktokUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="TikTok"
              title="TikTok"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#010101] border border-slate-700 shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <TikTokOfficialIcon className="w-5 h-5" />
            </a>
          )}
          {settings.youtubeUrl && (
            <a
              href={settings.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="YouTube"
              title="YouTube"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#FF0000] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <YouTubeOfficialIcon className="w-5 h-5" />
            </a>
          )}
          {settings.instagramUrl && (
            <a
              href={settings.instagramUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Instagram"
              title="Instagram"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[radial-gradient(circle_at_30%_107%,#fdf497_0%,#fdf497_5%,#fd5949_45%,#d6249f_60%,#285AEB_90%)] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <InstagramOfficialIcon className="w-5 h-5" />
            </a>
          )}
          {settings.facebookUrl && (
            <a
              href={settings.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              title="Facebook"
              className="w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-[#1877F2] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <FacebookOfficialIcon className="w-5 h-5" />
            </a>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label="Toggle social channels"
          className="w-9 h-9 rounded-full bg-white/95 border border-slate-200 text-[#111827] shadow-md flex items-center justify-center hover:bg-slate-50 transition-colors cursor-pointer"
        >
          {expanded ? <ChevronDown className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
        </button>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp"
          title="WhatsApp"
          className="w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-[#25D366] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
        >
          <WhatsAppOfficialIcon className="w-6 h-6" />
        </a>
      </div>
    </div>
  );
}
