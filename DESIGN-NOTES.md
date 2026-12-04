# Website design notes

## What changed in v5 — Rosewater Atelier + studio design/cloud

- **New theme.** Replaced the rejected Coffee & Cream grade with **Rosewater
  Atelier**: rose-ivory ground `#fbf5f2`, aubergine ink `#2b1a22`, berry accent
  `#a74f62`, pistachio and sage notes, softer cards, and an arched hero. Full
  token table: `COLOR-PALETTE.md`.
- **Design tab.** Studio now has a sixth view that controls 17 colour tokens,
  five presets, heading/body fonts, control and card roundness, hero shape, and
  **155 content fields**: homepage hero, category cards, steps, story points,
  homepage FAQ, all 11 FAQ-page answers, the full story page, custom-order steps
  and terms, page headings/intros, footer copy, and optional custom CSS. A live
  contrast check marks weak text/button pairs. Save, discard, reset, preview, and
  `config.js` export are wired. Fields marked HTML allow simple markup such as
  `<strong>`; everything else is set as text.
- **Cloud sync + Google.** Optional Firebase module (`assets/js/firebase-cloud.js`)
  reads and writes `studios/pyaar-se-bunaa`. Google login is allowed only for the
  SHA-256 hashes in `config.js`; a non-owner account gets a playful message and is
  signed out. Firestore rules are the real lock; the browser check is convenience.
  Public pages read cloud first and fall back to static `products.js`/`config.js`.
- **Six-tap gesture.** Six taps within **3 seconds** open the panel. Five taps,
  or six taps spread over more than 3 seconds, navigate home. A single tap waits
  800 ms so the gesture can finish. The blue tap-highlight/focus box on the logo
  and links is removed.
- **Footer wiring.** The same `data-site-*` keys now drive the footer headings,
  copyright line, prices line, order label, and blurb on all seven pages. The
  `footerHeadingStudio`/`footerMade` key mismatch is gone.
- **Tests.** 7 public pages × 9 widths, all admin tabs at 6 widths, gesture
  timing, theme/content draft persistence, design preview/export, Google
  owner/stranger paths (mocked module), cloud push/pull (mocked module), and
  static fallback with Firebase blocked.

## What changed in v6 — direct WhatsApp orders

- Set the live WhatsApp Business number `+91 93285 68728` in `config.js` (`phone: "919328568728"`).
- Product, ask, footer, and custom-order buttons now open `https://wa.me/919328568728?text=...` with the full message already written. There is no clipboard step.
- The product order message now shows `unit price x quantity = total`, so a price or quantity change is reflected automatically.
- The old `wa.me/message/...` short link remains only as a fallback if the number is removed; the clipboard fallback still works in that case.
- `config.js` cache bumped to `?v=3`. A saved local draft with an empty phone no longer overrides the live number.
- Custom-order date validation now blocks dates before today + 7 days and requires a date at least 7 days ahead; the submitted WhatsApp message includes the chosen date.
- Footer now shows the live WhatsApp number (`+91 93285 68728`) in the contact block alongside the prefilled order link.
- Hero copy now sits on a soft blush-to-pistachio arch (rounded-top shape) that echoes the arched hero frame; mobile overflow was re-checked at 320-1440 px.

## What changed in v5 — real catalogue

- Replaced the six AI mock products with the maker's **19 real pieces** from the 3 Dec 2026 upload: 12 keychains (including four personalisable letters/jersey), 5 hair accessories, 1 bookmark set, and 1 home piece.
- Cropped every photo to 4:5 at 900×1125, JPEG quality 84, progressive, ~5.5 MB for the set. Three shots were replaced after review (black rose clip, cream rose clip, letter M) and the blue scallop coaster was added as the nineteenth piece.
- Rebuilt the homepage hero, category cards, new-arrivals copy, story image, shop filters, custom-order options, FAQs, about page, policies, footer links, meta tags, and share card around the real pieces.
- Reduced the shop to four categories and made the homepage cards link to `shop.html?category=…`; the shop reads the query string and preselects that filter.
- Product pages now set their own title, description, and Open Graph tags per slug.
- Cache versions bumped: public `config.js?v=2`, `products.js?v=4`, `main.js?v=12`; admin `admin.js?v=4`.
- Prices remain researched launch suggestions (₹249-₹499); the owner can change every field in Studio → Catalogue.

## What changed in v4 — hidden studio admin

- Added `admin.html`, a `noindex` panel that is not linked from the storefront. Six quick taps within 3 seconds on the header brand open it; a single tap still goes home after 800 ms so the gesture can work.
- First run claims the panel in that browser: a 6+ character PIN is stretched with PBKDF2-SHA256 (150,000 iterations, random salt), never stored in plain text. A one-time 12-character recovery code is shown next; only its hash is kept. Five wrong sign-ins trigger a timed lockout, escalating to 15 minutes. The session expires after 45 minutes idle or when the tab closes.
- The panel has six views: overview with launch checklist and activity, catalogue editor, design editor, store settings, backup, and security. Catalogue edits (add, edit all fields, delete, reorder, hide) and store/design settings are saved as drafts in `localStorage` so the owner can preview them on that device.
- Draft previews are applied by `main.js` before rendering. Visitors never have those keys, so the public storefront is unchanged until the owner downloads the generated `products.js` or `config.js` and replaces the file on the host.
- Backup exports the PIN hash, recovery hash, drafts, checklist and activity; restoring it on another browser makes the same PIN work there.
- The panel is deliberately local. It is a device-level lock, not a server account, and cannot see WhatsApp chats. A real multi-device admin needs a backend; this limitation is stated inside the panel.

