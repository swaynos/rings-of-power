"""Opt-in HTTP/RPC/real-TUI recovery test. Private service, local counter, no paid models."""
import base64
import fcntl
import http.server
import json
import os
from pathlib import Path
import pty
import re
import secrets
import select
import signal
import socket
import struct
import subprocess
import tempfile
import termios
import threading
import time
import urllib.error
import urllib.parse
import urllib.request

ROOT = Path(os.environ.get("RINGS_TEST_PACKAGE", Path(__file__).resolve().parent.parent)).resolve()
BIN = os.environ.get("OPENCODE_BIN", "opencode")
TEMP = Path(tempfile.gettempdir()) / "opencode"
BASE = Path(tempfile.mkdtemp(prefix="rings-recovery-", dir=TEMP if TEMP.is_dir() else None))
BASE.chmod(0o700)
requests = []
processes = []
checks = []
passed = False
info = {}


class Counter(http.server.BaseHTTPRequestHandler):
    def log_message(self, *_args):
        pass

    def do_POST(self):
        requests.append(self.path)
        self.send_response(500)
        self.end_headers()


counter = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Counter)
threading.Thread(target=counter.serve_forever, daemon=True).start()
for name in ["home", "config/opencode", "data", "state", "cache", "project", "probe"]:
    (BASE / name).mkdir(parents=True, exist_ok=True)
state = str(BASE / "council.sqlite")
probe = BASE / "probe"
(probe / "package.json").write_text(json.dumps({
    "name": "general-recovery-fixture", "type": "module",
    "exports": {".": "./index.mjs", "./tui": "./tui.mjs"},
}))
(probe / "index.mjs").write_text("""
import { Plugin } from "@opencode/plugin/effect";
import { Rpc } from "@opencode/plugin/rpc";
import { Effect } from "effect";
import { outcomeEditor } from OUTCOMES;
import { Store } from STORE;
import { Engine } from ENGINE;
const statePath = STATE;
const rpc = Rpc.define({id:"recovery-fixture",methods:{inspect:{
  input:{type:"object",properties:{},additionalProperties:false},
  output:{type:"object",properties:{text:{type:"string"}},required:["text"],additionalProperties:false}
}},events:{}});
export default Plugin.define({id:"general-recovery-fixture",effect:ctx=>Effect.gen(function*(){
  yield* ctx.session.hook("context",()=>Effect.die(new Error("FIXTURE_CONTEXT_FAILED")));
  yield* ctx.rpc.register(rpc,{inspect:()=>Effect.sync(()=>{
    const store=new Store(statePath);
    try{return {text:JSON.stringify(store.list().map(w=>({id:w.id,root:w.root,state:w.state,dispatches:w.dispatches,actors:w.actors,coordination:w.coordination})))}}finally{store.close()}
  })});
  yield* ctx.command.transform(native=>{
    const editor=outcomeEditor(ctx.session,native);
    editor.add({name:"probe-success",description:"General recovery receipt",execute:()=>Effect.succeed("RECOVERY_SUCCEEDED")});
    editor.add({name:"probe-refusal",description:"Expected refusal",execute:()=>Effect.fail(new Error("Stop owner=fixture-root first"))});
    editor.add({name:"probe-defect",description:"Unexpected defect",execute:()=>Effect.die(new Error("PRIVATE_FIXTURE_DETAIL"))});
    editor.add({name:"probe-seed-legacy",description:"Private upgrade fixture only",execute:({sessionID})=>Effect.sync(()=>{
      const store=new Store(statePath);
      try{
        const engine=new Engine(store);
        const w=engine.start(sessionID,ctx.location.directory,{source:"private-native-upgrade-fixture",text:"Retain the existing root",interpretation:"Test additive upgrade",constraints:"No model requests",acceptance:"Same root and actors"},"legacy-seed");
        engine.stop(w.id,"private-legacy-stop");
        store.change(w.id,"private-old-contract",s=>{delete s.coordination;return s});
        return "Private historical fixture seeded";
      }finally{store.close()}
    })});
    editor.add({name:"probe-seed",description:"Private test fixture only",execute:({sessionID})=>Effect.sync(()=>{
      const store=new Store(statePath);
      try{
        const engine=new Engine(store);
        const w=engine.start(sessionID,ctx.location.directory,{source:"test-only-seed",text:"Private fixture",interpretation:"Test",constraints:"No dispatch",acceptance:"No replay"},"start");
        engine.transitionDispatch(w.id,Object.keys(w.dispatches)[0],"uncertain","Fixture unknown native outcome; never replay");
        store.budget.block("minimum free disk reserve reached");
        return "Private fixture seeded";
      }finally{store.close()}
    })});
  });
})});
""".replace("OUTCOMES", json.dumps((ROOT / "dist/src/command-outcome.js").as_uri()))
    .replace("STORE", json.dumps((ROOT / "dist/src/store.js").as_uri()))
    .replace("ENGINE", json.dumps((ROOT / "dist/src/engine.js").as_uri()))
    .replace("STATE", json.dumps(state)))
