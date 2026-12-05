# FoneHaus Rewards Club — card concept

Status: **design concept only.** The site has a preview page (`/rewards`, linked from the footer) and the card artwork. There is no points
engine, member number or tier logic behind it yet, so the page says "Coming soon" and promises no figures (no earn rate, no discounts).

## The card
Credit-card size (85.6 x 54 mm), drawn as vector art on an 856 x 540 canvas: `apps/web/src/lib/rewards-card.ts` (one source for the
website and for the exported files).

- **Look:** logo-blue gradient body, a tone-on-tone diamond weave (a nod to Timorese *tais* textiles), the concentric "signal" rings used on
  the website, a white corner swoosh carrying the FoneHaus logo, big italic **REWARDS CLUB**, card number, member name, tier name and a QR code.
- **Back:** magnetic stripe, signature panel, security-code box, barcode, three lines of terms, and the shop address, phone and Instagram handle.
- **Three levels, same artwork, different colour:** Member (logo blue), Plus (navy to steel), Elite (near-black navy with bright blue). The
  level names and how a member moves up are placeholders to be decided by FoneHaus.

## Files
`apps/web/public/brand/rewards/rewards-card-{member,plus,elite}-{front,back}.svg` — regenerate with
`node apps/web/scripts/export-rewards-cards.mts` after editing the design. Text is live text in Inter: convert to outlines before sending to a printer.
The QR code and barcode are **placeholders**; the printer (or the loyalty system) supplies real, per-member codes.

## What it would take to make it real
1. Decide the rules: earn rate, level thresholds, benefits, expiry, what happens to returns.
2. Data model: member number (unique, check digit), points ledger, level, link to the customer account; admin screens to adjust points.
3. Checkout: show points earned, redeem at checkout, store the redemption on the order.
4. Store use: a QR / barcode scan screen for staff (or a customer wallet pass), and a "my card" page under *My account*.
5. Print: choose card stock, send the outlined SVGs, variable-data printing for number and QR.
