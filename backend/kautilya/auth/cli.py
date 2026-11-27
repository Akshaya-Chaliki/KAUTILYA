from __future__ import annotations

import argparse
import getpass
import os
import secrets
import sys
from pathlib import Path

from cryptography.fernet import Fernet

from kautilya.auth.config import get_auth_dir
from kautilya.auth.service import AuthError, VALID_ROLES, get_auth_service


def _write_secret_file(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content, encoding="utf-8")
    try:
        os.chmod(path, 0o600)
    except OSError:
        pass


def cmd_init_keys(auth_dir: Path) -> int:
    auth_dir.mkdir(parents=True, exist_ok=True)
    totp_path = auth_dir / ".totp.key"
    jwt_path = auth_dir / ".jwt.key"
    if not totp_path.exists():
        _write_secret_file(totp_path, Fernet.generate_key().decode("utf-8"))
        print(f"Created TOTP encryption key at {totp_path}")
    else:
        print(f"TOTP encryption key already exists at {totp_path}")
    if not jwt_path.exists():
        _write_secret_file(jwt_path, secrets.token_urlsafe(48))
        print(f"Created JWT signing secret at {jwt_path}")
    else:
        print(f"JWT signing secret already exists at {jwt_path}")
    return 0


def cmd_create_user(args: argparse.Namespace) -> int:
    password = args.password
    if password is None:
        password = getpass.getpass("Password (min 8 chars): ")
        confirm = getpass.getpass("Confirm password: ")
        if password != confirm:
            print("Error: Passwords do not match.", file=sys.stderr)
            return 1

    svc = get_auth_service()
    try:
        user = svc.create_user(
            username=args.username,
            password=password,
            role=args.role,
            display_name=args.display_name or "",
            badge_id=args.badge_id or "",
        )
    except AuthError as exc:
        print(f"Error: {exc.detail}", file=sys.stderr)
        return 1

    print(
        f"Created user '{user.username}' with role '{user.role}'. "
        "TOTP enrolment required on first sign-in."
    )
    return 0


def cmd_reset_totp(args: argparse.Namespace) -> int:
    svc = get_auth_service()
    try:
        user = svc.reset_authenticator(args.username)
    except AuthError as exc:
        print(f"Error: {exc.detail}", file=sys.stderr)
        return 1
    print(
        f"Reset authenticator for '{user.username}'. "
        "Active sessions revoked; enrolment required on next sign-in."
    )
    return 0


def cmd_unlock_user(args: argparse.Namespace) -> int:
    svc = get_auth_service()
    try:
        user = svc.unlock_user(args.username)
    except AuthError as exc:
        print(f"Error: {exc.detail}", file=sys.stderr)
        return 1
    print(f"Cleared temporary lockout for '{user.username}'.")
    return 0


def cmd_list_users() -> int:
    svc = get_auth_service()
    users = svc.store.list_users()
    if not users:
        print("No users registered.")
        return 0
    for u in users:
        totp_state = "active" if u.totp_enabled else "pending-enrolment"
        print(f"{u.username}\t{u.role}\t{u.display_name}\t{u.badge_id}\t{totp_state}")
    return 0


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(prog="python -m kautilya.auth.cli")
    sub = parser.add_subparsers(dest="command", required=True)

    p_init = sub.add_parser("init-keys")
    p_init.add_argument("--auth-dir", default=None)

    p_create = sub.add_parser("create-user")
    p_create.add_argument("--username", required=True)
    p_create.add_argument("--role", required=True, choices=list(VALID_ROLES))
    p_create.add_argument("--display-name", default="")
    p_create.add_argument("--badge-id", default="")
    p_create.add_argument("--password", default=None)

    p_reset = sub.add_parser("reset-totp")
    p_reset.add_argument("--username", required=True)

    p_unlock = sub.add_parser("unlock-user")
    p_unlock.add_argument("--username", required=True)

    sub.add_parser("list-users")

    args = parser.parse_args(argv)
    if args.command == "init-keys":
        target = Path(args.auth_dir) if args.auth_dir else get_auth_dir()
        return cmd_init_keys(target)
    if args.command == "create-user":
        return cmd_create_user(args)
    if args.command == "reset-totp":
        return cmd_reset_totp(args)
    if args.command == "unlock-user":
        return cmd_unlock_user(args)
    if args.command == "list-users":
        return cmd_list_users()
    return 1


if __name__ == "__main__":
    raise SystemExit(main())
