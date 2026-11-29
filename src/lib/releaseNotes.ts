import type { AppUpdateReleaseSection } from "../types";

export interface BundledReleaseNote {
  version: string;
  summary: string;
  sections: AppUpdateReleaseSection[];
}

export const bundledReleaseNotes: BundledReleaseNote = {
  "version": "0.2.9",
  "summary": "调整单色图鉴的控件尺寸、强调色和悬停反馈。",
  "sections": [
    {
      "title": "Mono Gallery（单色图鉴）",
      "items": [
        "缩小桌面按钮和开关，使用紫色强调主操作，蓝色标示部分图标，琥珀色标示危险操作。",
        "鼠标悬停时强化卡片边线和控件反馈，部分表面会随指针轻微提亮。触控和减少动效模式下停用指针反光。"
      ]
    }
  ]
};

export const bundledReleaseNotesEnglish: BundledReleaseNote = {
  "version": "0.2.9",
  "summary": "Refine Mono Gallery control sizes, accent colors, and hover feedback.",
  "sections": [
    {
      "title": "Mono Gallery",
      "items": [
        "Use smaller desktop buttons and switches, violet for primary actions, blue on selected icons, and amber for destructive actions.",
        "Strengthen hover feedback and let selected surfaces brighten subtly under the pointer. Pointer highlights are disabled for touch and reduced motion."
      ]
    }
  ]
};
