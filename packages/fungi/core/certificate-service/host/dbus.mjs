// Minimal local D-Bus client for the freedesktop Secret Service.
// Only Unix-domain session buses are accepted. No secret is placed in arguments.
import net from "node:net";

const fail = message => { throw new Error("protected Linux secret storage: " + message); };

function parseType(sig, pos) {
  const c = sig[pos];
  if (c === undefined) fail("invalid D-Bus signature");
  if (c === "a") {
    const inner = parseType(sig, pos + 1);
    return { type: "a" + inner.type, end: inner.end };
  }
  if (c === "(" || c === "{") {
    const close = c === "(" ? ")" : "}";
    let p = pos + 1;
    while (sig[p] !== close) {
      if (p >= sig.length) fail("invalid D-Bus signature");
      p = parseType(sig, p).end;
    }
    return { type: sig.slice(pos, p + 1), end: p + 1 };
  }
  if (!"ybnqiuxtdsogvh".includes(c)) fail("unsupported D-Bus type");
  return { type: c, end: pos + 1 };
}

function splitTypes(sig) {
  const out = [];
  for (let p = 0; p < sig.length;) {
    const t = parseType(sig, p);
    out.push(t.type);
    p = t.end;
  }
  return out;
}

function alignment(t) {
  if (t === "y" || t === "g" || t === "v") return 1;
  if (t === "n" || t === "q") return 2;
  if (t === "x" || t === "t" || t === "d" || t[0] === "(" || t[0] === "{") return 8;
  return 4;
}

class Writer {
  constructor() { this.buf = Buffer.alloc(0); }
  add(b) { this.buf = Buffer.concat([this.buf, b]); }
  pad(n) {
    const k = (n - (this.buf.length % n)) % n;
    if (k) this.add(Buffer.alloc(k));
  }
  u32(n) { this.pad(4); const b = Buffer.alloc(4); b.writeUInt32LE(n); this.add(b); }
  write(t, v) {
    this.pad(alignment(t));
    if (t === "y") { this.add(Buffer.from([v])); return; }
    if (t === "b") { this.u32(v ? 1 : 0); return; }
    if (t === "u") { this.u32(v); return; }
    if (t === "s" || t === "o") {
      const b = Buffer.from(v, "utf8");
      if (b.includes(0)) fail("invalid D-Bus string");
      this.u32(b.length); this.add(b); this.add(Buffer.from([0])); return;
    }
    if (t === "g") {
      const b = Buffer.from(v, "ascii");
      this.add(Buffer.from([b.length])); this.add(b); this.add(Buffer.from([0])); return;
    }
    if (t === "v") { this.write("g", v.type); this.write(v.type, v.value); return; }
    if (t[0] === "a") {
      this.u32(0);
      const at = this.buf.length - 4;
      const inner = t.slice(1);
      this.pad(alignment(inner));
      const start = this.buf.length;
      if (inner === "y") this.add(Buffer.from(v));
      else for (const item of v) this.write(inner, item);
      this.buf.writeUInt32LE(this.buf.length - start, at);
      return;
    }
    if (t[0] === "(" || t[0] === "{") {
      const types = splitTypes(t.slice(1, -1));
      if (!Array.isArray(v) || v.length !== types.length) fail("invalid D-Bus structure");
      types.forEach((inner, i) => this.write(inner, v[i]));
      return;
    }
    fail("unsupported D-Bus encoding");
  }
}

