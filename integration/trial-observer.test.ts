import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("handoff observer closes every repeated SQLite read, including malformed-result failures", { timeout: 30000 }, () => {
  const parent = join(tmpdir(), "opencode"); mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, "rings-observer-fd-"));
  const script = `
import ast,json,os,sqlite3,sys
from contextlib import closing
from pathlib import Path
source,state=Path(sys.argv[1]),Path(sys.argv[2])
tree=ast.parse(source.read_text())
functions=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in("workflows","active_workflow")]
assert len(functions)==2
scope={"state":state,"sqlite3":sqlite3,"json":json,"closing":closing}
exec(compile(ast.Module(body=functions,type_ignores=[]),str(source),"exec"),scope)
with closing(sqlite3.connect(state))as db:
 db.execute("CREATE TABLE workflows(body TEXT)")
 db.executemany("INSERT INTO workflows VALUES(?)",[(json.dumps({"id":"planning","state":"closed"}),),(json.dumps({"id":"delivery","state":"active","continuity":{"private":True}}),)])
 db.commit()
before=len(os.listdir("/dev/fd"));peak=before
for n in range(2000):
 assert len(scope["workflows"]())==2
 assert scope["active_workflow"]()["id"]=="delivery"
 if n%100==0:peak=max(peak,len(os.listdir("/dev/fd")))
assert peak<=before+3,(before,peak)
with closing(sqlite3.connect(state))as db:
 db.execute("INSERT INTO workflows VALUES('not JSON')");db.commit()
for n in range(100):
 try:scope["workflows"]();raise AssertionError("Invalid observer data accepted")
 except json.JSONDecodeError:pass
after=len(os.listdir("/dev/fd"));assert after<=before+3,(before,after)
print(json.dumps({"passed":True,"iterations":2000,"malformedReadIterations":100,"beforeFDs":before,"peakFDs":peak,"afterFDs":after,"modelRequests":0}))
`;
  const result = spawnSync("python3", ["-c", script, join(process.cwd(), "integration/continuity-evaluation.py"), join(dir, "private.sqlite")], { encoding: "utf8", timeout: 25000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).passed, true);
  console.log(result.stdout.trim());
});
