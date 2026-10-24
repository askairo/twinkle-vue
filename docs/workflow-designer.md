# BPMN Studio（本地草稿）

## 技术与边界

固定bpmn-js18.31.1 / bpmn-moddle10.3.1，Vue3/Tailwind属性面板，无iframe、无Camunda/Zeebe执行属性provider。第三方许可见licenses/和构建输出third-party-bpmn-notices.txt；必须保留bpmn.io可见标识，不修改/遮挡。

定义列表支持查看、编辑为新版本、新建和本机草稿恢复。查看使用NavigatedViewer，不挂建模模块；新建/编辑使用Modeler及有限palette/context pad。支持用户任务/开始/结束/顺序连线、属性、撤销/重做、缩放、导入/导出。部署复用真实multipart接口，不使用缺少等价校验的旧字符串部署接口。没有新增表或后端权限。

新增有界多人模式：用户任务可选择会审/或审或业务表单指定方式，配置集合和元素变量；使用并行multiInstanceLoopCharacteristics和受支持的完成条件。新增多人申请模板绑定twinkleApplicationMulti、reviewers/approvers、reviewMember/approvalMember及task_review_mode/task_approval_mode。组合命令保留原有扩展并提供原子撤销，不能把改XML循环选项当作后端能力已经完成。

当前定义读取/编辑/部署均受activiti:definition:manage保护；只读模式不是向普通用户授予XML读取权限。前端不能替代后端授权/事务/可信表达式检查。

## 本机草稿配置与安全

配置.env.local：

```dotenv
VITE_API_BASE=/api
# Non-secret identity of the backend environment. Change on backend-target switches.
VITE_DRAFT_SCOPE=my-isolated-development
TWINKLE_API_TARGET=http://127.0.0.1:8080
```

VITE_DRAFT_SCOPE必须是非秘密、稳定且能区分后端环境的标签。换数据库/代理目标时必须改变标签，不能只换TWINKLE_API_TARGET后复用标签；前端无法自动识别服务端数据库。没有标签时禁用持久化，仍可绘图/导出，不假装已隔离。

- localStorage中一个环境/账号一个活动草稿，键同时包含前端origin、API base、环境标签与userId；不包含token或密码。不同标签页共享同环境草稿，不提供并发编辑/合并。
- 仅用户点击“保存本机草稿”时保存，XML为明文，不跨设备，不要包含密钥/敏感业务资料。不是服务端备份。
- 恢复时显示来源定义/版本/保存时间并确认，不静默覆盖。损坏、身份不匹配、超限、存储/配额失败均不报成功。未保存属性或编辑离开/关闭提醒；导出只生成下载，用户须确认浏览器保存成功。
- 明确退出前提醒导出，取消保留会话/草稿；确认退出或401清除当前上下文草稿/内存/凭据，401不被离开提示阻挡。其它标签页收到同账号/环境的撤销标记也退出，避免用旧身份重存；其它账号/环境不被删除。
- 浏览器拒绝删除时不能保证磁盘已擦除：显示警告、记录清理待办并禁止恢复，直到主动清除或清理站点存储。不把尝试删除说成成功。
- 清除草稿不删除引擎定义。部署成功后清除当前草稿；仅编辑或保存不会改变已部署版本。

## 保留角色字典与首节点约定

后端通用类保留workflow_role字典抽象角色并在启动/推进前赋值，可使用角色变量而非写死人员。服务端显式业务值优先于角色默认，不能开放客户端任意variables。当前已生成的多人任务名单按本轮快照不被动态字典刷新换人。

申请首节点在前端统一为src/api/workflowConstants.ts的TASK_APPLY_NODE，对应后端ProcessConstants.TASK_APPLY_NODE；显示名称可翻译，不能代替节点key。模板XML有固定契约值并由测试核对。

## XML与审批语义

XML接口走统一鉴权客户端（Bearer仅header）、有界流式2MiB、JSON/HTTP401一致处理；拒绝HTML、空XML、DOCTYPE/ENTITY。前端导入同等限额，后端仍有自身校验。

moddle对某些未知结构会警告后丢内容，不是天然任意XML保真。出现警告时切为无建模动作的viewer，禁止保存/部署，保留原始XML供原样下载；显示可能不完整，不能把它当“自动修复”。当前探针确认命名空间属性/部分通用嵌套extensionElements可保留；未支持的Activiti监听器必须补描述符/样例后再放行。不提供脚本/Java类配置入口。

process.id是流程Key；节点ID、名称、顺序、业务表单是不同概念。现有通用申请用数字formKey作为兼容序号，不能将它当业务表单ID；多位序号须一致补零，避免旧代码的字典序风险。不改历史版本或旧动态表单协议。

旧单人通用申请绑定twinkleApplication及applicant/reviewer/approver/skipReview；多人业务另用twinkleApplicationMulti及服务端集合/模式，首个申请任务为task_applicant_node。模板和现有定义可派生新版本；新建其它Key只创建定义，不自动接入新的业务模块。部署确认显示来源/Key及旧实例保留旧版本提示。

部署前仅认证无协作/池的单个可执行顺序流程：完整单入单出无环路径、唯一开始/结束、用户任务/办理人/有效不重复序号、DI。仅有界并行会审/或审多实例放行；串行/自定义循环、带事件定义/复杂网关仍不在认证内，即使从XML能显示也不能发布为已支持。连线条件是可信管理员高级配置；需确保实际变量/路径可执行，前端不构成表达式沙箱。

## 验证

```sh
npm test
npm run build
npm run test:designer
# Real-engine test: explicit owned isolated backend directory required.
# Set TWINKLE_BACKEND_DIR locally; never put credentials in VITE_* or command args.
npm run test:designer:engine
```

- Node测试覆盖JSON/XML客户端、本机草稿隔离/异常/清理、模型契约/未知结构与往返。
- test:designer使用真实Chrome/SVG/命令栈但拦截合成HTTP契约，明确不是引擎验收。固定5175且strictPort，结束关浏览器/服务器。
- test:designer:engine只接受13384、18141、twinkle_boot4_verify_专用环境与匹配运行元数据，真实读取/修改/部署、旧在途绑定、新版本驳回/重提/跳过/历史及表/迁移不变检查。配置/凭据仅本机忽略文件读取，不输出；不在原实例或生产运行。
- 原全链路test:e2e仍独立验证基础页面/文件/申请等回归，需要明确_verify_或_accept_库。

设计器按需懒加载；专业建模chunk约600kB（gzip约174kB），构建仍会给500kB提示，不通过调高阈值掩盖。更多扩展、复杂会签、全功能移动建模、服务端草稿或协作编辑另立范围。
