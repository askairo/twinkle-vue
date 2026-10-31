# Twinkle Vue — Agent 开发规范

Vue 3 + TypeScript + Vite + Tailwind CSS。品牌：**Twinkle**。前端不以历史第三方管理后台 Vue 壳为骨架；布局、菜单与品牌均为 Twinkle 自有实现。交付物禁止出现公司名、私有端点、真实业务记录或凭证。复用第三方代码时保留许可证声明。本文优先于其他前端 Agent 文件；与后端规范冲突时，后端契约以后端 `AGENTS.md` / `docs/business-module.md` 为准，前端交互以本文与 `docs/ui-system.md`、`docs/workspace-tabs.md` 为准。

**不恢复业务代码生成器。** 普通列表+抽屉模块由 AI/开发者按本文与后端最小 CRUD 形状直接实现，不依赖 Velocity、生成 API、配置 UI 或前端目录大搬家。

## 架构与放置

```text
src/api/<module>.ts              明确 Input / Row / Query；复用 request；读完整信封
src/features/<module>/           领域组件、状态、适配器（可选；简单模块可省略）
src/views/<Module>View.vue       列表页：PageHeader + 工具栏 + 表格 + PaginationBar + DrawerPanel
src/components/                  仅放共享组件；不在此堆业务私有皮肤
src/layouts/WorkspaceLayout.vue  全宽紧凑业务壳（登录页除外）
src/router.ts                    本地可信组件懒加载静态注册
src/features/workspace/model.ts  静态菜单 path / title / icon / permission
src/ui.css + src/style.css       共享控件与主题 token；业务 CSS 只做排版/状态
```

- API 契约集中在 `src/api`；鉴权在 Pinia session；**功能视图禁止自行拼 Authorization 头**。
- API base 为 `/api`，由 `VITE_API_BASE` 配置；开发代理目标仅服务端 `TWINKLE_API_TARGET`。
- 权限字符串与后端一致；**路由可见 ≠ 授权**。写/敏感读以登录态 + AppService 归属/程序化校验为准（勿再要求方法级 `@PreAuthorize`）。
- 禁止渲染原始服务端 HTML；禁止信任任意后端组件路径或外部菜单 URL。
- Token 存 `localStorage`（跨标签共享；启动时若仅有 legacy `sessionStorage` 则迁移并清除）；不进 URL。登出/401 清除两端。生产须 HTTPS + 收紧 CSP。
- 视图必须区分 loading / empty / error / unauthorized；禁止用假成功数据顶替真实 API。
- 优先语义 HTML、可见焦点、键盘可达、移动适配、`prefers-reduced-motion`。

## 普通模块接入清单（无生成器）

在动手前先与后端对齐字段、写入契约、可见范围与 `module:list|query|add|edit|remove` 权限。后端形状见同级仓库：

- `../twinkle/AGENTS.md`
- `../twinkle/docs/business-module.md` §前端接入与检查清单
- `../twinkle/docs/examples/minimal-crud.md` 「前端最小形状」

然后按序落地（可一次 PR，但顺序勿跳）：

1. **API 层** — 新建 `src/api/<module>.ts`：显式类型；复用 `request` / `ApiError`；读完整 `code/msg/data` 或分页 `rows/total`；长 ID 按模块约定用 `string`，勿转 `Number`；不把后端 `PageResult` 容器泛型生搬成嵌套数组。
2. **路由** — 在 `src/router.ts` 静态注册懒加载组件（仅本地可信路径）。列表默认一路由即可；仅当深链详情/编辑必要时再加子路由，并复用共享右侧抽屉而非新开居中 dialog。
3. **菜单** — 在 `src/features/workspace/model.ts` 的 `workspaceMenus` 增加 `path/title/icon/permission`（产品一级中文标题以 getRouters **hydrate** 为真源；禁止把中文 FALLBACK 当产品文案真源）。服务端菜单与角色种子另配；**只改库不会自动长出页面**。 `icon` 必须是 `src/layouts/WorkspaceLayout.vue` 里 `icons` 映射的已有键（当前常见：`home`/`users`/`shield`/`building`/`book`/`workflow`/`tree`/`settings`/`briefcase`/`file`）；未知键渲染为空图标——需要新图标时先在该文件 import 并登记，再写菜单。
4. **列表页** — `PageHeader`（无障碍 h1）+ `.list-toolbar` 操作 + `.table-viewport` / `.data-table` + `PaginationBar`；用 `.page-workspace` / `.list-panel` / `.list-content` 结构，表体独立滚动。有「搜索/查询」CTA 时旁侧必须有「重置」（清空条件+页码 1+默认列表；≠ 刷新）；搜索/查询/重置用 `.button-secondary`；系统管理走共享 `SystemListView`。
5. **编辑** — 新增/编辑一律 `DrawerPanel` 右侧抽屉（组件 `showModal()` 或路由适配器）；头尾固定、中间滚动；成功后 `await close()` 再刷新列表。
6. **工作区状态** — 注册 dirty/busy；同标签离开走确认；后台完成导航用 `useWorkspaceRouter`，不抢前台。
7. **权限 UI** — `session.can('…')` 控制按钮/入口；未授权显示明确态，不假装空列表。
8. **验证** — 至少 `npm run typecheck`；改共享交互再加对应 `npm test` / 专项 browser 脚本。不宣称未跑过的引擎/DB 验收。

