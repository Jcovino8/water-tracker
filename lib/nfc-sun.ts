import crypto from "node:crypto";

/**
 * NTAG 424 DNA "Secure Unique NFC" (SUN / SDM) verification, per NXP AN12196.
 *
 * A 424 DNA chip appends `picc_data` (AES-encrypted UID + tap counter) and
 * `cmac` (a MAC keyed per chip) to its URL on every tap. Because the counter
 * increases on each physical read and the MAC can't be forged without the
 * chip's key, a copied or bookmarked URL can never be replayed.
 *
 * Expected chip configuration: UID and read-counter mirroring on, encrypted
 * PICC data, and SDMMACInputOffset == SDMMACOffset (MAC over an empty input).
 */

const BLOCK = 16;
const ZERO_IV = Buffer.alloc(BLOCK);

function aesEcb(key: Buffer, block: Buffer): Buffer {
  const cipher = crypto.createCipheriv("aes-128-ecb", key, null);
  cipher.setAutoPadding(false);
  return Buffer.concat([cipher.update(block), cipher.final()]);
}

function shiftLeft(input: Buffer): Buffer {
  const output = Buffer.alloc(input.length);
  let carry = 0;
  for (let index = input.length - 1; index >= 0; index -= 1) {
    output[index] = ((input[index] << 1) | carry) & 0xff;
    carry = (input[index] & 0x80) >> 7;
  }
  return output;
}

/** AES-CMAC (RFC 4493). */
export function aesCmac(key: Buffer, message: Buffer): Buffer {
  const l = aesEcb(key, Buffer.alloc(BLOCK));
  const k1 = shiftLeft(l);
  if (l[0] & 0x80) k1[BLOCK - 1] ^= 0x87;
  const k2 = shiftLeft(k1);
  if (k1[0] & 0x80) k2[BLOCK - 1] ^= 0x87;

  const blockCount = Math.max(1, Math.ceil(message.length / BLOCK));
  const lastComplete = message.length > 0 && message.length % BLOCK === 0;
  const last = Buffer.alloc(BLOCK);

  if (lastComplete) {
    message.copy(last, 0, (blockCount - 1) * BLOCK);
    for (let index = 0; index < BLOCK; index += 1) last[index] ^= k1[index];
  } else {
    const start = (blockCount - 1) * BLOCK;
    const tail = message.subarray(start);
    tail.copy(last);
    last[tail.length] = 0x80;
    for (let index = 0; index < BLOCK; index += 1) last[index] ^= k2[index];
  }

  let x: Buffer = Buffer.alloc(BLOCK);
  for (let blockIndex = 0; blockIndex < blockCount - 1; blockIndex += 1) {
    const block = message.subarray(blockIndex * BLOCK, (blockIndex + 1) * BLOCK);
    const y = Buffer.alloc(BLOCK);
    for (let index = 0; index < BLOCK; index += 1) y[index] = x[index] ^ block[index];
    x = aesEcb(key, y);
  }

  const y = Buffer.alloc(BLOCK);
  for (let index = 0; index < BLOCK; index += 1) y[index] = x[index] ^ last[index];
  return aesEcb(key, y);
}

export type SunPayload = { uid: string; counter: number };

/** Decrypts picc_data with the SDM meta-read key. Returns null if malformed. */
export function decryptPiccData(metaKey: Buffer, piccDataHex: string): SunPayload | null {
  if (!/^[0-9a-fA-F]{32}$/.test(piccDataHex)) return null;

  const decipher = crypto.createDecipheriv("aes-128-cbc", metaKey, ZERO_IV);
  decipher.setAutoPadding(false);
  const plain = Buffer.concat([decipher.update(Buffer.from(piccDataHex, "hex")), decipher.final()]);

  // 0xC7 = UID mirrored (7 bytes) + read counter mirrored.
  if (plain[0] !== 0xc7) return null;

  const uid = plain.subarray(1, 8).toString("hex").toUpperCase();
  const counter = plain[8] | (plain[9] << 8) | (plain[10] << 16);
  return { uid, counter };
}

/** Computes the 8-byte truncated SDM MAC for a tap (empty MAC input). */
export function computeSdmMac(fileKey: Buffer, uidHex: string, counter: number): string {
  const sv2 = Buffer.concat([
    Buffer.from("3CC300010080", "hex"),
    Buffer.from(uidHex, "hex"),
    Buffer.from([counter & 0xff, (counter >> 8) & 0xff, (counter >> 16) & 0xff]),
  ]);
  const sessionKey = aesCmac(fileKey, sv2);
  const full = aesCmac(sessionKey, Buffer.alloc(0));
  const truncated = Buffer.from([1, 3, 5, 7, 9, 11, 13, 15].map((index) => full[index]));
  return truncated.toString("hex").toUpperCase();
}

/** Per-chip file-read key, derived so the server never stores chip keys. */
export function deriveFileKey(masterKey: Buffer, uidHex: string): Buffer {
  return crypto
    .createHmac("sha256", masterKey)
    .update(`tally-sdm-file:${uidHex.toUpperCase()}`)
    .digest()
    .subarray(0, BLOCK);
}

function readKey(name: string): Buffer | null {
  const value = process.env[name]?.trim();
  if (!value || !/^[0-9a-fA-F]{32}$/.test(value)) return null;
  return Buffer.from(value, "hex");
}

export function sunConfigured(): boolean {
  return readKey("NFC_SDM_META_KEY") !== null && readKey("NFC_SDM_MASTER_KEY") !== null;
}

/**
 * Verifies a SUN tap. Returns the chip UID and counter only if the MAC is
 * authentic. Counter freshness (replay protection) is enforced in the DB.
 */
export function verifySunTap(piccDataHex: string, cmacHex: string): SunPayload | null {
  const metaKey = readKey("NFC_SDM_META_KEY");
  const masterKey = readKey("NFC_SDM_MASTER_KEY");
  if (!metaKey || !masterKey || !/^[0-9a-fA-F]{16}$/.test(cmacHex)) return null;

  const payload = decryptPiccData(metaKey, piccDataHex);
  if (!payload) return null;

  const expected = Buffer.from(computeSdmMac(deriveFileKey(masterKey, payload.uid), payload.uid, payload.counter), "hex");
  const provided = Buffer.from(cmacHex, "hex");
  return crypto.timingSafeEqual(expected, provided) ? payload : null;
}
