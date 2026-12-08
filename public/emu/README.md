# Emulator cores for the game players

The GBA and DS players use RetroArch with a libretro core, built for the
browser (Emscripten, single-threaded). The 3DS Player uses Azahar (below). They're served
from here instead of a CDN, and each app only downloads its core when a game is
first started.

## GBA Player: `mgba_libretro.js`, `mgba_libretro.wasm`

- Source: `retroarch/mgba_libretro.zip` from
  [arianrhodsandlot/retroarch-emscripten-build](https://github.com/arianrhodsandlot/retroarch-emscripten-build)
  at tag `v1.22.2` (the libretro buildbot's own Emscripten build), unzipped and unchanged.
  - `mgba_libretro.js` sha256 `08bfc90519bce409a72f206a28b78f02bda913ff7af22c2f36fb6b35734e5456`
  - `mgba_libretro.wasm` sha256 `3a80ac96ae8e82628ed483e8bb528669b03e7186a2cf90abf89a6d66c3aba6bb`
- RetroArch: GPL-3.0, <https://github.com/libretro/RetroArch>
- mGBA: MPL-2.0, <https://github.com/mgba-emu/mgba> (libretro core:
  <https://github.com/libretro/mgba>)
- Driven from the page by [Nostalgist.js](https://github.com/arianrhodsandlot/nostalgist) (MIT, an npm dependency).

To update, download the same zip at a newer tag (match the `coreVersion` in
`node_modules/nostalgist/dist/nostalgist.js`), unzip it here, and update the
hashes above.

## DS Player: `melonds_libretro.js`, `melonds_libretro.wasm`

- Source: `melonds-wasm.data` (a 7z archive) from the npm package
  [`@emulatorjs/core-melonds@4.2.3`](https://www.npmjs.com/package/@emulatorjs/core-melonds),
  EmulatorJS's build of RetroArch with melonDS, unpacked and unchanged. This is
  the non-threaded build (the `-thread-` ones need cross-origin isolation).
  - `melonds_libretro.js` sha256 `07fb6dc287a24b05006980a4f6427fb07b60ac658e3d51935c3ec2f9062c5190`
  - `melonds_libretro.wasm` sha256 `944049ac4beb60dd304c1596dfa56ba0fd8fb7aa817031ec291e47fc5c3a0856`
- melonDS (EmulatorJS's fork of libretro's): GPL-3.0,
  <https://github.com/EmulatorJS/melonDS>; upstream <https://github.com/melonDS-emu/melonDS>
- RetroArch (EmulatorJS's fork): GPL-3.0, <https://github.com/EmulatorJS/RetroArch>
- Driven directly by `src/os/apps/nds-emu.js` (EmulatorJS's own loader isn't used).
- No DS BIOS or firmware is included or needed: melonDS boots games with its
  own free replacements.

To update: `npm pack @emulatorjs/core-melonds@<version>`, extract
`melonds-wasm.data` (`tar xf` reads 7z on macOS), copy the two files here and
update the hashes above. Check `nds-emu.js` still matches the runtime's API
(`EJS_Runtime`, `simulate_input`, `save_state_info`, `load_state`, …).

## 3DS Player: `3ds/`

- Source: [lushkiwi/web-3ds](https://github.com/lushkiwi/web-3ds) at commit `aa8d128`:
  the Azahar libretro core built to WebAssembly by `engines/azahar/scripts/build.sh`,
  staged by `web/scripts/stage-engine.sh` (`web/public/engine/`), and copied here.
  The worker-side files (`gaemboy3ds-*.js`) are that repo's `engines/azahar/web/`
  files, unchanged. `src/os/apps/azahar.js` is its `web/src/engine/azahar.js`.
  - `gaemboy3ds.js` sha256 `5c4dbd71092fd213e9b824ccd23d278cd6df25fe6c185933a4f92e6cf97a2fa1`
  - `gaemboy3ds.wasm` sha256 `d358e763abc1a54b613eb18af42e390b039bd5e671acd9132d7ac8548f8269bc`
- Azahar: GPL-3.0, <https://github.com/azahar-emu/azahar>; the web build is based on
  [gaemboy-3ds-web](https://github.com/DomenicoGonnelli/gaemboy-3ds-web) (GPL-3.0).
  The complete source, with our patches and build scripts, is the web-3ds repo above.
- Driven by `src/os/apps/n3ds-emu.js`.
- It runs on threads, so it needs a cross-origin-isolated page (COOP + COEP;
  `server/index.mjs` and `vite.config.js` send them).
- No BIOS, firmware, keys or system files are included. It plays decrypted dumps and homebrew.

To update: build and stage the engine in web-3ds, copy `web/public/engine/*`
(except `LICENSE.txt`) here and `web/src/engine/azahar.js` to `src/os/apps/`,
and update the commit and hashes above.

## Licences

`LICENSE-GPL-3.0.txt` is the GPL-3.0 these builds are distributed under.

No games are included. Players add their own, and they stay in that browser's
storage.
