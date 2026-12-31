# UI/UX guidelines

## Visual direction
Modern minimalist general-store storefront. Prioritize product photography, readable typography, calm spacing, clear hierarchy and fast browsing. Avoid dashboard-like density on customer pages.

### Shared pieces
- **Font:** Plus Jakarta Sans, self-hosted through `@fontsource-variable/plus-jakarta-sans` and imported in `client/src/app/main.jsx`. The CSP allows fonts from our own origin only, so `vite.config.js` never inlines `.woff2` files.
- **Buttons:** `buttonClass()` (`components/ui/buttonClass.js`) styles both `<Button>` and links that act as buttons. Don't restyle a link by hand.
- **Neon glow** (`shadow-glow`): main buttons on hover, the hero button and category icons on hover. Never on text, inputs or plain cards. Dark pine panels (hero, footer, sign-in panel, dashboard sales) carry the bold look; everything else stays neutral.
- **Toasts** (`showToast`): confirm something that worked, such as "Added to your cart." Errors a person must fix stay next to the control (`FormAlert`); the exception is the wishlist heart on product cards, which has no room for one. The storefront layout renders the toaster; the admin layout does not.
- **Skeletons:** pass `skeleton` to `QueryState` where a spinner would make the page jump.
- **Load errors:** `QueryState` shows the message with a "Try again" button. Pages that lay out their own states use `QueryError` from the same file; keep data already on screen when only a background refresh fails.
- **Field borders:** use `border-field` on inputs, selects, text areas and selectable options (at least 3:1 in both themes, checked by `styles/contrast.test.js`). Cards and dividers stay `border-slate-200`.
- **Rejected forms:** put the ref from `useFocusInvalid(errors)` on the form to move focus to the first field marked `aria-invalid`.
- **Admin saves:** confirm with a success `FormAlert` near the form or list that was changed.
- **Button spinner:** pass `spinner` to `Button` to swap its icon for a loading ring while `loading`. The main button on each sign-in, register and password form uses it.
- **Motion** is CSS only and is switched off for people who ask for reduced motion (`index.css`).
- **Honest content:** the home page, footer and product page show shipping, COD and online payment from `GET /store`. Don't add claims, countdowns or testimonials the store can't back up.

### Colour and themes
- Brand tokens live in `client/src/styles/index.css`: **volt** (neon fill, always with pine text), **pine** (dark panels, active nav), **fern** (readable green for links and focus), **mint** (hover/selected tint), **forest** (green text on page surfaces) and **on-dark** (text on pine or solid red).
- Never put volt text on a light surface (about 1.3:1).
- Installable app (PWA, ADR-021): `client/public/sw.js` opens the store from a saved copy of the build (ADR-027); the build fills in its file list and version. It must never cache or intercept `/api` requests. `offline.html` is only the last resort when the browser has dropped the saved copy. "Install app" appears in the storefront header menu and footer when the browser offers it, and on iPhone and iPad, where it shows the Share → Add to Home Screen steps; `ConnectionNotice` (offline, server waking up, server not reached) and `UpdateNotice` (new version, with Reload) show above every page, including while a guard checks the session. Test the worker with a production build (`npm run build -w client`, then `npm run preview -w client`); `npm run dev` does not register it.
- App icons (favicon, Apple touch icon, PWA and maskable icons, `site.webmanifest`) are generated into `client/public` by `npm run icons -w client` from `client/scripts/generate-icons.js`: a volt shopping bag on a pine tile, with the brand diamond cut out of it. The same mark is the logo beside the store name (`client/src/components/StoreMark.jsx`, drawn in theme colours) and on the offline page; change them together. Edit the colours or the app name there and rerun; commit the output.
- Light and dark themes: a Light / Dark / Match device switch sits in the storefront header and the admin sidebar. The choice is kept in this browser only (`localStorage` key `theme`); "Match device" removes it. `client/public/theme-init.js` applies it before the first paint (a file, not inline, because the CSP allows only same-origin scripts).
- Dark mode works by redefining the colour variables, not by `dark:` classes: `white` becomes the dark surface and the slate scale is flipped, so keep using `bg-white`, `text-slate-600`, `border-slate-200` and so on. Status tints (red/amber/green/blue) are remapped too. Use `dark:` only for a one-off the mapping gets wrong, and check new screens in both themes.

