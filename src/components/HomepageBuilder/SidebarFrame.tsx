import { useState, type ReactNode } from 'react';
import type { IconType } from 'react-icons';
import { FiTrash2 } from 'react-icons/fi';
import RestoreThemeDialog from './RestoreThemeDialog';

interface SidebarFrameProps<T extends string> {
  activeTab:T;
  tabs:readonly T[];
  meta:Record<T,{label:string;hint:string;Icon:IconType}>;
  onTabChange:(tab:T)=>void;
  themeHubMode?:boolean;
  showHeading?:boolean;
  onRestoreOriginal?:()=>void;
  restoreOriginalMessage?:string;
  children:ReactNode;
}

export default function SidebarFrame<T extends string>({
  activeTab,tabs,meta,onTabChange,themeHubMode=false,showHeading=true,
  onRestoreOriginal,restoreOriginalMessage='',children
}: SidebarFrameProps<T>){
  const [restoreDialogOpen, setRestoreDialogOpen] = useState(false);
  const activeMeta = meta[activeTab];
  const ActiveTabIcon = activeMeta.Icon;

  return (
    <aside className={`builder-sidebar builder-sidebar--rail${themeHubMode ? ' builder-sidebar--theme-hub' : ''}`}>
      <nav className="builder-sidebar-rail" aria-label="Editor panels">
        <div className="builder-sidebar-rail__tabs">
          {tabs.map((id) => {
            const { label, hint, Icon } = meta[id];
            return (
              <button
                key={id}
                type="button"
                className={`builder-sidebar-tab builder-sidebar-tab--rail${activeTab === id ? ' active' : ''}`}
                onClick={() => onTabChange(id)}
                aria-label={`${label}. ${hint}`}
                aria-current={activeTab === id ? 'page' : undefined}
              >
                <Icon className="builder-sidebar-tab__icon" aria-hidden />
                <span className="builder-sidebar-tab__label">{label}</span>
                <span className="builder-sidebar-tab__tooltip" role="tooltip">
                  <span className="builder-sidebar-tab__tooltip-title">{label}</span>
                  <span className="builder-sidebar-tab__tooltip-hint">{hint}</span>
                </span>
              </button>
            );
          })}
        </div>

        {onRestoreOriginal ? (
          <button
            type="button"
            className="builder-sidebar-rail-restore"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setRestoreDialogOpen(true);
            }}
            aria-label="Remove theme and restore original layout"
            title="Remove theme · restore original"
          >
            <FiTrash2 className="builder-sidebar-rail-restore__icon" aria-hidden />
          </button>
        ) : null}
      </nav>

      <RestoreThemeDialog
        open={restoreDialogOpen}
        message={restoreOriginalMessage}
        onCancel={() => setRestoreDialogOpen(false)}
        onConfirm={() => {
          setRestoreDialogOpen(false);
          onRestoreOriginal?.();
        }}
      />

      <div className={`builder-sidebar-main${themeHubMode ? ' builder-sidebar-main--collapsed' : ''}`}>
        {showHeading ? (
          <div className="builder-sidebar-main__head">
            <ActiveTabIcon className="builder-sidebar-main__head-icon" aria-hidden />
            <span className="builder-sidebar-main__head-title">{activeMeta.label}</span>
          </div>
        ) : null}

      <div className="builder-sidebar-body">
        {children}
      </div>
      </div>
    </aside>
  );
}

