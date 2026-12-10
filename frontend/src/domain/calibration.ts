import type { EntryRow } from '@/data/types'

export const MODULE = 'calibration'
export const ENTITY = '仪器校准'
export const NAME = '仪器校准'
export const OPERATION_TERM = "确认记录"
export const FIELDS = ["仪器编号", "校准项目", "登记编号", "棱镜编号", "适用下限(m)", "适用上限(m)", "加改正(mm)", "不确定度(mm)", "校准日期", "负责人", "生效版本", "附注"]
export const REQUIRED_FIELDS = ["仪器编号", "校准项目", "登记编号", "校准日期"]
export const STATUS_ORDER = ["草稿", "待确认", "已确认", "已撤回"]
export const ACTION_RULES: Record<string, string> = {"确认记录": "已确认", "提交确认": "待确认", "撤回记录": "已撤回"}

export function validate(values: Record<string, string>): string[] {
  return REQUIRED_FIELDS.filter((field) => !values[field]?.trim())
}

export function actionTarget(action: string): string | undefined {
  return ACTION_RULES[action]
}

/** 加改正（毫米）。 */
export function correctionMm(calibration: EntryRow): number {
  const value = Number(String(calibration['加改正(mm)'] ?? '').trim())
  return Number.isFinite(value) ? value : 0
}

/** 不确定度（毫米），用于比较依据的精度水平。 */
export function uncertaintyMm(calibration: EntryRow): number {
  const value = Number(String(calibration['不确定度(mm)'] ?? '').trim())
  return Number.isFinite(value) ? value : Number.POSITIVE_INFINITY
}

/** 该校准的适用距离范围是否覆盖给定斜距（米）。 */
export function coversDistance(calibration: EntryRow, meters: number): boolean {
  const lower = Number(String(calibration['适用下限(m)'] ?? '').trim())
  const upper = Number(String(calibration['适用上限(m)'] ?? '').trim())
  if (!Number.isFinite(lower) || !Number.isFinite(upper)) return false
  return lower <= meters && meters <= upper
}

/**
 * 这份校准能否作为该笔读数的确认依据：
 * 必须属于读数所用的那台仪器、那只棱镜，状态已确认，且适用范围覆盖该笔斜距。
 */
export function usableForReading(calibration: EntryRow, reading: EntryRow): boolean {
  if (calibration.status !== '已确认') return false
  if (String(calibration['仪器编号']) !== String(reading['仪器编号'])) return false
  if (String(calibration['棱镜编号']) !== String(reading['棱镜编号'])) return false
  const distance = Number(String(reading['斜距'] ?? '').trim())
  if (!Number.isFinite(distance)) return false
  return coversDistance(calibration, distance)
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
