# LocalHands — 邻里服务预订平台设计

日期：2026-12-24
状态：待产品负责人确认

## 1. 背景与目标

LocalHands 是一个双语、按地理位置发现邻里服务的预订平台。它让有手艺的邻居把自己的服务、价格、作品、服务范围和可服务时间说清楚，也让附近需要帮助的人按距离找到合适的提供者，并用日历约到一个明确的上午或下午。

平台只做撮合：不经手资金，不设支付账户。服务费由双方线下结算。平台负责的是**可信的供给信息、可预约时间、一次性锁定和双方邮件通知**。

成功的样子：

- 一位从未用过平台的邻居能在两分钟内填完服务资料并看到自己的日历。
- 一位预订者输入邮编或地址、距离和关键词后，能看到按距离升序的结果。
- 两个人同时抢同一个提供者的同一时段时，只有一个提交成功。
- 预订、确认到达时间、评价能在一个连续流程中完成，邮件发到正确的人，错误的人看不到对方的联系方式。

## 2. 当前基础与约束

- 技术栈已经确定为 **Next.js 16.5.3 App Router + React 19.3.1 + TypeScript + Tailwind CSS 4.3.3**。
- 工作目录是 Firebase 项目 `localhands-70f5a`。根目录已有 Firestore、Storage、Functions、App Hosting 配置。
- `web-app` 目前只有 `create-next-app` 脚手架；`dataconnect` 里是示例电影数据，不接入本设计。
- 已选择 **Firebase 全栈**：Firebase Authentication、Firestore、Cloud Storage、Cloud Functions for Firebase、Firebase App Hosting。
- 机器已有 Firebase CLI 16.0.1、Node 24+ 和 Java 17，可运行本地 Firebase Emulator 做自测。
- `firebase.json` 当前的 App Hosting `rootDir` 是 `/`，但 Next.js 应用实际在 `web-app/`；实施时需要把部署配置对齐到真实应用目录，不能影响本地运行。
- 真实 Google / Apple OAuth、Resend 邮件与 Google Geocoding 需要项目负责人提供或启用对应凭据。第一版必须能在**模拟器 + 测试适配器**下完整自测；密钥只是上线前置条件，不是开发阻塞项。

## 3. 范围

### In scope

- 中英文 UI，按浏览器语言自动选择，允许手动切换并记住选择。
- Google / Apple 登录；登录用户既可以是预订者，也可以零门槛注册为服务提供者。
- 提供者服务资料、服务类别/自定义服务、价格、地址定位、服务半径、工作日/周末可服务时间、作品照片和描述。
- 预订者按地址/邮编 + 公里数 + 关键词搜索；按真实直线距离从近到远显示；显示服务内容、价格和评分。
- 提供者详情、月历、可预约的上午/下午、创建预订表单、提供者确认到达时间、我的预订/收到的预订视图。
- 提交预订即锁时段：同一提供者同一时段只能有一单；同一预订者同一日期同一时段只能有一单。状态变化只由受认证的服务器 API 完成。
- 新预订邮件通知提供者（含预订者电话、门牌号/单元号、服务地址）；提供者确认后邮件通知预订者（含到达时间）。
- 已确认且服务时段已结束的预订，预订者可提交一次评价：1–5 星评分必填，文字与照片可选。
- 开发、单元测试、Firestore 模拟器集成测试、Playwright 真实浏览器端到端验证。

### Out of scope (v1)

- 线上支付、押金、退款、发票、平台抽成。
- 站内即时聊天、推送、短信、电话验证。
- 一位提供者发布多个服务；v1 一位提供者一个服务（可编辑）。
- 提供者身份审核、背景调查、保险、纠纷仲裁、平台担保。
- 已确认预订的改期/取消、退款规则、空位候补、重复预约。
- 用户提交内容的自动翻译。预定义服务类别会翻译；自定义标题/描述保持原文。
- 管理后台、数据导出、推荐算法、地图路线/驾车时间（只做直线距离）。

## 4. 方案选择

### 数据层

