// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// NetStack backend wrapper that answers plain-HTTP connections to chosen
// host names with the host's fetch() instead of the inner backend: a
// minimal HTTP/1.1 server per connection (GET, HEAD, POST, PUT, DELETE
// and PATCH, with a Content-Length or chunked body buffered whole up to
// MAX_BODY, keep-alive with pipelining, answered strictly in order; a
// request is fetched only once its body is complete). A string route
// fetches up to PREFETCH pipelined requests at once. Everything else
// goes to the inner backend. Bodies and headers are never logged (a
// routed API's sign-in password and token travel in them).
//
//   fetchRoutes(inner, { "example.org": "https://cors.example/base" })
//
// A routed name resolves to a reserved address of 198.51.100.0/24
// (TEST-NET-2: outside Wisp's 198.18.0.0/15 and the guest's 10.0.2.0/24,
// and passed through by NetStack.backendHost()). A connection to it on port
// 80 is served here; on another port it goes to the inner backend by name
// (https to the real host), or is refused without one. UDP to it is refused.
// UDP to anything else goes to the inner backend's udp(), if it has one.
//
// A string route rewrites the URL's prefix (http://HOST/path?q becomes
// BASE/path?q) and forwards the guest's headers except the hop-by-hop
// ones in HOP_HEADERS (fetch sets its own Host and Content-Length); a
// function route gets a Request with the same headers and the body. A
// GET or HEAD body is consumed but not forwarded (fetch forbids it).

import type { NetBackend, NetConnection, NetConnectionEvents, NetDatagramEvents, NetDatagramSocket } from "./net.ts";

/** A base URL (prefix rewrite) or a handler. */
export type FetchRoute = string | ((req: Request) => Response | Promise<Response>);

export interface FetchRoutesOptions {
	log?: (msg: string) => void;
}

/** close() aborts every served request and closes the inner backend. */
export interface FetchRoutesBackend extends NetBackend {
	close(): void;
}

/** Response headers copied into the answer (besides the length and framing). */
const COPY_HEADERS = ["Content-Range", "ETag", "Last-Modified", "Accept-Ranges", "Content-Type"];
/** Guest headers not forwarded: hop-by-hop, plus Host and Content-Length, which fetch sets itself. */
const HOP_HEADERS = new Set(["host", "connection", "keep-alive", "transfer-encoding", "content-length", "upgrade", "proxy-connection", "te"]);
/** Methods a routed connection serves; others answer 405. */
const METHODS = new Set(["GET", "HEAD", "POST", "PUT", "DELETE", "PATCH"]);

const ROUTE_BASE = (198 << 24 | 51 << 16 | 100 << 8) >>> 0;
const MAX_ROUTES = 254;
const MAX_HEAD = 16 * 1024;
/** The largest request body buffered whole (a routed API's objects are a few MiB); larger answers 413. */
const MAX_BODY = 32 * 1024 * 1024;
/**
 * Pipelined requests of a string route fetched at once, the one being
 * answered included: the later ones wait for their fetch's answer while
 * the earlier bodies stream, so their round trips overlap (apt pipelines
 * a package list's downloads on one connection). Their bodies are read
 * only in turn, so the fetch's own backpressure bounds what they hold.
 */
const PREFETCH = 4;
const REASONS: Record<number, string> = {
	200: "OK", 201: "Created", 204: "No Content", 206: "Partial Content", 301: "Moved Permanently", 302: "Found", 304: "Not Modified",
	400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed", 409: "Conflict",
	413: "Content Too Large", 416: "Range Not Satisfiable",
	431: "Request Header Fields Too Large", 500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable",
};

const enc = new TextEncoder();
/**
 * Bytes to a string, one char per byte (0-255), and back with
 * latin1Bytes(): the parser's buffer is a string. TextDecoder("latin1")
 * must not be used for this: the encoding standard maps that label to
 * windows-1252, whose 0x80-0x9F bytes decode to other code points and
 * would corrupt a binary body (heads are ASCII, which is why only
 * bodies noticed).
 */
