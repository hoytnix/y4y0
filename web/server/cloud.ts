// SPDX-License-Identifier: MIT
// Copyright (C) 2026 Pooya Parsa <pooya@pi0.io>
// /cloud-service/** on the server: the y4y0 Cloud service
// (y4y0-cloud-service.michael-hoyt.workers.dev) for a guest client
// (config.ts DEFAULT_ROUTES). The service is a Cloudflare Worker, so
// the Wisp Worker cannot open TCP to it; and it sends no CORS headers,
// so the page itself cannot fetch it cross-origin either. This handler
// is the same-origin leg in between: the guest's plain-HTTP requests
// arrive through fetchRoutes() (js/core/net-fetch.ts) and are fetched
// here, same-origin, then forwarded over HTTPS to the fixed service
// origin. Bodies (ciphertext, and the sign-in password) and the
// Authorization header pass through unlogged; nothing is cached.
import { defineHandler } from "nitro";

/** The service, fixed: this handler is not an open proxy. */
const UPSTREAM = "https://y4y0-cloud-service.michael-hoyt.workers.dev";
/** The largest request body forwarded (the service caps objects at 4 MiB). */
const MAX_BODY = 8 * 1024 * 1024;
/** Request headers not forwarded (fetch sets its own Host and Content-Length). */
const HOP = new Set(["host", "connection", "keep-alive", "transfer-encoding", "content-length", "upgrade", "proxy-connection", "te"]);

const json = (status: number, body: unknown): Response =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });

export default defineHandler(async (event) => {
	const path = event.url.pathname.slice("/cloud-service".length) || "/";
	if (path !== "/health" && path !== "/objects" && !path.startsWith("/auth/") && !path.startsWith("/objects/")) {
		return json(404, { error: "not found" });
	}
	const method = event.req.method;
	let body: Uint8Array | undefined;
	if (method !== "GET" && method !== "HEAD") {
		body = new Uint8Array(await event.req.arrayBuffer());
		if (body.byteLength > MAX_BODY) return json(413, { error: "request body too large" });
		if (!body.byteLength) body = undefined;
	}
	const headers = new Headers();
	for (const [k, v] of event.req.headers) if (!HOP.has(k.toLowerCase())) headers.append(k, v);
	let res: Response;
	try {
		res = await fetch(UPSTREAM + path + event.url.search, { method, headers, body: body as BodyInit | undefined, redirect: "manual" });
	} catch {
		return json(502, { error: "bad gateway" });
	}
	const buf = await res.arrayBuffer();
	const out = new Headers({ "cache-control": "no-store", "content-length": String(buf.byteLength) });
	const type = res.headers.get("content-type");
	if (type) out.set("content-type", type);
	return new Response(method === "HEAD" ? null : buf, { status: res.status, headers: out });
});