普通 CRUD **不要**从业务功能示例整包复制：联系人主从、资质附件、审批钩子、导出、创建幂等、工作台提醒等仅在明确需求时按专题文档接入。样例边界见 `docs/example-workspace.md`。

## 列表 + 右侧 DrawerPanel

- 所有业务资料新增/编辑用共享 `DrawerPanel`，**禁止新建居中编辑 dialog**。
- 工作区内抽屉为标签所属非模态 + 局部遮罩：内容 inert，顶部标签仍可点；切标签保留输入。独立使用时回退原生模态。
- 桌面右滑入、手机占满工作区宽，不遮住顶部标签栏。类名：`.dialog-header`、`.drawer-form`、`.drawer-body`、`.dialog-footer.drawer-footer`。
- 关闭路径统一：遮罩/Escape/X → 允许后才滑出；`busy` / `before-close` 保护；401/卸载可即时清理。
- 表单式：`ref.showModal()` 打开；保存中禁改字段、禁重复提交；程序 `close()` 可在保存态结束后触发。
- 路由式（参考 `ExampleDrawer`）：`auto-open`、`close-on-request=false`；守卫确认后父路由等关闭动画再离开；保留未保存确认与上传/提交防误关。
- 打开抽屉时**不要**为了详情重查并打乱背景列表的已应用筛选/分页/滚动；保存成功后再刷新列表与相关计数。
- 系统树形资源（部门/菜单）全量树 + 摘要栏，不把客户端截取伪装成服务端分页。详见 `docs/ui-system.md`、`docs/system-tree-views.md`。

## Dirty / Busy 与工作标签

业务页运行在有界工作标签中（最多 8 个，含固定工作台）。规则全文：`docs/workspace-tabs.md`。

```ts
import {
  useWorkspaceState,
  useWorkspaceLeave,
  useWorkspaceRouter,
} from '../features/workspace/context'

useWorkspaceState(() => ({ dirty: dirty.value, busy: saving.value }))
const allowWorkspaceLeave = useWorkspaceLeave()
onBeforeRouteLeave(to => allowWorkspaceLeave(to) || originalLeaveCheck())
const router = useWorkspaceRouter()
```

- 一菜单一实例；重复点菜单只激活，不重建清空。满额 FIFO 淘汰最早普通标签（工作台不参与）；自动淘汰不再确认未保存。
- 切换保留筛选/分页/滚动/输入；脏状态显示圆点。手动关闭/批量/刷新/退出仍检查脏忙。
- KeepAlive 身份由菜单键 + 作用域 epoch + 刷新版本标识；缓存页不得读其他标签的全局 route。
- `useWorkspaceRouter`：后台保存后续导航只更新所属标签，不抢前台 URL；拒绝已销毁/跨作用域回调。
- 切到另一保留标签不是销毁，不弹「放弃编辑」。
- 标签元数据只持久化静态白名单菜单键与顺序；**禁止**把业务路由查询、表单、附件、Token 写入 tab 元数据。
- 登出/401 清元数据并毁缓存；菜单/缓存不授予业务权限。

## ui.css / WorkspaceLayout / PaginationBar / API / 权限

| 主题         | 约定                                                                                                                                                               |
| ------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 样式单一来源 | `src/style.css` 引入 `src/ui.css`。按钮/输入/表格/分页/面板尺寸由 ui.css；主题色在 style.css。业务 CSS 不得覆盖 `.button` / `.field` 等皮肤，不得写回藏蓝/紫暗面。 |
| 布局         | 全部业务路由共用全宽紧凑 `WorkspaceLayout`；登录页独立认证布局但控件同源。顶部工作标签替代面包屑与重复模块标题。                                                   |
| 菜单图标     | `model.ts` 的 `icon` 字符串必须对应 `WorkspaceLayout.vue` 的 `icons` 键；新增图标先改布局白名单再改菜单。                                                          |
| 分页         | `PaginationBar`：10/20/30/50/100；改 pageSize 回第 1 页并保留已应用筛选。普通列表默认 10；业务功能示例默认 30 且可保 URL 状态。必须走后端真实分页。                |
| API          | 统一 `src/api/client` 的 `request`；失败抛 `ApiError`；迟到响应用 AbortSignal / 代次失效，不污染新身份、已关抽屉或已卸载页。                                       |
| 权限         | 与后端字符串对齐，如 `example:list` / `example:add`。`session.can` 控 UI 按钮/入口；登录态由后端 `SecurityFilterChain` 保证。归属/程序化校验在 AppService（后端方法级 `@PreAuthorize` 已移除，勿再要求）。 |
| 主题         | 中性灰度 + 语义状态/遮罩/阴影；`--primary-ink` 供暗色反色按钮。见 `docs/theme.md`。                                                                                |
| 审批进度     | 共用 `WorkflowProgress`；保留完整节点；processed ≠ 必过。见 `docs/workflow-progress.md`。仅在模块确有审批时接入。                                                  |

