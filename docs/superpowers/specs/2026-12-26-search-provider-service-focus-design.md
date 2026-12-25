# 从搜索进入时聚焦所选服务设计

日期：2026-12-26
状态：已获用户选择（只突出所选服务，其他服务默认折叠）

## 背景

预订者从搜索结果点击某条服务后，URL 已带上 `service=<serviceId>` 和 `origin=<搜索地址>`，提供者详情页也正确选中该服务。但页面顶部仍先渲染该提供者的全部服务选择卡片，用户点选的那项服务被其他服务挤到下方，需要滚动才能看到它的照片、描述、价格、评分和日历。用户希望从搜索进入时默认隐藏其他服务，或自动跳到所选服务描述；用户已选择“只突出所选服务，其他服务默认折叠”。

## 行为

- 仅当同时有 `origin` 和有效 `service` 参数（即从搜索结果进入）时进入“搜索聚焦模式”。
- 搜索聚焦模式下：
  - 不再在页面顶部渲染全部服务选择区。
  - 返回搜索链接后直接显示所选服务的 hero（照片、类别、标题、描述、价格、评分、服务半径、距离、付款提示）。
  - 若该提供者还有其他服务，在 hero 之后、日历之前渲染一个原生 `<details>` 折叠区，默认关闭：
    - summary 文案“查看该提供者的其他服务（N）” / “View other services from this provider (N)”。
    - 展开后展示其他服务（不含当前服务）的卡片，仍可点击切换服务；切换后保持搜索聚焦模式，所选服务变新服务，其他服务折叠区默认关闭。
    - 只有一个服务时不显示折叠区。
- 非搜索直达（没有 `origin` 或没有有效 `service`）保持原行为：顶部显示完整服务选择列表，选中项带 Selected 标记，hero 在列表后。
- 其他服务卡片继续展示各自照片、类别、标题、描述、价格、半径和评分；链接保留 `service` 与 `origin`。
- 不修改搜索结果、预订、日历、评价、照片或服务端 API。

## 实现要点

- `providers/[id]/page.tsx` 中定义 `searchFocused = Boolean(origin) && Boolean(requestedService)`；将现有服务卡片 JSX 提取为本地渲染函数/子组件，供完整列表和折叠列表复用。
- 完整列表分支保持现有 `<section className="provider-services">`；搜索聚焦分支在 hero 后渲染 `<details className="provider-more-services">`，内含仅非选中服务的 `.service-picker-list`。
- `messages/en.ts` / `zh.ts` 增加 `providerDetail.otherServices`（带 `{count}`），保持 Messages 同形。
- `globals.css` 增加 `.provider-more-services` 样式，summary 至少 44px 可点击区域，展开时卡片列表与现有一致，移动端不溢出。
- E2E 主流程在从搜索结果点击服务后断言顶部完整列表不存在、折叠区默认关闭、其他服务卡片不可见；点击 summary 后其他服务可见且显示 Garden rescue/描述/图片；再次关闭后继续预订流程。直达提供者页仍显示全部服务卡片。更新 README 简短说明。
- 运行 typecheck、lint、unit、build、integration、E2E；fresh review 后合并部署验证。
