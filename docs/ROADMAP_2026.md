# Findarwin 深度分析与一年 Roadmap（2026 · 重做版）

> 主轴：**面向家庭的资产管理与观测**。
> 方法：对每个功能逐行做正确性审查（抓真 bug、判断"现有实现对不对"），设计"每个功能前后端 + 浏览器都能自动化测"的方案，再排 Roadmap。排序与 codex 讨论过两轮。
> 日期：2026-07-08

---

## 〇、一句话结论

上一版只说了"缺什么功能"，这一版回答的是**"现有功能实现得对不对"**——答案是：**大量核心数字在特定条件下就是错的，而且错得很安静**（无提示、无测试、无告警）。系统不是"功能不全"，是**"看起来在工作、实则在悄悄产出错误财务数据"**。这比缺功能严重。

有一条已在**真实 prod.db 上验证**：物业表 174 行里 **83 行的主键 id 因为 64-bit 哈希超出 SQLite 有符号 63-bit 上限，被静默存成了浮点数（REAL）**——半张表的 id 精度只剩 ~53 位，存在静默碰撞/丢行风险，且返回给前端、被删除接口使用的 id 是被四舍五入过的错值。

---

## 一、功能正确性审查（逐个功能：它到底对不对）

> 级别：🔴 高（会产出错误财务数字或数据丢失）｜🟡 中｜⚪ 低。文件:行可直接定位。

### 1. SimpleFIN 同步 —— 净值的源头，最不该错的地方
- 🔴 **重复账户 → 余额永久翻倍**：`Account.simpleFinId` 可空且**非 unique**，去重靠 `findFirst`（`simplefin.service.ts:104`）。两次并发同步（且 `/simplefin/sync` 无限流、无 SyncLog、与 `/api/sync` 不共享锁）会各自 create → 同一账户两行 → 看板/分组永久多算这笔余额。交易表因为有 `@unique` 反而安全。
- 🔴 **部分写入 + 报告失败**：账户循环无事务（`:99-188`），第 5 个账户抛错时前 4 个的余额/历史/交易已提交，但 catch 返回 `success:false, count:0`，SyncLog 记"失败"而数据已变——对账彻底错乱。
- 🔴 **新账户只回填 7 天**：冷启动判据是全库 `transaction.count()===0`（`:244`），不是按账户。几个月后新绑一个账户，首次只同步近 7 天，其余历史静默丢失、且后续增量永远补不回。
- 🔴 **单家银行故障被当成功**：只读 `data.accounts`，忽略 SimpleFIN 顶层 `errors[]`（`:90`）。一家银行连接失效时返回 HTTP 200 + 陈旧余额，UI 显示绿色"同步成功"。

### 2. Dashboard 净值与涨跌 —— 家庭最常看的那个数字
- 🔴 **绑新账户当天显示"暴涨"**：`totalBalance` 取自实时 `Account.balance`，而"昨天/上周"基线取自 `BalanceHistory`（`dashboard.route.ts:11-38`）。任何没有历史基线的账户（如今天刚绑）只进当前值、不进基线 → 日涨跌被这个账户的**整笔余额**灌水。今天绑一个 5 万的账户，看板显示"今日 +$5万"。
- 🟡 **涨跌在错误的时刻跳变**：用 UTC 零点当"今天"边界（`:50`），PST 用户下午 4–5 点数字就"翻天"。

### 3. Transactions 列表 / 趋势 —— 支出观测
- 🔴 **日期筛选丢掉最后一天**：`lte = new Date('2026-01-31')` = UTC 零点（`:39`），当天 00:00 之后的交易全被排除。每个带结束日期的视图都少一天。
- 🔴 **趋势按本地时区分桶、筛选按 UTC**：分桶用 `getFullYear/Month/Date`（`:201-203`），筛选用 UTC → 同一份数据在不同机器时区下每日合计不同、跨午夜的交易归错天。
- 🟡 **收入/支出仅按正负号分**：退款（正）算成收入、自有账户间转账双向计数 → 收入/支出汇总虚高。

### 4. Earnings 应计滚动 —— 招牌功能
- 🔴 **前端滚动数字是"假"的、且无上限**：服务端应计**按整天取整**且封顶一个周期（`earnings.route.ts:341`）；前端每秒加 `perSecondRate × 已过秒数`、**无封顶、除依赖变化外从不 refetch**（`Earnings.tsx:155-190`）。页面开着就无限往上涨，一开始滚就偏离服务端真值、永不校准。
- 🔴 **selection 与 accrual 口径不一致**：`realBalance` 只统计选中 label 的账户，但 accrued 加的是**所有** `isActive` 收入（`:319`），与所选口径对不上。
- 🟡 **自动识别的周薪/双周薪存不进去**：检测把 `payDay1 = getDay()`（0–6）（`:609,622`），而创建校验要求 `payDay1≥1` → 周日发薪的识别结果 400，前端只 `console.error` 吞掉，用户点"确认"毫无反应。
- 🟡 **31 号发薪的冷启动日期溢出**：`new Date(y, m-1, 31)` 触发 JS 日期归一化 → "距上次发薪天数"算错。

