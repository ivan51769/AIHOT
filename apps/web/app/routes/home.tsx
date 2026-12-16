import { useEffect, useState } from "react";
import { redirect, useLoaderData } from "react-router";
import { SITE } from "@aihot/site";
import type { Route } from "./+types/home";
import type { TimelineResponse } from "@aihot/contracts/site";
import { displayTag } from "@aihot/contracts/taxonomy";
import { cachedPage, loadOr404 } from "../lib/api.server";
import { withBasePath } from "../lib/base-path";
import { pageReuse } from "../lib/page-reuse";
import { filterParams, hasFeedFilters, itemListLd, listPath, pageMeta, readFilters, siteLd } from "../lib/seo";
import { hotInNav } from "../components/shell/nav";
import { useIsPhone, type Screen } from "../components/shell/screens";
import { PillTabs } from "../components/ui/Tabs";
import { Timeline } from "../features/feed/Timeline";
import { HotTopics } from "../features/feed/HotTopics";
import { ActiveFilters, CategoryTabs, FeedBar, SearchField } from "../features/feed/Filters";

export const handle: Screen = { tab: "featured", name: "精选" };
export { pageHeaders as headers } from "../lib/api.server";
export const { clientLoader, shouldRevalidate } = pageReuse<typeof loader>();

export async function loader({ request }: Route.LoaderArgs) {
  const url = new URL(request.url);
  const q = url.searchParams.get("q");
  // Search lives on /all; keep the parameters so old links still land on results.
  if (q && q.trim()) throw redirect(withBasePath(`/all${url.search}`));
  const filters = readFilters(url.searchParams);
  const upstream = new Headers();
  const data = await loadOr404<TimelineResponse>(listPath("/api/site/timeline", filterParams(filters)), { responseHeaders: upstream, signal: request.signal });
  // A minute at most, here and on /all: new selections must not wait longer at the edge or in a browser.
  return cachedPage(60, { data, filters }, upstream);
}

export function meta({ loaderData }: Route.MetaArgs) {
  const path = listPath("/", loaderData ? filterParams(loaderData.filters) : {});
  const titles = loaderData?.data.cards.map((c) => c.item.title) ?? [];
  const tags = pageMeta({ path, noindex: hasFeedFilters(loaderData?.filters), jsonLd: path === "/" ? [...siteLd(), itemListLd("/", "精选", titles)] : undefined });
  // Webmaster platforms look for their verification tag on the home page only.
  if (path !== "/") return tags;
  return [...tags, ...Object.entries(SITE.siteVerification).map(([name, content]) => ({ name, content }))];
}

export default function Home() {
  const { data, filters } = useLoaderData<typeof loader>();
  const [hydrated, setHydrated] = useState(false);
  const phone = useIsPhone();
  useEffect(() => setHydrated(true), []);
  const shownTag = filters.tag ? displayTag(filters.tag) : null;
  const scopeParams = filterParams(filters);
  const allHref = listPath("/all", scopeParams);
  const homeHref = listPath("/", scopeParams);
  return (
    <div className="pb-6">
      {/* 移动端：顶部双栏切换与筛选/搜索按钮；桌面端水合后不再保留隐藏的移动端顶栏 DOM */}
      {(!hydrated || phone) && <FeedBar base="/" category={filters.category} channel={filters.channel} />}
      <div className="lg:flex lg:items-center lg:justify-between lg:gap-3">
        <h1 className="sr-only lg:not-sr-only lg:text-ui-heading-plus lg:font-semibold lg:leading-[1.3] lg:text-ink">
          {shownTag ? `#${shownTag}` : "精选"}
        </h1>
        <div className="hidden lg:block">
          <PillTabs
            size="xs"
            layoutId="feed-scope-desk"
            label="切换精选与全部动态"
            active="featured"
            items={[
              { key: "featured", label: "精选", to: homeHref, prefetchOnPress: true },
              { key: "all", label: "全部动态", to: allHref, prefetchOnPress: true },
            ]}
          />
        </div>
      </div>
      {(!hydrated || !phone) && (
        <div className="mb-2.5 mt-2.5 hidden items-center justify-between gap-3 lg:flex">
          <CategoryTabs base="/" category={filters.category} channel={filters.channel} layoutId="home-cat-desk" className="min-w-0" />
          <SearchField keep={{ category: filters.category }} />
        </div>
      )}
      <ActiveFilters base="/" category={filters.category} channel={filters.channel} tag={filters.tag} />

      {data.hot && hotInNav && <HotTopics entries={data.hot} />}

      <Timeline initial={data} filters={data.filters} />
    </div>
  );
}
