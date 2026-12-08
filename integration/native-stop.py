"""Opt-in POSIX TUI validation. Uses only a local simulated model and isolated profiles."""
import argparse
import base64
import http.server
import json
import os
import pty
from pathlib import Path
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
import urllib.request
import fcntl
import sqlite3

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--modes", default="active-control,idle-escape-1,dialog,remapped,nested,council")
args = parser.parse_args()
ROOT = str(Path(os.environ.get("RINGS_TEST_PACKAGE", str(Path(__file__).resolve().parent.parent))).resolve())
if not (Path(ROOT) / "dist/src/plugin.js").is_file(): raise SystemExit("Missing built Rings test package")
temp_root = Path(tempfile.gettempdir()) / "opencode"
BASE = tempfile.mkdtemp(prefix="rings-delegated-stop-", dir=temp_root if temp_root.is_dir() else None)
stopping = threading.Event()
requests = []
request_lock = threading.Lock()
processes = []
results = []


def stream(index, calls=None, text="Coordinator finished."):
    items = []
    for slot, call in enumerate(calls or []):
        items.append(dict(id=f"fc_{index}_{slot}", type="function_call",
                          call_id=f"call_{index}_{slot}", name=call["name"],
                          arguments=json.dumps(call["arguments"]), status="completed"))
    if not items:
        items.append(dict(id=f"msg_{index}", type="message", role="assistant", status="completed",
                          content=[dict(type="output_text", text=text, annotations=[])]))
    response = dict(id=f"resp_{index}", object="response", created_at=1, model="counter",
                    status="completed", output=items, error=None, incomplete_details=None,
                    usage=dict(input_tokens=100, output_tokens=20, total_tokens=120,
                               input_tokens_details=dict(cached_tokens=0),
                               output_tokens_details=dict(reasoning_tokens=0)))
    events = [dict(type="response.created", response=dict(response, status="in_progress", output=[]))]
    for slot, item in enumerate(items):
        events.append(dict(type="response.output_item.added", output_index=slot,
                           item=dict(item, **({"arguments": ""} if item["type"] == "function_call" else {"content": []}))))
        if item["type"] == "function_call":
            events.extend([
                dict(type="response.function_call_arguments.delta", item_id=item["id"], output_index=slot, delta=item["arguments"]),
                dict(type="response.function_call_arguments.done", item_id=item["id"], output_index=slot, arguments=item["arguments"]),
            ])
        else:
            events.extend([
                dict(type="response.content_part.added", item_id=item["id"], output_index=slot, content_index=0, part=dict(type="output_text", text="", annotations=[])),
                dict(type="response.output_text.delta", item_id=item["id"], output_index=slot, content_index=0, delta=text),
                dict(type="response.output_text.done", item_id=item["id"], output_index=slot, content_index=0, text=text),
            ])
        events.append(dict(type="response.output_item.done", output_index=slot, item=item))
    events.append(dict(type="response.completed", response=response))
    return "".join(f"event: {e['type']}\ndata: {json.dumps(dict(e, sequence_number=i))}\n\n" for i, e in enumerate(events)).encode()


