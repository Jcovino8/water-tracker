// Prints the per-chip SDM keys to program into an NTAG 424 DNA tag.
// Usage: NFC_SDM_META_KEY=<32 hex> NFC_SDM_MASTER_KEY=<32 hex> node scripts/nfc-derive-key.mjs <chip UID hex>
// Keep both env keys secret; anyone with them can forge taps.
import crypto from "node:crypto";

const uid = (process.argv[2] ?? "").replace(/[^0-9a-fA-F]/g, "").toUpperCase();
const meta = process.env.NFC_SDM_META_KEY ?? "";
const master = process.env.NFC_SDM_MASTER_KEY ?? "";

if (uid.length !== 14 || !/^[0-9a-fA-F]{32}$/.test(meta) || !/^[0-9a-fA-F]{32}$/.test(master)) {
  console.error("Usage: NFC_SDM_META_KEY=<32 hex> NFC_SDM_MASTER_KEY=<32 hex> node scripts/nfc-derive-key.mjs <14-hex chip UID>");
  process.exit(1);
}

const fileKey = crypto
  .createHmac("sha256", Buffer.from(master, "hex"))
  .update(`tally-sdm-file:${uid}`)
  .digest()
  .subarray(0, 16)
  .toString("hex")
  .toUpperCase();

console.log(`Chip UID:          ${uid}`);
console.log(`SDMMetaReadKey:    ${meta.toUpperCase()}   (same for every chip)`);
console.log(`SDMFileReadKey:    ${fileKey}   (unique to this chip)`);