**A. Firestore + Cloud Functions（选用）**

- 适合“提交即锁”的短事务：Server API 用 Admin SDK 在一个 Firestore transaction 里同时检查并写入提供者时段锁、预订者时段锁和预订文档。
- 客户端只通过 Next.js Route Handlers 读写业务数据，Firestore 安全规则可以默认拒绝所有客户端直连，减少泄露手机号/门牌号的风险。
- 项目已有 Functions 与 App Hosting 骨架；邮件由 Firestore 触发的 Cloud Functions 发出，和预订写入解耦。
- 代价：地理搜索与关键字搜索先在应用层做内存过滤/排序。v1 面向本地小规模供给足够；数据量变大再提升为 geohash/搜索引擎。

**B. Data Connect for Firestore/PostgreSQL**

- 关系约束和 SQL 很整齐，但当前只有示例电影模型；需要重做 schema、生成 SDK、部署 PostgreSQL，且在 Data Connect 中做地理距离过滤并不直接。
- 不作为 v1，因为会明显增加上线面与未知数，却不能更快满足当前需求。

### 邮件

- 采用 Resend HTTP API（`RESEND_API_KEY` + 验证过的 `MAIL_FROM`），调用简单、无需维护 SMTP 连接。
- 本地/测试用 `MAIL_MODE=outbox`：邮件不离开机器，而是写入 Firestore `mailOutbox` 集合，测试可以直接断言收件人、主题和内容。凭据与 `MAIL_FROM` 就绪后切换 `resend`。
- 邮件模板中英文双语，按收件人保存的 locale 选择；两条必备邮件内容见 §8。

### 地址与距离

- Server-side `geocode(addressOrPostalCode)` 适配器：配置了 `GOOGLE_MAPS_API_KEY` 时调用 Google Geocoding API；本地开发无密钥时使用本地固定测试地点的地理编码适配器（不能伪装成真实生产地址服务）。
- 距离是 Haversine 球面直线距离（km），用于搜索结果和“是否在服务半径内”；不承诺驾车时长。
- 服务地址在提交预订时保存快照。搜索目的地区域和最终服务地址可以是同一个地址，也允许预订时确认/修改更精确的服务地址与门牌号/单元号。

## 5. 角色与权限

- **预订者 Booker**：任何登录账户默认具备预订能力。
- **提供者 Provider**：任何登录账户完成服务资料即成为提供者，不审核。`providers/{uid}` 存在即代表是提供者。
- 同一账户可以同时预订别人和为别人服务。“提供者视角”和“预订视角”是仪表盘的两个区域，不是互斥的账户类型。
- **访客**：可看落地页、搜索、提供者公开详情和评价；点击预订/发布服务先登录，登录后回到原路径。
- 提供者的公开信息不包含其登录邮箱、精确家庭地址、坐标。精确坐标和地址只在服务端用于计算距离/半径，受保护的 API 仅返回距离数字。**v1 不承诺抵抗距离三角定位**：反复用不同地址搜索仍可能逼近坐标；这里只保证不直接泄露记录中的地址和坐标，不把它宣传为位置匿名。
- 预订联系方式（预订者姓名、邮箱、电话、服务地址、门牌号/单元号）仅预订者和该单提供者可通过受认证 API 读取；不会出现在搜索响应里。

## 6. 核心业务规则

### 6.1 服务资料

- 类别从预定义列表选：`cleaning`（居家清洁）、`handyman`（维修安装）、`gardening`（园艺绿化）、`moving`（搬运帮手）、`painting`（粉刷修补）、`pet-care`（宠物照看）、`tutoring`（课业辅导）、`beauty`（美发美甲）、`cooking`（私厨上门）、`other`（自定义/其他）。
- `serviceTitle` 必填（2–80 字符）；`description` 必填（10–600 字符，即“简单描述”但足够让预订者理解服务）。`category === "other"` 时 `customCategory` 必填（2–40 字符），对外展示并参与关键词搜索；预定义类别时留空。
- `priceCents` 为整数且 1–10,000,000（即 0.01–100,000 元），保存 `currency: "CAD"`（默认市场为加拿大，可改配置）；前端按 locale 用 `Intl.NumberFormat` 显示。
- `workPhoto` 新建时必填，恰好一张；可替换。JPEG/PNG/WebP，最大 5 MB。图片存 Cloud Storage，Firestore 只存受控对象路径，API 返回图片代理 URL。
- 一个提供者只维护一个服务资料；修改会立即影响后续搜索和预订，但不改动已存在预订里的快照。
- `displayName`（对外名字，1–60 字符）和 `contactEmail`（必填有效邮箱，用于接收通知）可由用户填写；登录邮箱可预填。

