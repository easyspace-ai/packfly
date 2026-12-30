# 需 zhao 手动处理的遗留清单

快照推送只能推文本文件（不能删文件、不能推二进制、不能推 workflow 文件），
以下事项 Muse 做不了，需要你在 GitHub 上手动处理。都不阻塞开发，顺手时清掉即可。

## 1. 启用 CI（一次性）
- 仓库页 → Add file → Create new file → 路径 `.github/workflows/ci.yml`
- 内容整段粘贴 [`docs/ci.yml.txt`](ci.yml.txt) → Commit
- 之后每次 push main / PR 自动跑 `bun run gate`（bun 已钉 1.4.4，与锁文件口径一致）
- Pages 部署工作流已经在跑（`.github/workflows/pages.yml`），不用动

## 2. 删除远程旧分支 `irregular-outline`
- 该分支已合并进 main（`933a3ce`），本地分支已删，远程还留着
- 仓库页 → 分支下拉 → View all branches → `irregular-outline` 行右侧垃圾桶图标

## 3. 删除 4 张 AI Studio 残留截图
`public/assets/aistudio/` 下 4 张 PNG 是早期残留，代码无引用，但快照推送删不了文件：
- `PixPin_2026-12-29_11-41-47_7eca9a81.png`
- `PixPin_2026-12-29_12-02-17_3e5aae47.png`
- `PixPin_2026-12-29_12-07-06_13fd3d87.png`
- `image_3f9a48cd.png`

在 GitHub 上逐个打开文件 → 右上角 … → Delete file；或本地 `git rm` 后自己 push。
删完 `public/assets/` 若为空目录可一并删。

## 已确认不用动的
- `bun.lock`：不要 gitignore、不要手删（冲突处理见 README）
- `metadata.json` / `.env.example`：无代码引用但无害，留着或随手删均可