## What changed in v3

- **Colour grade.** The palette now follows the Coffee & Cream card from the reference PDF: warm cream `#f5ecde`, oat, caramel, coffee ink `#2b1f18`, with a muted sage note from the Earthy Green card. Contrast is stronger than v2 (ink on ivory 13.7:1, muted text 5.3:1) without becoming cold. Full table: `COLOR-PALETTE.md`.
- **Product photography.** Six AI-generated mock product photos replace the flat SVG illustrations. They are cropped to 4:5, colour-graded as one set (warm highlights, coffee shadows, slight desaturation, fine grain, vignette) and compressed to ~120–170 KB each at 900×1125. The original SVGs remain in `assets/img/` as fallback art.
- **WhatsApp ordering.** Every order button now opens WhatsApp instead of Instagram DM. Because the saved `wa.me/message/...` short link cannot carry prefilled text, the site copies the structured order (product, palette, quantity, price) to the clipboard and shows a paste instruction. Adding the WhatsApp Business number to `phone` in `config.js` upgrades this to a fully prefilled message with no copy step.
- **Copy.** Footer says “Order on WhatsApp”; FAQ explains the exact order flow; the homepage process section says “Confirm on WhatsApp”.
- **Share card.** Regenerated at 1200×630 with the new palette and the bouquet photo, exported as an 80 KB JPEG.

## What changed in v2

The storefront was rebuilt around a quieter, editorial layout: fewer sections, more whitespace, one clear action per screen, and a footer that stays readable at every screen width.

- Removed the icon trust strip, the three "values" cards, and the quote band from the homepage. The remaining sections are hero → proof line → categories → bestsellers → process → story → FAQ → CTA.
- Replaced the old system serif with **Fraunces** (self-hosted variable font) and the body sans with **Manrope** (self-hosted variable font). No Google Fonts request at runtime, so the site still works offline and on a slow connection.
- Reduced the palette to ivory, ink, terracotta, and sage. Removed the gold/maroon accent clutter.
- Removed rounded cards, drop shadows, and floating overlay labels. Images and buttons now use a 2 px radius and hairline borders.
- Product cards now show image, category, name, and price only. Descriptions live on the product page.
- Added a proper favicon/theme colour, a 1200×630 share image, and Open Graph dimensions.

## Footer fix

The old footer hid the contact column between 821 px and 1020 px, had no policy links, and collapsed awkwardly on phones. The new footer:

- keeps all four content blocks visible at every width;
- uses a brand block plus three link columns on desktop;
- becomes two columns on phones, with contact spanning the full row;
- adds Shipping / Returns / Privacy links to the bottom bar;
- uses the same markup on all seven pages, so the footer no longer drifts page to page.

## Reference repo

Downloaded for reference (not copied into the site):

```bash
git clone --depth 1 https://github.com/Shopify/dawn.git references/dawn
```

**Shopify Dawn** is the reference for the footer structure, the 4-block grid, the slim link columns, the legal row, and the spacing rhythm. The site remains plain HTML/CSS/JS; no Liquid, Shopify, or build step was introduced.

## Files

- `assets/css/style.css` — design system, layout, responsive rules, footer.
- `assets/fonts/fraunces-roman.woff2`, `fraunces-italic.woff2`, `manrope.woff2` — self-hosted latin subsets.
- `assets/img/og-cover.jpg` — 1200×630 share card, regenerated with the bookmark set.
- `assets/img/brand-mark.png`, `favicon.png`, `apple-touch-icon.png` — optimized 160/64/180 px marks derived from the 1080 px profile picture.
- `assets/img/photos/*.jpg` — 19 real product photos, 900×1125 JPEG.
- `assets/img/*.svg` — original illustrated placeholders, kept as fallback.
- `tools/grade_photos.py` — the crop + colour-grade script.
- `_og.html` is the share-card template; it stays in the folder so the card can be re-rendered, and is excluded from the public zip.

## Verified

- All seven pages return 200 from the local server.
- No JavaScript errors, no failed asset requests.
- No horizontal overflow at 320, 360, 390, 620, 768, 820, 900, 1020, 1100, or 1440 px.
- Footer contact block visible at every tested width.
- Mobile menu fills the viewport, locks body scroll, closes on Escape.
- WhatsApp order links, clipboard fallback, toast, shop filters, product palette/quantity, and the custom form still work.
- All product images load at every tested width; the shared photo grade keeps the set visually consistent.
- Admin: first-run setup, PIN and recovery reset, six-tap entry, one-tap home navigation, catalogue/settings/design drafts with storefront preview, `products.js`/`config.js` downloads, Google owner/stranger gate, cloud push/pull, backup restore, lockout countdown, and wipe were tested at 320/360/390/768/1024/1440 px with no overflow or JS errors.
- The admin page is confirmed absent from storefront links and marked `noindex, nofollow`.
- The real catalogue renders 19 cards, four filters, and one filtered Home result; every product page loads its own image at 900×1125 with no page errors.
- Direct WhatsApp order links contain the full product/custom message and copy nothing; the footer, product, and custom-form links all use the live number.
- Rose Oval Hair Clip — Cream was re-photographed and re-cropped after the first pass; the new image is confirmed on the card and product page at 390 px.