(probe / "tui.mjs").write_text("""
import { Plugin } from "@opencode/plugin/tui";
import { setupCommandOutcomes } from VIEW;
export default Plugin.define({id:"general-recovery-fixture.tui",setup:ctx=>
  setupCommandOutcomes(ctx,["probe-success","probe-refusal","probe-defect"])});
""".replace("VIEW", json.dumps((ROOT / "dist/src/command-view.js").as_uri())))
password = secrets.token_urlsafe(24)
env = {k: v for k, v in os.environ.items() if k in ["PATH", "USER", "SHELL", "LANG", "TMPDIR"]}
env.update(HOME=str(BASE / "home"), OPENCODE_TEST_HOME=str(BASE / "home"),
           XDG_CONFIG_HOME=str(BASE / "config"), XDG_DATA_HOME=str(BASE / "data"),
           XDG_STATE_HOME=str(BASE / "state"), XDG_CACHE_HOME=str(BASE / "cache"),
           OPENCODE_CONFIG_DIR=str(BASE / "config/opencode"), TERM="xterm-256color", OPENCODE_PASSWORD=password)
roles = ["ash-nazg", "rings-game-master", "rings-owner", "rings-worker", "rings-nenya", "rings-vilya", "rings-narya", "rings-wizard"]
config = dict(plugins=[dict(package=str(ROOT), options=dict(statePath=state)), str(probe)],
              update="disable", websearch=False, snapshots=False, warming=False, model="counter/counter",
              policies=[dict(action="provider.use", resource="*", effect="deny"),
                        dict(action="provider.use", resource="counter", effect="allow")],
              providers=dict(counter=dict(package="@opencode/ai/providers/openai-compatible/responses",
                             settings=dict(baseURL=f"http://127.0.0.1:{counter.server_port}/v1", apiKey="fixture", transport="http"),
                             models={"counter": dict(capabilities=dict(tools=True))})),
              agents={role: dict(mode="primary" if role == "ash-nazg" else "subagent", model="counter/counter") for role in roles})
(BASE / "project/opencode.json").write_text(json.dumps(config))
(BASE / "config/opencode/cli.json").write_text(json.dumps(dict(plugins=[str(ROOT), str(probe)], highlights=False)))
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
url = f"http://127.0.0.1:{port}"
auth = "Basic " + base64.b64encode(("opencode:" + password).encode()).decode()


def api(method, path, data=None):
    if path.startswith("/api/rpc/"):
        path += "?location%5Bdirectory%5D=" + urllib.parse.quote(str(BASE / "project"), safe="")
    req = urllib.request.Request(url + path, method=method, headers={"Authorization": auth, "Content-Type": "application/json"},
                                 data=None if data is None else json.dumps(data).encode())
    try:
        response = urllib.request.urlopen(req, timeout=5)
    except urllib.error.HTTPError as error:
        response = error
    with response:
        raw = response.read()
        return response.status, json.loads(raw) if raw else None


def wait(check, seconds=20):
    deadline = time.monotonic() + seconds
    while time.monotonic() < deadline:
        try:
            value = check()
            if value:
                return value
        except (urllib.error.URLError, TimeoutError):
            pass
        time.sleep(.05)
    raise AssertionError("Timed out waiting for private fixture readiness")


def session(sid):
    return api("GET", "/api/session/" + sid)[1]["data"]


def command(sid, name):
    start = time.monotonic()
    result = api("POST", f"/api/session/{sid}/command", dict(name=name, text=""))
    assert time.monotonic() - start < 5, name
    return result