### 6.2 地理位置

- 提供者需输入自己的邮编或家庭住址，服务器解析出坐标，失败则返回字段级错误。
- 提供者设 `serviceRadiusKm`，整数 1–100。
- 预订者搜索：地址或邮编必填 → 服务器解析坐标 → 客户端或服务器可校验地址；`searchRadiusKm` 1–100；关键词可选。
- 搜索结果必须同时满足：`distance(searchOrigin, providerLocation) <= searchRadiusKm` 且该距离 `<= provider.serviceRadiusKm`。
- 结果按 `distance` 升序。距离相同的稳定次序：评分高者优先，再按 providerId。显示一位小数：`1.2 km`；小于 0.1 显示 `0.1 km` 以内或 `<0.1 km`。
- 搜索关键词对预定义类别（中英文标签）、`customCategory`、服务标题、描述做大小写无关子串匹配；`q` 为空表示不限制服务。Trim 首尾空白。
- 地理编码适配器只接受默认 `APP_COUNTRY=CA` 内的结果（配置可改）；Google 返回结果按 API relevance 取第一个，接受 ROOFTOP / RANGE_INTERPOLATED / GEOMETRIC_CENTER / APPROXIMATE 并保存 `locationPrecision`，因此纯邮编的质心是合法结果；无结果/国家不符返回 `ADDRESS_NOT_FOUND`。测试适配器只解析固定测试地址，不冒充真实生产服务。

### 6.3 可服务时间与上午/下午

- 提供者分别设置 `weekday`（周一–周五）和 `weekend`（周六–周日）两个窗口：`enabled`、`start`、`end`，本地时间为 `HH:mm`，`end > start`。默认工作日 09:00–17:00，周末 10:00–16:00，均可关闭。
- 预订粒度固定为：
  - `morning` 上午窗口：**[08:00, 12:00)**
  - `afternoon` 下午窗口：**[13:00, 18:00)**
- 一个日期能预订某个 period，当且仅当：该日期的 dayType 对应窗口已启用，并且“提供者时窗 ∩ period 时窗”内至少存在一个 30 分钟粒度的到达时间。到达时间粒度为每 30 分钟（上午 08:00…11:30；下午 13:00…17:30）。
- 因此如果提供者设置从下午开始（例如 14:00–18:00），只有 afternoon 可订；上午不可订。若只覆盖上午早段，则只有 morning 可订；若跨中午，两者都可能可订。
- 日期是 **marketplace 本地日期字符串 `YYYY-MM-DD`**，不存 UTC 时间戳。默认 `APP_TIMEZONE=America/Toronto`，环境可改。今天及之后最多 90 天可预订。**当天预订需至少提前 60 分钟**（`BOOKING_LEAD_MINUTES`，可配置）：一个 30 分钟到达格点只有在其开始时间距当前时刻不少于 60 分钟时才有效。因此 11:15 时上午时段已经没有任何可用 arrival slot，不再可订；候选格点为空的 period 不可订。
- 月历按当前月份显示可翻月；过去日期禁用；无可用时段的日期不可选；每个可选日期展示可选的上午/下午。已被占用、已过或不足提前量的时段视为不可约（页面刷新/重新查询可见）。

### 6.4 预订与到达时间

