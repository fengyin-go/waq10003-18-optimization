// RD-R18 业务链路 + 校准精确查询性能的 Chromium 检查。
//
// 用法：
//   node tests/e2e/chromium-checks.mjs          # 功能链路 + 性能，两档都跑
//   node tests/e2e/chromium-checks.mjs --flow   # 只跑功能链路
//   node tests/e2e/chromium-checks.mjs --perf   # 只跑性能（5 次独立会话取中位）
//
// 前置：先执行 `npm run build` 生成 dist/。浏览器用系统 Chromium（CHROMIUM_PATH 可覆盖）。
import { createServer } from 'node:http'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const DIST = path.join(ROOT, 'dist')
const CHROMIUM = process.env.CHROMIUM_PATH || '/usr/bin/chromium'
const PERF_BUDGET_MS = 80
const PERF_SESSIONS = 5
const VIEWPORT = { width: 1280, height: 800 }

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.map': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
}

function serveDist() {
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1')
      let file = path.join(DIST, decodeURIComponent(url.pathname))
      if (!file.startsWith(DIST) || !existsSync(file) || !path.extname(file)) {
        file = path.join(DIST, 'index.html') // SPA 回退
      }
      const body = await readFile(file)
      res.writeHead(200, {
        'content-type': MIME[path.extname(file)] ?? 'application/octet-stream',
        'cache-control': 'no-store',
      })
      res.end(body)
    } catch (error) {
      res.writeHead(500)
      res.end(String(error))
    }
  })
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({ server, port: server.address().port }))
  })
}

const failures = []
function check(condition, label) {
  if (condition) {
    console.log(`  ✓ ${label}`)
  } else {
    failures.push(label)
    console.error(`  ✗ ${label}`)
  }
}

async function readTable(page) {
  return page.$$eval('tbody tr[data-testid^="row-"]', (trs) =>
    trs.map((tr) => [...tr.querySelectorAll('td')].map((td) => td.textContent.trim())),
  )
}

async function queryExact(page, field, value) {
  await page.fill(`[data-testid="filter-${field}"]`, value)
  const toggle = page.locator(`[data-testid="exact-${field}"]`)
  if ((await toggle.count()) && !(await toggle.isChecked())) await toggle.check()
  await page.click('[data-testid="query"]')
  await page.waitForFunction(
    (needle) => document.body.textContent.includes(needle),
    value === 'TS-1' ? 'CL-R18-A' : value,
  )
}

