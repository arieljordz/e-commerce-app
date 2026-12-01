# UI/UX guidelines

## Visual direction
Modern minimalist general-store storefront. Prioritize product photography, readable typography, calm spacing, clear hierarchy and fast browsing. Avoid dashboard-like density on customer pages.

### Colour and themes
- Brand tokens live in `client/src/styles/index.css`: **volt** (neon fill, always with pine text), **pine** (dark panels, active nav), **fern** (readable green for links and focus), **mint** (hover/selected tint), **forest** (green text on page surfaces) and **on-dark** (text on pine or solid red).
- Never put volt text on a light surface (about 1.3:1).
- Installable app (PWA, ADR-021): `client/public/sw.js` only provides the offline page (`offline.html` + `offline.css`, plain CSS so it works without the app bundle). It must never cache `/api` responses. "Install app" appears in the storefront footer only when the browser offers it; an offline notice shows at the top of both layouts. Test the worker with a production build (`npm run build -w client`, then `npm run preview -w client`); `npm run dev` does not register it.
- App icons (favicon, Apple touch icon, PWA and maskable icons, `site.webmanifest`) are generated into `client/public` by `npm run icons -w client` from `client/scripts/generate-icons.js`: a volt diamond on a pine tile. Edit the colours or the app name there and rerun; commit the output.
- Light and dark themes: a Light / Dark / Match device switch sits in the storefront header and the admin sidebar. The choice is kept in this browser only (`localStorage` key `theme`); "Match device" removes it. `client/public/theme-init.js` applies it before the first paint (a file, not inline, because the CSP allows only same-origin scripts).
- Dark mode works by redefining the colour variables, not by `dark:` classes: `white` becomes the dark surface and the slate scale is flipped, so keep using `bg-white`, `text-slate-600`, `border-slate-200` and so on. Status tints (red/amber/green/blue) are remapped too. Use `dark:` only for a one-off the mapping gets wrong, and check new screens in both themes.

## Customer experience
- Responsive navigation with logo, search, categories, account and cart.
- Homepage: hero/featured collection, category shortcuts, popular/new products.
- Product cards: image, name, price, optional compare-at price and availability.
- Product detail: image gallery, title, price, variant selectors, stock/availability, quantity, add-to-cart and delivery/shipping note.
- Variant selectors must be explicit and show unavailable combinations as disabled.
- Cart and checkout show itemized subtotal, discount, shipping and total.
- Payment selection clearly distinguishes COD from supported online methods.
- Order detail shows a timestamped status timeline.

## Admin experience
- Dedicated sidebar/navigation and clear page titles.
- Product editor handles images, categories, variant matrix/SKUs and stock.
- Order detail shows payment status separately from fulfillment/order status.
- Shipping fee changes require confirmation and reason where applicable.
- Inventory adjustments require quantity, reason and confirmation.

## Interaction states
Every data-driven page must handle loading, empty, error, success and retry states. Forms need labels, inline validation, focus management and accessible feedback. Confirm destructive actions. Use optimistic updates only where rollback is safe.

## Responsive/accessibility
Mobile-first layouts, keyboard operability, visible focus, sufficient contrast, semantic headings, alt text and accessible dialogs. Do not communicate status by color alone.
