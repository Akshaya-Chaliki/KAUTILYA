from concurrent.futures import ThreadPoolExecutor
from time import sleep

from fastapi.testclient import TestClient

from kautilya.api.main import app
from kautilya.copilot import brief, colab
from kautilya.llm.base import NotConfigured
from tests.auth_helpers import create_and_login_client


REVIEW = ("[E1] Reported loss was INR 3100000.\n[E2] Estimated recovery is INR 1300000.\n"
          "[E2] Check the bank acknowledgment before reporting recovery.")


def test_worker_failure():
    import sys
    from pathlib import Path
    from types import SimpleNamespace as N
    from unittest.mock import Mock, patch
    folder = Path(colab.__file__).parent
    cell = (folder/"relay_cell.txt").read_text()
    import httpx
    for failure in ("start", "idle", "ask"):
        channel = Mock()
        channel.events.return_value = [dict(kind="open"), dict(kind="ask", prompt="demo", job="job")]
        outputs = [] if failure == "start" else [[N(outputs=[N(token_ids=[1])])]]
        core = N(resources=N(engine_dead=failure == "idle"))
        engine = N(llm_engine=N(model_config=N(model=colab.MODEL), engine_core=core),
                   generate=Mock(side_effect=outputs + [RuntimeError("worker died")]))
        with patch.dict(sys.modules, {"vllm":N(SamplingParams=N)}), patch("getpass.getpass", return_value="test") as key, patch("subprocess.check_output", return_value="A100"):
            try:
                exec(cell, dict(engine=engine, tokenizer=N(apply_chat_template=Mock(return_value="test")),
                                DemoChannel=lambda *a:channel, httpx=httpx))
            except RuntimeError as exc:
                assert str(exc) == "worker died"
            if failure == "start":
                key.assert_not_called()
            else:
                channel.send.assert_called_with(kind="engine_error")


def test_auto_notebook(monkeypatch):
    import sys, httpx, json
    from collections import defaultdict
    from contextlib import contextmanager
    from queue import Queue
    from types import SimpleNamespace as N
    from unittest.mock import patch
    channels = defaultdict(Queue)
    frames = []

    @contextmanager
    def stream(method, url, **kwargs):
        queue = channels[url.removesuffix("/json")]
        def lines():
            yield '{"event":"open"}'
            while (line := queue.get(timeout=8)) is not None:
                yield line
        yield N(raise_for_status=lambda: None, iter_lines=lines)

    def post(url, content, headers, **kwargs):
        assert headers["X-Cache"] == "no" and len(content) <= 4000
        frames.append(content)
        for token in ("invalid", content.decode()):
            channels[url].put(json.dumps(dict(event="message", message=token)))
        return N(raise_for_status=lambda: None)

    officer = create_and_login_client(role="investigator")
    case = officer.post("/cases/demo/load").json()["case_id"]
    base = f"/cases/{case}/copilot/"
    monkeypatch.setattr(httpx, "stream", stream)
    monkeypatch.setattr(httpx, "post", post)
    pair = officer.post(base+"colab/relay").json()
    key = pair["key"]
    headers = {"X-Colab-Key":key}
    answer = N(text=REVIEW, finish_reason="stop", token_ids=[1])
    engine = N(llm_engine=N(model_config=N(model=colab.MODEL)),
               generate=lambda *a, **kw: [N(outputs=[answer])])
    scope = dict(engine=engine, tokenizer=N(apply_chat_template=lambda *a, **kw:"test"))
    monkeypatch.setattr(brief, "generate", lambda *_: "Local review.")
    monkeypatch.setattr(colab, "WAIT", 2)
    with patch.dict(sys.modules, {"vllm": N(SamplingParams=N)}), patch("getpass.getpass", return_value=key), patch("subprocess.check_output",return_value="A100"), ThreadPoolExecutor(1) as pool:
        worker = pool.submit(exec, pair["cell"], scope)
        try:
            for _ in range(50):
                if officer.post(base+"colab/status",headers=headers).json()["state"] == "connected":
                    break
                sleep(.03)
            assert colab.exchange(colab.Exchange(key=key)) == {"closed": True}
            body = dict(task="ask", question="What loss was reported?", colab_key=key)
            for _ in range(2):
                assert officer.post(base+"brief",json=body).json()["mode"] == "colab"
            assert all(key.encode() not in f and b"loss" not in f for f in frames)
            def crash(*args, **kwargs):
                raise RuntimeError("worker stopped")
            engine.generate = crash
            assert officer.post(base+"brief",json=body).json()["mode"] == "qwen"
            assert officer.post(base+"colab/status", headers=headers).json()["reason"] == "engine"
            assert isinstance(worker.exception(timeout=3), RuntimeError)
            engine.generate = lambda *args, **kwargs: [N(outputs=[answer])]
            pair = officer.post(base+"colab/relay").json()
            headers = {"X-Colab-Key":pair["key"]}
            with patch("getpass.getpass", return_value=pair["key"]):
                worker = pool.submit(exec, pair["cell"], scope)
                for _ in range(50):
                    if officer.post(base+"colab/status",headers=headers).json()["state"] == "connected":
                        break
                    sleep(.03)
                assert officer.post(base+"brief",json=body).json()["mode"] == "qwen"
                body["colab_key"] = pair["key"]
                assert officer.post(base+"brief",json=body).json()["mode"] == "colab"
        finally:
            officer.post(base+"colab/disconnect",headers=headers)
            for queue in list(channels.values()):
                queue.put(None)


