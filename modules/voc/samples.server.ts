import type { Review } from "./analysis.ts";

// Public acceptance samples only. This module has no production review feed.
const armor = "https://www.reddit.com/r/mobilerepair/comments/1e7sfht/ulefone_armor_9e_usb_c_charging_port_seems_broken/";
const v30Thread = "https://www.reddit.com/r/chinaphones/comments/11fsvke/the_doogee_v30_has_the_largest_battery_capacity/";
const v30 = "https://www.reddit.com/r/chinaphones/comments/11fsvke/comment/jaxr3yt/";

export const redditSamples: readonly Review[] = [
  {
    id: "1e7sfht",
    platform: "Reddit",
    url: armor,
    original: "Ulefone armor 9e usb c charging port seems broken\n\nSo my phone usb c port seem to be broken as it only charges when i bend the charging cable (its not the cable i already tried with many other cables which all work fine on all other devices), and even then it doesnt get enough amps to actually charge the battery unless i get the Goldilocks position.",
    translation: "Ulefone Armor 9E 的 USB-C 充电口似乎损坏了。只有掰弯充电线才有反应，电流有时仍不足。我试过多根在其他设备上正常工作的线。",
    matches: [{ model: { brand: "Ulefone", model: "Armor 9E" }, basis: "original", excerpt: "Ulefone armor 9e", url: armor }],
    issue: {
      key: "usb-c-intermittent",
      component: "USB-C 充电口",
      description: "多根正常线材均须弯折才能充电，电流仍可能不足。",
      verification: "用多根确认正常的 USB-C 线，在插头水平插入和手持轻晃时连续监测电流，并确认充电与数据连接均不中断。",
    },
  },
  {
    id: "jaxr3yt",
    platform: "Reddit",
    url: v30,
    original: "I bought the V30 as it has almost everything I want in a phone. It's not perfect and it has some drawbacks nobody seems to talk about in their videos.\n\n[...]\n\nThe USB port does not require extra long plugs as some rugged phones do, but since it's recessed into the phone a lot of USB C cables and accessories just won't fit. For example the Apple 2M USB C charging cable does not fit as the casing is too thick.",
    translation: "我买了 V30。USB 接口不需要超长插头，但接口内凹，很多 USB-C 线材和配件插不进去，例如外壳较厚的 Apple 2 米充电线。",
    matches: [{ model: { brand: "DOOGEE", model: "V30" }, basis: "verified-context", excerpt: "评论自称购买 V30，所回复的主帖标题明确写明 DOOGEE V30。", url: v30Thread }],
    issue: {
      key: "usb-c-fit",
      component: "USB-C 接口",
      description: "接口内凹，部分插头外壳偏厚，无法完全插入。",
      verification: "用原评点名的 Apple 2 米线及不同外壳尺寸的常用线材复测，确认插头可完全插入且充电稳定，并记录插口允许的插头外壳尺寸。",
    },
  },
  {
    id: "jrcju5o",
    platform: "Reddit",
    url: "https://www.reddit.com/r/chinaphones/comments/11fsvke/comment/jrcju5o/",
    original: "I had a 10500 battery before either the battery is lower than advertised or the phone has a major issue.",
    matches: [],
    pending: "缺少具体型号",
  },
  {
    id: "jkd29oc",
    platform: "Reddit",
    url: "https://www.reddit.com/r/chinaphones/comments/11fsvke/comment/jkd29oc/",
    original: "The Ares I loved - but yesterday the screen stopped responding.",
    matches: [],
    pending: "型号归属冲突",
  },
];
