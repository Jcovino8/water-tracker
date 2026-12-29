import { NextResponse } from "next/server";
import { sha256 } from "@/lib/nfc";
import { verifySunTap } from "@/lib/nfc-sun";
import { getRequestUser, getSupabaseAdmin } from "@/lib/supabase-admin";

type TapBody = { token?: unknown; picc_data?: unknown; cmac?: unknown };

const MESSAGES: Record<string, { status: number; message: string }> = {
  logged: { status: 201, message: "Logged." },
  duplicate: { status: 200, message: "Already logged that refill a moment ago." },
  not_owner: { status: 403, message: "This bottle isn't linked to your account. Nothing was logged." },
  inactive: { status: 410, message: "This tag has been deactivated." },
  unknown_tag: { status: 404, message: "This tag isn't registered with Fathom." },
  proof_required: { status: 401, message: "Couldn't verify this tap. Tap the chip again." },
  invalid_proof: { status: 401, message: "Couldn't verify this tap. Tap the chip again." },
  replayed: { status: 401, message: "This link was already used. Tap the chip again to log." },
  chip_mismatch: { status: 401, message: "This chip doesn't match the registered bottle." },
  bad_request: { status: 400, message: "Invalid tap." },
  cap: { status: 429, message: "That's more than a day's worth. Nothing was logged." },
  rate: { status: 429, message: "That's a lot of logs in an hour. Nothing was logged." },
};

function reply(status: string, extra: Record<string, unknown> = {}) {
  const info = MESSAGES[status] ?? { status: 500, message: "Unable to log this tap." };
  return NextResponse.json({ status, message: info.message, ...extra }, { status: info.status });
}

export async function POST(request: Request) {
  const user = await getRequestUser(request);
  if (!user) {
    return NextResponse.json(
      { status: "unauthenticated", message: "Sign in to log from your bottle." },
      { status: 401 },
    );
  }

  const body = (await request.json().catch(() => ({}))) as TapBody;
  const token = typeof body.token === "string" ? body.token.trim() : "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return reply("bad_request");

  // NTAG 424 DNA taps carry a one-time cryptographic proof.
  let sdm: { uid: string; counter: number } | null = null;
  if (body.picc_data !== undefined || body.cmac !== undefined) {
    sdm = verifySunTap(String(body.picc_data ?? ""), String(body.cmac ?? ""));
    if (!sdm) return reply("invalid_proof");
  }

  const { data, error } = await getSupabaseAdmin().rpc("log_nfc_tap", {
    p_user_id: user.id,
    p_token_hash: sha256(token),
    p_sdm_uid: sdm?.uid ?? null,
    p_sdm_counter: sdm?.counter ?? null,
  });

  if (error) {
    console.error("log_nfc_tap failed:", error);
    return NextResponse.json({ status: "error", message: "Unable to log this tap. Try again." }, { status: 500 });
  }

  const result = data as { status: string; entry?: unknown };
  return reply(result.status, result.entry ? { entry: result.entry } : {});
}
