import { Session } from "../src/core/index.js";
import { harbor } from "../examples/harbor/rules.js";

const session = new Session(harbor);
// @ts-expect-error UI cannot directly mutate coins.
session.state.gold = 999;
// @ts-expect-error Nor can it mutate a nested tower.
session.state.towers[0]!.level = 3;
// @ts-expect-error Unknown action.
session.send("buildAll", {});
// @ts-expect-error Required numeric input.
session.send("build", { slot: "3" });
// @ts-expect-error Command arguments are closed, even for no-argument commands.
session.send("wave", { seed: 11 });
