import path from "node:path";
import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig, type Plugin } from "vite";
import { isApiOwned, resolveRedirect } from "@aihot/contracts/http-policy";
import { DEPLOYMENT } from "@aihot/site";
import { proxyToApi } from "./app/lib/api-proxy.server.ts";
import { APP_BASE_SLASH, hasBasePath, stripBasePath, withBasePath } from "./app/lib/base-path.ts";

/** Development stand-in for the production web server: the shared redirect table and api-owned path routing. */
function devEdge(): Plugin {
  return {
    name: "aihot-dev-edge",
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const raw = req.url ?? "/";
        const qi = raw.indexOf("?");
        const pathname = qi >= 0 ? raw.slice(0, qi) : raw;
        const search = qi >= 0 ? raw.slice(qi) : "";
        if (pathname.startsWith("/@") || pathname.startsWith("/node_modules/") || pathname.startsWith("/app/") || pathname.startsWith("/__")
          || pathname.startsWith(`${APP_BASE_SLASH}@`) || pathname.startsWith(`${APP_BASE_SLASH}node_modules/`) || pathname.startsWith(`${APP_BASE_SLASH}app/`) || pathname.startsWith(`${APP_BASE_SLASH}__`)) {
          return next();
        }
        const underBase = hasBasePath(pathname);
        const stripped = underBase ? stripBasePath(pathname) : pathname;
        if (isApiOwned(stripped)) {
          // The api sees the Host it gets in production.
          if (DEPLOYMENT.originHost) req.headers.host = DEPLOYMENT.originHost;
          return proxyToApi(req, res, {}, { targetPath: stripped + search, rewriteLocationPrefix: underBase });
        }
        const decision = resolveRedirect(stripped, search);
        if (decision) {
          for (const [k, v] of Object.entries(decision.headers)) res.setHeader(k, v);
          if (decision.location) res.setHeader("Location", underBase ? withBasePath(decision.location) : decision.location);
          res.statusCode = decision.status;
          return res.end();
        }
        return next();
      });
    },
  };
}

export default defineConfig({
  base: APP_BASE_SLASH,
  plugins: [devEdge(), tailwindcss(), reactRouter()],
  // The modules' pages import the engine's web code by this name (tsconfig.json paths).
  resolve: { alias: { "@aihot/web/": `${path.resolve(import.meta.dirname, "app")}/` } },
  server: { port: 3000, strictPort: true },
  build: {
    rolldownOptions: {
      output: {
        // Keep the framework stable across releases and reused shell code in one browser cache
        // entry, including the site and industry packages and the search every page mounts. Feature
        // code shares only with its users: admin pages do not need to download the public feed and
        // article readers. Every file is one more request a new reader makes, so the feed pages'
        // components travel together instead of one file each.
        codeSplitting: {
          groups: [
            { name: "framework", test: /node_modules[\\/](?:react|react-dom|scheduler|react-router|@react-router|cookie|set-cookie-parser|turbo-stream)[\\/]/, priority: 30 },
            { name: "shared", test: /apps[\\/]web[\\/]app[\\/](?:(?!features[\\/]|routes[\\/])|features[\\/]search[\\/])|[\\/](?:industry|site)[\\/]/, minShareCount: 2, priority: 10 },
            { name: "feed", test: /apps[\\/]web[\\/]app[\\/]features[\\/](?:feed[\\/]|hot[\\/]|item[\\/]preview\.)/, minShareCount: 2, priority: 10 },
          ],
        },
      },
    },
  },
});
