import { NextResponse } from "next/server";
import { generateOpaqueToken, sha256 } from "@/lib/nfc";
import { sunConfigured, verifySunTap } from "@/lib/nfc-sun";
import { getRequestUser, getSupabaseAdmin } from "@/lib/supabase-admin";

const TAG_COLUMNS = "id, label, default_amount_oz, is_active, sdm_enabled, chip_uid, last_scanned_at, paired_at, created_at";

function appOrigin(request: Request) {
  return (process.env.NEXT_PUBLIC_APP_URL ?? new URL(request.url).origin).replace(/\/$/, "");
}

function unauthorized() {
  return NextResponse.json({ error: "Sign in to manage your bottles." }, { status: 401 });
}

export async function GET(request: Request) {
  const user = await getRequestUser(request);
  if (!user) return unauthorized();

  const { data, error } = await getSupabaseAdmin()
    .from("nfc_tags")
    .select(TAG_COLUMNS)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "Unable to load your bottles." }, { status: 500 });
  return NextResponse.json({ tags: data ?? [], secureChipsAvailable: sunConfigured() });
}

/** Registers a new bottle tag for the signed-in user and returns its tap URL. */
export async function POST(request: Request) {
  const user = await getRequestUser(request);
  if (!user) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as {
    label?: unknown;
    amountOz?: unknown;
    secureChipUid?: unknown;
    picc_data?: unknown;
    cmac?: unknown;
  };

  const label = String(body.label ?? "").trim().slice(0, 60) || "My bottle";
  // No amount = the tag follows the owner's bottle size (Profile → Bottle size).
  const amountOz = body.amountOz == null || body.amountOz === "" ? null : Number(body.amountOz);
  if (amountOz !== null && (!Number.isFinite(amountOz) || amountOz <= 0 || amountOz > 128)) {
    return NextResponse.json({ error: "Bottle size must be between 1 and 128 oz." }, { status: 400 });
  }

  let chipUid: string | null = null;
  if (body.secureChipUid !== undefined && body.secureChipUid !== "") {
    if (!sunConfigured()) {
      return NextResponse.json({ error: "Secure chips aren't enabled on this server." }, { status: 400 });
    }
    chipUid = String(body.secureChipUid).replace(/[^0-9a-fA-F]/g, "").toUpperCase();
    if (chipUid.length !== 14) {
      return NextResponse.json({ error: "Chip UID must be 7 bytes (14 hex characters)." }, { status: 400 });
    }
  }
  // A fresh SUN tap proves the user holds the chip; when sent, its decrypted UID wins over a typed one.
  if (body.picc_data !== undefined || body.cmac !== undefined) {
    if (!sunConfigured()) {
      return NextResponse.json({ error: "Secure chips aren't enabled on this server." }, { status: 400 });
    }
    const sdm = verifySunTap(String(body.picc_data ?? ""), String(body.cmac ?? ""));
    if (!sdm) return NextResponse.json({ error: "Couldn't verify this chip. Tap it again." }, { status: 401 });
    chipUid = sdm.uid.toUpperCase();
  }

  const admin = getSupabaseAdmin();
  const { count: activeCount } = await admin
    .from("nfc_tags")
    .select("id", { count: "exact", head: true })
    .eq("user_id", user.id)
    .eq("is_active", true);
  if ((activeCount ?? 0) >= 20) {
    return NextResponse.json({ error: "You can pair up to 20 bottles." }, { status: 400 });
  }

  const rawToken = generateOpaqueToken(32);
  const { data, error } = await admin
    .from("nfc_tags")
    .insert({
      user_id: user.id,
      label,
      token_hash: sha256(rawToken),
      default_amount_oz: amountOz === null ? null : Number(amountOz.toFixed(1)),
      is_active: true,
      chip_uid: chipUid,
      sdm_enabled: chipUid !== null,
    })
    .select(TAG_COLUMNS)
    .single();

  if (error) {
    if (error.code === "23505") {
      const { data: mine } = await admin.from("nfc_tags").select("id").eq("user_id", user.id).eq("chip_uid", chipUid).eq("is_active", true).maybeSingle();
      return NextResponse.json(
        { error: mine ? "This chip is already paired to one of your bottles." : "That bottle is paired to another account. Ask them to remove it, or contact support." },
        { status: 409 },
      );
    }
    if (error.message?.includes("pair up to 20")) {
      return NextResponse.json({ error: "You can pair up to 20 bottles." }, { status: 400 });
    }
    if (error.message?.includes("paired too many bottles")) {
      return NextResponse.json({ error: "This account has paired too many bottles. Contact support to pair more." }, { status: 400 });
    }
    return NextResponse.json({ error: "Unable to register this bottle." }, { status: 500 });
  }

  const tapUrl = `${appOrigin(request)}/nfc/${rawToken}`;
  return NextResponse.json(
    {
      tag: data,
      tapUrl,
      // NTAG 424 DNA: configure SDM to mirror UID+counter (encrypted) and the MAC into these placeholders.
      secureTapUrlTemplate: chipUid ? `${tapUrl}?picc_data=${"0".repeat(32)}&cmac=${"0".repeat(16)}` : null,
    },
    { status: 201 },
  );
}

/** Rename or deactivate a tag. Deactivated tags can never log again. */
export async function PATCH(request: Request) {
  const user = await getRequestUser(request);
  if (!user) return unauthorized();

  const body = (await request.json().catch(() => ({}))) as { id?: unknown; label?: unknown; isActive?: unknown };
  const id = String(body.id ?? "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Bottle not found." }, { status: 404 });
  }
  const update: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (typeof body.label === "string") update.label = body.label.trim().slice(0, 60) || "My bottle";
  if (body.isActive === false) update.is_active = false;

  const { data, error } = await getSupabaseAdmin()
    .from("nfc_tags")
    .update(update)
    .eq("id", id)
    .eq("user_id", user.id)
    .select(TAG_COLUMNS)
    .maybeSingle();

  if (error) return NextResponse.json({ error: "Unable to update this bottle." }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Bottle not found." }, { status: 404 });
  return NextResponse.json({ tag: data });
}
