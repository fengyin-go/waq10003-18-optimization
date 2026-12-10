import { describe, it, expect, beforeEach } from 'vitest'
import {
  createEntry,
  listEntries,
  loadDatasetProfile,
  prepareActionDetail,
  runAction,
} from '@/api/local-service'
import { listRows, resetRows } from '@/data/local-store'
import { MODULES } from '@/data/modules'
import type { EntryRow } from '@/data/types'

// RD-R18 桥台复测：校准精确检索 + 读数确认选用校准依据的业务链路
function resetAll() {
  MODULES.forEach((m) => resetRows(m.key))
}

function calibrationByReg(regNo: string): EntryRow | undefined {
  return listRows('calibration').find((row) => row['登记编号'] === regNo)
}

function readingByReg(regNo: string): EntryRow | undefined {
  return listRows('tsreading').find((row) => row['登记编号'] === regNo)
}

function confirmReading(regNo: string, calibrationRegNo: string) {
  const reading = readingByReg(regNo)
  expect(reading).toBeTruthy()
  return runAction('tsreading', Number(reading!.id), '确认记录', { 校准登记编号: calibrationRegNo })
}

describe('仪器校准编号筛选', () => {
  beforeEach(resetAll)

  it('精确筛选 TS-1 只命中该机两份已确认的棱镜常数校准', () => {
    const result = listEntries('calibration', { 仪器编号: 'TS-1' }, { 仪器编号: true }, 1, 100)
    expect(result.total).toBe(2)
    const regs = result.items.map((row) => row['登记编号']).sort()
    expect(regs).toEqual(['CL-R18-A', 'CL-R18-B'])
    for (const row of result.items) {
      expect(row['仪器编号']).toBe('TS-1')
      expect(row['校准项目']).toBe('棱镜常数')
      expect(row.status).toBe('已确认')
    }
  })

  it('保留部分编号的子串检索：TS-1 会带出 TS-10 等他机记录', () => {
    const result = listEntries('calibration', { 仪器编号: 'TS-1' }, {}, 1, 100)
    const regs = result.items.map((row) => row['登记编号'])
    expect(regs).toContain('CL-R18-A')
    expect(regs).toContain('CL-R18-B')
    expect(regs).toContain('CL-R18-X') // TS-10 的校准，子串场景下混入
    expect(result.total).toBeGreaterThan(2)
  })

  it('编号精确筛选可叠加校准项目', () => {
    const result = listEntries(
      'calibration',
      { 仪器编号: 'TS-1', 校准项目: '棱镜常数' },
      { 仪器编号: true },
      1,
      100,
    )
    expect(result.total).toBe(2)
    expect(result.items.map((row) => row['登记编号']).sort()).toEqual(['CL-R18-A', 'CL-R18-B'])
  })

  it('大档 6000 条中精确筛选仍只定位同样两份校准', () => {
    loadDatasetProfile('large')
    expect(listRows('calibration').length).toBe(6000)
    const exact = listEntries('calibration', { 仪器编号: 'TS-1' }, { 仪器编号: true }, 1, 100)
    expect(exact.total).toBe(2)
    expect(exact.items.map((row) => row['登记编号']).sort()).toEqual(['CL-R18-A', 'CL-R18-B'])
    // 大档里子串检索会被无关历史淹没，精确检索不受影响
    const fuzzy = listEntries('calibration', { 仪器编号: 'TS-1' }, {}, 1, 100)
    expect(fuzzy.total).toBeGreaterThan(1000)
    loadDatasetProfile('small')
  })
})

