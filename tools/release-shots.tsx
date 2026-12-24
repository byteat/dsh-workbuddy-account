// @vitest-environment jsdom
/**
 * Reproducible 1.0.1 marketplace screenshots from the REAL React components and
 * WORKBUDDY_CARD_CSS. Run with:
 *
 *   ELECTRON_RUN_AS_NODE=1 "$DSH_NODE_EXECUTABLE" ./node_modules/vitest/vitest.mjs run tools/release-shots.tsx
 *   bash tools/release-shots.sh
 *
 * All example accounts are placeholders (账号A / 账号B / 账号C); no real
 * account, nickname, phone, email or host path is written into the HTML.
 */
import { describe, it, vi } from 'vitest'
import { mkdirSync, writeFileSync } from 'node:fs'
import { zh } from '../src/client/locales.ts'
import { WORKBUDDY_CARD_CSS, WORKBUDDY_COMPOSER_CSS } from '../src/client/styles.ts'

const OUT = '/tmp/wb-release-shots'

const LIGHT_TOKENS = `
:root{color-scheme:light;
  --dsw-alias-label-primary:#1f2329;
  --dsw-alias-label-secondary:#5f6570;
  --dsw-alias-label-tertiary:#8a9099;
  --dsw-alias-label-dimmed:#9aa0a8;
  --dsw-alias-border-l1:rgba(0,0,0,.08);
  --dsw-alias-border-l2:rgba(0,0,0,.13);
  --dsw-alias-bg-base:#ffffff;
  --dsw-alias-bg-layer-1:#f7f8fa;
  --dsw-alias-bg-layer-2:#f5f6f8;
  --dsw-alias-bg-layer-3:#eef0f4;
  --dsw-alias-bg-secondary:#f7f8fa;
  --dsw-specific-menu:#ffffff;
  --dsw-radius-lg:14px;
  --dsw-alias-bg-mask-1:rgba(0,0,0,.35);
  --dsw-alias-brand-primary:#2F7CF6;
  --dsw-alias-interactive-bg-hover:rgba(0,0,0,.04);
  --dsw-alias-state-success-primary:#12A150;
  --dsw-alias-state-warn-primary:#D97706;
  --dsw-alias-state-error-primary:#E5484D;
  --dsw-alias-elevation-prominent:0 8px 24px rgba(0,0,0,.10);
}
*{box-sizing:border-box}
html,body{margin:0;background:#ffffff;color:#1f2329;font-family:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",system-ui,sans-serif;-webkit-font-smoothing:antialiased}
.shot{padding:20px;width:100%;margin:0 auto}
.shot-narrow{max-width:560px}
.shot-medium{max-width:980px}
.shot-wide{max-width:1080px}
`

function translate(key: string, params?: Record<string, unknown>): string {
  const raw = (zh as Record<string, string>)[key] ?? key
  return params === undefined ? raw : raw.replace(/\{(\w+)\}/g, (_m, name: string) => String(params[name] ?? ''))
}
const t = translate as never

// GlobalCheckinPanel's own zh namespace (only the keys used by 通用设置 and
// the summary cards), so the real `ct` translator renders Chinese labels.
const CHECKIN_ZH: Record<string, string> = {
  'settings.hour': '自动签到时间',
  'settings.hourHint': '每天在这个时间前后 30 分钟内随机选一个时刻签到。电脑没开机时，下次启动会自动补签。',
  'settings.retry': '重试间隔',
  'settings.retryHint': '有账号失败时，隔多久重试一次；全部成功后当天不再运行。',
  'settings.minutes': '{n} 分钟',
  'settings.scope': '账号范围',
  'settings.scopeValue': '{count} 个插件 OAuth 账号',
  'settings.scopeHint': '仅插件 OAuth 登录账号参与；桌面/导入凭据只读。',
  'settings.pluginOnly': '仅插件态',
  'settings.pluginOnlyHint': '与上游写权限门禁一致，只有插件 OAuth 登录态能执行写操作。',
  'summary.totalCreditsUnknown': '暂无可用积分读数',
  'row.meta': '可用 {total} · 连签 {streak} 天 · 累计 {cumulative} 天',
  'row.checkin': '签到',
  'row.checked': '已签到',
  'row.checking': '签到中…',
  'accounts.title': '账号',
  'accounts.count': '{count} 个',
  'accounts.source': '来自插件凭据库',
  'history.title': '签到记录',
  'history.empty': '尚无签到记录',
  'history.line': '新签 {claimed} 个 · 已签 {already} 个 · 失败 {failed} 个 · +{gained} 积分',
}
function checkinTranslate(key: string, params?: Record<string, unknown>): string {
  return translate(CHECKIN_ZH[key] ?? key, params)
}
const checkinT = checkinTranslate as never

