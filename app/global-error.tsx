"use client";

import { useEffect } from "react";

// Replaces the root layout when it fails, so global CSS isn't loaded: styles are inline (0092).
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="en">
      <body style={{ margin: 0, minHeight: "100dvh", display: "grid", placeItems: "center", background: "#f5f2f9", color: "#1c1f33", fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" }}>
        <title>Fathom</title>
        <main style={{ maxWidth: 360, padding: "0 24px", textAlign: "center" }}>
          <h1 style={{ fontSize: 22, fontWeight: 600, margin: 0 }}>Something went wrong.</h1>
          <p style={{ fontSize: 15, lineHeight: "24px", color: "#4c5066", marginTop: 12 }}>Fathom hit a problem loading. Your logs are safe.</p>
          <button
            type="button"
            onClick={() => { try { retry(); } catch { window.location.reload(); } }}
            style={{ marginTop: 24, height: 52, width: "100%", border: 0, borderRadius: 999, background: "#1c1f33", color: "#fff", fontSize: 16, fontWeight: 600 }}
          >
            Try again
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{ marginTop: 12, height: 44, width: "100%", border: 0, borderRadius: 999, background: "transparent", color: "#4c5066", fontSize: 15, fontWeight: 600 }}
          >
            Reload Fathom
          </button>
        </main>
      </body>
    </html>
  );
}
