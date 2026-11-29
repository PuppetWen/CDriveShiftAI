import type { AppUpdateReleaseSection } from "../types";

export interface BundledReleaseNote {
  version: string;
  summary: string;
  sections: AppUpdateReleaseSection[];
}

export const bundledReleaseNotes: BundledReleaseNote = {
  "version": "0.3.0",
  "summary": "四套原有主题共用单色图鉴的悬停反馈和指针高光。",
  "sections": [
    {
      "title": "主题交互",
      "items": [
        "方块、科技、熔橙和暖瓷沿用各自配色，共享单色图鉴的卡片提亮、按钮反馈和指针高光。",
        "指针高光适用于支持悬停的精确指针。触控或开启减少动效时停用高光。"
      ]
    }
  ]
};

export const bundledReleaseNotesEnglish: BundledReleaseNote = {
  "version": "0.3.0",
  "summary": "Bring Mono Gallery’s hover feedback and pointer highlights to the four existing themes.",
  "sections": [
    {
      "title": "Theme interactions",
      "items": [
        "Pixel, Tech, Ember, and Ivory share Mono Gallery’s card highlights, button feedback, and pointer highlights while keeping their own palettes.",
        "Pointer highlights require a fine pointer that supports hover. Touch and reduced motion disable the highlights."
      ]
    }
  ]
};