class Reader {
  constructor(buf, le = true, pos = 0) { this.buf = buf; this.le = le; this.pos = pos; }
  take(n) {
    if (n < 0 || this.pos + n > this.buf.length) fail("truncated D-Bus message");
    const b = this.buf.subarray(this.pos, this.pos + n);
    this.pos += n;
    return b;
  }
  pad(n) { const k = (n - (this.pos % n)) % n; this.take(k); }
  num(n, kind) {
    this.pad(n);
    const b = this.take(n);
    const le = this.le;
    if (kind === "u8") return b[0];
    if (kind === "i16") return le ? b.readInt16LE() : b.readInt16BE();
    if (kind === "u16") return le ? b.readUInt16LE() : b.readUInt16BE();
    if (kind === "i32") return le ? b.readInt32LE() : b.readInt32BE();
    if (kind === "u32") return le ? b.readUInt32LE() : b.readUInt32BE();
    if (kind === "i64") return le ? b.readBigInt64LE() : b.readBigInt64BE();
    if (kind === "u64") return le ? b.readBigUInt64LE() : b.readBigUInt64BE();
    if (kind === "d") return le ? b.readDoubleLE() : b.readDoubleBE();
    fail("invalid D-Bus number");
  }
  read(t, depth = 0) {
    if (depth > 32) fail("D-Bus nesting limit");
    this.pad(alignment(t));
    switch (t) {
      case "y": return this.num(1, "u8");
      case "n": return this.num(2, "i16");
      case "q": return this.num(2, "u16");
      case "i": return this.num(4, "i32");
      case "u": case "h": return this.num(4, "u32");
      case "b": {
        const n = this.num(4, "u32");
        if (n !== 0 && n !== 1) fail("invalid D-Bus boolean");
        return n === 1;
      }
      case "x": return this.num(8, "i64");
      case "t": return this.num(8, "u64");
      case "d": return this.num(8, "d");
      case "s": case "o": case "g": {
        const n = t === "g" ? this.num(1, "u8") : this.num(4, "u32");
        const s = this.take(n).toString("utf8");
        if (this.take(1)[0] !== 0) fail("invalid D-Bus string");
        return s;
      }
      case "v": {
        const inner = this.read("g", depth + 1);
        if (splitTypes(inner).length !== 1) fail("invalid D-Bus variant");
        return { type: inner, value: this.read(inner, depth + 1) };
      }
    }
    if (t[0] === "a") {
      const n = this.num(4, "u32");
      const inner = t.slice(1);
      this.pad(alignment(inner));
      const end = this.pos + n;
      if (end > this.buf.length) fail("truncated D-Bus array");
      if (inner === "y") return Buffer.from(this.take(n));
      const out = [];
      while (this.pos < end) out.push(this.read(inner, depth + 1));
      if (this.pos !== end) fail("invalid D-Bus array");
      return out;
    }
    if (t[0] === "(" || t[0] === "{") {
      return splitTypes(t.slice(1, -1)).map(inner => this.read(inner, depth + 1));
    }
    fail("unsupported D-Bus type");
  }
}

function busPath(address) {
  if (typeof address !== "string" || address.length === 0) fail("D-Bus session bus is unavailable");
  for (const entry of address.split(";")) {
    if (!entry.startsWith("unix:")) continue;
    const fields = new Map();
    for (const part of entry.slice(5).split(",")) {
      const i = part.indexOf("=");
      if (i > 0) fields.set(part.slice(0, i), decodeURIComponent(part.slice(i + 1)));
    }
    if (fields.has("path") && fields.get("path").startsWith("/")) return fields.get("path");
    if (fields.has("abstract") && fields.get("abstract").length > 0) return "\0" + fields.get("abstract");
  }
  fail("D-Bus session bus must be a local Unix socket");
}

