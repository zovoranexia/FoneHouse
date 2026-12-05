/**
 * FoneHaus Rewards Club card — a vector design (credit-card size 85.6 x 54 mm, drawn on an 856 x 540 canvas).
 * One source for the website (inline SVG on /rewards) and for the print / preview files exported by
 * `apps/web/scripts/export-rewards-cards.mts` into public/brand/rewards/.
 *
 * Elements: logo-blue gradient body, tone-on-tone diamond weave (a nod to Timorese tais textiles), the concentric "signal" rings used
 * on the site, a white corner swoosh carrying the logo, big italic REWARDS CLUB, number, tier name and a QR code
 * (PLACEHOLDER modules until the real code is generated for the member).
 */
export type RewardsTier = 'member' | 'plus' | 'elite';

interface Theme {
  from: string;
  to: string;
  glow: string;
  accent: string;
  label: string;
}

export const TIERS: Record<RewardsTier, Theme> = {
  member: { from: '#14188f', to: '#3a42e0', glow: '#8f97ff', accent: '#cfd3ff', label: 'MEMBER' },
  plus: { from: '#080c3d', to: '#2a3a97', glow: '#7f8cff', accent: '#d6dbf5', label: 'PLUS' },
  elite: { from: '#03041a', to: '#161a58', glow: '#4b53f0', accent: '#aab0ff', label: 'ELITE' },
};

interface Options {
  tier?: RewardsTier;
  /** URL or data URI of the square FoneHaus logo (public/brand/fonehaus-logo.png). */
  logoHref: string;
  number?: string;
  name?: string;
  tagline?: string;
  scanText?: string;
  /** Back of the card: address / phone / social lines. */
  contactLines?: string[];
}

const W = 856;
const H = 540;
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Deterministic placeholder QR: 25 x 25 modules with the three finder squares. */
function qrModules(x0: number, y0: number, size: number, seed = 7): string {
  const n = 25;
  const m = size / n;
  let s = seed;
  const rnd = () => {
    s = (s * 1664525 + 1013904223) % 4294967296;
    return s / 4294967296;
  };
  const finder = (cx: number, cy: number) => cx < 7 && cy < 7 ? true : cx >= n - 7 && cy < 7 ? true : cx < 7 && cy >= n - 7;
  let d = '';
  for (let cy = 0; cy < n; cy++) {
    for (let cx = 0; cx < n; cx++) {
      if (finder(cx, cy)) continue;
      if (cx > 9 && cx < 15 && cy > 9 && cy < 15) continue; // room for the logo
      if (rnd() < 0.48) d += `M${(x0 + cx * m).toFixed(2)} ${(y0 + cy * m).toFixed(2)}h${m.toFixed(2)}v${m.toFixed(2)}h-${m.toFixed(2)}z`;
    }
  }
  const eye = (ex: number, ey: number) => {
    const X = x0 + ex * m;
    const Y = y0 + ey * m;
    return `<rect x="${X}" y="${Y}" width="${7 * m}" height="${7 * m}" fill="#0b1034"/><rect x="${X + m}" y="${Y + m}" width="${5 * m}" height="${5 * m}" fill="#fff"/><rect x="${X + 2 * m}" y="${Y + 2 * m}" width="${3 * m}" height="${3 * m}" fill="#0b1034"/>`;
  };
  return `<path d="${d}" fill="#0b1034"/>${eye(0, 0)}${eye(n - 7, 0)}${eye(0, n - 7)}`;
}

/** Deterministic Code-128-style bars for the back. */
function barcode(x0: number, y0: number, w: number, h: number, seed = 11): string {
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  let x = x0;
  let out = '';
  while (x < x0 + w - 6) {
    const bw = 2 + Math.floor(rnd() * 4);
    if (rnd() < 0.62) out += `<rect x="${x}" y="${y0}" width="${bw}" height="${h}"/>`;
    x += bw + 1 + Math.floor(rnd() * 2);
  }
  return `<g fill="#0b1034">${out}</g>`;
}

