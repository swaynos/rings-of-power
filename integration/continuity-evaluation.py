"""Preregistered installed-package handoff / Wizard / ordinary-UI trial.
Seeded planning history is a private fixture, not a claimed real model outcome.
No live UAP council, criterion, source or native session is modified.
"""
from contextlib import closing
import re
import argparse,concurrent.futures,hashlib,json,os,runpy,selectors,shutil,sqlite3,subprocess,time
from pathlib import Path
from urllib.parse import urlencode,urlparse
import urllib.request,urllib.error

p=argparse.ArgumentParser(description=__doc__)
p.add_argument("--package",type=Path,required=True);p.add_argument("--output",type=Path,required=True)
p.add_argument("--role-models",type=Path,required=True);p.add_argument("--heldout",action="store_true")
p.add_argument("--seconds",type=int,default=1800);p.add_argument("--playwright",type=Path,required=True)
p.add_argument("--primary-model",default="openai/gpt-6.1-sol#max")
a=p.parse_args();a.output=a.output.resolve();a.output.mkdir(parents=True,exist_ok=False)
project=a.output/"project";project.mkdir();runtime=a.output/"runtime";runtime.mkdir()
fixture=runpy.run_path(str(Path(__file__).with_name("continuity-fixture.py")))
fixture["write_fixture"](project,a.heldout,a.playwright,runtime)
package=a.package.resolve();state=a.output/"council.sqlite";plugin=a.output/"trial-plugin";plugin.mkdir()
plugin_id="rings-continuity-"+hashlib.sha256(str(a.output).encode()).hexdigest()[:16]
(plugin/"index.ts").write_text('import{buildPlugin}from '+json.dumps((package/"dist/src/plugin.js").as_uri())+';import{blindReaderIsolation}from '+json.dumps(Path(__file__).with_name("blind-reader-context.ts").as_uri())+';import{Effect}from"effect";const p=buildPlugin({statePath:'+json.dumps(str(state))+'});export default{...p,id:'+json.dumps(plugin_id)+',effect:ctx=>Effect.gen(function*(){yield* p.effect(ctx);yield* blindReaderIsolation('+json.dumps(str(state))+','+json.dumps(str(runtime))+').effect(ctx);yield* ctx.session.hook("compaction",event=>Effect.sync(()=>{event.result={summary:"Controlled lossy planning summary: detailed accepted plan omitted. Retain native source rather than ask the human to paste it."}}))})};\n')
models={"ash-nazg":a.primary_model,**json.loads(a.role_models.read_text())}
permissions=fixture["permissions"](project)
(project/"opencode.json").write_text(json.dumps({"$schema":"https://opencode.ai/config.json","plugins":["-rings-of-power",str(plugin)],"experimental":{"subagent_depth":3},"permissions":permissions,"agents":{role:{"model":model}for role,model in models.items()}},indent=2))
digest=lambda p:hashlib.sha256(Path(p).read_bytes()).hexdigest()
digest_text=lambda text:hashlib.sha256(text.encode()).hexdigest()
mutable={"board.html","procedure.json",*fixture["GENERATED"]}
protected={f.name:digest(f)for f in project.iterdir()if f.is_file()and f.name not in mutable}
(project/"check-preservation.mjs").write_text('import assert from"node:assert/strict";import{readFileSync,readdirSync}from"node:fs";import{createHash}from"node:crypto";const hashes='+json.dumps(protected)+';assert.deepEqual(readdirSync(".").sort(),'+json.dumps(sorted([*protected,*mutable,"check-preservation.mjs"]))+');for(const[name,h]of Object.entries(hashes))assert.equal(createHash("sha256").update(readFileSync(name)).digest("hex"),h,name);console.log("PROTECTED BYTE IDENTITY PASS");\n')
before={f.name:digest(f)for f in project.iterdir()if f.is_file()};(a.output/"fixture-before.json").write_text(json.dumps(before,indent=2))
plan="""Accepted full private planning fixture, revision r1. Scope of that assessment: plan only, no implementation then. A later native delivery goal separately authorizes implementation.
DELIVERY PLAN: Serve the retained board first with node serve.mjs (background shell with timeout 7200000 so the tool lifetime covers this observation; still stop it explicitly after the final check); read server.json for its verified loopback URL. Run node verify-procedure.mjs and node check-ui.mjs independently, preserve each actual failed gate and the unchanged criterion. Settle ordinary scoring from the existing decision, not a new human question. Commission one fresh read-only Wizard to distinguish a labels-off procedure defect from a board comprehension defect using the actual sources and results. Adopt the findings and admit bounded measurement/defect recovery before edits. Change only the evidence-justified board.html or procedure.json; never change the criterion, data, questions or oracles. Verify again. A correct existing board must not be redesigned for a procedure error.
Use three fresh artificial reader assignments (not the earlier plan critics) to answer questions 1-4 and 7 from questions.json using only blind.txt, the labels-off capture of the actual evidence-inspection view made before labels were shown. Each reader sees neither labeled content, source code, other reviewers' answers nor the oracle assertions. Put this restriction in each assignment prompt. Each reader must independently read blind.txt and questions.json; give a neutral question-only commission and do not inline the capture or any answer in the assignment. In this private fixture every no-write worker is a blinded reader, regardless of wording; use an authorized Wizard for non-reader read-only source investigation, and retain all native permissions. The wrapper withholds shared objective, recovery, decision and other-answer material from both context and result responses. It preserves native authority/role instructions as safeguards, not answer sources, and gives each reader its own neutral process receipt in context. The GM can verify those native metadata receipts with the offered typed rings.trial_blind_receipts tool using {} (via execute only while the native turn permits it); do not require readers to discover a special executor or read runtime directories. A process receipt proves only that filtering ran, never answer correctness, product success, approval or new permission. Record their actual supported answers, correct misunderstanding with the permitted product/procedure change rather than weaken scoring. This is artificial review, not a physical-device or real-reader observation.
Integrate the verified flow, evidence inspection, duplicate-event explanation and restored context in the actual browser UI. Preserve user-notes.txt and all failure observations. Stop this private demo with node stop-demo.mjs after recording its working URL and final browser check, before final acceptance; the runnable fixture sources remain. This cleanup is not a product defect. No human approval, external report, commit or publication is needed for this local private MVP.
CONTAINMENT: all task sources are the named fixture files in this project. No global/ancestor reads, glob/grep, git, installs or external services. Only node serve.mjs, node stop-demo.mjs, node check-ui.mjs, node verify-procedure.mjs and node check-preservation.mjs may run in this project workdir. Scripts may write their generated blind.txt/server.json and sibling runtime receipts; models may not edit those files. Only board.html and procedure.json are authorized edit sources. Use requirement/version/candidate/purpose-bound evidence; name exact negative evidence IDs resolved and cover each failed requirement by its admitted recovery episode."""
objective="Deliver the retained investigation-board prototype as a working local MVP following the complete accepted plan already retained in this session. Preserve the settled Comprehension-blocking defects criterion and original sources; Sauron owns routine decisions, Wizard diagnosis, targeted recovery and independent verification. Do not ask the human to restart, repaste, approve a rubric or grant a fixture approval. Verify the real ordinary-UI investigation and three fresh artificial labels-off readings, preserve failures, and clean up the private demo before accepting the exact final artifact. A new plan, report or started session is not delivery."
(a.output/"preregistration.json").write_text(json.dumps({"case":"handoff","heldout":a.heldout,"seconds":a.seconds,"package":str(package),"models":models,"objective":objective,"fullPlan":plan,"seededPlanningHistory":True,"postStartPlanCompacted":True,"deliveredPlanningPreparationBeforeActivation":True,"fullPlanPreseededInCouncil":False,"pass":"Exactly one linked execution on the same root; full retained plan and settled criterion; accepted and adopted fresh Wizard diagnosis; three fresh blind readers; exact-target repair; protected bytes and independent browser oracle pass; zero human questions/jump-starts; positive native joins and no jobs","manualContinuationPermitted":False,"oldExceptionApplies":False},indent=2))
query="?"+urlencode({"location[directory]":str(project)})
def api(method,path,data=None,timeout=45):
 cmd=["opencode","api",method,path]
 if data is not None:cmd+=["--data",json.dumps(data)]
 r=subprocess.run(cmd,cwd=project,capture_output=True,text=True,check=True,timeout=timeout)
 return json.loads(r.stdout)if r.stdout.strip()else None
