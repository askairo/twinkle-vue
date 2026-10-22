# ✦ Twinkle Vue

**Build something bright.** Twinkle 的独立前端工作空间。

Vue 3 / TypeScript / Vite / Tailwind CSS 4；自有 Twinkle 品牌与响应式布局，不包含公司账号、私有地址或演示密码。

## 已接入

- 验证码、登录、身份恢复、服务菜单与权限。
- 人员、组织、岗位、角色、菜单、字典类型/值、系统配置的真实查询和增删改。
- 私有文件上传、授权下载。
- 通用申请草稿、提交、审批、上一/指定历史节点驳回、重新提交、作废、真实进度和审批历史。
- 流程定义列表与可信 BPMN 导入（管理员权限），不把可执行流程部署开放给普通用户。

状态均来自真实后端，没有 mock 成功统计或虚构审批按钮。任意后台组件路径不会被动态执行；新业务页面需注册前端组件并配置相应权限。

## 开发

Node 22.12+，推荐 Node 24 LTS。

```sh
npm ci
npm run dev
```

地址 `http://127.0.0.1:5173`。`.env.local` 可配置 `TWINKLE_API_TARGET`；默认 `/api` 代理到本机 8080，以后端实际端口为准。通过后端 `up` 启动时自动对齐代理目标。不要将密码和密钥放入 VITE_*。

管理员由后端首次初始化生成，初始密码只在后端忽略文件 `.twinkle/env.json`。Token 存在当前标签页 sessionStorage，401 清理会话；前端权限只管展示，后端必须核验方法和业务数据范围。

## 验证

```sh
npm test
npm run build
npm run test:e2e
npm run test:e2e -- --read-only
```

- 当前 6 项 HTTP 客户端单测，类型检查与构建通过。
- 隔离验证库上 7 组真实 Chrome 验证：登录、基础页面、配置增删改、文件往返、BPMN 部署、申请跳过/审批完成、移动布局。
- 主工作区只读模式验证登录、全部基础页面与 390px 导航，不创建业务数据。

写入模式要求正在运行的后端使用明确命名的 `_verify_` / `_accept_` 隔离库。`TWINKLE_BACKEND_DIR` 可指定非同级后端目录；测试需要本机 Chrome，结果位于忽略的 `.twinkle/evidence`。生产环境不得执行写入式测试。

## 部署

生产服务器应配置 index.html fallback、`/api` 反代、HTTPS 和 CSP；Vite proxy 仅用于开发。不要把开发进程或根数据库账号视为生产部署方案。

当前无远端提交或发布。第三方依赖保留各自版权和许可，Twinkle 品牌不代替这些声明。
