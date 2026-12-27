import { useRef, type ReactNode } from 'react';
import { ArrowUpRight, Menu } from 'lucide-react';

type Props = {
  brand: ReactNode;
  links: { href: string; label: string }[];
  github: string;
  children: ReactNode;
  mobileTools?: ReactNode;
  labels?: { mainLabel: string; menu: string; skip: string };
};

export function FamilyHeader({
  brand,
  links,
  github,
  children,
  mobileTools,
  labels = { mainLabel: '주요 메뉴', menu: '모바일 메뉴', skip: '본문 바로 가기' },
}: Props) {
  const menu = useRef<HTMLDetailsElement>(null);
  return (
    <header className="family-header">
      <a className="family-skip" href="#main-content">
        {labels.skip}
      </a>
      <div className="family-bar">
        {brand}
        <nav aria-label={labels.mainLabel} className="family-links">
          {links.map(({ href, label }) => (
            <a key={href} href={href}>
              {label}
            </a>
          ))}
        </nav>
        <div className="family-tools">
          {children}
          <details
            ref={menu}
            className="mobile-nav"
            onKeyDown={(event) => {
              if (event.key === 'Escape' && menu.current?.open) {
                menu.current.open = false;
                menu.current.querySelector('summary')?.focus();
              }
            }}
          >
            <summary aria-label={labels.menu}>
              <Menu size={17} aria-hidden />
            </summary>
            <nav aria-label={labels.menu}>
              {[...links, { href: github, label: 'GitHub' }].map(({ href, label }) => (
                <a
                  key={href}
                  href={href}
                  onClick={(event) => {
                    if (!menu.current) return;
                    menu.current.open = false;
                    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) {
                      menu.current.querySelector('summary')?.focus();
                    } else if (href.startsWith('#')) {
                      requestAnimationFrame(() => {
                        const heading = document.querySelector<HTMLElement>(`${href} h2`);
                        if (heading) {
                          heading.tabIndex = -1;
                          heading.focus({ preventScroll: true });
                        }
                      });
                    }
                  }}
                >
                  {label}
                </a>
              ))}
              {mobileTools}
            </nav>
          </details>
          <a className="family-github" href={github}>
            GitHub <ArrowUpRight size={16} aria-hidden />
          </a>
        </div>
      </div>
    </header>
  );
}
