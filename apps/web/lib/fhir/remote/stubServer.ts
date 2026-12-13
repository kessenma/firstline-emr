// lib/fhir/remote/stubServer.ts
// Test helper: a tiny HTTP server that answers like a FHIR / OpenEMR server would, one handler
// per test. Listens on 127.0.0.1 only. Not used by the app.

import { createServer, type IncomingMessage, type ServerResponse } from "node:http";

export interface StubRequest {
  method: string;
  path: string;
  query: URLSearchParams;
  headers: IncomingMessage["headers"];
  body: string;
}

export interface StubReply {
  status?: number;
  headers?: Record<string, string>;
  json?: unknown;
  body?: string;
  /** Wait this long before sending the headers. */
  delayMs?: number;
  /** Send the body in pieces, each after its delay (slow downloads). */
  chunks?: Array<{ data: string; delayMs: number }>;
}

export type StubHandler = (req: StubRequest, stub: Stub) => StubReply | Promise<StubReply>;

export interface Stub {
  /** http://127.0.0.1:<port> */
  origin: string;
  /** origin + /apis/default/fhir (OpenEMR's layout). */
  baseUrl: string;
  requests: StubRequest[];
  close(): Promise<void>;
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function startStub(handler: StubHandler): Promise<Stub> {
  const requests: StubRequest[] = [];
  const stub = { requests } as unknown as Stub;
  const server = createServer(async (req: IncomingMessage, res: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const c of req) chunks.push(c as Buffer);
    const u = new URL(req.url ?? "/", "http://stub");
    const r: StubRequest = { method: req.method ?? "GET", path: u.pathname, query: u.searchParams, headers: req.headers, body: Buffer.concat(chunks).toString("utf8") };
    requests.push(r);
    try {
      const reply = await handler(r, stub);
      if (reply.delayMs) await sleep(reply.delayMs);
      const headers: Record<string, string> = { ...(reply.headers ?? {}) };
      if (reply.json !== undefined) headers["content-type"] ??= "application/json";
      res.writeHead(reply.status ?? 200, headers);
      if (reply.chunks) {
        for (const c of reply.chunks) {
          await sleep(c.delayMs);
          if (res.destroyed) return;
          res.write(c.data);
        }
        res.end();
      } else {
        res.end(reply.json !== undefined ? JSON.stringify(reply.json) : (reply.body ?? ""));
      }
    } catch {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", () => resolve()));
  const port = (server.address() as { port: number }).port;
  stub.origin = `http://127.0.0.1:${port}`;
  stub.baseUrl = `${stub.origin}/apis/default/fhir`;
  stub.close = () =>
    new Promise<void>((resolve) => {
      server.closeAllConnections?.();
      server.close(() => resolve());
    });
  return stub;
}
