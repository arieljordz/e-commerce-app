# UI/UX guidelines

## Visual direction
Modern minimalist general-store storefront. Prioritize product photography, readable typography, calm spacing, clear hierarchy and fast browsing. Avoid dashboard-like density on customer pages.

### Colour and themes
- Brand tokens live in `client/src/styles/index.css`: **volt** (neon fill, always with pine text), **pine** (dark panels, active nav), **fern** (readable green for links and focus), **mint** (hover/selected tint), **forest** (green text on page surfaces) and **on-dark** (text on pine or solid red).
- Never put volt text on a light surface (about 1.3:1).
- Installable app (PWA, ADR-021): `client/public/sw.js` only provides the offline page (`offline.html` + `offline.css`, plain CSS so it works without the app bundle). It must never cache `/api` responses. "Install app" appears in the storefront footer only when the browser offers it; an offline notice shows at the top of both layouts. Test the worker with a production build (`npm run build -w client`, then `npm run preview -w client`); `npm run dev` does not register it.
- App icons (favicon, Apple touch icon, PWA and maskable icons, `site.webmanifest`) are generated into `client/public` by `npm run icons -w client` from `client/scripts/generate-icons.js`: a volt shopping bag on a pine tile, with the brand diamond cut out of it. The same mark is the logo beside the store name (`client/src/components/StoreMark.jsx`, drawn in theme colours) and on the offline page; change them together. Edit the colours or the app name there and rerun; commit the output.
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

### Breakpoints and patterns
- Test at 320, 375, 768 (iPad portrait), 1024 (iPad landscape) and 1440 px. No page may scroll sideways at any of these widths.
- Storefront header: the logo, cart icon and menu button sit on the first row, with search full width on the row below. Search moves inline from `md`, and the nav links move inline from `lg`. The menu button carries a red dot for unread notifications.
- Admin: a top bar with a menu button below `lg`, and a 240px sidebar from `lg`, so tables keep their width on iPad portrait.
- Account pages: a sideways-scrolling tab strip on phones, which keeps the active tab in view, and a sidebar from `md`.
- Product list filters: a "Filters" button (showing how many filters are active) opens a panel on phones, and the panel stays visible from `md`.
- Touch targets are at least 44px (`min-h-11`) below `sm`/`md`; they may shrink on larger screens.
- Inputs use 16px text below 640px so iOS Safari does not zoom in (set in `index.css`).
- Use `min-h-dvh` instead of `min-h-screen`. The safe-area insets are handled by `viewport-fit=cover` plus body and footer padding.
- Render each link once and toggle it with CSS. Don't duplicate markup for mobile and desktop, because tests run without CSS and would find two copies.
