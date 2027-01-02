# LocalHands

LocalHands 是一个中英文双语的邻里服务预订平台：服务提供者发布服务、价格、作品照片、服务半径与可服务时间；预订者按地址、距离和关键词找到附近的服务，并按日历选择上午或下午。平台只负责撮合和通知，**服务费由双方线下结算**。

当前实现基于 **Next.js 16.5.3 App Router + React 19.3.1 + Tailwind CSS 4.3.3 + Firebase**（Authentication、Firestore、Cloud Storage、Cloud Functions for Firebase v2、App Hosting）。

- 产品/技术设计：[docs/superpowers/specs/2026-12-24-localhands-design.md](docs/superpowers/specs/2026-12-24-localhands-design.md)
- 实施计划：[docs/superpowers/plans/2026-12-24-localhands-implementation.md](docs/superpowers/plans/2026-12-24-localhands-implementation.md)
- 多服务提供者设计：[docs/superpowers/specs/2026-12-25-multi-service-provider-design.md](docs/superpowers/specs/2026-12-25-multi-service-provider-design.md)
- 预订与评价照片对比设计：[docs/superpowers/specs/2026-12-25-booking-review-photos-design.md](docs/superpowers/specs/2026-12-25-booking-review-photos-design.md)
- 上传图片 WebP 压缩设计：[docs/superpowers/specs/2026-12-26-webp-image-compression-design.md](docs/superpowers/specs/2026-12-26-webp-image-compression-design.md)

> 当前生产 App Hosting 后端为 `localhands-1`（GitHub 自动部署）：Google 登录、邮箱/密码登录、匿名登录、Firestore/Storage、Google Geocoding 与 Resend 邮件 Cloud Functions 已配置；Apple 登录入口暂时隐藏（等待付费 Apple Developer 账号），Facebook 登录代码已接入但由默认关闭的开关控制。本地测试使用 Firebase Emulator 和 outbox 邮件模式。

## 已实现的功能

