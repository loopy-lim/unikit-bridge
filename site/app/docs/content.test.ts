import assert from "node:assert/strict";
import { test } from "node:test";
import { readdirSync } from "node:fs";
import { navigation, paths, render, url } from "./content";

test("all public Markdown pairs have distinct routes and searchable titles", () => {
  const files = ["", "extending/", "migrations/"].flatMap((dir) =>
    readdirSync(`../docs/${dir}`)
      .filter((file) => file.endsWith(".md"))
      .map((file) => dir + file),
  );
  assert.deepEqual(files.sort(), paths.flatMap((path) => [`${path}.md`, `${path}.ko.md`]).sort());
  const urls = new Set<string>();
  for (const ko of [true, false]) {
    for (const page of navigation(ko).flatMap((group) => group.pages)) {
      assert.ok(page.title);
      if (!ko && page.href === "/docs/performance-evaluation") {
        assert.match(page.title, /Korean only/);
        continue;
      }
      assert.ok(!urls.has(page.href), page.href);
      urls.add(page.href);
    }
  }
});

test("highlighting keeps code escaped and prose search includes error codes", () => {
  const { body } = render("learn", true);
  assert.match(body, /data-label="Rust"/);
  assert.match(body, /class="hljs-keyword"/);
  assert.ok(body.includes("&lt;EchoOutput&gt;"));
  assert.ok(!body.includes("<EchoOutput>"));
  for (const ko of [true, false]) {
    assert.match(render("learn", ko).body, /<details class="answer">/);
    const { sections, body } = render("error-codes", ko);
    const errors = navigation(ko)
      .flatMap((group) => group.pages)
      .find((page) => page.href === url("error-codes", ko));
    const rows = errors?.sections.filter((section) => section.level === "tr");
    assert.equal(rows?.length, 31);
    for (const row of rows) assert.ok(body.includes(`id="${row.id}"`));
    assert.ok(sections.some((section) => section.body.includes("invoke.backpressure")));
  }
});

test("document maintenance markers stay out of rendered examples and tables", () => {
  for (const ko of [true, false]) {
    for (const path of ["getting-started", "rust-api-guide", "compatibility-matrix"]) {
      const { lead, body } = render(path, ko);
      assert.doesNotMatch(lead + body, /docs:sync:|prettier-ignore|release:versions:/);
    }
  }
});

test("both benchmark charts render with readable values in each language", () => {
  for (const ko of [true, false]) {
    const { body } = render("benchmarks", ko);
    assert.equal(body.match(/<figure class="docs-chart">/g)?.length, 2);
    assert.doesNotMatch(body, /xychart-beta/);
    assert.match(body, /<span>Frame<\/span>.*?<b>0\.13<\/b>/);
  }
});

test("local article links and section anchors resolve in both languages", () => {
  const pages = new Map<string, string>();
  for (const path of paths) {
    for (const ko of [true, false]) {
      if (!pages.has(url(path, ko))) {
        const { lead, body } = render(path, ko);
        pages.set(url(path, ko), lead + body);
      }
    }
  }
  for (const [source, html] of pages) {
    for (const [, href] of html.matchAll(/href="((?:\/docs|#)[^"]*)"/g)) {
      const [target, id] = decodeURIComponent(href).split("#");
      const destination = pages.get(target || source);
      assert.ok(destination && (!id || destination.includes(`id="${id}"`)), `${source} → ${href}`);
    }
  }
});
