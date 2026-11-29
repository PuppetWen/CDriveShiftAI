import type { AppUpdateReleaseSection } from "../types";

export interface BundledReleaseNote {
  version: string;
  summary: string;
  sections: AppUpdateReleaseSection[];
}

export const bundledReleaseNotes: BundledReleaseNote = {
  "version": "0.3.1",
  "summary": "统一五套主题的搜索控件反馈，修复目标被多个进程占用时的强制删除。",
  "sections": [
    {
      "title": "搜索与归属地图",
      "items": [
        "五套主题共享搜索模式、盘符和筛选按钮的悬停与选中反馈。主窗口、独立搜索和归属地图使用相同的紧凑控件。"
      ]
    },
    {
      "title": "强制删除",
      "items": [
        "修复 Windows 助手的命令长度问题，确保多个已确认占用进程的信息可随压缩请求传递。",
        "优先查询所选文件或目录的占用，仅在确认并复核后处理实际占用或从目标启动的进程。仅在命令行中引用目标的进程会提示手动处理。"
      ]
    }
  ]
};

export const bundledReleaseNotesEnglish: BundledReleaseNote = {
  "version": "0.3.1",
  "summary": "Unify compact search controls across all five themes and fix force deletion when several processes hold the target.",
  "sections": [
    {
      "title": "Search and ownership map",
      "items": [
        "Search mode, drive, and filter buttons share hover and selected states across all five themes in the main window, standalone search, and ownership map."
      ]
    },
    {
      "title": "Force deletion",
      "items": [
        "Keep the Windows helper request compressed when passing multiple confirmed process identities to the helper.",
        "Check the selected file or folder first. Process termination is limited to confirmed and revalidated holders or executables running from the target. Command-line references are shown for manual review."
      ]
    }
  ]
};
