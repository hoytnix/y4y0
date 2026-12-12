<!-- SPDX-License-Identifier: GPL-2.0-or-later -->
<!-- Copyright (C) 2026 Pooya Parsa <pooya@pi0.io> -->
# Building on macOS

y4y0 builds and runs on macOS (Apple Silicon and Intel). This guide was
verified on 2026-12-12 on an Apple A18 Pro running macOS 27.0.1, with
Homebrew clang 23.1.7, Node v26.13.1 and Zig 0.16.0. The Linux instructions
(`./setup.sh`) work unchanged once the macOS prerequisites below are in
place; everything macOS-specific is a matter of tool versions and paths,
handled by the build scripts themselves where possible.

## Prerequisites

1. **Command Line Tools** (SDK headers, `git`, a fallback `clang`):

   ```sh
   xcode-select --install
   ```

2. **Homebrew packages.** macOS ships BSD userland tools where the builds
   need GNU ones (`realpath -m`, `sha256sum -c --status`, `stat -c %s`,
   `nproc`, `tar --wildcards`, GNU Make ≥ 4.0 instead of 3.81, bash 4+
   instead of 3.2), and Homebrew's LLVM is keg-only, so its `clang` and
   `llvm-*` tools are not on `PATH` by default:

   ```sh
   brew install coreutils findutils llvm e2fsprogs cmake ninja xz zstd \
       make gnu-tar bash python meson pkg-config
   ```

   - `meson`, `pkg-config` and PyYAML (below) are only for the guest GL
     renderer (`gl/wasm/build.sh`), which the SDK build requires.
   - `qemu` is optional: `zig build test` compares the A64 test guests
     against `qemu-aarch64` when it is present and skips the comparison
     otherwise. Homebrew's `qemu` formula does not ship the user-mode
     binary by default.

