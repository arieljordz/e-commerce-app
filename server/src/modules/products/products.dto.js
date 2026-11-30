// The only shapes of products and variants sent to clients.

function toImageDto(image) {
  return { id: String(image._id), url: image.url, alt: image.alt ?? '' };
}

export function toAdminVariant(variant) {
  return {
    id: String(variant._id),
    sku: variant.sku,
    optionValues: variant.optionValues.map(({ name, value }) => ({ name, value })),
    optionKey: variant.optionKey,
    priceCentavos: variant.priceCentavos,
    compareAtPriceCentavos: variant.compareAtPriceCentavos ?? null,
    currency: variant.currency,
    stockOnHand: variant.stockOnHand,
    lowStockThreshold: variant.lowStockThreshold,
    isActive: variant.isActive,
    hasBeenOrdered: variant.hasBeenOrdered,
  };
}

export function toAdminProduct(product, variants) {
  const dto = {
    id: String(product._id),
    name: product.name,
    slug: product.slug,
    // The slug is part of the public URL, so it is frozen after first publication.
    slugEditable: !product.publishedAt,
    description: product.description ?? '',
    categoryIds: product.categoryIds.map(String),
    brand: product.brand ?? null,
    tags: product.tags ?? [],
    images: product.images.map(toImageDto),
    status: product.status,
    options: product.options.map(({ name, values }) => ({ name, values: [...values] })),
    priceMinCentavos: product.priceMinCentavos ?? null,
    priceMaxCentavos: product.priceMaxCentavos ?? null,
    currency: product.currency,
    publishedAt: product.publishedAt ?? null,
    version: product.version,
    createdAt: product.createdAt,
    updatedAt: product.updatedAt,
  };
  if (variants) dto.variants = variants.map(toAdminVariant);
  return dto;
}

/** Storefront variant: availability only — exact stock counts are not exposed. */
export function toPublicVariant(variant) {
  const available = variant.stockOnHand > 0;
  return {
    id: String(variant._id),
    sku: variant.sku,
    optionValues: variant.optionValues.map(({ name, value }) => ({ name, value })),
    priceCentavos: variant.priceCentavos,
    compareAtPriceCentavos: variant.compareAtPriceCentavos ?? null,
    currency: variant.currency,
    available,
    lowStock: available && variant.stockOnHand <= variant.lowStockThreshold,
  };
}

/**
 * Storefront product card. `variants` are the product's active variants;
 * compare-at is shown only when the cheapest variant is discounted.
 */
export function toProductCard(product, variants = []) {
  const cheapest = variants.reduce(
    (min, variant) => (!min || variant.priceCentavos < min.priceCentavos ? variant : min),
    null,
  );
  const cover = product.images[0];
  return {
    id: String(product._id),
    slug: product.slug,
    name: product.name,
    brand: product.brand ?? null,
    image: cover ? toImageDto(cover) : null,
    priceMinCentavos: product.priceMinCentavos,
    priceMaxCentavos: product.priceMaxCentavos,
    compareAtPriceCentavos: cheapest?.compareAtPriceCentavos ?? null,
    currency: product.currency,
    ratingAverage: product.ratingAverage,
    ratingCount: product.ratingCount,
    available: variants.some((variant) => variant.stockOnHand > 0),
  };
}

export function toPublicProduct(product, variants, categories) {
  return {
    ...toProductCard(product, variants),
    description: product.description ?? '',
    tags: product.tags ?? [],
    images: product.images.map(toImageDto),
    options: product.options.map(({ name, values }) => ({ name, values: [...values] })),
    categories: categories.map((category) => ({
      id: String(category._id),
      name: category.name,
      slug: category.slug,
    })),
    variants: variants.map(toPublicVariant),
  };
}
