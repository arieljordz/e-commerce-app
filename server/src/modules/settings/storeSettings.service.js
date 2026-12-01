import mongoose from 'mongoose';
import {
  EDITABLE_SETTINGS,
  SETTINGS_ID,
  StoreSettings,
  toSettingsDto,
} from './storeSettings.model.js';
import { ApiError } from '../../utils/ApiError.js';

/** Store-wide policy (shipping fee, COD limits). Read on every checkout; changed by admins. */
export function createStoreSettingsService({ auditLogs }) {
  /** The settings document, created with defaults the first time it is needed. */
  async function get({ session } = {}) {
    const settings = await StoreSettings.findOneAndUpdate(
      { _id: SETTINGS_ID },
      { $setOnInsert: { _id: SETTINGS_ID } },
      { upsert: true, returnDocument: 'after', setDefaultsOnInsert: true, session },
    ).lean();
    return settings;
  }

  /** Optimistic update: `version` must be the one the admin read. Audited. */
  async function update({ version, ...changes }, { actor, context }) {
    const current = await get();
    const changed = Object.fromEntries(
      Object.entries(changes).filter(
        ([key, value]) => EDITABLE_SETTINGS.includes(key) && current[key] !== value,
      ),
    );
    if (!Object.keys(changed).length) {
      if (current.version !== version) throw versionConflict();
      return toSettingsDto(current);
    }

    const updated = await mongoose.connection.transaction(async (session) => {
      const settings = await StoreSettings.findOneAndUpdate(
        { _id: SETTINGS_ID, version },
        { $set: changed, $inc: { version: 1 } },
        { returnDocument: 'after', runValidators: true, session },
      ).lean();
      if (!settings) throw versionConflict();
      await auditLogs.record(
        {
          actor,
          action: 'settings.updated',
          entityType: 'storeSettings',
          entityId: SETTINGS_ID,
          summary: `Updated store settings: ${Object.keys(changed).join(', ')}`,
          changes: {
            before: Object.fromEntries(Object.keys(changed).map((key) => [key, current[key]])),
            after: changed,
          },
        },
        context,
        { session },
      );
      return settings;
    });
    return toSettingsDto(updated);
  }

  return { get, update };
}

function versionConflict() {
  return ApiError.conflict(
    'VERSION_CONFLICT',
    'The settings were changed by someone else. Reload and try again.',
  );
}
