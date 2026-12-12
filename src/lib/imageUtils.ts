export async function compressImageToDataUrl(
  file: File,
  maxWidth = 800,
  quality = 0.78,
  maxChars = 110000
): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Invalid image format'));
      img.onload = () => {
        const renderAt = (wLimit: number, q: number): string => {
          const scale = img.width > wLimit ? wLimit / img.width : 1;
          const targetW = Math.max(1, Math.round(img.width * scale));
          const targetH = Math.max(1, Math.round(img.height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            throw new Error('Canvas context unavailable');
          }
          ctx.drawImage(img, 0, 0, targetW, targetH);
          const webp = canvas.toDataURL('image/webp', q);
          return webp.startsWith('data:image/webp') ? webp : canvas.toDataURL('image/jpeg', q);
        };

        try {
          let currentW = maxWidth;
          let currentQ = quality;
          let out = renderAt(currentW, currentQ);
          for (let attempt = 0; attempt < 5 && out.length > maxChars; attempt++) {
            currentQ = Math.max(0.42, currentQ - 0.1);
            if (attempt >= 2) {
              currentW = Math.max(360, Math.round(currentW * 0.8));
            }
            out = renderAt(currentW, currentQ);
          }
          resolve(out);
        } catch (err) {
          reject(err instanceof Error ? err : new Error('Compression failed'));
        }
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

export function extractYouTubeEmbedUrl(rawUrl: string): string | null {
  const url = rawUrl.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase();
    let videoId = '';
    if (host.includes('youtu.be')) {
      videoId = parsed.pathname.replace('/', '').split('/')[0];
    } else if (host.includes('youtube.com')) {
      if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || '';
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || '';
      } else {
        videoId = parsed.searchParams.get('v') || '';
      }
    }
    if (!videoId || !/^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) return null;
    return `https://www.youtube.com/embed/${videoId}`;
  } catch {
    return null;
  }
}
