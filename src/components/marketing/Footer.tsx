import Link from "next/link";
import { Logo } from "@/components/brand/Logo";
import { Badge, Container } from "@/components/ui/primitives";
import { FOOTER_LINKS, SITE } from "@/config/site";

export function Footer() {
  return (
    <footer className="border-t border-line bg-paper pb-10 pt-14">
      <Container>
        <div className="grid gap-10 lg:grid-cols-[1.5fr_1fr_1fr_1fr]">
          <div className="max-w-[300px]">
            <Logo />
            <p className="mt-4 text-[14px] leading-relaxed text-muted">{SITE.tagline}</p>
            <div className="mt-5 flex flex-wrap gap-2">
              <Badge tone="live" dot>
                {SITE.version}
              </Badge>
              <Badge tone="live">Local render live</Badge>
              <Badge tone="live">MCP stdio live</Badge>
              <Badge tone="neutral">Payments not connected</Badge>
            </div>
          </div>

          {FOOTER_LINKS.map((group) => (
            <div key={group.title}>
              <p className="font-mono text-[10px] font-medium uppercase tracking-[0.18em] text-faint">
                {group.title}
              </p>
              <ul className="mt-4 space-y-2.5">
                {group.links.map((link) => (
                  <li key={`${group.title}-${link.label}`}>
                    <Link
                      href={link.href}
                      className="text-[14px] text-ink-soft transition-colors hover:text-ink"
                    >
                      {link.label}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>

        <div className="mt-12 flex flex-col gap-3 border-t border-line pt-6 text-[12px] text-muted sm:flex-row sm:items-center sm:justify-between">
          <p>© 2026 Zetta. Twelve recipes, multi-source editing, real local renders.</p>
          <p className="font-mono text-[10px] uppercase tracking-[0.16em]">
            Local-first · No cloud upload
          </p>
        </div>
      </Container>
    </footer>
  );
}
