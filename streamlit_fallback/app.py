"""Retired standalone Streamlit fallback.

This entry point was retired because it imported a removed module
(``kautilya.recovery.what_if``) and exposed an unauthenticated local role
dropdown that invoked domain approval directly, bypassing TOTP session auth,
CSRF protection, and Maker-Checker separation of duties.

Use the single supported entry point instead:
- Windows PowerShell: ``.\\scripts\\demo.ps1``
- Docker Compose: ``docker compose up --build``
"""

from __future__ import annotations

import sys

RETIRED = True

RETIREMENT_MESSAGE = (
    "Kautilya's standalone Streamlit fallback (streamlit_fallback/app.py) is retired. "
    "It bypassed authenticated Maker-Checker API approval controls and referenced a "
    "removed module (kautilya.recovery.what_if). Launch the supported FastAPI backend "
    "and React/Vite workbench with `.\\scripts\\demo.ps1` (http://127.0.0.1:5173) or "
    "`docker compose up --build` (http://127.0.0.1:8080)."
)


def _running_in_streamlit() -> bool:
    try:
        from streamlit.runtime import exists

        return bool(exists())
    except Exception:
        return False


def main() -> None:
    if _running_in_streamlit():
        import streamlit as st

        st.set_page_config(
            page_title="Kautilya — Entry Point Retired",
            layout="centered",
        )
        st.title("Standalone Streamlit Fallback Retired")
        st.error(RETIREMENT_MESSAGE)
        st.markdown("Start the supported authenticated workbench:")
        st.code(".\\scripts\\demo.ps1", language="powershell")
        st.stop()
        return

    print(f"ERROR: {RETIREMENT_MESSAGE}", file=sys.stderr)
    raise SystemExit(1)


if __name__ == "__main__":
    main()