- 登录入口：Google、邮箱/密码登录与注册、匿名登录（“以访客身份继续”）；Facebook 登录代码已接入，由默认关闭的 `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED` 控制，配置完成前不显示按钮；Apple 登录 UI 暂时隐藏，代码保留 provider 支持。匿名账号可搜索、预订、查看自己的预订并评价，但不能发布服务；点击发布/提供者入口会提示“请重新登录后发布服务”，服务端 `PUT /api/provider/profile` 也会以 `403 RELOGIN_REQUIRED` 拒绝匿名令牌。
- 提供者：一个账号发布 1–10 项服务，街坊资料可填写选填联系电话。所有服务共用一个“我的服务中心”；每项服务独立设置类别/自定义类别、标题、描述、价格、作品照片、1–100 km 服务半径、工作日/周末可预约时间与评分。服务费包含交通时间，不额外收费。
- 已发布手艺的提供者可在新的一级页面“服务请求 / Service requests”查看“收到的请求 / Requests for me”和“附近的请求 / Nearby requests”；导航入口只向提供者显示，仪表盘保留“我的预订”和“我的询价”。尚未发布手艺的注册用户和匿名访客看不到服务请求入口。
- 搜索 Nearby services 结果为 0 时，登录用户可以“发布询价需求 / Post a quote request”：填写需求、联系信息、服务地址、预算（CAD）、工作日/周末可上门时段和可选工作对象照片。用户可在仪表盘“我的询价”查看/关闭需求并比较报价，选择一份报价后双方才会看到联系方式；不会自动创建预订或收款。提供者在“服务请求”页面的“附近的请求”看到其所有服务中最大服务半径内（按服务中心直线距离）的开放需求及发布者的期望上门时段，可提交/更新一份报价。API 使用独立 `quoteRequests/{id}` 与 `quotes/{providerId}` 集合，照片访问需要认证。
- “发布手艺 / Offer your skills”页面底部提供“分享我的主页 / Share your page”卡片（已有提供者资料时显示，首次保存后立即出现）：显示并复制自己的公开主页链接 `/providers/{uid}`，可打开 Facebook、WhatsApp、X 官方分享页；支持的浏览器还提供系统 Web Share 按钮。仪表盘不显示这张卡片。
- 预订者：按地址/邮编、距离与关键词搜索；每条结果是具体服务，同时满足“搜索半径”和该服务的半径，按直线距离升序，显示服务内容、价格、该服务的平均评分与评价数。
- 从搜索结果进入提供者页时直接展示所点服务的照片、描述、价格、评分和日历，该提供者的其他服务默认折叠在“查看其他服务”入口中；直达提供者页仍显示完整服务列表。
- 可预约日历：月历按所选服务的可预约时间计算，当天至少提前 60 分钟；已被任意服务占用的提供者/日期/时段在所有服务的日历上都会变为不可选。
- 原子预订锁：同一提供者在同一日期/时段只能成功一单（不论选择哪项服务）；同一预订者同一日期/时段只能持有一个预订（Firestore transaction + 两个确定性锁文档）。预订快照保留所选服务的标题、类别、价格与时间窗。
- 提供者确认到达时间、预订者取消、提供者拒绝；取消/拒绝释放锁。预订者可将待确认预订（包括已显示“已过期”的请求）改到新的可预约日期/时段；已确认预订可在原时段开始前改期。改期原子换锁，已确认改期后回到待确认、清空原到达时间，由提供者重新确认。待确认和已确认预订都可在开始前取消，取消前需二次确认；已取消不可恢复。
- 提供者确认接单后，下单者“我的预订”卡片显示服务提供者的名称、联系邮箱（mailto 链接）及选填联系电话（tel 链接）；待确认、已过期、已取消或已拒绝时不显示该联系区。电话不会出现在公开提供者页面。
- 新预订邮件给提供者，包含预订者姓名、电话、门牌号/单元、服务地址；预订者还可选择附上一张工作对象照片，邮件会提示有照片并引导到仪表盘查看；确认后邮件给预订者，包含确认到达时间；预订者改期或取消后邮件通知提供者，包含原/新时间或已释放时段；所有邮件都提示线下付款。
- 已确认且服务时段结束后的预订可评价：1–5 星必填，文字可选、一张成果照片可选；只有评分也合法；每单只能评价一次，并只更新该预订所选服务的评分聚合。若预订有工作对象照片且评价有成果照片，公开评价会并排展示“之前 / 之后”对比。
- 提交评价时默认勾选“同时分享到 Facebook”，可取消；评价保存成功后自动打开 Facebook 分享窗口，由用户确认或取消，分享链接只指向公开的提供者服务评价页面。该流程不需要 Facebook 登录授权或发布权限。
- JPEG/PNG/WebP 上传经服务端魔数、类型、大小检查（原始文件 ≤5 MB，像素数 ≤4000 万）；每个新上传图片在写入 Storage 前由 sharp 自动旋转、去除 EXIF/GPS 等元数据并统一压缩为 **WebP ≤1 MB**（提供者作品图、预订工作对象照片、评价成果照及前照副本均包含）。旧 jpg/png/webp 对象保留并继续读取。原始预订照片只允许预订双方经鉴权接口查看，评价发布后公开评价只通过检查评价文档存在性的路由读取图片。
- 所有 UI、表单错误、状态、日期与邮件均支持 English / 简体中文；首次访问按 `Accept-Language` 自动选择，手动切换写入 cookie。
- 公开法律页面：`/privacy`（隐私政策）和 `/data-deletion`（用户数据删除说明），支持英文/简体中文，页脚有链接。`/data-deletion` 可直接填写为 Google Play 的“用户数据删除”网址：页面顶部列明通过邮箱请求删除账号的步骤、会删除的数据以及明确的保留期限（基本预订事实/去标识化评价内容最多 24 个月，备份和日志最多 90 天，法律要求另有期限），并写明 LocalHands 名称和联系邮箱。
- Firestore 与 Storage 安全规则默认拒绝所有客户端直连；业务数据只通过 `/api/*`（Admin SDK）访问，公开响应使用字段白名单。

## 本地环境要求