3. **Node ≥ 24.20 with JSPI** (`WebAssembly.Suspending`), from
   [nodejs.org](https://nodejs.org/) or `brew install node`.
   `./setup.sh --check` verifies both the version and JSPI.

4. **Zig 0.16.x — from ziglang.org, not Homebrew.** `brew install zig`
   currently gives 0.17.x, which `setup.sh` rejects. Download the 0.16.0
   macOS tarball for your architecture, unpack it somewhere stable, and
   put it on `PATH` (or pass `ZIG=/path/to/zig` to the builds):

   ```sh
   # Apple Silicon (Intel: zig-x86_64-macos-0.16.0.tar.xz)
   curl -LO https://ziglang.org/download/0.16.0/zig-aarch64-macos-0.16.0.tar.xz
   tar -xf zig-aarch64-macos-0.16.0.tar.xz
   export PATH="$HOME/zig-aarch64-macos-0.16.0:$PATH"   # adjust for where you unpacked it
   zig version   # zig 0.16.0
   ```

5. **pnpm** (SDK and browser page builds): `brew install pnpm`, or
   `corepack enable pnpm`.

6. **PyYAML for the host `python3`** (the GL renderer's meson step imports
   `yaml`):

   ```sh
   python3 -m pip install --user pyyaml   # add --break-system-packages on externally managed installs
   ```

7. **Rosetta 2 on Apple Silicon** (only for the guest GL renderer): the
   pinned Emscripten macOS archive contains x86_64 binaries, which run
   under translation on arm64. Rosetta is normally already installed; if
   `emcc` fails with `Exec format error`, run
   `softwareupdate --install-rosetta`.

Optional: guest Vulkan's SPIR-V translator
(`vk/build.sh naga`, included in the SDK `dist/`) needs a Rust
`wasm32-unknown-unknown` target:

```sh
rustup target add wasm32-unknown-unknown
```

Without it the build succeeds and the SDK simply has no guest Vulkan
translator (`createKernel({ vk })` then fails at the guest's first Vulkan
instance).

## PATH setup

The builds need GNU userland tools and Homebrew's LLVM/e2fsprogs ahead of
the macOS ones. Put their `gnubin`/`bin`/`sbin` directories first:

```sh
export PATH="$(brew --prefix coreutils)/libexec/gnubin:\
$(brew --prefix findutils)/libexec/gnubin:\
$(brew --prefix llvm)/bin:\
$(brew --prefix e2fsprogs)/sbin:\
$(brew --prefix e2fsprogs)/bin:$PATH"
```

`brew --prefix` resolves to `/opt/homebrew` on Apple Silicon and
`/usr/local` on Intel. Add this to your shell profile, or run it in each
terminal before building.

What each part is for:

- **coreutils `gnubin`**: GNU `realpath -m`, `sha256sum`, `stat`, `nproc`.
- **findutils `gnubin`**: GNU `xargs -0r`.
- **llvm `bin`**: `clang` ≥ 21 with the wasm64 target, plus `llvm-ar`,
  `llvm-nm`, `ld.lld` and friends (the kernel build symlinks these into
  `vendor/toolchain/bin` together with the patched `wasm-ld`).
- **e2fsprogs `sbin`**: `mke2fs`, `debugfs`, `e2fsck` for the data disk
  template and distro test images.

No further manual tool selection is needed: where macOS's versions are
too old, the builds pick Homebrew's automatically — `gmake` for `make`
(GNU Make ≥ 4.0) and `gtar` for `tar` (GNU flags) via
`kernel/tools/env.sh` (`use_real_host_tools`), with the same preference
reflected in `setup.sh --check`.

## Build

```sh
./setup.sh --check   # prerequisites; lists anything missing with a hint
./setup.sh           # zig build, then kernel/build.sh all
```

`./setup.sh` checks prerequisites, then runs `zig build` (kwemu library,
test harness, test guests) and `kernel/build.sh all`: the patched
`wasm-ld` toolchain, Binaryen, the UP and SMP kernels and their
32-bit-memory variants, the data disk template, the base initramfs and
the bundle, and the Alpine and Debian distro images. It is idempotent:
re-running resumes or rebuilds incrementally. A fresh clone downloads
the pinned inputs into `vendor/` (kernel base, LLVM 22.1.8 sparse,
Binaryen, distro tarballs; about 5 GiB of disk in total, measured here:
7.3 GiB for the whole `vendor/` tree including sources, downloads and
the Emscripten toolchain) and, on the machine above, took 7 min 36 s
incrementally over an existing `vendor/`.

Then the remaining pieces the SDK and page need:

```sh
zig build test         # kwemu unit tests and A64 guests (qemu comparison optional, above)
bash gl/wasm/build.sh  # guest GL renderer (virgl.mjs/.wasm); fetches Emscripten (~300 MB download)
pnpm install
pnpm build             # the JavaScript SDK -> dist/
pnpm build:web         # the browser page -> web/.output/
```

Outputs:

| Output | Path |
| --- | --- |
| Kernel bundle (UP kernel + base initramfs + SMP patch) | `vendor/build/bundle/unkernel.wasm` |
| UP kernel, wasm64 and 32-bit-memory | `vendor/build/kernel/vmlinux`, `vmlinux32.wasm` |
| SMP kernel | `vendor/build/kernel-smp/` |
| Distro images and index | `vendor/build/distro/{alpine,debian}.{erofs,ext4}`, `distros.json` |
| Guest GL renderer | `vendor/build/gl-wasm/virgl.{mjs,wasm}` |
| SDK | `dist/` (`node.mjs`, `web.mjs`, `cli.mjs`, `unkernel.wasm`) |
| Browser page | `web/.output/` |

## Run and verify

```sh
node js/cli.ts                                                     # Alpine shell; Ctrl-] quits
node js/cli.ts --distro debian                                     # Debian (--distro none: the base shell)
node js/cli.ts --append "console=hvc0 rdinit=/usr/bin/kwtest"      # kernel tests as /init
node js/cli.ts --cpus 2 --append "console=hvc0 rdinit=/usr/bin/kwtest"   # the same on the SMP kernel
pnpm dev                                                           # browser page at http://localhost:8080/
```

Expected results (measured here): both kwtest runs end with
`kwtest: 0 failure(s)` and exit `0`; the Alpine boot shows
`Welcome to Alpine Linux v3.24 on unkernel (aarch64)` and powers off
cleanly. `zig build test` passes (1214 `ok` lines here; the
`qemu-aarch64` comparison is skipped without that binary).

## macOS-specific notes

- **Mach-O binaries are accepted as real tools.** The prerequisite checks
  (`kernel/tools/env.sh` `real_bin`/`is_real_bin`, `setup.sh` `tool`)
  treat ELF and Mach-O (thin and fat) executables alike, and still skip
  wrapper scripts ahead of them on `PATH`.
- **The kernel's host tools get Linux headers from a shim.** macOS has no
  `<elf.h>` or `<byteswap.h>`, which the kernel build's host programs
  (`scripts/mod`, `recordmcount`, `insert-sys-cert`) include.
  `kernel/tools/host-shim/` carries minimal versions, and on Darwin
  `use_real_host_tools` writes `gcc`/`cc`/`c++`/`g++` wrappers in
  `vendor/toolchain/host-bin` that add that directory to the include
  path. Do not override `HOSTCC` yourself.
- **Binaryen and Emscripten fetch macOS archives.** `kernel/build.sh`
  pins the `arm64-macos` and `x86_64-macos` Binaryen 133 tarballs (and
  falls back to a `wasm-opt` on `PATH`, e.g. `brew install binaryen`);
  `gl/wasm/pins.sh` pins the `mac/` Emscripten archive of the same build
  id as the Linux one. The Emscripten clang is x86_64-only (Rosetta on
  Apple Silicon), so the GL renderer build is slower there; nothing else
  runs translated.
- **`setup.sh` checks the GNU `make` and `tar` it will actually use**
  (preferring `gmake`/`gtar`), so a stock macOS 3.81/BSD tar fails the
  check with a Homebrew hint instead of failing mid-build.
- **Intel Macs**: use the `zig-x86_64-macos` tarball; `brew --prefix`
  gives `/usr/local`, and the steps above are otherwise identical.
- **Downloads and quarantine**: tarballs fetched with `curl` from the
  terminal are not quarantined. If you download Zig in the browser and
  macOS refuses to run it, clear the attribute once:
  `xattr -dr com.apple.quarantine ~/zig-aarch64-macos-0.16.0`.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `GNU Make >= 4.0 is required. Your Make version is 3.81` | `brew install make`, and make sure `/opt/homebrew/bin` (for `gmake`) precedes `/usr/bin` on `PATH`. |
| `tar: Option --wildcards is not supported` | BSD tar. `brew install gnu-tar`; the builds use `gtar` automatically when present. |
| `realpath: illegal option -- m` | GNU coreutils not first on `PATH`; use the PATH block above. |
| `sha256sum ... --status` rejected / checksum steps fail | BSD `sha256sum` lacks `--status`; the coreutils `gnubin` PATH above provides GNU `sha256sum`. |
| `emcc: error: ... Exec format error` | Rosetta 2 missing on Apple Silicon: `softwareupdate --install-rosetta`. |
| `python3 is missing modules: yaml` (GL build) | `python3 -m pip install --user pyyaml`. |
| `need Zig 0.16.x, have 0.17.x` | Homebrew's `zig` is too new; use the 0.16.0 tarball from ziglang.org (above). |
| `clang ... cannot target wasm64` | Apple's clang from Command Line Tools always can, but the `llvm-*` tools are missing; put `$(brew --prefix llvm)/bin` on `PATH` (`brew install llvm`). |

For what to run after a change (quick checks per area), see
`.agents/testing.md`; for the build layout, `kernel/README.md` and
`guest/README.md`.
