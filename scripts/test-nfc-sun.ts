// Run: node --experimental-strip-types scripts/test-nfc-sun.ts
import assert from "node:assert/strict";
import { aesCmac, computeSdmMac, decryptPiccData } from "../lib/nfc-sun.ts";

const rfcKey = Buffer.from("2b7e151628aed2a6abf7158809cf4f3c", "hex");
assert.equal(aesCmac(rfcKey, Buffer.alloc(0)).toString("hex"), "bb1d6929e95937287fa37d129b756746");
assert.equal(aesCmac(rfcKey, Buffer.from("6bc1bee22e409f96e93d7e117393172a", "hex")).toString("hex"), "070a16b46b4d4144f79bdd9dd04a287c");
assert.equal(
  aesCmac(rfcKey, Buffer.from("6bc1bee22e409f96e93d7e117393172aae2d8a571e03ac9c9eb76fac45af8e5130c81c46a35ce411", "hex")).toString("hex"),
  "dfa66747de9ae63030ca32611497c827",
);

// NXP AN12196 SUN example (all-zero keys).
const zero = Buffer.alloc(16);
const payload = decryptPiccData(zero, "EF963FF7828658A599F3041510671E88");
assert.deepEqual(payload, { uid: "04DE5F1EACC040", counter: 61 });
assert.equal(computeSdmMac(zero, payload!.uid, payload!.counter), "94EED9EE65337086");

console.log("nfc-sun: all test vectors pass");
