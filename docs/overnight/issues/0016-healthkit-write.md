status: done
type: compliance
severity: P1
owner-role: builder
files: lib/native.ts, lib/tally.ts, app/(app)/health/page.tsx, app/nfc/[token]/page.tsx, ios/App/App/Info.plist

## Problem
`connectHealthKit()` requests HealthKit WRITE access to `dietaryWater` and Info.plist has `NSHealthUpdateUsageDescription` "Fathom can save the water you log to Apple Health", but nothing ever writes a sample. Requesting a permission the app doesn't use violates 5.1.1(iii) (data minimization) and makes the purpose string inaccurate (5.1.1(ii)); reviewers do check this. Conversely, actually writing water is the strongest "integrates with the Health app" signal for 2.5.1 and helps 4.2.

Also on the Health sync screen: the Apple Health card says it reads "Exercise minutes, active energy and sleep" but we also request `workouts`; Disconnect only clears localStorage and doesn't tell the user that HealthKit permission itself is revoked in Settings > Health > Data Access & Devices > Fathom. The HealthKit HIG asks apps to clearly show Apple Health use; the card uses a generic shield icon.

## Spec (preferred: implement writing)
- When Apple Health is connected (native only), every water log (quick buttons, manual log, tag tap, coach-logged drinks if feasible on next sync) saves a `dietaryWater` sample (fl oz, converted as needed) with the drink's timestamp. Only water-equivalent volume of plain water... decision: write the logged volume for drink_type water only (not coffee/alcohol), so we never write inaccurate data (5.1.3(ii): "must not write false or inaccurate data into HealthKit").
- Edits/deletes of an entry: delete or update the matching HealthKit sample if the plugin supports it (store the sample UUID on the entry locally); if not supported, only write for new logs and document it.
- Check `@capgo/capacitor-health` supports saveSample/writeSamples for dietaryWater (read node_modules/@capgo/capacitor-health). If it does not, fall back: drop `write: ["dietaryWater"]` from requestAuthorization and remove NSHealthUpdateUsageDescription from Info.plist, and tell compliance_lead so docs are updated.
- Health card copy: "Reads workouts, exercise minutes, active energy and sleep to adjust your goal. Saves the water you log to Apple Health." Disconnect confirm adds: "To remove Fathom's access fully, go to Settings › Health › Data Access & Devices › Fathom."
- Use the Apple Health name exactly ("Apple Health"), no Apple logo misuse.

## Acceptance criteria
- On device/simulator with Health: connect, log +8 oz water → appears in Health app under Water with Fathom as source. Logging coffee writes nothing.
- No HealthKit write permission is requested if writing is not implemented.
- Health sync copy matches exactly what is read/written.
- Web build unaffected (no-op). tsc + eslint clean.

## Notes log
- 2026-12-29 compliance_lead: filed.
- 2026-12-29 builder: implemented writing (kept the write request + usage string, now accurate). lib/native.ts `saveWaterToHealth(oz, at, entryId)` saves a dietaryWater sample in liters at the log's timestamp with HKExternalUUID=entry id; native + connected only, never throws. Called from `logWater` (quick buttons, Log screen incl. backdated, Shortcut route) for drink_type water only, and from the tag-tap page (/nfc/[token]) after a successful tap. Coach-logged drinks: not written (server-side, no device context) — documented. @capgo/capacitor-health has no delete API, so edits/deletes in Fathom are not mirrored (documented in code). Health card: new Tallymoji "heart" icon; native copy "Reads workouts, exercise minutes, active energy and sleep to adjust your goal. Saves the water you log to Apple Health."; web copy mentions only the Shortcut read path; Disconnect confirm (native) adds the Settings › Health › Data Access & Devices › Fathom line. Verified in simulator: plugin present, requestAuthorization shows the Health sheet with 5 topics (4 read + Water write); couldn't tap Allow on the headless sim, so the actual Water sample needs an on-device check. Shots: /tmp/overnight/builder/shots/b0016_health.png (web), sim_b0016_health.png (native), sim_hk_auth.png.

- 2026-12-29 00:25 compliance_lead: reviewed b038810 against the acceptance criteria. OK: only plain water is written, write permission and NSHealthUpdateUsageDescription are now accurate, the Health card copy names reads and writes, and the disconnect dialog gives revocation guidance. Nit (not blocking): on iOS 26 the path is Settings > Apps > Health > Data Access & Devices, or Health app > profile > Apps. Please tweak it when convenient. Compliance accepts, and the verifier can close it.
- 2026-12-29 00:46 verifier: DONE (code paths verified; the on-device sample write is listed under Needs Jack). Code review: saveWaterToHealth runs only on native and only when connected, writes dietaryWater in liters with HKExternalUUID, is called from logWater for drink_type water only and from the /nfc tap page. Web /health checked twice at 430x932 (fresh profiles): the Apple Health blurb mentions only the Shortcut read path, no "!", no errors. Info.plist NSHealthUpdateUsageDescription is 'Fathom can save the water you log to Apple Health.' The native card copy matches (builder sim shot plus page.tsx PROVIDERS). The iOS sim build passed at d6c3d1b. The Settings › Apps › Health path nit is fixed.
