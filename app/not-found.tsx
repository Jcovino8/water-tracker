import Link from "next/link";
import { AuthFrame } from "@/components/auth-frame";

// Branded 404. The iOS app has no browser back button, so this must always offer a way home.
export default function NotFound() {
  return (
    <AuthFrame title="Not found" subtitle="This page doesn't exist or has moved.">
      <Link href="/" className="inline-flex h-14 w-full items-center justify-center rounded-full bg-ink px-6 text-[1rem] font-semibold text-white active:scale-[0.97]">
        Back to Fathom
      </Link>
    </AuthFrame>
  );
}