function scopeOf(initial: Record<string, unknown>) {
  const settings = { ...initial }
  return {
    getSnapshot: () => ({ status: 'ready', value: settings, writable: true }),
    subscribe: () => () => {},
    set: async (field: string, next: unknown) => { settings[field] = next; return true },
  }
}

function usageDocument() {
  const now = Date.now()
  const models = [
    { id: 'deepseek-v4.1-flash', name: 'DeepSeek-V4.1-Flash', creditMultiplier: 0, contextWindow: 1_000_000, maxTokens: 128_000 },
    { id: 'glm-5.3', name: 'GLM-5.3', creditMultiplier: 0.79, contextWindow: 1_000_000, maxTokens: 48_000 },
    { id: 'kimi-k3', name: 'Kimi-K3', creditMultiplier: 1.2, contextWindow: 1_000_000, maxTokens: 64_000 },
  ]
  const accounts = [
    {
      accountId: 'acc-a', accountName: '账号A', current: true, member: true,
      credits: 1522, checkedInToday: true,
      probe: { outcome: 'ok', atMs: now - 3 * 3_600_000, source: 'test-batch', modelId: 'deepseek-v4.1-flash' },
    },
    {
      accountId: 'acc-b', accountName: '账号B', current: false, member: true,
      credits: 2135, checkedInToday: true,
      probe: { outcome: 'ok', atMs: now - 3 * 3_600_000, source: 'test-batch', modelId: 'deepseek-v4.1-flash' },
    },
    {
      accountId: 'acc-c', accountName: '账号C', current: false, member: false,
      credits: 884, checkedInToday: false,
    },
  ]
  return {
    status: 'signed-in',
    accountId: 'acc-a', accountName: '账号A', region: 'cn', domain: 'www.codebuddy.cn',
    tokenExpiresAtMs: now + 86_400_000, selectionExplicit: true, enabled: true,
    accounts: accounts.map(a => ({ accountId: a.accountId, accountName: a.accountName })),
    models, enabledModelIds: models.map(m => m.id), imageModelIds: [], contextBudgets: {},
    credits: { total: 4_541, expiringSoon: 0, packages: [] },
    pool: {
      enabled: true, checkinSupported: true, targetModelId: 'deepseek-v4.1-flash',
      targetModelSource: 'preferred', probeInputTokens: 0,
      memberAccountIds: ['acc-a', 'acc-b'], effectiveMemberAccountIds: ['acc-a', 'acc-b'],
      orderAccountIds: ['acc-a', 'acc-b'], accounts,
    },
  }
}

function checkinState(region: 'cn' | 'global', checkedIn: number, total: number, credits: number) {
  return {
    region,
    plugin: 'dsh-workbuddy-account',
    summary: {
      total, checkedIn, pending: total - checkedIn, failed: 0,
      todayCredits: credits, availableCredits: credits * 8, availableCreditsKnown: total,
    },
    settings: { autoCheckin: true, checkinHour: 9, retryMinutes: 30 },
    scheduler: { nextRunAtMs: Date.now() + 7_200_000 },
    accounts: [], history: [], serverNowMs: Date.now(),
    source: { exists: true, readErrors: 0 },
  }
}

function html(body: string, extraCss = ''): string {
  return `<!doctype html><html lang="zh"><head><meta charset="utf-8"><style>${LIGHT_TOKENS}\n${WORKBUDDY_CARD_CSS.replace(/<\/style/gi, '<\\/style')}\n${extraCss}</style></head><body>${body}</body></html>`
}

function write(name: string, content: string): void {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(`${OUT}/${name}.html`, content, 'utf8')
}

