# LudLite

LudLite 是面向 Web 小游戏的轻量 2D 引擎。游戏规则可在 Node 和浏览器中运行，鼠标、触控、键盘和 LudBuild 试玩共用同一套动作。运行时零第三方依赖，构建后可离线打开。

![雾港守卫暂停在第一波，右侧可单步推进、查看射程和调节航速](harbor.png)

## 开始

使用 Node.js 22.14 或更新版本和 pnpm 10。首次安装后从仓库根目录运行。

```sh
pnpm install --frozen-lockfile
pnpm verify
pnpm dev
```

打开 [本地试玩台](http://127.0.0.1:4173)，也可以直接打开 `dist/index.html`。`pnpm dev` 监听源码，保存后刷新浏览器。`PORT` 可更换端口。

| 游戏 | 手动试玩 | 载入回放后可以验证 |
| --- | --- | --- |
| 雾港守卫 | 点击岛屿或按 1–6 建塔，再点升级，空格开波 | [通关记录](../examples/replays/harbor-win.json) 从第 600 帧点「+60」，会跨过第一波结算、升级和第二波开场 |
| 海岸信使 | 按住 → 或 D 向右，空格跳跃，也可用画面下方的方向键和跳跃键 | [通关记录](../examples/replays/hop-win.json) 从第 0 帧点「+60」查看第一次起跳，再点两次抵达终点 |

1. 打开对应游戏，点「载入回放」选择 JSON，画面停在记录末尾。
2. 拖动时间轴回看。单步会执行途中的历史操作，点「继续」或调参可从当前位置接手，原 JSON 保持不变。
3. 展开「当前状态」检查位置和数值。复现问题后点「导出回放」分享操作记录。浏览器禁用本地存储时也能用文件传递。

## 用模板新建游戏

```sh
pnpm new harbor ../my-defense
pnpm new hop ../my-runner
```

目标目录的父目录须存在。创建命令遇到已有目录会停止。生成的项目带有可直接打开的 `dist/index.html`，也包含引擎模块、类型和源码。进入新目录后用 `pnpm install` 和 `pnpm build` 重建，或用 `npm install` 和 `npm run build`。交付单文件时取 `dist/index.html`。

```text
game/
├── play/rules.ts      状态、动作、胜负和每步计算
├── play/controls.ts   将键盘与触控映射为动作
├── play/view.ts       读取状态并绘制
├── play/start.ts      启动游戏和连接试玩宿主
├── paint.ts           共用绘图函数
└── shell.html         独立游戏的页面
```

改玩法时先看 [塔防规则](../examples/harbor/rules.ts) 和 [平台跳跃规则](../examples/hop/rules.ts)。已有项目可运行 `pnpm pack` 后安装本地 tgz，按需导入 `@ludbuild/ludlite`、`@ludbuild/ludlite/browser` 或 `@ludbuild/ludlite/canvas`。

## 规则和调试

可以把 `Session` 理解成一个只通过动作修改数据的 Vue store。每个动作先校验参数，再检查余额和当前状态等条件，最后才写入。参数错误抛错，游戏条件不允许时返回 `false`。只有成功操作进入记录。

```mermaid
flowchart LR
  A[键鼠 / 触屏 / 试玩指令] --> B[同一组动作]
  B --> C[Session 游戏状态]
  D[Player 固定步长] --> C
  C --> E[只读画面和状态摘要]
  C --> F[种子和带帧号的操作]
  F --> G[独立重放成功后恢复]
  G --> C
```

在引擎仓库完成构建后，下列代码可直接交给 `node --input-type=module` 运行。一次逻辑步代表游戏里的 1/60 秒，和显示器刷新率无关。

```js
import { Session } from "./dist/core/index.js"
import { harbor } from "./dist/rules/harbor/rules.js"

const run = new Session(harbor, 42)
run.send("build", { slot: 0 })
run.send("wave", {})
run.advance(60)
const copy = new Session(harbor)
copy.restore(run.record())
console.log(copy.observe())
```

| 入口 | 适用场景与约束 |
| --- | --- |
| `actionsFor`、`Game` | 规则只依赖内核，参数为扁平的数字、布尔值和枚举字符串。改规则或输入含义时递增游戏 ID 里的版本 |
| `Session` | 每次 `initial` 创建独立状态，`active` 返回 false 时停止推进。回放最多 30 分钟逻辑时间或 24,000 次操作，超限后游戏可继续，无法再导出这一局 |
| `Player` | 每个游戏只挂一次。暂停、后台和待命停止调度，单次追赶至多 5 步。换场时调用 `dispose()`，用 `signal` 解绑外部监听 |
| `surface`、`layer`、`sprites`、`effects` | 屏幕坐标映射到逻辑画布，缓存静态层，按帧号播放精灵表，限制同时播放的音效。音频上下文由调用方解锁 |
| `SpatialGrid`、`segmentHitsCircle` | 大量单位先按网格筛候选，再精确判距。高速弹体用本步移动线段判断命中 |
| `canvas` | 按需使用的旧模板绘图接口。只覆盖现有模板调用的子集，受击滤镜只支持闪白。模板已有循环时不要再挂 `Player`。3D 场景继续交给 Three.js |

`attachPreview(player)` 只在宿主已设置 `window.__ludInputHooked` 时注册接口。普通页面不会注册调试全局变量。该标记只用于识别集成环境，不能用作权限验证。

| 试玩操作 | 结果 |
| --- | --- |
| `__ludBridge.actions`、`invoke("observe")` | 读取动作清单和状态。其他动作成功返回 `before`、`after`、`result` |
| `invoke("build", {slot: 0})`、`invoke("wave")` | 在塔防中建塔并开波，动作受到正常规则约束 |
| `invoke("pause", {paused: true})`、`invoke("advance", {ticks: 60})` | 暂停后请求 1–600 步，结算时提前停止。恢复后才能发送玩法动作 |
| `invoke("restart", {seed: 42})` | 按给定种子重开，保持原暂停状态 |
| `__ludTest`、`__ludFeel` | 诊断和暂停。试玩台支持隐藏调试界面。塔防提供 `defense.damage` 和 `defense.speed`，调参也记入回放 |

[验证结果和复测命令](verification.md) 列出了体积、性能、历史 Web 模板覆盖范围与已知限制。
