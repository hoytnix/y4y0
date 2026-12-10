// SPDX-License-Identifier: MIT
// Based on scripts/wisp-worker.js from thomas-roos/meta-unkernel (MIT):
// https://github.com/thomas-roos/meta-unkernel/blob/main/scripts/wisp-worker.js
//
// A Wisp server (protocol v1, TCP only) as a Cloudflare Worker, for the
// y4y0 page's guest network: the guest's TCP leaves from Cloudflare.
// Deploy with `npx wrangler deploy --config wisp/wrangler.toml`; the page
// is built with KW_WISP=wss://y4y0-wisp.<account>.workers.dev/ (.agents/
// web.md). Only origins in the ORIGINS variable (wisp/wrangler.toml) may
// connect; a WebSocket from any other origin gets 403. Workers cannot
// connect to sites hosted on Cloudflare (the guest sees a reset), have
// no UDP, and cannot use port 25.
import { connect } from "cloudflare:sockets";

// The pages allowed to use it (an origin without a port allows any port).
// Add yours in the Worker's settings: a variable ORIGINS, space-separated
// (e.g. "https://<user>.github.io"), replaces this list.
const ORIGINS = "http://localhost http://127.0.0.1";
const BUFFER = 128; // packets a client may send per stream before a CONTINUE

const CONNECT = 1, DATA = 2, CONTINUE = 3, CLOSE = 4;
const packet = (type, id, payload = new Uint8Array(0)) => {
  const p = new Uint8Array(5 + payload.length), v = new DataView(p.buffer);
  v.setUint8(0, type); v.setUint32(1, id, true); p.set(payload, 5);
  return p;
};
const u32 = (n) => { const b = new Uint8Array(4); new DataView(b.buffer).setUint32(0, n, true); return b; };
const reason = (r) => new Uint8Array([r]);

export default {
  async fetch(req, env) {
    const origins = (env.ORIGINS || ORIGINS).split(/\s+/).filter(Boolean);
    const origin = req.headers.get("Origin") || "";
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Wisp server: connect with WebSocket\n", { status: 426 });
    if (!origins.some((o) => origin === o || origin.replace(/:\d+$/, "") === o)) return new Response("origin not allowed\n", { status: 403 });
    const [client, ws] = Object.values(new WebSocketPair());
    ws.accept();
    serve(ws);
    return new Response(null, { status: 101, webSocket: client });
  },
};

function serve(ws) {
  const streams = new Map(); // id -> { socket, writer, written }
  const send = (p) => { try { ws.send(p); } catch {} };
  const close = (id, r) => {
    const s = streams.get(id);
    if (!s) return;
    streams.delete(id);
    try { s.socket.close(); } catch {}
    if (r !== undefined) send(packet(CLOSE, id, reason(r)));
  };
  send(packet(CONTINUE, 0, u32(BUFFER)));

  // Binary messages may come as Blobs (newer compatibility dates): handle
  // them one after another, in order.
  let queue = Promise.resolve();
  ws.addEventListener("message", (e) => {
    if (typeof e.data === "string") return;
    const data = e.data instanceof ArrayBuffer ? e.data : e.data.arrayBuffer();
    queue = queue.then(async () => handle(new Uint8Array(await data)));
  });
  const handle = async (p) => {
    const v = new DataView(p.buffer, p.byteOffset);
    if (p.length < 5) return;
    const type = v.getUint8(0), id = v.getUint32(1, true), body = p.subarray(5);
    if (type === CONNECT) {
      const kind = body[0], port = v.getUint16(6, true), host = new TextDecoder().decode(body.subarray(3));
      if (kind !== 1) return send(packet(CLOSE, id, reason(0x41))); // ponytail: TCP only, Workers have no UDP
      let socket;
      try { socket = connect({ hostname: host, port }); } catch { return send(packet(CLOSE, id, reason(0x42))); }
      const s = { socket, writer: socket.writable.getWriter(), written: 0 };
      streams.set(id, s);
      (async () => {
        try {
          await socket.opened;
          const reader = socket.readable.getReader();
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            send(packet(DATA, id, value));
          }
          close(id, 0x02); // the remote side closed
        } catch { close(id, 0x42); } // unreachable or reset
      })();
    } else if (type === DATA) {
      const s = streams.get(id);
      if (!s) return;
      // Not awaited: one stream's slow remote must not hold up the others
      // (the writer keeps this stream's order).
      s.writer.write(body).then(() => {
        if (++s.written % (BUFFER / 2) === 0) send(packet(CONTINUE, id, u32(BUFFER)));
      }, () => close(id, 0x42));
    } else if (type === CLOSE) {
      close(id);
    }
  };
  ws.addEventListener("close", () => { for (const id of [...streams.keys()]) close(id); });
}