- Node.js 24+（本机验证用 25.2.1）
- npm 11+
- Firebase CLI 16（本机 `firebase --version` = 16.0.1）
- **JDK 25**：Firebase CLI 16 的 Emulator（Auth/Firestore/Storage/Functions）要求 Java 25+。系统原有 JDK 17 不够；本机已放置一份 Temurin 25 到 `C:\LocalHands\.tools\jdk25\jdk-25.0.5.1+2`，运行 Emulator 前设置 `JAVA_HOME` 并把 `bin` 加进 `PATH`（或安装自己的 JDK 25）。
- 第一次跑 Playwright 需要浏览器：`npx playwright install chromium`（本机已安装 Chromium Headless Shell 161）。

## 本地启动（Emulator + Next dev）

### 1. 安装依赖并构建函数

```powershell
cd C:\LocalHands\web-app
npm install
npm --prefix C:\LocalHands\functions install
npm --prefix C:\LocalHands\functions run build
```

### 2. 准备本地环境变量

复制 [.env.example](.env.example) 为 `.env.local`，并在本地把以下值设为模拟器/演示值（真实项目值见该文件的注释）：

```dotenv
NEXT_PUBLIC_USE_EMULATORS=1
NEXT_PUBLIC_FIREBASE_API_KEY=demo-api-key
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=demo-localhands.firebaseapp.com
NEXT_PUBLIC_FIREBASE_PROJECT_ID=demo-localhands
NEXT_PUBLIC_FIREBASE_APP_ID=1:000000000000:web:0000000000000000000000
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=demo-localhands.firebasestorage.app
NEXT_PUBLIC_FIREBASE_AUTH_EMULATOR_URL=http://127.0.0.1:9099
GCLOUD_PROJECT=demo-localhands
FIREBASE_PROJECT_ID=demo-localhands
FIREBASE_STORAGE_BUCKET=demo-localhands.firebasestorage.app
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080
FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099
FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199
APP_TIMEZONE=America/Toronto
APP_COUNTRY=CA
BOOKING_LEAD_MINUTES=60
APP_BASE_URL=http://127.0.0.1:3000
GEOCODER_MODE=fixture
MAIL_MODE=outbox
```

`.env.local` 不提交。Emulator 项目固定为 `demo-localhands`，不会碰真实 Firebase 项目。

### 3. 两个终端分别启动

终端 A（仓库根目录，启动 Auth/Firestore/Storage/Functions 模拟器；outbox 模式让邮件只写入本地 Firestore `mailOutbox`）：

```powershell
cd C:\LocalHands
$env:JAVA_HOME = "C:\LocalHands\.tools\jdk25\jdk-25.0.5.1+2"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:MAIL_MODE = "outbox"
$env:APP_BASE_URL = "http://127.0.0.1:3000"
firebase emulators:start --only auth,firestore,storage,functions --project demo-localhands
```

终端 B（Next dev）：

```powershell
cd C:\LocalHands\web-app
npm run dev
```

打开 http://127.0.0.1:3000 。

### 4. 本地测试账号

邮箱/密码登录表单在所有环境显示。Emulator 下可以先通过 Auth Emulator REST 创建一个测试账号（PowerShell）：

```powershell
$body = @{ email = "maya@example.com"; password = "LocalHands-test-123"; returnSecureToken = $true } | ConvertTo-Json
Invoke-RestMethod -Method Post -ContentType "application/json" -Body $body `
  -Uri "http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-api-key"
```

然后在 `/sign-in` 使用邮箱和密码登录，或在页面上直接切换到注册模式创建账号。也可以点击 “Continue as guest / 以访客身份继续” 体验匿名登录。

### 本地地理编码演示地址

`GEOCODER_MODE=fixture` 只认识以下固定测试地点（真实生产请配置 Google Geocoding）：

- `M5V 2T6`（多伦多市中心邮编质心）
- `M5B 2H1`
- `123 King St W, Toronto, ON`
- `456 Queen St W, Toronto, ON`

这些是演示 fixture，不是生产级地址服务。

### 本地 Outbox 邮件

`MAIL_MODE=outbox` 时，Cloud Functions 不调用 Resend，而是在 Firestore `mailOutbox` 写入包含 `kind`、`bookingId`、`to`、`subject`、`html`、`text`、`createdAt`（有通知序号时还有 `noticeSeq`）的文档，供本地/自动测试断言。生产使用 Resend HTTP API + Secret Manager。

## 测试与验证

在 `C:\LocalHands\web-app`：

```powershell
npm run typecheck
npm run lint
npm test
npm run build
```

函数测试与构建：

```powershell
npm --prefix C:\LocalHands\functions test
npm --prefix C:\LocalHands\functions run typecheck
npm --prefix C:\LocalHands\functions run lint
npm --prefix C:\LocalHands\functions run build
```

集成测试（真实 Firestore/Auth/Storage Emulator；并发锁、时区、越权、评分聚合等）——从仓库根目录运行：

```powershell
$env:JAVA_HOME = "C:\LocalHands\.tools\jdk25\jdk-25.0.5.1+2"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
firebase emulators:exec --only auth,firestore,storage --project demo-localhands `
  "npm --prefix web-app run test:integration"
```

