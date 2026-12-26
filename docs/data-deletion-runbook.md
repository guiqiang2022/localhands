# LocalHands 用户数据删除操作手册

本手册供 LocalHands 项目所有者（隐私联系人，`guiqiang2022@gmail.com`）处理数据删除请求使用。公开说明见 `https://localhands.app/data-deletion`；隐私政策见 `https://localhands.app/privacy`。本手册是运营操作清单，不是法律意见。

## 责任与记录

- **负责人**：LocalHands 项目所有者。
- **收件箱**：`guiqiang2022@gmail.com`。只处理主题包含 `LocalHands data deletion request` 或内容明确的隐私请求。
- 使用单独的受限记录保存：收到日期、请求人联系邮箱、目标账户 UID、账户类型（匿名/注册/提供者）、验证方式、请求范围、完成日期、操作摘要、依法保留的内容及原因。不要在仓库、Git、分析工具或公开渠道保存请求邮件、密码、身份证明或完整数据副本。
- 在 30 天目标内完成已核实请求；无法完成时先告知原因和时间。处理期间如有疑问，先回复请求人，不要凭猜测批量删除。

## 1. 接收与核实

1. 请求人应使用账户关联邮箱发送邮件；匿名账户没有邮箱，应提供预订编号、提供者名称、日期或服务名称等可用于定位的信息。
2. 如果使用注册邮箱：用 Firebase Console → Authentication 按邮箱查 UID，核对请求来自该邮箱。若不能控制邮箱，不要删除；请请求人先用原登录方式登录或提供其他足够信息。
3. 匿名账户：核对请求中提供的预订编号/提供者名称等与后台记录匹配；不要凭单一姓名删除。必要时通过预订联系的邮箱/电话做额外核对，但不要在邮件里索要密码或验证码。
4. 明确请求范围（全部账户还是仅某项内容）。记录核实结果后继续。

## 2. 定位记录

项目：`localhands-70f5a`。使用 Firebase Console 或受信任的一次性 Admin SDK 维护脚本（服务账号最小权限、只使用正式项目、先只读查询和备份受影响文档）。

| 数据 | 位置 | 查找方式 |
|---|---|---|
| 用户资料 | Firestore `users/{uid}` | UID；匿名账户也可能有记录 |
| 提供者资料、服务、作品图路径、联系邮箱、服务位置 | Firestore `providers/{uid}`；`services[].workPhotoPath` | UID |
| 用户提交的预订 | Firestore `bookings` | `bookerId == uid` |
| 提供者收到的预订 | Firestore `bookings` | `providerId == uid` |
| 用户写的评价 | Firestore `reviews` | `bookerId == uid`；文档 ID = `bookingId` |
| 关于提供者服务的评价 | Firestore `reviews` | `providerId == uid` |
| 待处理预订时段锁 | Firestore `slotLocks` | 文档 ID `${providerId}__${date}__${period}`；字段 `bookingId` 关联 |
| 待处理预订预订者锁 | Firestore `bookerLocks` | 文档 ID `${bookerId}__${date}__${period}`；字段 `bookingId` 关联 |
| 提供者作品图 | Storage `providers/{uid}/work/` | 前缀列出对象，同时核对 `services[].workPhotoPath` |
| 预订工作对象照片 | Storage `bookings/{bookingId}/` | `bookings[].photoPath` |
| 评价成果照及 Before 副本 | Storage `reviews/{bookingId}/` | `reviews[].photoPaths`、`beforePhotoPath` |

先列出并导出将要修改/删除的文档与对象，确认 UID、计数和路径；不要仅凭邮箱模糊搜索结果删除。

## 3. 先处理仍有效的预订

- 预订者删除且仍有 `pending` 预订：先在应用内取消，或在维护流程中按现有 `cancelled` 规则更新预订，并删除对应的 `slotLocks` / `bookerLocks`（只删除 `bookingId` 与这笔预订匹配的锁，避免误释放其它预订的锁）。
- 提供者删除且仍有 `pending` 预订：先在应用内拒绝，或按现有 `declined` 规则处理并释放两个锁。
- 已确认、尚未到达的预订仍需要双方履行服务：不要直接删除提供者/预订者的账户后再留下无法服务的有效预订。先人工通知对方并协商改期或取消，再处理数据；如无法立即解决，向请求人说明需要保留的最小预订信息及原因。
- 已取消、拒绝、完成或过期的预订不再持有锁，不需要重建锁；可核对并清理 `bookingId` 匹配的孤立锁。

