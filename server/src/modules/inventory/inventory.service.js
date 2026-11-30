import { InventoryMovement } from './inventoryMovement.model.js';

/**
 * Stock changes and their ledger entries. Phase 2 only records opening stock
 * when a variant is created; adjustments, restocks and order movements are
 * added in Phases 3–4 and must follow the same rule: change stock and insert
 * the movement in one transaction.
 */
export function createInventoryService() {
  /** Records the opening stock of newly created variants (inside the caller's transaction). */
  async function recordInitialStock(entries, { actorId, session }) {
    const movements = entries
      .filter(({ variant }) => variant.stockOnHand > 0)
      .map(({ variant }) => ({
        variantId: variant._id,
        productId: variant.productId,
        sku: variant.sku,
        type: 'initial',
        quantityDelta: variant.stockOnHand,
        stockAfter: variant.stockOnHand,
        actorId,
      }));
    if (movements.length) await InventoryMovement.insertMany(movements, { session });
    return movements.length;
  }

  return { recordInitialStock };
}
