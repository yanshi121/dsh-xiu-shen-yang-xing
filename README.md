# 修身养性 · 摸鱼修仙（DSH 插件）

给 DeepSeek Harness 左侧加一栏「修身养性」：你干活，洞府里的修士打坐。活干完了，修为和奇遇也来了。

当前版本：**0.1.0**

## 安装

1. 先装好 DeepSeek Harness（桌面版或 Web 版）。
2. 把本仓库克隆或下载到本机，例如：

   ```powershell
   git clone <仓库地址>
   ```

3. 在 DSH 的插件管理里以本地目录方式安装本仓库目录（`dsh-xiu-shen-yang-xing/package.json` 声明了 `dsh.bundle.patch`，插件管理器会完成安装并启用）。
4. 左侧栏出现「修身养性」后点开即可；没看到就刷新或重启一次 DSH。

> 只支持已声明 `dsh.bundle` 的 DSH 版本。不是 npm 包，不需要 `npm install`，也不依赖网络。

## 功能

- **自动修炼**：插件启用后，Harness 开着就在打坐，每 3 秒自动 +1 修为；重新加载或休眠醒来后最多补算 8 小时离线收益。
- **任务双倍**：任意会话的回合执行期间，打坐收益变为 ×2；回合正常完成时结算一次「历练」修为（基数 ×2）。
- **随机奇遇**：任务正常完成时有 70% 概率触发奇遇（连续 3 次没触发则下一次必出）；修为在动态区间 `[lo, hi]` 内均匀随机取一个整数。
- **修仙日历**：GitHub 贡献图风格的近一年日历，颜色随当天修为分 4 档，越深修为越多；点格子看当天打坐 / 历练 / 奇遇明细。

## 面板

左栏「修身养性」→ 主面板，三个标签：

- **洞府**：水墨洞府画卷、当前境界与进度条、今日修为 / 连续修炼 / 完成任务 / 奇遇降临四张卡、最近历练与修行心法。
- **修仙日历**：本年修为、修炼天数、连续天数、日历热力图、选中日详情。
- **奇遇簿**：历史奇遇与机缘算法说明。

## 机缘算法

以任务正常完成时的耗时（秒）与工具调用数为输入：

1. `B = 10 + floor(秒数 ÷ 6) + 2 × 工具数`（秒数取 1–1800，工具数取 0–200）
2. `M = 1 + 0.35 × 境界序号`（凡人序号 0，共 12 境）
3. `K`：每类奇遇自带机缘系数区间（0.85–1.35），区间内均匀取值
4. `C = B × M × K`，`lo = max(1, round(0.7C))`，`hi = max(lo+1, round(1.5C))`
5. 奇遇修为 = `[lo, hi]` 内均匀随机整数

任务历练：`基数 = clamp(round(8 + 秒数 ÷ 10 + 1.5 × 工具数), 5, 400)`，实际结算 `= 基数 × 2`。
奇遇奖励不叠加双倍。

## 数据

- 存档：`%DSH_HOME%/xiu-shen-yang-xing/save.json`（默认 `C:\Users\<你>\.dsh\xiu-shen-yang-xing\save.json`），可用 `XSYX_SAVE_PATH` 或配置 `saveFile` 覆盖。
- 全局单存档、跨会话共享；不调用模型、不改变会话消息、不依赖网络。
- 只监听 `session/event` 的 `turn/start`、`tool/call`、`todo/write`、`turn/end`、`session/disposed`；任务被中断、出错或超时不发奖励。
- 面板同源轮询 `/api/xiu-shen-yang-xing/state`，确认奇遇 POST `/api/xiu-shen-yang-xing/action`。

## 开发与测试

```powershell
cd D:\DevelopmentProject\dsh_plugin\dsh-xiu-shen-yang-xing
node --test
```

纯规则在 [lib/game.js](lib/game.js)，宿主在 [index.js](index.js)，界面在 [client.js](client.js)。更细的数值与流程见 [docs/DETAIL.md](docs/DETAIL.md)。