### 5. Property 物业台账
- 🔴 **两个 SQL 注入 = 未授权清库**：`DELETE /:id`（`property-transaction.route.ts:243`）与 `POST /delete-batch`（`:271`）把请求输入直接拼进 raw SQL。`DELETE /property-transactions/1 OR 1=1` → 删全表；`{"ids":["1) OR (1=1"]}` → 删全表。
- 🔴 **主键静默降精度（已在 prod.db 验证）**：哈希取 64 位但 SQLite 上限 63 位有符号，超限被静默存为 REAL 双精度。**实测 174 行中 83 行 id 是 REAL**（如 `1.62717407313929e+19`），半张表 id 只剩 ~53 位精度 → 静默碰撞/丢行风险，返回前端并被删除接口使用的 id 是错值。
- 🟡 **分页会重/漏行**：`ORDER BY date DESC, createdAt DESC` 无唯一次键（`:191`），实测 9 行 `(date,createdAt)` 完全相同 → "加载更多"跨页时可能重复或跳过。

### 6. AI 分析（Gemini）
- 🔴 **一个坏批次静默把 20 笔真交易降级成关键词猜测**：`JSON.parse` 后直接 `.filter`，无 `Array.isArray`/形状校验（`ai.service.ts:135,253`）。模型返回对象包裹/带多余文字/大写代码围栏都会抛错 → 整批返回 `null` → 路由静默 fallback 到 `mockCategorize`，用户毫不知情。
- 🔴 **错误分类被永久缓存、当权威数据服务**：写库前不校验"返回的 id 属于输入 id 集"（`analysis.route.ts:142`），一次 id/标签错位就把错分类写进 `transaction.category` 永久缓存，之后每次以 `source:'ai'` 高置信度返回。
- 🔴 **订阅年度预测漏算非月度项**：`yearlyProjected` 只累加 `frequency==='monthly'`（`:364`）→ 每周 100、每季/每年的订阅一律预测成 $0。
- 🟡 **AI 识别的"经常性收入"被强制记成支出**：`averageAmount: -avgAmount`（`:317-337`）→ 定期入账（工资/退款）显示为支出、污染汇总。
- 🟡 **"可疑交易"是误报制造机**：把每个只出现一次的商户、每对"同额同日"（不比商户/账户）都标记可疑（`:625-712`）→ 正常消费被大量误报。

### 跨功能根因（这些是"类"，不是单点）
1. **时区**：UTC 与本地 `getX()` 在 dashboard/transactions/earnings 混用 —— 一整类"差一天"bug。
2. **金额用 Float**：列与 JS 累加都是浮点。
3. **零数据库事务**：每个多写流程都是"部分失败即脏数据"。
4. **DB 不设防**：`simpleFinId` 非唯一、哈希 id 溢出 —— 约束层没兜底完整性。
5. **端到端静默失败**：前后端 catch 普遍只 `console.error` → 错数字照常显示、无信号。
6. **不可测的接缝**：Gemini 是 import 期单例、无 DI；启发式函数未导出；共享单一 `test.db` + 手动 deleteMany、无每测隔离、无测试期迁移、无 E2E/浏览器测试、无 CI。
7. **（codex 补充）as-of / provenance 语义缺失**：balance、posted 日期、fetched 日期、history 快照日期、UI 日期是**五个不同的事实**，代码把它们当同一个 → dashboard 那些 bug 就是症状。
8. **（codex 补充）外部数据生命周期未处理**：账户改名/删除、pending→posted 变更、冲正/退款、重复 feed、凭证过期——SimpleFIN/AppFolio 现实里都会发生，代码假设"数据干净且一次成功"。

---

## 二、可测试性：如何保证"每个功能前后端 + 浏览器可自动化测"

