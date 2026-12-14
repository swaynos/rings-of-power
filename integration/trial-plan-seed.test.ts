import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

test("handoff fixture positively delivers one native planning source before compaction, never treating inbox admission as context", () => {
  const parent = join(tmpdir(), "opencode"); mkdirSync(parent, { recursive: true });
  const dir = mkdtempSync(join(parent, "rings-plan-seed-"));
  const script = `
import ast,hashlib,json,sys
from pathlib import Path
from types import SimpleNamespace
source=Path(sys.argv[1]);tree=ast.parse(source.read_text())
functions=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name in("retains_plan","seed_native_plan")]
assert len(functions)==2
plan="Full post-start private plan";calls=[];delivered=False
def api(method,path,data=None,timeout=45):
 global delivered
 calls.append({"method":method,"path":path,"data":data})
 if path.endswith("/synthetic"):
  assert data["resume"]is True and data["text"]==plan
  assert not delivered
  return {"data":{"id":"msg_private_plan"}}
 if path.endswith("/wait"):
  delivered=True;return None
 if path.endswith("/context"):
  assert delivered,"Inbox admission alone is not native context"
  return {"data":[{"type":"synthetic","text":plan}]}
 if path.endswith("/export"):
  assert delivered
  return {"data":{"messages":[{"id":"msg_private_plan","type":"synthetic","text":plan,"metadata":{"source":"private-fixture-post-start-plan"}}]}}
 if path.endswith("/inbox"):return {"data":[]}
 if "/opencode.goal/get"in path:return {"output":None}
 raise AssertionError(path)
scope={"a":SimpleNamespace(output=Path(sys.argv[2])),"plan":plan,"api":api,"json":json,"query":"?private","digest_text":lambda s:hashlib.sha256(s.encode()).hexdigest()}
exec(compile(ast.Module(body=functions,type_ignores=[]),str(source),"exec"),scope)
receipt=scope["seed_native_plan"]("ses_private_root")
assert receipt["fullPlanDelivered"]and receipt["nativeGoalBeforeDelivery"]is None
assert sum(c["path"].endswith("/synthetic")for c in calls)==1
assert not any(c["path"].endswith("/command")for c in calls)
assert [c["path"].split("/")[-1]for c in calls[:3]]==["synthetic","wait","context"]
assert not scope["retains_plan"]([]),"An empty active context cannot claim the full plan"
print(json.dumps({"passed":True,"sourceAdmissions":1,"positiveNativeDeliveryRequired":True,"deliveryGoalActivations":0,"modelRequests":0,"limits":"Observer call-order unit regression; actual HTTP compaction and real-model execution remain separate checks"}))
`;
  const result = spawnSync("python3", ["-c", script, join(process.cwd(), "integration/continuity-evaluation.py"), dir], { encoding: "utf8", timeout: 10000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).passed, true);
  console.log(result.stdout.trim());
});


test("handoff observer does not terminate a live native goal merely because its council closed or sessions are momentarily idle", () => {
  const script = `
import ast,json,sys
from pathlib import Path
source=Path(sys.argv[1]);tree=ast.parse(source.read_text())
functions=[n for n in tree.body if isinstance(n,ast.FunctionDef)and n.name=="handoff_observation_done"]
assert len(functions)==1
scope={};exec(compile(ast.Module(body=functions,type_ignores=[]),str(source),"exec"),scope)
done=scope["handoff_observation_done"]
assert not done({"state":"closed"},[],[],{"status":"active"}),"Do not turn transient idle into a synthetic native pause"
assert not done(None,[],[],{"status":"active"})
assert not done({"state":"closed"},["ses_running"],[],{"status":"complete"})
assert not done({"state":"closed"},[],["job_running"],{"status":"complete"})
assert done({"state":"closed"},[],[],{"status":"complete"})
assert done({"state":"active"},[],[],{"status":"paused"}),"A genuine native pause is a failed outcome to inspect, never permission to resume"
print(json.dumps({"passed":True,"closedCouncilDoesNotCompleteActiveNativeGoal":True,"nativeResumes":0,"replacementActivations":0,"modelRequests":0}))
`;
  const result = spawnSync("python3", ["-c", script, join(process.cwd(), "integration/continuity-evaluation.py")], { encoding: "utf8", timeout: 10000 });
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.equal(JSON.parse(result.stdout).passed, true);
  console.log(result.stdout.trim());
});
