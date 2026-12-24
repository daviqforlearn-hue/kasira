"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

type NavLink = { href: string; label: string };

export default function AppNav({ links }: { links: NavLink[] }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Navigasi utama" className="flex min-w-0 gap-1 overflow-x-auto text-sm">
      {links.map((link) => {
        const active =
          pathname === link.href ||
          (link.href !== "/kasir" && pathname.startsWith(`${link.href}/`));

        return (
          <Link
            key={link.href}
            href={link.href}
            aria-current={active ? "page" : undefined}
            className={[
              "whitespace-nowrap rounded-lg px-3 py-2 font-medium transition-colors",
              active
                ? "bg-forest/10 text-forest shadow-sm"
                : "text-ink/65 hover:bg-forest/5 hover:text-forest",
            ].join(" ")}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
