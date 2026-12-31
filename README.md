# LudLite

A small, dependency-free Web game runtime for deterministic play, replay and LudBuild previews. ES modules with TypeScript declarations.

LudLite 是面向 Web 小游戏的轻量 2D 引擎。游戏规则在 Node 和浏览器中共用，键鼠、触屏与试玩操作可以走同一套校验。

## 安装

推荐使用 [GitHub Release v0.1.0](https://github.com/ludbuild/ludlite/releases/tag/v0.1.0) 中的预编译包。包含 JS、类型声明和 MIT 许可，无运行时依赖。无需 npm 账号，也无需编译引擎。

```sh
npm install https://github.com/ludbuild/ludlite/releases/download/v0.1.0/ludbuild-ludlite-0.1.0.tgz
```

如需从源码安装，可以用 `npm install github:ludbuild/ludlite#v0.1.0`。此方式需要 Git、构建依赖和 npm 的安装脚本。两种方式的导入名都是 `@ludbuild/ludlite`。官方 Web 模板已附带同一版本，无需重复安装。

## 运行一局并重放

把以下代码保存为 `game.mjs`，用 Node.js 22.14 或更新版本运行 `node game.mjs`。

```js
import { Session, actionsFor, integer } from "@ludbuild/ludlite"

const action = actionsFor()
const game = {
  id: "runner/1",
  initial: () => ({ x: 0, speed: 0 }),
  actions: {
    start: action("Start moving", { speed: integer(1, 8) },
      state => state.speed === 0,
      (state, args) => { state.speed = args.speed })
  },
  step: state => { state.x += state.speed },
  observe: state => ({ x: state.x })
}

const run = new Session(game, 42)
run.send("start", { speed: 2 })
run.advance(60)
const copy = new Session(game)
copy.restore(run.record())
console.log(copy.observe().x) // 120
```

`Session` 类似只通过动作更新的 Vue store。参数错误会抛错，游戏规则拒绝时返回 `false`，只有成功动作才进入回放。每步代表游戏内的 1/60 秒。规则应只使用游戏状态和种子，修改规则后同步更换游戏 ID。单局回放最多记录 30 分钟逻辑时间和 24,000 次成功动作。

## 接入浏览器

在使用 Vite 等打包工具的页面里放一个 `<canvas>`。沿用上面的 `game`，用下面的代码启动。

```js
import { Player, surface, attachPreview } from "@ludbuild/ludlite/browser"

const { ctx, width, height } = surface(document.querySelector("canvas"), 480, 160)
const player = new Player(game, {
  draw({ x }) {
    ctx.fillStyle = "#122337"
    ctx.fillRect(0, 0, width, height)
    ctx.fillStyle = "#ffbe54"
    ctx.fillRect(x % width, 72, 16, 16)
  }
})
attachPreview(player)
ctx.canvas.addEventListener("pointerdown", () => player.send("start", { speed: 2 }),
  { signal: player.signal })
```

卸载页面组件时调用 `player.dispose()`。`attachPreview` 只在 LudBuild 注入输入宿主后注册操作、暂停、单步与重开接口。已有游戏循环的项目可以用 `mountGame(read, commands, paused)` 暴露有限的动作，每个动作提供说明、允许的参数名和调用规则的函数。宿主标记仅用于切换调试功能。

| 入口 | 用途 |
| --- | --- |
| `@ludbuild/ludlite` | 动作、固定步长、种子随机、回放、空间查询和弹道判定 |
| `@ludbuild/ludlite/browser` | 画布、键鼠与触屏、精灵图、音效、存档和试玩接口 |
| `@ludbuild/ludlite/canvas` | 官方模板使用的轻量场景绘制子集，3D 绘制仍由 Three.js 负责 |

开发仓库的 `docs/development.md` 提供试玩台、塔防和平台跳跃示例的运行说明。

## License

MIT © 2026 996-ugc. See `LICENSE` and `THIRD_PARTY_NOTICES.md`.
