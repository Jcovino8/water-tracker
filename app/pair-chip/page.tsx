"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import TopNav from "@/components/top-nav";
import { browserSupabase } from "@/lib/supabase-browser";

type Tag = {
  id: string;
  label: string;
  default_amount_oz: number;
  is_active: boolean;
  sdm_enabled: boolean;
  last_scanned_at: string | null;
  created_at: string;
};

type NewTag = { tapUrl: string; secureTapUrlTemplate: string | null; label: string };

const card = "rounded-2xl border border-white/10 bg-[#111720] p-5 sm:p-6";
const input =
  "mt-2 w-full rounded-xl border border-white/10 bg-[#0b0e13] px-4 py-3 text-white outline-none placeholder:text-slate-600 focus:border-cyan-300 focus:ring-2 focus:ring-cyan-300/20";

export default function PairChipPage() {
  const [accessToken, setAccessToken] = useState("");
  const [tags, setTags] = useState<Tag[]>([]);
  const [secureAvailable, setSecureAvailable] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [label, setLabel] = useState("My bottle");
  const [amountOz, setAmountOz] = useState("25");
  const [secureUid, setSecureUid] = useState("");
  const [lockTag, setLockTag] = useState(true);
  const [newTag, setNewTag] = useState<NewTag | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");
  // Web NFC (Android Chrome) can write tags directly; iPhone can't.
  const webNfc = useSyncExternalStore(
    () => () => {},
    () => "NDEFReader" in window,
    () => false,
  );

  const loadTags = useCallback(async (token: string) => {
    const response = await fetch("/api/nfc/tags", { headers: { Authorization: `Bearer ${token}` } });
    const data = await response.json();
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
      setAccessToken(session.access_token);
      try {
        await loadTags(session.access_token);
      } catch (error) {
        setErrorMessage(error instanceof Error ? error.message : "Unable to load your bottles.");
      } finally {
        setIsLoading(false);
      }
    })();
  }, [loadTags]);

  async function registerBottle(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    setErrorMessage("");
    try {
      const response = await fetch("/api/nfc/tags", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
        body: JSON.stringify({ label, amountOz: Number(amountOz), secureChipUid: secureUid || undefined }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error ?? "Unable to register this bottle.");
      setNewTag({ tapUrl: data.tapUrl, secureTapUrlTemplate: data.secureTapUrlTemplate, label });
      await loadTags(accessToken);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "Unable to register this bottle.");
    } finally {
      setBusy(false);
    }
  }

  async function writeTag() {
    if (!newTag || !window.NDEFReader) return;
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
      setMessage("Copied.");
    } catch {
      setErrorMessage("Couldn't copy. Select and copy it manually.");
    }
  }

  async function deactivate(tag: Tag) {
    if (!window.confirm(`Deactivate "${tag.label}"? Taps on this tag will stop logging permanently.`)) return;
    const response = await fetch("/api/nfc/tags", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ id: tag.id, isActive: false }),
    });
    if (response.ok) await loadTags(accessToken);
    else setErrorMessage("Couldn't deactivate that bottle.");
  }

  if (isLoading) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-[#0b0e13] text-slate-400">
        Loading your bottles...
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-[#0b0e13] px-4 py-6 text-slate-100 sm:px-6 sm:py-10">
      <div className="mx-auto max-w-3xl">
        <TopNav />

        <section className={`mt-6 ${card}`}>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-cyan-300">Bottle setup</p>
              <h1 className="mt-2 text-2xl font-semibold text-white">Pair a Tally tag</h1>
              <p className="mt-1 text-sm text-slate-400">
                Each tag is linked to your account only. A tap logs water only when it&apos;s your phone, signed in
                to your account, tapping your tag. Anyone else who taps it gets &quot;Not your bottle&quot; and nothing
                is logged.
              </p>
            </div>
            <Link href="/profile" className="shrink-0 text-sm font-medium text-cyan-300 hover:text-cyan-200">
              Back to profile
            </Link>
          </div>
        </section>

        {!newTag ? (
          <form onSubmit={registerBottle} className={`mt-4 ${card} grid gap-4`}>
            <h2 className="text-lg font-semibold text-white">1. Register the bottle</h2>
            <label className="block text-sm text-slate-300">
              Bottle name
              <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={60} className={input} />
            </label>
            <label className="block text-sm text-slate-300">
              Ounces per refill
              <input
                type="number"
                min={1}
                max={200}
                step={0.1}
                value={amountOz}
                onChange={(event) => setAmountOz(event.target.value)}
                className={input}
              />
            </label>
            {secureAvailable && (
              <label className="block text-sm text-slate-300">
                NTAG 424 DNA chip UID (optional, for tamper-proof taps)
                <input
                  value={secureUid}
                  onChange={(event) => setSecureUid(event.target.value)}
                  placeholder="04DE5F1EACC040"
                  className={`${input} font-mono`}
                />
              </label>
            )}
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-cyan-300 px-4 py-3 font-bold text-[#071015] hover:bg-cyan-200 disabled:opacity-60"
            >
              {busy ? "Registering..." : "Register bottle"}
            </button>
          </form>
        ) : (
          <section className={`mt-4 ${card} grid gap-4`}>
            <h2 className="text-lg font-semibold text-white">2. Write &quot;{newTag.label}&quot; to the tag</h2>
            <p className="text-sm text-slate-400">
              This link is shown once. It&apos;s the tag&apos;s secret, so only write it to your own tag and don&apos;t share it.
            </p>
            <div className="break-all rounded-xl bg-[#0b0e13] p-3 font-mono text-xs text-slate-300">
              {newTag.secureTapUrlTemplate ?? newTag.tapUrl}
            </div>

            {newTag.secureTapUrlTemplate ? (
              <p className="text-sm text-slate-400">
                Program this URL into your NTAG 424 DNA with SDM enabled: encrypted PICC data (UID + read counter)
                mirrored into <code>picc_data</code>, and the SDM MAC mirrored into <code>cmac</code> with the MAC input
                offset equal to the MAC offset. Use the chip keys from <code>scripts/nfc-derive-key.mjs</code>.
              </p>
            ) : webNfc ? (
              <>
                <label className="flex items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={lockTag} onChange={(event) => setLockTag(event.target.checked)} />
                  Lock the tag after writing so nobody can overwrite it (permanent)
                </label>
                <button
                  type="button"
                  onClick={writeTag}
                  disabled={busy}
                  className="rounded-xl bg-cyan-300 px-4 py-3 font-bold text-[#071015] hover:bg-cyan-200 disabled:opacity-60"
                >
                  {busy ? "Waiting for tag..." : "Write to tag"}
                </button>
              </>
            ) : (
              <ol className="list-decimal space-y-1 pl-5 text-sm text-slate-400">
                <li>Copy the link above.</li>
                <li>Open the free NFC Tools app, then go to Write, Add a record, URL, and paste the link.</li>
                <li>Tap Write and hold your phone to the tag.</li>
                <li>Optional: in NFC Tools, go to Other, then Lock tag, so nobody can overwrite it.</li>
              </ol>
            )}

            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => copy(newTag.secureTapUrlTemplate ?? newTag.tapUrl)}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/5"
              >
                Copy link
              </button>
              <button
                type="button"
                onClick={() => setNewTag(null)}
                className="rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-white hover:bg-white/5"
              >
                Done
              </button>
            </div>
          </section>
        )}

        {message && (
          <p className="mt-4 rounded-xl border border-emerald-300/20 bg-emerald-300/10 px-4 py-3 text-sm text-emerald-200">
            {message}
          </p>
        )}
        {errorMessage && (
          <p className="mt-4 rounded-xl border border-red-300/20 bg-red-300/10 px-4 py-3 text-sm text-red-200">
            {errorMessage}
          </p>
        )}

        <section className={`mt-4 ${card}`}>
          <h2 className="text-lg font-semibold text-white">Your bottles</h2>
          {tags.length === 0 ? (
            <p className="mt-2 text-sm text-slate-400">No bottles paired yet.</p>
          ) : (
            <ul className="mt-3 grid gap-2">
              {tags.map((tag) => (
                <li
                  key={tag.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b0e13] px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-white">
                      {tag.label}{" "}
                      {tag.sdm_enabled && (
                        <span className="ml-1 rounded bg-cyan-300/15 px-1.5 py-0.5 text-[10px] font-bold uppercase text-cyan-200">
                          Secure chip
                        </span>
                      )}
                    </p>
                    <p className="text-xs text-slate-500">
                      {tag.default_amount_oz} oz per tap ·{" "}
                      {tag.last_scanned_at ? `last tap ${new Date(tag.last_scanned_at).toLocaleString()}` : "never tapped"}
                    </p>
                  </div>
                  {tag.is_active ? (
                    <button
                      type="button"
                      onClick={() => deactivate(tag)}
                      className="shrink-0 text-sm font-medium text-red-300 hover:text-red-200"
                    >
                      Deactivate
                    </button>
                  ) : (
                    <span className="shrink-0 text-sm text-slate-500">Deactivated</span>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}
