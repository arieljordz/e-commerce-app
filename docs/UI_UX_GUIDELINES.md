# UI/UX guidelines

## Visual direction
Modern minimalist general-store storefront. Prioritize product photography, readable typography, calm spacing, clear hierarchy and fast browsing. Avoid dashboard-like density on customer pages.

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
