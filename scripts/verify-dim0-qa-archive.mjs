#!/usr/bin/env node
/**
 * Offline pre-install check. Use the name and SHA-256 from the original QA
 * build record, not from the copy selected for upload. Does not install,
 * contact the MCP server or establish ownership of an endpoint.
 * node scripts/verify-dim0-qa-archive.mjs ZIP QA_NAME SHA256 EXPECTED_MCP_URL
 */
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

async function verify([file, name, digest, endpoint, ...rest]) {
  if (!file || !/^dim0-jazz-qa-[a-f0-9]{16}$/.test(name) ||
      !/^[a-f0-9]{64}$/.test(digest) || !endpoint || rest.length) {
    throw new Error("Usage: node scripts/verify-dim0-qa-archive.mjs ZIP QA_NAME SHA256 EXPECTED_MCP_URL");
  }
  const url = new URL(endpoint);
  if (url.protocol !== "https:" || url.username || url.password ||
      url.href !== url.origin + "/patchboard-private-mcp") {
    throw new Error("Expected an HTTPS Dim0 MCP endpoint without credentials, query or fragment");
  }
  const bytes = await readFile(file);
  if (createHash("sha256").update(bytes).digest("hex") !== digest) {
    throw new Error("ZIP SHA-256 mismatch");
  }

  // Inspect the exact bytes just checked, even if the user's copy changes.
  const dir = await mkdtemp(join(tmpdir(), "dim0-qa-verify-"));
  try {
    const snapshot = join(dir, "snapshot.zip");
    await writeFile(snapshot, bytes, { mode: 0o600, flag: "wx" });
    const readJson = (entry) => JSON.parse(execFileSync("unzip", ["-p", snapshot, entry], {
      encoding: "utf8", maxBuffer: 256 * 1024, stdio: ["ignore", "pipe", "ignore"],
    }));
    const manifest = readJson("plugin.json");
    if (manifest.name !== name) throw new Error("QA package identity mismatch");
    const { mcpServers } = readJson("mcp.json");
    const server = mcpServers?.dim0;
    const auth = server?.extensions?.["com.openai"]?.auth;
    if (Object.keys(mcpServers ?? {}).length !== 1 || server?.type !== "streamable-http" ||
        server.url !== url.href || auth?.type !== "oauth" || auth.client?.mode !== "dcr") {
      throw new Error("QA endpoint or OAuth descriptor mismatch");
    }
    console.log("DIM0_QA_ARCHIVE_VERIFIED", name, digest);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

verify(process.argv.slice(2)).catch((error) => {
  // Never print a malformed descriptor or a URL supplied on the command line.
  console.error(error.constructor === Error && !error.code ? error.message : "Unable to verify QA archive");
  process.exitCode = 1;
});