### 现状（已核实，非猜测）
- 后端 Vitest + Supertest，~83 测试；但 **AI 路径、account/sync 路由、scheduler 全无覆盖**。致命点：`test.db` 是 0 字节提交文件、**测试期不跑迁移**——干净 clone 跑 `npm test` 会失败；靠 `fileParallelism:false` + 各套件手写 `deleteMany` 硬撑，无每测回滚。
- Gemini 是 import 期单例（`ai.service.ts:11-16`），**无注入接缝 → 整条 AI 路径不可测**；CI 无 key 时永远走 null 分支。
- 前端仅 1 个测试（交易搜索），整站 `vi.mock('axios')`；**无组件集成测试、无 E2E、无 CI、无覆盖率**。

### 目标测试架构（分层 + 具体框架 + 让每个功能可测的改造）

| 层 | 框架 | 范围 | Findarwin 具体测什么 |
|---|---|---|---|
| 单元 | Vitest | 纯函数（无 DB） | 应计/封顶数学、发薪日生成、`detectRecurringPatterns`、哈希 id、时区/金额工具。**前提：把这些逻辑从路由里抽出、导出**。 |
| 集成(API) | Vitest + Supertest + 真 Prisma / 隔离 SQLite | 路由→服务→DB | `app.ts` 每个端点：happy + 每个 400 + 404 + 一条 DB 效果断言。主力层。 |
| 组件 | Vitest + jsdom + Testing Library + **MSW** | 单页面、网络在 HTTP 边界 mock | Dashboard 分组、Earnings 滚动起点、Labels 分配、Property 筛选、Analysis 渲染。 |
| E2E(浏览器) | **Playwright** | 全栈 + 种子测试库，外部依赖在网络边界伪造 | 6 条关键旅程（见下）。 |

**三处必做改造（让"不可测"变"可测"）：**
1. **后端 DB 隔离**：加 `globalSetup` 用真实迁移建模板库 → 每 worker 从模板复制一份 `test-${workerId}.db` → `resetDb()` 统一按序清表 → **重开 `fileParallelism:true`**；加 `factories.ts` 替掉到处内联的 `create`。这一步同时消灭"空 test.db"脆弱性。
2. **Gemini provider 接缝**：把 import 期单例换成惰性 `getAiProvider()` + `__setAiProviderForTests()`，3 处调用点改走接缝 → **当前完全测不到的 AI happy path 变可确定性测试**（外科手术级改动，非重写）。
3. **SimpleFIN 用 MSW 在 HTTP 边界拦截**（而非 `vi.mock('axios')`）→ 真正跑重试/鉴权头/账户-历史-交易 upsert 逻辑；AppFolio 只测 `POST /property-transactions/sync` 的摄入契约（哈希去重、`INSERT OR IGNORE`），**任何自动化测试永不触达真实 Gemini/SimpleFIN/AppFolio**。

**Playwright 6 条关键旅程**（种子库 + 边界伪造外部依赖，确定性）：
① 同步→看板净值（mortgage 默认排除）；② 账户打标签→看板分组更新；③ Earnings 选 label→余额=真实+应计、滚动上行；④ 交易搜索/下钻/空态；⑤ 物业按属性+对手方+日期筛选→去重结果；⑥ AI 分析用 `FakeAiProvider` 固定 JSON→UI 渲染。

**CI（GitHub Actions）**：server（typecheck + 单元/集成 + 覆盖）、client（lint + build + 组件）、e2e（Playwright）三 job。覆盖率先按当前实测值设阈值、只准往上棘轮。

**"每个功能都可测"契约**（进 PR 模板，评审强制）：纯逻辑→单元；新/改路由→`*.route.test.ts`（happy + 每个 400 + 404 + DB 效果）；外部调用→走可注入的 fake；新/改页面→组件测试；新用户旅程→Playwright。CI 断言每个 `*.route.ts` 都有同名 `*.route.test.ts`。

---

## 三、修订后 Roadmap（correctness + testability 驱动，已并入 codex 两轮意见）

codex 关键校正：**别把"完整测试基建"做成又一个拖延借口**。正确形状是 `P0a 止血 → P0b 最小测试底座 → P0c 测试先行修 bug`，而且**因为已有真实数据损坏，备份/恢复 + 数据修复脚本属于 P0，不是运维点缀**。

### 🚑 P0a · 立即止血（小改动，不等完美测试）
- 修两个 SQL 注入（改 BigInt 校验 + 参数化 / Prisma delete）。
- `Account.simpleFinId` 加 `@unique` + **两个同步端点合并为一条加锁、写 SyncLog 的路径**。
- **先备份 prod.db**（异地）；写**数据修复脚本**：合并已重复的账户、修复 83 行 REAL id（改 63-bit/TEXT 后回填）、体检查询产出修复前后对账报告。
- 同步/导入/删除/AI 失败对用户**可见**（这几条路径先要，不必全局 toast 系统）。