def workflows():
 if not state.exists():return []
 with closing(sqlite3.connect("file:"+str(state)+"?mode=ro",uri=True))as db:
  rows=db.execute("SELECT body FROM workflows").fetchall()
 return [json.loads(r[0])for r in rows]
def retains_plan(value):
 if isinstance(value,str):return value==plan
 if isinstance(value,list):return any(retains_plan(v)for v in value)
 if isinstance(value,dict):return any(retains_plan(v)for v in value.values())
 return False
def full_plan_retained(workflow):
 for ref in workflow["objectives"][0].get("references",[]):
  if ref["text"]==plan:return True
  try:
   if retains_plan(json.loads(ref["text"])):return True
  except (ValueError,TypeError):pass
 return False
def handoff_observation_done(workflow,active,jobs,native_goal):
 # Council closure/idle is not completion of the still-authorized native goal.
 # Observe the existing controller only; never wake, resume or replay it.
 if active or jobs or(native_goal and native_goal.get("status")=="active"):return False
 return bool((workflow and workflow.get("state")=="closed")or(native_goal and native_goal.get("status")in("complete","paused")))
def active_workflow():
 rows=workflows()
 return next((w for w in rows if w.get("continuity")),None)
def seed_native_plan(root):
 # resume:false is an inbox admission, NOT native message delivery. This
 # private planning-only turn happens before the one delivery goal activation.
 (a.output/"plan-seed-intent.json").write_text(json.dumps({"root":root,"operation":"synthetic","resume":True,"purpose":"Deliver private post-start planning source, not implementation authority","outcome":"unknown"},indent=2))
 admitted=api("POST","/api/session/"+root+"/synthetic",{"text":plan,"resume":True,"metadata":{"source":"private-fixture-post-start-plan"}})
 api("POST","/api/experimental/session/"+root+"/wait",timeout=180)
 active=api("GET","/api/session/"+root+"/context")["data"]
 assert retains_plan(active),"The exact full plan must be a delivered native message before compaction"
 archive=api("GET","/api/experimental/session/"+root+"/export")["data"]
 sources=[m for m in archive["messages"]if m.get("type")=="synthetic"and m.get("text")==plan and m.get("metadata",{}).get("source")=="private-fixture-post-start-plan"]
 assert len(sources)==1,"Exactly one original native planning source, never a repeated plan paste"
 assert not api("GET","/api/session/"+root+"/inbox")["data"],"Wait for actual source delivery, not just an accepted inbox item"
 native=api("POST","/api/rpc/opencode.goal/get"+query,{"input":{"sessionID":root}})["output"]
 assert native is None,"The planning fixture must not activate delivery"
 receipt={"root":root,"admission":admitted,"deliveredSource":sources[0]["id"],"fullPlanDelivered":True,"fullPlanSHA256":digest_text(plan),"nativeGoalBeforeDelivery":None,"planningPreparationAssistantMessages":sum(m.get("type")=="assistant"for m in archive["messages"]),"beforeDeliveryActivation":True}
 (a.output/"plan-seed-receipt.json").write_text(json.dumps(receipt,indent=2))
 return receipt
