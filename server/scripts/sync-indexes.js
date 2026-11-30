// Creates the indexes declared in the Mongoose models (production has autoIndex off).
//
//   npm run db:sync-indexes -w server -- --dry-run      show what would change
//   npm run db:sync-indexes -w server                   create missing indexes (never drops)
//   npm run db:sync-indexes -w server -- --drop-extra   also drop indexes no longer declared
//
// It never drops collections or touches documents.
import { parseArgs } from 'node:util';
import { loadEnv } from '../src/config/env.js';
import { createLogger } from '../src/config/logger.js';
import { connectDatabase, disconnectDatabase } from '../src/database/connect.js';
import { models } from '../src/database/models.js';

const { values } = parseArgs({
  options: {
    'dry-run': { type: 'boolean', default: false },
    'drop-extra': { type: 'boolean', default: false },
  },
});

const config = loadEnv();
const logger = createLogger({ level: 'warn' });
await connectDatabase({ uri: config.mongodbUri, isProduction: true, logger });

try {
  for (const model of models) {
    await model.createCollection();
    const diff = await model.diffIndexes();
    const toCreate = diff.toCreate.map((index) => JSON.stringify(index));
    console.log(`${model.collection.collectionName}:`);
    console.log(`  to create: ${toCreate.length ? toCreate.join(', ') : '—'}`);
    console.log(`  not declared: ${diff.toDrop.length ? diff.toDrop.join(', ') : '—'}`);

    if (values['dry-run']) continue;
    if (values['drop-extra']) {
      await model.syncIndexes();
    } else {
      await model.createIndexes();
    }
  }
  console.log(values['dry-run'] ? 'Dry run: nothing changed.' : 'Done.');
} finally {
  await disconnectDatabase();
}
