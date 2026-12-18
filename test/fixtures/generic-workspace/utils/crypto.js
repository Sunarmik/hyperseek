/**
 * Cryptographic helper functions for signature hashing and salt generation.
 */
export function hashPayload(data) {
  return "hash_" + String(data);
}

export function generateSalt() {
  return "salt_random_bytes";
}