## Customer experience
- Responsive navigation with logo, search, categories, account and cart.
- Homepage: hero with photos of the newest products, store facts, category tiles, new arrivals, then a row for each of the first three categories that has products. Category icons are matched by name in `features/catalog/categoryIcon.js`, with a general icon as the fallback.
- Product cards: image, name, price, optional compare-at price with % off (rounded down), rating when there are reviews, availability and a wishlist heart.
- Product detail: image gallery, title, price, variant selectors, stock/availability, quantity, add-to-cart and delivery/shipping note.
- Variant selectors must be explicit and show unavailable combinations as disabled.
- Cart and checkout show itemized subtotal, discount, shipping and total.
- Payment selection clearly distinguishes COD from supported online methods.
- Checkout is one page with numbered sections. Order detail shows the progress of a normal order and a timestamped status timeline.

### Payment states
- Offer only the payment methods the API returns as available, and say when the customer will leave for a hosted payment page.
- Returning from the payment page is never proof of payment. Show "paid" only when the API reports it; until then, say the payment is being confirmed.
- Give awaiting payment, paid, failed, expired, cancelled and refund states their own plain wording (`features/orders/orderStatus.js`). Never show raw status values.
- After a failed or abandoned payment, let the customer try again on the same order while its payment window is open. A retry or double click must never create a second order.
- Never collect card or wallet credentials in the app.

## Admin experience
- Dedicated sidebar/navigation and clear page titles.
- Product editor handles images, categories, variant matrix/SKUs and stock.
- Order detail shows payment status separately from fulfillment/order status.
- Shipping fee changes require confirmation and reason where applicable.
- Inventory adjustments require quantity, reason and confirmation.

## Interaction states
Every data-driven page must handle loading, empty, error, success and retry states. Forms need labels, inline validation, focus management and accessible feedback. Confirm destructive actions. Use optimistic updates only where rollback is safe.

| Situation | Expected feedback |
|---|---|
| Button pressed | Immediate pressed or loading state; disable only the action in progress |
| Data loading | Skeleton or labelled loading indicator |
| Save succeeds | Brief confirmation |
| Validation fails | Message beside the field |
| Network or API fails | Plain-language error and a way to retry |
| Empty list | Short explanation and a next step |
| Item added to cart | Cart count updates and a toast confirms it |
| Payment pending | Say that confirmation is still in progress |
| Item unavailable or price changed | Explain what changed and how to continue; never remove cart items silently |

## Responsive/accessibility
Target: WCAG 2.2 AA, in both themes.

Mobile-first layouts, keyboard operability, visible focus, sufficient contrast, semantic headings, alt text and accessible dialogs. Do not communicate status by color alone.

### Breakpoints and patterns
- Test at 320, 375, 768 (iPad portrait), 1024 (iPad landscape) and 1440 px. No page may scroll sideways at any of these widths.
- Storefront header: the logo, cart icon and menu button sit on the first row, with search full width on the row below. Search moves inline from `md`, and the nav links move inline from `lg`. The menu button carries a red dot for unread notifications.
- Admin: a top bar with a menu button below `lg`, and a 240px sidebar from `lg`, so tables keep their width on iPad portrait.
- Phone bars (below `md`): `BottomBar` holds Home, Shop, Cart, Wishlist and Account. It is hidden on sign-in pages, and on the product and checkout pages, which show a `PhoneBar` with the price and the main action instead. A page that adds a `PhoneBar` must be listed in `StorefrontLayout`, which leaves room for it.
- Storefront content is up to 1360px wide. Product grids show 2 columns on phones and 5 from `xl` (4 beside the filters).
- Account pages: a sideways-scrolling tab strip on phones, which keeps the active tab in view, and a sidebar from `md`.
- Product list filters: a "Filters" button (showing how many filters are active) opens a panel on phones, and the panel stays visible from `md`.
- Touch targets are at least 44px (`min-h-11`) below `sm`/`md`; they may shrink on larger screens.
- Inputs use 16px text below 640px so iOS Safari does not zoom in (set in `index.css`).
- Use `min-h-dvh` instead of `min-h-screen`. The safe-area insets are handled by `viewport-fit=cover` plus body and footer padding.
- Render each link once and toggle it with CSS. Don't duplicate markup for mobile and desktop, because tests run without CSS and would find two copies. Where a phone needs a different place for a control (the phone bars), use `useMediaQuery(PHONE)`; tests see the desktop version unless they stub `matchMedia`.

## Definition of done for a screen
- Works at every width listed under Breakpoints, with no sideways scrolling, clipped controls or layout jumps.
- Works in light and dark themes, using the shared tokens and components.
- Has loading, empty, error, success and disabled states where they apply.
- Forms have visible labels, inline validation and understandable errors.
- Works by keyboard and touch, with visible focus.
- Shows real API data only: no invented products, stock, shipping or payment information.
- Existing features still work, and the affected customer or admin flow has been tested, including its failure cases.