端到端 Playwright（真实 Next 应用 + Auth/Firestore/Storage/Functions Emulator + outbox；4 个用例覆盖中英文自动切换/手动切换、邮箱注册登录、匿名限制与重新登录、提供者注册、搜索、日历、预订、双锁冲突、确认、两封邮件、评价与移动端布局）：

```powershell
$env:JAVA_HOME = "C:\LocalHands\.tools\jdk25\jdk-25.0.5.1+2"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$env:MAIL_MODE = "outbox"
$env:APP_BASE_URL = "http://127.0.0.1:3000"
firebase emulators:exec --only auth,firestore,storage,functions --project demo-localhands `
  "npm --prefix web-app run test:e2e"
```

端到端截图写到 `test-results/qa/`（被 gitignore；每次运行重新生成）。Functions Emulator 在 outbox 模式仍可能尝试读取 `RESEND_API_KEY` 并打印 Secret Manager 警告，这不影响 outbox 投递；如需消除警告，可在本地 `functions/.secret.local` 放入任意占位值。

## 关键实现约定

- 默认市场：`APP_TIMEZONE=America/Toronto`、`APP_COUNTRY=CA`、币种 `CAD`。时区只影响日期/时段判断，日期以 `YYYY-MM-DD` 字符串保存。
- 上午 `[08:00,12:00)`、下午 `[13:00,18:00)`；到达时间 30 分钟格点；当天到达候选时间需至少提前 `BOOKING_LEAD_MINUTES`（默认 60）分钟。
- 提供者确认/拒绝只能在预约时段结束前；预订者可把待确认预订（包括已过期请求）改到未来可预约时间，已确认预订可在原时段开始前改期（已确认改期后回到待确认并需重新选择到达时间确认）；预订者可在开始前取消待确认/已确认预订（界面需二次确认）；同一提供者同一日期+时段只能有一个 pending/confirmed 预订（提供者锁跨服务共享 + 预订者锁）。
- 评价：仅该单预订者、仅 `confirmed` 且所订时段结束后可提交；评分必填整数 1–5；评论 ≤1000 字；最多 1 张成果照片、每张 ≤5 MB；每单仅一次；评分/评价数按服务独立统计。旧评价若历史数据已有 2–3 张照片仍全部显示。
- 公开 API 永不返回提供者邮箱、精确地址/坐标、手机号或预订联系方式。距离是直线距离（km），按 0.1 km 显示；v1 只保证不直出地址/坐标，不承诺抗距离三角定位。
- Firestore 规则与 Storage 规则全部拒绝客户端直连；上传和图片读取都走服务端 Route Handler：`/api/images/...` 只服务提供者作品图，评价图片经 `/api/reviews/[id]/photo`（评价文档存在才可读），预订原图经需要登录且仅预订者/提供者可见的 `/api/bookings/[id]/photo`。
- multipart 请求在解析前按有界流读取请求体（资料 28 MiB、预订 6 MiB、评价 17 MiB），超限返回 `413 PAYLOAD_TOO_LARGE`；资料保存可包含多项服务的作品图，预订最多一张工作对象照片，评价最多一张成果照片；之后仍逐张检查 5 MB 上限、类型和魔数，并拒绝超过 4000 万像素的解码尺寸。每个新图由 sharp 只解码一次到内存原图，再转换为 WebP（最长边 ≤2048、输出 ≤1 MiB；必要时逐级降低质量/缩小尺寸）后写入 Storage。一次保存的新增作品图客户端预先限制为合计 ≤25 MiB；更大的合法组合可先保存当前服务，再编辑并分批添加其余服务/照片，服务器仍以 28 MiB 为硬上限。资料保存使用 `revision` 乐观并发和服务器签发的服务 ID，防止覆盖并发编辑或复活已删除的服务。
- 登录后会把当前 UI 语言写回 `users.locale`；手动切换会同时同步 `users` 与已有的 `providers` 记录，预订创建邮件按提供者当前语言发送，确认邮件按预订者当前语言发送。
- 登录后的 `next` 跳转只接受同源相对路径，拒绝协议相对 URL、反斜杠与其编码变体，避免开放重定向。
- 服务端从已验证 ID token 的 `firebase.sign_in_provider === "anonymous"` 识别匿名账号；匿名令牌仍可通过普通 `requireUser` 预订/评价，但 `PUT /api/provider/profile` 使用 `requireNonAnonymousUser` 并在读取上传前返回 `403 RELOGIN_REQUIRED`。
- 无线上支付、退款、抽成；无管理后台、聊天、身份审核。待确认预订（含已过期）可改期；已确认预订仅原时段开始前可改期；取消仅限开始前的待确认/已确认预订；已取消不可恢复。完整范围见设计文档。

## 启用真实服务（生产上线前）

以下为生产环境配置记录。Firebase 项目、Google 登录、邮箱/密码登录、匿名登录、Firestore/Storage 规则、Google Geocoding、Resend 邮件函数与 App Hosting 已配置；Apple 登录入口暂时隐藏，Facebook 登录代码已接入但默认关闭，需按 [Facebook 配置步骤](docs/facebook-integration-setup.md) 完成 Meta 和 Firebase 控制台设置后开启：

1. **Firebase 项目**：`.firebaserc` 指向 `localhands-70f5a`。给项目启用 Blaze 计划（App Hosting 必需）并启用 Authentication。
2. **登录方式**：在 Firebase Console → Authentication → Sign-in method 启用 Google、Email/Password、Anonymous；给 App Hosting 域名与 `localhost` 加入 Authorized domains。Facebook 需要 Meta 应用和 Firebase Facebook provider，回调地址为 `https://localhands-70f5a.firebaseapp.com/__/auth/handler`；完成后把 `apphosting.yaml` 的 `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED` 改为 `"1"` 并重新发布。Apple 登录入口暂时不显示，等付费 Apple Developer 账号配置好 Service ID / Team ID / Key ID / 私钥后再恢复。
3. **Web SDK 配置**：把真实 `NEXT_PUBLIC_FIREBASE_*` 写入 App Hosting 环境或 `web-app/.env.local`；`NEXT_PUBLIC_USE_EMULATORS=0`。
4. **地址 → 坐标**：启用 Google Maps Geocoding API，设置 `GEOCODER_MODE=google`、`GOOGLE_MAPS_API_KEY`（建议限制为该 API），保持 `APP_COUNTRY=CA` 或改成目标国家。
5. **邮件**：Resend API Key 已通过 Secret Manager 的 `RESEND_API_KEY` 绑定到 `mailBookingCreated` / `mailBookingConfirmed` / `mailBookingProviderUpdate`；Functions 使用已验证的发件域 `bookings@localhands.app`、`APP_BASE_URL=https://localhands.app`、`MAIL_MODE=resend`。
6. **App Hosting**：GitHub 后端 `localhands-1` 已连接 `guiqiang2022/localhands` 的 `main` 分支，根目录 `/`，站点为 `https://localhands.app`（默认地址 `https://localhands-1--localhands-70f5a.us-central1.hosted.app` 也可访问）。生产环境变量与 Secret 引用已写入 [apphosting.yaml](apphosting.yaml)。本地 CLI 配置的 `firebase.json` `apphosting.rootDir` 为 `/web-app`、`backendId` 为 `localhands-1`。Secret 授权示例：

   ```powershell
   firebase apphosting:secrets:set GOOGLE_MAPS_API_KEY
   firebase apphosting:secrets:grantaccess GOOGLE_MAPS_API_KEY --backend localhands-1
   ```