export async function connectSecretBus(address = process.env.DBUS_SESSION_BUS_ADDRESS) {
  const target = busPath(address);
  const socket = net.createConnection(target);
  let buffer = Buffer.alloc(0);
  let serial = 0;
  let closedError;
  let authWaiter;
  let authenticated = false;
  const pending = new Map();

  const terminate = error => {
    if (!closedError) closedError = error;
    if (authWaiter) { const w = authWaiter; authWaiter = undefined; w.reject(error); }
    for (const p of pending.values()) p.reject(error);
    pending.clear();
    socket.destroy();
  };
  const timer = setTimeout(() => terminate(new Error("protected Linux secret storage timed out")), 10000);

  socket.on("error", () => terminate(new Error("protected Linux secret storage is unavailable")));
  socket.on("close", () => {
    if (!closedError) terminate(new Error("protected Linux secret storage connection closed"));
  });

  function processAuth() {
    if (!authWaiter || authenticated) return;
    const end = buffer.indexOf("\r\n");
    if (end < 0) {
      if (buffer.length > 4096) terminate(new Error("protected Linux secret storage authentication failed"));
      return;
    }
    const line = buffer.subarray(0, end).toString("ascii");
    buffer = buffer.subarray(end + 2);
    const w = authWaiter;
    authWaiter = undefined;
    w.resolve(line);
  }

  socket.on("data", chunk => {
    try {
      buffer = Buffer.concat([buffer, chunk]);
      if (!authenticated) { processAuth(); return; }
      while (buffer.length >= 16) {
        const le = buffer[0] === 0x6c;
        if (!le && buffer[0] !== 0x42) fail("invalid D-Bus byte order");
        const u32 = at => le ? buffer.readUInt32LE(at) : buffer.readUInt32BE(at);
        const bodyLength = u32(4), fieldsLength = u32(12);
        const bodyStart = 16 + fieldsLength + ((8 - ((16 + fieldsLength) % 8)) % 8);
        const total = bodyStart + bodyLength;
        if (total > 1024 * 1024 || buffer[3] !== 1) fail("invalid D-Bus message size or version");
        if (buffer.length < total) return;
        const msg = buffer.subarray(0, total);
        buffer = buffer.subarray(total);
        const r = new Reader(msg, le, 12);
        const fields = new Map(r.read("a(yv)").map(([k, v]) => [k, v.value]));
        const reply = fields.get(5);
        const p = pending.get(reply);
        if (!p) continue;
        pending.delete(reply);
        if (msg[1] === 3) {
          p.reject(new Error("protected Linux secret storage refused the request (" + String(fields.get(4) ?? "error") + ")"));
        } else if (msg[1] === 2) {
          const body = new Reader(msg, le, bodyStart);
          const values = splitTypes(fields.get(8) ?? "").map(t => body.read(t));
          if (body.pos !== msg.length) fail("invalid D-Bus response");
          p.resolve(values);
        } else {
          p.reject(new Error("protected Linux secret storage returned an unexpected response"));
        }
      }
    } catch (e) { terminate(e); }
  });

  const authLine = () => new Promise((resolve, reject) => {
    if (closedError) { reject(closedError); return; }
    authWaiter = { resolve, reject };
    processAuth();
  });

  function call(destination, objectPath, iface, member, signature = "", values = []) {
    return new Promise((resolve, reject) => {
      if (closedError) { reject(closedError); return; }
      serial += 1;
      const id = serial;
      const body = new Writer();
      const types = splitTypes(signature);
      types.forEach((t, i) => body.write(t, values[i]));
      const v = (type, value) => ({ type, value });
      const headers = [
        [1, v("o", objectPath)], [2, v("s", iface)], [3, v("s", member)],
        [6, v("s", destination)],
      ];
      if (signature) headers.push([8, v("g", signature)]);
      const w = new Writer();
      w.add(Buffer.from([0x6c, 1, 0, 1]));
      w.u32(body.buf.length); w.u32(id);
      w.write("a(yv)", headers);
      w.pad(8);
      w.add(body.buf);
      pending.set(id, { resolve, reject });
      socket.write(w.buf);
      body.buf.fill(0);
    });
  }

  try {
    await new Promise((resolve, reject) => {
      socket.once("connect", resolve);
      socket.once("error", () => reject(new Error("protected Linux secret storage is unavailable")));
      socket.once("close", () => reject(new Error("protected Linux secret storage is unavailable")));
    });
    const uid = Buffer.from(String(process.getuid()), "ascii").toString("hex");
    socket.write(Buffer.concat([Buffer.from([0]), Buffer.from("AUTH EXTERNAL " + uid + "\r\n", "ascii")]));
    const line = await authLine();
    if (!line.startsWith("OK ")) fail("D-Bus authentication failed");
    authenticated = true;
    socket.write("BEGIN\r\n");
    await call("org.freedesktop.DBus", "/org/freedesktop/DBus", "org.freedesktop.DBus", "Hello");
  } catch (e) {
    clearTimeout(timer);
    terminate(e);
    throw e;
  }

  return {
    call: (objectPath, iface, member, signature, values) =>
      call("org.freedesktop.secrets", objectPath, iface, member, signature, values),
    close() {
      clearTimeout(timer);
      closedError ??= new Error("protected Linux secret storage connection closed");
      socket.end();
      socket.destroy();
      buffer.fill(0);
    },
  };
}
