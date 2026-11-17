import { constants } from "node:fs";
import { isUtf8 } from "node:buffer";
import { lstat, mkdir, open, realpath } from "node:fs/promises";
import { join, resolve, relative, isAbsolute } from "node:path";
import { Effect } from "effect";

const protectedNames = new Set([".git", ".opencode", ".env", "node_modules", ".rings-work"]);
const maxFile = 128_000;
function requireCondition(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}
// Finish bounded filesystem operations before releasing their tool scope.
const io = <A>(fn: () => Promise<A>) => Effect.tryPromise({
  try: fn, catch: (e) => new Error(String(e)),
}).pipe(Effect.uninterruptible);

export function validPath(path: string) {
  requireCondition(path.length > 0 && path.length < 512 && !isAbsolute(path) && !path.includes("\\"), "Expected a relative workspace path");
  const parts = path.split(/[\\/]/);
  requireCondition(parts.every((p) => p && p !== "." && p !== ".." && !protectedNames.has(p) && !p.startsWith(".env.") && !p.includes("\0")), "Protected or invalid workspace path");
}

async function safePath(root: string, path: string, create: boolean) {
  validPath(path);
  await checkRoot(root);
  const canonical = await realpath(root);
  const target = resolve(canonical, path);
  requireCondition(!relative(canonical, target).startsWith(".."), "Path escapes workspace");
  const parts = relative(canonical, target).split("/");
  let current = canonical;
  for (const part of parts.slice(0, -1)) {
    current = join(current, part);
    if (create) await mkdir(current, { recursive: false }).catch((e) => { if (e.code !== "EEXIST") throw e; });
    const stat = await lstat(current);
    requireCondition(stat.isDirectory() && !stat.isSymbolicLink(), "Symlink or non-directory path");
  }
  return target;
}

async function checkRoot(root: string) {
  let current = "/";
  for (const part of resolve(root).split("/").filter(Boolean)) {
    current = join(current, part);
    const stat = await lstat(current);
    requireCondition(stat.isDirectory() && !stat.isSymbolicLink(), "Workspace ancestor is a symlink or non-directory");
  }
}

export class Workspace {
  constructor(readonly root: string) {}

  read = (path: string) => io(async () => {
    const target = await safePath(this.root, path, false);
    const handle = await open(target, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      requireCondition(stat.isFile() && stat.size <= maxFile, "Not a bounded regular file");
      const buffer = Buffer.alloc(maxFile + 1);
      let total = 0;
      while (total < buffer.length) {
        const { bytesRead } = await handle.read(buffer, total, buffer.length - total, total);
        if (bytesRead === 0) break;
        total += bytesRead;
      }
      requireCondition(total <= maxFile, "File grew beyond size limit");
      const content = buffer.subarray(0, total);
      requireCondition(isUtf8(content), "Workspace files must be valid UTF-8");
      return content.toString("utf8");
    } finally { await handle.close(); }
  });

  write = (path: string, content: string, allowed: readonly string[]) => io(async () => {
    requireCondition(allowed.includes(path), "File outside worker scope");
    requireCondition(Buffer.byteLength(content) <= maxFile, "File exceeds size limit");
    const target = await safePath(this.root, path, true);
    const handle = await open(target, constants.O_WRONLY | constants.O_CREAT | constants.O_NOFOLLOW | constants.O_NONBLOCK, 0o600);
    try {
      requireCondition((await handle.stat()).isFile(), "Not a regular file");
      await handle.truncate(0);
      await handle.writeFile(content, "utf8");
    } finally { await handle.close(); }
  });
}
