# Colour system — Rosewater Atelier

The storefront now uses **Rosewater Atelier**: blush, aubergine ink, berry,
and a quiet pistachio note. It is deliberately different from the rejected
Coffee & Cream direction — lighter, more feminine, and still readable.

Every value below lives in `assets/js/config.js` under `theme` and can be
changed in **Studio → Design & words**. The CSS also exposes them as custom
properties, so a custom CSS snippet can reuse them.

| Token | CSS variable | Hex | Use |
|---|---|---|---|
| `ivory` | `--ivory` | `#fbf5f2` | Page background (warm rose-ivory) |
| `paper` | `--paper` | `#fffdfb` | Cards, forms, sticky header |
| `sand` | `--sand` | `#f3e3e0` | Soft bands, image wells |
| `sandDeep` | `--sand-deep` | `#e9cfcd` | Hover fills, deeper tint |
| `ink` | `--ink` | `#2b1a22` | Headings, body (aubergine ink) |
| `muted` | `--muted` | `#6d5860` | Secondary text |
| `accent` | `--terracotta` | `#a74f62` | Primary buttons, links (berry) |
| `accentDark` | `--terracotta-dark` | `#84394a` | Hover, small accent text |
| `sage` | `--sage` | `#6b7a61` | Quiet secondary accent |
| `sageDark` | `--sage-dark` | `#536149` | Sage text, hover |
| `line` | `--line` | `#e8d6d3` | Hairline borders |
| `lineSoft` | `--line-soft` | `#f2e6e3` | Subtle dividers |
| `blush` | `--blush` | `#efd7d7` | Blush wash |
| `pistachio` | `--pistachio` | `#e2e8d9` | Pistachio wash |
| `cream` | `--cream` | `#fff8f4` | Light fill |
| `footerBg` | `--footer-bg` | `#24151d` | Footer ground |
| `footerText` | `--footer-ink` | `#f7ebe8` | Footer text |

Shape tokens: `--radius` 14px (controls), `--card-radius` 18px (cards),
`--hero-radius` arch. The Design tab can change control/card roundness and the
hero shape (arch, soft rounded, tall pill, square).

## Contrast checks (Rosewater)

- Ink on ivory: **15.3:1**
- Muted text on ivory: **6.1:1**
- Berry accent on ivory: **4.9:1**
- White on berry button: **5.3:1**
- Footer cream on footer ground: **15.0:1**

The Studio Design tab recalculates these live and marks a failing pair in red.
Presets that ship in the panel: Rosewater, Pistachio, Lavender, Soft clay,
Berry ink. Pistachio's button green was darkened to `#63744f` so white text
stays above 4.5:1.

## Photo grade

The six mock photos keep a consistent warm grade: gentle contrast lift, creamy
highlights, soft shadows, slight desaturation, vignette and fine grain. They
are placeholders, not the maker's actual pieces. Real phone photos in daylight
will fit the palette better than any filter.