describe('RD-R18 读数确认选用校准依据', () => {
  beforeEach(resetAll)

  it('确认前为复核员给出两份同机依据选项', () => {
    const reading = readingByReg('RD-R18')!
    const prep = prepareActionDetail('tsreading', Number(reading.id), '确认记录')
    expect(prep.ok).toBe(true)
    expect(prep.select?.field).toBe('校准登记编号')
    const values = prep.select?.options.map((option) => option.value).sort()
    expect(values).toEqual(['CL-R18-A', 'CL-R18-B'])
    const labels = prep.select?.options.map((option) => option.label).join('\n') ?? ''
    expect(labels).toContain('同组沿用依据')
    expect(labels).toContain('不确定度较低')
  })

  it('沿用同组依据 CL-R18-A：改正后 80.002 m，可与上一笔直接对照，上一笔不被追改', () => {
    const before = { ...readingByReg('RD-R17')! }
    const result = confirmReading('RD-R18', 'CL-R18-A')
    expect(result.ok).toBe(true)
    const confirmed = readingByReg('RD-R18')!
    expect(confirmed.status).toBe('已确认')
    expect(confirmed['斜距']).toBe('80.000')
    expect(confirmed['改正后斜距']).toBe('80.002')
    expect(confirmed['校准登记编号']).toBe('CL-R18-A')
    expect(confirmed['校准版本']).toBe('V2')
    expect(String(confirmed['附注'])).toContain('同一校准依据')
    // 跨台账核对：读数台账的校准出处与校准台账登记一致
    const basis = calibrationByReg('CL-R18-A')!
    expect(confirmed['校准登记编号']).toBe(basis['登记编号'])
    expect(confirmed['校准版本']).toBe(basis['生效版本'])
    // 上一笔原结果保持不动
    expect(readingByReg('RD-R17')).toEqual(before)
  })

  it('采用较低不确定度的 CL-R18-B：出具 80.005 m，并标明两笔校准依据不同', () => {
    const result = confirmReading('RD-R18', 'CL-R18-B')
    expect(result.ok).toBe(true)
    const confirmed = readingByReg('RD-R18')!
    expect(confirmed.status).toBe('已确认')
    expect(confirmed['改正后斜距']).toBe('80.005')
    expect(confirmed['校准登记编号']).toBe('CL-R18-B')
    expect(confirmed['校准版本']).toBe('V3')
    expect(String(confirmed['附注'])).toContain('校准依据不同')
    expect(String(confirmed['附注'])).toContain('不可直接当作现场位移')
    const basis = calibrationByReg('CL-R18-B')!
    expect(confirmed['校准版本']).toBe(basis['生效版本'])
  })

  it('TS-10 的 CL-R18-X 即使已确认且项目相同，也不能作为 TS-1 读数的依据', () => {
    const result = confirmReading('RD-R18', 'CL-R18-X')
    expect(result.ok).toBe(false)
    expect(result.message).toContain('CL-R18-X')
    const reading = readingByReg('RD-R18')!
    expect(reading.status).toBe('待确认')
    expect(reading['改正后斜距']).toBe('')
    expect(reading['校准登记编号']).toBe('')
  })

  it('缺少合用校准时确认失败、原单保留待复核，补齐同机依据后可接着办', () => {
    const failed = confirmReading('RD-R19', 'CL-R18-A')
    expect(failed.ok).toBe(false)
    expect(failed.message).toContain('补齐同机依据')
    expect(readingByReg('RD-R19')!.status).toBe('待确认')

    // 补齐 TS-7 / P-7 的同机校准并确认
    const created = createEntry('calibration', {
      仪器编号: 'TS-7',
      校准项目: '棱镜常数',
      登记编号: 'CL-R19-01',
      棱镜编号: 'P-7',
      '适用下限(m)': '20',
      '适用上限(m)': '150',
      '加改正(mm)': '+1',
      '不确定度(mm)': '1.0',
      校准日期: '2026-12-01',
      负责人: '陈志',
      生效版本: 'V1',
      附注: '',
    })
    expect(created.ok).toBe(true)
    const registered = calibrationByReg('CL-R19-01')!
    expect(runAction('calibration', Number(registered.id), '提交确认').ok).toBe(true)
    expect(runAction('calibration', Number(registered.id), '确认记录').ok).toBe(true)

    const confirmed = confirmReading('RD-R19', 'CL-R19-01')
    expect(confirmed.ok).toBe(true)
    const reading = readingByReg('RD-R19')!
    expect(reading.status).toBe('已确认')
    expect(reading['改正后斜距']).toBe('60.001')
    expect(reading['校准登记编号']).toBe('CL-R19-01')
  })

  it('已确认的读数不可追改', () => {
    const before = { ...readingByReg('RD-R17')! }
    const again = confirmReading('RD-R17', 'CL-R18-B')
    expect(again.ok).toBe(false)
    expect(again.message).toContain('不可追改')
    expect(readingByReg('RD-R17')).toEqual(before)
  })

  it('大档中同样能经实际读数确认核对所用依据', () => {
    loadDatasetProfile('large')
    const result = confirmReading('RD-R18', 'CL-R18-B')
    expect(result.ok).toBe(true)
    const confirmed = readingByReg('RD-R18')!
    expect(confirmed['改正后斜距']).toBe('80.005')
    expect(confirmed['校准登记编号']).toBe('CL-R18-B')
    expect(confirmed['校准版本']).toBe(calibrationByReg('CL-R18-B')!['生效版本'])
    loadDatasetProfile('small')
  })
})
