import { createServer } from "node:net";
import { createServer as http } from "node:http";
import { randomBytes } from "node:crypto";
import { WebSocketServer } from "ws";

// One virtual I/O rack. Only the PLC network can reach Modbus.
// FC04 reads an entire input image. FC16 commits all outputs together.
const zero = Buffer.alloc(64);
let input = zero,
  pending = false,
  owner,
  plc,
  lastWrite = 0,
  epoch = 0,
  step = 0;
const healthy = () => !!plc && Date.now() - lastWrite < 1000;
function invalidate(reason) {
  const client = owner;
  owner = undefined;
  input = zero;
  pending = false;
  client?.close(4001, reason);
}
function commit(block) {
  lastWrite = Date.now();
  if (
    !owner ||
    !pending ||
    block.readUInt16BE(0) !== 0x2901 ||
    block.readUInt32BE(2) !== epoch ||
    block.readUInt32BE(6) !== step ||
    block.readUInt16BE(62) !== input.readUInt16BE(62)
  )
    return;
  pending = false;
  owner.send(block);
}
createServer((socket) => {
  if (plc) {
    socket.destroy();
    return;
  }
  plc = socket;
  socket.setNoDelay();
  socket.setTimeout(3000, () => socket.destroy());
  socket.on("error", () => socket.destroy());
  socket.on("close", () => {
    plc = undefined;
    lastWrite = 0;
    invalidate("PLC disconnected");
  });
  let buffer = Buffer.alloc(0);
  socket.on("data", (chunk) => {
    buffer = Buffer.concat([buffer, chunk]);
    while (buffer.length >= 7) {
      const end = 6 + buffer.readUInt16BE(4);
      if (
        end < 12 ||
        end > 260 ||
        buffer.readUInt16BE(2) !== 0 ||
        buffer[6] !== 1
      )
        return socket.destroy();
      if (buffer.length < end) return;
      const f = buffer.subarray(0, end);
      buffer = buffer.subarray(end);
      if (f.readUInt16BE(8) !== 0 || f.readUInt16BE(10) !== 32)
        return socket.destroy();
      if (f[7] === 4 && end === 12) {
        const reply = Buffer.concat([
          f.subarray(0, 8),
          Buffer.from([64]),
          input,
        ]);
        reply.writeUInt16BE(67, 4);
        socket.write(reply);
      } else if (f[7] === 16 && end === 77 && f[12] === 64) {
        commit(f.subarray(13));
        const reply = Buffer.from(f.subarray(0, 12));
        reply.writeUInt16BE(6, 4);
        socket.write(reply);
      } else return socket.destroy();
    }
  });
}).listen(1502);

const server = http((req, res) => {
  if (req.url === "/available") return res.writeHead(owner ? 409 : 204).end();
  res.writeHead(req.url === "/health" && healthy() ? 200 : 503).end();
});
const ws = new WebSocketServer({ server, path: "/io", maxPayload: 256 });
ws.on("connection", (client, req) => {
  if (
    !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(
      req.headers.origin || "",
    )
  )
    return client.close(4003, "Local viewer required");
  client.on("error", () => client.terminate());
  const auth = setTimeout(() => client.terminate(), 3000);
  client.on("close", () => {
    clearTimeout(auth);
    if (owner === client) invalidate("Released");
  });
  client.on("message", (data, binary) => {
    if (owner !== client) {
      if (
        binary ||
        !process.env.PLC_TOKEN ||
        data.toString() !== process.env.PLC_TOKEN
      )
        return client.close(4003, "Authentication failed");
      if (owner) return client.close(4002, "PLC already in use");
      if (!healthy()) return client.close(4001, "PLC unavailable");
      clearTimeout(auth);
      owner = client;
      epoch = randomBytes(4).readUInt32BE() || 1;
      step = -1;
      client.send(String(epoch));
      return;
    }
    if (
      !binary ||
      pending ||
      data.length !== 64 ||
      data.readUInt16BE() !== 0x2901 ||
      data.readUInt32BE(2) !== epoch ||
      data.readUInt32BE(6) !== step + 1 ||
      data.readUInt16BE(62) !== ((step + 1) & 65535)
    )
      return invalidate("Invalid or stale frame");
    step++;
    input = data;
    pending = true;
  });
});
setInterval(() => {
  if (owner && !healthy()) invalidate("PLC timeout");
}, 250);
server.listen(9082);
