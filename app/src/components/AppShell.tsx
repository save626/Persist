import { useEffect } from 'react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { calculateProfileCompleteness } from '../data/profile'
import { useMockData } from '../context/mock-data-context'
import { useUI } from '../context/ui-context'
import { useRuntimeMode } from '../context/runtime-mode-context'
import { BrandMark } from './BrandMark'
import { Icon, IconSprite, type IconName } from './Icon'
import { QuickRecordSheet } from './QuickRecordSheet'
import { SiteInfoFooter } from './SiteInfoFooter'
import { cn } from '../lib/cn'

const NAV_ITEMS: Array<{ to: string; label: string; icon: IconName; title: string }> = [
  { to: '/', label: '今日', icon: 'today', title: '今日' },
  { to: '/fitness', label: '健身', icon: 'fitness', title: '健身' },
  { to: '/diet', label: '饮食', icon: 'food', title: '饮食' },
  { to: '/study', label: '学习', icon: 'study', title: '学习' },
  { to: '/reports', label: 'AI 报告', icon: 'spark', title: 'AI 报告' },
]

const EXTRA_TITLES: Record<string, string> = {
  '/profile': '个人档案',
  '/plans': '长期计划',
  '/reports': 'AI 报告',
  '/settings': '设置',
}

const ROUTE_DESCRIPTIONS: Record<string, string> = {
  '/': '查看 Persist 今日目标、安排、健身、饮食、饮水与学习记录。',
  '/fitness': '记录 Persist 训练动作、完成组数、力量容量与本周运动节奏。',
  '/diet': '记录 Persist 餐次、营养、蛋白质与每日饮水进度。',
  '/study': '记录 Persist 英语与高数学习时长、任务和本周投入。',
  '/plans': '管理 Persist 长期计划、目标与阶段进度。',
  '/profile': '管理 Persist 个人档案、训练偏好与数据授权范围。',
  '/reports': '基于 Persist 记录查看复盘、趋势与 AI 分析。',
  '/settings': '管理 Persist 提醒、数据授权、备份、导入导出与同步设置。',
}

export function AppShell() {
  const location = useLocation()
  const { openQuickRecord, toast } = useUI()
  const runtime = useRuntimeMode()
  const { profile, aiConsent } = useMockData()
  const completeness = calculateProfileCompleteness({ ...profile, aiConsent })
  const isPublicWeb = import.meta.env.MODE !== 'mobile'

  useEffect(() => {
    const current = NAV_ITEMS.find((item) => item.to === location.pathname)?.title
    document.title = `${current ?? EXTRA_TITLES[location.pathname] ?? 'Persist'} · Persist`
    const description = document.querySelector('meta[name="description"]')
    description?.setAttribute(
      'content',
      ROUTE_DESCRIPTIONS[location.pathname] ?? 'Persist - 长期主义记录',
    )
    let canonical = document.querySelector<HTMLLinkElement>('link[rel="canonical"]')
    if (!canonical) {
      canonical = document.createElement('link')
      canonical.rel = 'canonical'
      document.head.appendChild(canonical)
    }
    canonical.href = `https://www.wpersist.top/app${location.pathname === '/' ? '/' : location.pathname}`
  }, [location.pathname])

  return (
    <div className="shell">
      <IconSprite />

      <aside className="sidebar" aria-label="主导航">
        <Link className="brand" to="/">
          <BrandMark />
          <span className="brand-copy">
            <strong>Persist</strong>
            <span>长期主义记录</span>
          </span>
        </Link>

        {isPublicWeb && (
          <a className="back-home" href="/home.html">
            <Icon name="back" />
            <span>返回首页</span>
          </a>
        )}

        <nav className="side-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              className={({ isActive }) => cn('nav', isActive && 'active')}
              end={item.to === '/'}
              key={item.to}
              to={item.to}
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="side-space" />
        <div className="privacy">
          <Icon name="lock" className="icon-sm" />
          <span>本地优先。你的记录和档案只属于你。</span>
        </div>
        <div className="profile">
          <Link className="avatar" to="/profile" aria-label="打开个人档案">
            我
          </Link>
          <div className="profile-copy">
            <strong>个人档案</strong>
            <span>资料完整度 {completeness}%</span>
          </div>
          <Link className="icon-btn" to="/settings" aria-label="打开设置">
            <Icon name="settings" className="icon-sm" />
          </Link>
        </div>
      </aside>

      <div className="mobile-bar">
        <Link className="mobile-brand" to="/">
          <BrandMark />
          <strong>Persist</strong>
        </Link>
        <div className="mobile-bar-actions">
          {isPublicWeb && (
            <a className="mobile-home-link" href="/home.html" aria-label="返回产品介绍首页">
              <Icon name="back" className="icon-sm" />
              <span>首页</span>
            </a>
          )}
          <Link className="icon-btn" to="/settings" aria-label="打开设置">
            <Icon name="settings" className="icon-sm" />
          </Link>
          <Link className="icon-btn" to="/profile" aria-label="打开个人档案">
            <span className="avatar">我</span>
          </Link>
        </div>
      </div>

      <main className="main">
        <div className="page">
          <Outlet />
        </div>
        {isPublicWeb && <SiteInfoFooter />}
      </main>

      <nav className="bottom-nav" aria-label="移动端主导航">
        {NAV_ITEMS.map((item) => (
          <NavLink
            className={({ isActive }) => cn('bottom-link', isActive && 'active')}
            end={item.to === '/'}
            key={item.to}
            to={item.to}
          >
            <Icon name={item.icon} />
            <span>{item.label}</span>
          </NavLink>
        ))}
      </nav>

      <button
        className="fab"
        type="button"
        aria-label={runtime.readOnly ? '演示模式只读，不能快速记录' : '快速记录'}
        disabled={runtime.readOnly}
        onClick={openQuickRecord}
      >
        <Icon name="plus" />
      </button>

      <QuickRecordSheet />
      <div className={cn('toast', toast && 'show')} role="status" aria-live="polite">
        {toast?.message ?? ''}
      </div>
    </div>
  )
}
