import { DEFAULT_SITE_SETTINGS } from '../data/defaults';
import type { Language, Order, SiteSettings } from '../types/store';

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHref(url: unknown): string {
  const s = String(url ?? '').trim();
  if (!s) return '';
  if (s.startsWith('data:image/')) return s;
  if (/^(https?:|\/|\.)/i.test(s)) return s;
  return '';
}

async function resolveLogoSrc(rawUrl?: string): Promise<string> {
  const fallback = safeHref(rawUrl || DEFAULT_SITE_SETTINGS.logoDataUrl);
  if (!fallback) return '';
  if (fallback.startsWith('data:')) return fallback;
  try {
    const res = await fetch(fallback);
    if (!res.ok) return fallback;
    const blob = await res.blob();
    return await new Promise<string>((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () =>
        resolve(typeof reader.result === 'string' ? reader.result : fallback);
      reader.onerror = () => resolve(fallback);
      reader.readAsDataURL(blob);
    });
  } catch {
    return fallback;
  }
}

export async function downloadOrderInvoiceHtml(
  ord: Order,
  settings: SiteSettings,
  lang: Language = 'bn'
): Promise<void> {
  const logoSrc = await resolveLogoSrc(settings.logoDataUrl || DEFAULT_SITE_SETTINGS.logoDataUrl);
  const fullAddr = [ord.address, ord.thana, ord.district].filter(Boolean).join(', ');
  const itemsHtml = (ord.items || [])
    .map(
      (it) => `
      <tr>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;">
          <div style="display:flex;align-items:center;gap:10px;">
            ${
              it.image
                ? `<img src="${escHtml(safeHref(it.image))}" referrerpolicy="no-referrer" style="width:44px;height:44px;object-fit:contain;background:#f8fafc;border:1px solid #e2e8f0;border-radius:6px;" />`
                : ''
            }
            <div>
              <div style="font-weight:700;color:#111827;">${escHtml(it.titleBn || it.titleEn)}</div>
              ${
                it.titleEn && it.titleEn !== it.titleBn
                  ? `<div style="font-size:11px;color:#64748b;">${escHtml(it.titleEn)}</div>`
                  : ''
              }
            </div>
          </div>
        </td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;font-size:12px;">${escHtml(it.color || 'Standard')} · ${escHtml(it.size || 'Free')}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:center;">${Number(it.quantity || 1)}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;">৳${Number(it.price || 0).toLocaleString()}</td>
        <td style="padding:10px;border-bottom:1px solid #e2e8f0;text-align:right;font-weight:700;">৳${(Number(it.price || 0) * Number(it.quantity || 1)).toLocaleString()}</td>
      </tr>`
    )
    .join('');

  const html = `<!doctype html>
<html lang="${lang}">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escHtml(ord.id)} - ${escHtml(settings.brandNameEn || 'Bostronir')}</title>
  <style>
    body{font-family:'Segoe UI',system-ui,-apple-system,sans-serif;margin:0;padding:28px;background:#f8fafc;color:#111827;}
    .box{max-width:760px;margin:0 auto;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:28px;}
    table{width:100%;border-collapse:collapse;margin-top:16px;}
    th{background:#f8fafc;text-align:left;padding:10px;font-size:12px;color:#475569;border-top:1px solid #e2e8f0;border-bottom:1px solid #e2e8f0;}
    @media print{body{background:#fff;padding:0;}.box{border:none;}}
  </style>
</head>
<body>
  <div class="box">
    <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #111827;padding-bottom:16px;margin-bottom:18px;gap:16px;">
      <div style="display:flex;align-items:center;gap:12px;">
        ${
          logoSrc
            ? `<img src="${escHtml(logoSrc)}" alt="${escHtml(settings.brandNameEn)}" referrerpolicy="no-referrer" style="width:56px;height:56px;object-fit:contain;border-radius:10px;border:1px solid #e2e8f0;background:#fff;padding:4px;" />`
            : ''
        }
        <div>
          <div style="font-size:24px;font-weight:800;color:#111827;">${escHtml(settings.brandNameBn)} (${escHtml(settings.brandNameEn)})</div>
          <div style="font-size:12px;color:#475569;">${escHtml(settings.taglineBn || '')} · WhatsApp: ${escHtml(settings.whatsappNumber || '')}</div>
        </div>
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;letter-spacing:1.5px;color:#64748b;font-weight:700;">INVOICE</div>
        <div style="font-size:18px;font-weight:800;color:#b91c1c;">#${escHtml(ord.id)}</div>
        <div style="font-size:11.5px;color:#64748b;">${escHtml(ord.createdAt ? new Date(ord.createdAt).toLocaleString() : '')}</div>
      </div>
    </div>
    <div style="display:grid;grid-template-columns:1fr 1fr;gap:16px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:14px;font-size:13px;">
      <div>
        <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Customer &amp; Delivery</div>
        <div style="font-weight:700;">${escHtml(ord.customerName)}</div>
        <div>Phone: ${escHtml(ord.phone)}</div>
        ${ord.email ? `<div>Email: ${escHtml(ord.email)}</div>` : ''}
        <div style="margin-top:4px;color:#334155;">${escHtml(fullAddr)}</div>
        ${ord.note ? `<div style="margin-top:4px;font-size:12px;color:#92400e;">Note: ${escHtml(ord.note)}</div>` : ''}
      </div>
      <div style="text-align:right;">
        <div style="font-size:11px;font-weight:700;color:#64748b;text-transform:uppercase;margin-bottom:4px;">Order &amp; Payment</div>
        <div>Status: <strong style="text-transform:uppercase;">${escHtml(ord.status)}</strong></div>
        <div>Payment: <strong style="text-transform:uppercase;">${escHtml(ord.paymentMethod)}</strong></div>
        ${ord.trxId ? `<div>TrxID: ${escHtml(ord.trxId)}</div>` : ''}
        ${ord.steadfastTrackingCode ? `<div>Tracking: ${escHtml(ord.steadfastTrackingCode)}</div>` : ''}
      </div>
    </div>
    <table>
      <thead>
        <tr>
          <th>Product</th>
          <th>Variant</th>
          <th style="text-align:center;">Qty</th>
          <th style="text-align:right;">Unit</th>
          <th style="text-align:right;">Total</th>
        </tr>
      </thead>
      <tbody>${itemsHtml}</tbody>
    </table>
    <div style="margin-top:18px;display:flex;justify-content:flex-end;">
      <div style="width:240px;font-size:13.5px;">
        <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Subtotal</span><span>৳${Number(ord.subtotal || 0).toLocaleString()}</span></div>
        <div style="display:flex;justify-content:space-between;padding:4px 0;"><span>Delivery Fee</span><span>${Number(ord.deliveryFee || 0) === 0 ? 'Free' : `৳${Number(ord.deliveryFee).toLocaleString()}`}</span></div>
        ${Number(ord.discount || 0) > 0 ? `<div style="display:flex;justify-content:space-between;padding:4px 0;color:#047857;"><span>Discount${ord.couponCode ? ` (${escHtml(ord.couponCode)})` : ''}</span><span>-৳${Number(ord.discount).toLocaleString()}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;padding:8px 0 0;margin-top:6px;border-top:2px solid #111827;font-size:16px;font-weight:800;"><span>Total</span><span>৳${Number(ord.total || 0).toLocaleString()}</span></div>
      </div>
    </div>
    <div style="margin-top:24px;padding-top:12px;border-top:1px dashed #cbd5e1;text-align:center;font-size:11.5px;color:#64748b;">
      ${escHtml(settings.brandNameBn)} · ${escHtml(settings.taglineBn || 'Premium Apparel')} · Thank you for shopping with us!
    </div>
  </div>
</body>
</html>`;

  const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `Bostronir-Invoice-${String(ord.id || 'order').replace(/[^a-zA-Z0-9_-]/g, '')}.html`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
