import { Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'node:crypto';
import { DEFAULT_TIMEZONE, LOCALE_META, resolveLocalized, isLocale, type Locale } from '@fonehaus/shared';
import { AppConfig } from '../../config/app-config';
import { PrismaService } from '../../prisma/prisma.service';
import { SettingsService } from '../../settings/settings.module';

export type DocumentKind = 'slip' | 'receipt';

const LABELS: Record<Locale, Record<string, string>> = {
  en: { slip: 'Order slip — pay at the office', receipt: 'Receipt', order: 'Order', date: 'Date', customer: 'Customer', item: 'Item', qty: 'Qty', price: 'Price', total: 'Total', subtotal: 'Subtotal', discount: 'Discount', shipping: 'Delivery', tax: 'Tax', pickup: 'Pickup location', hours: 'Opening hours', payBy: 'Pay and collect before', present: 'Show this slip (or the order number) at the counter and pay in cash. Items are reserved for you until the time above.', paid: 'PAID', paidOn: 'Paid on', method: 'Payment method', print: 'Print this page' },
  tet: { slip: 'Folha enkomenda — selu iha eskritóriu', receipt: 'Resibu', order: 'Enkomenda', date: 'Data', customer: 'Kliente', item: 'Produtu', qty: 'Kuant.', price: 'Folin', total: 'Total', subtotal: 'Subtotal', discount: 'Deskontu', shipping: 'Entrega', tax: 'Impostu (inklui)', pickup: 'Fatin foti', hours: 'Oras serbisu', payBy: 'Selu no foti molok', present: 'Hatudu folha ne\'e (ka númeru enkomenda) iha balkaun no selu osan kontante. Produtu rezerva ba ita to\'o oras iha leten.', paid: 'SELU ONA', paidOn: 'Selu iha', method: 'Forma pagamentu', print: 'Imprime pájina ne\'e' },
  pt: { slip: 'Folha de encomenda — pagar no escritório', receipt: 'Recibo', order: 'Encomenda', date: 'Data', customer: 'Cliente', item: 'Artigo', qty: 'Qtd.', price: 'Preço', total: 'Total', subtotal: 'Subtotal', discount: 'Desconto', shipping: 'Entrega', tax: 'Imposto (incluído)', pickup: 'Local de levantamento', hours: 'Horário', payBy: 'Pagar e levantar até', present: 'Mostre esta folha (ou o número da encomenda) ao balcão e pague em dinheiro. Os artigos ficam reservados até à hora indicada.', paid: 'PAGO', paidOn: 'Pago em', method: 'Método de pagamento', print: 'Imprimir esta página' },
  id: { slip: 'Slip pesanan — bayar di kantor', receipt: 'Kwitansi', order: 'Pesanan', date: 'Tanggal', customer: 'Pelanggan', item: 'Barang', qty: 'Jml', price: 'Harga', total: 'Total', subtotal: 'Subtotal', discount: 'Diskon', shipping: 'Pengiriman', tax: 'Pajak (termasuk)', pickup: 'Lokasi pengambilan', hours: 'Jam buka', payBy: 'Bayar dan ambil sebelum', present: 'Tunjukkan slip ini (atau nomor pesanan) di kasir dan bayar tunai. Barang ditahan untukmu sampai waktu di atas.', paid: 'LUNAS', paidOn: 'Dibayar pada', method: 'Metode pembayaran', print: 'Cetak halaman ini' },
};

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * Printable order documents (Cash-at-Office slip, receipt). Rendered as standalone HTML with print styles —
 * customers press "Print / Save as PDF" in the browser. Access is by a signed, expiring link (no login and no
 * personal data in the URL), handed out only to people who proved they own the order.
 */
@Injectable()
export class DocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
  ) {}

  private sign(payload: string): string {
    return createHmac('sha256', this.config.jwt.refreshPepper).update(`doc:${payload}`).digest('base64url');
  }

  /** `/api/documents/<token>` — valid for `ttlSeconds` (default 24 h). */
  url(orderId: string, kind: DocumentKind, ttlSeconds = 86_400): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = `${orderId}.${kind}.${exp}`;
    return `/api/documents/${Buffer.from(payload).toString('base64url')}.${this.sign(payload)}`;
  }

  private verify(token: string): { orderId: string; kind: DocumentKind } {
    const [body, sig] = token.split('.');
    if (!body || !sig) throw new UnauthorizedException('Invalid link');
    const payload = Buffer.from(body, 'base64url').toString('utf8');
    const expected = this.sign(payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !timingSafeEqual(a, b)) throw new UnauthorizedException('Invalid link');
    const [orderId, kind, exp] = payload.split('.');
    if (!orderId || (kind !== 'slip' && kind !== 'receipt') || Number(exp) < Date.now() / 1000) throw new UnauthorizedException('This link has expired — open the order again to get a new one');
    return { orderId, kind };
  }

  /** Links to show on an order, depending on its state. */
  linksFor(order: { id: string; paymentMethod: string; status: string; paidAt: Date | null }): { slipUrl: string | null; receiptUrl: string | null } {
    return {
      slipUrl: order.paymentMethod === 'CASH_AT_OFFICE' && order.status === 'AWAITING_PAYMENT' ? this.url(order.id, 'slip') : null,
      receiptUrl: order.paidAt && order.status !== 'CANCELLED' ? this.url(order.id, 'receipt') : null,
    };
  }

  async renderByToken(token: string): Promise<string> {
    const { orderId, kind } = this.verify(token);
    return this.render(orderId, kind);
  }

  async render(orderId: string, kind: DocumentKind): Promise<string> {
    const order = await this.prisma.order.findUnique({ where: { id: orderId }, include: { items: true } });
    if (!order) throw new NotFoundException('Order not found');
    // A slip is only meaningful while the order is waiting for cash; a receipt only once paid.
    if (kind === 'slip' && order.status !== 'AWAITING_PAYMENT') throw new NotFoundException('This slip is no longer valid');
    if (kind === 'receipt' && (!order.paidAt || order.status === 'CANCELLED')) throw new NotFoundException('No receipt for this order');

    const locale: Locale = isLocale(order.locale) ? order.locale : 'en';
    const t = LABELS[locale];
    const intl = LOCALE_META[locale].intl;
    const money = (n: unknown) => new Intl.NumberFormat(intl, { style: 'currency', currency: order.currency }).format(Number(n));
    const dt = (d: Date) => new Intl.DateTimeFormat(intl, { dateStyle: 'medium', timeStyle: 'short', timeZone: DEFAULT_TIMEZONE }).format(d);
    const [office, contact] = await Promise.all([
      this.settings.getValue<Record<string, unknown>>('store.office', {}),
      this.settings.getValue<Record<string, unknown>>('store.contact', {}),
    ]);

    const rows = order.items
      .map((i) => {
        const variant = resolveLocalized(i.variantName, locale);
        return `<tr><td>${esc(resolveLocalized(i.productName, locale))}${variant ? `<br><small>${esc(variant)}</small>` : ''}<br><small class="muted">${esc(i.sku)}</small></td><td class="r">${i.quantity}</td><td class="r">${money(i.unitPrice)}</td><td class="r">${money(i.lineTotal)}</td></tr>`;
      })
      .join('');
    const totals = [
      [t.subtotal, money(order.subtotal)],
      ...(Number(order.discountTotal) > 0 ? [[`${t.discount}${order.couponCode ? ` (${order.couponCode})` : ''}`, `−${money(order.discountTotal)}`]] : []),
      ...(order.fulfillmentMethod === 'DELIVERY' ? [[t.shipping, money(order.shippingTotal)]] : []),
      ...(Number(order.taxTotal) > 0 ? [[t.tax, money(order.taxTotal)]] : []),
    ]
      .map(([k, v]) => `<tr><td colspan="3" class="r">${esc(k)}</td><td class="r">${esc(v)}</td></tr>`)
      .join('');

    const slipBlock =
      kind === 'slip'
        ? `<div class="box"><p class="big">${esc(t.payBy)}: <b>${order.expiresAt ? esc(dt(order.expiresAt)) : '—'}</b></p><p>${esc(t.present)}</p>
           <p><b>${esc(t.pickup)}:</b><br>${esc(office.name)}<br>${esc(office.addressLine)}${office.mapUrl ? `<br><a href="${esc(office.mapUrl)}">${esc(office.mapUrl)}</a>` : ''}</p>
           ${office.openingHours && resolveLocalized(office.openingHours, locale) ? `<p><b>${esc(t.hours)}:</b> ${esc(resolveLocalized(office.openingHours, locale))}</p>` : ''}
           ${contact.phone ? `<p>☎ ${[contact.phone, contact.supportEmail].filter(Boolean).map((v) => esc(v)).join(' · ')}</p>` : ''}</div>`
        : `<div class="box paid"><p class="big">✔ ${esc(t.paid)}</p><p>${esc(t.paidOn)}: ${order.paidAt ? esc(dt(order.paidAt)) : ''} · ${esc(t.method)}: ${esc(order.paymentMethod.replace(/_/g, ' '))}</p></div>`;

    return `<!doctype html><html lang="${locale}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow"><title>${esc(kind === 'slip' ? t.slip : t.receipt)} ${esc(order.orderNumber)}</title>
<style>body{font:14px/1.5 Arial,Helvetica,sans-serif;color:#111827;margin:0;background:#f2f4ff}main{max-width:760px;margin:24px auto;background:#fff;padding:32px;border:1px solid #e3e6f6}
header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:3px solid #2127b0;padding-bottom:16px;margin-bottom:20px}h1{margin:0;font-size:20px;letter-spacing:1px}
.code{font:bold 26px/1.1 'Courier New',monospace;letter-spacing:2px;border:2px dashed #111827;padding:8px 12px;display:inline-block}
table{width:100%;border-collapse:collapse;margin:16px 0}th,td{padding:8px;border-bottom:1px solid #e3e6f6;vertical-align:top;text-align:left}th{background:#f2f4ff;font-size:12px;text-transform:uppercase}.r{text-align:right}
.muted{color:#6b7280}.box{border:1px solid #2127b0;background:#eef0ff;padding:14px 18px;margin:16px 0}.box.paid{border-color:#16a34a;background:#f0fdf4}.big{font-size:16px;margin:0 0 8px}
button{background:#2127b0;color:#fff;border:0;padding:10px 18px;border-radius:6px;font-weight:bold;cursor:pointer}@media print{body{background:#fff}main{border:0;margin:0;padding:0}button{display:none}}</style></head><body><main>
<header><div><h1>FONEHAUS</h1><div class="muted">shop.fonehaus.tl</div></div><div style="text-align:right"><div class="muted">${esc(kind === 'slip' ? t.slip : t.receipt)}</div><div class="code">${esc(order.orderNumber)}</div></div></header>
<p><b>${esc(t.customer)}:</b> ${esc(order.customerName)} · ${esc(order.customerPhone)}<br><b>${esc(t.date)}:</b> ${esc(dt(order.createdAt))}</p>
${slipBlock}
<table><thead><tr><th>${esc(t.item)}</th><th class="r">${esc(t.qty)}</th><th class="r">${esc(t.price)}</th><th class="r">${esc(t.total)}</th></tr></thead><tbody>${rows}${totals}
<tr><td colspan="3" class="r"><b>${esc(t.total)}</b></td><td class="r"><b>${money(order.total)}</b></td></tr></tbody></table>
<p><button onclick="window.print()">${esc(t.print)}</button></p></main></body></html>`;
  }
}
