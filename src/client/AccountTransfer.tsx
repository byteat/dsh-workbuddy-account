/**
 * The card's account-transfer section: batch export / import of EVERY account
 * and setting across both regions, in an extension of the sibling transfer
 * file format.
 *
 * A full export is `{"accounts": [...], "settings": {...}}`: each account
 * record carries `region` and the existing snake_case credential fields, so
 * sibling tools can still read it; `settings` holds shared Host keys,
 * per-region slots, account selections, both check-in engines' sanitized state
 * and (opt-in) the device salt. Files from older builds and sibling tools
 * (bare arrays or `{"accounts": [...]}`) remain importable and leave settings
 * untouched.
 *
 * Export uses `<a download>` Blob: the card runs inside the Settings iframe
 * with no host save dialog, and the file stays on this machine. Import preview
 * carries only desensitized fields and `hasToken`; token plaintext never
 * reaches the browser on import.
 *
 * @module dsh-workbuddy-account/client/AccountTransfer
 */

import { resolveRequestUrl } from './request-url.ts'
import { createElement as h, useEffect, useRef, useState } from 'react'
import type { ReactElement } from 'react'
import { WORKBUDDY_TRANSFER_PATH, withWorkBuddyRouteAction } from '../status-paths.ts'
import type { WorkBuddyWebRegion, WorkBuddyTransferPreview } from '../status-paths.ts'
import type { Translate } from './searched-paths.ts'
import { BusyOverlay } from './BusyOverlay.tsx'
import { settlesWithin } from './OAuthSignIn.tsx'
import { HoverCard, InfoButton } from './HoverCard.tsx'

/** Props: the region tab, the card's copy, and the accounts the Host knows. */
export interface AccountTransferProps {
  t: Translate
  region: WorkBuddyWebRegion
  /** The region's accounts (id + name), token-free, from the usage snapshot. */
  accounts: readonly { id: string, accountName: string }[]
  /** All accounts across BOTH regions, token-free; enables full export. */
  allAccounts?: readonly { id: string, accountName: string, region: 'cn' | 'global' }[]
  /** Setting categories present on this machine, shown in the export dialog. */
  settingsCategories?: readonly string[]
  /**
   * Called after an import actually added something, so the CARD can re-read
   * its snapshot (and the unified settings page can re-read the engine state).
   */
  onChanged?: () => void | Promise<unknown>
}

const REFRESH_SETTLE_TIMEOUT_MS = 5_000

type Phase =
  | { kind: 'idle' }
  | { kind: 'exporting' }
  | { kind: 'importing' }
  | { kind: 'refreshing', message: string }
  | { kind: 'done', message: string }
  | { kind: 'error', message: string }

const SETTING_CATEGORY_LABELS: Record<string, string> = {
  shared: 'row.transferSettingsShared',
  regions: 'row.transferSettingsRegions',
  accounts: 'row.transferSettingsAccounts',
  checkin: 'row.transferSettingsCheckin',
  deviceSalt: 'row.transferSettingsDeviceSalt',
}

/** Build the default export file name: workbuddy-backup-YYYY-MM-DD.json. */
function exportFileName(): string {
  const pad = (value: number): string => String(value).padStart(2, '0')
  const d = new Date()
  return `workbuddy-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`
}

