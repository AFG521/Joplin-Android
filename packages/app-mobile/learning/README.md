# CourseQuest（课证链）学习模块

CourseQuest 是基于 [Joplin Android](https://github.com/laurent22/joplin)（AGPL-3.0-or-later）定制构建的课堂证据链学习客户端。学习模块以 v0.5 方案为契约：所有学习结果（笔记、术语、知识卡片、问答、练习题、修正）都必须带可回溯的证据引用，没有证据时明确拒答，而不是让模型自由发挥。

## 模块结构

路径均相对 `packages/app-mobile/`：

- `learning/types.ts`：材料、证据、术语、知识卡片、练习题、问答、修正与任务的数据契约。
- `learning/api.ts`：`/v1` HTTP 客户端（JSON + 材料上传 multipart），统一超时、错误码与 `X-Request-Id`。
- `learning/state.ts`：学习状态、默认值、设置清洗与对外状态发布（`useSyncExternalStore`）。
- `learning/storage.ts`：本机持久化，数据目录 `<DocumentDirectoryPath>/learning/`，状态文件 `state.json`，待上传材料放 `inbox/`。
- `learning/service.ts`：采集队列、材料上传、`/v1/ingest` 提交、任务轮询、术语识别、卡片生成、问答、练习生成、证据获取与修正提交的统一业务入口。
- `learning/evidence.ts`：证据定位文案、问答/卡片/练习的证据门禁（`gateQaAnswer`、`gateResultEvidence` 等）与拒答语言。
- `learning/brand.ts`：品牌常量（CourseQuest / 课证链 / 上游 Joplin / AGPL-3.0-or-later / v0.5）。
- `components/screens/Learning/`：`LearningScreen.tsx` 及概览、采集、术语/卡片、练习、设置五个页签（`HomeTab`、`CaptureTab`、`CardsTab`、`PracticeTab`、`SettingsTab`）和证据弹层 `ui.tsx`。
- 入口集成：`root.tsx`（`Learning` 路由）、`components/SideMenuContent.tsx`（侧边栏入口）、`utils/appDefaultState.ts`（默认路由为 `Learning`）。

学习数据默认只保存在本机应用私有目录，不进入 Joplin 笔记同步；设置页提供“清除本机学习数据”。

## 后端接口契约

客户端默认请求 `{serverUrl}/v1`，请求头带 `Accept: application/json`、`X-API-Version: 1`、`X-Request-Id`，配置 token 时带 `Authorization: Bearer <token>`。错误响应按 `{ code, message | error | detail }` 解析。

| 方法与路径 | 请求 | 响应（客户端读取的字段） |
| --- | --- | --- |
| `GET /v1/health` | — | 任意 2xx JSON |
| `GET /v1/courses/{courseId}/lectures` | — | `Lecture[]` 或 `{ lectures: Lecture[] }` |
| `POST /v1/materials` | multipart：`file`、`course_id`、`lecture_id`、`material_type`（`audio` / `note` / `image` / `courseware` / `document`）、`source`、`consent_granted` | `material_id`（或 `id`）、`job_id`、`status` |
| `POST /v1/ingest` | `{ lecture_id, material_ids }` | `{ job_ids?, jobs?: [{ job_id, status, progress?, stage?, error? }] }` |
| `GET /v1/jobs/{jobId}` | — | `{ job?: Job }` 或 `Job`（`job_id`、`status`、`progress`、`stage`、`error`） |
| `POST /v1/terms/recognize` | `TermsRecognizeRequest`（见 `types.ts`） | `Term[]` 或 `{ terms: Term[] }` |
| `POST /v1/cards/generate` | `{ term_id, lecture_id }` | `card`（含 `card_id`/`term_id`）或任务信息 `{ job_id, status }` |
| `POST /v1/qa` | `QaRequest`：问题、讲次/课程与候选证据范围 | `QaAnswer`：`answer`、`citations`（`evidence_id` 等）、`refusal?`、`refusal_reason?`、`mode?` |
| `POST /v1/practice/generate` | `PracticeGenerateRequest` | `PracticeGenerateResponse`（`items`、`practice_id` 等） |
| `GET /v1/evidence/{evidenceId}` | — | `Evidence` 或 `{ evidence: Evidence }` |
| `POST /v1/corrections` | `CorrectionPayload` | `{ correction?: { version?, affected_ids?, correction_id? } }` |

证据 `evidence_id` 是全系统的引用锚点：录音片段定位到时间轴（`start_ms`/`end_ms`），课件定位到页码或 `slide_id`。证据弹层只接受真实存在的 `evidence_id`，获取失败时给出“证据不可用/已失效”提示，不伪造引用。问答门禁见 `learning/evidence.ts`：`refusal === true` 或存在 `refusal_reason`、且无有效引用时按拒答展示；卡片/练习/修正结果缺少证据时同样拦截，标明“证据不足（未核实）”。

## 采集与任务流程

1. 在“采集”页选择录音（expo-audio）、拍照/相册（react-native-image-picker）、文件（`@react-native-documents/picker` + `keepLocalCopy`）或直接写课堂笔记；材料先落本机并进入待上传队列。
2. 勾选“已获得录音/录像授权并告知用途”后才会自动上传；网络通过 `@react-native-community/netinfo` 监听，断网自动重试，单条材料最多 3 次，失败保留在队列中。上传成功后由服务端返回 `material_id`。
3. 点击“开始处理”调用 `POST /v1/ingest`，客户端每 2 秒轮询 `GET /v1/jobs/{jobId}`（最长 10 分钟，连续 3 次网络错误置失败），在“概览”页显示阶段进度，完成后刷新讲次数据。
4. 术语识别、卡片生成、问答、风格练习与修正传播分别按页签触发，所有显示结果先过证据门禁。

后端需保证：`/v1/ingest` 完成时间轴切分与证据入库；证据查询返回完整 `Evidence` 结构；普通问答只能引用本轮检索到的证据，证据不足时返回 `refusal: true` 或 `refusal_reason`；`/v1/corrections` 返回受影响对象列表以便客户端在修正后刷新关联术语/卡片/练习。

## 品牌与开源合规

- 应用名 `CourseQuest`，中文名“课证链”，图标为本项目自制的“打开的书 + 对勾”图案；Android `applicationId` 为 `com.coursequest.learning`，启动页/关于页均使用自有品牌，不以 Joplin 名称或图标作为产品标识。
- 本项目是 Joplin Android 的修改版，不是 Joplin 官方发布。按 AGPL-3.0-or-later 要求，分发 APK 时必须同时提供修改后的源代码、构建说明、原许可证与版权声明、上游项目致谢及第三方组件许可信息（仓库根目录 `LICENSE`、`OPEN_SOURCE.md`、`NOTICE.md`）。
- 上游文件大量保留 Joplin 自身的设置文案/链接（例如 ConfigScreen 中的 Joplin 帮助页），这些属于上游功能，未纳入学习模块。发布前如需完全不出现上游名称，应另行逐项清理，并同步更新开源声明。

## 构建与验证

本仓库当前在开发环境中只稀疏检出了 `packages/app-mobile`，且没有 `node_modules`、JDK 或 Android SDK，因此尚未进行 TypeScript 类型检查、单元测试与 APK 构建。完整构建步骤：

1. 使用完整仓库克隆（保留根目录 `package.json`、`.yarn/`、`yarn.lock` 与其他 workspace）。
2. 安装 JDK 17、Android SDK（platform 35 及对应 build-tools），确认 `JAVA_HOME`、`ANDROID_HOME` 已配置。
3. 在仓库根目录执行 `corepack enable`、`yarn install`，然后执行 `yarn workspace @joplin/app-mobile build` 生成移动端资源。
4. 连接 Android 真机/模拟器后执行 `yarn workspace @joplin/app-mobile android`，或在 `packages/app-mobile/android` 下执行 `./gradlew assembleDebug` 生成调试 APK。
5. 开发环境已有 Node.js 时，可用 `esbuild` 对 `learning/*.ts`、`components/screens/Learning/*.tsx` 做无类型语法检查；完整类型检查使用 `yarn workspace @joplin/app-mobile tsc`。
6. 真机/模拟器上核对：录音权限与后台录音通知、断网重试、证据弹层定位、问答拒答文案、设置页清除数据，以及应用名/图标/包名在桌面和应用信息页显示为 CourseQuest。

## 当前限制

- 录音转写、OCR、时间轴切分、证据检索、术语/卡片/练习生成与修正传播由后端完成，客户端负责采集、队列与证据约束展示。
- 默认服务器地址与 token 为空，首次使用需在“设置”页填写。
- 仅适配学习模块的自有后端 `/v1` 契约；与 Joplin 同步服务器、插件系统无关。
