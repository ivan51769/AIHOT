import { defineModule } from "@aihot/contracts/modules";

export const vocModule = defineModule({
  name: "voc",
  pages: [
    { path: "voc", file: "web/page.tsx" },
    { path: "voc-import", file: "web/admin-import.tsx", admin: true, nav: "VoC 补录与待核" },
  ],
  apiPaths: [/^\/api\/voc(?:\/|$)/, /^\/api\/admin\/voc(?:\/|$)/],
});
