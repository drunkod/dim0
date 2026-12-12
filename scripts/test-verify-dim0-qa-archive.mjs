import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const verifier = fileURLToPath(new URL("./verify-dim0-qa-archive.mjs", import.meta.url));
const builder = fileURLToPath(new URL("./package-dim0-openai.mjs", import.meta.url));
const endpoint = "https://qa.example.invalid/patchboard-private-mcp";

/** Obtain a disposable build record independently of the copy being checked. */
async function fixture(t) {
  const dir = await mkdtemp(join(tmpdir(), "dim0-qa-selection-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const record = execFileSync(process.execPath, [builder], {
    env: {
      PATH: process.env.PATH, DIM0_PLUGIN_OUTPUT_DIR: join(dir, "stage"),
      DIM0_PLUGIN_QA: "1", DIM0_MCP_URL: endpoint,
    },
    encoding: "utf8", stdio: ["ignore", "pipe", "pipe"],
  });
  const archive = record.match(/^DIM0_MCP_PLUGIN_PACKAGED (.+)$/m)[1];
  const digest = record.match(/^DIM0_MCP_PLUGIN_SHA256 ([a-f0-9]{64})$/m)[1];
  const name = basename(archive, "-mcp-plugin.zip");
  return { dir, name, digest, archive, stage: join(dir, name) };
}

function check(file, ...args) {
  return spawnSync(process.execPath, [verifier, file, ...args], { encoding: "utf8" });
}

test("the selected copy must match its original QA identity, digest and OAuth destination", async (t) => {
  const { dir, name, digest, archive } = await fixture(t);
  const file = join(dir, "renamed copy.zip");
  const original = await readFile(archive);
  await writeFile(file, original);
  const good = check(file, name, digest, endpoint);
  assert.equal(good.status, 0, good.stderr);
  assert.equal(good.stdout.trim(), "DIM0_QA_ARCHIVE_VERIFIED " + name + " " + digest);
  const otherName = name.slice(0, -1) + (name.endsWith("0") ? "1" : "0");
  for (const result of [
    check(file, "dim0-jazz", digest, endpoint),
    check(file, otherName, digest, endpoint),
    check(file, name, digest, endpoint.replace("qa.", "other.")),
    check(file, name, digest, endpoint + "?token=private-sentinel"),
  ]) {
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.doesNotMatch(result.stderr, /private-sentinel/);
  }
  assert.deepEqual(await readFile(file), original);
  await writeFile(file, Buffer.concat([original, Buffer.from("changed")]));
  const changed = check(file, name, digest, endpoint);
  assert.equal(changed.status, 1);
  assert.match(changed.stderr, /SHA-256 mismatch/);
});

test("a matching digest alone does not qualify an incomplete portable QA build", async (t) => {
  const { dir, name, stage } = await fixture(t);
  const files = ["plugin.json", "mcp.json", "README.md", "assets/icon.png", "assets/logo.png",
    "skills/dim0-board/SKILL.md"];
  const manifest = JSON.parse(await readFile(join(stage, "plugin.json"), "utf8"));
  const withListing = (patch) => {
    const copy = structuredClone(manifest);
    Object.assign(copy.extensions["com.openai"].interface, patch);
    return ["plugin.json", JSON.stringify(copy)];
  };
  const changes = {
    listing: ["plugin.json", JSON.stringify({ ...manifest, extensions: {} })],
    "blank default prompts": withListing({ defaultPrompt: ["  "] }),
    "missing icon reference": withListing({ composerIcon: "./assets/outdated.png" }),
    "skill body": ["skills/dim0-board/SKILL.md", ""],
    "icon content": ["assets/icon.png", ""],
  };
  for (const missing of [...files.slice(2), ...Object.keys(changes)]) {
    await t.test(missing, async () => {
      const file = join(dir, basename(missing) + ".zip");
      const cwd = await mkdtemp(join(dir, "incomplete-"));
      await cp(stage, cwd, { recursive: true });
      if (changes[missing]) await writeFile(join(cwd, changes[missing][0]), changes[missing][1]);
      execFileSync("zip", ["-q", file, ...files.filter((entry) => entry !== missing)], { cwd });
      // Give each incomplete fixture its own matching hash to isolate the contents check.
      const digest = createHash("sha256").update(await readFile(file)).digest("hex");
      const result = check(file, name, digest, endpoint);
      assert.equal(result.status, 1, missing);
      assert.equal(result.stdout, "");
      assert.match(result.stderr, /portable QA/);
    });
  }
});
