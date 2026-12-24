"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLink = { href: string; label: string };

export default function AppNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();
  const matching = links
    .filter((link) => pathname === link.href || (link.href !== "/kasir" && pathname.startsWith(`${link.href}/`)))
    .sort((a, b) => b.href.length - a.href.length);
  const activeHref = matching[0]?.href;

  return (
    <nav aria-label="Navigasi utama" className="flex min-w-0 max-w-full gap-1 overflow-x-auto pb-1 text-sm md:flex-wrap md:overflow-visible md:pb-0">
      {links.map((link) => {
        const active = activeHref === link.href;
        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={[
              "whitespace-nowrap rounded-lg border px-3 py-2 font-semibold transition-all duration-150",
              active
                ? "border-forest bg-forest text-white shadow-md ring-2 ring-forest/20"
                : "border-transparent bg-transparent text-ink/65 hover:border-forest/15 hover:bg-forest/5 hover:text-forest",
            ].join(" ")}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
