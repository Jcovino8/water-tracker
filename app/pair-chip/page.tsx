"use client";

import { track } from "@/lib/analytics";
import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Button, EmptyState, Field, Icon, Notice, SectionHeader, Toaster, Toggle, toast } from "@/components/ui";
import { AppHeader } from "@/components/inbox";
import { Moji } from "@/components/tallymoji";
import { BottleSizeSheet } from "@/components/bottle-size";
import { browserSupabase } from "@/lib/supabase-browser";
import { scanTag, useIsNative, writeTagNative } from "@/lib/native";

type Tag = {
  id: string;
  label: string;
  default_amount_oz: number | null;
  is_active: boolean;
  sdm_enabled: boolean;
  last_scanned_at: string | null;
  created_at: string;
};

type NewTag = { tapUrl: string; secureTapUrlTemplate: string | null; label: string };
/** One-tap pairing (0055): inline states under the Pair button. */
type PairState = { kind: "idle" } | { kind: "writing" } | { kind: "cancelled" } | { kind: "error"; message: string } | { kind: "paired" };

/** The live access token (0070): getSession refreshes an expired one, so a page left open past the 1-hour JWT still works. */
async function freshToken() {
  return (await browserSupabase.auth.getSession()).data.session?.access_token ?? "";
}

export default function PairChipPage() {
  const [tags, setTags] = useState<Tag[]>([]);
  const [secureAvailable, setSecureAvailable] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [label, setLabel] = useState("My bottle");
  const [bottleOz, setBottleOz] = useState<number | null>(null);
  const [bottleSheet, setBottleSheet] = useState(false);
  const [secureUid, setSecureUid] = useState("");
  const [lockTag, setLockTag] = useState(true);
  const [newTag, setNewTag] = useState<NewTag | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  const [pair, setPair] = useState<PairState>({ kind: "idle" });
  const [showLink, setShowLink] = useState(false);
  // Web NFC (Android Chrome) can write tags directly; iPhone can't.
  const webNfc = useSyncExternalStore(
    () => () => {},
    () => "NDEFReader" in window,
    () => false,
  );
  // In the iOS app, Core NFC writes the tag directly (no other app needed).
  const native = useIsNative();
  const canWrite = webNfc || native;

  const loadTags = useCallback(async (token: string) => {
    const response = await fetch("/api/nfc/tags", { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json().catch(() => ({ error: "Couldn't reach Fathom. Try again in a moment." }));
    if (!response.ok) throw new Error(data.error ?? "Unable to load your bottles.");
    setTags(data.tags);
    setSecureAvailable(Boolean(data.secureChipsAvailable));
  }, []);

  useEffect(() => {
    void (async () => {
      const {
        data: { session },
      } = await browserSupabase.auth.getSession();
      if (!session) {
        window.location.replace("/login?next=/pair-chip");
        return;
      }
      browserSupabase.from("tracker_settings").select("bottle_size_oz").eq("id", session.user.id).maybeSingle()
        .then(({ data }) => setBottleOz(data?.bottle_size_oz ?? 25));
      try {
        await loadTags(session.access_token);
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Unable to load your bottles.");
      } finally {
        setIsLoading(false);
      }
    })();
  }, [loadTags]);

  /** POST /api/nfc/tags; returns the new tag or throws a plain-language error. */
  async function register(): Promise<NewTag> {
    const accessToken = await freshToken();
    const response = await fetch("/api/nfc/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ label, secureChipUid: secureUid || undefined }),
    });
    const data = await response.json().catch(() => ({ error: "Couldn't reach Fathom. Try again in a moment." }));
    if (!response.ok) throw new Error(data.error ?? "Unable to register this bottle.");
    track("tag_paired", { secure: !!secureUid });
    const t = { tapUrl: data.tapUrl, secureTapUrlTemplate: data.secureTapUrlTemplate, label: data.tag?.label || label.trim() || "My bottle" };
    setNewTag(t);
    loadTags(accessToken).catch(() => {});
    return t;
  }

  /** Register (once) and go straight into the write session. A retry after cancel reuses the same tag. */
  async function pairTag() {
    setPair({ kind: "writing" });
    let t = newTag;
    try {
      if (!t) t = await register();
    } catch (error) {
      return setPair({ kind: "error", message: error instanceof Error ? error.message : "Unable to register this bottle." });
    }
    const r = await writeLink(t.tapUrl);
    if (r.ok) { setPair({ kind: "paired" }); setShowLink(false); toast("Tag paired"); }
    else if (r.error) setPair({ kind: "error", message: r.error });
    else setPair({ kind: "cancelled" });
  }

  /** Writes via Core NFC in the app, or Web NFC on Android Chrome. No error and not ok = cancelled. */
  async function writeLink(url: string): Promise<{ ok: boolean; error?: string }> {
    if (native) return writeTagNative(url, lockTag);
    if (!window.NDEFReader) return { ok: false, error: "This phone can't write NFC tags." };
    try {
      const reader = new window.NDEFReader();
      await reader.write({ records: [{ recordType: "url", data: url }] }, { overwrite: true });
      if (lockTag) await reader.makeReadOnly();
      return { ok: true };
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return { ok: false };
      return { ok: false, error: error instanceof Error ? error.message : "Couldn't write the tag. Try again." };
    }
  }

  function resetPair() { setNewTag(null); setPair({ kind: "idle" }); setShowLink(false); }

  async function registerBottle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canWrite && !secureUid) return pairTag();
    setBusy(true);
    setMessage("");
    setErrorMessage("");
    try {
      const accessToken = await freshToken();
      const response = await fetch("/api/nfc/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ label, secureChipUid: secureUid || undefined }),
      });
      const data = await response.json().catch(() => ({ error: "Couldn't reach Fathom. Try again in a moment." }));
      if (!response.ok) throw new Error(data.error ?? "Unable to register this bottle.");
      track("tag_paired", { secure: !!secureUid });
      setNewTag({ tapUrl: data.tapUrl, secureTapUrlTemplate: data.secureTapUrlTemplate, label: data.tag?.label || label.trim() || "My bottle" });
      await loadTags(accessToken);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to register this bottle.");
    } finally {
      setBusy(false);
    }
  }

  async function writeTag() {
    if (!newTag) return;
    if (native) {
      setBusy(true); setMessage(""); setErrorMessage("");
      const r = await writeTagNative(newTag.tapUrl, lockTag);
      setBusy(false);
      if (r.ok) {
        setMessage(lockTag ? "Tag written and locked. Tap it with your phone to log your first refill." : "Tag written. Tap it with your phone to log your first refill.");
        toast("Tag written");
      } else if (r.error) setErrorMessage(r.error);
      return;
    }
    if (!window.NDEFReader) return;
    setBusy(true);
    setMessage("Hold the tag against the back of your phone...");
    setErrorMessage("");
    try {
      const reader = new window.NDEFReader();
      await reader.write({ records: [{ recordType: "url", data: newTag.tapUrl }] }, { overwrite: true });
      if (lockTag) await reader.makeReadOnly();
      setMessage(
        lockTag
          ? "Tag written and locked. Tap it with your phone to log your first refill."
          : "Tag written. Tap it with your phone to log your first refill.",
      );
    } catch (error) {
      setMessage("");
      setErrorMessage(error instanceof Error ? error.message : "Couldn't write the tag. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast("Link copied");
    } catch {
      setErrorMessage("Couldn't copy. Select and copy it manually.");
    }
  }

  async function deactivate(tag: Tag) {
    if (!window.confirm(`Deactivate "${tag.label}"? Taps on this tag will stop logging permanently.`)) return;
    const accessToken = await freshToken();
    const response = await fetch("/api/nfc/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ id: tag.id, isActive: false }),
    });
    if (response.ok) await loadTags(accessToken);
    else setErrorMessage("Couldn't deactivate that bottle.");
  }

  // Phones that can write tags get the one-tap flow; secure chips and other browsers keep the manual steps.
  const pairFlow = canWrite && !newTag?.secureTapUrlTemplate;

  if (isLoading) {
    return <main className="grid min-h-dvh place-items-center"><div className="h-10 w-10 animate-spin rounded-full border-2 border-ink/15 border-t-hydro" /></main>;
  }

  return (
    <main className="min-h-dvh text-ink">
      <Toaster />
      <div className="mx-auto w-full max-w-[480px] px-5 pb-16">
        <AppHeader title="Fathom tag" subtitle="NFC tags"
          left={<Link href="/profile" aria-label="Back" className="grid h-10 w-10 place-items-center rounded-full bg-surface-2"><Icon name="back" size={18} /></Link>} />

        <div className="mt-4 flex gap-3 rounded-[20px] border border-line bg-surface p-4">
          <Moji name="shield" size={34} />
          <p className="text-[0.875rem] text-ink-2">Tags are locked to your account. A tap only logs when your signed-in phone taps your own tag. Anyone else sees &ldquo;Not your bottle&rdquo; and nothing is logged.</p>
        </div>

        <div className="mt-4 space-y-3">
          {message && <Notice tone="good">{message}</Notice>}
          {errorMessage && <Notice>{errorMessage}</Notice>}
        </div>

        <BottleRow oz={bottleOz} onEdit={() => setBottleSheet(true)} />

        {pairFlow ? (
          <>
            <SectionHeader title="Pair a new bottle" />
            {pair.kind === "paired" ? (
              <div className="flex flex-col items-center rounded-[20px] border border-line bg-surface p-6 text-center" role="status">
                <Moji name="tap" size={64} />
                <p className="mt-3 text-[1.125rem] font-semibold">Tag paired</p>
                <p className="mt-1 text-[0.875rem] text-ink-2">Tap your bottle any time to log {bottleOz ?? "your bottle's"} oz.</p>
                {native ? (
                  <Button size="lg" variant="hydro" className="mt-5 w-full" onClick={async () => { const path = await scanTag(); if (path) window.location.href = path; }}>
                    <Icon name="tag" size={18} /> Try a tap
                  </Button>
                ) : <p className="mt-4 text-[0.875rem] font-medium text-ink">Hold your phone near the tag</p>}
                <button type="button" onClick={resetPair} className="mt-3 h-11 px-4 text-[0.9375rem] font-semibold text-hydro">Done</button>
              </div>
            ) : (
              <form onSubmit={registerBottle} className="space-y-4 rounded-[20px] border border-line bg-surface p-4">
                {newTag ? (
                  <p className="text-[0.875rem] text-ink-2"><span className="font-semibold text-ink">{newTag.label}</span> is saved. Write it to your tag to finish.</p>
                ) : (
                  <Field label="Bottle name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />
                )}
                {!newTag && secureAvailable && (
                  <details className="group rounded-[14px] bg-surface-2 px-3 py-2.5">
                    <summary className="flex cursor-pointer list-none items-center justify-between text-[0.8125rem] font-semibold text-ink-2">
                      Advanced: secure chip <Icon name="chevron" size={14} className="transition group-open:rotate-90" />
                    </summary>
                    <div className="mt-3">
                      <Field label="Secure chip ID (optional)" value={secureUid} onChange={(e) => setSecureUid(e.target.value)} placeholder="04DE5F1EACC040" hint="Only for Fathom secure chips. Leave blank for a regular tag." />
                    </div>
                  </details>
                )}
                <Button type="submit" size="lg" variant="hydro" className="w-full" loading={pair.kind === "writing"}>
                  {pair.kind === "writing" ? "Hold near your tag…" : <><Icon name="tag" size={18} /> {newTag ? "Write to tag" : "Pair a tag"}</>}
                </Button>
                <div aria-live="polite">
                  {pair.kind === "cancelled" && <p className="text-[0.8125rem] text-ink-3">Pairing cancelled. Your bottle is saved; tap Write to tag to try again.</p>}
                  {pair.kind === "error" && (
                    <div className="space-y-2">
                      <Notice>{pair.message}</Notice>
                      {newTag && !showLink && <button type="button" onClick={() => setShowLink(true)} className="text-[0.8125rem] font-semibold text-hydro">Show link</button>}
                    </div>
                  )}
                </div>
                <div className="rounded-[14px] bg-surface-2">
                  <button type="button" aria-expanded={showLink} onClick={() => setShowLink((v) => !v)}
                    className="flex min-h-11 w-full items-center justify-between px-3 text-left text-[0.8125rem] font-semibold text-ink-2">
                    {newTag ? "Can't write here? Show link" : "Tag options"} <Icon name="chevron" size={14} className={`transition ${showLink ? "rotate-90" : ""}`} />
                  </button>
                  {showLink && (
                    <div className="space-y-3 px-3 pb-3">
                      <div className="flex items-start justify-between gap-3">
                        <span><span className="block text-[0.875rem] font-medium text-ink">Lock the tag</span><span className="block text-[0.75rem] text-ink-3">Stops anyone from rewriting it. This can&apos;t be undone.</span></span>
                        <Toggle checked={lockTag} onChange={setLockTag} label="Lock the tag" />
                      </div>
                      {newTag && (
                        <>
                          <p className="text-[0.8125rem] text-ink-2">Keep this link private. Anyone with it could log to your account from this tag.</p>
                          <div className="break-all rounded-[12px] bg-surface p-3 font-mono text-[0.75rem] text-ink-2">{newTag.tapUrl}</div>
                          <Button type="button" variant="secondary" className="w-full" onClick={() => copy(newTag.tapUrl)}><Icon name="copy" size={16} /> Copy link</Button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </form>
            )}
          </>
        ) : !newTag ? (
          <>
            <SectionHeader title="Pair a new bottle" />
            <form onSubmit={registerBottle} className="space-y-4 rounded-[20px] border border-line bg-surface p-4">
              <Field label="Bottle name" value={label} onChange={(e) => setLabel(e.target.value)} maxLength={60} />
              {secureAvailable && (
                <details className="group rounded-[14px] bg-surface-2 px-3 py-2.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[0.8125rem] font-semibold text-ink-2">
                    Advanced: secure chip <Icon name="chevron" size={14} className="transition group-open:rotate-90" />
                  </summary>
                  <div className="mt-3">
                    <Field label="Secure chip ID (optional)" value={secureUid} onChange={(e) => setSecureUid(e.target.value)} placeholder="04DE5F1EACC040" hint="Only for Fathom secure chips. Leave blank for a regular tag." />
                  </div>
                </details>
              )}
              <Button type="submit" size="lg" className="w-full" loading={busy}>Register bottle</Button>
            </form>
          </>
        ) : (
          <>
            <SectionHeader title={`Write “${newTag.label}” to the tag`} />
            <div className="space-y-4 rounded-[20px] border border-line bg-surface p-4">
              <p className="text-[0.875rem] text-ink-2">This link is shown once. It&apos;s the tag&apos;s secret, so only write it to your own tag.</p>
              <div className="break-all rounded-[14px] bg-surface-2 p-3 font-mono text-[0.75rem] text-ink-2">{newTag.secureTapUrlTemplate ?? newTag.tapUrl}</div>
              {newTag.secureTapUrlTemplate ? (
                <details className="group rounded-[14px] bg-surface-2 px-3 py-2.5">
                  <summary className="flex cursor-pointer list-none items-center justify-between text-[0.8125rem] font-semibold text-ink-2">
                    Advanced: secure chip setup <Icon name="chevron" size={14} className="transition group-open:rotate-90" />
                  </summary>
                  <p className="mt-2 text-[0.8125rem] text-ink-2">Secure chips are set up with a chip programmer, not by your phone. Program this link into the chip with secure messaging turned on, so every tap carries a one-time code. If you&apos;re not sure, use a regular tag instead.</p>
                </details>
              ) : canWrite ? (
                <>
                  <div className="flex items-center justify-between gap-3">
                    <span className="text-[0.875rem] text-ink-2">Lock tag after writing (permanent)</span>
                    <Toggle checked={lockTag} onChange={setLockTag} label="Lock tag after writing" />
                  </div>
                  <Button size="lg" variant="hydro" className="w-full" loading={busy} onClick={writeTag}><Icon name="tag" size={18} /> Write to tag</Button>
                </>
              ) : (
                <ol className="space-y-3">
                  {["Copy the link above.", "Open the free NFC Tools app › Write › Add a record › URL, and paste it.", "Tap Write and hold your phone to the tag.", "Optional: Other › Lock tag, so nobody can overwrite it."].map((s, i) => (
                    <li key={s} className="flex gap-3 text-[0.875rem] text-ink-2"><span className="num grid h-6 w-6 shrink-0 place-items-center rounded-full bg-surface-3 text-[13px] font-bold text-ink">{i + 1}</span>{s}</li>
                  ))}
                </ol>
              )}
              <div className="grid grid-cols-2 gap-3">
                <Button variant="secondary" onClick={() => copy(newTag.secureTapUrlTemplate ?? newTag.tapUrl)}><Icon name="copy" size={16} /> Copy link</Button>
                <Button onClick={() => setNewTag(null)}>Done</Button>
              </div>
            </div>
          </>
        )}

        <SectionHeader title={`Your bottles · ${tags.filter((t) => t.is_active).length}`} />
        {tags.length === 0 ? (
          <div className="rounded-[20px] border border-line bg-surface"><EmptyState moji="bottle" title="No bottles yet" body="Pair your Fathom bottle above to log with a tap." /></div>
        ) : (
          <div className="divide-y divide-line overflow-hidden rounded-[20px] border border-line bg-surface">
            {tags.map((tag) => (
              <div key={tag.id} className={`flex items-center gap-3 px-4 py-3.5 ${tag.is_active ? "" : "opacity-50"}`}>
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-surface-2"><Moji name="bottle" size={24} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 truncate text-[0.9375rem] font-semibold">{tag.label}{tag.sdm_enabled && <span className="caps rounded bg-good/15 px-1.5 py-0.5 text-[9px] text-good">Secure</span>}</span>
                  <span className="block truncate text-[0.8125rem] text-ink-3">{tag.default_amount_oz ?? bottleOz ?? "–"} oz per tap · {tag.last_scanned_at ? `last tap ${new Date(tag.last_scanned_at).toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : "never tapped"}</span>
                </span>
                {tag.is_active ? (
                  <button type="button" onClick={() => deactivate(tag)} className="text-[0.8125rem] font-medium text-bad">Deactivate</button>
                ) : <span className="text-[0.8125rem] text-ink-3">Off</span>}
              </div>
            ))}
          </div>
        )}
      </div>
      {bottleOz !== null && (
        <BottleSizeSheet key={bottleOz} open={bottleSheet} onClose={() => setBottleSheet(false)} current={bottleOz}
          onSaved={(oz) => { setBottleOz(oz); toast(`Taps now log ${oz} oz`); }} />
      )}
    </main>
  );
}

function BottleRow({ oz, onEdit }: { oz: number | null; onEdit: () => void }) {
  return (
    <button type="button" onClick={onEdit} className="mt-5 flex w-full items-center gap-3 rounded-[20px] border border-hydro/30 bg-hydro/[0.06] p-4 text-left active:scale-[0.99]">
      <Moji name="tap" size={34} />
      <span className="min-w-0 flex-1">
        <span className="block text-[0.9375rem] font-semibold">Each tap logs {oz ?? "…"} oz</span>
        <span className="block text-[0.8125rem] text-ink-3">Your bottle size. Tap to change it.</span>
      </span>
      <Icon name="chevron" size={16} className="text-ink-3" />
    </button>
  );
}
