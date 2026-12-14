# Walk website: three creative directions (review pack)
Open `index.html` (hub) or run `node serve.cjs` and visit http://127.0.0.1:8899/ . Nothing here is deployed; the live site, API and 1.4.10 download are untouched.

- `a/` Sports editorial · `b/` Premium lifestyle · `c/` Social movement. Each has `index.html` (hero + product showcase, responsive) and `brief.html` (mood board, colour and type system, contrast table, message, decisions, honest weakness).
- `shots-out/` rendered screenshots: desktop 1440, tablet 820, mobile 390 and 360, showcase sections, briefs.
- `photos/` 12 placeholder stock photos (Unsplash licence, credits in `photos/CREDITS.md`). `fonts/` Archivo, Instrument Serif, Bricolage Grotesque, Hanken Grotesk (SIL OFL). `shots/` cropped app screenshots from a test account (name header removed).
- `RESEARCH.md` honest research scope · `ASSET-PLAN.md` photography plan · `INTEGRATION-AUDIT.md` what existing site functionality must be preserved.

## My own critique
- A is the most dramatic and most generic: the dark, condensed, uppercase look is sportswear-standard. Strong on motion, weak on belonging.
- B is the most ownable and premium, and the best photograph (terracotta portrait). It is quiet and sells a habit more than a movement.
- C matches what Walk actually is (friends, communities, sponsors) and its three scenes give organisers and sponsors their own path. Its weakness is photography: we have street and group moments but not yet Walk’s own people.
- My recommendation: build C’s structure and story, borrow B’s restraint (palette, calm type scale, fewer lime accents) and A’s single full-bleed motion image as the opening frame. Commission original photography before launch.

## Not done / limits
- Research was a focused scan, not the exhaustive study asked for (see RESEARCH.md). Behance, Land-book, Pinterest, Adidas, HOKA, Nothing were not reached.
- Stock photos are placeholders; some show third-party clothing marks (small) and model-release status is not guaranteed. Replace before launch.
- Only hero and one showcase per direction are built, as requested. No full site, no motion beyond reveal and slight parallax, no /space, /install or sponsor pages yet.
- App screenshots come from the owner’s test account (home name cropped). Replace with fixture-account captures.
- Tested by rendering in headless Chrome at 1440, 820, 390, 360 px; not tested on a physical phone, a throttled network or assistive technology. Contrast ratios in each brief are computed; focus styles added; images have alt text; one h1 per page; reduced-motion respected in CSS and JS.
- Weight per direction page (images only): A about 0.8 MB, B about 0.6 MB, C about 1.8 MB, plus 20–130 KB of font files. C needs responsive image sizes before launch.
