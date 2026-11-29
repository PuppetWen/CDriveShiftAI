import {
  ArrowRight,
  ArrowRightLeft,
  Bot,
  Clock3,
  Database,
  FolderSearch,
  HardDrive,
  ScanSearch,
  Search,
  ShieldCheck,
  Sparkles,
  Zap
} from "lucide-react";
import type { AppSettings, MigrationRecord, SystemOverview, ViewId } from "../types";
import { formatBytes } from "../lib/format";
import { useI18n } from "../lib/i18n";
import {
  PathOpenFeedback,
  usePathOpenFeedback
} from "../components/PathOpenFeedback";
import { Badge, PageTitle, Skeleton } from "../components/ui";

interface OverviewProps {
  overview?: SystemOverview;
  settings?: AppSettings;
  history: MigrationRecord[];
  onNavigate: (view: ViewId) => void;
  notify: (type: "success" | "error", message: string) => void;
}

export function OverviewView({
  overview,
  settings,
  history,
  onNavigate,
  notify
}: OverviewProps) {
  const { t, ui, formatNumber, formatDate } = useI18n();
  const { feedback, openFromDoubleClick, classNameFor } = usePathOpenFeedback(notify);
  const systemDrive =
    overview?.drives.find((drive) => drive.root.toUpperCase() === "C:\\") ?? overview?.drives[0];
  const usedRatio = systemDrive?.totalBytes ? systemDrive.usedBytes / systemDrive.totalBytes : 0;
  const reclaimed = history
    .filter((record) => record.stage === "linked")
    .reduce((sum, record) => sum + record.totalBytes, 0);
  const latest = history.slice(0, 4);

  return (
    <div className="page overview-page">
      <PageTitle
        eyebrow="CONTROL CENTER"
        title={t("page.overviewTitle")}
        description={t("page.overviewDescription")}
        action={
          <button className="primary-button" type="button" onClick={() => onNavigate("search")}>
            <Search size={17} />
            {t("nav.search")}
          </button>
        }
      />

      <section className="hero-grid">
        <article className="drive-hero glass-card" aria-busy={!overview}>
          <div className="drive-ring-wrap">
            <div
              className="drive-ring"
              aria-hidden="true"
              style={{ "--used": `${Math.min(100, usedRatio * 100)}%` } as React.CSSProperties}
            >
              <div>
                <HardDrive size={22} />
                <strong>C:</strong>
                <small>{systemDrive?.fileSystem ?? ui("检测中", "Detecting")}</small>
              </div>
            </div>
          </div>
          <div className="drive-details">
            <div className="card-kicker">
              <span className="live-pulse" />
              {ui("系统盘实时状态", "Live system-drive status")}
            </div>
            {systemDrive ? (
              <>
                <h2>{ui(`${formatBytes(systemDrive.freeBytes)} 可用`, `${formatBytes(systemDrive.freeBytes)} available`)}</h2>
                <p>
                  {ui(`已使用 ${formatBytes(systemDrive.usedBytes)}，共 ${formatBytes(systemDrive.totalBytes)}`, `${formatBytes(systemDrive.usedBytes)} used of ${formatBytes(systemDrive.totalBytes)}`)}
                </p>
                <div
                  className="capacity-bar"
                  role="meter"
                  aria-label={ui("系统盘已用容量", "System drive used capacity")}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(Math.min(100, usedRatio * 100))}
                >
                  <span style={{ width: `${Math.min(100, usedRatio * 100)}%` }} />
                </div>
                <div className="capacity-labels">
                  <span>{ui(`已使用 ${Math.round(usedRatio * 100)}%`, `${Math.round(usedRatio * 100)}% used`)}</span>
                  <span>{ui("建议保留 15% 以上", "Keep at least 15% free")}</span>
                </div>
              </>
            ) : (
              <div className="loading-lines">
                <Skeleton />
                <Skeleton />
                <Skeleton />
              </div>
            )}
          </div>
          <div className="drive-ambient" />
        </article>

        <div className="metric-stack">
          <article className="metric-card glass-card">
            <div className="metric-icon mint">
              <Sparkles size={19} />
            </div>
            <div>
              <span>{ui("累计释放", "Space reclaimed")}</span>
              <strong>{formatBytes(reclaimed)}</strong>
              <small>{ui(`${history.filter((record) => record.stage === "linked").length} 个有效迁移`, `${formatNumber(history.filter((record) => record.stage === "linked").length)} active migrations`)}</small>
            </div>
          </article>
          <article className="metric-card glass-card">
            <div className="metric-icon blue">
              <Database size={19} />
            </div>
            <div>
              <span>{ui("索引条目", "Indexed entries")}</span>
              <strong>{formatNumber(overview?.indexer.entries ?? 0)}</strong>
              <small>{ui("查询在本机内存中完成", "Queries run in local memory")}</small>
            </div>
          </article>
          <article className="metric-card glass-card">
            <div className="metric-icon purple">
              <Bot size={19} />
            </div>
            <div>
              <span>{ui("分析引擎", "Analysis engine")}</span>
              <strong>{settings?.ai.enabled ? ui("本地 + AI", "Local + AI") : ui("本地规则", "Local rules")}</strong>
              <small>{settings?.ai.enabled ? settings.ai.model : ui("文件名不会离开设备", "File names stay on this device")}</small>
            </div>
          </article>
        </div>
      </section>

      <section className="drive-list-section">
        <div className="section-title compact">
          <div>
            <span>LOCAL DRIVES</span>
            <h2>{ui("本机磁盘", "Local drives")}</h2>
          </div>
          <small>{ui("选择任意磁盘搜索、分析；迁移时源盘与目标盘需不同", "Search or analyze any drive; migrations require different source and destination drives")}</small>
        </div>
        <div className="drive-strip">
          {overview?.drives.map((drive) => {
            const ratio = drive.totalBytes ? drive.usedBytes / drive.totalBytes : 0;
            return (
              <button className="drive-tile glass-card" type="button" onClick={() => onNavigate("search")} key={drive.root}>
                <div className="drive-tile-icon">
                  <HardDrive size={18} />
                </div>
                <div className="drive-tile-main">
                  <div>
                    <strong>{drive.root}</strong>
                    <span>{drive.fileSystem}</span>
                    <b>{ui(`${formatBytes(drive.freeBytes)} 可用`, `${formatBytes(drive.freeBytes)} available`)}</b>
                  </div>
                  <i>
                    <span style={{ width: `${Math.min(100, ratio * 100)}%` }} />
                  </i>
                  <small>
                    {formatBytes(drive.usedBytes)} / {formatBytes(drive.totalBytes)}
                  </small>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      <section className="section-block">
        <div className="section-title">
          <div>
            <span>QUICK START</span>
            <h2>{ui("从哪里开始？", "Where do you want to start?")}</h2>
          </div>
          <Badge tone="good">
            <ShieldCheck size={13} /> {ui("安全模式已启用", "Safe mode enabled")}
          </Badge>
        </div>
        <div className="action-grid">
          <button className="action-card glass-card" type="button" onClick={() => onNavigate("search")}>
            <div className="action-icon cyan">
              <FolderSearch size={22} />
            </div>
            <div>
              <h3>{ui("极速定位大目录", "Find large folders quickly")}</h3>
              <p>{ui("走 MFT/持久化索引，输入即得结果。", "Use the MFT and persistent index for instant results.")}</p>
            </div>
            <ArrowRight size={18} />
          </button>
          <button className="action-card glass-card" type="button" onClick={() => onNavigate("analyze")}>
            <div className="action-icon violet">
              <ScanSearch size={22} />
            </div>
            <div>
              <h3>{ui("识别目录归属", "Identify folder ownership")}</h3>
              <p>{ui("交叉分析应用、路径与文件特征。", "Correlate apps, paths, and file characteristics.")}</p>
            </div>
            <ArrowRight size={18} />
          </button>
          <button className="action-card glass-card" type="button" onClick={() => onNavigate("migrate")}>
            <div className="action-icon amber">
              <ArrowRightLeft size={22} />
            </div>
            <div>
              <h3>{ui("创建安全迁移", "Create a safe migration")}</h3>
              <p>{ui("复制、校验、切换，全程留下事务记录。", "Copy, verify, and switch with a complete transaction record.")}</p>
            </div>
            <ArrowRight size={18} />
          </button>
        </div>
      </section>

      <section className="dashboard-bottom-grid">
        <article className="glass-card recent-card">
          <div className="section-title compact">
            <div>
              <span>ACTIVITY</span>
              <h2>{ui("最近迁移", "Recent migrations")}</h2>
            </div>
            <button className="text-button" type="button" onClick={() => onNavigate("history")}>
              {ui("查看全部", "View all")} <ArrowRight size={14} />
            </button>
          </div>
          {latest.length === 0 ? (
            <div className="quiet-empty">
              <Clock3 size={22} />
              <div>
                <strong>{ui("还没有迁移记录", "No migrations yet")}</strong>
                <span>{ui("完成第一次安全迁移后会显示在这里。", "Your first completed migration will appear here.")}</span>
              </div>
            </div>
          ) : (
            <div className="activity-list">
              {latest.map((record) => (
                <div
                  className={`activity-row path-openable ${classNameFor(record.source)}`}
                  key={record.id}
                  onDoubleClick={(event) => openFromDoubleClick(event, record.source)}
                  title={ui("双击打开源目录", "Double-click to open the source folder")}
                >
                  <div className={`activity-icon ${record.stage}`}>
                    <ArrowRightLeft size={16} />
                  </div>
                  <div className="activity-main">
                    <strong>{record.source.split(/[\\/]/).at(-1)}</strong>
                    <span>{record.source}</span>
                  </div>
                  <div className="activity-meta">
                    <strong>{formatBytes(record.totalBytes)}</strong>
                    <span>{formatDate(record.updatedAt)}</span>
                  </div>
                  <PathOpenFeedback path={record.source} feedback={feedback} />
                </div>
              ))}
            </div>
          )}
        </article>

        <article className="glass-card principle-card">
          <div className="principle-orbit">
            <ShieldCheck size={30} />
            <span className="orbit one" />
            <span className="orbit two" />
          </div>
          <div>
            <span className="eyebrow">SAFETY FIRST</span>
            <h2>{ui("任何时候，都能解释发生了什么。", "Every operation remains explainable.")}</h2>
            <p>{ui("系统路径硬拦截、目标空间余量、逐项校验、崩溃恢复与显式回滚，组成完整保护链。", "Protected paths, free-space checks, item verification, crash recovery, and explicit rollback form one safety chain.")}</p>
            <div className="principle-tags">
              <span>
                <Zap size={13} /> {ui("原子切换", "Atomic switch")}
              </span>
              <span>
                <ShieldCheck size={13} /> {ui("可恢复", "Recoverable")}
              </span>
            </div>
          </div>
        </article>
      </section>
    </div>
  );
}