7. **发布**：App Hosting 通过 GitHub `main` 推送自动发布；Functions 通过 `firebase deploy --only functions` 单独部署，`mailBookingCreated`、`mailBookingConfirmed` 与 `mailBookingProviderUpdate` 需一起部署并保持 `resend` 模式。

## 界面预览

以下截图由通过的真实浏览器 E2E 流程生成（测试使用 fixture 作品图与 `demo-localhands` 模拟器数据）：

![LocalHands 首页](docs/screenshots/desktop-home.png)

![Google、邮箱/密码和匿名访客登录入口](docs/screenshots/desktop-sign-in.png)

![按距离排序的搜索结果及评分](docs/screenshots/desktop-search-rated.png)

![从搜索进入后聚焦所选服务、折叠其他服务及共享日历](docs/screenshots/desktop-provider-calendar.png)

![提供者收到的预订、联系方式与工作对象照片](docs/screenshots/desktop-provider-dashboard.png)

![完成服务后的 Before / After 评价对比](docs/screenshots/desktop-review-comparison.png)

<img src="docs/screenshots/mobile-home.png" alt="移动端首页" width="260" /> <img src="docs/screenshots/mobile-sign-in.png" alt="移动端邮箱与匿名登录入口" width="260" /> <img src="docs/screenshots/mobile-provider-calendar.png" alt="移动端日历及照片对比" width="260" /> <img src="docs/screenshots/mobile-provider-search-focus.png" alt="搜索进入时聚焦所选服务" width="260" /> <img src="docs/screenshots/mobile-provider-form.png" alt="移动端多服务工作表单" width="260" /> <img src="docs/screenshots/mobile-dashboard.png" alt="移动端预订与工作对象照片" width="260" />