const latin1String = (u8: Uint8Array): string => {
	let s = "";
	for (let i = 0; i < u8.length; i += 32768) s += String.fromCharCode(...u8.subarray(i, i + 32768));
	return s;
};
const latin1Bytes = (s: string): Uint8Array<ArrayBuffer> => {
	const out = new Uint8Array(s.length);
	for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 255;
	return out;
};
const ipStr = (ip: number) => `${ip >>> 24}.${(ip >>> 16) & 255}.${(ip >>> 8) & 255}.${ip & 255}`;
const normName = (s: string) => s.toLowerCase().replace(/\.$/, "");

interface Req {
	method: string;
	path: string;
	headers: [string, string][];
	/** Close the connection after this answer. */
	close: boolean;
	/** Answer this status without fetching (a bad request). */
	status?: number;
	/** Its body, once complete (queued requests only; a GET/HEAD body is consumed but never forwarded). */
	body?: Uint8Array<ArrayBuffer>;
	/** How its body is framed, from its head (while the parser collects it). */
	mode?: "length" | "chunked";
	/** Its Content-Length (mode "length" only). */
	length?: number;
	/** Its fetch, once started (prefetch), and what aborts it. */
	pending?: Promise<Response>;
	ctl?: AbortController;
}

/** A refused connection: onClose with an error, asynchronously. */
function refused(ev: NetConnectionEvents, why: string): NetConnection {
	let dead = false;
	queueMicrotask(() => { if (!dead) ev.onClose(new Error(why)); });
	return { write() {}, end() {}, destroy() { dead = true; }, pause() {}, resume() {}, buffered: 0 };
}

function parseHead(head: string): Req {
	const lines = head.split("\r\n");
	const [method = "", target = "", version = "", ...rest] = lines[0]!.split(" ");
	const bad = (status: number): Req => ({ method, path: "/", headers: [], close: true, status });
	if (rest.length || !/^HTTP\/1\.[01]$/.test(version)) return bad(400);
	const headers: [string, string][] = [];
	for (const l of lines.slice(1)) {
		const i = l.indexOf(":");
		if (i <= 0) return bad(400);
		headers.push([l.slice(0, i).trim().toLowerCase(), l.slice(i + 1).trim()]);
	}
	const get = (n: string) => headers.find(([k]) => k === n)?.[1];
	const conn = get("connection") ?? "";
	const close = version === "HTTP/1.0" ? !/keep-alive/i.test(conn) : /\bclose\b/i.test(conn);
	if (!METHODS.has(method)) return bad(405);
	// The body framing, if any (serve()'s parser collects it): a chunked
	// transfer coding wins over Content-Length, as in HTTP.
	let mode: Req["mode"], length = 0;
	const te = (get("transfer-encoding") ?? "").toLowerCase().split(",").map((s) => s.trim());
	if (te.includes("chunked")) mode = "chunked";
	else if (te.some(Boolean)) return bad(400);
	else if (get("content-length") !== undefined) {
		length = Number(get("content-length"));
		if (!Number.isInteger(length) || length < 0) return bad(400);
		if (length > 0) mode = "length";
	}
	// Absolute form (a proxy request): keep the path.
	const path = /^https?:\/\//i.test(target) ? target.replace(/^https?:\/\/[^/]*/i, "") || "/" : target;
	if (!path.startsWith("/")) return bad(400);
	return { method, path, headers, close, mode, length };
}

/**
 * Wrap `inner` (or nothing: other names do not resolve and other
 * connections are refused) so that plain HTTP to the host names of
 * `routes` is answered with fetch().
 */
