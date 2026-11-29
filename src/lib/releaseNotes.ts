import type { AppUpdateReleaseSection } from "../types";

export interface BundledReleaseNote {
  version: string;
  summary: string;
  sections: AppUpdateReleaseSection[];
}

export const bundledReleaseNotes: BundledReleaseNote = {
  "version": "0.2.8",
  "summary": "新增 Mono Gallery（单色图鉴）主题，替换晶境主题。",
  "sections": [
    {
      "title": "Mono Gallery（单色图鉴）",
      "items": [
        "浅色、深色和跟随系统选项适用于主界面和独立窗口。",
        "使用单色分层、胶囊控件和可见的键盘焦点，支持系统的减少动效偏好。"
      ]
    }
  ]
};

export const bundledReleaseNotesEnglish: BundledReleaseNote = {
  "version": "0.2.8",
  "summary": "Mono Gallery replaces the Crystal theme.",
  "sections": [
    {
      "title": "Mono Gallery",
      "items": [
        "Choose light, dark, or system appearance for the main interface and standalone windows.",
        "Monochrome surfaces and pill-shaped controls include visible keyboard focus and respect the system's reduced-motion preference."
      ]
    }
  ]
};
