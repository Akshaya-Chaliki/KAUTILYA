// Mount the actual graph without credentials or a running application server.
import { chromium } from "@playwright/test";
import { createServer } from "vite";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
process.chdir(root);
const input = JSON.parse(await readFile(new URL("../../data/phase2/statements/ground_truth.json", import.meta.url)));
const rows = input["multipage.pdf"];
const graph = {
  case_id: "r1-browser", top_collector: "B",
  nodes: ["V", "A", "B", "OFF_ATM", "OFF_CRYPTO", "OFF_SHOP"].map((id, i) => ({
    data: { id, type: ["victim", "mule", "control"][i] ?? "offramp", risk_score: 40,
      inflow: 0, outflow: 0, balance: 0 },
  })),
  edges: rows.map(([id, source, target, amount, timestamp, channel]) =>
    ({ data: { id, source, target, amount, timestamp, channel } })),
  victim_offramp_paths: ["OFF_ATM","OFF_CRYPTO","OFF_SHOP"].map(id => ["V","A","B",id]),
};
const server = await createServer({ root, server: { host: "127.0.0.1", port: 0, open: false } });
let browser;
try {
  await server.listen();
  browser = await chromium.launch({ channel: process.env.PLAYWRIGHT_CHANNEL || "chrome" });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on("pageerror", e => console.error(e.message));
  const html = await server.transformIndexHtml("/r1.html", `<!doctype html><div id="root"></div>
    <script type="module">
      import React from "react";
      import { createRoot } from "react-dom/client";
      import "/src/index.css";
      import { MoneyFlowGraph } from "/src/components/graph/MoneyFlowGraph.tsx";
      createRoot(document.getElementById("root")).render(React.createElement(MoneyFlowGraph, {
        graph: ${JSON.stringify(graph)}, role: "investigator", onSelectAccount: () => {},
      }));
    </script>`);
  await page.route("**/r1.html", route => route.fulfill({ contentType: "text/html", body: html }));
  await page.goto(new URL("/r1.html", server.resolvedUrls.local[0]).href);
  await page.waitForFunction(() => document.querySelector('[data-testid="cytoscape-canvas"]')?._cyreg?.cy?.edges().length === 60);
  const toolbar = page.getByRole("region", {name:"Filter transfers"});
  if (await toolbar.locator("input").count()) throw Error("Filters must start collapsed");
  await toolbar.getByRole("button",{name:/Exits/}).click();
  await toolbar.getByRole("button", {name: /MERCHANT/}).first().waitFor();
  await toolbar.getByRole("button", {name:"Close panel"}).click();
  const canvas = await page.getByTestId("cytoscape-canvas").boundingBox();
  if (!canvas || canvas.height < 400 || canvas.width < 800) throw Error("Canvas is not fully rendered");
  const runs = [];
  for (let repeat = 1; repeat <= 3; repeat++) {
    for (const [name, value, count] of [
      ["minimum","40000",36], ["maximum","100000",24], ["start","2026-12-07",12],
      ["end","2026-12-08",4], ["hops","2",0], ["reset","",60],
      ["hops","1",12], ["reset","",60],
    ]) {
      if (name !== "reset" && !await toolbar.locator('input[name="'+name+'"]').count()) {
        const group = name === "hops" ? "Hops" : ["start","end"].includes(name) ? "Date" : "Amount";
        await toolbar.getByRole("button", {name:group,exact:true}).click();
      }
      const elapsed = await page.evaluate(({ name, value, count }) => new Promise((resolve, reject) => {
        const cy = document.querySelector('[data-testid="cytoscape-canvas"]')._cyreg.cy;
        const timer = setTimeout(() => reject(Error(name + " timed out, visible " + cy.edges(":visible").length)), 5000);
        const done = () => {
          if (cy.edges(":visible").length !== count) return;
          cy.off("render", done);
          requestAnimationFrame(() => requestAnimationFrame(() => {
            clearTimeout(timer);
            resolve(Math.round(performance.now() - start));
          }));
        };
        cy.on("render", done);
        const input = document.querySelector('input[name="' + name + '"]');
        const start = performance.now();
        if (name === "reset") Array.from(document.querySelectorAll("button")).find(b => b.textContent === "Clear all").click();
        else {
          Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
          input.dispatchEvent(new Event("input", { bubbles: true }));
        }
      }), { name, value, count });
      runs.push({ repeat, name, value, visible: count, ms: elapsed });
    }
  }
  await page.setViewportSize({width:360,height:800});
  await toolbar.getByRole("button", {name:"Amount",exact:true}).click();
  await toolbar.getByLabel("Minimum (₹)", {exact:true}).fill("40000");
  await toolbar.getByLabel("Maximum (₹)", {exact:true}).fill("100");
  await toolbar.getByText("Minimum exceeds maximum.").waitFor();
  await page.keyboard.press("Escape");
  await toolbar.getByRole("button",{name:"Remove Maximum (₹)"}).click();
  await toolbar.getByText("≥ ₹40,000").waitFor();
  if (await toolbar.evaluate(el=>el.scrollWidth>el.clientWidth || el.getBoundingClientRect().right>360))
    throw Error("Toolbar overflow on phone");
  await toolbar.getByRole("button",{name:"Remove Minimum (₹)"}).click();
  await toolbar.getByRole("status").getByText("60", {exact:true}).waitFor();
  const maxMs = Math.max(...runs.map(r => r.ms));
  const results = { browser: browser.version(), canvas, nodes: graph.nodes.length, edges: rows.length,
    measurement: "React input through Cytoscape render with expected edge count plus two animation frames",
    maxMs, passed: maxMs < 2000, runs };
  const dir = new URL("../../evaluation/phase2/", import.meta.url);
  await mkdir(dir, { recursive: true });
  await writeFile(new URL("graph-filters.json", dir), JSON.stringify(results, null, 2) + "\n");
  console.log("Graph updates", runs.length, "slowest (ms)", maxMs);
  if (!results.passed) process.exitCode = 1;
} finally {
  await browser?.close();
  await server.close();
}