## 4. 删除或去标识化

### 自助资料与评价

- **提供者请求**：删除 `providers/{uid}` 及其中所有服务资料；删除该提供者服务的公开评价 `reviews`（`providerId == uid`），并从 Storage 删除这些评价的 `photoPaths` 和 `beforePhotoPath`。已不存在提供者文档时无需再更新评分聚合。
- **预订者请求**：删除 `users/{uid}`。其撰写的评价（`bookerId == uid`）应删除，并删除对应评价照片；若因为另一方服务记录确需保留评价事实，则移除可识别文字/姓名/照片并去标识化，不得继续公开可识别内容。
- **提供者删除的预订历史**：保留必要交易事实（例如日期、服务快照、状态、价格快照），把 `providerId` 替换为不可关联的删除占位值（例如 `deleted-provider-<随机值>`），并把快照中的提供者姓名等个人标识去标识化。不要删除预订者的联系方式来报复性删除另一方数据；这些是预订者数据，按预订者自己的请求处理。
- **预订者删除的预订历史**：对作为 `bookerId` 的预订，删除/清空 `contact` 中姓名、邮箱、电话、地址、门牌、留言，删除 `photoPath` 及对应工作对象照片，移除 `serviceLocation` 的精确坐标/地址，把 `bookerId` 换成不可关联的删除占位值（例如 `deleted-booker-<随机值>`）。可保留日期、状态、服务与价格快照等必要交易事实。
- **不得留下可反查的 PII**：检查备注 `note`、服务快照姓名、文件名和照片中可能包含的个人信息；如无法安全去标识化，删除该记录。

### 评分聚合

如果保留提供者但删除/去标识化某条仍计入评分的评价，必须在一个 Firestore 事务中更新该服务：

- `ratingSum = ratingSum - review.rating`
- `ratingCount = ratingCount - 1`
- `ratingAvg = ratingCount > 0 ? ratingSum / ratingCount : 0`
- 更新 `services[].updatedAt`（及提供者 `updatedAt`）

先检查结果不为负数，避免并发下重复扣减。不要只在 `reviews` 删除评价而留下旧聚合。

### Storage 与身份

1. 按表中列出并删除请求范围内的对象；删除后重新列出前缀/路径确认 404。已经合法发送给另一方的邮件附件或对方浏览器缓存的副本无法由我们收回，应如实告知。
2. 最后在 Firebase Authentication 删除对应用户 UID（`deleteUser` 或 Console 删除）。若账号是匿名账户，按 UID 删除；有多个认证提供者时删除整个 Firebase Auth 用户，而不是只删除某一个 provider。
3. 不要删除其他用户的数据或共享 Storage bucket 中不属于请求范围的对象。

## 5. 验证与回复

- Authentication：按 UID 查询无用户，按邮箱查询无结果。
- Firestore：`users/{uid}`、`providers/{uid}` 已不存在；搜索 `bookerId`/`providerId` 不再有原 UID；评价与照片引用已清除/去标识化；没有仍关联该用户的有效锁。
- Storage：`providers/{uid}/work/`、被删除的 `bookings/{bookingId}/` 或 `reviews/{bookingId}/` 无对象。
- 公开页面：提供者页面不再返回其资料，已删除评价不再显示；缓存与已发送邮件不属于可撤回范围，必要时向请求人说明。
- 向请求人发送完成邮件，记录完成日期和操作摘要。只保留处理请求所需的最小通信记录和法律要求保留的记录。

## 6. 保留例外

若必须保留某些内容（例如争议、欺诈/安全调查、法律义务），记录具体记录、法律/运营原因和复核日期；只保留必要字段，去除其余 PII，并在回复中向请求人说明。保留期限结束后继续完成删除。无法确定时先咨询适用法律专业人士，不要向请求人承诺超出实际能力的删除。
