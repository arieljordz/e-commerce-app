# Prompt 11 — Admin order and manual fulfillment

Implement the admin order operations for our single store.

Requirements:
- Search/filter/paginate orders.
- Show order snapshot, customer/address snapshot, payment method/status and fulfillment status separately.
- Allow only valid state transitions.
- Support manual shipping fee management according to the approved policy.
- Record fee changes with actor, timestamp and reason; define customer communication/additional collection/refund handling.
- Allow admin to add fulfillment timeline events and optional tracking reference.
- Keep COD collection status distinct from online gateway payment status.
- Protect every endpoint with admin authorization and add audit logs.
- Add tests for forbidden actions, invalid transitions and duplicate requests.

No courier API integration or seller-specific order queues.
