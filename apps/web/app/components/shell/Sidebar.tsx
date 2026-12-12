import { useEffect, useState, type PointerEvent as ReactPointerEvent } from "react";
import { Link, useLocation } from "react-router";
import { IntentLink } from "../ui/IntentLink";
import { useContainedScroll } from "../ui/Page";
import { SITE } from "@aihot/site";
import { RingMark, Wordmark } from "@aihot/site/brand/Logo.tsx";
import { useChangelogSeen, useHubEmbed } from "../../lib/local-state";
import { activeSidebarItem, rail, railIsActive, sidebar, type NavItem } from "./nav";
import { useScreen } from "./screens";
import { ThemeSwitch } from "./ThemeSwitch";
import { Filings } from "./Filings";
import { IconGithub } from "../icons";
import { webModules } from "../../site-modules";

/** True while the changelog has an entry newer than the one this reader last opened. */
export function useChangelogDot(latestVersion: string | null): boolean {
  const seen = useChangelogSeen();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted || !latestVersion) return false;
  return !seen || seen < latestVersion;
}

function SideLink({ item, dot, active }: { item: NavItem; dot: boolean; active: boolean }) {
  const Icon = item.icon;
  return (
    <IntentLink
      to={item.to}
      aria-current={active ? "page" : undefined}
      className={`flex h-9 items-center gap-2 rounded-control px-2.5 text-ui-body-sm transition-colors duration-150 touch:h-11 ${
        active ? "bg-accent/10 font-semibold text-ink dark:bg-accent-soft" : "font-medium text-ink-3 hover:bg-bg-sunk hover:text-ink"
      }`}
    >
      <span className={`flex w-[22px] shrink-0 justify-center ${active ? "text-accent" : ""}`}>
        <Icon size={17} />
      </span>
      <span className="min-w-0 truncate">{item.label}</span>
      {dot && item.changelog && <span className="ml-auto size-1.5 shrink-0 rounded-full bg-hot" aria-label="有新的更新" />}
    </IntentLink>
  );
}

/**
 * Narrow desktops (lg up to wide: an unfolded foldable, a tablet upright, a phone on its side) leave the
 * page too little room beside the full sidebar, so the phone's tabs stand down the left side instead and
 * the rest of the sidebar sits under 我的, as on phones.
 */
function Rail({ dot }: { dot: boolean }) {
  const embedded = useHubEmbed();
  const { pathname } = useLocation();
  const { tab, home } = useScreen();
  const [railRef, railOverscroll] = useContainedScroll<HTMLElement>();
  return (
    <aside ref={railRef} className={`scrollbar-thin sticky top-0 hidden h-dvh w-16 shrink-0 flex-col items-center border-r border-line bg-sidebar px-1.5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 lg:flex wide:hidden short:overflow-y-auto ${railOverscroll}`}>
      <Link to="/" className="mb-2 flex size-11 shrink-0 items-center justify-center text-accent short:mb-1" aria-label={`${SITE.name} 首页`}>
        <RingMark className="size-7" />
      </Link>
      <nav className="flex w-full flex-col gap-1" aria-label="主导航">
        {rail(embedded).map((t) => {
          const on = railIsActive(t, pathname, tab ?? home);
          const Icon = t.icon;
          return (
            <IntentLink
              key={t.key}
              to={t.to}
              aria-current={on ? "page" : undefined}
              className={`relative flex h-12 shrink-0 flex-col items-center justify-center gap-[3px] rounded-control text-ui-caption-sm transition-colors duration-150 ${
                on ? "bg-accent/10 font-semibold text-ink dark:bg-accent-soft" : "font-medium text-ink-3 hover:bg-bg-sunk hover:text-ink"
              }`}
            >
              <span className={on ? "text-accent" : ""}>
                <Icon size={20} />
              </span>
              <span className="max-w-full truncate">{t.label}</span>
              {dot && t.changelog && <span className="absolute right-2 top-2 size-1.5 rounded-full bg-hot" aria-label="有新的更新" />}
            </IntentLink>
          );
        })}
      </nav>
    </aside>
  );
}

const WIDTH_KEY = "aihot:sidebar-width";
const WIDTH_MIN = 140;
const WIDTH_MAX = 360;
const WIDTH_DEFAULT = 180;
const clampWidth = (w: number) => Math.min(WIDTH_MAX, Math.max(WIDTH_MIN, Math.round(w)));

