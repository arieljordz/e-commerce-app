import { Category, toCategoryDto } from './category.model.js';
import { Product } from '../products/product.model.js';
import { ApiError } from '../../utils/ApiError.js';
import { slugify, uniqueSlug } from '../../utils/slug.js';

const TREE_CACHE_MS = 60_000;
const AUDITED_FIELDS = ['name', 'slug', 'description', 'parentId', 'isActive', 'sortOrder'];

function byOrder(a, b) {
  return a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
}

/** Nests children under their parents: [{ ...category, children: [...] }]. */
export function buildTree(categories) {
  const dtos = categories.map(toCategoryDto).sort(byOrder);
  const byId = new Map(dtos.map((dto) => [dto.id, { ...dto, children: [] }]));
  const roots = [];
  for (const node of byId.values()) {
    const parent = node.parentId && byId.get(node.parentId);
    if (parent) parent.children.push(node);
    else if (!node.parentId) roots.push(node);
  }
  return roots;
}

function pick(source, keys) {
  const out = {};
  for (const key of keys) if (source[key] !== undefined) out[key] = source[key];
  return out;
}

export function createCategoriesService({ auditLogs, now = Date.now }) {
  let cache = null;

  function invalidate() {
    cache = null;
  }

  /** Active categories as a tree. Inactive parents hide their children. Cached for 60 s. */
  async function getPublicTree() {
    if (cache && cache.expiresAt > now()) return cache.tree;
    const tree = buildTree(await Category.find({ isActive: true }).lean());
    cache = { tree, expiresAt: now() + TREE_CACHE_MS };
    return tree;
  }

  /** The category with this slug and its active children, or null. */
  async function findPublicBySlug(slug) {
    const tree = await getPublicTree();
    for (const root of tree) {
      if (root.slug === slug) return root;
      const child = root.children.find((c) => c.slug === slug);
      if (child) return child;
    }
    return null;
  }

  async function listAll() {
    return buildTree(await Category.find().lean());
  }

  async function assertValidParent(parentId, selfId) {
    if (!parentId) return;
    if (selfId && String(parentId) === String(selfId)) {
      throw ApiError.badRequest('A category cannot be its own parent');
    }
    const parent = await Category.findById(parentId).lean();
    if (!parent) throw ApiError.badRequest('Parent category not found');
    if (parent.parentId) {
      throw ApiError.conflict('CATEGORY_TOO_DEEP', 'Categories can only be nested one level deep');
    }
    if (selfId && (await Category.exists({ parentId: selfId }))) {
      throw ApiError.conflict(
        'CATEGORY_TOO_DEEP',
        'This category has subcategories, so it cannot be moved under another category',
      );
    }
  }

  async function assertSlugFree(slug, selfId) {
    const existing = await Category.findOne({ slug }).select('_id').lean();
    if (existing && String(existing._id) !== String(selfId)) {
      throw ApiError.conflict('SLUG_TAKEN', 'Another category already uses that slug');
    }
  }

  async function create(input, { actor, context }) {
    await assertValidParent(input.parentId);
    let slug = input.slug;
    if (slug) await assertSlugFree(slug);
    else slug = await uniqueSlug(slugify(input.name), (s) => Category.exists({ slug: s }));

    const category = await Category.create({ ...input, slug });
    invalidate();
    await auditLogs.record(
      {
        actor,
        action: 'category.created',
        entityType: 'category',
        entityId: category._id,
        summary: `Created category ${category.name}`,
        changes: { after: pick(category.toObject(), AUDITED_FIELDS) },
      },
      context,
    );
    return toCategoryDto(category);
  }

  async function update(id, input, { actor, context }) {
    const category = await Category.findById(id);
    if (!category) throw ApiError.notFound('Category not found');
    if (input.parentId !== undefined) await assertValidParent(input.parentId, id);
    if (input.slug !== undefined) await assertSlugFree(input.slug, id);

    const before = pick(category.toObject(), Object.keys(input));
    category.set(input);
    await category.save();
    invalidate();
    await auditLogs.record(
      {
        actor,
        action: 'category.updated',
        entityType: 'category',
        entityId: category._id,
        summary: `Updated category ${category.name}`,
        changes: { before, after: pick(category.toObject(), Object.keys(input)) },
      },
      context,
    );
    return toCategoryDto(category);
  }

  async function remove(id, { actor, context }) {
    const category = await Category.findById(id);
    if (!category) throw ApiError.notFound('Category not found');
    if (await Category.exists({ parentId: id })) {
      throw ApiError.conflict('CATEGORY_HAS_CHILDREN', 'Move or delete its subcategories first');
    }
    // Any product, including archived ones, keeps its category reference.
    if (await Product.exists({ categoryIds: id })) {
      throw ApiError.conflict(
        'CATEGORY_IN_USE',
        'Products use this category. Reassign them or deactivate the category instead.',
      );
    }
    await category.deleteOne();
    invalidate();
    await auditLogs.record(
      {
        actor,
        action: 'category.deleted',
        entityType: 'category',
        entityId: category._id,
        summary: `Deleted category ${category.name}`,
        changes: { before: pick(category.toObject(), AUDITED_FIELDS) },
      },
      context,
    );
  }

  return { getPublicTree, findPublicBySlug, listAll, create, update, remove, invalidate };
}
