// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The page settings' travelling copy in the guest: ~/.config/y4y0/settings.json
// (the default user's home; /home/user/.config/y4y0/settings.json in the
// stock images). y4y0-cloud syncs that file as a regular file under /, so
// the settings follow the guest between machines (see the y4y0-cloud
// README, Page settings):
//
// - every saveSettings() mirrors its JSON into the guest file here
//   (atomically: a temp file in the same directory, then a rename; empty
//   settings remove the file), through the same vm.spawn() stdin path an
//   upload uses (upload.ts);
// - at boot (boot.ts showBase, once user space runs), the guest file is
//   read back and adopted into localStorage when it differs — the restore
//   path: y4y0-cloud --restore in the guest wrote the file, this browser
//   may hold older (or no) saved settings — then the current settings are
//   pushed back, so the file is the one the next sync carries.
//
// localStorage stays authoritative inside the page; the guest file is the
// copy that travels. Boot-time settings (mem, distro, cpus, ...) apply
// from the next load, as always.
import { adoptSettings, keptSettings, loadSettings, onSettingsSaved, parseSettingsJson } from "./config.ts";
import type { KernelHandle } from "./sdk.ts";

/** Writes stdin as $HOME/.config/y4y0/settings.json selects it (its directory made). */
const WRITE_SH = `set -e
d="$HOME/.config/y4y0"
mkdir -p "$d"
t=$(mktemp "$d/.settings.XXXXXX")
trap 'rm -f "$t"' EXIT
cat >"$t"
chmod 644 "$t"
mv "$t" "$d/settings.json"`;

/** Removes the guest settings file (no settings to travel). */
const REMOVE_SH = `rm -f -- "$HOME/.config/y4y0/settings.json"`;

/** Prints the guest settings file (nothing, exit 1, where there is none). */
const READ_SH = `cat -- "$HOME/.config/y4y0/settings.json"`;

/** Mirror `json` (the saved settings JSON, "" for none) into the guest file. */
export async function pushSettingsToGuest(vm: KernelHandle, json: string): Promise<void> {
	if (!json) {
		const r = await vm.exec("/bin/sh", ["-c", REMOVE_SH], { timeout: 10000 });
		if (r.exitCode !== 0) throw new Error(`removing the guest settings file failed: ${r.stderr.trim()}`);
		return;
	}
	const p = await vm.spawn("/bin/sh", ["-c", WRITE_SH], { pty: false });
	const fed = new Blob([json]).stream().pipeTo(p.stdin).then(() => null, (e: unknown) => e as Error);
	const [out, err, fedErr] = await Promise.all([new Response(p.stdout).text(), new Response(p.stderr).text(), fed]);
	const end = await p.ended.catch(() => null);
	if (end?.type !== "exit" || end.code !== 0) {
		throw new Error(`writing the guest settings file failed: ${err.trim() || (fedErr?.message ?? "") || out.trim() || "the guest's program ended"}`);
	}
}

/** The settings in the guest file, or null where there is none (or it does not parse). */
export async function pullSettingsFromGuest(vm: KernelHandle): Promise<Record<string, string> | null> {
	const r = await vm.exec("/bin/sh", ["-c", READ_SH], { timeout: 10000 });
	if (r.exitCode !== 0) return null;
	return parseSettingsJson(r.stdout);
}

/** Adopt the guest file's settings into localStorage where they differ, then
 *  push the saved settings back so the file is current: true where adopted. */
export async function syncSettingsWithGuest(vm: KernelHandle): Promise<boolean> {
	const guest = await pullSettingsFromGuest(vm);
	const adopted = guest !== null && adoptSettings(guest);
	const keep = keptSettings(loadSettings());
	await pushSettingsToGuest(vm, Object.keys(keep).length ? JSON.stringify(keep) : "");
	return adopted;
}

let installed = false;

/** Mirror every later saveSettings() into the running guest (boot.ts, once). */
export function initSettingsGuestSync(getVm: () => KernelHandle | undefined, log: (message: string) => void = () => {}): void {
	if (installed) return;
	installed = true;
	onSettingsSaved((json) => {
		const vm = getVm();
		if (!vm) return;
		void pushSettingsToGuest(vm, json).catch((e: unknown) => log(`[host] settings guest file: ${(e as Error)?.message ?? e}`));
	});
}
