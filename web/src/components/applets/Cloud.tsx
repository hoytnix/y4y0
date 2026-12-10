// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// The y4y0 Cloud applet (#tb-cloud, its panel #tb-cloud-panel): the guest's
// y4y0-cloud. The guest has no tray of its own (no D-Bus session bus, no
// status-notifier host), so the app shows up here, in the page's tray.
// - State comes from one guest read, `y4y0-cloud --check` through vm.exec()
//   (the binary hides its secrets there), on mount, every 30 s while
//   mounted and when the panel opens; parsed by parseCheck(). Not
//   installed, not signed in, an expired session and a failed read say so
//   plainly instead of failing.
// - The item: a cloud, dim while the system does not run or y4y0-cloud is
//   not installed; its tooltip has the account and the last sync. Always
//   shown, so the app is in the tray either way.
// - The panel: the state as its pill, then the account, the last sync, the
//   snapshot file and the local manifest (--check's words), with a plain
//   line where something is missing. The footer's Sync to cloud and
//   Restore from cloud (#tb-cloud-sync, #tb-cloud-restore) close the panel
//   and run `y4y0-cloud --sync` / `--restore` in a terminal in the guest,
//   where the binary asks for sign-in and the passphrase on its tty (a
//   pipe exec has none). No Monitor or Settings button: no System or
//   Settings section covers the cloud.
import { useEffect, useSyncExternalStore } from "react";
import { KW } from "../../kw.ts";
import type { KernelHandle } from "../../sdk.ts";
import { isHeld, isRunning, ui$, useStore } from "../../store.ts";
import type { PopoverProps } from "../ControlCenter.tsx";
import { CloudIcon } from "../icons.tsx";
import type { MenuItem } from "../Menu.tsx";
import { AppletButton, AppletFacts, AppletNote, AppletPanel, AppletSection, ICON, type AppletItemProps, type AppletTone } from "./Applet.tsx";

const ID = "cloud";
/** How often the mounted item re-reads the guest while it runs. */
const POLL_MS = 30_000;
/** Printed by CHECK_SH where y4y0-cloud is not on PATH. */
const MISSING = "__KW_NO_Y4Y0_CLOUD__";
const CHECK_SH = `if command -v y4y0-cloud >/dev/null 2>&1; then y4y0-cloud --check 2>&1; else echo ${MISSING}; fi`;

interface CloudData {
	/** Signed in to the service this guest's config points at. */
	signedIn: boolean;
	/** The stored account name (also another service's), or null. */
	user: string | null;
	/** The stored sign-in is for a different service URL. */
	otherService: boolean;
	/** The stored session has expired (sign in again). */
	expired: boolean;
	/** Last sync's time and direction ("2026-12-10 12:34 UTC (to cloud)"), or null (never). */
	lastSync: string | null;
	/** Snapshot file size as --check reports it ("missing" when there is none), or null. */
	snapshot: string | null;
	/** Local manifest status as --check reports it, or null. */
	manifest: string | null;
}

const NO_DATA: CloudData = { signedIn: false, user: null, otherService: false, expired: false, lastSync: null, snapshot: null, manifest: null };

interface CloudState extends CloudData {
	phase: "unknown" | "checking" | "ready" | "missing" | "error";
	/** Why the last read failed (kept beside good data too, briefly). */
	error: string | null;
}

let state: CloudState = { ...NO_DATA, phase: "unknown", error: null };
const listeners = new Set<() => void>();

function publish(next: CloudState): void {
	if ((Object.keys(next) as (keyof CloudState)[]).every((k) => next[k] === state[k])) return;
	state = next;
	for (const fn of listeners) fn();
}

/** One field of --check's output, trimmed, or null. */
const field = (out: string, re: RegExp): string | null => out.match(re)?.[1]?.trim() || null;