常用 token：`--control-height`、`--control-radius`、`--drawer-width`、`--workspace-padding`、`--table-row-height` 等——改一处全局生效。

## 禁止事项

- 恢复或暗示存在业务 Generator / Velocity / `.vm` / 生成配置 UI /「生成后再改」路径。
- 为接入新模块而做 feature-sliced 或其它**目录大搬家**；本轮只加规范，不改分层目录结构。
- Element-era 居中编辑 dialog、页面私有按钮/输入/表格皮肤、局部海军蓝/靛紫表面。
- 在业务页另造一套标签栏/面包屑容器，或绕过 `useWorkspaceState` 脏忙登记。
- 把查询词、单据 ID、表单、附件、XML、Token 写入工作标签持久化元数据。
- 用 mock/假成功顶替真实 API；未授权当成空列表；前端「隐藏按钮」代替后端鉴权。
- 信任服务端下发的任意组件 path / 外链菜单；渲染原始 HTML。
- Token 进 URL（鉴权 Token 存 `localStorage` 属现行契约；禁止写入 URL/日志/源码）；在日志/源码提交真实密钥与私有业务数据。
- 未经明确授权的 `git commit` / `push` / Release。

## 验证命令

| 场景                    | 命令                                                               |
| ----------------------- | ------------------------------------------------------------------ |
| 默认（文档或窄 TS）     | `npm run typecheck`                                                |
| 构建                    | `npm run build`（内含 typecheck）                                  |
| 单元/节点测试           | `npm test`                                                         |
| 工作标签                | `npm run test:tabs`                                                |
| 分页/UI                 | `npm run test:ui` 或 `npm run test:pagination`                     |
| 抽屉样例                | `npm run test:example:drawer`                                      |
| 主题 / 进度 / 树 / 头像 | `npm run test:theme`、`test:progress`、`test:trees`、`test:header` |

Browser 专项通常占用独立回环 **5178** + 本机 Chrome + 合成 API；端口被占须拒绝，**不要停别人的预览抢端口**。合成 API ≠ 引擎/数据库验收。只改 `AGENTS.md` / 文档时注明未改 TS，可跳过完整 `npm test`，但仍建议跑 `typecheck` 确认仓库基线可编译（可选）。

## 与后端文档的交叉引用

| 前端               | 后端                                         |
| ------------------ | -------------------------------------------- |
| 本文模块接入清单   | `docs/business-module.md`（尤其 §6）         |
| 列表+抽屉+权限 UI  | `docs/examples/minimal-crud.md` 前端最小形状 |
| 分层与禁止生成器   | 后端根 `AGENTS.md`「AI 接入与样例」          |
| 新机启动后再接业务 | `docs/new-machine.md`                        |

前端专题（勿重复发明）：

- `docs/ui-system.md` — 控件、全宽壳、分页、抽屉
- `docs/workspace-tabs.md` — 标签、缓存、脏忙、持久化边界
- `docs/example-workspace.md` — 复杂样例边界（按需裁剪）
- `docs/workflow-progress.md` / `docs/workbench.md` / `docs/export-center.md` / `docs/personal-center.md` / `docs/theme.md`

## 代码格式

开发为主；提交前本地跑通门禁。CR 不靠手改缩进。

| 用途        | 命令                                      |
| ----------- | ----------------------------------------- |
| 开发 format | `npm run format`（仓库根；Prettier 写盘） |
| 门禁 format | `npm run format:check`                    |
| 门禁 lint   | `npm run lint`                            |

- 工具：**Prettier** + **ESLint**（`eslint-plugin-vue` + `typescript-eslint`；flat config `eslint.config.js`）。
- IDE：VS Code / Cursor 启用 **Prettier** 为默认 formatter，并开 **format on save**；ESLint 扩展可选 autofix，但不替代 `npm run lint`。
- 可选 pre-commit：可本地挂 `format:check` / `lint`；跳过方式随所用钩子文档，**非**仓库强制。
- **CR mustFix**：`npm run format:check && npm run lint` 失败即打回。
- **模板事件**：不要在 `@click` 等属性里写多语句内联逻辑（`semi: false` 时 Prettier 会拆行，Vue 按表达式解析会失败）。多步操作抽成 `script` 方法再绑定。

## 工作区与交付

保留用户已有修改。项目管理文档在外部 Obsidian，不混入运行文档。分支前缀 `feat-` / `fix-` / `task-` / `perf-`。**未明确授权不提交、不推送、不发版。**
