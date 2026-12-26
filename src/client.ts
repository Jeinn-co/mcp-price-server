import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const targetUrl =
  process.argv[2] ?? process.env.MCP_URL ?? "http://localhost:3200/mcp";
const queryModel = process.argv[3] ?? "Claude Sonnet 5.6";

async function main(): Promise<void> {
  const client = new Client({
    name: "mcp-price-client",
    version: "0.1.0",
  });

  const transport = new StreamableHTTPClientTransport(new URL(targetUrl));

  console.log(`Connecting to ${targetUrl}...`);
  await client.connect(transport);

  try {
    const { tools } = await client.listTools();
    console.log("\n=== listTools() ===");
    console.log(
      JSON.stringify(
        tools.map((t) => ({ name: t.name, description: t.description })),
        null,
        2,
      ),
    );

    console.log(`\n=== callTool("get_price", { model: "${queryModel}" }) ===`);
    const found = await client.callTool({
      name: "get_price",
      arguments: { model: queryModel },
    });
    console.log(JSON.stringify(found.content, null, 2));

    console.log(
      '\n=== callTool("get_price", { model: "non-existent-model" }) ===',
    );
    const missing = await client.callTool({
      name: "get_price",
      arguments: { model: "non-existent-model" },
    });
    console.log(JSON.stringify(missing.content, null, 2));
  } finally {
    await client.close();
  }
}

main().catch((err) => {
  console.error("Client verification failed:", err);
  process.exit(1);
});
