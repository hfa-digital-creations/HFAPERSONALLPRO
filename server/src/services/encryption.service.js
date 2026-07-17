import crypto from 'node:crypto';
import { env } from '../config/env.js';

// AES-256-GCM, Node's built-in crypto — no new dependency. This is the
// first *reversible* secret this app stores (token.service.js's own
// crypto usage is one-way SHA-256 hashing for this app's own refresh
// tokens; Meta access tokens have to be decrypted back to their real
// value to actually call the Graph API with them, so hashing doesn't
// apply here).
const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12; // recommended IV length for GCM

function getKey() {
  const keyHex = env.meta.tokenEncryptionKey;
  if (!keyHex) {
    throw new Error('META_TOKEN_ENCRYPTION_KEY is not set — cannot encrypt/decrypt Meta tokens.');
  }
  const key = Buffer.from(keyHex, 'hex');
  if (key.length !== 32) {
    throw new Error('META_TOKEN_ENCRYPTION_KEY must be a 32-byte value, hex-encoded (64 hex characters).');
  }
  return key;
}

// Stored as "iv:authTag:ciphertext", each hex-encoded, so the whole thing
// is a single plain TEXT column value with everything decrypt() needs.
export function encrypt(plainText) {
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, getKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${ciphertext.toString('hex')}`;
}

export function decrypt(encoded) {
  const [ivHex, authTagHex, ciphertextHex] = encoded.split(':');
  if (!ivHex || !authTagHex || !ciphertextHex) {
    throw new Error('Malformed encrypted value — expected "iv:authTag:ciphertext".');
  }
  const decipher = crypto.createDecipheriv(ALGORITHM, getKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(authTagHex, 'hex'));
  const plainText = Buffer.concat([decipher.update(Buffer.from(ciphertextHex, 'hex')), decipher.final()]);
  return plainText.toString('utf8');
}
