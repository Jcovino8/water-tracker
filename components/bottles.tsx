"use client";

import { useCallback, useEffect, useState } from "react";
import { Bottle, deleteBottle, fetchBottles, saveBottle, setPrimaryBottle } from "@/lib/bottles";
import { errorText, fmtOz } from "@/lib/tally";
import { useCachedState } from "@/lib/view-cache";
import { BottleSizePicker, validBottle } from "@/components/bottle-size";
import { Moji } from "@/components/tallymoji";
import { Button, Field, haptic, Icon, Notice, Sheet, toast } from "@/components/ui";

/** Live list of the user's saved bottles; refreshes whenever any screen changes them. */
export function useBottles() {
  const [bottles, setBottles] = useCachedState<Bottle[] | null>("bottles", null);
  const load = useCallback(() => { fetchBottles().then(setBottles).catch(() => setBottles((b) => b ?? [])); }, [setBottles]);
  useEffect(() => {
    load();
    window.addEventListener("tally:bottles", load);
    return () => window.removeEventListener("tally:bottles", load);
  }, [load]);
  return bottles;
}

type Editing = { id: string | null; name: string; size: string; primary: boolean };

/**
 * Pick, add, rename, resize and delete bottles. Tapping a bottle makes it the primary:
 * the Today quick-add button and every Fathom tag tap use the primary's size.
 */
export function BottlesSheet({ open, onClose, bottles }: { open: boolean; onClose: () => void; bottles: Bottle[] | null }) {
  const [edit, setEdit] = useState<Editing | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState("");

  function close() { setEdit(null); setErr(""); onClose(); }

  async function pick(b: Bottle) {
    if (b.is_primary) return close();
    setBusy(b.id); setErr("");
    try { await setPrimaryBottle(b.id); haptic(); toast(`${b.name} · ${fmtOz(b.size_oz)} oz is now your bottle`); close(); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }

  async function save() {
    if (!edit) return;
    if (!edit.name.trim()) return setErr("Give the bottle a name.");
    if (!validBottle(edit.size)) return setErr("Enter a size between 4 and 128 oz.");
    setBusy("save"); setErr("");
    try {
      await saveBottle({ id: edit.id, name: edit.name.trim(), size_oz: Math.round(Number(edit.size)), primary: edit.primary });
      toast(edit.id ? "Bottle updated" : "Bottle added"); setEdit(null);
    } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }

  async function remove(id: string) {
    setBusy("delete"); setErr("");
    try { await deleteBottle(id); toast("Bottle removed"); setEdit(null); }
    catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  }

  const list = bottles ?? [];
  return (
    <Sheet open={open} onClose={close} title={edit ? (edit.id ? "Edit bottle" : "New bottle") : "Your bottles"}>
      {edit ? (
        <div className="space-y-4">
          <Field label="Name" value={edit.name} maxLength={40} placeholder="e.g. Gym jug" onChange={(e) => setEdit({ ...edit, name: e.target.value })} />
          <BottleSizePicker value={edit.size} onChange={(size) => setEdit({ ...edit, size })} />
          {!list.find((b) => b.id === edit.id)?.is_primary && (
            <label className="flex items-center gap-3 text-[0.9375rem]">
              <input type="checkbox" checked={edit.primary} onChange={(e) => setEdit({ ...edit, primary: e.target.checked })} className="h-5 w-5 accent-[var(--hydro)]" />
              Make this my primary bottle
            </label>
          )}
          {err && <Notice>{err}</Notice>}
          <Button size="lg" className="w-full" loading={busy === "save"} onClick={save}>Save</Button>
          <div className="flex gap-2">
            <Button variant="ghost" className="flex-1" onClick={() => { setEdit(null); setErr(""); }}>Cancel</Button>
            {edit.id && list.length > 1 && (
              <Button variant="danger" className="flex-1" loading={busy === "delete"} onClick={() => remove(edit.id!)}>Delete</Button>
            )}
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <p className="text-[0.875rem] text-ink-2">Your primary bottle sets the quick-add button and how much each tag tap logs. Tap a bottle to switch.</p>
          <div className="overflow-hidden rounded-[16px] border border-line">
            {list.map((b) => (
              <div key={b.id} className={`flex items-center gap-3 border-b border-line px-3 py-3 last:border-b-0 ${b.is_primary ? "bg-hydro/[0.07]" : ""}`}>
                <button type="button" onClick={() => pick(b)} disabled={!!busy} className="flex min-w-0 flex-1 items-center gap-3 text-left active:opacity-70">
                  <Moji name="bottle" size={30} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[1rem] font-semibold">{b.name}</span>
                    <span className="num block text-[13px] text-ink-3">{fmtOz(b.size_oz)} oz{b.is_primary ? " · Primary" : ""}</span>
                  </span>
                  {b.is_primary
                    ? <span className="grid h-7 w-7 place-items-center rounded-full bg-hydro text-white"><Icon name="check" size={16} /></span>
                    : <span className="h-7 w-7 rounded-full border-2 border-line" />}
                </button>
                <button type="button" aria-label={`Edit ${b.name}`} onClick={() => { setErr(""); setEdit({ id: b.id, name: b.name, size: String(b.size_oz), primary: false }); }}
                  className="grid h-9 w-9 place-items-center rounded-full bg-surface-3 text-ink-2"><Icon name="edit" size={16} /></button>
              </div>
            ))}
          </div>
          {err && <Notice>{err}</Notice>}
          {list.length < 10 && (
            <Button variant="secondary" size="lg" className="w-full" onClick={() => { setErr(""); setEdit({ id: null, name: "", size: "", primary: false }); }}>
              <Icon name="plus" size={18} /> Add a bottle
            </Button>
          )}
        </div>
      )}
    </Sheet>
  );
}
