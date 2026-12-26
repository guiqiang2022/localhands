# 已确认预订显示提供者联系方式设计

日期：2026-12-27

## 目标与规则

用户要求：服务提供者确认接单后，在下单者“我的预订”页面显示服务提供者联系方式，方便后续沟通。

当前提供者资料只有名称和 `contactEmail`（没有电话字段），因此只显示提供者名称及可点击 `mailto:` 邮箱链接。

- 仅当 `listBookings` 的 role 为 `booker` 且该预订 `status === "confirmed"` 时，服务端才读取对应提供者记录并返回当前 `displayName` 与 `contactEmail`。
- 待确认、已过期、已拒绝、已取消的预订均不返回提供者联系邮箱；改期导致 confirmed→pending 时暂时隐藏，重新确认后再显示。
- 该字段只出现在下单者自己的已确认预订的鉴权 API 响应中；“收到的预订”提供者视图不返回它。只读展示，不改变邮件、隐私政策或 API 路由。
- `BookingView` 增加可选 `providerContact: { name: string; email: string } | null`；`toBookingView` 默认 null，`listBookings` 仅按要求填充。
- `BookerBookings` 在已确认卡片显示独立联系区（标题、提供者名称、邮箱 mailto 链接、说明），使用现有 contact-block 风格并确保长邮箱换行。
- 测试：集成验证待确认不返回、confirmed 返回且仅 booker；另一已确认用户/提供者视图不泄露。E2E 主流程确认后看到提供者邮箱 mailto；改期回待确认后隐藏、重新确认显示、取消后隐藏。
- README 与文案 EN/ZH 更新；typecheck/lint/unit/build/integration/E2E 后合并部署。