/** The full sidebar's width, dragged by its right edge and kept in this browser. */
function useSidebarWidth() {
  const [width, setWidth] = useState(WIDTH_DEFAULT);
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem(WIDTH_KEY));
      if (saved) setWidth(clampWidth(saved));
    } catch {}
  }, []);
  const startDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    const startX = event.clientX;
    const startWidth = width;
    let last = startWidth;
    const move = (e: PointerEvent) => {
      last = clampWidth(startWidth + e.clientX - startX);
      setWidth(last);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.removeProperty("cursor");
      document.body.style.removeProperty("user-select");
      try { window.localStorage.setItem(WIDTH_KEY, String(last)); } catch {}
    };
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  };
  const reset = () => {
    setWidth(WIDTH_DEFAULT);
    try { window.localStorage.removeItem(WIDTH_KEY); } catch {}
  };
  return { width, startDrag, reset };
}

export function Sidebar({ changelogVersion }: { changelogVersion: string | null }) {
  const embedded = useHubEmbed();
  const dot = useChangelogDot(changelogVersion);
  const { width, startDrag, reset } = useSidebarWidth();
  const { pathname } = useLocation();
  const [columnRef, columnOverscroll] = useContainedScroll<HTMLElement>();
  const [navRef, navOverscroll] = useContainedScroll<HTMLElement>();
  const Account = webModules().find((m) => m.account)?.account;
  // The links scroll between the wordmark and the footer; in a short window the footer would leave them
  // only a few rows, so the whole column scrolls instead.
  return (
    <>
      <Rail dot={dot} />
      <aside ref={columnRef} style={{ width }} className={`scrollbar-thin sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-line bg-sidebar px-2.5 pb-[max(12px,env(safe-area-inset-bottom))] pt-3 wide:flex short:overflow-y-auto ${columnOverscroll}`}>
        <div
          role="separator"
          aria-orientation="vertical"
          aria-label="拖动调整侧栏宽度，双击恢复默认"
          title="拖动调整宽度，双击恢复默认"
          onPointerDown={startDrag}
          onDoubleClick={reset}
          className="absolute -right-1 top-0 z-20 h-full w-2 cursor-col-resize transition-colors hover:bg-accent/30"
        />
        <Link to="/" data-hub-hide className="mb-1.5 flex h-11 shrink-0 items-center px-1 text-ink" aria-label={`${SITE.name} 首页`}>
          <Wordmark size={26} />
        </Link>
        <nav ref={navRef} className={`scrollbar-thin -mx-1 flex-1 overflow-y-auto px-1 short:flex-none short:overflow-visible ${navOverscroll}`} aria-label="主导航">
          {sidebar(embedded).map((section) => {
            // Only the most specific entry of a section is lit, so a detail page does not light the list above it too.
            const lit = activeSidebarItem(section.items, pathname);
            return (
              <div key={section.title}>
                <div className="px-2.5 pb-1 pt-2.5 text-ui-caption-sm text-ink-4">{section.title}</div>
                <div className="flex flex-col gap-0.5">
                  {section.items.map((item) => (
                    <SideLink key={item.to} item={item} dot={dot} active={item.to === lit?.to} />
                  ))}
                </div>
              </div>
            );
          })}
        </nav>
        <div className="mt-2 space-y-2.5 px-1 pt-1">
          {Account && <Account place="sidebar" />}
          {/* GitHub shrinks to its mark beside the theme switch, so the foot is two rows rather than three stacked pills. */}
          <div data-hub-hide className="mx-1 flex items-center gap-2">
            {SITE.github && (
              <a
                href={SITE.github}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="GitHub 开源"
                title="GitHub 开源"
                className="flex size-[34px] shrink-0 items-center justify-center rounded-full border border-line text-ink-3 transition-colors hover:bg-bg-sunk hover:text-ink touch:size-11"
              >
                <IconGithub size={15} />
              </a>
            )}
            <ThemeSwitch className="min-w-0 flex-1 touch:h-11" />
          </div>
          {/* Centred under the buttons; the full width keeps the longer public-security number on one line. */}
          <div className="-mx-1 flex flex-col items-center gap-1.5">
            {SITE.poweredBy && (
              <a href={SITE.poweredBy.url} target="_blank" rel="noopener" className="whitespace-nowrap text-ui-micro-6 leading-[1.3] text-ink-4 hover:text-ink-3">
                由 {SITE.poweredBy.name} 驱动
              </a>
            )}
            <Filings className="whitespace-nowrap text-ui-micro-6 leading-[1.3] text-ink-4 hover:text-ink-3" badgeSize={10} />
          </div>
        </div>
      </aside>
    </>
  );
}
