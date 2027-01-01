#!/usr/bin/env node
/**
 * Zetta MCP stdio entry point.
 *
 * Usage:
 *   npm run --silent mcp -- --workspace /path/to/footage [--workspace /more/footage]
 *   ZETTA_WORKSPACE_DIRS=/path/to/footage npm run --silent mcp
 *
 * stdout is reserved for the MCP JSON-RPC transport. Diagnostics and the
 * resolved workspace list are written to stderr only.
 */

import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { createZettaEditingMcpServer } from "@/server/editing/mcp-server";
import { parseWorkspaceDirList, resolveWorkspaceRoots } from "@/server/editing/workspace";

interface CliOptions {
  workspaceDirs: string[];
  dataDir?: string;
  help: boolean;
}

function parseArgs(argv: string[]): CliOptions {
  const options: CliOptions = { workspaceDirs: [], help: false };
  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === "--help" || arg === "-h") {
      options.help = true;
      continue;
    }
    if (arg === "--workspace" || arg === "-w") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("--workspace requires a directory path.");
      }
      options.workspaceDirs.push(value);
      index += 1;
      continue;
    }
    if (arg.startsWith("--workspace=")) {
      const value = arg.slice("--workspace=".length);
      if (!value) throw new Error("--workspace requires a directory path.");
      options.workspaceDirs.push(value);
      continue;
    }
    if (arg === "--data-dir") {
      const value = argv[index + 1];
      if (!value || value.startsWith("--")) {
        throw new Error("--data-dir requires a directory path.");
      }
      options.dataDir = value;
      index += 1;
      continue;
    }
    if (arg.startsWith("--data-dir=")) {
      const value = arg.slice("--data-dir=".length);
      if (!value) throw new Error("--data-dir requires a directory path.");
      options.dataDir = value;
      continue;
    }
    throw new Error(`Unknown argument: ${arg}`);
  }
  return options;
}

function usage(): string {
  return [
    "Zetta MCP server (stdio transport)",
    "",
    "Usage:",
    "  npm run --silent mcp -- --workspace <dir> [--workspace <dir> ...] [--data-dir <dir>]",
    "",
    "Environment:",
    "  ZETTA_WORKSPACE_DIRS  Comma- or colon-separated workspace directories.",
    "                        CLI --workspace directories are combined with this value.",
    "  ZETTA_DATA_DIR        Directory for projects/renders (default: .zetta).",
    "",
    "Security: only media under explicitly configured workspace directories can be read.",
    "stdout is MCP JSON-RPC; all logs go to stderr.",
  ].join("\n");
}

async function main(): Promise<void> {
  let options: CliOptions;
  try {
    options = parseArgs(process.argv.slice(2));
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    console.error(usage());
    process.exitCode = 1;
    return;
  }
  if (options.help) {
    console.error(usage());
    return;
  }
  if (options.dataDir) {
    process.env.ZETTA_DATA_DIR = options.dataDir;
  }
  const envWorkspaceDirs = parseWorkspaceDirList(process.env.ZETTA_WORKSPACE_DIRS);
  const configuredDirs = [...envWorkspaceDirs, ...options.workspaceDirs];
  let roots: string[];
  try {
    roots = await resolveWorkspaceRoots(configuredDirs);
  } catch (error) {
    console.error(
      `Zetta MCP couldn't resolve workspace directories: ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
    return;
  }
  if (roots.length === 0) {
    console.error(
      "Zetta MCP warning: no workspace directories configured. Media and project import tools will return workspace-not-configured until you pass --workspace <dir> or set ZETTA_WORKSPACE_DIRS.",
    );
  } else {
    console.error(
      `Zetta MCP using ${roots.length} workspace director${roots.length === 1 ? "y" : "ies"}: ${roots.join(", ")}`,
    );
  }

  const server = createZettaEditingMcpServer({ roots });
  const transport = new StdioServerTransport();
  await server.connect(transport);
  console.error("Zetta MCP server connected on stdio.");

  const shutdown = async () => {
    try {
      await server.close();
    } finally {
      process.exit(0);
    }
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

void main().catch((error) => {
  console.error(
    `Zetta MCP failed to start: ${error instanceof Error ? error.stack ?? error.message : String(error)}`,
  );
  process.exit(1);
});