def test_demo_round_trip(monkeypatch):
    import json
    officer = create_and_login_client(role="investigator")
    viewer = create_and_login_client(role="viewer")
    case = officer.post("/cases/demo/load").json()["case_id"]
    base = f"/cases/{case}/copilot/"
    assert viewer.post(base+"colab/pair").status_code == 403
    question = {"question": "How much is potentially recoverable?"}
    assert viewer.post(base+"manual", json=question).status_code == 403
    cell = officer.post(base+"manual", json=question).json()["cell"]
    compile(cell, "manual", "exec")
    import sys
    from types import SimpleNamespace as N
    from unittest.mock import patch
    output = []
    answer = N(text="Potential recovery is INR 1300000.", finish_reason="stop")
    with patch.dict(sys.modules, {"vllm": N(SamplingParams=N)}):
        exec(cell, {"print":output.append, "tokenizer":N(apply_chat_template=lambda *a,**kw:"test"),
                    "engine":N(generate=lambda *a,**kw:[N(outputs=[answer])])})
    question["reply"] = output[0]
    assert officer.post(base+"manual", json=question).json()["sources"]
    assert officer.post(base+"manual", json={**question,"question":"Other?"}).status_code == 409
    question["reply"] = question["reply"].replace("1300000","987654321")
    assert officer.post(base+"manual", json=question).status_code == 422
    pair = officer.post(base+"colab/pair").json()
    compile(pair["cell"], "colab", "exec")
    key = pair["key"]
    browser = TestClient(app)

    def send(**values):
        r = browser.post("/copilot/colab/exchange", content=json.dumps({"key":key, "gpu":"test GPU", **values}),
                         headers={"Content-Type":"text/plain","Origin":"https://example.invalid"})
        assert r.status_code == 200 and r.headers["access-control-allow-origin"] == "*"
        return r.json()

    assert send(key="x"*43) == {"closed":True}
    assert send() == {}
    headers = {"X-Colab-Key":key}
    assert officer.post(base+"colab/status", headers=headers).json()["state"] == "connected"
    monkeypatch.setattr(brief, "generate", lambda *_: "Local review.")
    monkeypatch.setattr(colab, "WAIT", 6)
    body = {"task":"ask","question":"What loss was reported?", "colab_key":key}
    with ThreadPoolExecutor(max_workers=1) as pool:
        for text, mode in [(REVIEW, "colab"), (REVIEW.replace("3100000", "99999999"), "qwen")]:
            future = pool.submit(officer.post, base+"brief", json=body)
            for _ in range(80):
                job = send()
                if job:
                    break
                sleep(.05)
            assert body["question"] in job["prompt"] and key not in job["prompt"]
            assert send() == {}
            send(job="stale", text="Discard me")
            send(job=job["job"], text=text, tokens=30, seconds=1.5)
            if mode == "qwen":
                for _ in range(80):
                    retry = send()
                    if retry:
                        break
                    sleep(.05)
                assert "Retry" in retry["prompt"]
                send(job=retry["job"], text=text)
            result = future.result().json()
            assert result["mode"] == mode
            if mode == "colab":
                assert result["text"] == text and result["performance"]["tps"] == 20
            else:
                assert result["text"] == "Local review." and result["remote_fallback"]
    officer.post(base+"colab/disconnect", headers=headers)
    assert send() == {"closed":True}
    assert officer.post(base+"brief", json=body).json()["mode"] == "qwen"

    def unavailable(*args):
        raise NotConfigured()
    monkeypatch.setattr(brief, "generate", unavailable)
    assert officer.post(base+"brief", json=body).json()["mode"] == "template"


def test_session_isolation_timeout_and_expiry(monkeypatch):
    key = colab.pair("officer", "demo")
    poll = colab.Exchange(key=key)
    colab.exchange(poll)
    assert colab.state("other", "demo", key)["state"] == "closed"
    assert colab.request("officer", "other", key, "private") is None
    monkeypatch.setattr(colab, "WAIT", .01)
    assert colab.request("officer", "demo", key, "timeout") is None
    assert colab.exchange(poll) == {}
    now = colab.monotonic()
    monkeypatch.setattr(colab, "monotonic", lambda: now + 901)
    assert colab.exchange(poll) == {"closed":True}

