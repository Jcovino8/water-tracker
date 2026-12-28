// Universal Links: tag taps (https://<site>/nfc/<token>) open the Fathom iOS app instead of Safari.
// Set APPLE_TEAM_ID in Vercel (10-character Team ID from developer.apple.com → Membership).
export const dynamic = "force-static";

export function GET() {
  const appID = `${process.env.APPLE_TEAM_ID || "TEAMID"}.com.fathom.hydration`;
  return Response.json({
    applinks: { details: [{ appIDs: [appID], components: [{ "/": "/nfc/*" }, { "/": "/pair-chip*" }, { "/": "/groups/*" }] }] },
    webcredentials: { apps: [appID] },
  });
}