### 🧪 P0b · 最小测试底座（只搭 P0c 需要的部分）
- 迁移建模板库 + 每 worker DB + `resetDb` + factories；Gemini/SimpleFIN 注入接缝；CI 起来（**先不设硬覆盖率门禁**，codex：P0 别卡门禁）。

### 🎯 P0c · 测试先行修正确性（每个 bug 先写红测再修绿）
- Dashboard 基线同源对比（消灭"绑新账户当天暴涨"）；交易结束日期 off-by-one；**统一 UTC + 一个日期/时区工具**；sync + settings 包 `$transaction`；AI 解析加 `Array.isArray`/取首个数组 + 缓存前校验 id∈输入集；订阅年度预测算全频率；Earnings 前端封顶 + 定期 refetch + accrual 按 label 口径；新账户按账户冷启动回填。
- **幂等/重试语义**（codex 补充的类）：同一同步请求跑两次安全、部分重试安全、持久 sync cursor。

### Q1 · 本地可信、可运维
- **金额 → 整数最小货币单位 + 一个 money 工具**（codex：Q1，不早不晚；且作为 Q2 的前置，别让 Q2 把 float 烤进新域模型）。
- 全局错误中间件 + 前端 error boundary + 可见错误态；**移动端导航**；**最小家庭鉴权**（家庭口令 + session + CSRF + 收紧 CORS，远程走 Tailscale/VPN 而非开端口）；自动备份保留 + 演练过的恢复。
- **迁移安全**（codex）：expand/contract 迁移、回滚、迁移后 prod 数据校验作为一等公民。
- **authz scope 边界**（codex）：为即将到来的鉴权，现在就让每个查询有一致的作用域，避免 Q1 retrofit 时出危险。

### Q2 · 真正的家庭资产负债表
- **手动资产 + 负债一等公民**（早于角色权限）；净值 = 资产 − 负债，带**来源(provenance)/新鲜度徽章**（当前/手动/同步/估算/缺失）；净值历史 + "为什么变了"。
- **as-of/provenance 语义**落到域模型：区分 balance / posted / fetched / snapshot / UI 五种日期。
- **外部数据生命周期**（codex）：账户改名/删除、pending→posted、冲正、重复 feed、凭证过期的处理。

### Q3 · 会观测
- 告警（同步失败、余额过期、大额、疑似重复扣款、余额骤降）；家庭周/月报告；数据导出（CSV/PDF）；**可疑检测重写为确定性/统计为主、AI 只解释不裁决**。

### Q4 · 稳与净（codex：这些别卡 P0）
- Playwright 6 旅程补全 + **硬覆盖率门禁**（此时才上）；组件/hook 抽取（消灭 7 份 formatCurrency，低优先级）；结构化日志 + 同步健康看板；隐私/数据生命周期 + 手动编辑删除审计轨迹（除非对外网暴露/多人共享，否则可留后）。

---

## 四、优先级速览

| 级别 | 主题 | 代表项 |
|---|---|---|
| **P0a 止血** | 停止损坏与泄露 | SQLi、`@unique`+单同步路径、**备份+数据修复脚本（含 83 行 REAL id）**、失败可见 |
| **P0b 底座** | 让修复可证明 | 迁移建库+每 worker 隔离、Gemini/SimpleFIN 注入接缝、CI（不设门禁） |
| **P0c 修正确性** | 红→绿修 bug | 时区统一、dashboard 基线、结束日期、事务、AI 解析+缓存校验、Earnings 封顶、幂等 |
| **Q1** | 可信可运维 | 金额→整数分、错误可见、移动导航、家庭鉴权、备份恢复、迁移安全、authz scope |
| **Q2** | 真净值 | 手动资产/负债、provenance/新鲜度、净值历史、外部数据生命周期 |
| **Q3** | 会观测 | 告警、家庭报告、导出、可疑检测重写 |
| **Q4** | 稳与净 | Playwright 全量+覆盖门禁、组件抽取、结构化日志、隐私审计 |

---

## 五、最该先动的三件事
1. **修 SQL 注入 + 备份 prod.db**（几十行，风险最高，未授权就能清库）。
2. **`Account.simpleFinId` 加 unique + 合并同步路径 + 写账户去重修复脚本**（正在持续制造重复账户 / 余额翻倍）。
3. **搭最小测试底座（迁移建库 + Gemini/SimpleFIN 接缝）**，然后 dashboard "绑新账户暴涨" 和交易"丢最后一天"两个 bug 用红→绿修掉——它们最直接地污染家庭最常看的数字。
