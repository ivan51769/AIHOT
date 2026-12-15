import { defineModule } from "@aihot/contracts/modules";

export const vocModule = defineModule({
  name: "voc",
  pages: [{ path: "voc", file: "web/page.tsx" }],
  apiPaths: [/^\/api\/voc(?:\/|$)/],
});
