# Facebook 登录接入与评价后分享设计

日期：2026-12-26
状态：用户已选择“同时接入登录、默认关闭”和“默认勾选，可取消；评价成功后自动打开分享窗口”

## 目标与边界

- 登录页准备 Facebook 登录入口：使用 Firebase Web SDK `FacebookAuthProvider` + `signInWithPopup`，与现有 Google 弹窗登录一致；只请求 `email` scope，不保存 Facebook access token。
- Facebook 登录入口由 `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED === "1"` 控制，**默认关闭**。当前生产 `apphosting.yaml` 写 `"0"`；Meta app 和 Firebase provider 配置完成后再改为 `"1"` 并重新发布。
- Meta app 的 App ID/App Secret 只在 Meta/Firebase 控制台配置，App Secret 不进仓库/环境变量。真实 OAuth 的端到端验证需要外部配置，代码交付时只验证开关、按钮、错误路径和既有登录不受影响。
- 评价表单新增默认勾选的“同时分享到 Facebook”复选框，可取消。评价 API 成功后才打开 Facebook 分享窗口；用户可在 Facebook 窗口内确认或取消。
- Meta 不允许普通应用静默发布到个人 Facebook 时间线，因此不做 `publish_actions`/Graph 自动发帖，不请求 Facebook 发布权限。分享通过浏览器打开 Facebook 官方 Share Dialog URL，不需要 Facebook Login token。
- 分享 URL 为公开的提供者服务评价页 `{APP_BASE_URL}/providers/{providerId}?service={serviceId}#reviews`，不含预订者邮箱、电话、地址、预订 ID 或任何私有照片地址。
- 不修改后端 API、Firestore/Storage、预订/评价资格或已有 OAuth 账号关联策略；同一邮箱不同登录方式继续由现有 Firebase 错误路径提示。

## 登录方案

1. `auth-provider.tsx` 导出 `signInWithFacebook()`：`new FacebookAuthProvider()`，添加 `email` scope，调用现有 `signInWithPopup(getFirebaseAuth(), provider)`。
2. `sign-in/page.tsx` 在 Google 按钮下方条件渲染 Facebook 按钮（蓝色 `f` 图标，文案 `Continue with Facebook` / `使用 Facebook 继续`），沿用 `run("facebook", signInWithFacebook)` 的 pending/error 处理。
3. E2E 环境显式设置 `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED=1` 以验证按钮存在；生产 yaml 默认 `0` 验证不展示。当前 E2E 的 `.auth-provider-button` 计数从 1 更新为 2 并断言 Facebook 文案。
4. 增加 `docs/facebook-integration-setup.md` 记录 Meta app、Facebook Login redirect URI `https://localhands-70f5a.firebaseapp.com/__/auth/handler`、App Domains、隐私/数据删除 URL、Firebase Authentication 的 App ID/secret、测试模式/Live 模式及启用开关的步骤。

## 评价分享方案

1. 共享纯函数（客户端可导入，独立单测）：
   - `buildPublicReviewUrl(baseUrl, providerId, serviceId)` → 用 `URL` + `encodeURIComponent` 生成公开链接，结尾 `#reviews`。
   - `buildFacebookShareUrl(publicUrl)` → `https://www.facebook.com/sharer/sharer.php?u=<encoded publicUrl>`。
2. `dashboard/page.tsx` 读取服务端 `APP_BASE_URL`（缺失回退 `http://localhost:3000`），传给 `DashboardClient` → `SignedInDashboard` → `BookerBookings`；`BookerBookings` 将 `shareUrl` 传给 `ReviewForm`。
3. `provider/[id]/page.tsx` 的评价 `<section>` 增加 `id="reviews"` 作为分享锚点。
4. `ReviewForm`：
   - `shareToFacebook` 状态初始 `true`；渲染原生 checkbox + label（id 包含 bookingId），默认选中、可取消；帮助文案说明提交后打开 Facebook 窗口，可在窗口中确认或取消，取消勾选可跳过。
   - 用户点击提交且保持勾选时，在异步 API 前同步 `window.open("about:blank", uniqueTarget, "popup=yes,width=640,height=640")` 预开弹窗，尽量避开弹窗拦截；设置 `opener=null`，空白页只写本地化等待文案（`textContent`）。
   - `POST /api/bookings/{id}/review` 成功且仍勾选：把预开窗口导航到 `buildFacebookShareUrl(shareUrl)`；若弹窗被拦截（返回 null）则同标签页导航到该 Facebook URL 作为降级。查询/评价结果不受分享影响。
   - API 失败：关闭预开窗口，不导航、不分享，保留现有错误提示。用户取消勾选：不预开、不导航。
   - 提交成功状态继续现有 `reviewed` 提示和父级刷新；不记录“是否分享”，Facebook 窗口最后一步由用户决定。
5. 本地/自动测试拦截 Facebook 域名，不真正访问外部页面。

## 验证计划

- 单元：分享 URL 对 `?`、`#`、特殊字符编码正确；Facebook URL 解码回公开发布链接；i18n 默认文案存在。
- E2E（`NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED=1`）：
  - 登录页有三个匿名/第三方入口时显示 Facebook 按钮与正确文案；切换中文时显示中文。
  - 主流程评价表单复选框默认 checked；提交成功后弹出窗口最终 URL 为 Facebook sharer，`u` 参数精确等于公开服务评价链接（无邮箱/电话/地址/bookingId）。
  - 用另一个可评价的种子预订取消勾选后提交，确认评价成功但无 popup。
  - 直接 `/providers/...?...` 页面评价 section 可由 `#reviews` 定位，已有照片/评分/多语言不回归。
- 类型检查、lint、unit、build、integration、E2E；fresh review；合并 main、等 App Hosting rollout，线上验证开关关闭时按钮不显示、评价页面行为与链接结构（真实 Facebook 弹窗/登录需配置完成后手工验证）。
