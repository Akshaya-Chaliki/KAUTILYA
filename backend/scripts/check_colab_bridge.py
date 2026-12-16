"""Loopback browser smoke test using a simulated model and an isolated, synthetic session."""
import os
import socket
import sys
import tempfile
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from types import SimpleNamespace as N
from unittest.mock import patch

import uvicorn
from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))


def main():
    with tempfile.TemporaryDirectory() as tmp:
        os.environ.update(KAUTILYA_AUTH_DIR=tmp, KAUTILYA_DEMO_GMAIL="0",
                          KAUTILYA_STATE_DB=str(Path(tmp)/"state.db"))
        from kautilya.api.main import app
        from kautilya.copilot import colab

        with socket.socket() as sock:
            sock.bind(("127.0.0.1", 0))
            port = sock.getsockname()[1]
            server = uvicorn.Server(uvicorn.Config(app, log_level="error", lifespan="off"))
            thread = threading.Thread(target=server.run, kwargs={"sockets":[sock]}, daemon=True)
            thread.start()
            try:
                for _ in range(100):
                    if server.started:
                        break
                    time.sleep(.05)
                assert server.started
                with sync_playwright() as pw:
                    browser = pw.chromium.launch()
                    page = browser.new_page()
                    page.context.grant_permissions(["local-network-access"], origin="https://notebook.test")
                    page.route("https://notebook.test/**", lambda route: route.fulfill(
                        status=200, content_type="text/html", body="<p>Notebook simulation</p>"))
                    page.goto("https://notebook.test/")
                    key = colab.pair("synthetic", "demo")
                    def evaluate(script, timeout_sec=None):
                        return page.evaluate(script.replace("127.0.0.1:8000", f"127.0.0.1:{port}"))

                    def run_question():
                        for _ in range(100):
                            if colab.state("synthetic","demo",key)["state"] == "connected":
                                break
                            time.sleep(.1)
                        result = colab.request("synthetic","demo",key,"Fictional test")
                        colab.state("synthetic","demo",key,disconnect=True)
                        return result

                    answer = N(text="Simulated response.", finish_reason="stop", token_ids=[1,2])
                    engine = N(llm_engine=N(model_config=N(model=colab.MODEL)),
                               generate=lambda *a,**kw: [N(outputs=[answer])])
                    tokenizer = N(apply_chat_template=lambda *a, **kw: "Fictional test")
                    cell = Path(colab.__file__).with_name("colab_cell.txt").read_text()
                    modules = {"google.colab":N(output=N(eval_js=evaluate)), "vllm":N(SamplingParams=N)}
                    with ThreadPoolExecutor(max_workers=1) as pool:
                        future = pool.submit(run_question)
                        with patch.dict(sys.modules, modules), patch("getpass.getpass",return_value=key), \
                                patch("subprocess.check_output",return_value="mock GPU"):
                            exec(cell, {"engine":engine,"tokenizer":tokenizer})
                        result = future.result()
                        assert result and result.text == answer.text
                    browser.close()
                    print("Browser exchange passed with a simulated notebook and model.")
            finally:
                server.should_exit = True
                thread.join(5)


if __name__ == "__main__":
    main()
