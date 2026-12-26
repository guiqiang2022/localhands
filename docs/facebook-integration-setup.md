# Facebook 登录与评价分享配置

LocalHands 的 Facebook 登录代码已经准备好，但生产环境默认关闭。评价后的 Facebook 分享不需要额外权限或 token，可以通过 Facebook 官方分享窗口直接使用。

## 可直接填入 Meta 的网址

- **Privacy Policy URL**：`https://localhands.app/privacy`
- **User data deletion instructions URL**：`https://localhands.app/data-deletion`

两个页面都是公开、无需登录、支持英文与简体中文，并从网站页脚链接。数据删除页面是说明/联系入口，不是 Data Deletion Callback API；在 Meta 选择“用户数据删除说明网址”（instructions URL）并填写上面的地址。

隐私政策中暂按负责人确认写明运营主体为 **LocalHands 项目所有者**、地点为 **Ontario, Canada**、隐私联系邮箱为 `guiqiang2022@gmail.com`；未公开具体街道地址。若以后注册公司或更换联系邮箱，请同步更新页面。操作人员处理删除请求时按 [数据删除操作手册](data-deletion-runbook.md) 执行，覆盖 Firestore 记录、Storage 图片、账户关联、评分聚合、身份验证和完成记录。

## 一、创建 Meta 开发者应用

1. 打开 <https://developers.facebook.com/apps>，用管理 LocalHands 的 Facebook 账号创建应用。
2. 应用类型选择 Consumer / 其他适合网站登录的类型；进入应用后添加 **Facebook Login** 产品。
3. 打开 **App Settings → Basic**，记录 **App ID**。**App Secret** 只在 Meta 和 Firebase 控制台之间使用，绝不写入本仓库、`NEXT_PUBLIC_*` 变量或聊天消息。
4. 设置 App Domains：
   - `localhands.app`
   - `localhands-70f5a.firebaseapp.com`
5. 在 App Settings 中填写上面的隐私政策 URL 和用户数据删除说明网址。准备好服务条款 URL（如需要在 Meta 填写）。Meta 在 Live 模式检查时可能还会要求这些地址；页面上的联系邮箱是当前可收件的 `guiqiang2022@gmail.com`。隐私政策是按本项目实际功能整理的运营说明，正式上线前负责人仍应根据实际主体信息和适用法律复核。

## 二、配置 Facebook Login 回调地址

在 Meta 应用的 **Facebook Login → Settings** 中开启：

- Client OAuth Login
- Web OAuth Login

在 **Valid OAuth Redirect URIs** 中填入 Firebase 使用的精确回调地址：

```text
https://localhands-70f5a.firebaseapp.com/__/auth/handler
```

这是当前 `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=localhands-70f5a.firebaseapp.com` 对应的地址，协议、域名、路径都要一致。如果以后改用自定义 Firebase Auth 域名，需要同时修改此回调地址和 Firebase 的 `authDomain`。

LocalHands 登录只需要基本资料和邮箱，即 `public_profile`、`email`，不申请发布到时间线的权限，也不调用 Graph API 自动发帖。

## 三、在 Firebase 启用 Facebook 提供者

1. 打开 Firebase Console → 项目 `localhands-70f5a` → **Authentication → Sign-in method**。
2. 添加或打开 **Facebook** 提供者，启用它。
3. 填入第一步 Meta 应用的 **App ID** 和 **App Secret**。
4. 确认页面显示的 OAuth redirect URI 与第二步填入 Meta 的地址完全相同。
5. 在 **Authentication → Settings → Authorized domains** 中确认包含：
   - `localhands.app`
   - `localhands-70f5a.firebaseapp.com`
   - `localhost`（仅本地调试需要）

Facebook 登录在 Meta 应用处于 Development 模式时，只允许开发者角色或测试用户登录。先用测试账号验证，再完成隐私政策和 Live 模式要求。是否需要 App Review 或进一步业务验证，以 Meta 控制台显示的当前要求为准。

