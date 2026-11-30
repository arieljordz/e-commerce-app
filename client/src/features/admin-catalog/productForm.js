// Conversions between the product details form and the API body.

export function toDetailsForm(product) {
  return {
    name: product?.name ?? '',
    slug: product?.slug ?? '',
    brand: product?.brand ?? '',
    description: product?.description ?? '',
    tags: (product?.tags ?? []).join(', '),
    categoryIds: product?.categoryIds ?? [],
  };
}

/** Converts the form to an API body. `slug` is only sent when it may change. */
export function toDetailsBody(form, { includeSlug = false } = {}) {
  const body = {
    name: form.name.trim(),
    description: form.description,
    brand: form.brand.trim() || null,
    tags: form.tags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean),
    categoryIds: form.categoryIds,
  };
  if (includeSlug) body.slug = form.slug.trim();
  return body;
}
