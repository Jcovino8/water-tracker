import { browserSupabase as sb } from "@/lib/supabase-browser";

const BUCKET = "avatars";
const PENDING_KEY = "tally_pending_avatar";
const SIZE = 512;

/** Center-crops to a square, resizes to 512px and re-encodes as JPEG (strips EXIF/location data). */
export async function prepareAvatar(file: File): Promise<Blob> {
  if (!file.type.startsWith("image/")) throw new Error("Choose an image file.");
  if (file.size > 20 * 1024 * 1024) throw new Error("That photo is too large (20 MB max).");
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" }).catch(() => null);
  if (!bitmap) throw new Error("We couldn't read that image. Try a JPEG or PNG.");
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = SIZE;
  const ctx = canvas.getContext("2d")!;
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/jpeg", 0.86));
  if (!blob) throw new Error("We couldn't process that image.");
  return blob;
}

export async function uploadAvatar(blob: Blob): Promise<string> {
  const { data: s } = await sb.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error("You're signed out.");
  const path = `${uid}/${Date.now()}.jpg`;
  const { error } = await sb.storage.from(BUCKET).upload(path, blob, { contentType: "image/jpeg", cacheControl: "31536000", upsert: false });
  if (error) throw error;
  const url = sb.storage.from(BUCKET).getPublicUrl(path).data.publicUrl;
  const { error: pErr } = await sb.from("profiles").update({ avatar_url: url, updated_at: new Date().toISOString() }).eq("id", uid);
  if (pErr) throw pErr;
  await cleanupOld(uid, path);
  return url;
}

export async function removeAvatar() {
  const { data: s } = await sb.auth.getSession();
  const uid = s.session?.user.id;
  if (!uid) throw new Error("You're signed out.");
  const { error } = await sb.from("profiles").update({ avatar_url: null, updated_at: new Date().toISOString() }).eq("id", uid);
  if (error) throw error;
  await cleanupOld(uid, null);
}

async function cleanupOld(uid: string, keep: string | null) {
  const { data } = await sb.storage.from(BUCKET).list(uid, { limit: 100 });
  // Never delete whatever the profile points at right now (guards against an overlapping upload).
  const { data: prof } = await sb.from("profiles").select("avatar_url").eq("id", uid).maybeSingle();
  const current = prof?.avatar_url ? decodeURIComponent(String(prof.avatar_url).split(`/${BUCKET}/`)[1] ?? "") : "";
  // Group photos share this folder; never touch them here.
  const stale = (data ?? []).filter((f) => !f.name.startsWith("group-")).map((f) => `${uid}/${f.name}`).filter((p) => p !== keep && p !== current);
  if (stale.length) await sb.storage.from(BUCKET).remove(stale);
}

// ---- sign-up: the account has no session until email is confirmed, so keep the
// prepared photo on this device and upload it on first sign-in.
export async function stashPendingAvatar(blob: Blob, email: string) {
  const dataUrl = await new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result));
    r.onerror = rej;
    r.readAsDataURL(blob);
  });
  try { localStorage.setItem(PENDING_KEY, JSON.stringify({ email: email.trim().toLowerCase(), dataUrl })); } catch { /* storage full: skip */ }
}

export async function flushPendingAvatar(email: string): Promise<boolean> {
  let pending: { email: string; dataUrl: string } | null = null;
  try { pending = JSON.parse(localStorage.getItem(PENDING_KEY) || "null"); } catch { return false; }
  // Only the account that picked the photo at sign-up gets it.
  if (!pending || pending.email !== email.trim().toLowerCase()) return false;
  const { dataUrl } = pending;
  try {
    const blob = await (await fetch(dataUrl)).blob();
    await uploadAvatar(blob);
    localStorage.removeItem(PENDING_KEY);
    return true;
  } catch {
    return false; // try again next launch
  }
}
