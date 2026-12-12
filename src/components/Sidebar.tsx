import React from 'react';
import {
  UserRound,
  SlidersHorizontal,
  BriefcaseBusiness,
  Eye,
  FolderKanban,
  Compass,
  PanelLeftClose,
  PanelLeftOpen,
  Sun,
  Moon,
  X,
  LogOut,
} from 'lucide-react';
import { ScreenId } from '../types/eddie';
import { EddieMark } from './EddieMark';

interface SidebarProps {
  activeScreen: ScreenId;
  onSelectScreen: (screen: ScreenId) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  applicationsReadyCount: number;
  applicationsTotalCount: number;
  secondLookCount: number;
  userName: string;
  userRole: string;
  userAvatar: string;
  onSignOut: () => void;
}

interface NavItem {
  id: ScreenId;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  count?: number;
  subCountLabel?: string;
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeScreen,
  onSelectScreen,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  darkMode,
  onToggleDarkMode,
  applicationsReadyCount,
  applicationsTotalCount,
  secondLookCount,
  userName,
  userRole,
  userAvatar,
  onSignOut,
}) => {
  const navItems: NavItem[] = [
    {
      id: 'master-profile',
      label: 'Master Profile',
      icon: UserRound,
    },
    {
      id: 'work-preferences',
      label: 'Work Preferences',
      icon: SlidersHorizontal,
    },
    {
      id: 'applications',
      label: 'Applications',
      icon: BriefcaseBusiness,
      count: applicationsTotalCount,
      subCountLabel:
        applicationsReadyCount > 0 ? `${applicationsReadyCount} to review` : undefined,
    },
    {
      id: 'second-look',
      label: 'Second Look',
      icon: Eye,
      count: secondLookCount,
    },
  ];

  const comingSoonItems = [
    { label: 'Portfolio', icon: FolderKanban },
    { label: 'Digital Journey', icon: Compass },
  ];

  const handleNavClick = (id: ScreenId) => {
    onSelectScreen(id);
    onCloseMobile();
  };

  const renderSidebarContent = (isMobileDrawer: boolean) => {
    const isCompact = !isMobileDrawer && collapsed;

    return (
      <div className="flex h-full flex-col justify-between bg-[#F3F1EA] dark:bg-[#141C1C] border-r border-[#E4E0D5] dark:border-[#243030] select-none">
        <div>
          {/* Brand Row */}
          <div
            className={`flex items-center ${
              isCompact ? 'justify-center px-2' : 'justify-between px-4'
            } h-16 border-b border-[#E4E0D5] dark:border-[#243030]`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <EddieMark className="w-8 h-8 shrink-0" />
              {!isCompact && (
                <span className="font-display text-lg font-semibold tracking-tight text-[#1C2424] dark:text-[#EDF2F2] whitespace-nowrap">
                  Eddie
                </span>
              )}
            </div>

            {isMobileDrawer ? (
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation"
                className="p-2 rounded-lg text-[#5A6767] hover:text-[#1C2424] dark:text-[#94A3A3] dark:hover:text-[#EDF2F2] hover:bg-[#E7E3D8] dark:hover:bg-[#1E2929] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            ) : (
              !isCompact && (
                <button
                  type="button"
                  onClick={onToggleCollapse}
                  aria-label="Collapse sidebar"
                  title="Collapse sidebar"
                  className="p-1.5 rounded-lg text-[#5A6767] hover:text-[#1C2424] dark:text-[#94A3A3] dark:hover:text-[#EDF2F2] hover:bg-[#E7E3D8] dark:hover:bg-[#1E2929] transition-colors"
                >
                  <PanelLeftClose className="w-4 h-4" />
                </button>
              )
            )}
          </div>

          {/* Expand button when collapsed on desktop */}
          {isCompact && (
            <div className="flex justify-center pt-3">
              <button
                type="button"
                onClick={onToggleCollapse}
                aria-label="Expand sidebar"
                title="Expand sidebar"
                className="p-2 rounded-lg text-[#5A6767] hover:text-[#1C2424] dark:text-[#94A3A3] dark:hover:text-[#EDF2F2] hover:bg-[#E7E3D8] dark:hover:bg-[#1E2929] transition-colors"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Primary Navigation */}
          <nav aria-label="Primary" className="px-2.5 pt-4 space-y-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeScreen === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  title={isCompact ? item.label : undefined}
                  className={`group relative w-full flex items-center ${
                    isCompact ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-xl text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? 'bg-[#FAF9F5] dark:bg-[#1D2828] text-[#0F5C5B] dark:text-[#4AD2C5] shadow-[0_1px_2px_rgba(0,0,0,0.04)] border border-[#E4E0D5] dark:border-[#2C3B3B]'
                      : 'text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EAE7DD] dark:hover:bg-[#1A2424] hover:text-[#1C2424] dark:hover:text-[#EDF2F2] border border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon
                      className={`w-[18px] h-[18px] shrink-0 ${
                        isActive
                          ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
                          : 'text-[#6A7878] dark:text-[#889797] group-hover:text-[#1C2424] dark:group-hover:text-[#EDF2F2]'
                      }`}
                    />
                    {!isCompact && (
                      <span className="truncate whitespace-nowrap">{item.label}</span>
                    )}
                  </div>

                  {!isCompact && typeof item.count === 'number' && (
                    <span
                      className={`tabular-nums text-xs font-mono ${
                        isActive
                          ? 'text-[#0F5C5B] dark:text-[#4AD2C5]'
                          : 'text-[#6E7C7C] dark:text-[#869494]'
                      }`}
                    >
                      {item.count}
                    </span>
                  )}

                  {isCompact && typeof item.count === 'number' && item.count > 0 && (
                    <span className="sr-only">{item.count}</span>
                  )}
                </button>
              );
            })}
          </nav>

          {/* Divider */}
          <div className="my-4 mx-3 border-t border-[#E4E0D5] dark:border-[#243030]" />

          {/* Coming Soon Nav Items */}
          <div className="px-2.5 space-y-1">
            {!isCompact && (
              <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-[#7D8A8A] dark:text-[#6D7D7D]">
                Later versions
              </p>
            )}
            {comingSoonItems.map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.label}
                  aria-disabled="true"
                  title={isCompact ? `${item.label} (coming soon)` : undefined}
                  className={`w-full flex items-center ${
                    isCompact ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2.5'
                  } rounded-xl text-sm text-[#8F9B9B] dark:text-[#5F6F6F] cursor-not-allowed opacity-75`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <Icon className="w-[18px] h-[18px] shrink-0" />
                    {!isCompact && (
                      <span className="truncate whitespace-nowrap">{item.label}</span>
                    )}
                  </div>
                  {!isCompact && (
                    <span className="text-[11px] whitespace-nowrap shrink-0 text-[#8F9B9B] dark:text-[#5F6F6F]">
                      Coming soon
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Footer: Theme Toggle + User Profile */}
        <div className="p-2.5 border-t border-[#E4E0D5] dark:border-[#243030] space-y-2">
          <button
            type="button"
            onClick={onToggleDarkMode}
            title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
            className={`w-full flex items-center ${
              isCompact ? 'justify-center px-2 py-2' : 'justify-between px-3 py-2'
            } rounded-xl text-xs font-medium text-[#4B5858] dark:text-[#A3B1B1] hover:bg-[#EAE7DD] dark:hover:bg-[#1A2424] transition-colors`}
          >
            <div className="flex items-center gap-2.5">
              {darkMode ? (
                <Sun className="w-4 h-4 text-[#E3944E] shrink-0" />
              ) : (
                <Moon className="w-4 h-4 text-[#0F5C5B] shrink-0" />
              )}
              {!isCompact && (
                <span className="whitespace-nowrap">
                  {darkMode ? 'Light mode' : 'Dark mode'}
                </span>
              )}
            </div>
            {!isCompact && (
              <span className="text-[11px] text-[#7D8A8A] dark:text-[#6D7D7D]">
                {darkMode ? 'Dark' : 'Cream'}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title={isCompact ? 'Sign out' : undefined}
            className={`w-full flex items-center ${
              isCompact ? 'justify-center px-2 py-2' : 'gap-2.5 px-3 py-2'
            } rounded-xl text-xs font-medium text-[#687575] dark:text-[#A3B1B1] hover:bg-[#EAE7DD] dark:hover:bg-[#1A2424] transition-colors`}
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!isCompact && <span>Sign out</span>}
          </button>

          <button
            type="button"
            onClick={() => handleNavClick('master-profile')}
            title={isCompact ? `${userName} — ${userRole}` : undefined}
            className={`w-full flex items-center ${
              isCompact ? 'justify-center p-1.5' : 'gap-2.5 px-2.5 py-2'
            } rounded-xl hover:bg-[#EAE7DD] dark:hover:bg-[#1A2424] transition-colors text-left`}
          >
            <div className="w-8 h-8 rounded-full overflow-hidden shrink-0 bg-[#D9E5E4] dark:bg-[#233333] border border-[#D4CFC2] dark:border-[#2E3D3D] flex items-center justify-center">
              {userAvatar ? (
                <img
                  src={userAvatar}
                  alt={userName}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              ) : (
                <span aria-hidden="true" className="text-xs font-semibold text-[#0F5C5B] dark:text-[#4AD2C5]">
                  {userName
                    .split(/\s+/)
                    .filter(Boolean)
                    .slice(0, 2)
                    .map((part) => part[0])
                    .join('')
                    .toUpperCase()}
                </span>
              )}
            </div>
            {!isCompact && (
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[#1C2424] dark:text-[#EDF2F2] truncate">
                  {userName}
                </p>
                <p className="text-[11px] text-[#667474] dark:text-[#8E9E9E] truncate">
                  {userRole}
                </p>
              </div>
            )}
          </button>
        </div>
      </div>
    );
  };

  return (
    <>
      {/* Desktop collapsible sidebar */}
      <aside
        className={`hidden md:block shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[72px]' : 'w-[244px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{renderSidebarContent(false)}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex">
          <div
            className="fixed inset-0 bg-black/40 backdrop-blur-[1px]"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-[264px] max-w-[82vw] h-full">
            {renderSidebarContent(true)}
          </aside>
        </div>
      )}
    </>
  );
};