describe('release screenshots', () => {
  it('writes 4 HTML snapshots from real 1.0.1 components', async () => {
    const { mount } = await import('../tests/pool-render-helpers.tsx')
    const { UnifiedSettingsPanel } = await import('../src/client/UnifiedSettingsPanel.tsx')
    const { WorkBuddyCard } = await import('../src/client/WorkBuddyCard.tsx')
    const { ComposerCredits } = await import('../src/client/ComposerCredits.tsx')
    const { act } = await import('react')

    const settings = {
      regions: {
        cn: { enabled: true, pool: { enabled: true, targetModelId: 'deepseek-v4.1-flash', memberAccountIds: ['acc-a', 'acc-b'], orderAccountIds: ['acc-a', 'acc-b'], probeInputTokens: 0 } },
        global: { enabled: true, pool: { enabled: true, memberAccountIds: [], orderAccountIds: [] } },
      },
      accounts: { cn: 'acc-a' },
      cliBridge: { enabled: false },
      sidebarPanel: true,
    }
    const scope = scopeOf(settings)

    // UnifiedSettingsPanel reads response.text(); the shared test helper only
    // implements json(), so provide a full Response double here.
    const answer = (url: string): unknown => {
      const target = String(url)
      if (target.includes('global-checkin/state')) {
        return target.includes('region=cn') ? checkinState('cn', 1, 2, 100) : checkinState('global', 1, 1, 25)
      }
      if (target.includes('/account-credits')) {
        return { accounts: [
          { accountId: 'acc-a', accountName: '账号A', credits: 1524 },
          { accountId: 'acc-b', accountName: '账号B', credits: 2135 },
          { accountId: 'acc-c', accountName: '账号C', credits: 884 },
        ] }
      }
      return usageDocument()
    }
    vi.stubGlobal('fetch', vi.fn(async (url: any) => {
      const text = JSON.stringify(answer(String(url)))
      return {
        ok: true, status: 200,
        headers: { get: (name: string) => name.toLowerCase() === 'content-type' ? 'application/json' : null },
        text: async () => text,
        json: async () => JSON.parse(text),
        body: new ReadableStream<Uint8Array>({
          start(controller) { controller.enqueue(new TextEncoder().encode(text)); controller.close() },
        }),
      }
    }))

    // 1. usage-card: full 1.0.1 unified settings surface (header, switch + 6
    // buttons, 4 summary cards, 通用设置, OAuth guide).
    const unified = await mount(UnifiedSettingsPanel as never, {
      t, checkinT, settingsScope: scope, surface: 'settings',
    })
    await unified.settle()
    write('usage-card', html(`<div class="shot shot-wide">${unified.container.innerHTML}</div>`))
    await unified.unmount()

    // 2. account-pool: real accounts panel with hoisted settings/batch buttons.
    const pool = await mount(WorkBuddyCard as never, {
      t, settingsScope: scope, surface: 'settings', generalSettingsHoisted: true,
    })
    await pool.settle()
    write('account-pool', html(`<div class="shot shot-medium">${pool.container.innerHTML}</div>`))

    // 3. model-picker: click the real 模型 sub-tab on the same mount.
    const modelsTab = Array.from(pool.container.querySelectorAll<HTMLButtonElement>('.dsm-workbuddy-panel-tab'))
      .find(btn => btn.textContent?.includes('模型'))
    if (modelsTab !== undefined) await pool.click(modelsTab)
    await pool.settle()
    write('model-picker', html(`<div class="shot shot-medium">${pool.container.innerHTML}</div>`))
    await pool.unmount()

    // 4. composer-credits: real readout + anchored table panel (portal).
    const composer = await mount(ComposerCredits as never, {
      t, provider: 'workbuddy', region: 'cn', settingsScope: scope,
    })
    await composer.settle()
    const trigger = composer.container.querySelector<HTMLButtonElement>('.dsm-workbuddy-composer-credits-trigger')
    if (trigger !== undefined) await composer.click(trigger)
    await composer.settle()
    // The portal panel is appended to document.body; place it inline for capture.
    const panel = document.body.querySelector('.dsm-workbuddy-composer-panel')
    const panelHtml = panel === null ? '' : (() => {
      const clone = panel.cloneNode(true) as HTMLElement
      clone.style.position = 'static'
      clone.style.visibility = 'visible'
      clone.style.left = 'auto'
      clone.style.top = 'auto'
      clone.style.width = '450px'
      return clone.outerHTML
    })()
    write('composer-credits', html(`<div class="shot shot-narrow">${composer.container.innerHTML}${panelHtml}</div>`,
      `${WORKBUDDY_COMPOSER_CSS}\n.dsm-workbuddy-composer-credits{display:inline-flex;align-items:center;gap:8px}.dsm-workbuddy-composer-panel{margin-top:12px}`))
    await composer.unmount()
    void act
  })
})
