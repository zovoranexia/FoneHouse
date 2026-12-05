import type { PaymentIntegrationMode, PaymentMethod, PrismaClient } from '@prisma/client';
import type {
  BankTransferConfig,
  CashAtOfficeConfig,
  MobileWalletConfig,
  PayPalConfig,
} from '@fonehaus/shared';
import { L, json } from './i18n';

// Production gets a marker the API refuses to enable (PaymentConfigService.missingConfig); development gets obviously fake
// demo values so the checkout can be exercised end to end without any setup.
const IS_PROD = process.env.NODE_ENV === 'production';
const PLACEHOLDER = IS_PROD ? 'REPLACE-IN-ADMIN' : 'DEMO-0000-0001';

interface PaymentSeed {
  method: PaymentMethod;
  integrationMode: PaymentIntegrationMode;
  sortOrder: number;
  /** Enabled out of the box in development only; in production every method starts disabled. */
  enableInDev: boolean;
  displayName: ReturnType<typeof L>;
  instructions: ReturnType<typeof L>;
  config: BankTransferConfig | MobileWalletConfig | PayPalConfig | CashAtOfficeConfig;
}

const PAYMENTS: PaymentSeed[] = [
  {
    method: 'BANK_TRANSFER',
    integrationMode: 'MANUAL',
    sortOrder: 1,
    enableInDev: true,
    displayName: L('Bank Transfer', 'Transferénsia Bankária', 'Transferência Bancária', 'Transfer Bank'),
    instructions: L(
      'Transfer the exact order total to one of the accounts below and use your order number as the payment reference. Then upload your transfer receipt — we verify it and confirm your order.',
      'Transfere montante total enkomenda nian ba konta ida iha okos no uza ita-nia númeru enkomenda nu\'udar referénsia. Depois upload ita-nia resibu transferénsia — ami verifika no konfirma ita-nia enkomenda.',
      'Transfira o valor exato da encomenda para uma das contas abaixo e use o número da encomenda como referência. Depois carregue o comprovativo da transferência — nós verificamos e confirmamos a sua encomenda.',
      'Transfer jumlah pesanan yang tepat ke salah satu rekening di bawah ini dan gunakan nomor pesanan sebagai referensi. Lalu unggah bukti transfer — kami akan memverifikasi dan mengonfirmasi pesananmu.',
    ),
    config: {
      accounts: [
        { bankName: 'BNCTL (Banco Nacional de Comércio de Timor-Leste)', accountName: 'FoneHaus', accountNumber: PLACEHOLDER, branch: 'Dili' },
        { bankName: 'BNU (Banco Nacional Ultramarino)', accountName: 'FoneHaus', accountNumber: PLACEHOLDER, branch: 'Dili' },
        { bankName: 'Bank Mandiri Timor-Leste', accountName: 'FoneHaus', accountNumber: PLACEHOLDER, branch: 'Dili' },
      ],
      referenceHint: 'Use your order number (e.g. VNV-260315-7K2Q) as the transfer reference.',
    } satisfies BankTransferConfig,
  },
  {
    method: 'PAYPAL',
    integrationMode: 'API',
    sortOrder: 2,
    enableInDev: false, // needs sandbox credentials before it can work
    displayName: L('PayPal', 'PayPal', 'PayPal', 'PayPal'),
    instructions: L(
      'You will be redirected to PayPal to pay securely. Your order is confirmed automatically as soon as PayPal confirms the payment.',
      'Ita sei lori ba PayPal atu selu ho seguru. Ita-nia enkomenda konfirma automatikamente bainhira PayPal konfirma pagamentu.',
      'Será redirecionado para o PayPal para pagar em segurança. A sua encomenda é confirmada automaticamente assim que o PayPal confirmar o pagamento.',
      'Kamu akan diarahkan ke PayPal untuk membayar dengan aman. Pesananmu dikonfirmasi otomatis begitu PayPal mengonfirmasi pembayaran.',
    ),
    config: { clientId: '', currency: 'USD', brandName: 'FoneHaus' } satisfies PayPalConfig,
  },
  {
    method: 'TPAY',
    integrationMode: 'MANUAL',
    sortOrder: 3,
    enableInDev: true,
    displayName: L('T-Pay (Telemor)', 'T-Pay (Telemor)', 'T-Pay (Telemor)', 'T-Pay (Telemor)'),
    instructions: L(
      'Send the order total to our T-Pay merchant number (or scan the QR code) from your T-Pay app. Then enter the T-Pay transaction ID and upload a screenshot of the confirmation.',
      'Haruka montante total enkomenda nian ba ami-nia númeru merchant T-Pay (ka scan kódigu QR) husi ita-nia app T-Pay. Depois tau ID tranzasaun T-Pay no upload screenshot konfirmasaun.',
      'Envie o valor total da encomenda para o nosso número de comerciante T-Pay (ou leia o código QR) na sua app T-Pay. Depois introduza o ID da transação T-Pay e carregue uma captura de ecrã da confirmação.',
      'Kirim total pesanan ke nomor merchant T-Pay kami (atau pindai kode QR) dari aplikasi T-Pay-mu. Lalu masukkan ID transaksi T-Pay dan unggah tangkapan layar konfirmasi.',
    ),
    config: { merchantNumber: PLACEHOLDER, merchantName: 'FoneHaus' } satisfies MobileWalletConfig,
  },
  {
    method: 'MOSAN',
    integrationMode: 'MANUAL',
    sortOrder: 4,
    enableInDev: true,
    displayName: L('Mosan (Telkomcel)', 'Mosan (Telkomcel)', 'Mosan (Telkomcel)', 'Mosan (Telkomcel)'),
    instructions: L(
      'Send the order total to our Mosan merchant number (or scan the QR code). Then enter the Mosan transaction reference and upload your receipt.',
      'Haruka montante total enkomenda nian ba ami-nia númeru merchant Mosan (ka scan kódigu QR). Depois tau referénsia tranzasaun Mosan no upload ita-nia resibu.',
      'Envie o valor total da encomenda para o nosso número de comerciante Mosan (ou leia o código QR). Depois introduza a referência da transação Mosan e carregue o comprovativo.',
      'Kirim total pesanan ke nomor merchant Mosan kami (atau pindai kode QR). Lalu masukkan referensi transaksi Mosan dan unggah buktinya.',
    ),
    config: { merchantNumber: PLACEHOLDER, merchantName: 'FoneHaus' } satisfies MobileWalletConfig,
  },
  {
    method: 'CASH_AT_OFFICE',
    integrationMode: 'MANUAL',
    sortOrder: 5,
    enableInDev: true,
    displayName: L('Cash at Office', 'Osan Kontante iha Eskritóriu', 'Dinheiro no Escritório', 'Tunai di Kantor'),
    instructions: L(
      'Reserve your items now and pay in cash at our office within the pickup window. Print or save your order slip and bring it with you.',
      'Rezerva ita-nia produtu agora no selu osan kontante iha ami-nia eskritóriu iha periodu foti nian. Imprime ka rai ita-nia folha enkomenda no lori mai.',
      'Reserve os seus artigos agora e pague em dinheiro no nosso escritório dentro do prazo de levantamento. Imprima ou guarde a folha da encomenda e traga-a consigo.',
      'Pesan barangmu sekarang dan bayar tunai di kantor kami dalam batas waktu pengambilan. Cetak atau simpan slip pesanan dan bawa saat datang.',
    ),
    config: { pickupWindowHours: 48 } satisfies CashAtOfficeConfig,
  },
];

/** Creates any missing payment-method rows. Existing rows (admin edits) are never overwritten. */
export async function seedPaymentMethods(prisma: PrismaClient): Promise<void> {
  const isProd = process.env.NODE_ENV === 'production';
  for (const p of PAYMENTS) {
    await prisma.paymentMethodConfig.upsert({
      where: { method: p.method },
      update: {},
      create: {
        method: p.method,
        isEnabled: !isProd && p.enableInDev,
        integrationMode: p.integrationMode,
        environment: 'SANDBOX',
        displayName: json(p.displayName),
        instructions: json(p.instructions),
        config: json(p.config),
        sortOrder: p.sortOrder,
      },
    });
  }
  if (isProd) {
    console.log('  production: all payment methods created DISABLED — enable them in Admin → Settings → Payments after entering real account details.');
  } else {
    console.log(`  bank accounts / merchant numbers are the fake demo value "${PLACEHOLDER}" — set real values in Admin → Settings → Payments before going live.`);
  }
}
