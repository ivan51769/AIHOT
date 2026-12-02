import { IconList } from "../../apps/web/app/components/icons";
import type { WebModule } from "../../apps/web/app/modules";

export const VOC_TITLE = "用户反馈";
export const vocWeb: WebModule = {
  name: "voc",
  sidebar: {
    sectionKey: "content",
    section: "内容",
    items: [{ to: "/voc", label: VOC_TITLE, icon: IconList }],
  },
  tools: [{ to: "/voc", label: VOC_TITLE, icon: <IconList size={20} /> }],
};