## 四、打开 LocalHands 登录按钮

代码中的开关是 `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED`，只有值为字符串 `"1"` 时才显示 Facebook 按钮：

- 生产默认：`web-app/apphosting.yaml` 里目前是 `"0"`。
- Meta 和 Firebase 配置好之后，把它改成 `"1"`，提交并推送到 GitHub `main`，等待 App Hosting rollout 成功。
- 本地调试：在 `web-app/.env.local` 中设置 `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED=1`，重启 `next dev`。

App ID 和 App Secret 不需要写到 LocalHands 的 Web 环境变量里；Firebase Authentication 在服务端处理 OAuth 握手。客户端代码使用：

```ts
const provider = new FacebookAuthProvider();
provider.addScope("email");
await signInWithPopup(getFirebaseAuth(), provider);
```

## 五、验证登录

1. 开关为 `"0"` 时，登录页只显示 Google，不显示 Facebook。
2. 开关为 `"1"` 时，登录页显示“使用 Facebook 继续” / `Continue with Facebook`。
3. 点击后在 Facebook 弹窗完成授权，回到 LocalHands 并进入 `next` 指定页面。
4. 用 Chrome 开发者工具 Network 确认没有把 App Secret 发到浏览器；前端只会携带 Firebase 的公开配置。
5. 分别测试：取消 Facebook 弹窗；Firebase 未启用提供者；同一邮箱已用 Google/邮箱注册的情况。

同一邮箱已使用其他 Firebase 登录方式时，可能需要使用原方式登录；当前应用没有新增自动账号合并流程。关闭 Facebook 弹窗会回到登录页，不显示错误；提供者未启用会显示现有的“这种登录方式暂时不可用”提示。

## 六、评价后分享到 Facebook

- 评价表单默认勾选“同时分享到 Facebook” / `Also share my review on Facebook`。
- 取消勾选后提交：只保存评价，不打开 Facebook。
- 保持勾选并评价成功：打开 Facebook 分享窗口，分享目标是公开的提供者服务页面：

  ```text
  https://localhands.app/providers/{providerId}?service={serviceId}#reviews
  ```

- 公开链接不包含预订者邮箱、电话、地址、预订 ID 或私有照片地址。
- 用户在 Facebook 窗口中自己确认或取消分享；LocalHands 不在后台自动发布到个人时间线，也不申请 `publish_actions`、`pages_manage_posts` 等发布权限。
- 如果浏览器拦截弹窗，会用当前标签页打开同一个 Facebook 分享地址；评价已在打开窗口前保存成功。

## 常见问题

| 现象 | 检查 |
|---|---|
| 点击 Facebook 后提示这种登录方式不可用 | Firebase Authentication 是否已启用 Facebook 提供者，App ID/App Secret 是否正确。 |
| Facebook 显示 URL Blocked / redirect_uri 错误 | Meta → Facebook Login → Settings 的 Valid OAuth Redirect URIs 是否与 Firebase 显示的 URI 完全一致。 |
| 只有开发者账号可以登录 | Meta 应用仍在 Development 模式；把测试账号加入角色/测试用户，或完成要求后切到 Live。 |
| 登录页没有 Facebook 按钮 | `NEXT_PUBLIC_FACEBOOK_LOGIN_ENABLED` 是否为 `"1"`，修改后是否重新构建并 rollout 成功。 |
| 弹窗被浏览器拦截 | LocalHands 会降级为当前标签页打开 Facebook 分享地址；检查是否允许弹出窗口。 |
| 分享链接打不开或没有评价 | 确认提供者服务页面是公开的，并且评价已成功保存；分享链接带 `#reviews` 定位到评价区。 |

## 官方参考

- [Firebase Authentication：Facebook Login（Web）](https://firebase.google.com/docs/auth/web/facebook-login)
- [Meta：Facebook Login](https://developers.facebook.com/docs/facebook-login/)
- [Meta：Sharing on the Web](https://developers.facebook.com/docs/sharing/web)
