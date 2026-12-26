# 街坊资料补充可选联系电话设计

日期：2026-12-27

用户要求：“街坊资料”补充联系电话（可选）。

## 行为与数据

- 提供者表单“你的街坊资料 / Your neighbour profile”在联系邮箱后增加选填联系电话字段（`contactPhone`，type=tel，autoComplete=tel，maxLength=30）。空值允许并保存为无该字段；非空按现有预订电话格式（5–30 字符，数字和 `+ ( ) - . 空格`）校验。
- `ProviderRecord.contactPhone?: string`、`OwnProviderProfile.contactPhone?: string`。PUT `/api/provider/profile` 保存 trim 后非空电话，空值省略字段；返回自己的 profile 包含电话。旧记录无电话兼容，读取为未设置。
- 电话属于私有联系信息：公开提供者 API、搜索结果、服务列表和未确认的预订不得返回。只在拥有者自己的资料表单，以及下单者自己的 `status === "confirmed"` 预订的 `providerContact` 中返回当前显示名称、联系邮箱和电话（无电话为 null），供后续沟通。
- “我的预订”已确认卡片的“服务提供者联系方式”新增可点击 `tel:` 电话行（仅设置电话时显示）；待确认/已过期/已取消/已拒绝不显示整个联系区。
- 隐私政策更新：说明可收集提供者可选电话，并仅在确认预订后向该预订下单者显示；提供者公开页面不显示。
- 验证：schema trim/校验/拒绝非法电话；集成旧电话保存、own 返回、public 不包含、清空后移除；confirmed booker 视图返回电话，provider view/pending 不返回。E2E 提供者填写电话，确认后下单者可见 mailto 与 tel；改期回待确认时隐藏、重新确认显示、取消后隐藏。typecheck/lint/unit/build/integration/E2E 后部署。
