import type { EntryRow } from '@/data/types'

import * as cpoint from './cpoint'
import * as leveling from './leveling'
import * as traverse_st from './traverse_st'
import * as gnss from './gnss'
import * as tsreading from './tsreading'
import * as benchmark from './benchmark'
import * as monument from './monument'
import * as adjustment from './adjustment'
import * as transform from './transform'
import * as errorbudget from './errorbudget'
import * as calibration from './calibration'
import * as observset from './observset'
import * as networkadj from './networkadj'
import * as datum from './datum'
import * as projection from './projection'
import * as sketchbook from './sketchbook'
import * as qacheck from './qacheck'
import * as datapack from './datapack'

// 动作执行时领域模块可见的跨模块上下文。
export type ActionContext = {
  calibrations: EntryRow[]
  readings: EntryRow[]
}

export type PrepareResult = {
  ok: boolean
  message?: string
  /** 动作落盘前合并进记录的字段（如确认读数时写入的校准出处与改正后斜距）。 */
  patch?: Record<string, string>
}

export type DetailOption = { value: string; label: string }

export type DetailResult =
  | { ok: true; field: string; title: string; options: DetailOption[] }
  | { ok: false; message: string }
  | null

// 各模块的通用契约：必填校验 + 动作目标状态；
// 需要补充业务判断的模块再实现可选钩子，共享页面不直接写业务规则。
export type DomainModule = {
  validate(values: Record<string, string>): string[]
  actionTarget(action: string): string | undefined
  /** 动作落盘前的业务校验与字段补写；返回 ok:false 则动作失败、记录保持原样。 */
  prepareAction?(
    row: EntryRow,
    action: string,
    detail: Record<string, string>,
    ctx: ActionContext,
  ): PrepareResult
  /** 动作需要复核员补充选择（如选定校准登记）时给出选项；null 表示直接执行。 */
  actionDetail?(row: EntryRow, action: string, ctx: ActionContext): DetailResult
}

const DOMAINS: Record<string, DomainModule> = {
  cpoint,
  leveling,
  traverse_st,
  gnss,
  tsreading,
  benchmark,
  monument,
  adjustment,
  transform,
  errorbudget,
  calibration,
  observset,
  networkadj,
  datum,
  projection,
  sketchbook,
  qacheck,
  datapack,
}

export function domainFor(key: string): DomainModule {
  const domain = DOMAINS[key]
  if (!domain) throw new Error(`没有登记名为 ${key} 的本地领域模块`)
  return domain
}
