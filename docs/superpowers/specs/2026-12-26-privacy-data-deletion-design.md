# 隐私政策与用户数据删除页面设计

日期：2026-12-26
状态：用户要求为 Facebook 应用提供隐私政策网址和用户数据删除入口

## 目标

提供可公开访问、无需登录的合规信息页面，让 Meta App Settings 可填写：

- Privacy Policy URL: `https://localhands.app/privacy`
- User data deletion instructions URL: `https://localhands.app/data-deletion`

页面使用站点现有字体、颜色、shell/panel 样式，英文/简体中文按现有 locale cookie / Accept-Language 自动切换。全站 footer 增加 Privacy Policy 和 Delete your data 链接，方便所有访客发现。

## 内容依据与承诺

内容严格基于当前 LocalHands 实现：Firebase Auth 账号（Google/邮箱/密码/匿名/可选的 Facebook）、Firestore 用户/提供者/预订/评价记录、Storage 上传照片、Resend 事务邮件、Google Maps/Geocoding，无支付处理、无广告追踪、无出售数据。联系邮箱使用当前可确认可达的管理员邮箱 `guiqiang2022@gmail.com`（Resend 的 `bookings@localhands.app` 为发件地址，不假设可收件）。

隐私政策涵盖：收集类别、使用目的、公开/双方共享/服务商/法定披露、Cookies 与本地存储、保留、删除与权利、安全、儿童、跨境处理、变更、联系方式。

数据删除说明涵盖：可请求删除的内容、通过邮件提交请求的步骤（主题 `LocalHands data deletion request`，不要发送密码）、删除/去标识化的范围、可能需要保留的交易/反滥用/法律记录、备份日志按服务商周期过期、处理期限和身份核实。该页面是 Meta 的 **User data deletion instructions URL**，不实现 Data Deletion Callback API；若账号删除还影响另一方预订记录，去标识化保留必要交易字段。

## 技术实现

- 新增纯展示 server components：`src/app/privacy/page.tsx`、`src/app/data-deletion/page.tsx`。
- 新增 `src/components/legal-document.tsx` 渲染标题、更新日期、分段/bullet 内容、联系面板/邮件按钮。
- 内容放 `src/messages/en.ts` 和 `zh.ts` 的 `privacy` / `dataDeletion` 结构；footer 增加 `privacy`、`dataDeletion`、`legalNav` 文案。
- `layout.tsx` footer 添加两个 `<Link>`；CSS 添加 `.legal-page`、`.legal-header`、`.legal-sections`、`.legal-contact`、`.footer-legal-links` 等，保证可读行宽和移动端不溢出。
- 文档：`docs/facebook-integration-setup.md` 直接列出两个 URL 供 Meta 填写，README 提及公开页面。
- 测试：E2E 访问 `/privacy`、`/data-deletion`，断言英文/中文标题、无登录公开、footer 可见链接、mailto 联系地址，移动端无横向溢出。typecheck/lint/unit/build/E2E 后提交。