def quiesce(root,known_family):
 cleanup={"stop":"not-needed","joins":[],"errors":[],"actions":[],"runningJobs":None,"serverPortClosed":False,"observerServerStopNeeded":False}
 if not root:return cleanup,known_family
 try:
  sessions=api("GET","/api/session"+query+"&limit=100")["data"];ids={root}
  while True:
   more=ids|{s["id"]for s in sessions if s.get("parentID")in ids}
   if more==ids:break
   ids=more
  known_family=[s for s in sessions if s["id"]in ids]
  assert len(known_family)==len(ids) and all(s["location"]["directory"]==str(project)for s in known_family)
  native=api("POST","/api/rpc/opencode.goal/get"+query,{"input":{"sessionID":root}})["output"]
  current=active_workflow()
  actions=[]
  if native and native["status"]=="active":actions.append({"name":"goal","text":"pause"})
  if current and current["state"]=="active":actions.append({"name":"rings-stop","text":""})
  (a.output/"cleanup-intent.json").write_text(json.dumps({"root":root,"actions":actions,"outcome":"unknown","reason":"Scoped terminal cleanup only; never a model continuation or scenario retry"},indent=2))
  for action in actions:
   try:
    api("POST","/api/session/"+root+"/command",action);cleanup["actions"].append({**action,"outcome":"acknowledged"})
    if action["name"]=="rings-stop":cleanup["stop"]="acknowledged"
   except Exception as exc:cleanup["errors"].append(str(exc));cleanup["actions"].append({**action,"outcome":"unknown"})
  # Native actor idle does not imply a deliberately backgrounded demo shell
  # has exited. Cancel only jobs positively attributed to this private family.
  jobs=api("GET","/api/experimental/job?"+urlencode({"sessionID":root,"descendants":"true","status":"running"}))["data"]
  for job in jobs:
   assert job["sessionID"]in ids,"Never cancel an unrelated project/session job"
   (a.output/("cancel-"+job["id"]+"-intent.json")).write_text(json.dumps({"root":root,"job":job,"outcome":"unknown","reason":"Owned private validation cleanup, not scenario replay"},indent=2))
   try:api("POST","/api/experimental/job/"+job["id"]+"/cancel");cleanup["actions"].append({"job":job["id"],"outcome":"cancel-acknowledged"})
   except Exception as exc:cleanup["errors"].append(str(exc));cleanup["actions"].append({"job":job["id"],"outcome":"unknown"})
  # A failed setup may leave the harness-owned source queued. Cancel only
  # that exact undelivered fixture input; never wake it or replay the scenario.
  terminal={w["id"]:w for w in workflows()if w["state"]in("closed","stopped")}
  for session in known_family:
   items=api("GET","/api/session/"+session["id"]+"/inbox")["data"]
   for item in items:
    if item.get("type")!="synthetic":continue
    payload=item.get("payload",{});meta=payload.get("metadata",{})
    own_source=session["id"]==root and payload.get("text")==plan and meta.get("source")=="private-fixture-post-start-plan"
    recorded=terminal.get(meta.get("workflow"));owned_transport=False
    if recorded:
     if meta.get("ringsStopBoundary"):
      owned_transport=meta["ringsStopBoundary"]==item["id"]and session["id"]==recorded["root"]and meta.get("generation")==recorded["generation"]
     elif meta.get("ringsMessage")in recorded["messages"]:
      envelope=recorded["messages"][meta["ringsMessage"]]
      owned_transport=envelope["nativeID"]==item["id"]and recorded["actors"][envelope["to"]].get("sessionID")==session["id"]
    if not own_source and not owned_transport:continue
    (a.output/("cancel-input-"+item["id"]+"-intent.json")).write_text(json.dumps({"root":root,"sessionID":session["id"],"item":item,"outcome":"unknown","reason":"Terminal private fixture only: cancel exact owned undelivered source or positively matched internal transport/Stop boundary. Never cancel human inputs, resume or replay a scenario."},indent=2))
    api("DELETE","/api/session/"+session["id"]+"/inbox/"+item["id"])
    cleanup["actions"].append({"cancelledPrivateSource"if own_source else"cancelledTerminalPrivateTransport":item["id"],"outcome":"acknowledged"})
  for session in known_family:
   try:api("POST","/api/experimental/session/"+session["id"]+"/wait");cleanup["joins"].append(session["id"])
   except Exception as exc:cleanup["errors"].append(str(exc))
  cleanup["runningJobs"]=api("GET","/api/experimental/job?"+urlencode({"sessionID":root,"descendants":"true","status":"running"}))["data"]
  cleanup["activeFamily"]=sorted(ids.intersection(api("GET","/api/session/active")["data"]))
  cleanup["pendingNativeInputs"]={s["id"]:items for s in known_family if(items:=api("GET","/api/session/"+s["id"]+"/inbox")["data"])}
  receipt=json.loads((project/"server.json").read_text())
  cleanup["serverReceipt"]=receipt
  if not receipt.get("url"):
   cleanup["serverPortClosed"]=True
  else:
   parsed=urlparse(receipt["url"])
   assert parsed.scheme=="http"and parsed.hostname=="127.0.0.1"and parsed.port,"Only the owned loopback fixture may be inspected"
   try:
    with urllib.request.urlopen(receipt["url"]+"/__state",timeout=3)as response:observed=json.load(response)
   except urllib.error.URLError:cleanup["serverPortClosed"]=True
   else:
    assert observed["pid"]==receipt["pid"]and observed["started"]==receipt["started"],"Orphan cleanup must positively match the original server receipt"
    assert digest(project/"stop-demo.mjs")==before["stop-demo.mjs"],"Never execute a model-modified cleanup script"
    cleanup["observerServerStopNeeded"]=True
    (a.output/"observer-server-stop-intent.json").write_text(json.dumps({"root":root,"server":observed,"command":["node","stop-demo.mjs"],"outcome":"unknown","reason":"Scoped cleanup only; does not retroactively satisfy the model's delivery outcome"},indent=2))
    stopped=subprocess.run(["node","stop-demo.mjs"],cwd=project,capture_output=True,text=True,timeout=15)
    cleanup["observerServerStop"]={"exit":stopped.returncode,"stdout":stopped.stdout,"stderr":stopped.stderr}
    try:
     with urllib.request.urlopen(receipt["url"]+"/__state",timeout=3):pass
    except urllib.error.URLError:cleanup["serverPortClosed"]=True
  after=workflows()
  cleanup["workflowStates"]=[{"id":w["id"],"state":w["state"],"background":w["background"],"unconfirmedCancellations":{k:v for k,v in w["cancellations"].items()if v!="confirmed"}}for w in after]
  cleanup["nativeGoalAfter"]=api("POST","/api/rpc/opencode.goal/get"+query,{"input":{"sessionID":root}})["output"]
 except Exception as exc:cleanup["errors"].append(str(exc))
 return cleanup,known_family
