"use client";

import { useRef, useState } from "react";
import { prepareAvatar } from "@/lib/avatar";
import { Avatar, Icon } from "@/components/ui";

/** Tappable avatar with a camera badge. Calls onPick with a processed 512px JPEG. */
export function AvatarPicker({ name, url, size = 96, onPick, onError, busy }: {
  name: string; url: string | null; size?: number; busy?: boolean;
  onPick: (blob: Blob, previewUrl: string) => void | Promise<void>; onError?: (msg: string) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [working, setWorking] = useState(false);
  const loading = working || busy;
  return (
    <button type="button" onClick={() => { if (!loading) input.current?.click(); }} aria-busy={loading || undefined} aria-label={url ? "Change profile photo" : "Add profile photo"}
      className="relative shrink-0 rounded-full transition active:scale-95" style={{ width: size, height: size }}>
      {url ? <Avatar name={name || "?"} url={url} size={size} ring /> : name.trim() ? <Avatar name={name} size={size} /> : (
        <span className="grid h-full w-full place-items-center rounded-full border-2 border-dashed border-ink/25 bg-surface-2 text-ink-2">
          <Icon name="user" size={size * 0.36} />
        </span>
      )}
      <span className="absolute -bottom-0.5 -right-0.5 grid h-8 w-8 place-items-center rounded-full border-[3px] border-white bg-hydro text-white">
        {loading ? <span className="h-3.5 w-3.5 animate-spin rounded-full border-2 border-black border-t-transparent" /> : <Icon name={url ? "edit" : "plus"} size={14} stroke={2.6} />}
      </span>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" className="hidden"
        onChange={async (e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          // One upload at a time: overlapping uploads each clean up the other's file and can leave a broken photo.
          if (!f || loading) return;
          setWorking(true);
          try {
            const blob = await prepareAvatar(f);
            await onPick(blob, URL.createObjectURL(blob));
          } catch (err) {
            onError?.(err instanceof Error ? err.message : "Couldn't use that photo.");
          } finally {
            setWorking(false);
          }
        }} />
    </button>
  );
}