class Provider(http.server.BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers.get("content-length", "0"))))
        raw = json.dumps(body)
        system = body.get("instructions", "") + json.dumps([x for x in body.get("input", []) if x.get("role") in ["system", "developer"]])
        role = body.get("model")
        worker = role == "rings-worker"
        reviewer = role in ["rings-nenya", "rings-vilya", "rings-narya"]
        owner = role == "rings-owner"
        coordinator = role == "counter"
        gm = role == "rings-game-master"
        tool_outputs = [x for x in body.get("input", []) if x.get("type") == "function_call_output"]
        with request_lock:
            entry = dict(index=len(requests) + 1, worker=worker or reviewer, closed=False,
                         background="background-result" in raw, toolOutputs=len(tool_outputs), model=role)
            requests.append(entry)
        if worker or reviewer or (owner and tool_outputs) or (coordinator and "ACTIVE_CONTROL" in raw and tool_outputs):
            self.send_response(200)
            self.send_header("Content-Type", "text/event-stream")
            self.end_headers()
            while not stopping.wait(.1):
                try:
                    self.wfile.write(b": keepalive\n\n")
                    self.wfile.flush()
                except (BrokenPipeError, ConnectionResetError):
                    entry["closed"] = True
                    return
            return
        calls = None
        if coordinator and not tool_outputs:
            calls = [dict(name="rings_start", arguments=dict(interpretation="Read-only terminal cancellation test", constraints="Do not edit", acceptance="Cancellation stops all actors"))]
        elif gm and not tool_outputs:
            calls = [dict(name="rings_plan", arguments=dict(milestone="plan", artifact="terminal-test-plan", question="Inspect this read-only cancellation test"))]
        elif gm and len(tool_outputs) == 1 or owner and not tool_outputs:
            calls = [dict(name="rings_assign", arguments=dict(role="owner" if gm and "NESTED_TEST" in raw else "worker", objective="Read-only long investigation", boundaries="No edits", acceptance="Report evidence", dependencies=[], writes=[]))]
        out = stream(entry["index"], calls)
        self.send_response(200)
        self.send_header("Content-Type", "text/event-stream")
        self.send_header("Content-Length", str(len(out)))
        self.end_headers()
        self.wfile.write(out)


def wait(check, seconds=20, label="condition"):
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        try:
            result = check()
        except (urllib.error.URLError, TimeoutError):
            result = False
        if result:
            return result
        time.sleep(.1)
    raise AssertionError("Timed out: " + label)


def api(method, path, data=None):
    headers = {"Content-Type": "application/json",
               "Authorization": "Basic " + base64.b64encode(("opencode:" + password).encode()).decode()}
    req = urllib.request.Request(url + path, method=method, headers=headers,
                                 data=None if data is None else json.dumps(data).encode())
    with urllib.request.urlopen(req, timeout=3) as response:
        content = response.read()
        return json.loads(content) if content else None


def active():
    return api("GET", "/api/session/active")["data"]


def session(i):
    return api("GET", "/api/session/" + i)["data"]


def jobs(owner):
    return api("GET", "/api/experimental/job?sessionID=" + owner + "&descendants=true")["data"]


def drain(fd, seconds):
    end = time.monotonic() + seconds
    content = b""
    while time.monotonic() < end:
        if select.select([fd], [], [], .05)[0]:
            try:
                content += os.read(fd, 65536)
            except OSError:
                break
    return content


def clean_text(content):
    return re.sub(r"\x1b(?:\[[0-?]*[ -/]*[@-~]|\][^\x07]*(?:\x07|\x1b\\))", "", content.decode(errors="replace"))


def open_tui(owner, title):
    master, slave = pty.openpty()
    fcntl.ioctl(slave, termios.TIOCSWINSZ, struct.pack("HHHH", 40, 160, 0, 0))
    proc = subprocess.Popen(["opencode", "--server", url, "--session", owner, BASE + "/project"],
                            stdin=slave, stdout=slave, stderr=slave, env=env,
                            cwd=BASE + "/project", start_new_session=True)
    processes.append(proc)
    os.close(slave)
    screen = drain(master, 5)
    assert proc.poll() is None, "TUI exited"
    assert title in clean_text(screen), "TUI did not show the expected session"
    return proc, master, screen


def stop_process(proc):
    if proc.poll() is None:
        os.killpg(proc.pid, signal.SIGTERM)
        try:
            proc.wait(timeout=3)
        except subprocess.TimeoutExpired:
            os.killpg(proc.pid, signal.SIGKILL)
            proc.wait(timeout=3)


def workflow_stop(owner):
    with sqlite3.connect(BASE + "/council.sqlite") as db:
        values = [json.loads(row[0]) for row in db.execute("SELECT body FROM workflows")]
    current = next((w for w in values if w["root"] == owner), None)
    return {"stopped": current["state"] == "stopped"} if current else None


