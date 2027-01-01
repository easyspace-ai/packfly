# Firebase 配置 / 换账号

当前绑定的项目：`triple-song-rtpdm`（AI Studio 自动创建，命名数据库
`ai-studio-packfly-…`），配置文件是仓库根目录的 `firebase-applet-config.json`，
代码在 `src/lib/firebase.ts` 读取它。Web 配置（apiKey 等）是公开标识不是密钥，
可以提交进仓库；真正的安全边界是 `firestore.rules`。

## 路线 A：同一项目换所有者（推荐，能保留用户与数据）

旧账号还能登录时用这条，不用改任何代码：

1. 旧账号打开 https://console.firebase.google.com → 选项目 → ⚙ 项目设置 →
   「用户和权限」→ 添加新账号邮箱，角色选 **Owner（所有者）**。
2. 新账号登录控制台确认能打开该项目后，旧账号再把自己移除（或降级）。
3. 完成。用户、工程、线索、标准库都在原地，线上站点无感。

## 路线 B：新账号下新建项目（旧账号用不了时）

新项目是空的：旧用户账号、云端工程、询盘、线索、标准库**不会自动迁移**，
测试账号会在新项目里首次登录时自动重新开通。

1. 用新 Google 账号打开 https://console.firebase.google.com → 「添加项目」，
   名字如 `openpack-packfly`（Analytics 可关）。
2. 项目概览 → 点 Web 图标 `</>` 注册 Web 应用，昵称 `packfly-web`，
   **不要**勾 Firebase Hosting（站点在 GitHub Pages）。注册后复制它给的
   `firebaseConfig` 对象。
3. 把复制到的配置发给 Muse，或自己替换仓库根目录
   `firebase-applet-config.json` 的内容（字段一一对应；新配置没有
   `firestoreDatabaseId` 是正常的，代码已兼容默认数据库）。
4. 左侧「Authentication」→「开始使用」→ 登录方式里启用：
   - **电子邮件/密码**（必须，注册/测试账号靠它）
   - **Google**（可选，管理员登录靠它满足已验证邮箱要求）
5. Authentication → 设置 → **授权域名**，添加 `easyspace-ai.github.io`
   （`localhost` 默认已有）。将来换自有域名时再加。
6. 左侧「Firestore Database」→「创建数据库」→ 选**生产模式**，
   位置选离用户近的（如 `asia-east1` 台湾或 `asia-northeast1` 东京，
   创建后不能改）。
7. Firestore → 「规则」页签，把仓库根目录 `firestore.rules` 全文粘贴进去 →
   「发布」。这一步不做，云同步会被默认规则拒绝。
8. 推送新配置到 main 后打开站点，用测试账号登录一次（自动开通），
   再用管理员邮箱 Google 登录进 `#/admin`，点「导入内置标准库」
   把电芯/BMS/组件种子导入新项目。
9. 管理员邮箱写死在两处：`src/contexts/AuthContext.tsx` 的 `ADMIN_EMAIL`
   和 `firestore.rules` 的 `isAdmin()`。换管理员邮箱时两处一起改，
   并重新发布规则。

## 验证清单

- [ ] 官网能打开，登录弹窗测试账号预填，点登录能进编辑器
- [ ] 新注册一个邮箱账号（免验证）能进，保存工程后刷新还在
- [ ] 管理员 Google 登录后 `#/admin` 能打开，标准库种子导入成功
- [ ] 官网留资表单提交后，后台「官网预约线索」能看到