- 预订必填：provider、date、period、服务地址 `address`、门牌/单元 `doorNumber`、联系电话 `phone`、通知邮箱 `email`、姓名 `bookerName`，可选备注（<=500）。
- 输入限制：phone 5–30 个字符（允许 +、空格、括号、横线），doorNumber 1–40，address 5–200，email 合法；不强制严格 E.164。
- 提交时服务端重新检查：登录有效；不能预订自己的服务；日期有效且未过；提供者存在；该日期的 dayType 窗口给出这个 period；按“当天至少提前 60 分钟”的规则到达时间候选集非空；最终服务地址能解析且距离不超过提供者半径；字段合法。
- 服务端在一个 Firestore transaction 中：
  1. 读提供者时段锁 `slotLocks/{providerId}__{date}__{period}`；存在 → 拒绝 `SLOT_TAKEN`。
  2. 读预订者时段锁 `bookerLocks/{bookerId}__{date}__{period}`；存在 → 拒绝 `BOOKER_BUSY`。
  3. 创建随机 ID 的 `bookings/{bookingId}`，状态 `pending`，保存服务快照（标题、类别、价格、币种、提供者名）、该 dayType 当天的完整可用窗口快照、联系方式快照、创建时间。
  4. 写两个锁文档，各记录 `bookingId`。
  事务冲突时 Firestore 自动重试；最终只有一个成功。API 返回 409 + 明确错误码，客户端显示：“这个时段刚被订走了”或“你在该时段已有一个预订”。
- 状态机：
  - `pending → confirmed`：仅该单提供者，必须提供 `arrivalTime`；仅当 `now < 该日期的 period 结束时刻` 时可确认；到达时间必须落在所订 period 和预订时保存的可用窗口交集内、按 30 分钟格点，并且严格晚于确认时刻。否则分别返回 `BOOKING_EXPIRED` / `NO_ARRIVAL_TIME_LEFT`。写入 `arrivalTime`、`confirmedAt`。
  - `pending → declined`：仅该单提供者，且 `now < 该日期的 period 结束时刻`；写 `declinedAt`，删除两个锁。
  - `pending → cancelled`：仅该单预订者，且 `now < 该日期的 period 开始时刻`；写 `cancelledAt`，删除两个锁。
  - `confirmed` 是终态；v1 不允许改期或取消。`declined`/`cancelled` 终态。未确认的预订永远不能评价。
- 超过 period 结束仍是 pending 的单不再可操作或评价；UI 以本地化方式显示为已过期。它是过去日期，保留的锁不会再挡住任何未来可订时段，因此不要求定时清理任务。
- “同一预订者同一时间只订一个提供者”的粒度是同一 `date + period`，即使两个服务相距很远也互斥。
- 提交预订后不做资金操作，页面和邮件明确“服务费线下支付给提供者”。

### 6.5 评价

- 只有该单的预订者可评价，且只有 `confirmed` 且该 date 的所订 period 已结束的预订可评价；每个 `bookingId` 最多一条，文档 ID 直接用 `bookingId`，并发提交只能成功一个。
- `rating` 必填整数 1–5。`comment` 可选（trim 后 0–1000 字符）；照片可选（0–3 张，每张 JPEG/PNG/WebP ≤ 5 MB）。只有评分、没有文字/照片是合法的。
- 提交成功存 `reviews/{bookingId}`：bookingId, providerId, bookerId, rating, comment, photoPaths, reviewerName, createdAt。照片通过受控上传 API 写入 Storage。
- 同一事务内更新 `providers/{providerId}` 的 `ratingSum`、`ratingCount`、`ratingAvg = ratingSum / ratingCount`（保留未舍入原值；显示时一位小数）。搜索卡片与详情显示平均分 + 评价数。
- 评价一经提交不可编辑/删除；v1 不做提供者回复。

## 7. 数据模型（Firestore）

所有时间戳用服务端 Timestamp；所有金额用整数分。集合名固定如下：

