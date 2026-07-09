import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { CallToolRequestSchema, ListToolsRequestSchema } from '@modelcontextprotocol/sdk/types.js';
import { zodToJsonSchema } from 'zod-to-json-schema';
import { TOOLS, getTool } from './tools/registry';
import { ApiClient } from './api';
import { loadConfig } from './config';

/**
 * MCP is a thin adapter over the SAME typed finance-tool registry the CLI and
 * `fin ask` use — so Claude/agents query Findarwin natively with no new query
 * layer. Read-only (the registry is read-only).
 */
/** Only read-only tools are exposed over MCP (structural guard for when
 * mutating tools are added later). */
const MCP_TOOLS = TOOLS.filter((t) => t.readOnly);

export function listToolsResult() {
  return {
    tools: MCP_TOOLS.map((t) => ({
      name: t.name,
      description: t.description,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      inputSchema: zodToJsonSchema(t.input as any, { target: 'jsonSchema7' }) as Record<string, unknown>,
      annotations: { readOnlyHint: true, destructiveHint: false },
    })),
  };
}

export async function callToolResult(api: ApiClient, name: string, args: unknown) {
  const tool = getTool(name);
  if (!tool || !tool.readOnly) {
    return { isError: true, content: [{ type: 'text' as const, text: `Unknown tool: ${name}` }] };
  }
  const parsed = tool.input.safeParse(args ?? {});
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    return { isError: true, content: [{ type: 'text' as const, text: `Invalid arguments: ${msg}` }] };
  }
  try {
    const data = await tool.run(api, parsed.data);
    return { content: [{ type: 'text' as const, text: JSON.stringify(data) }] };
  } catch (e) {
    return { isError: true, content: [{ type: 'text' as const, text: (e as Error).message }] };
  }
}

export function buildMcpServer(api: ApiClient): Server {
  const server = new Server(
    { name: 'findarwin', version: '0.1.0' },
    { capabilities: { tools: {} } }
  );
  server.setRequestHandler(ListToolsRequestSchema, async () => listToolsResult());
  server.setRequestHandler(CallToolRequestSchema, async (req) =>
    callToolResult(api, req.params.name, req.params.arguments)
  );
  return server;
}

/** Start the stdio MCP server. Stdout is the MCP protocol channel — never
 * write anything else to stdout in this mode. */
export async function startMcpServer(): Promise<void> {
  const cfg = loadConfig();
  const api = new ApiClient(cfg.baseUrl, cfg.token);
  const server = buildMcpServer(api);
  await server.connect(new StdioServerTransport());
}
