import { MongoMemoryReplSet } from 'mongodb-memory-server';

// A single-node replica set so transactions behave as on Atlas.
// The first run downloads a MongoDB binary (cached afterwards).
export default async function setup(project) {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1 },
    // A cold start on a busy Windows machine can exceed the 10 s default.
    instanceOpts: [{ launchTimeout: 60_000 }],
  });
  project.provide('mongoUri', replSet.getUri());
  return async () => {
    await replSet.stop();
  };
}
