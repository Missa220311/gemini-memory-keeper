# Gemini 记忆保管箱（Gemini Memory Keeper）

把你的个人记忆、项目资料、对话摘要和旧账号历史对话**保存在本地**，切换任意新的 Google 账号登录 Gemini 时，都可以把记忆一键带过去。

> **工作原理**：Gemini 的记忆与历史对话绑定在 Google 账号的服务器端，换新账号时 Google 不会自动迁移。本工具在本地建立一份由你掌控的记忆库，换号后通过浏览器注入、复制提示词或同步本地规则文件的方式，让新账号立刻延续你的上下文。

---

## 一、下载与安装扩展

1. **获取代码**：在 GitHub 仓库页面点击 **Code → Download ZIP** 下载压缩包并解压（或使用 `git clone` 克隆到本地）。请把解压后的文件夹放在一个**不会随意移动或删除**的位置（否则浏览器重启后扩展会失效）。
2. **在 Microsoft Edge 中安装**（推荐）：
   1. 打开 Edge 浏览器，在地址栏输入并访问：`edge://extensions`
   2. 打开左侧栏（窗口较窄时在左下角）的 **开发人员模式** 开关。
   3. 点击页面上方出现的 **加载解压缩的扩展**。
   4. 选择解压后的 `extension` 文件夹。
   5. 点击浏览器工具栏上的拼图图标 🧩，再点击「Gemini 记忆保管箱」旁的 👁 图标（**在工具栏中显示**），方便随时使用。
3. **在 Google Chrome 中安装**：
   1. 打开 Chrome 浏览器，在地址栏输入并访问：`chrome://extensions`
   2. 打开右上角的 **开发者模式** 开关。
   3. 点击左上角 **加载已解压的扩展程序**，选择解压后的 `extension` 文件夹，并将扩展固定到工具栏。

> **说明**：扩展本体适用于 Windows / macOS / Linux 上的 Chromium 内核浏览器（Edge、Chrome 等）。

---

## 二、导入旧账号记忆（Google Takeout）

如果旧 Google 账号还能登录，可以把完整历史对话导出并导入本工具：