def snapshot(owner, worker):
    running = active()
    return dict(ownerActive=owner in running, workerActive=worker in running,
                ownerOutcome=session(owner).get("outcome"),
                workerOutcome=session(worker).get("outcome"),
                stopped=workflow_stop(owner),
                jobs=jobs(owner), requestCount=len(requests),
                workerRequestsOpen=sum(r["worker"] and not r["closed"] for r in requests))


provider = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Provider)
provider.daemon_threads = True
threading.Thread(target=provider.serve_forever, daemon=True).start()
probe = socket.socket()
probe.bind(("127.0.0.1", 0))
port = probe.getsockname()[1]
probe.close()
url = f"http://127.0.0.1:{port}"
password = secrets.token_urlsafe(24)
for name in ["home", "config/opencode", "data", "state", "cache", "project"]:
    os.makedirs(BASE + "/" + name)
env = {k: v for k, v in os.environ.items() if k in ["PATH", "USER", "SHELL", "LANG", "TMPDIR"]}
env.update(HOME=BASE + "/home", OPENCODE_TEST_HOME=BASE + "/home",
           XDG_CONFIG_HOME=BASE + "/config", XDG_DATA_HOME=BASE + "/data",
           XDG_STATE_HOME=BASE + "/state", XDG_CACHE_HOME=BASE + "/cache",
           OPENCODE_CONFIG_DIR=BASE + "/config/opencode", TERM="xterm-256color",
           OPENCODE_PASSWORD=password)
config = dict(plugins=[ROOT], update="disable", websearch=False, snapshots=False, warming=False,
              model="counter/counter", experimental=dict(subagent_depth=2),
              policies=[dict(action="provider.use", resource="*", effect="deny"),
                        dict(action="provider.use", resource="counter", effect="allow")],
              providers=dict(counter=dict(package="@opencode/ai/providers/openai-compatible/responses",
                             settings=dict(baseURL=f"http://127.0.0.1:{provider.server_port}/v1",
                                           apiKey="local-counter", transport="http"),
                             models={name: dict(capabilities=dict(tools=True))
                                     for name in ["counter", "rings-worker", "rings-owner", "rings-nenya"]})),
              agents={"ash-nazg": dict(mode="primary", permissions=[dict(action="subagent", resource="*", effect="allow")]),
                      "build": dict(permissions=[dict(action="subagent", resource="*", effect="allow")]),
                      "rings-worker": dict(mode="subagent"), "rings-owner": dict(mode="subagent"),
                      "rings-nenya": dict(mode="subagent")})
for role in ["rings-worker", "rings-owner", "rings-nenya"]:
    config["agents"][role]["model"] = "counter/" + role
roles = ["rings-game-master", "rings-owner", "rings-worker", "rings-nenya", "rings-vilya", "rings-narya", "rings-wizard"]
config["plugins"] = [dict(package=ROOT, options=dict(statePath=BASE + "/council.sqlite"))]
config["experimental"]["subagent_depth"] = 3
for role in roles:
    config["providers"]["counter"]["models"][role] = dict(capabilities=dict(tools=True))
    config["agents"][role] = dict(mode="subagent", model="counter/" + role)
with open(BASE + "/project/opencode.json", "w") as f:
    json.dump(config, f)
# No highlights or optional tips can intercept Escape in this isolated profile.
with open(BASE + "/config/opencode/cli.json", "w") as f:
    json.dump({"plugins": [ROOT], "highlights": False}, f)
log = open(BASE + "/server.log", "w", opener=lambda path, flags: os.open(path, flags, 0o600))
server = subprocess.Popen(["opencode", "serve", "--hostname", "127.0.0.1", "--port", str(port)],
                          env=env, cwd=BASE + "/project", stdout=log,
                          stderr=subprocess.STDOUT, start_new_session=True)
