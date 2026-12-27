# 服务提供者分享主页链接设计

日期：2026-12-27

## 目标

服务提供者在“我的预订”仪表盘获得自己公开主页的链接，方便复制或分享到社交平台推广服务。

## 行为

- 仅已发布手艺的提供者（`isProvider`）在仪表盘看到 “Share your page / 分享我的主页” 卡片；普通用户和匿名访客不显示。
- 链接为 `{APP_BASE_URL}/providers/{uid}`（公开提供者主页），不包含 origin/search 参数、邮箱、电话或其他私有数据。
- 卡片显示只读链接输入框（聚焦自动全选，方便手动复制）及 Copy link 按钮；Copy 使用 `navigator.clipboard.writeText`，按钮不因成功而禁用，成功/失败状态通过独立 `role="status"` 文本显示并在约2秒后清除。复制失败时选中链接并提示手动复制，不依赖已弃用的 `execCommand`。
- 社交平台链接使用新标签打开并 `rel="noopener noreferrer"`：
  - Facebook 官方 sharer（复用已有 `buildFacebookShareUrl`）
  - WhatsApp `wa.me/?text=<message + URL>`
  - X `x.com/intent/post?text=<message>&url=<URL>`
- 支持 Web Share API 的浏览器额外显示 “Share…” 按钮，调用 `navigator.share({title,text,url})`；用户取消不显示错误，其它失败显示可读状态。不支持的环境不显示该按钮。
- 文案 EN/ZH；布局适配移动端、长链接换行；不要求新增 Meta 应用或认证。
- 测试：纯 URL 构建单元测试；E2E 提供者端可见卡片、链接值/分享 href 正确；普通预订者不显示；复制按钮可写入剪贴板并显示状态；原生分享 API 可用性可通过浏览器功能检测（不必真实调用系统面板）。
- README 更新。typecheck/lint/unit/build/相关E2E后合并部署。

## 位置修正（2026-12-27）

用户要求分享卡片放到“发布手艺”页面底部，而不是提供者仪表盘。卡片从 `DashboardClient` 移出，并渲染在 `/provider/onboarding` 的提供者表单之后；只有已加载/已保存提供者资料时显示（新提供者首次保存成功后立即出现）。页面服务端读取 `APP_BASE_URL` 传给客户端，继续保证链接使用正式公开域名。提供者仪表盘和普通用户仪表盘都不显示分享卡片。
