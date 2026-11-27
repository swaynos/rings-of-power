import test from "node:test";
import assert from "node:assert/strict";
import { access, readdir, readFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

const removedPatterns: ReadonlyArray<{ label: string; pattern: RegExp }> = [
  { label: "rings_delegate", pattern: /\brings_delegate\b|\.rings\.delegate\b/ },
  { label: "rings_wait", pattern: /\brings_wait\b|\.rings\.wait\b/ },
  { label: "rings_plan", pattern: /\brings_plan\b|\.rings\.plan\b/ },
  { label: "rings_resolve", pattern: /\brings_resolve\b|\.rings\.resolve\b/ },
  { label: "rings_status", pattern: /\brings_status\b|\.rings\.status\b/ },
  { label: "/rings-goal", pattern: /\/rings-goal\b/ },
  { label: "/rings-status", pattern: /\/rings-status\b/ },
  { label: ".artifacts/", pattern: /\.artifacts\// },
];

function slugifyHeading(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[`*_~]/g, "")
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .trim()
    .replace(/\s+/g, "-");
}

function collectHeadings(markdown: string): Set<string> {
  const slugs = new Set<string>();
  let inFence = false;
  for (const line of markdown.split("\n")) {
    if (/^`{3,}/.test(line.trimStart())) {
      inFence = !inFence;
      continue;
    }
    if (inFence) continue;
    const match = /^#{1,6}\s+(.+)$/.exec(line);
    if (match?.[1]) slugs.add(slugifyHeading(match[1]));
  }
  return slugs;
}

test("documentation contains no removed tool or command names and all relative links resolve", async () => {
  const root = process.cwd();
  const docEntries = (await readdir(join(root, "docs")))
    .filter((file) => file.endsWith(".md"))
    .map((file) => join(root, "docs", file));
  const files = [join(root, "README.md"), ...docEntries];

  for (const file of files) {
    const content = await readFile(file, "utf8");
    for (const { label, pattern } of removedPatterns) {
      assert.doesNotMatch(content, pattern, `${file} still references removed ${label}`);
    }

    const linkRegex = /\[[^\]]+\]\(([^)]+)\)/g;
    for (const match of content.matchAll(linkRegex)) {
      const target = match[1]?.trim() ?? "";
      if (!target || /^https?:\/\/|^mailto:/.test(target)) continue;
      const [relPath, anchor] = target.split("#");
      const targetFile = relPath ? resolve(dirname(file), relPath) : file;
      await access(targetFile);
      if (anchor) {
        const targetContent = await readFile(targetFile, "utf8");
        const headings = collectHeadings(targetContent);
        assert.ok(headings.has(anchor), `Broken heading anchor "${target}" in ${file}`);
      }
    }
  }
});
