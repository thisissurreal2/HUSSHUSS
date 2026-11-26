import type { ReactNode } from 'react'

type PrimaryTab = 'overview' | 'rotation' | 'isotefle' | 'history' | 'progress' | 'body'
export type Tab = PrimaryTab | 'extras' | 'calisthenics'
type NavigationIcon = 'grid' | 'activity' | 'target' | 'clock' | 'trend' | 'body'

const navigation: { id: PrimaryTab; label: string; icon: NavigationIcon }[] = [
  { id: 'overview', label: 'Today', icon: 'grid' },
  { id: 'rotation', label: 'Train', icon: 'activity' },
  { id: 'isotefle', label: 'IsoTeFle', icon: 'target' },
  { id: 'history', label: 'History', icon: 'clock' },
  { id: 'progress', label: 'Progress', icon: 'trend' },
  { id: 'body', label: 'Measurements', icon: 'body' },
]

export function AppNavigation({ activeTab, mobile = false, onNavigate, renderIcon }: {
  activeTab: Tab
  mobile?: boolean
  onNavigate: (tab: PrimaryTab) => void
  renderIcon: (name: NavigationIcon, size: number) => ReactNode
}) {
  const parentTab = activeTab === 'extras' || activeTab === 'calisthenics' ? 'rotation' : activeTab
  return (
    <nav className={mobile ? 'mobile-nav' : 'side-nav'} aria-label="Main navigation">
      {navigation.map(item => {
        const selected = parentTab === item.id
        return (
          <button
            type="button"
            className={`${mobile ? 'mobile-nav-link' : 'nav-link'} ${selected ? 'selected' : ''}`}
            key={item.id}
            onClick={() => onNavigate(item.id)}
            aria-current={selected ? activeTab === item.id ? 'page' : 'location' : undefined}
            aria-label={item.id === 'body' && mobile ? 'Body measurements' : item.label}
          >
            {renderIcon(item.icon, mobile ? 20 : 19)}
            <span>{mobile && item.id === 'body' ? 'Body' : item.label}</span>
          </button>
        )
      })}
    </nav>
  )
}
