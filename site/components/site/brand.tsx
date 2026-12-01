import Link from "next/link";

export function SiteBrand() {
  return (
    <Link href="/" className="site-focusable inline-flex items-center gap-2.5 text-foreground">
      <img src="/brand/mark-r.svg" alt="" width={28} height={28} className="shrink-0 rounded-[22%] object-cover" />
      <span className="site-display text-lg font-semibold tracking-tight">rustra</span>
    </Link>
  );
}
