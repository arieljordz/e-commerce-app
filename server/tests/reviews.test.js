import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { useTestDatabase } from './support/database.js';
import { advance, placeOrder, shopper, storeSetup } from './orderFixtures.js';
import { Product } from '../src/modules/products/product.model.js';

useTestDatabase();

async function deliveredOrder() {
  const store = await storeSetup();
  const customer = await shopper(store.app, { variantId: store.variant.id });
  const { orderNumber } = (await placeOrder(customer)).body.data.order;
  return { ...store, customer, orderNumber };
}

const deliver = (admin, orderNumber) =>
  advance(admin, orderNumber, [
    'processing',
    'packed',
    'shipped',
    { to: 'delivered', collectedAmountCentavos: 65000 },
  ]);

describe('reviews', () => {
  it('lets a customer review only after delivery, once per order', async () => {
    const { app, admin, customer, product, orderNumber } = await deliveredOrder();
    const url = `/api/v1/products/${product.id}/reviews`;
    const body = { orderNumber, rating: 5, title: 'Great mug', body: 'Keeps coffee hot.' };

    const early = await customer.post(url).send(body);
    expect(early.status).toBe(403);
    expect(early.body.error.code).toBe('REVIEW_NOT_ELIGIBLE');

    await deliver(admin, orderNumber);
    const created = await customer.post(url).send(body);
    expect(created.status).toBe(201);
    expect(created.body.data).toMatchObject({ rating: 5, status: 'pending' });
    expect((await customer.post(url).send(body)).body.error.code).toBe('REVIEW_EXISTS');
    expect((await customer.post(url).send({ ...body, rating: 6 })).status).toBe(400);

    const order = (await customer.get(`/api/v1/orders/${orderNumber}`)).body.data;
    expect(order.reviews).toEqual([{ productId: product.id, rating: 5, status: 'pending' }]);

    // Another customer can't review through someone else's order.
    const stranger = await shopper(app);
    expect((await stranger.post(url).send(body)).status).toBe(403);
  });

  it('publishes reviews only after moderation and keeps the rating in sync', async () => {
    const { app, admin, customer, product, orderNumber } = await deliveredOrder();
    await deliver(admin, orderNumber);
    const review = (
      await customer
        .post(`/api/v1/products/${product.id}/reviews`)
        .send({ orderNumber, rating: 4, body: '<b>Nice</b>' })
    ).body.data;
    const publicUrl = `/api/v1/products/${product.slug}/reviews`;
    expect((await request(app).get(publicUrl)).body.data).toEqual([]);

    const queue = await admin.get('/api/v1/admin/reviews').query({ status: 'pending' });
    expect(queue.body.data[0]).toMatchObject({
      id: review.id,
      orderNumber,
      product: { name: product.name },
    });
    const published = await admin
      .post(`/api/v1/admin/reviews/${review.id}/moderate`)
      .send({ status: 'published' });
    expect(published.body.data.status).toBe('published');

    const list = (await request(app).get(publicUrl)).body;
    expect(list.data).toEqual([
      expect.objectContaining({ rating: 4, body: '<b>Nice</b>', authorName: 'customer' }),
    ]);
    expect(list.data[0]).not.toHaveProperty('email');
    expect(await Product.findById(product.id).lean()).toMatchObject({
      ratingAverage: 4,
      ratingCount: 1,
    });
    expect((await customer.get('/api/v1/me/notifications')).body.data[0]).toMatchObject({
      type: 'review',
      title: 'Your review is published',
    });

    // Taken down later: the rating follows.
    await admin
      .post(`/api/v1/admin/reviews/${review.id}/moderate`)
      .send({ status: 'rejected', reason: 'Off-topic' });
    expect(await Product.findById(product.id).lean()).toMatchObject({
      ratingAverage: 0,
      ratingCount: 0,
    });
    const twice = await admin
      .post(`/api/v1/admin/reviews/${review.id}/moderate`)
      .send({ status: 'rejected' });
    expect(twice.status).toBe(409);
    expect((await customer.get('/api/v1/admin/reviews')).status).toBe(403);
  });
});
