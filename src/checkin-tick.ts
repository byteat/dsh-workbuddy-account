/**
 * One region's automatic check-in tick.
 *
 * Domestic and international check-in share the same engine and the same
 * ±30-minute random target around the chosen hour, but each region owns its
 * own target, accounts and state file. A due region must NEVER force the other
 * region to run: doing so bypassed the other region's window and made the
 * domestic accounts check in immediately when the international schedule fired
 * (observed as a CN check-in right after midnight).
 *
 * Kept as a pure orchestration function so the "only this region runs" rule is
 * directly testable without timers or a Host.
 */
import type { WorkBuddyRegion } from './upstream.ts'

export interface RegionCheckinEngine {
  tick(): Promise<{ action: 'idle' | 'run', nextRunAtMs: number | null } | null>
}

export interface RegionCheckinTickResult {
  /** Whether THIS region's engine decided to run its own check-in. */
  ran: boolean
  nextRunAtMs: number | null | undefined
}

/**
 * Run one region's scheduler decision, then let the caller refresh only that
 * region's data. No other region's engine is ticked or run here.
 */
export async function tickRegionCheckin(
  region: WorkBuddyRegion,
  engines: Record<WorkBuddyRegion, RegionCheckinEngine>,
  afterRun?: (region: WorkBuddyRegion) => Promise<void> | void,
): Promise<RegionCheckinTickResult> {
  const decision = await engines[region].tick()
  const ran = decision?.action === 'run'
  if (ran) await afterRun?.(region)
  return { ran, nextRunAtMs: decision?.nextRunAtMs }
}

/**
 * Align shared check-in settings BEFORE ticking either region.
 *
 * A state file restored or migrated from an older build could leave CN on a
 * stale `checkinHour=0`, causing domestic accounts to check in right after
 * midnight. If alignment fails, skip the tick entirely and let the caller
 * re-arm a short retry: ticking with unverified settings is exactly how that
 * regression slipped through.
 */
export async function alignedRegionTick(
  align: () => Promise<boolean>,
  region: WorkBuddyRegion,
  engines: Record<WorkBuddyRegion, RegionCheckinEngine>,
  afterRun?: (region: WorkBuddyRegion) => Promise<void> | void,
): Promise<RegionCheckinTickResult & { aligned: boolean }> {
  if (!await align()) return { aligned: false, ran: false, nextRunAtMs: undefined }
  return { aligned: true, ...await tickRegionCheckin(region, engines, afterRun) }
}