```text
users/{uid}
  uid, displayName, email, photoUrl, locale, phone?, createdAt, updatedAt

providers/{uid}
  uid, displayName, contactEmail, locale
  category, customCategory?, serviceTitle, description, priceCents, currency
  workPhotoPath, workPhotoContentType
  serviceLocation: { input, formattedAddress, lat, lng }
  locationPrecision: "ROOFTOP" | "RANGE_INTERPOLATED" | "GEOMETRIC_CENTER" | "APPROXIMATE"
  serviceRadiusKm
  availability: {
    weekday: { enabled, start, end },
    weekend: { enabled, start, end }
  }
  ratingSum, ratingCount, ratingAvg
  createdAt, updatedAt

bookings/{bookingId}                 // bookingId = crypto random UUID
  providerId, bookerId
  serviceSnapshot: { title, category, priceCents, currency, providerName }
  date, period, status
  availabilitySnapshot: { start, end }
  contact: { bookerName, email, phone, address, doorNumber, note? }
  serviceLocation: { lat, lng, formattedAddress }
  arrivalTime?, confirmedAt?, declinedAt?, cancelledAt?
  createdAt, updatedAt

slotLocks/{providerId}__{date}__{period}
  bookingId, providerId, bookerId, date, period, createdAt

bookerLocks/{bookerId}__{date}__{period}
  bookingId, providerId, bookerId, date, period, createdAt

reviews/{bookingId}
  bookingId, providerId, bookerId, rating, comment, photoPaths: string[],
  reviewerName, createdAt

mailOutbox/{autoId}                  // 仅在 MAIL_MODE=outbox 时写入，用于本地/测试
  kind: "booking-created" | "booking-confirmed", to, locale, subject, html, text,
  bookingId, createdAt
```

- 旧 `User`/`Movie`/`MovieMetadata`/`Review` Data Connect 示例不参与本应用；不迁移它们。
- `serviceLocation`/`contact` 永远不直接返回给公开 API。公开投影单独构造（白名单字段），不要 spreadsheet 式展开整个文档。

## 8. API 与通知

约定：浏览器拿 Firebase client SDK 登录后取 ID token，调用 `/api/*` 时带 `Authorization: Bearer <token>`。Server 用 Firebase Admin SDK `verifyIdToken`。错误统一 `{ error: { code, field? } }` + 合适 HTTP 状态码；短文案由客户端 locale 映射，不依赖服务器返回人类可读中文。

| 方法 | 路径 | 用途 |
|---|---|---|
| GET | `/api/me` | 当前用户 + 是否已有提供者资料；首次认证时 upsert 最小 `users/{uid}` |
| GET / PUT | `/api/provider/profile` | 提供者读取自己的全部资料 / multipart 新建或更新（文本+作品图） |
| GET | `/api/providers/[id]` | 公开详情 + 白名单评价列表；可带 `origin`（地址或邮编，服务端地理编码）计算距离；不接受客户端任意坐标 |
| GET | `/api/providers/[id]/availability?month=YYYY-MM` | 该月每天的 dayType 窗口、可订 period 及 booked 状态（不含任何联系人） |
| GET | `/api/search?address=&radiusKm=&q=` | 解析地址、过滤、按距离排序；返回 `{ origin, results }` |
| POST | `/api/bookings` | 认证创建预订并事务锁时段 |
| GET | `/api/bookings?role=booker\|provider` | 我的预订/收到的预订，含该角色可见的联系方式 |
| PATCH | `/api/bookings/[id]` | `{ action: "confirm", arrivalTime }` / `{ action: "decline" }` / `{ action: "cancel" }` |
| POST | `/api/bookings/[id]/review` | multipart 创建评价（rating 必填，comment、photos 可选）；事务更新评分聚合 |
| GET | `/api/images/[scope]/[...path]` | 公开作品图/评价图的对象流代理（仅允许约定前缀，防任意 Storage 读取） |

### 邮件（Cloud Functions）

