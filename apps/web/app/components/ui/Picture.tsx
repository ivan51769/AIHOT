import type { ImgHTMLAttributes } from "react";
import { avifCandidates } from "@aihot/contracts/site";
import { withBasePath, withBasePathInSrcSet } from "../../lib/base-path";

/**
 * A proxied image whose responsive set is offered as AVIF first; browsers without AVIF load the img's own
 * candidates. The picture lays out as if the img stood alone.
 */
export function Picture({ src, srcSet, sizes, ...img }: ImgHTMLAttributes<HTMLImageElement>) {
  const resolvedSrc = src ? withBasePath(src) : src;
  const resolvedSrcSet = withBasePathInSrcSet(srcSet);
  if (!resolvedSrcSet) return <img src={resolvedSrc} sizes={sizes} {...img} />;
  return (
    <picture className="contents">
      <source type="image/avif" srcSet={avifCandidates(resolvedSrcSet)} sizes={sizes} />
      <img src={resolvedSrc} srcSet={resolvedSrcSet} sizes={sizes} {...img} />
    </picture>
  );
}