1. 打开 [Google Takeout](https://takeout.google.com/) 并登录你的**旧账号**。
2. 先点击 **取消全选**。
3. 向下滚动只勾选 **我的活动记录（My Activity）**。
4. 点击「我的活动记录」下方的 **所有活动数据均已包含** → 取消全选 → 只勾选 **Gemini Apps**。
5. 点击 **多种格式**，把活动记录格式改为 **JSON**（推荐；如果导出成了 HTML 也可以导入）。
6. 创建导出任务并下载压缩包，解压后找到 `Takeout/我的活动记录/Gemini Apps/我的活动记录.json`（或英文路径 `My Activity.json`）。
7. 点击扩展图标 → **打开记忆管理** → 在「4. 历史对话」点击 **导入 Takeout（JSON / HTML）** 选择该文件即可。

> **提示**：旧账号的「保存的信息 / 个人上下文（Saved Info）」不包含在普通对话记录里，需要手动打开旧账号 `gemini.google.com` 的设置页面复制过来，粘贴到管理页的「1. 个人信息与偏好」中。

---

## 三、在各平台使用

### 1. 电脑网页版（gemini.google.com）
登录任意新账号打开 `https://gemini.google.com/`，页面右下角会出现 🧠 悬浮按钮：
- **注入记忆**：一键把记忆提示词填入输入框（**只填入，不自动发送**，方便你检查后再按发送）。
- **保存本次对话到历史**：把当前网页里的提问和回答保存到本地历史库。
- **让 Gemini 总结本对话**：填入一段总结指令，发送后让 Gemini 帮你提炼长期要点。
- **把最新回复存为摘要**：把上面总结好的最新回复一键存进摘要列表。
- 也可以在弹窗或管理页开启 **新对话自动填入记忆**，每次打开全新对话页面时自动填入。

### 2. 手机 Gemini App（两种用法）
由于手机端 App 无法安装桌面浏览器扩展，提供两种配合方式：
- **方式 A（单次对话快速带入）**：在电脑扩展弹窗点击 **复制记忆提示词（手机用）**，通过微信/备忘录/剪切板同步发到手机，在新对话里直接粘贴发送。
- **方式 B（写入新账号长期记忆，手机和网页永久生效）**：在电脑扩展弹窗点击 **复制为「保存的信息」格式**，然后打开新账号的 Gemini「设置 → 保存的信息 / 个人上下文」，逐条粘贴保存进去。这样以后在手机 Gemini App 里无需每次手动粘贴也会自动记得。

### 3. 同步到 Antigravity / Gemini CLI（本地工具，仅限 Windows PowerShell）
Antigravity 和 Gemini CLI 本身读取电脑本地的 `GEMINI.md` 文件，不会因为换 Google 账号而丢失记忆。如果你想把浏览器里整理的记忆也同步给它们使用（需先在 PowerShell 中用 `cd` 进入解压后的项目目录，例如 `cd "你解压后的路径\gemini-memory-keeper"`）：

1. 先在扩展弹窗点击 **导出 memory.md（给 Antigravity/CLI）**，文件默认会保存到浏览器的下载目录：`%USERPROFILE%\Downloads\gemini-memory-keeper\memory.md`。
   - **Edge 下载提示**：如果 Edge 设置里开启了 **「每次下载都询问我该如何处理」**，导出时会弹出保存窗口，请保存到 `下载\gemini-memory-keeper\memory.md`；如果存到了其他位置，运行脚本时加上 `-Source` 指定路径：
     ```powershell
     powershell -ExecutionPolicy Bypass -File ".\scripts\sync-memory.ps1" -Source "你的路径\memory.md" -WhatIf
     ```
2. 建议先用 `-WhatIf` 预览将要写入的内容（不会改动任何文件）：
   ```powershell
   powershell -ExecutionPolicy Bypass -File ".\scripts\sync-memory.ps1" -WhatIf
   ```
3. 确认无误后正式执行同步：
   ```powershell
   powershell -ExecutionPolicy Bypass -File ".\scripts\sync-memory.ps1"
   ```

**同步脚本安全机制与风险说明**：
- 脚本会自动为已存在的 `GEMINI.md` 创建带时间戳的备份（如 `GEMINI.md.bak-20261216-213000`）。
- 只会更新 `<!-- GEMINI-MEMORY-KEEPER:START -->` 和 `<!-- GEMINI-MEMORY-KEEPER:END -->` 标记块之间的内容，**你原有的全局规则会被原样保留**。
- **注意 token 消耗**：写入 `GEMINI.md` 的内容会在本地工具的每次对话中作为系统上下文加载，默认导出上限已限制为 8000 字符，请避免把冗长资料全部塞入其中。

---

## 四、常见问题与维护

- **页面改版导致无法注入或抓取对话**：Gemini 网页前端 DOM 偶尔会更新，如果提示「没找到 Gemini 输入框，页面可能改版了」，请检查或更新 `extension/content.js` 顶部的 `SELECTORS` 常量，也欢迎在 GitHub 提交 Issue 反馈。
- **扩展加载后失效或消失**：请勿删除或移动解压后的 `extension` 文件夹，否则浏览器重启后会找不到扩展文件。
- **数据安全**：所有记忆均保存在你本地 Edge / Chrome 的 `chrome.storage.local`（Edge 也沿用这个扩展 API 名称）中，不会上传至任何第三方服务器。建议定期在管理页使用 **导出全部备份（JSON）** 保存备份。
- **跨浏览器/换电脑迁移**：记忆保存在当前浏览器的本地存储里，Edge 与 Chrome 等其他浏览器彼此不互通；如需迁移到其他浏览器或新电脑，可在管理页点击 **导出全部备份（JSON）**，再在新环境中点击 **从 JSON 备份恢复**。

---

## 五、开源协议与免责声明

- 本项目基于 [MIT License](LICENSE) 开源，你可以自由使用、修改和分发。
- 本项目为独立的本地浏览器工具，与 Google / Gemini 官方无任何关联。
- 如果你二次分发或自己维护仓库，请务必注意：**切勿将个人记忆备份 JSON 或 Google Takeout 文件提交到公开仓库**。
