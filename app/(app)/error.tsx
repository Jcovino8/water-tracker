"use client";

import Link from "next/link";
import { useEffect } from "react";
import { Button, Card, Icon } from "@/components/ui";

// Screen-level fallback inside the app shell, so the tab bar stays and the user can move on (0092).
export default function AppError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="pt-[calc(env(safe-area-inset-top)+48px)]">
      <Card className="p-6 text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-surface-3 text-ink-2">
          <Icon name="drop" size={22} />
        </span>
        <h1 className="mt-4 text-[1.1875rem] font-semibold text-ink">Something went wrong on this screen.</h1>
        <p className="mt-2 text-[0.9375rem] leading-6 text-ink-2">Your logs are safe. Try again, or head back to Today.</p>
        <div className="mt-6 flex flex-col gap-3">
          <Button size="lg" onClick={() => retry()}>Try again</Button>
          <Link href="/" className="inline-flex h-12 items-center justify-center rounded-full bg-surface-3 px-5 text-[0.9375rem] font-semibold text-ink active:scale-[0.97]">
            Go to Today
          </Link>
        </div>
      </Card>
    </div>
  );
}
