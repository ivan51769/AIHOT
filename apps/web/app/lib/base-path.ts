// 统一维护应用部署子路径（/rugged-intel）的常量与路径读写助手，供 Vite、React Router、Web 服务与前端共享。

export const APP_BASE_PATH = "/rugged-intel";
export const APP_BASE_SLASH = `${APP_BASE_PATH}/`;

/** 判断路径是否已处于应用子路径之下。 */
export function hasBasePath(pathname: string): boolean {
  return pathname === APP_BASE_PATH || pathname.startsWith(APP_BASE_SLASH);
}

/** 为站内根相对路径补齐 `/rugged-intel` 前缀；外链、协议相对地址及已带前缀路径保持原样。 */
export function withBasePath(path: string): string {
  if (!path || !path.startsWith("/") || path.startsWith("//") || hasBasePath(path)) return path;
  return path === "/" ? APP_BASE_SLASH : `${APP_BASE_PATH}${path}`;
}

/** 从带子路径的 pathname 中剥离 `/rugged-intel` 前缀，返回站内逻辑路径。 */
export function stripBasePath(pathname: string): string {
  if (pathname === APP_BASE_PATH || pathname === APP_BASE_SLASH) return "/";
  if (pathname.startsWith(APP_BASE_SLASH)) return pathname.slice(APP_BASE_PATH.length);
  return pathname;
}

/**
 * 规范化 `/rugged-intel` 子路径：折叠重复子路径前缀（如 `/rugged-intel/rugged-intel/*`）、
 * 多余连续斜杠（如 `/rugged-intel//*`）及缺失尾斜杠（`/rugged-intel`）。
 * 路径已规范或不属于 `/rugged-intel` 前缀时返回 null，保证重定向幂等且无循环。
 */
export function canonicalizeBasePath(pathname: string): string | null {
  if (!hasBasePath(pathname)) return null;
  let normalized = pathname.replace(/\/{2,}/g, "/");
  while (normalized === `${APP_BASE_PATH}${APP_BASE_PATH}` || normalized.startsWith(`${APP_BASE_SLASH}${APP_BASE_PATH.slice(1)}/`)) {
    normalized = normalized.slice(APP_BASE_PATH.length);
  }
  if (normalized === APP_BASE_PATH) normalized = APP_BASE_SLASH;
  return normalized !== pathname ? normalized : null;
}

/** 将 srcset 中以 `/` 开头的站内候选项补齐 `/rugged-intel` 前缀。 */
export function withBasePathInSrcSet(srcSet: string | undefined): string | undefined {
  if (!srcSet) return srcSet;
  return srcSet
    .split(",")
    .map((entry) => {
      const trimmed = entry.trim();
      if (!trimmed) return trimmed;
      const spaceAt = trimmed.search(/\s/);
      if (spaceAt < 0) return withBasePath(trimmed);
      return `${withBasePath(trimmed.slice(0, spaceAt))}${trimmed.slice(spaceAt)}`;
    })
    .join(", ");
}

/** 为正文/引用 HTML 中的站内根相对资源与链接补齐 `/rugged-intel` 前缀。 */
export function rewriteRootPathsInHtml(html: string): string {
  if (!html) return html;
  return html
    .replace(/\b(src|poster|href)="(\/(?!\/)[^"]*)"/gi, (_m, attr: string, url: string) => `${attr}="${withBasePath(url)}"`)
    .replace(/\bsrcset="([^"]+)"/gi, (_m, value: string) => `srcset="${withBasePathInSrcSet(value) ?? value}"`);
}
