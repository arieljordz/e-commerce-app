import { Product, MAX_IMAGES } from './product.model.js';
import { ProductVariant } from './productVariant.model.js';
import { Category } from '../categories/category.model.js';
import { toAdminProduct } from './products.dto.js';
import { ApiError } from '../../utils/ApiError.js';
import { slugify, uniqueSlug } from '../../utils/slug.js';
import { escapeRegex, pageMeta } from '../../utils/schemas.js';

const DETAIL_FIELDS = ['name', 'slug', 'description', 'categoryIds', 'brand', 'tags'];

// Allowed admin status changes. "draft" is only the starting state.
const STATUS_TRANSITIONS = {
  draft: ['active', 'archived'],
  active: ['archived'],
  archived: ['active'],
};

function pick(source, keys) {
  return Object.fromEntries(keys.map((key) => [key, source[key] ?? null]));
}

/** Admin product management: details, status, images and options. */
export function createProductsService({ auditLogs, storage, logger }) {
  async function loadProduct(id) {
    const product = await Product.findById(id);
    if (!product) throw ApiError.notFound('Product not found');
    return product;
  }

  async function withVariants(product) {
    const variants = await ProductVariant.find({ productId: product._id })
      .sort({ createdAt: 1, _id: 1 })
      .lean();
    return toAdminProduct(product, variants);
  }

  async function assertCategoriesExist(categoryIds) {
    const found = await Category.countDocuments({ _id: { $in: categoryIds } });
    if (found !== categoryIds.length)
      throw ApiError.badRequest('One or more categories do not exist');
  }

  function audit(product, action, summary, changes, { actor, context }) {
    return auditLogs.record(
      { actor, action, entityType: 'product', entityId: product._id, summary, changes },
      context,
    );
  }

  /** Applies an update only if the product still has the version the admin read. */
  async function updateVersioned(id, version, update) {
    const product = await Product.findOneAndUpdate(
      { _id: id, version },
      { ...update, $inc: { version: 1 } },
      { returnDocument: 'after', runValidators: true },
    );
    if (product) return product;
    await loadProduct(id); // 404 if it no longer exists
    throw ApiError.conflict(
      'VERSION_CONFLICT',
      'This product was changed by someone else. Reload it and try again.',
    );
  }

  async function list({ q, status, category, page, limit }) {
    const filter = {};
    if (status) filter.status = status;
    if (category) filter.categoryIds = category;
    if (q) {
      const pattern = new RegExp(escapeRegex(q), 'i');
      const bySku = await ProductVariant.find({ sku: q.toUpperCase() }).distinct('productId');
      filter.$or = [{ name: pattern }, { _id: { $in: bySku } }];
    }
    const [products, total] = await Promise.all([
      Product.find(filter)
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Product.countDocuments(filter),
    ]);
    return { data: products.map((p) => toAdminProduct(p)), meta: pageMeta({ page, limit }, total) };
  }

  async function get(id) {
    return withVariants(await loadProduct(id));
  }

  async function create(input, ctx) {
    await assertCategoriesExist(input.categoryIds);
    const slug = await uniqueSlug(slugify(input.name, 150), (s) => Product.exists({ slug: s }));
    const product = await Product.create({ ...input, slug, status: 'draft' });
    await audit(
      product,
      'product.created',
      `Created product ${product.name}`,
      {
        after: pick(product.toObject(), DETAIL_FIELDS),
      },
      ctx,
    );
    return withVariants(product);
  }

  async function update(id, { version, ...input }, ctx) {
    const current = await loadProduct(id);
    if (input.slug !== undefined && input.slug !== current.slug) {
      if (current.publishedAt) {
        throw ApiError.conflict(
          'SLUG_LOCKED',
          'The URL of a product that has been published cannot change',
        );
      }
      if (await Product.exists({ slug: input.slug, _id: { $ne: current._id } })) {
        throw ApiError.conflict('SLUG_TAKEN', 'Another product already uses that URL');
      }
    }
    if (input.categoryIds) await assertCategoriesExist(input.categoryIds);

    const set = {};
    const unset = {};
    for (const [key, value] of Object.entries(input)) {
      if (value === null) unset[key] = 1;
      else set[key] = value;
    }
    const product = await updateVersioned(id, version, {
      ...(Object.keys(set).length && { $set: set }),
      ...(Object.keys(unset).length && { $unset: unset }),
    });
    const keys = Object.keys(input);
    await audit(
      product,
      'product.updated',
      `Updated product ${product.name}`,
      {
        before: pick(current.toObject(), keys),
        after: pick(product.toObject(), keys),
      },
      ctx,
    );
    return withVariants(product);
  }

  async function setStatus(id, status, ctx) {
    const product = await loadProduct(id);
    if (product.status === status) return withVariants(product);
    if (!STATUS_TRANSITIONS[product.status].includes(status)) {
      throw ApiError.conflict(
        'INVALID_STATE_TRANSITION',
        `A ${product.status} product cannot be moved to ${status}`,
      );
    }
    if (status === 'active') {
      const problems = [];
      if (!(await ProductVariant.exists({ productId: product._id, isActive: true }))) {
        problems.push('Add at least one active variant with a price');
      }
      if (!product.images.length) problems.push('Add at least one image');
      if (problems.length) {
        throw ApiError.conflict('PRODUCT_INCOMPLETE', problems.join('. '), problems);
      }
    }

    const set = { status };
    if (status === 'active' && !product.publishedAt) set.publishedAt = new Date();
    const updated = await Product.findOneAndUpdate(
      { _id: product._id, status: product.status },
      { $set: set, $inc: { version: 1 } },
      { returnDocument: 'after' },
    );
    if (!updated) {
      throw ApiError.conflict(
        'VERSION_CONFLICT',
        'The product status changed. Reload and try again.',
      );
    }
    await audit(
      updated,
      'product.status_changed',
      `${product.name}: ${product.status} → ${status}`,
      {
        before: { status: product.status },
        after: { status },
      },
      ctx,
    );
    return withVariants(updated);
  }

  /**
   * Uploads first, then attaches with a conditional push so two concurrent
   * uploads cannot exceed the limit. If attaching fails the upload is removed.
   */
  async function addImage(id, image, alt, ctx) {
    const product = await loadProduct(id);
    if (product.images.length >= MAX_IMAGES) {
      throw ApiError.conflict(
        'IMAGE_LIMIT_REACHED',
        `A product can have at most ${MAX_IMAGES} images`,
      );
    }

    const stored = await storage.upload(image.buffer, image);
    let updated;
    try {
      updated = await Product.findOneAndUpdate(
        { _id: product._id, [`images.${MAX_IMAGES - 1}`]: { $exists: false } },
        { $push: { images: { publicId: stored.publicId, url: stored.url, alt } } },
        { returnDocument: 'after', runValidators: true },
      );
    } catch (err) {
      await removeStoredQuietly(stored.publicId);
      throw err;
    }
    if (!updated) {
      await removeStoredQuietly(stored.publicId);
      throw ApiError.conflict(
        'IMAGE_LIMIT_REACHED',
        `A product can have at most ${MAX_IMAGES} images`,
      );
    }
    await audit(
      updated,
      'product.image_added',
      `Added an image to ${updated.name}`,
      {
        after: { publicId: stored.publicId },
      },
      ctx,
    );
    return withVariants(updated);
  }

  async function removeStoredQuietly(publicId) {
    try {
      await storage.remove(publicId);
    } catch (err) {
      // An orphaned file costs storage but never breaks the catalogue; log and move on.
      logger.warn({ err, publicId }, 'Could not delete stored image');
    }
  }

  async function removeImage(id, imageId, ctx) {
    const product = await loadProduct(id);
    const image = product.images.id(imageId);
    if (!image) throw ApiError.notFound('Image not found');
    if (product.status === 'active' && product.images.length === 1) {
      throw ApiError.conflict(
        'IMAGE_REQUIRED',
        'An active product needs at least one image. Add another image first.',
      );
    }
    const updated = await Product.findOneAndUpdate(
      { _id: product._id },
      { $pull: { images: { _id: image._id } } },
      { returnDocument: 'after' },
    );
    await removeStoredQuietly(image.publicId);
    await audit(
      updated,
      'product.image_removed',
      `Removed an image from ${updated.name}`,
      {
        before: { publicId: image.publicId },
      },
      ctx,
    );
    return withVariants(updated);
  }

  async function updateImage(id, imageId, { alt }) {
    const updated = await Product.findOneAndUpdate(
      { _id: id, 'images._id': imageId },
      { $set: { 'images.$.alt': alt } },
      { returnDocument: 'after', runValidators: true },
    );
    if (!updated) throw ApiError.notFound('Image not found');
    return withVariants(updated);
  }

  async function reorderImages(id, imageIds, ctx) {
    const product = await loadProduct(id);
    const current = product.images.map((image) => String(image._id));
    if (
      imageIds.length !== current.length ||
      !imageIds.every((imageId) => current.includes(imageId))
    ) {
      throw ApiError.badRequest('Send every image id of this product exactly once');
    }
    const byId = new Map(product.images.map((image) => [String(image._id), image.toObject()]));
    // Only reorder if the image set is unchanged since it was read.
    const updated = await Product.findOneAndUpdate(
      {
        _id: product._id,
        'images._id': { $all: product.images.map((i) => i._id) },
        images: { $size: current.length },
      },
      { $set: { images: imageIds.map((imageId) => byId.get(imageId)) } },
      { returnDocument: 'after' },
    );
    if (!updated)
      throw ApiError.conflict('VERSION_CONFLICT', 'Images changed. Reload and try again.');
    await audit(
      updated,
      'product.images_reordered',
      `Reordered images of ${updated.name}`,
      {},
      ctx,
    );
    return withVariants(updated);
  }

  /**
   * Sets the product's options. Before any variant exists they can change
   * freely; afterwards values can only be added, because existing variants
   * (and the orders that will snapshot them) refer to the current ones.
   */
  async function setOptions(id, { version, options }, ctx) {
    const product = await loadProduct(id);
    const variantCount = await ProductVariant.countDocuments({ productId: product._id });
    if (variantCount > 0) {
      const lower = (text) => text.toLowerCase();
      const sameNames =
        options.length === product.options.length &&
        product.options.every(
          (existing, index) => lower(existing.name) === lower(options[index].name),
        );
      const keepsValues =
        sameNames &&
        product.options.every((existing, index) =>
          existing.values.every((value) =>
            options[index].values.some((candidate) => lower(candidate) === lower(value)),
          ),
        );
      if (!keepsValues) {
        throw ApiError.conflict(
          'OPTIONS_LOCKED',
          'This product already has variants: you can add option values, but not rename or remove options or values.',
        );
      }
      // Keep the stored spelling of existing values so variant keys still match.
      options = options.map((option, index) => ({
        name: product.options[index].name,
        values: option.values.map(
          (value) => product.options[index].values.find((v) => lower(v) === lower(value)) ?? value,
        ),
      }));
    }

    const updated = await updateVersioned(id, version, { $set: { options } });
    await audit(
      updated,
      'product.options_set',
      `Set options of ${updated.name}`,
      {
        before: { options: product.options.toObject() },
        after: { options },
      },
      ctx,
    );
    return withVariants(updated);
  }

  return {
    list,
    get,
    create,
    update,
    setStatus,
    addImage,
    removeImage,
    updateImage,
    reorderImages,
    setOptions,
  };
}
