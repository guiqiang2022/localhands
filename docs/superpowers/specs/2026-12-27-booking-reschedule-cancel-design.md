# 预订改期与取消设计

日期：2026-12-27
状态：用户已选择“已确认改期后回到等待提供者确认”和“待确认/已确认开始前都可取消，取消前二次确认”

## 背景与目标

“我的预订”目前只允许预订者在开始前取消 `pending` 预订；已确认预订不能改期或取消，也没有改期/取消更新邮件。新增：

1. 预订者在“我的预订”里可修改未来预订的日期和上午/下午时段（`pending` 和 `confirmed` 均可，开始前）。
2. 预订者在开始前可取消 `pending` 或 `confirmed`；取消前必须二次确认。
3. 每次成功改期或取消都向服务提供者发送更新邮件；当前待确认取消也补上邮件。

## 业务规则

- 只有该预订的 `bookerId` 可以改期/取消；提供者或其他用户 403。
- 原预订的所选时段已经开始或结束（`now >= period.start`）时不能再改期/取消；状态不是 `pending`/`confirmed` 时拒绝。
- 新时间必须：是合法日期、在当前可预订日期范围、该服务当前可预约时段内且满足提前预订分钟数；同一时间原样“修改”拒绝。
- 改期在一个 Firestore transaction 内：
  - 读取 provider 及服务当前 availability，验证新时间；
  - 确认新 provider 时段锁与 booker 时段锁均未被占用；
  - 用新时间替换 `date`、`period`、`availabilitySnapshot`；
  - 删除旧 provider/booker 锁并创建新锁（保留同一 bookingId）；
  - 待确认预订保持 `pending`。
  - 已确认预订回到 `pending`，清空 `arrivalTime` 和 `confirmedAt`，提供者需在新时间重新选择到达时间确认。原确认邮件/到达时间不适用。
- 取消在一个事务内：`pending`/`confirmed` → `cancelled`，`arrivalTime` 清空（已确认需清），写 `cancelledAt`，删除两把原锁。取消不可撤销。
- 每次成功写操作递增预订的 `noticeSeq`（新预订初始 1）：`confirm`、`reschedule`、`cancel` 均写 `(old ?? 0) + 1`。它只用于通知幂等与测试，不显示给用户。

## UI

- 预订者卡片显示 “Change date or time” 和 “Cancel booking”（`canReschedule`/`canCancel` 为 true 时）。开始后、已取消/拒绝/过期不显示。
- 点击修改时间展开内嵌面板，复用现有可预约日历（新时间只选择可用日期/时段；当前已占用的原时段不会作为可选）。选中后点击 “Move booking to this time”；请求中禁用；成功后刷新列表，新时间/状态出现；服务器拒绝旧时段/锁冲突显示可操作错误并保留面板。
- 取消是二次确认：初次点击显示清楚提示 “取消后不可撤销，提供者会收到邮件”，按钮 “Keep booking” 和 “Yes, cancel booking”。仅确认按钮发 PATCH `{action:"cancel"}`。
- 已确认改期后卡片回到 Pending / “Waiting for your confirmation” 对提供者；“Arrival time” 显示未确认。提供者可照常从仪表盘选择新到达时间并确认。

## 邮件

新触发函数 `mailBookingProviderUpdate` 监听 `bookings/{bookingId}` 更新：

- `before.date !== after.date || before.period !== after.period` 且非取消：发送 `booking-rescheduled` 给提供者。邮件按提供者 locale（users/provider 的 locale 回退 provider.locale）发送，含服务、旧日期/时段、新日期/时段、预订者、需到仪表盘确认新时间；若旧状态为 confirmed，明确原确认不再适用。
- `before.status !== "cancelled" && after.status === "cancelled"`：发送 `booking-cancelled` 给提供者，含服务、原日期/时段、预订者、时段已释放。
- 失败（缺提供者 contactEmail、发送失败）只记录日志，不回滚预订变更。
- 现有 `booking-created`、`booking-confirmed` 保持；确认/改期/取消每次是不同 `noticeSeq`，邮件请求 `Idempotency-Key` 为 `${kind}:${bookingId}:${noticeSeq}`（旧数据无 seq 时保留旧 key 格式），保证 24 小时内多次改期/再次确认不会被错误去重。
- 邮件模板继续 HTML 转义；不把 booker 联系方式新增给提供者以外的收件人；更新邮件仅发提供者。

## 数据/接口兼容

`BookingRecord.noticeSeq?: number` 可选以兼容旧文档；`BookingView` 增 `canReschedule`；`BookingView.canCancel` 扩展为 booker + pending/confirmed + 开始前。PATCH `/api/bookings/{id}` 新 action `{action:"reschedule", date, period}` 与现有 confirm/decline/cancel 共用鉴权和事务。错误使用现有 `INVALID_TRANSITION`, `INVALID_INPUT`, `FORBIDDEN`, `CANCEL_TOO_LATE`, `DATE_IN_PAST`, `SLOT_NOT_OFFERED`, `SLOT_TAKEN`, `BOOKER_BUSY`, `BOOKING_EXPIRED` 等清晰 code；新增 `SAME_SLOT` / `RESCHEDULE_TOO_LATE` 仅如需要，UI 映射到可操作提示。Provider schedule/read paths unchanged apart from using new booking availabilitySnapshot.

## 验证

- 单元：schema 接受 reschedule 并拒绝 malformed；可用性/时间边界；邮件 builder 双语、旧/新时间、confirmed 重确认提示、cancel、HTML escape、resend idempotency 含 noticeSeq；outbox/trigger helper 判定。
- 集成（emulator Admin）：pending 改期成功、原子换锁旧释放新占用、冲突 `SLOT_TAKEN`/`BOOKER_BUSY` 原预订不变；confirmed 改期回 pending 清 arrival/confirmedAt；开始后拒绝；他人 403；取消 pending/confirmed 释放锁、arrival 清空；无效状态拒绝；flags/booking view 和 noticeSeq。
- E2E：配置 emulator functions；主流程验证 UI 改期成功、新时间/状态、提供者收到改期邮件并重新确认；取消二次确认后邮件、状态释放；不取消前不误发邮件、取消第一下不发请求、刷新正常。截图可能更新（不要复制含测试验证码/旧内容的无关文件）。全量 typecheck/lint/unit/build/integration/E2E；functions lint/test/build；部署 functions 与 App Hosting，线上只读 smoke。

## 后续修正（2026-12-27）

用户反馈“已过期”的预订也应能修改调整。当前“已过期”状态只出现在原时段已结束但仍为 `pending` 的预订。调整为：待确认预订（包括已过期）始终可以改期到未来有效且可预约的日期/时段，不再受原预订时段开始时间限制；改期仍原子换掉旧锁。已确认预订仍只允许在原时段开始前改期，取消规则不变（仍须开始前）。提供者更新邮件的 `booking-rescheduled` 分类与 `pending` 到 `pending` 的改期事件一致，无需额外邮件类型。