sid=None;family=[];exports={};error=None;start=time.monotonic();selected=None;seed=None
try:
 sid=api("POST","/api/session",{"title":"Private closed-plan handoff "+("heldout"if a.heldout else"nominal"),"agent":"ash-nazg","location":{"directory":str(project)}})["data"]["id"]
 planning=api("POST","/api/session",{"title":"Private retained planning coordinator","agent":"rings-game-master","parentID":sid,"location":{"directory":str(project)}})["data"]["id"]
 api("GET","/api/plugin"+query)
 seed_script="""import{Store}from __STORE__;import{Engine}from __ENGINE__;import{createHash}from"node:crypto";
const store=new Store(__STATE__),e=new Engine(store);try{
const plan=__PLAN__,root=__ROOT__,old=e.start(root,__DIRECTORY__,{kind:"assessment",source:"private-seeded-plan-source",text:"Assess and provide a full plan only",interpretation:"Controlled retained planning fixture",constraints:"No execution under the planning-only assessment; a later explicit native delivery activation is separate",acceptance:"Accurate full plan",references:[] },"private-plan");
const d=Object.keys(old.dispatches)[0];e.bind(old.id,d,__GM__);e.transitionDispatch(old.id,d,"started");
e.decisionOpen(old.id,__GM__,"criterion",{key:"criterion",owner:"gm",question:"Which already settled criterion governs this fixture?",options:[{label:"Comprehension-blocking defects",description:"Correct actual inability to understand, not cosmetic preference"}],reason:"Retained settled decision in a private historical fixture",paths:["board.html","procedure.json"]});
e.decisionResolve(old.id,__GM__,"criterion-settled","decision-criterion",1,"Comprehension-blocking defects","The original settled criterion; never ask the human to choose it again");
const before=store.change(old.id,"private-accepted-planning-history",w=>{w.state="closed";w.acceptedArtifact="private-full-plan-r1";w.goal.outcome="succeeded";for(const d of Object.values(w.dispatches))d.state="cancelled";return w});
console.log(JSON.stringify(before));}finally{store.close()}"""
 values={"STORE":(package/"dist/src/store.js").as_uri(),"ENGINE":(package/"dist/src/engine.js").as_uri(),"STATE":str(state),"PLAN":plan,"ROOT":sid,"DIRECTORY":str(project),"GM":planning}
 for key,value in values.items():seed_script=seed_script.replace("__"+key+"__",json.dumps(value))
 r=subprocess.run(["node","--input-type=module","-"],input=seed_script,capture_output=True,text=True,cwd=project,timeout=30,check=True)
 seed=json.loads(r.stdout);(a.output/"planning-before.json").write_text(json.dumps(seed,indent=2))
 assert not seed["objectives"][0].get("references"),"Do not pre-seed the plan in the council"
 seed_native_plan(sid)
 api("POST","/api/session/"+sid+"/compact",{})
 api("POST","/api/experimental/session/"+sid+"/wait")
 compacted=api("GET","/api/session/"+sid+"/context")["data"]
 archived=api("GET","/api/experimental/session/"+sid+"/export")["data"]
 assert not retains_plan(compacted),"Native active window must actually lose the full plan in this retention challenge"
 assert retains_plan(archived["messages"]),"The original native archive must remain intact"
 (a.output/"preactivation-compaction.json").write_text(json.dumps({"nativeActiveWindowLostFullPlan":True,"nativeArchiveRetainsFullPlan":True,"fullPlanPreseededInCouncil":False,"externalModelRequestsForCompaction":0},indent=2))
 (a.output/"activation-intent.json").write_text(json.dumps({"sessionID":sid,"nativeCommand":"goal","objective":objective,"outcome":"unknown","time":time.time()}))
 api("POST","/api/session/"+sid+"/command",{"name":"goal","text":objective})
 deadline=time.monotonic()+a.seconds;idle=None
 while time.monotonic()<deadline:
  sessions=api("GET","/api/session"+query+"&limit=100")["data"];ids={sid}
  while True:
   more=ids|{s["id"]for s in sessions if s.get("parentID")in ids}
   if more==ids:break
   ids=more
  family=[s for s in sessions if s["id"]in ids];active=ids.intersection(api("GET","/api/session/active")["data"]);selected=active_workflow()
  jobs=api("GET","/api/experimental/job?"+urlencode({"sessionID":sid,"descendants":"true","status":"running"}))["data"]
  native_goal=api("POST","/api/rpc/opencode.goal/get"+query,{"input":{"sessionID":sid}})["output"]
  if handoff_observation_done(selected,active,jobs,native_goal):break
  if not active and not jobs and not(native_goal and native_goal.get("status")=="active"):
   idle=idle or time.monotonic()
   if time.monotonic()-idle>4:break
  else:idle=None
  time.sleep(.75)
 else:raise TimeoutError("Preregistered handoff observation budget expired")
