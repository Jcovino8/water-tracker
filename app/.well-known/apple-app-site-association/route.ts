// Universal Links: tag taps (https://<site>/nfc/<token>) open the Fathom iOS app instead of Safari.
// Set APPLE_TEAM_ID in Vercel (10-character Team ID from developer.apple.com → Membership).
export const dynamic = "force-static";

export function GET() {
  const appID = `${process.env.APPLE_TEAM_ID || "TEAMID"}.com.fathom.hydration`;
  return Response.json({
    applinks: { details: [{ appIDs: [appID], components: [{ "/": "/nfc/*" }, { "/": "/pair-chip*" }, { "/": "/groups/*" },
      // Group invites (0109a): only /social with a join code. It opens the Join sheet, which still needs a tap. /quick stays unclaimed (0108).
      { "/": "/social", "?": { join: "?*" } },
      // Friend invite links (0156/0175): only /social with an add username. The add sheet still needs a tap to send.
      { "/": "/social", "?": { add: "?*" } }] }] },
    webcredentials: { apps: [appID] },
  });
}
