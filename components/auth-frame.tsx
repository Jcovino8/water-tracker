import { ReactNode } from "react";
import { Icon } from "@/components/ui";

export function AuthFrame({ title, subtitle, children }: { title: string; subtitle?: string; children?: ReactNode }) {
  return (
    <main className="relative min-h-dvh overflow-hidden bg-black text-ink">
      <div aria-hidden className="pointer-events-none absolute -top-40 left-1/2 h-[520px] w-[520px] -translate-x-1/2 rounded-full bg-[radial-gradient(circle,rgba(47,211,240,0.2),transparent_65%)]" />
      <div className="relative mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center px-6 py-12">
        <span className="grid h-14 w-14 place-items-center rounded-[18px] bg-hydro text-black shadow-[0_10px_40px_rgba(47,211,240,0.45)]">
          <Icon name="drop" size={26} stroke={2.4} />
        </span>
        <h1 className="num mt-6 text-[36px] font-bold uppercase leading-none tracking-wide">{title}</h1>
        {subtitle && <p className="mt-3 text-[15px] leading-6 text-ink-2">{subtitle}</p>}
        <div className="mt-8">{children}</div>
      </div>
    </main>
  );
}