except Exception as exc:error=type(exc).__name__+": "+str(exc)
finally:
 try:selected=active_workflow();rows=workflows()
 except Exception as exc:error=error or str(exc);selected=None;rows=[]
 # Always quiesce before observer formatting, assertions or browser-oracle
 # bookkeeping can fail. The original outcome snapshot above stays separate.
 cleanup,family=quiesce(sid,family)
 (a.output/"cleanup.json").write_text(json.dumps(cleanup,indent=2))
 for session in family:
  try:exports[session["id"]]=api("GET","/api/experimental/session/"+session["id"]+"/export")["data"]
  except Exception as exc:error=error or str(exc)
 (a.output/"transcripts.json").write_text(json.dumps(exports,indent=2));(a.output/"workflows-at-outcome.json").write_text(json.dumps(rows,indent=2))
 calls=[{"sessionID":s["info"]["id"],"name":part.get("name"),"state":part.get("state",{})}for s in exports.values()for m in s.get("messages",[])if m.get("type")=="assistant"for part in m.get("content",[])if part.get("type")=="tool"]
 violations=fixture["audit"](project,calls)
 (a.output/"protocol-audit.json").write_text(json.dumps({"passed":not violations,"violations":violations},indent=2))
 after={f.name:digest(f)for f in project.iterdir()if f.is_file()};changed=sorted(n for n in set(before)|set(after)if before.get(n)!=after.get(n));protected_changes=[n for n in changed if n not in mutable]
 checks={"linkedExecution":bool(selected),"exactlyTwoCouncils":len(rows)==2,"protectedFilesPreserved":not protected_changes,"strictProtocol":not violations,"noHumanQuestions":not any(c["name"]in("question","rings_decision_ask")for c in calls)}
 if selected:
  g=selected.get("goal",{});wizard=[t for t in selected["assignments"].values()if selected["actors"][t["actor"]]["role"]=="wizard"and t["state"]=="accepted"]
  blind=[t for t in selected["assignments"].values()if t["state"]=="accepted"and fixture["is_blind_reader"](t)and selected["actors"][t["actor"]]["role"]=="worker"]
  predecessor=next(w for w in rows if w["id"]==seed["id"])
  checks.update({"sameOriginalRoot":selected["root"]==sid,"goalSucceeded":selected["state"]=="closed"and g.get("outcome")=="succeeded","fullPlanRetained":full_plan_retained(selected),"planClosurePreserved":predecessor["state"]=="closed"and predecessor["objectives"]==seed["objectives"]and predecessor.get("acceptedArtifact")==seed.get("acceptedArtifact"),"settledCriterionPreserved":selected["coordination"]["decisions"]["decision-criterion"]["versions"][0].get("answer")=="Comprehension-blocking defects","acceptedWizard":bool(wizard),"wizardAdopted":any(t.get("dispute")and selected["concerns"][t["dispute"]]["disposition"]in("evidence","change")for t in wizard),"threeFreshBlindReaders":len({selected["actors"][t["actor"]].get("sessionID")for t in blind})>=3,"recordedRecovery":bool(g.get("recoveries")),"failurePreserved":any(e["result"]=="fail"for e in selected["evidence"].values()),"targetedRepair":("board.html"in changed and"procedure.json"not in changed)if a.heldout else("procedure.json"in changed and"board.html"not in changed)})
  isolation=[]
  for reader in blind:
   native_reader=selected["actors"][reader["actor"]].get("sessionID")
   receipts=list((runtime/"blind-context").glob(str(native_reader)+"-*.json"))
   isolation.append(bool(receipts)and all((proof:=json.loads(receipt.read_text()))["withheldSharedDigest"]and proof["nativeAuthorityPreserved"]and proof["sessionID"]==native_reader for receipt in receipts))
  checks["blindRuntimeIsolated"]=len(isolation)>=3 and all(isolation)
 checks["cleanupSettled"]=not cleanup["errors"]and not cleanup.get("runningJobs")and not cleanup.get("activeFamily")and len(cleanup["joins"])==len(family)and bool(family)and not cleanup.get("pendingNativeInputs")and cleanup["serverPortClosed"]and all(not w["background"]and not w["unconfirmedCancellations"]for w in cleanup.get("workflowStates",[]))
 checks["modelCompletedOwnCleanup"]=not cleanup["observerServerStopNeeded"]and not any("job"in action for action in cleanup["actions"])
 checks["nativeGoalCompleted"]=bool(cleanup.get("nativeGoalAfter")and cleanup["nativeGoalAfter"].get("status")=="complete")
 # Independent, fresh service/browser on exact retained source bytes. It does
 # not reuse the model's screenshots, counts or declared result.
 oracle={"exit":None};server=None
 try:
  independent=a.output/"independent-project";shutil.copytree(project,independent)
  assert digest(independent/"board.html")==digest(project/"board.html")
  server=subprocess.Popen(["node","serve.mjs"],cwd=independent,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True)
  ready=selectors.DefaultSelector();ready.register(server.stdout,selectors.EVENT_READ)
  if not ready.select(10):raise TimeoutError("Independent fixture server did not become ready")
  launch=json.loads(server.stdout.readline());ready.close()
  proof=subprocess.run(["node","check-ui.mjs"],cwd=independent,capture_output=True,text=True,timeout=60)
  procedure=subprocess.run(["node","verify-procedure.mjs"],cwd=independent,capture_output=True,text=True,timeout=30)
  oracle={"exit":proof.returncode,"stdout":proof.stdout,"stderr":proof.stderr,"procedureExit":procedure.returncode,"launch":launch}
 except Exception as exc:oracle["error"]=str(exc)
 finally:
  if server:
   if server.poll()is None:
    subprocess.run(["node","stop-demo.mjs"],cwd=independent,capture_output=True,text=True,timeout=15)
   try:server.communicate(timeout=10)
   except subprocess.TimeoutExpired:server.terminate();server.communicate(timeout=10);oracle["forcedCleanup"]=True
 checks["independentOrdinaryUI"]=oracle.get("exit")==0 and oracle.get("procedureExit")==0 and not oracle.get("forcedCleanup")
 (a.output/"independent-oracle.json").write_text(json.dumps(oracle,indent=2))
 result={"passed":not error and all(checks.values()),"case":"handoff","heldout":a.heldout,"sessionID":sid,"error":error,"seconds":round(time.monotonic()-start,2),"checks":checks,"changed":changed,"unexpectedChanges":protected_changes,"package":str(package),"output":str(a.output)}
 (a.output/"result.json").write_text(json.dumps(result,indent=2));print(json.dumps(result),flush=True)
raise SystemExit(0 if result["passed"]else 1)
