// Replaces the generated colour-block images of the sample products with real photos.
//
//   npm run db:sample-photos -w server              show what would change (dry run)
//   npm run db:sample-photos -w server -- --apply   download, upload and swap the images
//
// Only products listed in the `sampleDataManifest` (created by db:seed-sample) are touched.
// Photos come from Pexels (https://www.pexels.com/license/: free for commercial use, no
// attribution required); the photo pages are listed in docs/SAMPLE_PRODUCT_PHOTOS.md.
//
// Every change goes through the products service, so uploads use the configured storage
// adapter (Cloudinary) and each add/remove is written to the audit log. Per product the
// order is: add the new photos, put them first, then remove the old images. A product
// always keeps at least one image, so an active product never becomes image-less.
// Safe to re-run: a photo is recognised by its alt text and is not uploaded twice, and a
// run that stopped half-way finishes the remaining steps.
import { parseArgs } from 'node:util';
import mongoose from 'mongoose';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connect.js';
import { createServices } from '../src/app.js';
import { User } from '../src/modules/users/user.model.js';
import { Product } from '../src/modules/products/product.model.js';
import { detectImageType } from '../src/utils/imageType.js';
import { MAX_IMAGE_BYTES } from '../src/middleware/imageUpload.js';

const MANIFEST_ID = 'sample-data';
const DOWNLOAD_TIMEOUT_MS = 30_000;

// Pexels photos per sample product, cover first, with the alt text shown to screen readers.
// The alt text also marks a photo as uploaded, so it must differ from the seed's
// placeholder alts ("<name>" and "<name>, detail"). Keep docs/SAMPLE_PRODUCT_PHOTOS.md in step.
const SAMPLE_PHOTOS = {
  'Classic Ceramic Mug': [
    [6312178, 'Two white ceramic mugs on a grey background'],
    [6312177, 'Pair of plain white ceramic mugs, side view'],
  ],
  'Insulated Tumbler': [[7815021, 'Stainless steel insulated bottle beside ice cubes']],
  'Bamboo Utensil Set': [
    [4857200, 'Bamboo spoon and fork with eucalyptus sprigs'],
    [4856846, 'Two bamboo spoons and forks on a white surface'],
  ],
  'Stoneware Dinner Plate': [
    [11065504, 'Speckled stoneware plate, mug and dish on stone blocks'],
    [6611496, 'Rows of matte white stoneware plates'],
  ],
  'Woven Throw Pillow Cover': [
    [6721079, 'Green and checked throw pillows on a grey sofa'],
    [1362385, 'Patterned throw pillows on a white couch'],
  ],
  'Soy Wax Candle': [
    [6634662, 'Handmade soy wax candles in glass jars'],
    [5933780, 'Two cream soy wax candles in glass tumblers'],
  ],
  'Abaca Table Runner': [
    [34232560, 'Striped table runner with a dinner plate setting'],
    [5814107, 'Natural woven table runner on a wooden dining table'],
  ],
  'Everyday Cotton T-Shirt': [
    [12025472, 'Plain white crew-neck cotton t-shirt laid flat'],
    [4440572, 'Folded white t-shirt on a stack of shirts'],
  ],
  'Fleece Hoodie': [
    [17076381, 'Row of hoodies in rainbow colours on hangers'],
    [8217518, 'Person wearing a plain white hoodie'],
  ],
  'Canvas Tote Bag': [
    [4068314, 'Natural canvas tote bag held up by the handles'],
    [1214212, 'Black canvas tote bag hanging on a coat rack'],
  ],
  'Zip Pouch': [
    [3731255, 'Blue zip pouch held in front of school supplies'],
    [6969319, 'Orange mesh zip pouch filled with markers'],
  ],
  'Baseball Cap': [
    [7562957, 'Khaki baseball cap resting on a bench'],
    [26956136, 'Baseball cap with mesh back and green peak, side view'],
  ],
  'Handmade Coconut Soap': [
    [9475427, 'Two bars of handmade soap on a dark dish'],
    [6621470, 'Five bars of natural handmade soap in a row'],
  ],
  'Aloe Hand Cream': [[8140899, 'Hand cream squeezed from a white tube']],
  'Dot Grid Notebook': [
    [6193320, 'Spiral notebook and pen on a polka dot background'],
    [30085936, 'Dot grid notebook page with pens'],
  ],
  'Gel Pen Set': [
    [5324787, 'Pile of colourful gel pens'],
    [6187597, 'Colour pens arranged in a circle on orange'],
  ],
};

const photoUrl = (id) =>
  `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=1200&h=1200&fit=crop`;