// 功能链路：大、小档都定位同样两份校准，并经实际读数确认核对所用依据。
async function runFlow(browser, base, profile) {
  const chosen = profile === 'large' ? 'CL-R18-B' : 'CL-R18-A'
  const expected = profile === 'large'
    ? { corrected: '80.005', version: 'V3', note: '校准依据不同' }
    : { corrected: '80.002', version: 'V2', note: '同一校准依据' }
  console.log(`\n[flow:${profile}] 数据档=${profile}，本笔采用 ${chosen}`)
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()

  // 1) 校准台账：完整编号精确检索 TS-1
  await page.goto(`${base}/calibration?dataset=${profile}`, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid="filter-仪器编号"]')
  await queryExact(page, '仪器编号', 'TS-1')
  let rows = await readTable(page)
  check(rows.length === 2, `精确查询 TS-1 命中 2 条（实际 ${rows.length}）`)
  const regs = rows.map((r) => r[2]).sort()
  check(regs.join(',') === 'CL-R18-A,CL-R18-B', `命中登记为 CL-R18-A / CL-R18-B（实际 ${regs.join(',')}）`)
  check(!regs.includes('CL-R18-X'), 'TS-10 的 CL-R18-X 未混入')
  check(rows.every((r) => r[1] === '棱镜常数' && r[12] === '已确认'), '两份均为已确认的棱镜常数校准')

  // 2) 编号筛选叠加校准项目
  await page.fill('[data-testid="filter-校准项目"]', '棱镜常数')
  await page.click('[data-testid="query"]')
  rows = await readTable(page)
  check(rows.length === 2 && rows.every((r) => r[1] === '棱镜常数'), '叠加校准项目=棱镜常数 后仍为同样 2 条')

  // 3) 保留部分编号检索：取消精确后 TS-10 等他机记录会带出
  await page.fill('[data-testid="filter-校准项目"]', '')
  await page.uncheck('[data-testid="exact-仪器编号"]')
  await page.click('[data-testid="query"]')
  rows = await readTable(page)
  const fuzzyTotal = Number((await page.textContent('.page-foot')).match(/共 (\d+) 条/)?.[1] ?? 0)
  check(rows.some((r) => r[2] === 'CL-R18-X'), '子串检索保留：TS-10 的 CL-R18-X 可被查到')
  check(fuzzyTotal > 2, `子串检索命中多于精确检索（共 ${fuzzyTotal} 条）`)

  // 4) 读数台账：定位 RD-R18 原单并确认，选用本档指定的校准依据
  await page.goto(`${base}/tsreading`, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid="filter-登记编号"]')
  await queryExact(page, '登记编号', 'RD-R18')
  rows = await readTable(page)
  check(rows.length === 1 && rows[0][0] === 'RD-R18', '精确检索定位 RD-R18 原单')
  check(rows[0][6] === '80.000' && rows[0][13] === '待确认', '原读数 80.000 m、状态待确认')
  await page.locator('tbody tr', { hasText: 'RD-R18' }).getByText('确认记录').click()
  await page.waitForSelector('[data-testid="action-detail-modal"]')
  const optionValues = await page.$$eval('[data-testid="action-detail-select"] option', (opts) =>
    opts.map((o) => o.value),
  )
  check(
    optionValues.join(',') === 'CL-R18-A,CL-R18-B',
    `确认时可选两份同机依据（实际 ${optionValues.join(',')}）`,
  )
  await page.selectOption('[data-testid="action-detail-select"]', chosen)
  await page.click('[data-testid="action-detail-submit"]')
  await page.waitForFunction(
    (needle) => document.body.textContent.includes(needle),
    expected.corrected,
  )
  rows = await readTable(page)
  const confirmed = rows.find((r) => r[0] === 'RD-R18') ?? []
  check(confirmed[13] === '已确认', 'RD-R18 确认后状态为已确认')
  check(confirmed[6] === '80.000' && confirmed[7] === expected.corrected, `原读数 80.000 m，改正后 ${expected.corrected} m`)
  check(confirmed[8] === chosen && confirmed[9] === expected.version, `台账写入校准出处 ${chosen} / ${expected.version}`)
  check(confirmed[12].includes(expected.note), `附注标明依据关系（${expected.note}）`)

  // 5) 跨页面核对：校准台账中的登记编号与版本同读数台账一致
  await page.goto(`${base}/calibration`, { waitUntil: 'load' })
  await queryExact(page, '登记编号', chosen)
  rows = await readTable(page)
  check(rows.length === 1 && rows[0][2] === chosen, `校准台账精确定位 ${chosen}`)
  check(rows[0][10] === expected.version, `校准台账版本 ${rows[0]?.[10]} 与读数台账 ${expected.version} 一致`)

  // 6) 重开 RD-R18：重新载入页面后仍能核对依据、原读数与改正后斜距
  await page.goto(`${base}/tsreading`, { waitUntil: 'load' })
  await queryExact(page, '登记编号', 'RD-R18')
  rows = await readTable(page)
  const reopened = rows[0] ?? []
  check(
    reopened[8] === chosen && reopened[9] === expected.version && reopened[6] === '80.000' && reopened[7] === expected.corrected,
    '重开 RD-R18 仍可核对校准登记编号、版本、原读数与改正后斜距',
  )

  // 7) 上一笔已确认记录不可追改
  await queryExact(page, '登记编号', 'RD-R17')
  await page.locator('tbody tr', { hasText: 'RD-R17' }).getByText('确认记录').click()
  const error1 = await page.textContent('[data-testid="error-message"]')
  check(error1.includes('不可追改'), '已确认的上一笔拒绝追改')
  rows = await readTable(page)
  check(rows[0][7] === '79.997' && rows[0][8] === 'CL-R18-A', '上一笔原结果保持 79.997 m / CL-R18-A')

  // 8) 缺少合用校准：确认失败，原单保留待复核
  await queryExact(page, '登记编号', 'RD-R19')
  await page.locator('tbody tr', { hasText: 'RD-R19' }).getByText('确认记录').click()
  const error2 = await page.textContent('[data-testid="error-message"]')
  check(error2.includes('补齐同机依据'), '缺少合用校准时给出失败原因')
  rows = await readTable(page)
  check(rows[0][13] === '待确认' && rows[0][7] === '', 'RD-R19 原单保留待复核、未写入改正结果')

  await context.close()
}

