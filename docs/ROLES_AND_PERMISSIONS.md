# Roles and permissions

## v1 roles
| Capability | Guest | Customer | Admin |
|---|---:|---:|---:|
| Browse active catalogue | Yes | Yes | Yes |
| Manage own profile/address | No | Yes | Yes (support policy only) |
| Manage own cart/wishlist | No (ADR-009) | Yes | No |
| Create/view own orders | No | Yes | Yes |
| Manage products/categories/variants | No | No | Yes |
| Adjust stock | No | No | Yes |
| Manage all orders/fulfillment | No | No | Yes |
| Manage vouchers/store settings | No | No | Yes |
| Moderate reviews | No | No | Yes |
| Download and restore backups | No | No | Yes, after typing the password again |

## Enforcement
- Authenticate on protected endpoints.
- Check role on every admin endpoint.
- Check ownership for customer-specific resources (`order.userId`, address owner, cart owner).
- Explicitly whitelist writable fields; never mass-assign request bodies.
- Use audit logs for sensitive admin actions.
- The frontend may hide routes/buttons for usability, but the API remains authoritative.

No seller role exists in v1. Future vendor permissions require a separate approved design.
