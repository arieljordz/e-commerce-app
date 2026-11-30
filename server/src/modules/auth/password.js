import argon2 from 'argon2';

// argon2id with library defaults (64 MiB, 3 passes) in real use. Tests use a
// cheap setting so the suite stays fast; hashes remain valid argon2id either way.
const HASH_OPTIONS =
  process.env.NODE_ENV === 'test'
    ? { type: argon2.argon2id, memoryCost: 4096, timeCost: 2, parallelism: 1 }
    : { type: argon2.argon2id };

export function hashPassword(password) {
  return argon2.hash(password, HASH_OPTIONS);
}

export async function verifyPassword(hash, password) {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

let dummyHash;
/**
 * Burns roughly the same time as a real verification when the email doesn't
 * exist, so response times don't reveal which emails have accounts.
 */
export async function verifyAgainstDummy(password) {
  dummyHash ??= await hashPassword('dummy-password-for-timing');
  await verifyPassword(dummyHash, password);
  return false;
}
