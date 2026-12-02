// What the site's modules add to the web pages (site/modules/index.ts).
import type { WebModule } from "@aihot/web/modules";

import { vocWeb } from "../../modules/voc/web.tsx";

export const WEB_MODULES: readonly WebModule[] = [vocWeb];
