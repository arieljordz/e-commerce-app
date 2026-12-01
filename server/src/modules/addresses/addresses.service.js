import mongoose from 'mongoose';
import { Address, MAX_ADDRESSES, toAddressDto } from './address.model.js';
import { ApiError } from '../../utils/ApiError.js';

/** A customer's address book. Every query is scoped by userId. */
export function createAddressesService() {
  async function list(userId) {
    const addresses = await Address.find({ userId }).sort({ isDefault: -1, createdAt: -1 }).lean();
    return addresses.map(toAddressDto);
  }

  async function findOwn(userId, id, { session } = {}) {
    const address = await Address.findOne({ _id: id, userId }).session(session ?? null);
    if (!address) throw ApiError.notFound('Address not found');
    return address;
  }

  /** Makes `id` the only default, in one transaction (the unique index backs it up). */
  async function makeDefault(userId, id, session) {
    await Address.updateMany(
      { userId, isDefault: true, _id: { $ne: id } },
      { $set: { isDefault: false } },
      { session },
    );
    await Address.updateOne({ _id: id, userId }, { $set: { isDefault: true } }, { session });
  }

  async function create(userId, { isDefault, ...fields }) {
    const existing = await Address.countDocuments({ userId });
    if (existing >= MAX_ADDRESSES) {
      throw ApiError.conflict('ADDRESS_LIMIT', `You can save up to ${MAX_ADDRESSES} addresses`);
    }
    const address = await mongoose.connection.transaction(async (session) => {
      const [created] = await Address.create([{ ...fields, userId, isDefault: false }], {
        session,
      });
      // The first address is the default automatically.
      if (isDefault || existing === 0) await makeDefault(userId, created._id, session);
      return created;
    });
    // Two simultaneous creates can both pass the count check; undo the extra one.
    if ((await Address.countDocuments({ userId })) > MAX_ADDRESSES) {
      await remove(userId, address._id);
      throw ApiError.conflict('ADDRESS_LIMIT', `You can save up to ${MAX_ADDRESSES} addresses`);
    }
    return toAddressDto(await Address.findById(address._id).lean());
  }

  async function update(userId, id, { isDefault, ...fields }) {
    await mongoose.connection.transaction(async (session) => {
      const address = await findOwn(userId, id, { session });
      // `null` clears an optional field.
      for (const [key, value] of Object.entries(fields)) {
        address.set(key, value ?? undefined);
      }
      await address.save({ session });
      if (isDefault === true) await makeDefault(userId, address._id, session);
    });
    return toAddressDto(await Address.findById(id).lean());
  }

  async function setDefault(userId, id) {
    await mongoose.connection.transaction(async (session) => {
      await findOwn(userId, id, { session });
      await makeDefault(userId, id, session);
    });
    return list(userId);
  }

  /** Deleting the default promotes the most recently added remaining address. */
  async function remove(userId, id) {
    await mongoose.connection.transaction(async (session) => {
      const address = await findOwn(userId, id, { session });
      await Address.deleteOne({ _id: address._id }, { session });
      if (address.isDefault) {
        const next = await Address.findOne({ userId })
          .sort({ createdAt: -1 })
          .session(session)
          .lean();
        if (next) await makeDefault(userId, next._id, session);
      }
    });
  }

  return { list, findOwn, create, update, setDefault, remove };
}