- `mailBookingCreated`：`onDocumentCreated("bookings/{bookingId}")`，收件人 = 提供者 `contactEmail`，主题/正文按 `users/{providerId}.locale` 或默认英文。必须包含：预订者姓名、**电话、门牌号/单元号、服务地址**、服务标题、日期、上午/下午、状态提示、仪表盘链接，以及“服务费线下支付”。**不给提供者发送其他预订者的信息。**
- `mailBookingConfirmed`：`onDocumentUpdated("bookings/{bookingId}")`，仅当 `before.status !== "confirmed" && after.status === "confirmed"`，收件人 = 预订时的 `contact.email`，正文包含：提供者名字、服务标题、日期、时段、**确认到达时间**、仪表盘链接、线下付款提示。
- 非目标状态的更新/其他字段更新不得发邮件。邮件发送失败写 structured log；不阻塞已提交的预订/确认；本地 outbox 模式可完整断言。

## 9. 国际化与界面方向

### 国际化

- 文案放 `web-app/src/messages/en.json` 和 `zh.json`，按页面/语义命名空间组织；服务端错误只返回 code，由客户端本地化。
- 自动：首次请求读 `Accept-Language`，`zh-*` 用简体中文，其余回退 English；设置 `<html lang>` 为实际语言。
- 手动：页头语言切换写持久 cookie（如 `lh_locale=zh|en`），刷新后两套语言均生效；切换不丢当前搜索/预订路径。
- 日期、数字、价格、距离用 `Intl.*` 按 locale。时区始终按 marketplace 时区计算日期，不因浏览器时区漂移。
- 预定义类别名、状态、错误、空状态、按钮、aria-label 全部双语；用户生成的标题/描述/评价原文不翻译。
- 邮件正文也按收件人 locale 双语版本提供。

### 视觉方向（实现阶段细化）

主题取“**邻里街区图鉴 / neighbourhood field guide**”：不是通用 SaaS 卡墙。主色用墨蓝、冷纸白、信号黄和叶绿；标题用有个性的大号 grotesk（中文回退到系统中文黑体），版面左对齐、留白干净；用“围绕一个地址的半径圈/定位点”作为贯穿首屏、搜索和结果的图形母题。结果区像一本本地名录：横向条目、清晰价格牌、距离和评分对读，避免等大圆角卡片+渐变装饰。动效克制，交互反馈明确，支持 reduced motion，所有控件键盘可操作、焦点可见、字体对比达标。

页面：

1. `/` 首页：一句话价值主张 + 地理位置搜索（地址/邮编、半径、关键词）+ “发布你的手艺”入口。文案不声称担保、支付或背景审查。
2. `/search`：可分享的搜索参数；地址解析结果、结果数量、按距离升序条目；每条显示作品图、标题、类别/自定义、价格、均分/评价数、距离、简短描述。含加载、无结果、地址解析失败状态。
3. `/providers/[id]`：大图、服务标题/价格/描述/均分、月历与上午/下午选择、评价列表（文字/照片/仅评分）。未登录点预订 → `/sign-in?next=...`。
4. `/providers/[id]/book`（或等价的确认流程）：日期/时段摘要、联系信息表单、线下付款提示、提交成功状态。
5. `/dashboard`：预订者“我的预订”与提供者“收到的预订”两个切换视图（无提供者资料时显示“发布服务”CTA）。提供者待确认卡显示预订者电话、门牌号、服务地址、确认到达时间下拉和拒绝；预订者确认后显示到达时间与“写评价”CTA。
6. `/provider/onboarding`（已有资料时即编辑页）：服务类别/自定义标题、描述、价格、作品图、地址定位、服务半径、工作日/周末开关+时间范围；保存前有字段级校验，保存后看到日历预览。已登录无邮箱时提示补充通知邮箱。
7. `/sign-in`：Google / Apple 两个按钮；错误和加载态。仅本地模拟器环境显示开发用测试登录，生产构建不渲染。
8. 全局：页头/导航、语言切换、登录用户菜单、跳转保护、404/error 页面。

## 10. 安全、隐私与实现边界

