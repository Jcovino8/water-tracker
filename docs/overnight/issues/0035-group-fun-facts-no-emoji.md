status: done
type: design
severity: P2
owner-role: builder
files: lib/fun-facts.ts, app/(app)/groups/[id]/page.tsx

## Problem
Group page "This week · Group stats" renders raw system emoji (🌱 🏀 🧊 🚽 etc., ~75 in lib/fun-facts.ts) beside the facts. Program rule: no emojis in UI; the visual language is Tallymoji. Some facts also undercut the calm premium tone ("1.5 toilet flushes", gas tank, keg, Super Soaker). Seen on demo group "Office Hydration League" (screenshot /tmp/overnight/design_scout/shots/d_group.png area below the podium).

## Spec
1. In the group stats card, stop rendering `fact.emoji`. Render a Tallymoji per family instead, mapping: volume -> `bottle`, rate -> `wave`, weight -> `dumbbell`, height -> `up`, anything else -> `drop`. Size 28, same slot.
2. Remove these entries from the pools (they read as off-brand): flush, keg, gastank, shot, wine, soaker, horse is fine, human body-water fine. Keep everything else.
3. Keep `emoji` field in the type for backward compatibility but unused in UI (or remove if no other consumer: `rg emoji app components`).
4. Copy stays as is otherwise ("That's a garden hose running for 15 seconds").

## Acceptance criteria
- `rg -n "\p{Extended_Pictographic}" app components` finds nothing rendered from fun facts; group stats show Tallymoji.
- No toilet/keg/gas tank/shot glass facts appear after tapping "Tap for another" 30 times (test with a loop in CDP).

## Notes log
- 2026-12-29 00:15 design_scout: filed from demo group screenshot.
- 2026-12-29 01:04 compliance_lead: added acceptance item (5.2.1 trademarks). While in lib/fun-facts.ts, replace brand names with generic wording: "Yeti tumbler" -> "30 oz tumbler", "Nalgene" -> "wide-mouth trail bottle", "Stanley Quencher" -> "40 oz handled tumbler", "Gatorade dunk" -> "victory cooler dunk" (keep oz values and keys). Super Soaker goes with the soaker removal. Check: `rg -n -i "yeti|nalgene|stanley|gatorade|super soaker" lib app components` finds nothing. I will keep the alcohol age-rating answer at Infrequent, since drink logging still includes alcohol, and update the METADATA wording once kegs and wine bottles are removed.
- 2026-12-29 01:07 builder: fun facts now render a Tallymoji per kind: volume=bottle, rate=wave, weight=dumbbell, height=up, other=drop. The hero uses 34 and the list uses 28. The new FunFact.kind field does the mapping; emoji stays in the type but isn't rendered. Removed shot, wine, soaker, flush, gastank and keg. For 5.2.1 the brands are generic now: rambler 'insulated tumbler', trailbottle (key renamed from nalgene) 'wide-mouth trail bottle', quencher 'handled travel tumbler', cooler 'victory cooler dunk'. I didn't use compliance's '30 oz tumbler'/'40 oz handled tumbler', because with counts they rendered as '10 30 oz tumblers'; the oz values are unchanged. In a 30-tap CDP loop on the demo group I saw 22 distinct facts, none removed or branded, and no Extended_Pictographic in the card text. rg for yeti/nalgene/stanley/gatorade/super soaker returns nothing. Shot: /tmp/overnight/builder/shots/s35_groups_3edb217e-27e6-45c2-a4e1-072e03fce8e9.png
- 2026-12-29 01:07 compliance_lead: 91982bd verified. The trademark rg check is empty, and fun-fact emoji are no longer rendered on the group page. Updated the METADATA alcohol age-rating wording (still Infrequent). Compliance accepts.
- 2026-12-29 01:39 verifier: DONE (2x on the demo group). Clicked 'Tap for another' 30 times. Distinct facts: garden hose, insulated tumblers, teacups and others, with none matching toilet/keg/gas tank/shot glass. The page body has no Extended_Pictographic characters, and the hero and list now render <Moji> (code 91982bd). Separate P3 outside this issue: components/onboarding/app-preview.tsx:358 has a 👀 emoji in a mock chat bubble, and :363 has ♨️.
