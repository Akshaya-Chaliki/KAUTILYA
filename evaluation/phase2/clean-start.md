# Phase 2 setup verification

Tested 19 December 2026 on Windows 11 with Python 3.13.14 and Node.js 24.13.0. The working tree included changes after base revision b2b2b1c. A separate temporary directory contained the application sources, bundled models, synthetic fixtures and build configuration. It had its own virtual environment, frontend dependencies and authentication storage. Package downloads used the host network and package caches.

| Step | Observed result |
|---|---|
| `python scripts/setup.py` | Installed Python requirements, passed pip check and API import, ran npm ci and built the Vite application in 24.95 seconds for the Vite build stage alone |
| `.venv/Scripts/python.exe backend/scripts/run_checks.py backend/tests/test_investigation_flow.py --junitxml=flow-results.xml -q` | [One passed](e2e.xml), one warning. Synthetic upload, independent review, PDF, access and audit assertions passed. The exported XML omits the machine name. |
| `.venv/Scripts/python.exe backend/scripts/run_offline.py` | Server started on loopback port 8050. GET / returned HTTP 200 with the React root and GET /api/health returned offline=true. Test server stopped. |

An initial download of the older XGBoost dependency was interrupted. The completed run used the documented model dependencies, XGBoost 3.4.1 and scikit-learn 1.8.0.

## Combined launch and browser check

On 19 December 2026 a second, fresh project copy was prepared on the same laptop without an existing virtual environment, frontend dependencies, built assets, credentials or project environment file. The test used separate authentication, state, freeze and certificate directories, with package caches available.

```powershell
python scripts/setup.py --start
```

The command installed dependencies, passed pip check, imported the API, completed npm ci and the Vite build, and started the offline server at `http://127.0.0.1:8050/`. The Vite build stage took 15.95 seconds. The server stayed active until stopped after verification.

The [Chrome test](../../frontend/e2e/maker_checker.spec.ts) used the compiled application. It enrolled a disposable supervisor with TOTP, checked offline health, uploaded synthetic transactions.csv and accounts.csv, confirmed 14 transactions, opened alerts and the graph, visited Evidence twice and checked both audit requests, then downloaded a PDF with a valid PDF header. The test passed in 14.0 seconds. The browser route blocked external HTTP requests and observed zero attempts. Separate [offline API tests](offline-run.md) covered independent approval, signatures, hashes and SMTP prevention.

To reproduce the browser check, use only a disposable setup copy with a dedicated `KAUTILYA_AUTH_DIR` and no existing database overrides. Set the same directory in both terminals before starting the launcher and the test. Run the following in a second terminal from the root with Chrome installed. These settings target the local compiled server and create an isolated test user.

```powershell
$env:KAUTILYA_PYTHON = (Resolve-Path .\.venv\Scripts\python.exe).Path
$env:KAUTILYA_E2E_MANAGED = "1"
$env:KAUTILYA_E2E_BUILT_OFFLINE = "1"
$env:KAUTILYA_OFFLINE = "1"
$env:PLAYWRIGHT_CHANNEL = "chrome"
$env:KAUTILYA_E2E_NO_VIDEO = "1"
npm --prefix frontend run test:e2e -- maker_checker.spec.ts -g "offline dossier" --trace off
```

The physical network adapters remained unchanged. No separate physical computer was available for the live clean-machine demonstration. See [Quick start](../../README.md#quick-start) for operator provisioning and certificate setup.