// 性能：从未限定仪器的列表输入 TS-1 并提交精确查询，
// 计时点击查询 → 结果首次绘制回调且布局可读，5 次独立会话取中位。
async function measureSession(browser, base, profile) {
  const context = await browser.newContext({ viewport: VIEWPORT })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('Network.enable')
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 })
  await page.goto(`${base}/calibration?dataset=${profile}`, { waitUntil: 'load' })
  await page.waitForSelector('[data-testid="filter-仪器编号"]')
  await page.fill('[data-testid="filter-仪器编号"]', 'TS-1')
  await page.check('[data-testid="exact-仪器编号"]')
  const result = await page.evaluate(
    () =>
      new Promise((resolve) => {
        const start = performance.now()
        document.querySelector('[data-testid="query"]').click()
        requestAnimationFrame(() => {
          const rows = [...document.querySelectorAll('tbody tr[data-testid^="row-"]')]
          const box = rows[0] ? rows[0].getBoundingClientRect() : { width: 0, height: 0 }
          const layoutReadable = box.width > 0 && box.height > 0
          resolve({
            elapsed: performance.now() - start,
            count: rows.length,
            layoutReadable,
            text: rows.map((row) => row.textContent).join('|'),
          })
        })
      }),
  )
  await context.close()
  return result
}

async function runPerf(browser, base, profile) {
  console.log(`\n[perf:${profile}] Chromium 生产包 · 关 HTTP 缓存 · CPU 6x · 1280×800 · ${PERF_SESSIONS} 次独立会话`)
  const samples = []
  for (let i = 1; i <= PERF_SESSIONS; i += 1) {
    const { elapsed, count, layoutReadable, text } = await measureSession(browser, base, profile)
    samples.push(elapsed)
    check(count === 2, `会话 ${i}：精确结果 2 条（实际 ${count}）`)
    check(layoutReadable, `会话 ${i}：首帧回调时布局可读`)
    check(text.includes('CL-R18-A') && text.includes('CL-R18-B') && !text.includes('CL-R18-X'), `会话 ${i}：结果为 CL-R18-A / CL-R18-B 且无 CL-R18-X`)
    console.log(`  会话 ${i}: ${elapsed.toFixed(1)} ms`)
  }
  const sorted = [...samples].sort((a, b) => a - b)
  const median = sorted[Math.floor(sorted.length / 2)]
  check(median <= PERF_BUDGET_MS, `中位耗时 ${median.toFixed(1)} ms ≤ ${PERF_BUDGET_MS} ms`)
  return median
}

const args = new Set(process.argv.slice(2))
const doFlow = args.has('--flow') || (!args.has('--flow') && !args.has('--perf'))
const doPerf = args.has('--perf') || (!args.has('--flow') && !args.has('--perf'))

if (!existsSync(path.join(DIST, 'index.html'))) {
  console.error('dist/ 不存在，请先执行 npm run build')
  process.exit(2)
}

const { server, port } = await serveDist()
const base = `http://127.0.0.1:${port}`

async function launchBrowser() {
  return chromium.launch({
    executablePath: CHROMIUM,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  })
}

try {
  if (doFlow) {
    const browser = await launchBrowser()
    try {
      for (const profile of ['small', 'large']) await runFlow(browser, base, profile)
    } finally {
      await browser.close()
    }
  }
  if (doPerf) {
    // 性能测量用全新浏览器进程，与功能链路互不影响
    const browser = await launchBrowser()
    try {
      for (const profile of ['small', 'large']) await runPerf(browser, base, profile)
    } finally {
      await browser.close()
    }
  }
} finally {
  server.close()
}

if (failures.length) {
  console.error(`\n共 ${failures.length} 项未通过`)
  process.exit(1)
}
console.log('\n全部检查通过')
