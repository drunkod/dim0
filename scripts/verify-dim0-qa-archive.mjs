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

/** A matching build digest identifies bytes, not a complete portable desktop package. */
function verifyPortableContents(manifest, read) {
  const listing = manifest.extensions?.["com.openai"]?.interface;
  const hasText = (value) => typeof value === "string" && value.trim().length > 0;
  if (!hasText(listing?.displayName) || !hasText(listing.longDescription) ||
      ![listing.defaultPrompt].flat().some(hasText)) {
    throw new Error("Missing portable QA listing");
  }
  const png = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  for (const field of ["composerIcon", "logo"]) {
    const ref = listing[field];
    if (typeof ref !== "string" || !/^\.\/assets\/[a-zA-Z0-9_-]+\.png$/.test(ref) ||
        !read(ref.slice(2), field).subarray(0, png.length).equals(png)) {
      throw new Error("Invalid portable QA " + field);
    }
  }
  for (const path of ["README.md", "skills/dim0-board/SKILL.md"]) {
    if (!hasText(read(path).toString("utf8"))) throw new Error("Empty portable QA " + path);
  }
}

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
    const read = (entry, label = entry) => {
      try {
        return execFileSync("unzip", ["-p", snapshot, entry], {
          maxBuffer: 256 * 1024, stdio: ["ignore", "pipe", "ignore"],
        });
      } catch {
        throw new Error("Missing or unreadable portable QA entry: " + label);
      }
    };
    const readJson = (entry) => JSON.parse(read(entry).toString("utf8"));
    const manifest = readJson("plugin.json");
    if (manifest.name !== name) throw new Error("QA package identity mismatch");
    const { mcpServers } = readJson("mcp.json");
    const server = mcpServers?.dim0;
    const auth = server?.extensions?.["com.openai"]?.auth;
    if (Object.keys(mcpServers ?? {}).length !== 1 || server?.type !== "streamable-http" ||
        server.url !== url.href || auth?.type !== "oauth" || auth.client?.mode !== "dcr") {
      throw new Error("QA endpoint or OAuth descriptor mismatch");
    }
    verifyPortableContents(manifest, read);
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
