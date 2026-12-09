"""Run auth integration tests against a NEW disposable local PostgreSQL cluster.

Requires PostgreSQL binaries on PATH or --postgres-bin. Never connects to an
existing server, reads project .env, or prints credentials. No Docker required.
"""
import argparse
import os
from pathlib import Path
import secrets
import socket
import subprocess
import tempfile


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--postgres-bin", default="")
    args = parser.parse_args()
    binary = lambda name: str(Path(args.postgres_bin) / name) if args.postgres_bin else name
    with tempfile.TemporaryDirectory(prefix="payplan-auth-test-") as directory:
        root = Path(directory).resolve()
        data = root / "data"
        password_file = root / "password"
        password = secrets.token_urlsafe(32)
        password_file.write_text(password, encoding="utf-8")
        subprocess.run([binary("initdb"), "-D", str(data), "-U", "auth_fixture",
                        "--auth=scram-sha-256", "--pwfile", str(password_file), "--encoding=UTF8"],
                       check=True, stdout=subprocess.DEVNULL)
        password_file.unlink()
        with socket.socket() as listener:
            listener.bind(("127.0.0.1", 0))
            port = listener.getsockname()[1]
        subprocess.run([binary("pg_ctl"), "-D", str(data), "-l", str(root / "postgres.log"),
                        "-o", f"-h 127.0.0.1 -p {port}", "-w", "start"], check=True,
                       stdout=subprocess.DEVNULL)
        try:
            env = os.environ.copy()
            env["PGPASSWORD"] = password
            subprocess.run([binary("createdb"), "-h", "127.0.0.1", "-p", str(port), "-U", "auth_fixture",
                            "payplan_auth_test"], env=env, check=True)
            env.pop("PGPASSWORD")
            env["PAYPLAN_AUTH_TEST_DATABASE_URL"] = (
                f"postgresql://auth_fixture:{password}@127.0.0.1:{port}/payplan_auth_test?sslmode=disable")
            result = subprocess.run(["go", "test", "-count=1", "./..."], env=env,
                                    cwd=Path(__file__).resolve().parents[1])
        finally:
            # -D names only the cluster created in this TemporaryDirectory.
            subprocess.run([binary("pg_ctl"), "-D", str(data), "-w", "-m", "fast", "stop"],
                           check=True, stdout=subprocess.DEVNULL)
        raise SystemExit(result.returncode)


if __name__ == "__main__":
    main()
