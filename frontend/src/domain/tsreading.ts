import type { EntryRow } from '@/data/types'

import { correctionMm, uncertaintyMm, usableForReading } from './calibration'
import type { ActionContext, DetailOption, DetailResult, PrepareResult } from './index'

export const MODULE = 'tsreading'
export const ENTITY = '全站仪读数'
export const NAME = '全站仪读数'
export const OPERATION_TERM = "确认记录"
export const FIELDS = ["登记编号", "观测组", "仪器编号", "棱镜编号", "水平角", "垂直角", "斜距", "改正后斜距", "校准登记编号", "校准版本", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["登记编号", "观测组", "仪器编号", "棱镜编号", "水平角", "垂直角", "斜距"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认记录": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/** 该笔读数可用的校准：同机、同棱镜、已确认且覆盖该笔斜距。 */
export function eligibleCalibrations(reading: EntryRow, calibrations: EntryRow[]): EntryRow[] {
  return calibrations.filter((calibration) => usableForReading(calibration, reading))
}

/** 同观测组里已确认且写有校准依据的上一笔（按登记先后取最近一笔）。 */
export function previousConfirmedInGroup(reading: EntryRow, readings: EntryRow[]): EntryRow | undefined {
  return readings
    .filter(
      (row) =>
        Number(row.id) !== Number(reading.id) &&
        String(row['观测组']) === String(reading['观测组']) &&
        row.status === '已确认' &&
        String(row['校准登记编号'] ?? '').trim() !== '',
    )
    .sort((a, b) => Number(b.id) - Number(a.id))[0]
}

function optionLabel(calibration: EntryRow, previous: EntryRow | undefined, eligible: EntryRow[]): string {
  const parts = [
    String(calibration['登记编号']),
    `版本 ${String(calibration['生效版本'])}`,
    `加改正 ${String(calibration['加改正(mm)'])}mm`,
    `不确定度 ${String(calibration['不确定度(mm)'])}mm`,
  ]
  const hints: string[] = []
  if (previous && String(previous['校准登记编号']) === String(calibration['登记编号'])) {
    hints.push('同组沿用依据，可与上一笔直接对照')
  }
  const lowest = Math.min(...eligible.map((item) => uncertaintyMm(item)))
  if (uncertaintyMm(calibration) === lowest && eligible.length > 1) {
    hints.push('不确定度较低，适合优先交付本笔精度')
  }
  return hints.length ? `${parts.join(' · ')}（${hints.join('；')}）` : parts.join(' · ')
}

function noUsableMessage(reading: EntryRow): string {
  return (
    `仪器 ${String(reading['仪器编号'])}、棱镜 ${String(reading['棱镜编号'])} 没有覆盖斜距 ` +
    `${String(reading['斜距'])} m 的已确认校准，确认失败，原单保留待复核；补齐同机依据后可接着办`
  )
}

/** 确认读数前给复核员的校准选择；没有合用依据时返回失败原因，原单保持待复核。 */
export function actionDetail(row: EntryRow, action: string, ctx: ActionContext): DetailResult {
  if (action !== OPERATION_TERM) return null
  if (row.status === '已确认') {
    return { ok: false, message: `读数 ${String(row['登记编号'])} 已确认，原结果不可追改` }
  }
  const eligible = eligibleCalibrations(row, ctx.calibrations)
  if (!eligible.length) {
    return { ok: false, message: noUsableMessage(row) }
  }
  const previous = previousConfirmedInGroup(row, ctx.readings)
  const options: DetailOption[] = eligible.map((calibration) => ({
    value: String(calibration['登记编号']),
    label: optionLabel(calibration, previous, eligible),
  }))
  return {
    ok: true,
    field: '校准登记编号',
    title: `选择 ${String(row['登记编号'])} 的校准依据（仪器 ${String(row['仪器编号'])} / 棱镜 ${String(row['棱镜编号'])}）`,
    options,
  }
}

/** 确认读数：校验所选校准确属本机本棱镜且覆盖该笔斜距，写入出处与改正后斜距。 */
export function prepareAction(
  row: EntryRow,
  action: string,
  detail: Record<string, string>,
  ctx: ActionContext,
): PrepareResult {
  if (action !== OPERATION_TERM) return { ok: true }
  if (row.status === '已确认') {
    return { ok: false, message: `读数 ${String(row['登记编号'])} 已确认，原结果不可追改` }
  }
  const eligible = eligibleCalibrations(row, ctx.calibrations)
  if (!eligible.length) {
    return { ok: false, message: noUsableMessage(row) }
  }
  const regNo = (detail['校准登记编号'] ?? '').trim()
  if (!regNo) {
    return { ok: false, message: '确认读数需指定实际采用的校准登记编号' }
  }
  const chosen = eligible.find((calibration) => String(calibration['登记编号']) === regNo)
  if (!chosen) {
    const exists = ctx.calibrations.some((calibration) => String(calibration['登记编号']) === regNo)
    return {
      ok: false,
      message: exists
        ? `校准登记 ${regNo} 不属于仪器 ${String(row['仪器编号'])}、棱镜 ${String(row['棱镜编号'])}，` +
          `或未确认、未覆盖斜距 ${String(row['斜距'])} m，不能作为本笔依据`
        : `校准台账中没有登记编号为 ${regNo} 的校准`,
    }
  }
  const original = Number(String(row['斜距']).trim())
  const corrected = (original + correctionMm(chosen) / 1000).toFixed(3)
  const previous = previousConfirmedInGroup(row, ctx.readings)
  let note: string
  if (previous && String(previous['校准登记编号']) === String(chosen['登记编号'])) {
    note = `与同组上一笔（${String(previous['登记编号'])}）同一校准依据，可直接对照`
  } else if (previous) {
    note =
      `校准依据不同于同组上一笔（${String(previous['登记编号'])} 依据 ${String(previous['校准登记编号'])}），` +
      '两笔差值不可直接当作现场位移'
  } else {
    note = '本组首笔确认'
  }
  const memo = String(row['附注'] ?? '').trim()
  return {
    ok: true,
    patch: {
      改正后斜距: corrected,
      校准登记编号: String(chosen['登记编号']),
      校准版本: String(chosen['生效版本']),
      附注: memo ? `${memo}；${note}` : note,
    },
  }
}

export function domainSnapshot(rows: EntryRow[]) {
  return {
    module: MODULE,
    entity: ENTITY,
    artifact: `${ENTITY}状态记录`,
    count: rows.length,
    abnormal: rows.filter((row) => row.abnormal).length,
    byStatus: Object.fromEntries(
      STATUS_ORDER.map((status) => [status, rows.filter((row) => row.status === status).length]),
    ),
  }
}