def receipt(sid, name):
    return session(sid)["metadata"]["commandOutcomes"][name]


def inspect():
    status, body = api("POST", "/api/rpc/recovery-fixture/inspect", {"input": {}})
    assert status == 200, body
    return json.loads(body["output"]["text"])


def screen(fd, seconds):
    end = time.monotonic() + seconds
    content = b""
    while time.monotonic() < end:
        if select.select([fd], [], [], .05)[0]:
            try:
                content += os.read(fd, 65536)
            except OSError:
                break
    return re.sub(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\))", "", content.decode(errors="replace"))


log = (BASE / "server.log").open("w")
try:
    server = subprocess.Popen([BIN, "serve", "--hostname", "127.0.0.1", "--port", str(port)],
                              cwd=BASE / "project", env=env, stdout=log, stderr=subprocess.STDOUT, start_new_session=True)
    processes.append(server)
    def ready():
        status, body = api("GET", "/api/info")
        return body if status == 200 else None
    info = wait(ready)
    if os.environ.get("OPENCODE_EXPECT_VERSION"):
        assert info["version"] == os.environ["OPENCODE_EXPECT_VERSION"], info["version"]
    status, created = api("POST", "/api/session", dict(title="RecoveryFixture", agent="ash-nazg",
              model=dict(providerID="counter", id="counter"), location=dict(directory=str(BASE / "project"))))
    assert status == 200, created
    sid = created["data"]["id"]
    # Exercise idle recovery, then establish a genuine context-preparation failure.
    assert command(sid, "probe-success")[0] == 204
    assert receipt(sid, "probe-success")["state"] == "succeeded"
    checks.append("idle recovery without inference")
    api("POST", f"/api/session/{sid}/prompt", {"text": "Fail before inference."})
    wait(lambda: session(sid).get("outcome") == "failed")
    assert command(sid, "probe-success")[0] == 204
    first = receipt(sid, "probe-success")
    assert first["state"] == "succeeded" and first["text"] == "RECOVERY_SUCCEEDED"
    assert receipt(sid, "probe-success") == first  # Inspect a lost response, never repeat it.
    status, body = command(sid, "probe-refusal")
    assert status == 500 and body["_tag"] == "CommandExecutionError" and "fixture-root" in body["message"], body
    status, body = command(sid, "probe-defect")
    assert status == 500 and body.get("ref") and "PRIVATE_FIXTURE_DETAIL" not in json.dumps(body), body
    assert receipt(sid, "probe-defect")["state"] == "unknown"
    checks.append("general failed-context HTTP receipts, typed refusals, safe defects, lost-response inspection")
    assert command(sid, "probe-seed")[0] == 204
    before = inspect()[0]
    fork_status, fork_body = api("POST", f"/api/session/{sid}/fork", {})
    assert fork_status == 200, fork_body
    fork = fork_body["data"]["id"]
    for owner in [sid, fork]:
        status, body = command(owner, "rings-resource-clear")
        assert status == 500 and body["_tag"] == "CommandExecutionError", body
        assert sid in body["message"] and before["id"] in body["message"], body
    assert command(sid, "rings-stop")[0] == 204
    stopped = inspect()[0]
    assert stopped["state"] == "stopped"
    assert command(sid, "rings-resource-clear")[0] == 204
    assert inspect()[0] == stopped, "Clear changed workflow or unknown dispatch"
    doctor = api("POST", "/api/rpc/rings-of-power/doctor", {"input": {"sessionID": sid}})
    assert doctor[0] == 200 and '"blocked":false' in doctor[1]["output"]["text"], doctor
    checks.append("Rings HTTP owner/fork refusal, Stop/clear without replay, independent Doctor RPC")
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 160, 0, 0))
    tui = subprocess.Popen([BIN, "--server", url, "--session", sid, str(BASE / "project")],
                           cwd=BASE / "project", env=env, stdin=slave, stdout=slave, stderr=slave, start_new_session=True)
    processes.append(tui)
    os.close(slave)
    transcript = screen(master, 5)
    assert tui.poll() is None and "RecoveryFixture" in transcript, "TUI did not mount"
    os.write(master, b"\x10")
    transcript += screen(master, .4)
    os.write(master, b"probe-success")
    transcript += screen(master, .4)
    start = time.monotonic()
    os.write(master, b"\r")
    visible = screen(master, 2)
    transcript += visible
    (BASE / "tui.txt").write_text(transcript)
    assert time.monotonic() - start < 5
    assert "RECOVERY_SUCCEEDED" in visible and "Receipt:" in visible, "Actual TUI did not render the command result"
    checks.append("actual TUI key interaction and directly visible result while workflow remains stopped")
    saved = receipt(sid, "probe-success")
    os.write(master, b"\x1b")
    screen(master, .3)
    os.write(master, b"\x10")
    screen(master, .3)
    os.write(master, b"Inspect command outcomes")
    screen(master, .3)
    os.write(master, b"\r")
    inspected = screen(master, 2)
    assert "Command outcomes" in inspected and "Receipt:" in inspected, "No-replay inspector did not render"
    assert receipt(sid, "probe-success") == saved
    checks.append("actual TUI independent receipt inspection without command replay")
    assert requests == [], requests
    assert inspect()[0] == stopped
    assert session(sid).get("tokens", {}).get("input", 0) == 0
    # Actual CLI/Bun upgrade path, separate from the SDK/Node receipt test.
    status, created = api("POST", "/api/session", dict(title="UpgradeFixture", agent="ash-nazg",
              model=dict(providerID="counter", id="counter"), location=dict(directory=str(BASE / "project"))))
    assert status == 200, created
    legacy_sid = created["data"]["id"]
    assert command(legacy_sid, "probe-seed-legacy")[0] == 204
    historical = next(w for w in inspect() if w["root"] == legacy_sid)
    assert "coordination" not in historical
    assert command(legacy_sid, "rings-stop")[0] == 204
    stopped_legacy = next(w for w in inspect() if w["root"] == legacy_sid)
    assert stopped_legacy["state"] == "stopped"
    assert command(legacy_sid, "rings-upgrade")[0] == 204
    upgraded = next(w for w in inspect() if w["root"] == legacy_sid)
    assert upgraded["coordination"]["version"] == 1, receipt(legacy_sid, "rings-upgrade")
    assert upgraded["actors"] == historical["actors"] and upgraded["id"] == historical["id"]
    assert upgraded["state"] == "stopped"
    assert command(legacy_sid, "rings-upgrade")[0] == 204
    assert next(w for w in inspect() if w["root"] == legacy_sid) == upgraded
    assert requests == [], requests
    checks.append("actual Bun stopped-root additive upgrade, same identities, idempotence and zero inference")
    passed = True
    print(json.dumps(dict(passed=True, version=info["version"], checks=checks, providerRequests=0, artifacts=str(BASE))))
