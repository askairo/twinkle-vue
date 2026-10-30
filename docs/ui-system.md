# 全局 UI 约定

## 单一来源

`src/style.css`统一引入`src/ui.css`。按钮、输入框、表格、分页、面板和工作区尺寸均由后者维护；业务CSS只负责排版、状态和领域内容，不能再按页面覆盖`.button`、`.button-secondary`、`.field`等控件皮肤。

主题调色板（中性亮暗、文字/边界、`--primary-ink`、状态、遮罩/阴影）统一在`src/style.css`，含旧utility双主题适配；`src/ui.css`只消费颜色并定义共享尺寸/结构。切勿局部写回藏蓝/紫色暗面。

常用token：`--control-height`、`--control-radius`、`--control-font-size`、`--control-padding-x/y`、`--control-icon-size`、`--small-icon-control-size`、`--panel-radius`、`--table-row-height`、`--workspace-padding`、`--workspace-sidebar`、`--workspace-header`、`--drawer-width`。修改这一处即可作用于整个系统。密集表格的小图标是同源尺寸变体，不是页面私有样式。

- 主/次按钮：`.button` / `.button-secondary`。
- 图标操作：`.icon-button`，可叠加`.icon-button-ghost`；语义色用`.button-accent`、`.button-danger`。
- 文字操作：`.button-link`；供应商旧语义类仅作共享样式的兼容别名。
- 输入、选择和多行文本：`.field`；带前置图标使用`.with-leading-icon`。
- 所有控件使用已有主题变量；不要在业务页重新写亮暗色、圆角、字体或透明度。

## 全宽工作区

`WorkspaceLayout`对全部业务路由使用同一个全宽壳：紧凑侧栏/页头、剩余视口main，无中央1280px上限。登录页保留独立认证布局，但使用同源控件。

顶部[工作标签](workspace-tabs.md)统一模块身份，替代面包屑和重复的页面标题。`PageHeader`仅保留无障碍h1，操作放入工具栏；业务单据标题保留。列表使用`.page-workspace`、`.list-panel`、`.list-toolbar`、`.list-content`（可选）和`.table-viewport`/`.data-table`：内容独立滚动，表头及分页保持可达。凡带「搜索/查询」CTA 的列表或查询过滤区，旁侧必须有「重置」（`.button-secondary`，紧挨搜索/查询）：清空过滤到默认、页码回 1、重载默认列表；不等于「刷新」（刷新保留已应用筛选）。系统管理走共享`SystemListView`；禁止业务页私自加减重置皮肤。长详情/复合页面使用`.page-scroll`，不得裁切文件历史或设计器。BPMN画布保留浅色纸面、图元原色及必要bpmn.io标识。

## 共享分页

`PaginationBar`用于系统普通列表、业务功能示例、流程定义；选项为10/20/30/50/100，切换条数回第1页，保留已应用筛选。供应商默认30并保留URL状态，其他列表默认10。业务功能示例/定义使用后端真实分页，不再只取前100条。（原通用申请列表已下线。）

部门/菜单是全量树，只共用摘要栏，不添加拆散父子的分页。不要把客户端截取伪装成服务端分页。

## 共享右侧抽屉

所有业务资料新增/编辑窗口用`DrawerPanel`，不再新建居中编辑dialog。工作区内提供标签所属的局部遮罩/非模态dialog，内容inert而顶部标签可操作，切换保留输入；Escape与关闭焦点恢复保留。独立使用时回退原生模态。桌面右滑（`[open]` 保持 `translateX(0)`，避免入场 transform 结束后合成层丢内容）、默认`--drawer-width:900px`（聚焦抽屉约840–960，禁止近全宽1440）；手机占满工作区宽度，不遮住顶部标签栏。详情单据用共享`.detail-field-grid` / `.detail-approval-sheet` / `.detail-empty`，业务页只换结构与类名，不保留右侧流程 aside。标题/内容/操作采用`.dialog-header`、`.drawer-form`、`.drawer-body`、`.dialog-footer.drawer-footer`，头尾固定、仅中间滚动。

- 打开从右向左滑入；局部遮罩或原生模态外部点击、Escape和X发起同一关闭流程，允许后才向右滑出。`busy`/`before-close`保护仍有效，点击内部不误关；减少动画时跳过动效。FIFO/401/卸载即时清理，不等待关闭动画。
- 表单式调用：组件ref的`showModal()`打开；成功后`await close()`，待动画结束再公告成功/更新背景，即使保存状态尚未退出也允许程序关闭。
- 路由式调用：供应商的`BizExampleDrawer`仅是适配器，`auto-open`、`close-on-request=false`；子路由原守卫确认允许后，父路由等待关闭动画再完成离开，保留未保存/审批意见确认及上传/提交防误关。
- 顶部头像打开全局[个人中心](personal-center.md)，窄抽屉变体与业务页无标签关联；主题为图标双态，不再有选择浮层。浏览器危险操作确认不是编辑器。

## 共享审批进度

`WorkflowProgress`使用本文件同源令牌：已办理正常亮度、未来弱化、当前强调、完整节点与箭头、不隐藏待办；草稿计划与真实引擎状态分开。供应商/申请/查询共用，详[状态边界](workflow-progress.md)。

## 验证

`npm test`、`npm run build`、`npm run test:tabs`、`npm run test:ui`及`npm run test:bizexample:drawer`、`npm run test:header`及`npm run test:progress`。UI验证使用本机Chrome与合成API，端口5178必须空闲，不触碰已有5176预览；包含共享token跨页面/抽屉生效、真实分页参数、全宽几何、全部管理表单右滑、忙碌禁关、手机暗色等。合成API不是引擎认证，复制替身不会改写用户系统剪贴板。

本机专用环境另有三账号供应商真实浏览器/DB/存储/引擎及六种系统列表的只读分页检查；私有凭证和启动脚本不随源码发布。不宣称生产或跨平台认证。