/** Download a JSON document as a local file (no host save dialog inside the iframe). */
function downloadJson(fileName: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

export function AccountTransfer({ t, region, accounts, allAccounts, settingsCategories, onChanged }: AccountTransferProps): ReactElement {
  const full = allAccounts !== undefined
  const rawList: readonly { id: string, accountName: string, region?: 'cn' | 'global' }[] = allAccounts ?? accounts
  const seenIds = new Set<string>()
  const list = rawList.filter(entry => seenIds.has(entry.id) ? false : (seenIds.add(entry.id), true))
  const label = (key: string): string => (t as unknown as (k: string) => string)(key)
  const [phase, setPhase] = useState<Phase>({ kind: 'idle' })
  const [dialog, setDialog] = useState<'export' | 'import' | undefined>(undefined)
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set())
  const [includeSettings, setIncludeSettings] = useState(true)
  const [preview, setPreview] = useState<WorkBuddyTransferPreview | undefined>(undefined)
  const [importSelected, setImportSelected] = useState<ReadonlySet<number>>(new Set())
  const [restoreSettings, setRestoreSettings] = useState(true)
  const fileInput = useRef<HTMLInputElement | null>(null)
  const importText = useRef('')
  /** Invalidates an in-flight export/import when the dialog is cancelled. */
  const operationId = useRef(0)
  const mounted = useRef(true)
  useEffect(() => {
    mounted.current = true
    return () => { mounted.current = false }
  }, [])

  const closeDialog = (): void => {
    operationId.current += 1
    setDialog(undefined)
    setSelected(new Set())
    setIncludeSettings(true)
    setPreview(undefined)
    setImportSelected(new Set())
    setRestoreSettings(true)
    setPhase({ kind: 'idle' })
    importText.current = ''
  }

  const runExport = async (): Promise<void> => {
    if (selected.size === 0) return
    const op = ++operationId.current
    setPhase({ kind: 'exporting' })
    try {
      const response = await fetch(resolveRequestUrl(withWorkBuddyRouteAction(WORKBUDDY_TRANSFER_PATH, region, 'export')), {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(full ? { all: true, accountIds: [...selected] } : { accountIds: [...selected] }),
      })
      const body = await response.json() as { accounts?: unknown, settings?: unknown, error?: string }
      if (!mounted.current || op !== operationId.current) return
      if (!response.ok || !Array.isArray(body.accounts)) {
        setPhase({ kind: 'error', message: body.error ?? `HTTP ${response.status}` })
        return
      }
      const fileName = exportFileName()
      const document = full && includeSettings && body.settings !== undefined
        ? { accounts: body.accounts, settings: body.settings }
        : body.accounts
      downloadJson(fileName, document)
      setPhase({ kind: 'done', message: t('row.transferExported', { count: body.accounts.length, fileName }) })
    } catch (error: unknown) {
      if (mounted.current && op === operationId.current) {
        setPhase({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  const transportMessage = (error: unknown, text: string): string => {
    if (!(error instanceof TypeError)) return error instanceof Error ? error.message : String(error)
    const kilobytes = Math.round(new Blob([text]).size / 1024)
    return t('row.transferNoService', { size: String(kilobytes) })
  }

  const readImportFile = async (file: File): Promise<void> => {
    const op = ++operationId.current
    setPhase({ kind: 'importing' })
    try {
      const text = await file.text()
      importText.current = text
      const response = await fetch(resolveRequestUrl(withWorkBuddyRouteAction(WORKBUDDY_TRANSFER_PATH, region, 'preview')), {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ text }),
      })
      const body = await response.json() as WorkBuddyTransferPreview & { error?: string }
      if (!mounted.current || op !== operationId.current) return
      if (!response.ok || !Array.isArray(body.accounts)) {
        setPhase({ kind: 'error', message: body.error ?? `HTTP ${response.status}` })
        return
      }
      setPreview(body)
      setImportSelected(new Set(body.accounts.filter(entry => entry.hasToken).map(entry => entry.index)))
      setRestoreSettings(body.hasSettings === true)
      setPhase({ kind: 'idle' })
    } catch (error: unknown) {
      if (mounted.current && op === operationId.current) setPhase({ kind: 'error', message: transportMessage(error, importText.current) })
    }
  }

  const runImport = async (): Promise<void> => {
    if (preview === undefined || importText.current === '') return
    if (importSelected.size === 0 && !restoreSettings) return
    const op = ++operationId.current
    setPhase({ kind: 'importing' })
    try {
      const text = importText.current
      const response = await fetch(resolveRequestUrl(withWorkBuddyRouteAction(WORKBUDDY_TRANSFER_PATH, region, 'import')), {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ text, indexes: [...importSelected], settings: restoreSettings }),
      })
      const body = await response.json() as { imported?: number, skipped?: number, settingsApplied?: readonly string[], settingsErrors?: readonly string[], error?: string }
      if (!mounted.current || op !== operationId.current) return
      if (!response.ok || typeof body.imported !== 'number') {
        setPhase({ kind: 'error', message: body.error ?? `HTTP ${response.status}` })
        return
      }
      const applied = body.settingsApplied?.length ?? 0
      const errors = body.settingsErrors?.length ?? 0
      const baseMessage = t('row.transferImported', { imported: body.imported, skipped: body.skipped ?? 0 })
      const message = applied > 0 || errors > 0
        ? `${baseMessage} ${t('row.transferSettingsResult', { applied, errors })}`
        : baseMessage
      setPhase({ kind: 'refreshing', message })
      await settlesWithin(Promise.resolve(onChanged?.()), REFRESH_SETTLE_TIMEOUT_MS)
      if (!mounted.current || op !== operationId.current) return
      setPhase({ kind: 'done', message })
    } catch (error: unknown) {
      if (mounted.current && op === operationId.current) {
        setPhase({ kind: 'error', message: error instanceof Error ? error.message : String(error) })
      }
    }
  }

  const busy = phase.kind === 'exporting' || phase.kind === 'importing' || phase.kind === 'refreshing'
  const veilMessage = phase.kind === 'exporting'
    ? t('row.transferExporting')
    : phase.kind === 'importing' || phase.kind === 'refreshing'
      ? t('row.transferImporting')
      : ''

  /** Result of a finished export/import stays inside the dialog, so the
   * toolbar row never changes width or height to announce success/failure. */
  const resultBlock = phase.kind === 'done' || phase.kind === 'error'
    ? <>
        <p className={phase.kind === 'done' ? 'dsm-workbuddy-bar-ok' : 'dsm-workbuddy-bar-error'}>
          {phase.kind === 'done' ? phase.message : t('row.transferError', { message: phase.message })}
        </p>
        <div className="dsm-workbuddy-transfer-dialog-actions">
          <button type="button" className="dsm-btn dsm-btn-outline" onClick={closeDialog}>{t('row.transferClose')}</button>
        </div>
      </>
    : null

  return (
    <>
      <section className="dsm-workbuddy-bar" aria-label={t('row.transferTitle')}>
        <BusyOverlay visible={busy} message={veilMessage} {...busy ? { hint: t('row.veilHintList') } : {}} />
        {/* Only the buttons live in the toolbar row; dialogs are siblings below
            it and take a full row of the tools container, so opening one never
            squeezes or shifts the sign-in / export / import buttons. */}
        <div className="dsm-workbuddy-bar-actions">
          <HoverCard title={label('row.transferExport')} body={label('unified.tip.export')}>
            <button
              type="button"
              className="dsm-btn dsm-btn-outline"
              disabled={busy || list.length === 0}
              onClick={() => {
                operationId.current += 1
                setPhase({ kind: 'idle' })
                setSelected(new Set(list.map(account => account.id)))
                setIncludeSettings(true)
                setPreview(undefined)
                setDialog('export')
              }}
            >
              {t('row.transferExport')}（{list.length}）
            </button>
          </HoverCard>
          <HoverCard title={label('row.transferImport')} body={label('unified.tip.import')}>
            <button
              type="button"
              className="dsm-btn dsm-btn-outline"
              disabled={busy}
              onClick={() => { fileInput.current?.click() }}
            >
              {t('row.transferImport')}
            </button>
          </HoverCard>
        </div>
      </section>
      <input
        ref={fileInput}
        type="file"
        accept="application/json,.json"
        className="dsm-workbuddy-transfer-file"
        onChange={event => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (file !== undefined) {
            setPhase({ kind: 'idle' })
            setPreview(undefined)
            setImportSelected(new Set())
            setDialog('import')
            void readImportFile(file)
          }
        }}
      />
      {dialog === 'export'
        ? <div className="dsm-workbuddy-transfer-dialog" role="dialog" aria-label={t('row.transferExport')}>
            {resultBlock ?? <>
            <span className="dsm-workbuddy-transfer-title-wrap">
              <HoverCard title={t('row.transferExportPick', { total: list.length })} body={t('row.transferHint')}>
                <p>{t('row.transferExportPick', { total: list.length })}</p>
              </HoverCard>
              <InfoButton title={t('row.transferExport')} body={t('row.transferHint')} label={t('row.transferExport')} />
            </span>
            {full
              ? <div className="dsm-workbuddy-transfer-selectall">
                  <button type="button" className="dsm-btn dsm-btn-outline" onClick={() => setSelected(new Set(list.map(a => a.id)))}>{t('row.transferSelectAll')}</button>
                  <button type="button" className="dsm-btn dsm-btn-outline" onClick={() => setSelected(new Set())}>{t('row.transferSelectNone')}</button>
                </div>
              : null}
            <ul className="dsm-workbuddy-transfer-list">
              {(['cn', 'global'] as const).map(group => {
                const entries = full ? list.filter(a => a.region === group) : list
                if (full && entries.length === 0) return null
                return <li key={group} className="dsm-workbuddy-transfer-group">
                  {full ? <b>{group === 'cn' ? t('row.tabCn') : t('row.tabGlobal')}（{entries.length}）</b> : null}
                  <ul>
                    {entries.map(account => (
                      <li key={account.id}>
                        <label>
                          <input
                            type="checkbox"
                            checked={selected.has(account.id)}
                            onChange={event => {
                              const next = new Set(selected)
                              if (event.target.checked) next.add(account.id)
                              else next.delete(account.id)
                              setSelected(next)
                            }}
                          />
                          {' '}{account.accountName === '' ? t('row.accountUnnamed') : account.accountName}
                        </label>
                      </li>
                    ))}
                  </ul>
                </li>
              })}
            </ul>
            {full
              ? <div className="dsm-workbuddy-transfer-settings">
                  <span className="dsm-workbuddy-transfer-title-wrap">
                    <HoverCard title={t('row.transferSettingsTitle')} body={t('row.transferSettingsHint')}>
                      <label>
                        <input type="checkbox" checked={includeSettings} onChange={event => setIncludeSettings(event.target.checked)} />
                        {' '}{t('row.transferSettingsTitle')}
                        {' '}（{(settingsCategories ?? ['shared', 'regions', 'accounts', 'checkin']).map(key => label(SETTING_CATEGORY_LABELS[key] ?? key)).join(' / ')}）
                      </label>
                    </HoverCard>
                    <InfoButton title={t('row.transferSettingsTitle')} body={t('row.transferSettingsHint')} label={t('row.transferSettingsTitle')} />
                  </span>
                </div>
              : null}
            <div className="dsm-workbuddy-transfer-dialog-actions">
              <button type="button" className="dsm-btn dsm-btn-outline" onClick={closeDialog}>{t('row.transferCancel')}</button>
              <button
                type="button"
                className="dsm-btn dsm-btn-outline"
                disabled={selected.size === 0 || phase.kind === 'exporting'}
                onClick={() => { void runExport() }}
              >
                {phase.kind === 'exporting' ? t('row.transferExporting') : t('row.transferExportConfirm', { count: selected.size })}
              </button>
            </div>
            </>}
          </div>
        : null}
      {dialog === 'import'
        ? <div className="dsm-workbuddy-transfer-dialog" role="dialog" aria-label={t('row.transferImport')}>
            {resultBlock ?? (phase.kind === 'refreshing'
              ? <p>{phase.message}</p>
              : preview === undefined
              ? <p>{t('row.transferPreviewing')}</p>
              : <>
                  <p>{t('row.transferPreviewTotal', { total: preview.total })}</p>
                  <ul className="dsm-workbuddy-transfer-list">
                    {preview.accounts.map(entry => (
                      <li key={entry.index}>
                        <label>
                          <input
                            type="checkbox"
                            disabled={!entry.hasToken}
                            checked={importSelected.has(entry.index)}
                            onChange={event => {
                              const next = new Set(importSelected)
                              if (event.target.checked) next.add(entry.index)
                              else next.delete(entry.index)
                              setImportSelected(next)
                            }}
                          />
                          {' '}{entry.region === 'cn' ? `[${t('unified.region.cn')}] ` : entry.region === 'global' ? `[${t('unified.region.global')}] ` : ''}
                          {entry.nickname !== '' ? entry.nickname : entry.email !== '' ? entry.email : entry.uid !== '' ? entry.uid : t('row.transferEntryUnknown')}
                          {entry.hasToken ? '' : ` — ${t('row.transferNoToken')}`}
                        </label>
                      </li>
                    ))}
                  </ul>
                  {preview.hasSettings === true
                    ? <div className="dsm-workbuddy-transfer-settings">
                        <span className="dsm-workbuddy-transfer-title-wrap">
                          <HoverCard title={t('row.transferSettingsTitle')} body={t('row.transferSettingsSaltHint')}>
                            <label>
                              <input type="checkbox" checked={restoreSettings} onChange={event => setRestoreSettings(event.target.checked)} />
                              {' '}{t('row.transferSettingsTitle')}
                            </label>
                          </HoverCard>
                          <InfoButton title={t('row.transferSettingsTitle')} body={t('row.transferSettingsSaltHint')} label={t('row.transferSettingsTitle')} />
                        </span>
                        <p className="dsm-workbuddy-hint">
                          {(preview.settingsCategories ?? []).map(key => label(SETTING_CATEGORY_LABELS[key] ?? key)).join(' / ')}
                        </p>
                      </div>
                    : null}
                  <div className="dsm-workbuddy-transfer-dialog-actions">
                    <button type="button" className="dsm-btn dsm-btn-outline" onClick={closeDialog}>{t('row.transferCancel')}</button>
                    <button
                      type="button"
                      className="dsm-btn dsm-btn-outline"
                      disabled={(importSelected.size === 0 && !restoreSettings) || phase.kind === 'importing'}
                      onClick={() => { void runImport() }}
                    >
                      {phase.kind === 'importing' ? t('row.transferImporting') : t('row.transferImportConfirm', { count: importSelected.size })}
                    </button>
                  </div>
                </>)}
          </div>
        : null}
    </>
  )
}
