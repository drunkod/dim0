import assert from "node:assert/strict";
import { test } from "node:test";
import { createServer } from "node:http";
import { chromium } from "@playwright/test";
import { restrictBrowserOrigins } from "./restrict-browser-origins.mjs";

test("local reads have a single handler and another loopback origin stays blocked", async t => {
  const requests = [];
  async function listen() {
    const server = createServer((req, res) => {
      requests.push(req.headers.host + req.url);
      res.setHeader("Content-Type", "text/html");
      res.end("local");
    });
    await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    return "http://127.0.0.1:" + server.address().port;
  }
  const origin = await listen(), other = await listen();
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({ serviceWorkers: "block" });
    const matches = [];
    await restrictBrowserOrigins({
      route: (pattern, handler) => context.route(pattern, route => {
        matches.push(route.request().url());
        return handler(route);
      }),
    }, origin);
    const page = await context.newPage();
    await page.goto(origin);
    let held = 0;
    await page.route("**/canvas", route => { held++; return route.continue(); });
    assert.equal(await page.evaluate(() => fetch("/canvas").then(r => r.text())), "local");
    await page.unroute("**/canvas");
    assert.equal(await page.evaluate(() => fetch("/canvas").then(r => r.text())), "local");
    assert.equal(await page.evaluate(url => fetch(url, {mode:"no-cors"}).then(() => "sent", () => "blocked"), other + "/foreign"), "blocked");
    assert.equal(held, 1);
    assert.equal(requests.filter(path => path.endsWith("/canvas")).length, 2);
    assert.equal(requests.some(path => path.endsWith("/foreign")), false);
    assert.deepEqual(matches, [other + "/foreign"]);
  } finally {
    await browser.close();
  }
});
