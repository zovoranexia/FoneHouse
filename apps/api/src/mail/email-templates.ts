import type { Locale } from '@fonehaus/shared';

export type EmailKind =
  | 'orderPlaced'
  | 'proofReceived'
  | 'paymentApproved'
  | 'paymentRejected'
  | 'orderShipped'
  | 'readyForPickup'
  | 'orderCompleted'
  | 'orderCancelled'
  | 'passwordReset'
  | 'verifyEmail';

export interface EmailVars {
  name: string;
  orderNumber?: string;
  total?: string;
  trackUrl?: string;
  reason?: string;
  carrier?: string;
  trackingNumber?: string;
  expiresAt?: string;
  resetUrl?: string;
  verifyUrl?: string;
  office?: string;
}

type Copy = { subject: string; intro: string; action?: string };
type Dict = Record<EmailKind, Copy>;

/**
 * Transactional e-mail copy in the four storefront languages. Placeholders are {name}, {orderNumber}, {total},
 * {reason}, {carrier}, {trackingNumber}, {expiresAt}, {office}. English is the fallback.
 */
const COPY: Record<Locale, Dict> = {
  en: {
    orderPlaced: { subject: 'Order {orderNumber} received', intro: 'Hi {name}, thank you for your order {orderNumber} ({total}). We are holding your items until {expiresAt} — please complete your payment before then.', action: 'View your order' },
    proofReceived: { subject: 'We received your payment proof for {orderNumber}', intro: 'Hi {name}, we received your payment details for order {orderNumber}. Our finance team will verify them shortly and confirm by e-mail.', action: 'Track your order' },
    paymentApproved: { subject: 'Payment confirmed for {orderNumber}', intro: 'Hi {name}, your payment for order {orderNumber} ({total}) is confirmed. We are now preparing your order.', action: 'Track your order' },
    paymentRejected: { subject: 'Action needed: payment for {orderNumber} could not be verified', intro: 'Hi {name}, we could not verify your payment for order {orderNumber}. Reason: {reason}. Please upload a new receipt before {expiresAt}.', action: 'Upload a new receipt' },
    orderShipped: { subject: 'Order {orderNumber} is on its way', intro: 'Hi {name}, your order {orderNumber} has been shipped. Carrier: {carrier}. Tracking number: {trackingNumber}.', action: 'Track your order' },
    readyForPickup: { subject: 'Order {orderNumber} is ready for pickup', intro: 'Hi {name}, your order {orderNumber} is ready for pickup at {office}. Please bring your order number and a photo ID.', action: 'View your order' },
    orderCompleted: { subject: 'Thank you — order {orderNumber} completed', intro: 'Hi {name}, order {orderNumber} is complete. Thank you for shopping with FoneHaus!', action: 'View your order' },
    orderCancelled: { subject: 'Order {orderNumber} was cancelled', intro: 'Hi {name}, order {orderNumber} has been cancelled. Reason: {reason}. If you already paid, we will contact you about your refund.', action: 'View your order' },
    passwordReset: { subject: 'Reset your FoneHaus password', intro: 'Hi {name}, we received a request to reset your password. This link works for 1 hour. If you did not ask for it, you can ignore this e-mail.', action: 'Choose a new password' },
    verifyEmail: { subject: 'Confirm your e-mail address', intro: 'Hi {name}, welcome to FoneHaus! Please confirm your e-mail address to activate your account. This link works for 48 hours. If you did not create an account, you can ignore this e-mail.', action: 'Confirm e-mail address' },
  },
  tet: {
    orderPlaced: { subject: 'Enkomenda {orderNumber} simu ona', intro: 'Olá {name}, obrigadu ba ita-nia enkomenda {orderNumber} ({total}). Ami rai ita-nia produtu to\'o {expiresAt} — favór kompleta pagamentu molok data ne\'e.', action: 'Haree ita-nia enkomenda' },
    proofReceived: { subject: 'Ami simu ita-nia komprovativu pagamentu ba {orderNumber}', intro: 'Olá {name}, ami simu ona detallu pagamentu ba enkomenda {orderNumber}. Ami-nia ekipa finansa sei verifika lalais no konfirma liu husi emaíl.', action: 'Tuir ita-nia enkomenda' },
    paymentApproved: { subject: 'Pagamentu konfirmadu ba {orderNumber}', intro: 'Olá {name}, ita-nia pagamentu ba enkomenda {orderNumber} ({total}) konfirmadu ona. Ami agora prepara ita-nia enkomenda.', action: 'Tuir ita-nia enkomenda' },
    paymentRejected: { subject: 'Presiza asaun: pagamentu ba {orderNumber} la bele verifika', intro: 'Olá {name}, ami la bele verifika ita-nia pagamentu ba enkomenda {orderNumber}. Razaun: {reason}. Favór upload resibu foun molok {expiresAt}.', action: 'Upload resibu foun' },
    orderShipped: { subject: 'Enkomenda {orderNumber} iha dalan ona', intro: 'Olá {name}, ita-nia enkomenda {orderNumber} haruka ona. Transportadór: {carrier}. Númeru tuir: {trackingNumber}.', action: 'Tuir ita-nia enkomenda' },
    readyForPickup: { subject: 'Enkomenda {orderNumber} prontu atu foti', intro: 'Olá {name}, ita-nia enkomenda {orderNumber} prontu atu foti iha {office}. Favór lori númeru enkomenda no dokumentu identidade.', action: 'Haree ita-nia enkomenda' },
    orderCompleted: { subject: 'Obrigadu — enkomenda {orderNumber} kompletu', intro: 'Olá {name}, enkomenda {orderNumber} kompletu ona. Obrigadu ba ita-nia sosa iha FoneHaus!', action: 'Haree ita-nia enkomenda' },
    orderCancelled: { subject: 'Enkomenda {orderNumber} kansela ona', intro: 'Olá {name}, enkomenda {orderNumber} kansela ona. Razaun: {reason}. Se ita selu ona, ami sei kontaktu ita kona-ba ita-nia osan fila.', action: 'Haree ita-nia enkomenda' },
    passwordReset: { subject: 'Muda ita-nia password FoneHaus', intro: 'Olá {name}, ami simu pedidu atu muda ita-nia password. Liña ne\'e funsiona oras 1. Se laós ita mak husu, ignora emaíl ne\'e.', action: 'Hili password foun' },
    verifyEmail: { subject: 'Konfirma ita-nia enderesu emaíl', intro: 'Olá {name}, bemvindu ba FoneHaus! Favór konfirma ita-nia enderesu emaíl atu ativa ita-nia konta. Liña ne\'e funsiona oras 48. Se laós ita mak kria konta, ignora emaíl ne\'e.', action: 'Konfirma enderesu emaíl' },
  },
  pt: {
    orderPlaced: { subject: 'Encomenda {orderNumber} recebida', intro: 'Olá {name}, obrigado pela sua encomenda {orderNumber} ({total}). Reservámos os seus artigos até {expiresAt} — conclua o pagamento antes dessa data.', action: 'Ver a encomenda' },
    proofReceived: { subject: 'Recebemos o comprovativo de pagamento de {orderNumber}', intro: 'Olá {name}, recebemos os dados de pagamento da encomenda {orderNumber}. A nossa equipa financeira vai verificá-los em breve e confirmar por e-mail.', action: 'Acompanhar a encomenda' },
    paymentApproved: { subject: 'Pagamento confirmado para {orderNumber}', intro: 'Olá {name}, o pagamento da encomenda {orderNumber} ({total}) foi confirmado. Estamos a preparar a sua encomenda.', action: 'Acompanhar a encomenda' },
    paymentRejected: { subject: 'Ação necessária: não foi possível verificar o pagamento de {orderNumber}', intro: 'Olá {name}, não conseguimos verificar o pagamento da encomenda {orderNumber}. Motivo: {reason}. Envie um novo comprovativo até {expiresAt}.', action: 'Enviar novo comprovativo' },
    orderShipped: { subject: 'A encomenda {orderNumber} está a caminho', intro: 'Olá {name}, a encomenda {orderNumber} foi enviada. Transportadora: {carrier}. Número de seguimento: {trackingNumber}.', action: 'Acompanhar a encomenda' },
    readyForPickup: { subject: 'A encomenda {orderNumber} está pronta para levantamento', intro: 'Olá {name}, a encomenda {orderNumber} está pronta para levantamento em {office}. Traga o número da encomenda e um documento de identificação.', action: 'Ver a encomenda' },
    orderCompleted: { subject: 'Obrigado — encomenda {orderNumber} concluída', intro: 'Olá {name}, a encomenda {orderNumber} está concluída. Obrigado por comprar na FoneHaus!', action: 'Ver a encomenda' },
    orderCancelled: { subject: 'A encomenda {orderNumber} foi cancelada', intro: 'Olá {name}, a encomenda {orderNumber} foi cancelada. Motivo: {reason}. Se já pagou, contactaremos para tratar do reembolso.', action: 'Ver a encomenda' },
    passwordReset: { subject: 'Redefina a sua palavra-passe da FoneHaus', intro: 'Olá {name}, recebemos um pedido para redefinir a sua palavra-passe. Esta ligação é válida durante 1 hora. Se não foi você, ignore este e-mail.', action: 'Escolher nova palavra-passe' },
    verifyEmail: { subject: 'Confirme o seu endereço de e-mail', intro: 'Olá {name}, bem-vindo à FoneHaus! Confirme o seu endereço de e-mail para ativar a conta. Esta ligação é válida durante 48 horas. Se não criou uma conta, ignore este e-mail.', action: 'Confirmar e-mail' },
  },
  id: {
    orderPlaced: { subject: 'Pesanan {orderNumber} diterima', intro: 'Halo {name}, terima kasih atas pesananmu {orderNumber} ({total}). Barangmu kami tahan sampai {expiresAt} — selesaikan pembayaran sebelum waktu itu.', action: 'Lihat pesanan' },
    proofReceived: { subject: 'Bukti pembayaran {orderNumber} sudah kami terima', intro: 'Halo {name}, kami menerima data pembayaran untuk pesanan {orderNumber}. Tim keuangan akan segera memverifikasi dan mengonfirmasi lewat e-mail.', action: 'Lacak pesanan' },
    paymentApproved: { subject: 'Pembayaran {orderNumber} dikonfirmasi', intro: 'Halo {name}, pembayaran pesanan {orderNumber} ({total}) sudah dikonfirmasi. Kami sedang menyiapkan pesananmu.', action: 'Lacak pesanan' },
    paymentRejected: { subject: 'Perlu tindakan: pembayaran {orderNumber} tidak dapat diverifikasi', intro: 'Halo {name}, kami tidak dapat memverifikasi pembayaran pesanan {orderNumber}. Alasan: {reason}. Silakan unggah bukti baru sebelum {expiresAt}.', action: 'Unggah bukti baru' },
    orderShipped: { subject: 'Pesanan {orderNumber} sedang dikirim', intro: 'Halo {name}, pesanan {orderNumber} sudah dikirim. Kurir: {carrier}. Nomor resi: {trackingNumber}.', action: 'Lacak pesanan' },
    readyForPickup: { subject: 'Pesanan {orderNumber} siap diambil', intro: 'Halo {name}, pesanan {orderNumber} siap diambil di {office}. Bawa nomor pesanan dan tanda pengenal.', action: 'Lihat pesanan' },
    orderCompleted: { subject: 'Terima kasih — pesanan {orderNumber} selesai', intro: 'Halo {name}, pesanan {orderNumber} sudah selesai. Terima kasih telah berbelanja di FoneHaus!', action: 'Lihat pesanan' },
    orderCancelled: { subject: 'Pesanan {orderNumber} dibatalkan', intro: 'Halo {name}, pesanan {orderNumber} telah dibatalkan. Alasan: {reason}. Jika sudah membayar, kami akan menghubungimu soal pengembalian dana.', action: 'Lihat pesanan' },
    passwordReset: { subject: 'Atur ulang kata sandi FoneHaus', intro: 'Halo {name}, kami menerima permintaan untuk mengatur ulang kata sandimu. Tautan ini berlaku 1 jam. Jika bukan kamu, abaikan e-mail ini.', action: 'Pilih kata sandi baru' },
    verifyEmail: { subject: 'Konfirmasi alamat e-mail Anda', intro: 'Halo {name}, selamat datang di FoneHaus! Konfirmasi alamat e-mail untuk mengaktifkan akun. Tautan ini berlaku 48 jam. Jika bukan Anda yang mendaftar, abaikan e-mail ini.', action: 'Konfirmasi e-mail' },
  },
};

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function fill(template: string, vars: EmailVars): string {
  return template.replace(/\{(\w+)\}/g, (_, key: keyof EmailVars) => vars[key] ?? '');
}