- Firestore 安全规则默认拒绝一切客户端直接读写（本应用业务数据只经 Route Handlers + Admin SDK）；Cloud Storage 规则默认拒绝客户端直传/直读，图片由服务端校验后上传并经白名单图片代理返回。
- 所有 `/api` 写操作和私人读取都验 ID token；资源级授权（只有该单提供者能确认/拒绝，只有该单预订者能取消/评价）。
- 公开响应白名单：提供者 `displayName, category, customCategory, serviceTitle, description, priceCents, currency, workPhotoUrl, serviceRadiusKm, ratingAvg, ratingCount, uid`，评价 `rating, comment, photos, reviewerName, createdAt`；绝不返回 `contactEmail`、`serviceLocation`、`contact`、`phone`。API 不接受客户端直接传入任意坐标来查询单个提供者距离；距离由搜索地址解析结果或账户自己保存的地址在服务端计算。
- 文件名随机生成，不信任原始文件名；检查 MIME + 字节魔数 + 大小 + 数量；请求体大小受控。文本全量 trim，使用 React 默认转义，不渲染用户提供的 HTML；URL 仅来自自己的存储路径。
- 服务端重复校验所有客户端规则，客户端校验只为体验。
- 无支付模块、无收款账户、不采集银行卡。页面/邮件明确线下付款。
- 不记录密码；不手工处理 OAuth token，交给 Firebase Auth SDK。不把服务密钥写进客户端 bundle；`NEXT_PUBLIC_*` 只放 Firebase Web 配置中本来就公开的字段。

## 11. 环境配置

- `.env.example` 记录：`NEXT_PUBLIC_FIREBASE_API_KEY`、`NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN`、`NEXT_PUBLIC_FIREBASE_PROJECT_ID`、`NEXT_PUBLIC_FIREBASE_APP_ID`、`NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET`；仅 server 的 `GOOGLE_MAPS_API_KEY`/`RESEND_API_KEY`/`MAIL_FROM`/`MAIL_MODE`/`APP_TIMEZONE`/`APP_COUNTRY`/`BOOKING_LEAD_MINUTES`/`APP_BASE_URL`；Emulator 开关 `NEXT_PUBLIC_USE_EMULATORS` + `FIRESTORE_EMULATOR_HOST`/`FIREBASE_AUTH_EMULATOR_HOST`/`FIREBASE_STORAGE_EMULATOR_HOST`。
- Cloud Functions 的 Resend key 用 Secret Manager（`defineSecret`）绑定；不提交任何 `.env`。`apphosting.yaml` 只声明变量名/secret 引用，不含密钥值。
- `firebase.json` emulators 增加 auth/firestore/storage/functions；剧本/seed 脚本在测试时创建账号、服务者和测试地址坐标（地理编码测试适配器）。
- 更新 `web-app/README.md`：本地启动（Emulator + dev server）、创建测试数据、运行测试、配置真实 Google/Apple/Resend/Geocoding、部署到 App Hosting 的步骤。**未经用户明确同意不执行生产部署。**

## 12. 验证策略与验收映射

### 自动测试层次

- **单元测试（Vitest）**：时间窗与 period 推导（含下午开始只能下午）、30 分钟格点、日期/dayType、Haversine/半径过滤/排序/关键词、金额与表单校验、状态机、搜索响应白名单。纯函数不访问网络。
- **Firestore Emulator 集成测试**：真实 transaction 并发两个相同提供者时段请求 → 恰一个成功；同一预订者同时预订两个不同提供者 → 第二个 `BOOKER_BUSY`；拒绝/取消只释放对应锁；确认仅提供者可做且到时必须合法；非 pending 状态转换被拒；评价资格、唯一性与评分聚合；未认证/越权访问被拒。
- **函数测试**：触发条件（created 发提供者、confirmed transition 才发预订者）、收件人、中英文模板、字段完整、其他更新不发、outbox 捕获。 
- **Playwright 端到端**：启动真实 Next 应用 + Firebase Emulators + 测试地理编码；开发测试登录作为 Google/Apple 的本地替身。覆盖：中/英自动选择+手动切换 → 提供者注册含照片/半径/工作日周末时间 → 搜索地址+半径+关键词与排序 → 选择日期/上午下午 → 提交后时段锁 → 提供者收到含电话/门牌号的邮件并确认到达时间 → 预订者收到确认邮件、看到状态 → 同一时段第二次预订失败 → 提交带照片/文字评价及纯评分评价 → 评分出现在搜索结果。
- 每次交付前运行：TypeScript 类型检查、ESLint、单元/集成测试、Playwright 关键路径、`next build`；以真实输出为证据，不用“应该能跑”代替。

