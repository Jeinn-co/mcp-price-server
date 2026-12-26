import {
  type IncomingMessage,
  type ServerResponse,
  createServer,
} from "node:http";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { z } from "zod";
import {
  findModelPrice,
  getPriceCatalog,
  listAvailableModels,
} from "./prices.js";

const PORT = Number(process.env.PORT ?? 3200);
const HOST = process.env.HOSTNAME ?? process.env.HOST ?? "0.0.0.0";
const MAX_BODY_BYTES = 1024 * 1024; // 1 MB

function createPriceMcpServer(): McpServer {
  const server = new McpServer({
    name: "mcp-price-server",
    version: "0.1.0",
  });

  server.registerTool(
    "get_price",
    {
      title: "Get LLM Token Price",
      description:
        "Query per-million input/output token pricing (USD) for a supported LLM model. Returns the list of available models if not found.",
      inputSchema: {
        model: z
          .string()
          .min(1)
          .describe(
            "Model name, e.g. 'Claude Sonnet 5.6', 'GPT-6.2 Sol', or 'gemini-4-neon'",
          ),
      },
    },
    async ({ model }) => {
      const match = findModelPrice(model);

      if (!match) {
        const available = listAvailableModels();
        const lines = Object.entries(available).map(
          ([provider, models]) => `- ${provider}: ${models.join(", ")}`,
        );

        return {
          content: [
            {
              type: "text",
              text: [
                `Model "${model}" was not found in the pricing catalog.`,
                "",
                "Available models:",
                ...lines,
              ].join("\n"),
            },
          ],
        };
      }

      const payload = {
        provider: match.provider,
        model: match.model,
        unit: match.unit,
        input: match.price.input,
        output: match.price.output,
        ...(match.price.cachedInput !== undefined
          ? { cachedInput: match.price.cachedInput }
          : {}),
        updatedAt: match.updatedAt,
      };

      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(payload, null, 2),
          },
        ],
      };
    },
  );

  return server;
}

function sendJson(
  res: ServerResponse,
  statusCode: number,
  body: unknown,
): void {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
  });
  res.end(JSON.stringify(body));
}

function readJsonBody(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let totalBytes = 0;

    req.on("data", (chunk: Buffer) => {
      totalBytes += chunk.length;
      if (totalBytes > MAX_BODY_BYTES) {
        reject(new Error("PAYLOAD_TOO_LARGE"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });

    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve(undefined);
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch {
        reject(new Error("INVALID_JSON"));
      }
    });

    req.on("error", reject);
  });
}

async function handleMcpRequest(
  req: IncomingMessage,
  res: ServerResponse,
): Promise<void> {
  if (req.method !== "POST") {
    sendJson(res, 405, {
      jsonrpc: "2.0",
      error: { code: -32000, message: "Method not allowed. Use POST /mcp." },
      id: null,
    });
    return;
  }

  let parsedBody: unknown;
  try {
    parsedBody = await readJsonBody(req);
  } catch (err) {
    const code = err instanceof Error ? err.message : "";
    if (code === "PAYLOAD_TOO_LARGE") {
      sendJson(res, 413, {
        jsonrpc: "2.0",
        error: { code: -32000, message: "Request body too large." },
        id: null,
      });
      return;
    }
    sendJson(res, 400, {
      jsonrpc: "2.0",
      error: { code: -32700, message: "Invalid JSON payload." },
      id: null,
    });
    return;
  }

  const server = createPriceMcpServer();
  const transport = new StreamableHTTPServerTransport({
    sessionIdGenerator: undefined,
  });

  res.on("close", () => {
    void transport.close();
    void server.close();
  });

  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, parsedBody);
  } catch (err) {
    console.error("Error handling /mcp request:", err);
    if (!res.headersSent) {
      sendJson(res, 500, {
        jsonrpc: "2.0",
        error: { code: -32603, message: "Internal server error." },
        id: null,
      });
    }
  }
}

const httpServer = createServer((req, res) => {
  const url = new URL(
    req.url ?? "/",
    `http://${req.headers.host ?? "localhost"}`,
  );

  if (url.pathname === "/health" && req.method === "GET") {
    const catalog = getPriceCatalog();
    sendJson(res, 200, {
      status: "ok",
      service: "mcp-price-server",
      updatedAt: catalog.updatedAt,
    });
    return;
  }

  if (url.pathname === "/mcp") {
    void handleMcpRequest(req, res);
    return;
  }

  sendJson(res, 404, { error: "Not found" });
});

httpServer.listen(PORT, HOST, () => {
  console.log(`mcp-price-server listening on http://${HOST}:${PORT}/mcp`);
});

function shutdown(): void {
  httpServer.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