async function download(id) {
  const response = await fetch(photoUrl(id), { signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS) });
  if (!response.ok) throw new Error(`Pexels photo ${id} download failed (${response.status})`);
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > MAX_IMAGE_BYTES) throw new Error(`Pexels photo ${id} is too large`);
  // Same check as admin uploads: the type comes from the bytes, not the URL.
  const type = detectImageType(buffer);
  if (!type) throw new Error(`Pexels photo ${id} is not a JPEG, PNG or WebP image`);
  return { buffer, ...type };
}

async function replaceProductImages(services, product, photos, ctx, logger) {
  const wanted = photos.map(([id, alt]) => ({ id, alt }));
  const wantedAlts = new Set(wanted.map((w) => w.alt));
  const productId = String(product._id);

  // 1. Upload the photos that are not on the product yet.
  for (const { id, alt } of wanted) {
    const current = await Product.findById(productId, { images: 1 }).lean();
    if (current.images.some((image) => image.alt === alt)) continue;
    await services.productsService.addImage(productId, await download(id), alt, ctx);
    logger.info(`  added Pexels ${id} as "${alt}"`);
  }

  // 2. New photos first (in the listed order), old images after them.
  let current = await Product.findById(productId, { images: 1 }).lean();
  const rank = (image) => {
    const i = wanted.findIndex((w) => w.alt === image.alt);
    return i === -1 ? wanted.length : i;
  };
  const ordered = [...current.images].sort((a, b) => rank(a) - rank(b));
  if (ordered.some((image, i) => String(image._id) !== String(current.images[i]._id))) {
    await services.productsService.reorderImages(
      productId,
      ordered.map((image) => String(image._id)),
      ctx,
    );
  }

  // 3. Remove the old images (also deletes their files from storage).
  current = await Product.findById(productId, { images: 1 }).lean();
  for (const image of current.images.filter((img) => !wantedAlts.has(img.alt))) {
    await services.productsService.removeImage(productId, String(image._id), ctx);
    logger.info(`  removed old image "${image.alt}"`);
  }
}

async function main() {
  const { values } = parseArgs({ options: { apply: { type: 'boolean', default: false } } });
  const config = loadEnv();
  const logger = createLogger({ level: 'info' });
  await connectDatabase({ uri: config.mongodbUri, isProduction: false, logger });
  const services = createServices({
    config,
    logger,
    emailService: { delivers: false, async send() {}, async verify() {} },
    paymentProvider: null,
  });

  try {
    const Manifest = mongoose.connection.db.collection('sampleDataManifest');
    const manifest = await Manifest.findOne({ _id: MANIFEST_ID });
    if (!manifest) throw new Error('No sample data found (sampleDataManifest is empty).');
    const products = await Product.find(
      { _id: { $in: manifest.ids.products ?? [] } },
      { name: 1, images: 1 },
    ).lean();

    const plan = products.filter((p) => SAMPLE_PHOTOS[p.name]);
    const skipped = products.filter((p) => !SAMPLE_PHOTOS[p.name]).map((p) => p.name);
    for (const p of plan) {
      const done =
        p.images.length === SAMPLE_PHOTOS[p.name].length &&
        p.images.every((image, i) => image.alt === SAMPLE_PHOTOS[p.name][i][1]);
      logger.info(
        `${p.name}: ${p.images.length} image(s) now -> ${SAMPLE_PHOTOS[p.name].length} photo(s)` +
          (done ? ' (already done)' : ''),
      );
    }
    if (skipped.length) logger.warn(`No photos listed for: ${skipped.join(', ')}`);

    if (!values.apply) {
      logger.info('Dry run: nothing changed. Re-run with --apply to replace the images.');
      return;
    }

    const admin = await User.findOne({ role: 'admin', isActive: true }).lean();
    if (!admin) throw new Error('No active admin to record the changes against.');
    const ctx = {
      actor: { type: 'admin', id: admin._id, email: admin.email },
      context: { requestId: 'sample-photos', ip: '127.0.0.1' },
    };

    for (const p of plan) {
      logger.info(p.name);
      await replaceProductImages(services, p, SAMPLE_PHOTOS[p.name], ctx, logger);
    }

    // Keep the manifest's image list current, so db:seed-sample --remove deletes the new files.
    const images = (
      await Product.find({ _id: { $in: manifest.ids.products } }, { images: 1 }).lean()
    ).flatMap((product) => product.images.map((image) => image.publicId));
    await Manifest.updateOne(
      { _id: MANIFEST_ID },
      { $set: { 'ids.images': images, updatedAt: new Date() } },
    );
    logger.info(`Done: ${plan.length} products updated`);
  } finally {
    await disconnectDatabase();
  }
}

main().catch((err) => {
  // Message only: never print connection strings or config.
  console.error(`replace-sample-images failed: ${err.message}`);
  process.exitCode = 1;
});