finally:
    for process in reversed(processes):
        if process.poll() is None:
            os.killpg(process.pid, signal.SIGTERM)
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                os.killpg(process.pid, signal.SIGKILL)
                process.wait(timeout=5)
    counter.shutdown()
    log.close()
    # Account for this private fixture only. Never inspect production histories.
    inventory = dict(ringsDatabase=0, nativeDatabases=0, wal=0, sidecars=0, logs=0,
                     probeAndConfig=0, otherArtifacts=0)
    files = list(BASE.rglob("*"))
    assert len(files) <= 2000, "Private fixture inventory exceeded its explicit bound"
    for path in files:
        if path.is_symlink() or not path.is_file():
            continue
        if path.name.endswith("-wal"):
            kind = "wal"
        elif path.name.endswith(("-shm", "-journal")):
            kind = "sidecars"
        elif path.name == "council.sqlite":
            kind = "ringsDatabase"
        elif path.suffix in [".db", ".sqlite", ".sqlite3"]:
            kind = "nativeDatabases"
        elif path.suffix == ".log":
            kind = "logs"
        elif path.is_relative_to(probe) or path.suffix in [".json", ".jsonc"]:
            kind = "probeAndConfig"
        else:
            kind = "otherArtifacts"
        inventory[kind] += path.stat().st_size
    (BASE / "result.json").write_text(json.dumps(dict(passed=passed, version=info.get("version"),
        checks=checks, providerRequests=len(requests), privateFixtureBytes=inventory,
        inventoryScope="Private fixture only; not historical whole-system attribution or a retention audit",
        allPrivateProcessesStopped=all(p.poll() is not None for p in processes)), indent=2))