## API 概览

| 路由 | 作用 |
|---|---|
| `GET/PATCH /api/me` | 当前用户、首次 upsert、保存语言 |
| `GET/PUT /api/provider/profile` | 自己的资料与多项服务 / multipart + `revision` 新建更新（`photo:<clientKey>` 作品图） |
| `GET /api/providers/[id]` | 公开提供者 + 服务列表 + 评价；`?origin=` 计算距离。服务选择由公开页面读取 `?service=` 完成 |
| `GET /api/providers/[id]/availability?serviceId=...&month=YYYY-MM` | 所选服务的可预约日历，跨服务共享已占用时段（公开字段） |
| `GET /api/search?address=&radiusKm=&q=` | 地址解析、双半径过滤、距离排序 |
| `GET/POST /api/bookings` | 我的预订/收到的预订、按 `serviceId` 创建预订（事务双锁）；带照片时使用 multipart `photo`（单张 ≤5 MB，保存为 WebP ≤1 MB） |
| `GET /api/bookings/[id]/photo` | 预订者或提供者读取订单的私有工作对象照片 |
| `PATCH /api/bookings/[id]` | `confirm` / `decline` / `cancel` / `reschedule`（`date` + `period`） |
| `POST /api/bookings/[id]/review` | multipart 评分 + 可选点评 + 可选 1 张成果照片（压缩为 WebP ≤1 MB）；前照副本仅在成果照存在时公开 |
| `GET /api/reviews/[id]/photo?kind=before\|result&index=0` | 已提交评价的公开照片（成果照或前照副本，经清洗） |
| `GET /api/images/[...path]` | 提供者作品图白名单代理（不再直接服务评价或预订私有路径） |

## 主要代码位置

- `src/app/`：页面与 Route Handlers；`src/components/`：UI 组件
- `src/lib/domain/`：时区/可预约计算、距离与搜索、校验、图片魔数等纯函数
- `src/lib/server/`：Admin SDK、鉴权、搜索/提供者/预订/评价/存储服务
- `src/messages/en.ts`、`zh.ts`：类型约束的双语字典
- `tests/unit/`、`tests/integration/`、`tests/e2e/`：Vitest 单元、Emulator 集成、Playwright
- `../functions/src/mail/`：中英文邮件模板、Resend/outbox；`../functions/src/index.ts`：Firestore 触发的三个 Cloud Functions
- `../firestore.rules`、`../storage.rules`：默认拒绝客户端直连