export function fetchRoutes(inner: NetBackend | undefined, routes: Record<string, FetchRoute>, opts: FetchRoutesOptions = {}): FetchRoutesBackend {
	const log = opts.log;
	const byName = new Map<string, { name: string; ip: string; route: FetchRoute }>();
	const byIp = new Map<string, { name: string; ip: string; route: FetchRoute }>();
	for (const [name, route] of Object.entries(routes)) {
		if (byName.size >= MAX_ROUTES) throw new Error(`fetchRoutes: more than ${MAX_ROUTES} routes`);
		const r = { name: normName(name), ip: ipStr(ROUTE_BASE + byName.size + 1), route };
		byName.set(r.name, r);
		byIp.set(r.ip, r);
	}
	const conns = new Set<() => void>();
	const innerPing = inner?.ping?.bind(inner);

	async function fetchFor(host: string, route: FetchRoute, req: Req, signal: AbortSignal): Promise<Response> {
		const headers = new Headers();
		for (const [k, v] of req.headers) if (!HOP_HEADERS.has(k)) headers.append(k, v);
		// fetch forbids a GET/HEAD body; the parser consumed it, here it is dropped.
		const body = req.body?.length && req.method !== "GET" && req.method !== "HEAD" ? req.body : undefined;
		if (typeof route !== "string") {
			return route(new Request(`http://${host}${req.path}`, { method: req.method, headers, signal, ...(body ? { body } : {}) }));
		}
		return fetch(route.replace(/\/+$/, "") + req.path, { method: req.method, headers, signal, ...(body ? { body } : {}) });
	}

	function serve(host: string, route: FetchRoute, ev: NetConnectionEvents): NetConnection {
		let text = "";                  // unparsed request bytes (latin1)
		const queue: Req[] = [];
		// The request whose head is parsed and whose body is being collected
		// (null between requests): its latin1 body parts and, for chunked,
		// the chunk sub-state ("size" | "data" | "trailer", bytes left in
		// the current chunk).
		let cur: Req | null = null;
		let bodyParts: string[] = [], bodyLeft = 0, bodyTotal = 0;
		let cstage: "size" | "data" | "trailer" = "size", cleft = 0;
		let guestEnded = false, closing = false, dead = false, running = false, scheduled = false;
		let paused = false, wake: (() => void) | null = null;
		let ctl: AbortController | null = null;
		const prefetching = typeof route === "string";

		const emit = (b: Uint8Array | string) => { if (!dead) ev.onData(typeof b === "string" ? enc.encode(b) : b); };
		const kill = () => {
			dead = true;
			conns.delete(abortAll);
			ctl?.abort();
			for (const r of queue) r.ctl?.abort();
			wake?.();
		};
		const finish = (err: Error | null) => {
			if (dead) return;
			kill();
			if (!err) ev.onEnd();
			ev.onClose(err);
		};
		const abortAll = () => finish(new Error("backend closed"));
		conns.add(abortAll);
		queueMicrotask(() => { if (!dead) ev.onConnect(); });

		/** Queue the collected request (its body complete) and clear the collector. */
		function finishBody(): void {
			if (!cur) return;
			if (bodyTotal) cur.body = latin1Bytes(bodyParts.join(""));
			queue.push(cur);
			cur = null;
			bodyParts = [];
			bodyLeft = bodyTotal = 0;
		}

		/** Queue a closing error answer for the collected request and stop parsing. */
		function failBody(status: number): void {
			queue.push({ ...(cur ?? { method: "GET", path: "/", headers: [] }), close: true, status });
			cur = null;
			bodyParts = [];
			bodyLeft = bodyTotal = 0;
			closing = true;
			text = "";
		}

		function parse(): void {
			// `closing` (a request asked for close) stops further requests,
			// not the body of the one being collected.
			while (!dead) {
				if (!cur) {
					if (closing) { text = ""; break; }
					text = text.replace(/^(\r\n)+/, "");
					const i = text.indexOf("\r\n\r\n");
					if (i < 0) {
						if (text.length > MAX_HEAD) { queue.push({ method: "GET", path: "/", headers: [], close: true, status: 431 }); closing = true; }
						break;
					}
					const req = parseHead(text.slice(0, i));
					text = text.slice(i + 4);
					if (req.close) closing = true;
					if (req.status || !req.mode) {
						queue.push(req);
						if (closing) text = "";
						continue;
					}
					if (req.mode === "length" && req.length! > MAX_BODY) {
						queue.push({ ...req, close: true, status: 413 });
						closing = true;
						text = "";
						continue;
					}
					cur = req;
					bodyParts = [];
					bodyLeft = req.mode === "length" ? req.length! : 0;
					bodyTotal = 0;
					cstage = "size";
					cleft = 0;
					continue;
				}
				if (cur.mode === "length") {
					const take = Math.min(bodyLeft, text.length);
					if (take) { bodyParts.push(text.slice(0, take)); text = text.slice(take); bodyLeft -= take; bodyTotal += take; }
					if (bodyLeft > 0) break;
					finishBody();
					if (closing) text = "";
					continue;
				}
				// Chunked: a size line, that many bytes and a CRLF, then
				// trailer lines to an empty one.
				if (cstage === "size") {
					const e = text.indexOf("\r\n");
					if (e < 0) {
						if (text.length > MAX_HEAD) failBody(431);
						break;
					}
					const size = Number.parseInt(text.slice(0, e).split(";")[0]!.trim(), 16);
					text = text.slice(e + 2);
					if (!Number.isInteger(size) || size < 0) { failBody(400); break; }
					if (bodyTotal + size > MAX_BODY) { failBody(413); break; }
					if (size === 0) cstage = "trailer";
					else { cleft = size; cstage = "data"; }
					continue;
				}
				if (cstage === "data") {
					const take = Math.min(cleft, text.length);
					if (take) { bodyParts.push(text.slice(0, take)); text = text.slice(take); cleft -= take; bodyTotal += take; }
					if (cleft > 0) break;
					if (text.length < 2) break; // the chunk's trailing CRLF
					text = text.slice(2);
					cstage = "size";
					continue;
				}
				const e = text.indexOf("\r\n");
				if (e < 0) break;
				const line = text.slice(0, e);
				text = text.slice(e + 2);
				if (!line) {
					finishBody();
					if (closing) text = "";
				}
			}
			if (closing && !cur) text = "";
		}

		/** Starts a queued fetch ahead of the response being sent. */
		function start(req: Req): void {
			if (dead || req.status || req.ctl) return;
			req.ctl = new AbortController();
			req.pending = fetchFor(host, route, req, req.ctl.signal);
			req.pending.catch(() => {}); // answer() reports it, in turn
		}

		/** The fetches of the requests after the one being answered, up to PREFETCH in all. */
		function prefetch(): void {
			if (!prefetching || dead) return;
			for (let i = 0; i < Math.min(queue.length, PREFETCH - 1); i++) start(queue[i]!);
		}

		function schedule(): void {
			if (scheduled || running) return;
			scheduled = true;
			queueMicrotask(() => { scheduled = false; void run(); });
		}

		async function run(): Promise<void> {
			if (running || dead) return;
			running = true;
			try {
				while (!dead && queue.length) await answer(queue.shift()!);
			} finally {
				running = false;
			}
			if (!dead && !queue.length && (closing || guestEnded)) finish(null);
		}

		function simple(req: Req, status: number, body = `${status} ${REASONS[status] ?? ""}\n`): void {
			const b = enc.encode(body);
			emit(`HTTP/1.1 ${status} ${REASONS[status] ?? ""}\r\nContent-Type: text/plain\r\nContent-Length: ${b.length}\r\n` +
				`Connection: ${req.close ? "close" : "keep-alive"}\r\n\r\n`);
			if (req.method !== "HEAD") emit(b);
		}

		async function answer(req: Req): Promise<void> {
			if (req.status) return simple(req, req.status);
			const c = (ctl = req.ctl ?? new AbortController());
			let res: Response;
			try {
				const pending = req.pending ?? fetchFor(host, route, req, c.signal);
				prefetch();
				res = await pending;
			} catch (e) {
				if (dead) return;
				const msg = (e as Error)?.message ?? String(e);
				log?.(`[net] fetch http://${host}${req.path}: ${msg}`);
				return simple(req, 503, `fetch failed: ${msg}\n`);
			}
			if (dead) { res.body?.cancel().catch(() => {}); return; }
			const status = res.status;
			const len = res.headers.get("content-length"), coding = res.headers.get("content-encoding");
			const noBody = req.method === "HEAD" || status === 204 || status === 304 || status < 200;
			const chunked = !noBody && (len === null || coding !== null);
			let head = `HTTP/1.1 ${status} ${res.statusText || REASONS[status] || ""}\r\n`;
			if (len !== null && coding === null && status !== 204 && status !== 304) head += `Content-Length: ${len}\r\n`;
			else if (chunked) head += "Transfer-Encoding: chunked\r\n";
			for (const h of COPY_HEADERS) {
				const v = res.headers.get(h);
				if (v !== null) head += `${h}: ${v}\r\n`;
			}
			head += `Connection: ${req.close ? "close" : "keep-alive"}\r\n\r\n`;
			emit(head);
			if (noBody || !res.body) {
				res.body?.cancel().catch(() => {});
				if (chunked) emit("0\r\n\r\n");
				return;
			}
			const reader = res.body.getReader();
			try {
				for (;;) {
					while (paused && !dead) await new Promise<void>((r) => { wake = r; });
					if (dead) break;
					const { done, value } = await reader.read();
					if (dead || done) break;
					if (!value.length) continue;
					if (!chunked) { emit(value); continue; }
					const pre = enc.encode(`${value.length.toString(16)}\r\n`);
					const b = new Uint8Array(pre.length + value.length + 2);
					b.set(pre); b.set(value, pre.length); b[b.length - 2] = 13; b[b.length - 1] = 10;
					emit(b);
				}
				if (!dead && chunked) emit("0\r\n\r\n");
			} catch (e) {
				if (dead) return;
				log?.(`[net] fetch http://${host}${req.path}: ${(e as Error)?.message ?? e}`);
				finish(e instanceof Error ? e : new Error(String(e)));
			} finally {
				if (dead) reader.cancel().catch(() => {});
				if (ctl === c) ctl = null;
			}
		}

		return {
			write(u8) {
				// After a close request only its own body is still read.
				if (dead || (closing && !cur)) return;
				text += latin1String(u8);
				parse();
				if (running) prefetch();
				schedule();
			},
			end() {
				if (dead) return;
				guestEnded = true;
				// A half-sent body at end of stream is not a request.
				cur = null;
				bodyParts = [];
				bodyLeft = bodyTotal = 0;
				text = "";
				schedule();
			},
			destroy() { if (!dead) kill(); },
			pause() { paused = true; },
			resume() {
				paused = false;
				const w = wake;
				wake = null;
				w?.();
			},
			buffered: 0,
		};
	}

	/** UDP to a routed address: port unreachable. */
	function refusedUdp(ev: NetDatagramEvents): NetDatagramSocket {
		ev.onClose(Object.assign(new Error("connection refused"), { code: "ECONNREFUSED" }));
		return { send() {}, close() {} };
	}
	const innerUdp = inner?.udp?.bind(inner);

	return {
		...(innerUdp && {
			udp(addr: { host: string; port: number }, ev: NetDatagramEvents): NetDatagramSocket {
				return byIp.has(addr.host) || byName.has(normName(addr.host)) ? refusedUdp(ev) : innerUdp(addr, ev);
			},
		}),
		lookup(name) {
			const r = byName.get(normName(name));
			if (r) return Promise.resolve([r.ip]);
			return inner ? inner.lookup(name) : Promise.reject({ code: "ENOTFOUND" });
		},
		connect(addr, ev) {
			const r = byIp.get(addr.host) ?? byName.get(normName(addr.host));
			if (r && addr.port === 80) return serve(r.name, r.route, ev);
			// Another port (https): the real host, by name, as its address here is a routed one.
			if (r) return inner ? inner.connect({ ...addr, host: r.name }, ev) : refused(ev, `connection refused (${r.name} serves port 80 only)`);
			return inner ? inner.connect(addr, ev) : refused(ev, "connection refused");
		},
		// The reserved addresses answer pings, but only next to an inner
		// backend that pings: without one, NetStack refuses them all at once.
		...(innerPing && {
			ping: (host: string, timeoutMs: number) => byIp.has(host) ? Promise.resolve(true) : innerPing(host, timeoutMs),
		}),
		close() {
			for (const abort of [...conns]) abort();
			inner?.close?.();
		},
	};
}
