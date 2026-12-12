import { useState } from 'react';
import { Facebook, MessageCircle, Music2, Play, Share2, X } from 'lucide-react';
import type { SiteSettings } from '../types/store';

interface FloatingActionsProps {
  settings: SiteSettings;
}

export function FloatingActions({ settings }: FloatingActionsProps) {
  const [expanded, setExpanded] = useState(false);

  const whatsappClean = settings.whatsappNumber.replace(/\D/g, '');
  const whatsappUrl = whatsappClean.startsWith('88')
    ? `https://wa.me/${whatsappClean}`
    : `https://wa.me/88${whatsappClean}`;

  return (
    <div className="fixed bottom-4 right-4 z-40 flex flex-col items-end gap-2 no-print">
      {expanded && (
        <div className="flex flex-col items-end gap-2 mb-1">
          {settings.tiktokUrl && (
            <a
              href={settings.tiktokUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="TikTok"
              className="w-10 h-10 rounded-full bg-[#010101] text-[#25F4EE] border border-[#FE2C55]/80 shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <Music2 className="w-4 h-4" />
            </a>
          )}
          {settings.youtubeUrl && (
            <a
              href={settings.youtubeUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="YouTube"
              className="w-10 h-10 rounded-full bg-[#FF0000] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <Play className="w-4 h-4 fill-current" />
            </a>
          )}
          {settings.facebookUrl && (
            <a
              href={settings.facebookUrl}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Facebook"
              className="w-10 h-10 rounded-full bg-[#1877F2] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
            >
              <Facebook className="w-4 h-4" />
            </a>
          )}
        </div>
      )}

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          aria-label="Toggle social channels"
          className="w-10 h-10 rounded-full bg-white border border-slate-200 text-[#111827] shadow-lg flex items-center justify-center hover:bg-slate-50 transition-colors cursor-pointer"
        >
          {expanded ? <X className="w-4 h-4" /> : <Share2 className="w-4 h-4" />}
        </button>

        <a
          href={whatsappUrl}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="WhatsApp"
          className="w-11 h-11 rounded-full bg-[#25D366] text-white shadow-lg flex items-center justify-center hover:scale-105 transition-transform"
        >
          <MessageCircle className="w-5 h-5" />
        </a>
      </div>
    </div>
  );
}
