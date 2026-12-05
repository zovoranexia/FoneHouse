/**
 * Writes the Rewards Club card designs as standalone SVG files into public/brand/rewards/ (front and back for every tier).
 * The logo is embedded, so each file opens on its own (preview, mock-ups, hand-over to a card printer).
 *
 *   node apps/web/scripts/export-rewards-cards.mts
 *
 * Text is live text set in Inter; convert it to outlines in a vector editor before sending the file to print.
 * The QR code and barcode are PLACEHOLDERS: the printer generates the real, per-member codes.
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rewardsCardBack, rewardsCardFront, TIERS, type RewardsTier } from '../src/lib/rewards-card.ts';

const here = dirname(fileURLToPath(import.meta.url));
const publicDir = join(here, '..', 'public');
const logo = `data:image/png;base64,${readFileSync(join(publicDir, 'brand', 'fonehaus-logo.png')).toString('base64')}`;
const out = join(publicDir, 'brand', 'rewards');
mkdirSync(out, { recursive: true });

for (const tier of Object.keys(TIERS) as RewardsTier[]) {
  writeFileSync(join(out, `rewards-card-${tier}-front.svg`), rewardsCardFront({ tier, logoHref: logo, idPrefix: `rc-${tier}-f` }) + '\n');
  writeFileSync(join(out, `rewards-card-${tier}-back.svg`), rewardsCardBack({ tier, logoHref: logo, idPrefix: `rc-${tier}-b` }) + '\n');
}
console.log(`wrote ${Object.keys(TIERS).length * 2} files to ${out}`);