processes.append(server)
try:
    info = wait(lambda: api("GET", "/api/info"), label="server readiness")
    plugins = wait(lambda: any(p["id"] == "rings-of-power" and p["state"]["status"] == "active"
                              for p in api("GET", "/api/plugin")["data"]), label="Rings activation")
    print("VERSION", info["version"], flush=True)
    for mode in args.modes.split(","):
        title = {"active-control": "Active", "idle-escape-1": "Idle1", "idle-escape-2": "Idle2",
                 "dialog": "Dialog", "remapped": "Remapped",
                 "nested": "Nested", "council": "Council"}[mode]
        # Each TUI gets a fresh native key configuration. No global user settings change.
        with open(BASE + "/config/opencode/cli.json", "w") as f:
            json.dump({"plugins": [ROOT], "highlights": False, "keybinds": {"session.interrupt": "ctrl+g"} if mode == "remapped" else {}}, f)
        owner = api("POST", "/api/session", dict(title=title, agent="ash-nazg",
                    model=dict(providerID="counter", id="counter"), location=dict(directory=BASE + "/project")))["data"]["id"]
        api("POST", f"/api/session/{owner}/prompt", dict(text="DELEGATE_TEST " + (
            "ACTIVE_CONTROL" if mode == "active-control" else "NESTED_TEST" if mode == "nested" else mode)))
        def leaf_worker():
            values = api("GET", "/api/session")["data"]
            return next((s["id"] for s in values if s.get("agent") == "rings-worker" and s["id"] in active() and s.get("metadata", {}).get("rings", {}).get("root") == owner), None)
        worker = wait(leaf_worker, label="active leaf worker")
        wait(lambda: (owner in active()) == (mode == "active-control"), label="coordinator active/idle")
        if mode != "active-control":
            wait(lambda: session(owner).get("outcome") == "succeeded", label="coordinator completed turn")
        nested = []
        unrelated = None
        if mode == "nested":
            def descendants():
                sessions = api("GET", "/api/session")["data"]
                child = next((s for s in sessions if s.get("agent") == "rings-owner" and s.get("metadata", {}).get("rings", {}).get("root") == owner), None)
                review = next((s for s in sessions if s.get("agent") == "rings-nenya" and s.get("metadata", {}).get("rings", {}).get("root") == owner), None)
                return [child["id"], review["id"]] if child and review and child["id"] in active() and review["id"] in active() else None
            nested = wait(descendants, label="native grandchild and existing Rings reviewer")
            unrelated = api("POST", "/api/session", dict(title="Unrelated", agent="ash-nazg",
                model=dict(providerID="counter", id="counter"), location=dict(directory=BASE + "/project")))["data"]["id"]
            api("POST", f"/api/session/{unrelated}/prompt", dict(text="DELEGATE_TEST unrelated"))
            unrelated_job = wait(lambda: next((j for j in jobs(unrelated) if j["status"] == "running"), None), label="unrelated native worker")
            wait(lambda: any(s.get("agent") == "rings-worker" and s.get("metadata", {}).get("rings", {}).get("root") == unrelated and s["id"] in active() for s in api("GET", "/api/session")["data"]) and unrelated not in active(), label="unrelated workflow")
            unrelated_job = next(j for j in jobs(unrelated) if j["agent"] == "Nine - worker")
        before = snapshot(owner, worker)
        print("BEFORE", mode, json.dumps(before), flush=True)
        tui, fd, transcript = open_tui(owner, title)
        if mode == "council":
            os.write(fd, b"\x10")
            transcript += drain(fd, .5)
            os.write(fd, b"Inspect Rings council")
            transcript += drain(fd, .5)
            os.write(fd, b"\r")
            selection = drain(fd, 1)
            transcript += selection
            Path(BASE + "/council-selection.txt").write_text(clean_text(transcript))
            print("COUNCIL_SELECTION", "selector rendered", flush=True)
            assert "Show outcomes, reviews, concerns" in clean_text(selection), "Council selector did not open"
            os.write(fd, b"\r")
            report = drain(fd, 1)
            transcript += report
            Path(BASE + "/council-report.txt").write_text(clean_text(transcript))
            print("COUNCIL_REPORT", "server-derived report rendered; zero model calls", flush=True)
            assert "Rings Council: active" in clean_text(report), "Server-derived council report did not render"
            assert len(requests) == before["requestCount"], "Council view invoked a model"
            api("POST", f"/api/session/{owner}/command", dict(name="rings-stop", text=""))
        elif mode == "dialog":
            os.write(fd, b"\x10")
            palette = drain(fd, .5)
            transcript += palette
            assert "Search commands" in clean_text(palette), "Native palette did not open"
            os.write(fd, b"\x1b")
            transcript += drain(fd, .5)
            assert worker in active(), "Dismissing a dialog cancelled the worker"
            assert not workflow_stop(owner)["stopped"], "Dialog dismissal stopped workflow"
            print("DIALOG", "Escape dismissed the palette without cancellation", flush=True)
            for press in range(2):
                os.write(fd, b"\x1b")
                transcript += drain(fd, .4)
                if press == 0:
                    assert worker in active(), "Dialog Escape armed workflow cancellation"
        else:
            for press in range(2):
                os.write(fd, b"\x07" if mode == "remapped" else b"\x1b")
                transcript += drain(fd, .4)
                if press == 0 and mode != "active-control":
                    assert worker in active(), "One Stop press cancelled without confirmation"
        # Drain while observing so the PTY cannot block interface processing.
        transcript += drain(fd, 10)
        first = snapshot(owner, worker)
        print("AFTER10", mode, json.dumps(first), flush=True)
        transcript += drain(fd, 10)
        final = snapshot(owner, worker)
        print("AFTER20", mode, json.dumps(final), flush=True)
        expected_stopped = True
        if expected_stopped:
            assert not final["ownerActive"] and not final["workerActive"], "Native Stop left workflow active"
            assert final["stopped"] == {"stopped": True}, "Workflow stop state missing"
            assert final["requestCount"] == before["requestCount"], "A completion notice made another model request"
            assert final["jobs"] == [], "Native subagent job remains"
        if nested:
            if expected_stopped:
                assert all(i not in active() and session(i).get("outcome") == "interrupted" for i in nested), "Nested worker or reviewer remains"
            else:
                assert all(i in active() for i in nested), "Unexpectedly stopped nested work"
            assert unrelated_job["childSessionID"] in active(), "Unrelated workflow was cancelled"
            print("NESTED", "target stopped" if expected_stopped else "still running", "; unrelated native worker still active", flush=True)
        results.append(dict(mode=mode, owner=owner, worker=worker, after10=first, after20=final))
        with open(BASE + "/" + mode + ".txt", "w") as f:
            f.write(clean_text(transcript))
        # Cleanup is scoped only to this test workflow; never use /rings-stop.
        for i in [owner, worker, *nested] + ([unrelated, unrelated_job["childSessionID"]] if unrelated else []):
            if i in active():
                api("POST", f"/api/session/{i}/interrupt")
        wait(lambda: owner not in active() and worker not in active(), label="test-session cleanup")
        if unrelated:
            wait(lambda: unrelated not in active() and unrelated_job["childSessionID"] not in active(), label="unrelated test cleanup")
        stop_process(tui)
        os.close(fd)
        print("CLEANUP", mode, "both sessions inactive", flush=True)
    with open(BASE + "/results.json", "w") as f:
        json.dump(dict(version=info["version"], schema=1, passed=True,
                       results=results, requests=requests), f, indent=2)
    print("PASS", len(results), "terminal cases", flush=True)
finally:
    stopping.set()
    for proc in reversed(processes):
        stop_process(proc)
    provider.shutdown()
    log.close()
    print("ARTIFACTS", BASE, flush=True)