### 需求验收矩阵

| 需求 | 验收点 |
|---|---|
| 1 两种用户 | 同一账户可预订；任意账户完成资料后可发布服务；两个仪表盘区域 |
| 2 登录/邮箱 | Google/Apple 按钮走 Firebase Auth；提供者表单强制有效通知邮箱；缺凭据时本地开发登录不进入生产 UI |
| 3 服务类型/价格 | 预定义类别可选中英；`other` 必填自定义类别（2–40）并可搜索；价格 cents 正确保存/显示 |
| 4 服务地理范围 | 邮编或地址 → 坐标；1–100 km；无效地址字段错误；半径过滤含边界 |
| 5 有效时间 | 工作日/周末独立开关和窗口；end>start；月历反映；当天按 60 分钟提前量处理 |
| 6 作品照片+描述 | 新建必须 1 张合法图片+描述；上传/预览/保存/替换；图片代理能显示 |
| 7 地理搜索 | 地址/邮编 + 公里 + 关键词；必填/非法输入错误；guest 可用 |
| 8 结果排序与内容 | 同时满足搜索半径与提供者服务半径，距离升序；展示内容/价格/均分评价数 |
| 9 上午/下午 | 规则 §6.3；下午开始只显示下午；到达时间仅可选合法时段 |
| 10 评价 | 仅已完成确认的预订者可评；1–5 必填；可只有评分、或评分+文字+最多3图；每人每单一次；聚合更新 |
| 11 无资金 | 无支付 API/表单/银行卡；确认与邮件有线下支付提示 |
| 12 提交锁定+通知 | transaction 锁；新预订后该 slot 不可选/被拒；outbox 提供者邮件含电话、门牌号/地址 |
| 13 提供者确认 | 仅提供者；选到达时间；状态 confirmed；邮件给预订者含到达时间 |
| 14 预订者冲突 | 同 booker 同 date+period 跨提供者第二次 `BOOKER_BUSY` |
| 15 日历 | 月历翻月/禁用过去/显示可订上午下午/已订即不可用/键盘可操作 |

## 13. 交付顺序（批准后由 writing-plans 细化）

1. 领域纯函数与单元测试：时窗、距离、搜索、校验、状态规则。
2. Firebase Admin/Client 适配器、模拟器配置、认证、i18n 字典与全局布局。
3. 提供者资料/上传/可用日历 API + 搜索 API + 事务预订/确认/评价，配集成测试。
4. 前端首页/搜索/详情/日历/预订/仪表盘/资料页与完整交互，双语与可访问性。
5. 邮件 Cloud Functions + outbox 本地模式；端到端跑通并截图自查；构建与文档。
6. 请用户确认后再考虑真实凭据配置和部署。

## 14. 已定与留给实施者的决定

**已定（本设计）**：Firebase + Firestore 方案、一提供者一服务、上午/下午边界与 30 分钟到达格点、当天至少提前 60 分钟、确认/拒绝需在 period 结束前、取消需在 period 开始前、`other` 必填 `customCategory`、默认市场加拿大/CAD/America/Toronto、地理编码接受邮编质心等近似精度、只保证不直出地址/坐标而不抗距离三角定位、邮箱大小写不敏感展示但不改原值、取消/拒绝释放锁、仅评分评价合法、未确认不可评价、无线上支付。

**留给实施者**：具体组件/文件名、CSS 设计 token 的最终数值、文案润色、不改变语义的 API 字段名、测试替身内部结构、主色细节、分页/缓存实现、无关示例数据是否清理。