function defs(t: Theme, id: string): string {
  return `<defs>
    <linearGradient id="${id}-bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${t.from}"/><stop offset="1" stop-color="${t.to}"/></linearGradient>
    <radialGradient id="${id}-glow" cx="0.85" cy="0.1" r="0.7"><stop offset="0" stop-color="${t.glow}" stop-opacity="0.55"/><stop offset="1" stop-color="${t.glow}" stop-opacity="0"/></radialGradient>
    <linearGradient id="${id}-fade" x1="0" y1="0" x2="1" y2="1"><stop offset="0.25" stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity="1"/></linearGradient>
    <mask id="${id}-weave-mask"><rect width="${W}" height="${H}" fill="url(#${id}-fade)"/></mask>
    <linearGradient id="${id}-swoosh" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#d7dbff"/></linearGradient>
    <clipPath id="${id}-clip"><rect width="${W}" height="${H}" rx="38"/></clipPath>
    <pattern id="${id}-weave" width="72" height="72" patternUnits="userSpaceOnUse">
      <path d="M36 6 L66 36 L36 66 L6 36 Z" fill="none" stroke="#fff" stroke-width="2"/>
      <path d="M36 20 L52 36 L36 52 L20 36 Z" fill="none" stroke="#fff" stroke-width="2"/>
      <rect x="33" y="33" width="6" height="6" fill="#fff"/>
      <path d="M0 0h10v10H0zM62 0h10v10H62zM0 62h10v10H0zM62 62h10v10H62z" fill="#fff"/>
      <path d="M36 0v6M36 66v6M0 36h6M66 36h6" stroke="#fff" stroke-width="2"/>
    </pattern>
  </defs>`;
}

