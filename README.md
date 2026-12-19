![Kern — browser game engine](docs/images/kern.svg)

[Quick start](#quick-start) · [Playground](#playground) · [Multiplayer](#multiplayer) · [Runtime SDK](#runtime-sdk) · [CLI and MCP](#cli-and-mcp) · [Changelog](CHANGELOG.md)

**Kern** runs the same fixed-step Rust simulation in a browser game and in headless tests. Walk up to a car, drive it through a village, then replay the trip and compare state hashes. The Playground renders the scene with Three.js, using static worlds from Forma.

[![Kern Playground showing the player next to the red car in Valley, with the live inspector open](docs/images/playground.jpg)](docs/images/playground.jpg)

## Quick start

Install stable Rust with Edition 2024 support, Node.js 22.18 or newer, and npm. From the repository root, run the following commands. The first two are one-time setup.

```sh
rustup target add wasm32-unknown-unknown
cargo install wasm-pack --locked
cd examples/web-demo
npm ci
npm run dev
```

Open [Valley](http://127.0.0.1:5173/?scene=explore&run). If Vite picks another port, use the address it prints with `/?scene=explore&run`. The Playground interface and most detailed guides are in German.

1. Press **E** when **Einsteigen** appears to get into the red car.
2. Accelerate with **W**, steer with **A** and **D**, and press **V** to cycle through [cameras](docs/cameras.md).
3. Brake with **S** until the car stops. Press **E** to get out.
4. Sprint toward the fountain with **Shift + W** and jump with **Space**. Pause with **P** and advance one tick at a time with **N**.

Press **P** again to resume or **R** to reset. See the [Valley guide](docs/exploration.md) for all controls and limitations.

## Playground

| [Physics sandbox](http://127.0.0.1:5173/?scene=sandbox&run) | [Character controller](http://127.0.0.1:5173/?scene=character&run) |
| --- | --- |
| [![Red car, blue spheres and rows of colored crates in the sandbox](docs/images/sandbox.jpg)](docs/images/sandbox.jpg) | [![Player facing steps and three ramps of increasing steepness](docs/images/parcours.jpg)](docs/images/parcours.jpg) |
| Drive into the crates and step through the [collisions](docs/physics.md). Add a shower of spheres, then remove the oldest 50. | Try the ramps from left to right. How steep a slope can the [controller](docs/controllers.md) climb? |

Use the scene menu in the top left or open a scene directly while Vite is running.

| Scene | Try this |
| --- | --- |
| [Racing](http://127.0.0.1:5173/?scene=racing&run) | Hold **Space** in a turn to apply the handbrake. Compare the [Touring profile](docs/racing-compatibility.md). |
| [Forma world](http://127.0.0.1:5173/?scene=forma&run) | Enable **Collider** to compare meshes with their [collision shapes](docs/forma-integration.md). |
| [Animation](http://127.0.0.1:5173/?scene=animation&run) | Watch the character transition between [animations](docs/animations.md). |
| [Foundation](http://127.0.0.1:5173/?scene=foundation&run) | Select a cube and follow its position in the live inspector. |
| [Entity stress test](http://127.0.0.1:5173/?scene=stress&run) | Compare simulation, WASM transfer and rendering times. See [benchmarks](docs/benchmarks.md). |

## Multiplayer

[Sprint](http://127.0.0.1:5173/sprint.html) and [Parcours](http://127.0.0.1:5173/parcours.html) share the same [round rules](docs/rounds.md). Press **W** to start the countdown and clear four gates in 30 seconds. **F** respawns your character or vehicle and **R** restarts the round. Replay or export the result when you finish.

- **One screen** — Race three bots by default, select **Solo** for a time trial or **Zu zweit** for a [local duel](docs/multiplayer.md) with WASD and the arrow keys.
- **Two to four browser windows** — Choose **Lokaler Server** in [Sprint](http://127.0.0.1:5173/sprint.html?net) or [Parcours](http://127.0.0.1:5173/parcours.html?net). Set the simulation rate (60 or 120 Hz) and snapshot rate (10, 20, 30 or 60 per second). Create a room and join by code in the other windows. Everyone selects **Bereit**, then the host starts the race. Select **Revanche** for a rematch.
- **Matchmaking** — **Schnellspiel** groups players by mode and rates. Play as a guest, use a shared profile or create a local account. Spectators can join by code. See [profiles and replays](docs/profiles.md).

For persistent rooms, run `npm run build` followed by `npm run server` in `examples/web-demo`. Open [Sprint](http://127.0.0.1:5190/sprint.html?net) or [Parcours](http://127.0.0.1:5190/parcours.html?net). The standalone server saves rooms to SQLite in `.engine/rooms-5190.sqlite`. Vite keeps them in memory. Restart on the same port, wait for the tabs to reconnect, then have everyone confirm **Bereit** before the host selects **Runde fortsetzen**. A crash can cost about a second of progress. See [networking and recovery](docs/network.md).

For the separate Hoprift account services, party flow and game servers, follow the [local platform setup](platform/README.md).

## Runtime SDK

Run `npm run kern:release` from the repository root to build the private `@kern/runtime` package and test it in an isolated consumer under Node.js and Chromium. Set `KERN_BROWSER` if Chromium is outside the default locations. The [SDK guide](docs/sdk.md) shows how to follow a player with `rigFromPreset('vehicle.chase')` in Kern 0.22.0, interpolate the camera and reset the game.

### Architecture

| Module | Responsibility |
| --- | --- |
| [engine-core](crates/engine-core) | Rust simulation of vehicles, characters, rigid bodies and terrain. Its only dependency is `glam`. |
| [engine-wasm](crates/engine-wasm) | Batched calls and reusable typed array buffers. |
| [engine-runtime](packages/engine-runtime) | Renderer-independent TypeScript for scene setup, Forma packages, replays and tests. |
| [Kern Playground](examples/web-demo) | Input, Three.js rendering, live inspector and controls. |
| [Tools](tools) | CLI, MCP server, validation and comparisons with Racing. |

[Architecture](docs/architecture.md) · [Shared modules](docs/shared.md) · [Roadmap](ENGINE-PLAN.md) · [Handoff](HANDOFF.md) · [Tasks](TASKS.md) · [Agent guidelines](AGENTS.md)

## CLI and MCP

After the first WASM build, open a second terminal in the repository root. Simulate a slalom without a browser and save the replay.

```sh
node tools/engine-cli.ts replay_run --script slalom --save slalom.rply
```

The [MCP server](docs/mcp.md) exposes the same operations. For example, `explore_check` verifies that the player can only exit the car after it stops.

<details>
<summary>More commands and output format</summary>

```sh
node tools/engine-cli.ts list
node tools/engine-cli.ts engine_status
node tools/engine-cli.ts engine_outline --module engine-core --detail --max 30
node tools/engine-cli.ts engine_diff --save
node tools/engine-cli.ts benchmark_run --suite collision
node tools/engine-cli.ts game_preview --scene course
node tools/engine-mcp.ts
```

Operations return JSON with `op`, `version`, `ok` and `ms`. Lists include `items` and `more`. Limit results with `--max` or expand them with `--detail`. Exit codes are 0 for success, 1 for failure and 2 for invalid usage.

</details>

## Validation

For the full set of maps and test fixtures, place the Forma checkout in `../agent-threejs-os`, install its dependencies and make sure the [pinned world and asset revisions](docs/phase-24.md) are available. Run these commands from the Kern root after installing the demo dependencies.

```sh
node tools/prepare-forma.mjs
cargo fmt --all --check
cargo test --workspace
cargo clippy --workspace --all-targets -- -D warnings
cargo clippy -p engine-wasm --target wasm32-unknown-unknown -- -D warnings
cd examples/web-demo
npm run build
npm test
npm run test:browser
node ../../tools/engine-cli.ts game_validate --rust
```

See the [integration guide](docs/integration.md) for browser checks. Run `node --expose-gc ../../tools/quality.ts` from the demo directory for long simulations and invalid inputs. Use `node ../../tools/racing-compare.ts` for a read-only comparison with a neighboring Racing checkout.