/** `y4y0-cloud --check`'s output as the panel's facts (the binary hides secrets there; nothing of its token is read). */
function parseCheck(out: string): CloudData {
	const status = field(out, /^\s*status:\s+(.+)$/m);
	const signedRaw = field(out, /^\s*signed in as:\s+(.+)$/m);
	const user = signedRaw && !signedRaw.startsWith("<") ? signedRaw.replace(/\s*\(stored for .*$/, "") : null;
	const lastRaw = field(out, /^\s*last sync:\s+(.+)$/m);
	const lastSync = lastRaw && lastRaw !== "Last sync: never" ? lastRaw.replace(/^Last sync:\s*/, "") : null;
	const snapRaw = field(out, /^\s*snapshot size:\s+(.+)$/m);
	const manifestLine = out.split("\n").find((l) => l.includes("local manifest:")) ?? "";
	const manifestParen = manifestLine.match(/\((.+)\)\s*$/)?.[1]?.trim() || null;
	return {
		signedIn: !!status?.startsWith("signed in to"),
		user,
		otherService: !!signedRaw?.includes("(stored for"),
		expired: /\bEXPIRED\b/.test(out),
		lastSync,
		snapshot: snapRaw?.startsWith("missing") ? "missing" : snapRaw,
		manifest: manifestParen?.startsWith("missing") ? "missing" : manifestParen,
	};
}

let inflight: Promise<void> | null = null;

/** Read the guest's y4y0-cloud state once (one --check at a time; a no-op while the system does not run). */
function refreshCloud(): Promise<void> {
	if (inflight) return inflight;
	inflight = (async () => {
		try {
			const vm = KW.vm as KernelHandle | undefined;
			if (!vm) return;
			const ui = ui$().get();
			if (!isRunning(ui) || isHeld(ui)) return;
			if (state.phase === "unknown") publish({ ...state, phase: "checking" });
			const r = await vm.exec("/bin/sh", ["-c", CHECK_SH], { timeout: 10_000, signal: AbortSignal.timeout(20_000) });
			const out = `${r.stdout}\n${r.stderr}`;
			if (out.includes(MISSING)) publish({ ...NO_DATA, phase: "missing", error: null });
			else publish({ ...parseCheck(out), phase: "ready", error: null });
		} catch (e) {
			const error = ((e as Error)?.message ?? String(e)).split("\n")[0] ?? "could not read the guest";
			// A failed refresh beside good data keeps showing it, with the failure as a note.
			if (state.phase === "ready" || state.phase === "missing") publish({ ...state, error });
			else publish({ ...state, phase: "error", error });
		} finally {
			inflight = null;
		}
	})();
	return inflight;
}

let refs = 0;
let timer: ReturnType<typeof setInterval> | null = null;

/** The guest's y4y0-cloud state, polled while any consumer (the item, the panel) is mounted. */
function useCloudState(): CloudState {
	const s = useSyncExternalStore((fn) => {
		listeners.add(fn);
		return () => { listeners.delete(fn); };
	}, () => state);
	useEffect(() => {
		refs++;
		if (refs === 1) {
			void refreshCloud();
			timer = setInterval(() => void refreshCloud(), POLL_MS);
		}
		return () => {
			refs--;
			if (refs === 0 && timer) { clearInterval(timer); timer = null; }
		};
	}, []);
	return s;
}

/** The pill's word and tone, and the item's one-line tooltip. */
function summary(s: CloudState, running: boolean): { word: string; tone: AppletTone; line: string } {
	if (!running) return { word: "Not running", tone: "pending", line: "y4y0 Cloud: once the system runs" };
	switch (s.phase) {
		case "unknown":
		case "checking": return { word: "Checking…", tone: "pending", line: "y4y0 Cloud: checking the guest…" };
		case "missing": return { word: "Not installed", tone: "off", line: "y4y0 Cloud: y4y0-cloud is not installed in the guest" };
		case "error": return { word: "Unavailable", tone: "err", line: `y4y0 Cloud: ${s.error ?? "could not read the guest"}` };
		default: break;
	}
	const last = s.lastSync ? `last sync ${s.lastSync}` : "never synced";
	if (s.expired) return { word: "Session expired", tone: "warn", line: `y4y0 Cloud: the sign-in session has expired; ${last}` };
	if (s.signedIn) return { word: "Signed in", tone: "ok", line: `y4y0 Cloud: signed in as ${s.user ?? "?"}; ${last}` };
	return { word: "Not signed in", tone: "warn", line: `y4y0 Cloud: not signed in; ${last}` };
}

export function CloudItem(props: AppletItemProps) {
	const s = useCloudState();
	const running = useStore((st) => isRunning(st) && !isHeld(st));
	const sm = summary(s, running);
	return (
		<AppletButton id={ID} title={sm.line} tone={sm.tone === "warn" || sm.tone === "err" ? sm.tone : undefined} off={!running || s.phase === "missing"} {...props}>
			<CloudIcon size={ICON} />
		</AppletButton>
	);
}

/** Run `y4y0-cloud <flag>` in a terminal in the guest (where it can ask for sign-in and the passphrase); the panel closes. */
function runInTerminal(flag: "--sync" | "--restore", pick: (it: MenuItem) => void): void {
	const label = flag === "--sync" ? "Sync to cloud" : "Restore from cloud";
	pick({
		label,
		run: () => {
			const open = KW.windows?.open({ file: "/bin/sh", args: ["-c", `exec y4y0-cloud ${flag}`], name: `y4y0-cloud ${flag}` });
			if (!open) { KW.ui?.toast("The terminal is not available yet"); return; }
			void open.catch((e: unknown) => KW.ui?.toast(`${label}: ${(e as Error)?.message ?? "could not open a terminal"}`));
		},
	});
}

export function CloudPanel(props: PopoverProps) {
	const s = useCloudState();
	const running = useStore((st) => isRunning(st) && !isHeld(st));
	useEffect(() => { void refreshCloud(); }, []);
	const sm = summary(s, running);
	const account = s.signedIn ? (s.user ?? "Signed in")
		: s.expired && s.user ? `${s.user} (expired)`
		: s.otherService && s.user ? `${s.user} (another service)`
		: "Not signed in";
	const signNote = s.signedIn ? null
		: s.expired ? "The sign-in session has expired: Sync or Restore prompts for sign-in in a terminal."
		: s.otherService ? "The stored sign-in is for another service URL: Sync or Restore prompts for sign-in in a terminal."
		: "Not signed in: Sync or Restore prompts for sign-in in a terminal.";
	return (
		<AppletPanel id={ID} title="y4y0 Cloud" icon={<CloudIcon size={16} />} state={sm.word} tone={sm.tone} width={340}
			actions={(pick) => (
				<>
					<button id={`tb-${ID}-sync`} type="button" data-autofocus="" className="btn btn-sm btn-primary my-1 pointer-coarse:h-9" disabled={!running}
						title={running ? "Run y4y0-cloud --sync in a terminal in the guest" : "Once the system runs"}
						onClick={() => runInTerminal("--sync", pick)}>Sync to cloud</button>
					<button id={`tb-${ID}-restore`} type="button" className="btn btn-sm my-1 pointer-coarse:h-9" disabled={!running}
						title={running ? "Run y4y0-cloud --restore in a terminal in the guest" : "Once the system runs"}
						onClick={() => runInTerminal("--restore", pick)}>Restore from cloud</button>
				</>
			)} {...props}>
			<AppletSection>
				{!running ? <AppletNote>Once the system runs, this shows y4y0-cloud's state in the guest.</AppletNote>
					: s.phase === "unknown" || s.phase === "checking" ? <AppletNote>Checking the guest…</AppletNote>
					: s.phase === "missing" ? (
						<>
							<p id={`tb-${ID}-missing`} className="font-sans text-[12px] leading-snug text-fg">y4y0-cloud is not installed in the guest.</p>
							<p className="font-sans text-[11.5px] leading-snug text-muted">Install it in the guest: the first login offers to install it, or download the package from github.com/hoytnix/y4y0-cloud/releases/latest and install it in a terminal.</p>
						</>
					)
					: s.phase === "error" ? (
						<>
							<p id={`tb-${ID}-error`} className="font-sans text-[12px] leading-snug break-words text-err">Could not read the guest: {s.error}</p>
							<button id={`tb-${ID}-retry`} type="button" className="btn btn-sm self-start pointer-coarse:h-9" onClick={() => void refreshCloud()}>Try again</button>
						</>
					) : (
						<>
							<AppletFacts items={[
								["Account", account],
								["Last sync", s.lastSync ?? "never"],
								["Snapshot", s.snapshot ?? "–"],
								["Local manifest", s.manifest ?? "–"],
							]} />
							{signNote && <p className="font-sans text-[11.5px] leading-snug text-warn">{signNote}</p>}
							{s.snapshot === "missing" && <p className="font-sans text-[11.5px] leading-snug text-muted">No local snapshot file (export it from the y4y0 page first).</p>}
							{s.error && <p className="font-sans text-[11.5px] leading-snug break-words text-warn">Could not refresh: {s.error}</p>}
							<p className="font-sans text-[11.5px] leading-snug text-faint">Sync and Restore run in a terminal in the guest, where y4y0-cloud asks for your passphrase.</p>
						</>
					)}
			</AppletSection>
		</AppletPanel>
	);
}

