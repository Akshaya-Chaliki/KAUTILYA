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
