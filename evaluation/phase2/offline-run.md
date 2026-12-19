# Offline investigation verification

On 19 December 2026 the following command ran from the repository root using the project Python environment.

```powershell
python backend/scripts/run_offline.py --check
```

Both tests passed in 58.92 seconds with two dependency deprecation warnings. No external bank messages were sent.

| Check | Result |
|---|---|
| Network restrictions | Python socket guard active, external connection probe denied, Colab rejected, SMTP disabled |
| CSV intake | Synthetic account registry and transaction CSV uploaded, 14 graph edges and at least one exit path |
| Officer controls | Unassigned access and investigator self-review denied, supervisor approval succeeded |
| Score and Copilot | Score breakdown and SHAP reasons returned, local template available with model disabled |
| Draft report | 112,533 bytes in 0.862 seconds, all 14 references and both source digests matched |
| Signature | Signed report retrieved in 1.105 seconds, integrity and signature checks passed using test certificate |
| Bank request | Template included bank, masked account, amount, reference and pending status |
| Audit | Request history and investigator and supervisor view events checked |

The timings are for in-process API calls. The tests do not disconnect the operating system, exercise real bank infrastructure or verify the physical speakers. For the live evaluation use the [disconnected walkthrough](../../README.md#disconnected-demonstration).

## Follow-up verification on feature/offline-validation

Base revision `86da084` with the additional guard tests. Run `npm --prefix frontend run build` after installing dependencies, then `python backend/scripts/run_offline.py --check`.

- Production build passed. The offline suite recorded 13 passes and three warnings in 28.28 seconds.
- The 113,098-byte draft took 0.827 seconds. Signing and retrieval took 1.389 seconds. The test certificate signature and document integrity checks passed.
- Seven simulated Python audit events checked rejection of external IPv4, IPv6, datagram and DNS destinations. Three more tests checked the local dashboard addresses. These cases call the guard directly without generating network traffic.
- Separate browser check with disposable authentication storage and the offline server on port 8050. The health endpoint reported offline mode. Chrome loaded the landing page with service workers blocked and Playwright configured to abort requests outside the local origin. No external requests were intercepted during that page load.

The browser check covers startup only. The investigation workflow ran through the API. A live walkthrough with the physical network adapters disabled remains pending.
