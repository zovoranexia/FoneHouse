# FoneHaus catalog images – what was done

Source: the 27 supplied images (20 original + 7 added later; the originals live in `Catalog\`, read-only, untouched).
Tools: Python 3 with PIL / numpy / scipy only (no AI model, nothing downloaded). Every output was opened and checked by eye.
`manifest.json` lists every product (slug, name, brand, category, `main`, `gallery[]`, `mainMode` = `cutout` | `crop`, `posterPriceUsd`, `posterFacts`, `notes`).

## Rules that were applied
* **NWTL DEPARTMENT STORE appears nowhere** (checked on all 22 gallery files, 25 mains, 7 heroes, 6 categories, favicons).
  Method: *cropped away* where the logo sat in a bottom strip that holds nothing else of value (18, 19, 20, 22, 23, 26, 29, 30, hoco fan);
  *painted out from the surrounding backdrop* (Laplace/“harmonic” fill, + a little grain) where the logo sits on a smooth gradient and a crop would cut a product
  or price badge (17, 31, 32 bottom-left; 21 collage header; hoco Y41 and EQ2 top-right bar).
* `HAU BADINAS`, `ESTEFANIA`, `Nadia Ly Vall` credits are **absent from every `main.webp` and every hero**. They remain in some `gallery-*` posters on purpose:
  `samsung-galaxy-a27-5g/gallery-1,2` (Hau Badinas) and `samsung-galaxy-a17-5g/gallery-1` (ESTEFANIA), `samsung-galaxy-a37-5g/gallery-1` (Nadia Ly Vall).
* The small **FoneHaus** tile/wordmark is kept in gallery posters (own brand), but removed from every main image.

## main.webp: cut-outs vs crops
**Keyed cut-outs** (backdrop removed, product placed on a white→#eef0ff studio gradient with a soft contact shadow, 1200×1200):
`samsung-galaxy-a07s`, `jbl-charge-essential-3-se` (hue key on the teal photo), `jbl-live-beam-4`, `jbl-live-680nc`, `jbl-partybox-330`,
`jbl-partybox-on-the-go-2-plus`, `hoco-eq2-earbuds`.

**Crops** (real photo/poster pixels; where the shape is not square the margin is a replicated + blurred continuation of the crop’s own edge, so there is no ghosting):
* Mintt `niu-2`, `p26`, `m6-se`, `rival-4`: tight crop of the phone pair. **The poster’s RAM badge and the yellow “PRESU $xxx” price badge overlap the phones and stay in the picture** (cutting them would mean cropping through the phones or painting over a phone). The storage tag at the left, titles, tagline, FoneHaus and NWTL are cropped/painted out.
  → If the shop wants price-free card images these four need the original product renders, or the price badge repainted by a designer.
* `samsung-galaxy-a27-5g` (square crop of the 3-colour lifestyle poster), `samsung-galaxy-a17-5g`, `samsung-galaxy-a37-5g` (phone in hand; the A37 crop starts below the chin because the headline sits beside the face), `redmi-17` (full-bleed square of the diagonal phones).
* `redmi-15c` (added later): square crop of the four-colour phone fan; the Mi logo is painted out of the sky. The prices on its poster belong to three RAM/storage options, so the product has three variants (4GB+128GB $129, 6GB+128GB $139, 8GB+256GB $169) and the poster (NWTL painted out) is its gallery picture. The seed gives priced products a placeholder stock of 10 per variant: set the real count in Admin.
* `hoco-y25-smart-sports-watch` (added later, price $85 and stock 12 given by the shop): the watch on the poster's white backdrop with all lettering, logos and the NWTL mark whitened out; the untouched poster (minus NWTL) is the gallery picture.
* `iphone-18-pro` (added later, USD price $1,465.62 and stock 4 given by the shop for the 256GB option): the supplied 756 x 800 render centred on a white square; it only has one picture and is a little soft because it was upscaled about 1.4x.
* `jbl-flip-essential-3-se` (speaker on its lake photo), `hoco-hx602-foldable-fan` (fans on the snow/sky photo), `hoco-y41-smart-watch` (watch in water), `samsung-galaxy-buds4-pro` (buds on the grey-lavender gradient; Samsung/FoneHaus/model-name text painted out of the gradient).
* JBL gift-ideas tiles (`jbl-sense-lite`, `-soundgear-clips`, `-sense-pro`, `-endurance-pace`, `-endurance-peak-4`, `-endurance-zone`): crop of each product pair from the collage.

## Weak spots (be honest about these)
1. **Collage tiles are low resolution**: the pairs are only ~300–400 px wide in the 1081 px collage, upscaled ~3× with Lanczos + unsharp. Fine as a card thumbnail, soft on a zoomed product page. They have no gallery of their own; the shared collage is `products/_shared/jbl-gift-ideas.webp` (NWTL painted out).
2. `jbl-live-beam-4` and `jbl-charge-essential-3-se` come from 590 px posters (upscaled ~2–2.5×) – slightly soft.
3. Mintt mains keep the campaign badges (see above). `samsung-galaxy-a27/a17/a37` mains are lifestyle photos, not clean product shots; `a07s` is the only Samsung phone with a clean studio-style main.
4. `redmi-17` main is a bleed-off crop (phones run off the frame) – by design of the artwork.
5. The keyed edges are good at card size. `jbl-live-680nc`: the two dark contact-shadow pads under the ear cups were removed by hand-placed masks; a very thin pale ring (anti-aliased rim of that shadow) is still faintly visible at 100 % zoom under each cup.
6. Brand logos are cut from posters: `jbl.png` / `xiaomi.png` (256 px, orange tiles, slightly soft because the source logos are ~110 px), `mintt.png`, `samsung.png`, `hoco.png` (black wordmark with alpha, 400 px). Better artwork from the brands would be crisper.
7. A37 hero: the headline and the SAMSUNG/FoneHaus wordmarks were removed from the plain grey backdrop with a mask-based fill; at hero scale it is invisible, but look at `hero-5.webp` edges near the hair if it is used large.

## Heroes (1400×1000)
* `hero-1` Samsung A07s row, `hero-2` JBL PartyBox 330 + Live 680NC + Live Beam 4, `hero-3` JBL PartyBox On-The-Go 2 Plus + Charge Essential – studio composites (product on the right two thirds, left third empty, no text).
* `hero-4` A17 poster (face + blue phone, no text), `hero-5` A37 poster (text removed), `hero-6` pink “AWESOME” photo (starts below the neon lettering, ends above caption/badge; the top of her hair is slightly clipped because the neon “S O” letters pass behind the head), `hero-7` Buds4 Pro banner (text painted out, backdrop extended to 7:5, buds sit on the bottom edge). `hero-6` and `hero-7` have no product record (the AWESOME photo shows an unnamed phone).
* The Galaxy Buds4 Pro (`hero-7`), Galaxy A37 (`hero-5`) and JBL PartyBox (`hero-3`) hero slides were removed from the home slider and from the seed; the picture files are kept in `public/catalog/hero/` in case they are needed again.
* The source banner for hero-7/Buds main had a 1–2 px white top row / right column; it was trimmed.

## Other files
* `categories/` (800×800): smartphones, speakers, earbuds, headphones = keyed studio cut-outs; wearables (watch photo) and accessories (fan photo) = crops, so those two have a photographic backdrop.
* `logo/`: originals copied; favicons are cut from the **round** logo with a transparent outside (`favicon-32/180/512.png`).
* Poster facts worth putting in product descriptions are in `posterFacts` / `posterPriceUsd` (only where a price is printed on a poster: Mintt NIU 2 $115, P26 $104, M6 SE $99, Rival 4 $133, JBL Sense Lite $110, Soundgear Clips $129, Sense Pro $159, Endurance Pace $89, Endurance Peak 4 $129, Endurance Zone $129). All other products have no price in the source.

## Hero images, second pass (December 2026)
`hero-1` (A07s), `hero-2` (JBL line-up), `hero-3` (PartyBox + Charge) and `hero-7` (Galaxy Buds4 Pro) were rebuilt from keyed cut-outs on one shared backdrop
(white to lavender gradient, a spotlight, one soft disc with two thin rings, contact shadows) with the products centred and sized together, so every
studio slide has the same framing. The A07s floor remnants were removed; the Buds4 Pro was keyed from the text-free banner (its right stem had to be
patched where the silver reflection matched the backdrop) and bleeds off the bottom edge like the source. `hero-4`, `hero-5`, `hero-6` are still crops of the
lifestyle photos. All hero pictures are 1400 x 1000 and shown in a rounded card by `components/home/hero-slider.tsx`.

`hero-6` is now the Samsung Galaxy A57 / A37 / A27 5G group photo (replacing the pink "AWESOME" photo): the Samsung logo, the lettering and the model line were rebuilt from the backdrop gradient (each column continued from a clean reference row, shifted by the vertical gradient) and the photo is cropped 7:5 with headroom.


`hero-4` (Galaxy A17) and `hero-5` (Galaxy A37) were recoloured to the FoneHaus palette: the grey/white studio backdrop became the same white-to-lavender gradient as the studio heroes, the pastel rainbow rays of the A37 poster became logo-blue stripes (deep blue, bright blue, light blue, periwinkle) and the big pale OIS lettering of the A17 poster became brand blue. The A37 headline block was painted out again (the earlier fill had clipped the wrist). The blouse and hand were protected by hand-drawn exclusion lines, so check the edges near the collar if the pictures are shown very large.


`hero-4` (Galaxy A17), second pass: the large OIS lettering is gone. The whole backdrop (white area and lettering) is replaced by a designed brand-blue background: white-to-lavender gradient, a soft diagonal light band, a large disc with thin concentric rings, a dot grid and three accent dots. Thin hair wisps that were mixed with the old white backdrop are re-mixed with the new one, so no white fringe shows. The phone is excluded from that step; check its rim if the picture is shown very large.


`hero-5` (Galaxy A37), second pass: the rainbow rays are replaced by the same designed backdrop as `hero-4` (lavender gradient, light diagonal band, large disc with concentric rings, dot grid, accent dots). Grey pockets (under the arm), the rays and their fringes and the picture edges are all part of the replaced backdrop; hair wisps are re-mixed with the new backdrop.