export interface RenderedEmail {
  subject: string;
  html: string;
  text: string;
}

export function renderEmail(kind: EmailKind, locale: Locale, vars: EmailVars): RenderedEmail {
  const copy = COPY[locale]?.[kind] ?? COPY.en[kind];
  const subject = fill(copy.subject, vars);
  const intro = fill(copy.intro, vars);
  const link = kind === 'passwordReset' ? vars.resetUrl : kind === 'verifyEmail' ? vars.verifyUrl : vars.trackUrl;
  const action = copy.action && link ? { label: copy.action, url: link } : null;

  const text = [intro, action ? `${action.label}: ${action.url}` : '', '— FoneHaus · shop.fonehaus.tl'].filter(Boolean).join('\n\n');
  const html = `<!doctype html><html lang="${locale}"><body style="margin:0;background:#f2f4ff;font-family:Arial,Helvetica,sans-serif;color:#111827">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
<table role="presentation" width="560" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border:1px solid #e3e6f6;border-radius:8px">
<tr><td style="padding:20px 28px;background:#2127b0;border-radius:8px 8px 0 0;color:#ffffff;font-size:18px;font-weight:bold;letter-spacing:1px">FONEHAUS</td></tr>
<tr><td style="padding:28px;font-size:15px;line-height:1.6">
<h1 style="margin:0 0 16px;font-size:18px">${escapeHtml(subject)}</h1>
<p style="margin:0 0 20px">${escapeHtml(intro)}</p>
${action ? `<p style="margin:0 0 8px"><a href="${escapeHtml(action.url)}" style="display:inline-block;background:#2127b0;color:#ffffff;text-decoration:none;padding:12px 22px;border-radius:6px;font-weight:bold">${escapeHtml(action.label)}</a></p>` : ''}
</td></tr>
<tr><td style="padding:16px 28px;border-top:1px solid #e3e6f6;font-size:12px;color:#6b7280">FoneHaus · shop.fonehaus.tl</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, html, text };
}
