import { Router } from 'express';
import { validate } from '../../middleware/validate.js';
import { imageUpload } from '../../middleware/imageUpload.js';
import { idParamsSchema } from '../../utils/schemas.js';
import { adminContext } from '../audit-logs/adminContext.js';
import {
  adminListProductsSchema,
  createProductSchema,
  createVariantsSchema,
  imageParamsSchema,
  productStatusSchema,
  publicListProductsSchema,
  reorderImagesSchema,
  setOptionsSchema,
  slugParamsSchema,
  updateImageSchema,
  updateProductSchema,
  updateVariantSchema,
  uploadImageBodySchema,
} from './products.schemas.js';

/** Public: /api/v1/products */
export function createProductsRouter({ catalogService }) {
  const router = Router();

  router.get('/', validate({ query: publicListProductsSchema }), async (req, res) => {
    res.json(await catalogService.listProducts(req.validated.query));
  });

  router.get('/:slug', validate({ params: slugParamsSchema }), async (req, res) => {
    res.json({ data: await catalogService.getProduct(req.validated.params.slug) });
  });

  return router;
}

/** Admin: /api/v1/admin/products (role checked by the admin router). */
export function createAdminProductsRouter({ productsService, variantsService }) {
  const router = Router();
  const byId = validate({ params: idParamsSchema });

  router.get('/', validate({ query: adminListProductsSchema }), async (req, res) => {
    res.json(await productsService.list(req.validated.query));
  });

  router.post('/', validate({ body: createProductSchema }), async (req, res) => {
    res
      .status(201)
      .json({ data: await productsService.create(req.validated.body, adminContext(req)) });
  });

  router.get('/:id', byId, async (req, res) => {
    res.json({ data: await productsService.get(req.validated.params.id) });
  });

  router.patch(
    '/:id',
    validate({ params: idParamsSchema, body: updateProductSchema }),
    async (req, res) => {
      const { id } = req.validated.params;
      res.json({ data: await productsService.update(id, req.validated.body, adminContext(req)) });
    },
  );

  router.post(
    '/:id/status',
    validate({ params: idParamsSchema, body: productStatusSchema }),
    async (req, res) => {
      const { id } = req.validated.params;
      const { status } = req.validated.body;
      res.json({ data: await productsService.setStatus(id, status, adminContext(req)) });
    },
  );

  router.put(
    '/:id/options',
    validate({ params: idParamsSchema, body: setOptionsSchema }),
    async (req, res) => {
      const { id } = req.validated.params;
      res.json({
        data: await productsService.setOptions(id, req.validated.body, adminContext(req)),
      });
    },
  );

  router.post(
    '/:id/variants',
    validate({ params: idParamsSchema, body: createVariantsSchema }),
    async (req, res) => {
      const variants = await variantsService.createVariants(
        req.validated.params.id,
        req.validated.body.variants,
        adminContext(req),
      );
      res.status(201).json({ data: variants });
    },
  );

  // Multipart: validate params before reading the file, the body (alt text) after.
  router.post(
    '/:id/images',
    byId,
    ...imageUpload('image'),
    validate({ body: uploadImageBodySchema }),
    async (req, res) => {
      const product = await productsService.addImage(
        req.validated.params.id,
        req.image,
        req.validated.body.alt,
        adminContext(req),
      );
      res.status(201).json({ data: product });
    },
  );

  router.put(
    '/:id/images/order',
    validate({ params: idParamsSchema, body: reorderImagesSchema }),
    async (req, res) => {
      const { id } = req.validated.params;
      const { imageIds } = req.validated.body;
      res.json({ data: await productsService.reorderImages(id, imageIds, adminContext(req)) });
    },
  );

  router.patch(
    '/:id/images/:imageId',
    validate({ params: imageParamsSchema, body: updateImageSchema }),
    async (req, res) => {
      const { id, imageId } = req.validated.params;
      res.json({ data: await productsService.updateImage(id, imageId, req.validated.body) });
    },
  );

  router.delete(
    '/:id/images/:imageId',
    validate({ params: imageParamsSchema }),
    async (req, res) => {
      const { id, imageId } = req.validated.params;
      res.json({ data: await productsService.removeImage(id, imageId, adminContext(req)) });
    },
  );

  return router;
}

/** Admin: /api/v1/admin/variants */
export function createAdminVariantsRouter({ variantsService }) {
  const router = Router();
  router.patch(
    '/:id',
    validate({ params: idParamsSchema, body: updateVariantSchema }),
    async (req, res) => {
      const variant = await variantsService.updateVariant(
        req.validated.params.id,
        req.validated.body,
        adminContext(req),
      );
      res.json({ data: variant });
    },
  );
  return router;
}