/** Front of the card. `idPrefix` keeps ids unique when several cards sit on one page. */
export function rewardsCardFront(o: Options & { idPrefix?: string }): string {
  const tier = o.tier ?? 'member';
  const t = TIERS[tier];
  const id = o.idPrefix ?? `rc-${tier}-f`;
  const number = o.number ?? '0000 0000 0000 0000';
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="FoneHaus Rewards Club card, ${t.label.toLowerCase()}">
  ${defs(t, id)}
  <g clip-path="url(#${id}-clip)">
    <rect width="${W}" height="${H}" fill="url(#${id}-bg)"/>
    <rect width="${W}" height="${H}" fill="url(#${id}-glow)"/>
    <g mask="url(#${id}-weave-mask)" opacity="0.11"><rect width="${W}" height="${H}" fill="url(#${id}-weave)"/></g>
    <g fill="none" stroke="#fff">
      <circle cx="130" cy="470" r="150" stroke-opacity="0.10" stroke-width="2"/>
      <circle cx="130" cy="470" r="250" stroke-opacity="0.08" stroke-width="2"/>
      <circle cx="130" cy="470" r="350" stroke-opacity="0.06" stroke-width="2"/>
      <circle cx="130" cy="470" r="450" stroke-opacity="0.04" stroke-width="2"/>
    </g>
    <circle cx="130" cy="470" r="150" fill="#fff" fill-opacity="0.035"/>
    <path d="M470 0 H${W} V232 C760 170 610 95 470 0 Z" fill="url(#${id}-swoosh)"/>
    <image href="${esc(o.logoHref)}" xlink:href="${esc(o.logoHref)}" x="712" y="34" width="92" height="92"/>
    <text x="56" y="74" fill="${t.accent}" font-family="Inter, Arial, sans-serif" font-size="19" font-weight="700" letter-spacing="3.5">${esc(o.tagline ?? 'MORE PHONES. MORE CHOICE.')}</text>
    <g font-family="Inter, Arial, sans-serif" font-style="italic" font-weight="900">
      <text x="52" y="232" fill="#fff" font-size="112" letter-spacing="-3">REWARDS</text>
      <text x="52" y="338" fill="${t.accent}" font-size="112" letter-spacing="-3">CLUB</text>
    </g>
    <rect x="52" y="372" width="136" height="136" rx="16" fill="#fff"/>
    ${qrModules(64, 384, 112)}
    <rect x="102" y="434" width="12" height="12" rx="3" fill="#fff"/>
    <image href="${esc(o.logoHref)}" xlink:href="${esc(o.logoHref)}" x="103" y="435" width="10" height="10"/>
    <text x="210" y="414" fill="#fff" fill-opacity="0.78" font-family="Inter, Arial, sans-serif" font-size="17" font-weight="600">${esc(o.scanText ?? 'Scan to see how it works')}</text>
    <text x="210" y="466" fill="#fff" font-family="Inter, Arial, sans-serif" font-size="38" font-weight="700" letter-spacing="3">${esc(number)}</text>
    <text x="210" y="502" fill="${t.accent}" font-family="Inter, Arial, sans-serif" font-size="18" font-weight="700" letter-spacing="5">${esc(o.name ?? 'MEMBER NAME')}</text>
    <text x="804" y="502" fill="${t.accent}" text-anchor="end" font-family="Inter, Arial, sans-serif" font-size="20" font-weight="800" letter-spacing="6">${t.label}</text>
  </g>
</svg>`;
}

/** Back of the card: magnetic stripe, signature panel, barcode, short terms and the shop's contact lines. */
export function rewardsCardBack(o: Options & { idPrefix?: string }): string {
  const tier = o.tier ?? 'member';
  const t = TIERS[tier];
  const id = o.idPrefix ?? `rc-${tier}-b`;
  const lines = o.contactLines ?? ['Level 1 & 2, Timor Plaza, Dili, Timor-Leste', '+670 7307 5555', 'fonehaustimor'];
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="FoneHaus Rewards Club card, back">
  ${defs(t, id)}
  <g clip-path="url(#${id}-clip)">
    <rect width="${W}" height="${H}" fill="url(#${id}-bg)"/>
    <rect width="${W}" height="${H}" fill="url(#${id}-glow)" opacity="0.6"/>
    <g mask="url(#${id}-weave-mask)" opacity="0.08"><rect width="${W}" height="${H}" fill="url(#${id}-weave)"/></g>
    <rect y="58" width="${W}" height="84" fill="#05061a"/>
    <rect x="52" y="176" width="540" height="62" rx="8" fill="#fff"/>
    <text x="68" y="200" fill="#586a80" font-family="Inter, Arial, sans-serif" font-size="13" font-weight="600" letter-spacing="1.5">AUTHORISED SIGNATURE</text>
    <rect x="612" y="176" width="192" height="62" rx="8" fill="#fff"/>
    <text x="708" y="214" text-anchor="middle" fill="#0b1034" font-family="Inter, Arial, sans-serif" font-size="22" font-weight="800" letter-spacing="3">0000</text>
    <rect x="52" y="272" width="270" height="116" rx="12" fill="#fff"/>
    ${barcode(68, 288, 238, 62)}
    <text x="187" y="372" text-anchor="middle" fill="#0b1034" font-family="Inter, Arial, sans-serif" font-size="15" font-weight="600" letter-spacing="3">0000 0000 0000 0000</text>
    <g fill="#fff" font-family="Inter, Arial, sans-serif">
      <text x="352" y="296" font-size="14" font-weight="700" fill-opacity="0.95">FoneHaus Rewards Club</text>
      <text x="352" y="322" font-size="12.5" fill-opacity="0.78">Show this card or sign in at checkout to collect member benefits.</text>
      <text x="352" y="342" font-size="12.5" fill-opacity="0.78">The card stays the property of FoneHaus and is not transferable.</text>
      <text x="352" y="362" font-size="12.5" fill-opacity="0.78">If found, please return it to any FoneHaus store.</text>
    </g>
    <g font-family="Inter, Arial, sans-serif" fill="${t.accent}" font-size="14" font-weight="600">
      ${lines.map((l, i) => `<text x="52" y="${430 + i * 24}">${esc(l)}</text>`).join('')}
    </g>
    <image href="${esc(o.logoHref)}" xlink:href="${esc(o.logoHref)}" x="712" y="412" width="92" height="92"/>
  </g>
</svg>`;
}
