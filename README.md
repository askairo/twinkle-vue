# ✦ Twinkle Vue

**Build something bright.** Twinkle 的独立前端工作空间。

Vue 3 / TypeScript / Vite / Tailwind CSS 4；自有 Twinkle 品牌与响应式布局，不包含公司账号、私有地址或演示密码。

## 已接入

- 工作台与登录页主题按钮：亮色/暗色/跟随系统，默认系统并本机记忆；共享页面、表格、表单、弹窗适配，BPMN保留浅色纸面和原图配色。详[主题说明](docs/theme.md)。

- 验证码、登录、身份恢复、服务菜单与权限。
- 人员、组织、岗位、角色、菜单、字典类型/值、系统配置的真实查询和增删改。菜单/部门支持树形表格、展开折叠、搜索保留可见祖先，父级选项分层并排除自身/后代；角色授权不新增级联，见[树形展示](docs/system-tree-views.md)。
- 私有文件上传、授权下载。
- 通用申请草稿、提交、单人/会审/或审模式及账号名单、上一/指定历史节点驳回、重新提交、作废、真实进度/每轮每人结果和审批历史。多人任一驳回整轮退回，重进新轮全员重审；首期账号逗号输入由服务端校验，不包含组织树搜索/加减签。
- 流程定义列表、BPMN可视化新建/查看/编辑、Vue属性面板、撤销/重做、导入/导出、本机隔离草稿与真实新版本部署（管理员权限）。未知结构解析警告会阻断保存/部署并保留原XML，不把可执行流程部署开放给普通用户。

状态均来自真实后端，没有 mock 成功统计或虚构审批按钮。任意后台组件路径不会被动态执行；新业务页面需注册前端组件并配置相应权限。

## 开发

Node 22.12+，推荐 Node 24 LTS。

```sh
npm ci
npm run dev
```

地址 `http://127.0.0.1:5173`。`.env.local` 可配置 `TWINKLE_API_TARGET`；默认 `/api` 代理到本机 8080，以后端实际端口为准。通过后端 `up` 启动时自动对齐代理目标。不要将密码和密钥放入 VITE_*。

BPMN本地草稿需设置非秘密`VITE_DRAFT_SCOPE`区分后端环境，切换代理目标/数据库时同步更换；缺失时禁用持久化但可编辑/导出。本机XML为明文，显式保存、账号/环境隔离、恢复确认，退出/401清理；不要存密钥或敏感资料。完整语义/限制见[设计器说明](docs/workflow-designer.md)。

管理员由后端首次初始化生成，初始密码只在后端忽略文件 `.twinkle/env.json`。Token 存在当前标签页 sessionStorage，401 清理会话；前端权限只管展示，后端必须核验方法和业务数据范围。

## 验证

```sh
npm test
npm run build
npm run test:e2e
npm run test:e2e -- --read-only
```

- 当前40项JSON/XML客户端、草稿/模型、树工具及主题测试；类型检查与构建通过，设计器按需加载chunk仍有约600kB提示。
- 主题11组真实Chrome合成交互运行`npm run test:theme`；生产构建与script-src self验证运行`npm run test:theme:production`，包含完整存储拒绝回退。
- 树形页面10组真实Chrome合成契约运行`npm run test:trees`；连接明确选定独立开发后端的只读检查为`npm run test:trees:live`，不写管理记录。
- 多人新增真实独立账号UI验证可运行`npm run test:multi:browser`（需显式TWINKLE_BACKEND_DIR及专用后端）。
- 13组真实Chrome/画布合成接口契约测试（不是引擎认证）；另7组真实设计器→Activiti场景，包括新版本、旧在途绑定、驳回/重提/跳过/历史、67表/迁移不变。分别运行`npm run test:designer`、`npm run test:designer:engine`，后者要求显式`TWINKLE_BACKEND_DIR`和守卫通过的专用13384环境。
- 隔离验证库上 7 组真实 Chrome 验证：登录、基础页面、配置增删改、文件往返、BPMN 部署、申请跳过/审批完成、移动布局。
- 主工作区只读模式验证登录、全部基础页面与 390px 导航，不创建业务数据。

写入模式要求正在运行的后端使用明确命名的 `_verify_` / `_accept_` 隔离库。`TWINKLE_BACKEND_DIR` 可指定非同级后端目录；测试需要本机 Chrome，结果位于忽略的 `.twinkle/evidence`。生产环境不得执行写入式测试。

## 部署

生产服务器应配置 index.html fallback、`/api` 反代、HTTPS 和 CSP；Vite proxy 仅用于开发。不要把开发进程或根数据库账号视为生产部署方案。

本次P1工作分支未自动提交/推送/合并或部署，不继承此前交付许可。第三方许可见licenses/及构建输出third-party-bpmn-notices.txt；bpmn-js要求保留可见bpmn.io标识，Twinkle品牌不代替这些声明。
