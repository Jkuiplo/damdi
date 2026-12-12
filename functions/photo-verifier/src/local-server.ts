import { createServer, type IncomingMessage } from "node:http";
import { timingSafeEqual } from "node:crypto";
import { config, webhookToken } from "./config.js";
import { handler } from "./handler.js";
import { log } from "./log.js";

/**
 * Local stand-in for the cloud trigger. MinIO is configured to POST a webhook to
 * /events whenever an object is put into raw-uploads (see deploy/compose); we
 * pass the event to the same handler a cloud function would run.
 * A 5xx reply makes MinIO keep the event in its queue and retry.
 */
webhookToken(); // fail at startup, not on the first event, when it's missing

const server = createServer(async (req, res) => {
  if (req.method === "GET" && req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" }).end('{"status":"UP"}');
    return;
  }
  if (req.method !== "POST" || req.url !== "/events") {
    res.writeHead(404).end();
    return;
  }
  if (!authorized(req.headers.authorization)) {
    log("WARN", "Webhook call with a wrong token rejected");
    res.writeHead(401).end();
    return;
  }
  try {
    const body = await readJson(req);
    const result = await handler(body);
    res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(result));
  } catch (err) {
    log("ERROR", "Photo processing failed, storage will retry", { error: String(err) });
    res.writeHead(500).end();
  }
});

/** MinIO sends the configured token as "Bearer <token>". Compared in constant time. */
function authorized(header: string | undefined): boolean {
  const expected = Buffer.from(`Bearer ${webhookToken()}`);
  const actual = Buffer.from(header ?? "");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 1_000_000) throw new Error("Event body too large");
    chunks.push(chunk);
  }
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

server.listen(config.port, () => log("INFO", "photo-verifier listening", { port: config.port, verifier: config.verifierProvider }));

// Graceful shutdown: stop accepting, let in-flight events finish.
process.on("SIGTERM", () => server.close(() => process.exit(0)));
