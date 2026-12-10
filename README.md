# 测绘数据台

工程测绘队管理控制网与观测数据，沿导线核对待检与复测结果。

界面使用 Vue 3 + Vite + TypeScript。业务数据由
`frontend/src/data/` 下的本地数据层提供：首次打开用示例数据播种，之后的登记、筛选与状态流转
结果都持久化在浏览器 `localStorage` 里，刷新或重开浏览器都还在。dev server 已关掉自动打开页面，
启动后按终端打印的地址手工打开。

## 目录结构

```text
.
├── frontend/                 Vue 3 + Vite + TypeScript 前端（唯一运行单元）
│   ├── src/views/WorkbenchView.vue|tsx  全部模块共享工作台
│   ├── src/domain/           每个模块独立数据计算与状态逻辑
│   ├── src/api/local-service.ts   本地数据服务：列表、筛选、动作流转、导出
│   ├── src/data/             模块元数据 / 示例数据 / localStorage 持久化
│   └── vite.config.ts        dev server 配置（open: false，无 /api 代理）
├── .gitignore
└── docker-compose.yml
```

## 启动

```bash
cd frontend
npm ci
npm run dev
```

前端默认监听 `http://127.0.0.1:5173/`，dev server 不会自动打开浏览器，需要自己访问。

生产构建：

```bash
cd frontend
npm run build
```

## 业务模块

| 模块 | 目录 | 业务对象 | 主要字段 |
| --- | --- | --- | --- |
| 控制点 | `cpoint` | 控制点 | 点名、等级、所在区域 |
| 水准路线 | `leveling` | 水准路线 | 起点点名、终点点名、测段长度 |
| 导线测站 | `traverse_st` | 导线测站 | 测站编号、仪器型号、观测日期 |
| GNSS基线 | `gnss` | GNSS基线 | 起点站名、终点站名、基线长度 |
| 全站仪读数 | `tsreading` | 全站仪读数 | 登记编号、观测组、仪器编号、棱镜编号、水平角、垂直角、斜距、改正后斜距、校准登记编号、校准版本 |
| 水准标石 | `benchmark` | 水准标石 | 标石编号、标石类型、埋设日期 |
| 测量标志 | `monument` | 测量标志 | 标志类型、所在地点、保管人 |
| 平差计算 | `adjustment` | 平差计算 | 计算方案、自由度数、验后中误差 |
| 坐标转换 | `transform` | 坐标转换 | 源坐标系、目标坐标系、转换参数 |
| 误差预算 | `errorbudget` | 误差预算 | 预算项目、容许误差、实测误差 |
| 仪器校准 | `calibration` | 仪器校准 | 仪器编号、校准项目、登记编号、棱镜编号、适用范围、加改正、不确定度、校准日期 |
| 观测组 | `observset` | 观测组 | 组名、观测员、记录员 |
| 网平差 | `networkadj` | 网平差 | 网名、起算数据、平差方法 |
| 基准定义 | `datum` | 基准定义 | 基准名称、椭球参数、投影方式 |
| 投影参数 | `projection` | 投影参数 | 投影名称、中央子午线、投影面高程 |
| 外业草图 | `sketchbook` | 外业草图 | 草图名称、测区名称、绘制日期 |
| 质量检查 | `qacheck` | 质量检查 | 检查项、检查结论、检查日期 |
| 数据交付 | `datapack` | 数据交付 | 交付内容、接收单位、交付日期 |

## 约定

- 所有模块共享 `frontend/src/views/WorkbenchView.vue|tsx`，读写统一走
  `frontend/src/api/local-service.ts`。
- 字段、状态、动作与流转目标集中在 `frontend/src/data/modules.ts`；示例数据在
  `frontend/src/data/seed.ts`。
- 状态流转由 `local-service.ts` 统一落盘，模块级字段校验和动作规则在
  `frontend/src/domain/<模块>.ts`，共享页面不写业务判断。
- 想回到初始数据：清掉浏览器里 `survey-station:entries` 这一项，或调用 `resetModule(模块)`。

## 仪器校准检索与读数确认

- 校准台账的「仪器编号」「登记编号」支持**精确**勾选：勾选后按完整编号比对（输 `TS-1`
  不再带出 `TS-10`）；不勾选仍是原来的子串检索，只记得部分编号时照用。编号条件可与
  「校准项目」等条件叠加。
- 列表分页（每页 25 条），大档下翻页浏览历史记录。
- 全站仪读数执行「确认记录」时，领域层筛出同机、同棱镜、已确认且覆盖该笔斜距的校准，
  复核员选定后，校准登记编号、版本与改正后斜距一并写入读数台账；他机校准（如 TS-10 的
  CL-R18-X）会被拒绝。缺少合用校准时确认失败、原单保留待复核，补齐同机依据后可接着办。
  已确认的读数不可追改。
- 数据档分小档（校准 24 条）与大档（校准 6000 条），两档的 RD-R18 有关记录编号、项目、
  确认状态完全一致，大档只追加无关历史。概览页可切换数据档，也可以用
  `?dataset=small|large` 打开。

## 测试

```bash
cd frontend
npm test          # vitest 业务链路（含 RD-R18 校准选用）
npm run build     # 生产包，e2e/性能检查的前提
npm run test:e2e  # Chromium 打开生产包，跑两档功能链路
npm run test:perf # 关缓存 + CPU 6x + 1280×800，精确查询 5 次会话取中位（≤80ms）
```
