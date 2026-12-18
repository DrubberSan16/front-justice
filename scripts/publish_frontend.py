"""Atomic Linux publication for the existing Nginx document root."""
import ctypes
import fcntl
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile
import time

ROOT = Path(__file__).resolve().parents[1]
DOMAIN = "justicecompany-ec.com"
GRACE = 30 * 86400
BACKUPS = 3
HASHED = re.compile(r"[^/]+-[A-Za-z0-9_-]{8,}\.[a-zA-Z0-9]+")
EXPIRIES = ".legacy-assets.json"


def exchange(a, b):
    # Linux renameat2(AT_FDCWD, a, AT_FDCWD, b, RENAME_EXCHANGE).
    # Never fall back to two renames, which would briefly remove dist.
    libc = ctypes.CDLL(None, use_errno=True)
    if libc.renameat2(-100, os.fsencode(a), -100, os.fsencode(b), 2):
        err = ctypes.get_errno()
        raise OSError(err, os.strerror(err))


def validate(site):
    index = (site / "index.html").read_text(encoding="utf-8")
    manifest = site / ".vite/manifest.json"
    records = json.loads(manifest.read_text(encoding="utf-8"))
    entry = records["index.html"]["file"]
    if not entry.endswith(".js") or f'src="/{entry}"' not in index or 'id="app"' not in index:
        raise ValueError("Missing SPA entry")
    files = set(re.findall(r'(?:src|href)="/([^"?#]+)', index))
    for record in records.values():
        files.add(record["file"])
        files.update(record.get("css", []))
        files.update(record.get("assets", []))
        for dependency in record.get("imports", []) + record.get("dynamicImports", []):
            if dependency not in records:
                raise ValueError(f"Missing manifest dependency: {dependency}")
    for name in files:
        path = site / name
        if not path.resolve().is_relative_to(site) or not path.is_file() or not path.stat().st_size:
            raise ValueError(f"Missing or invalid file: {name}")
    manifest.unlink()
    return entry


def retain_assets(previous, site, now):
    # Keep lazy chunks for open tabs. Subsequent deployments must not reset their TTL.
    metadata = previous / EXPIRIES
    deadlines = json.loads(metadata.read_text()) if metadata.exists() else {}
    retained = {}
    for path in (previous / "assets").iterdir():
        if path.is_symlink() or not path.is_file() or not HASHED.fullmatch(path.name):
            continue
        target = site / "assets" / path.name
        if target.exists():
            if target.read_bytes() != path.read_bytes():
                raise ValueError(f"Immutable asset collision: {path.name}")
            continue
        until = deadlines.get(path.name, now + GRACE)
        if until > now:
            os.link(path, target)
            retained[path.name] = until
    (site / EXPIRIES).write_text(json.dumps(retained))


def check_nginx(live, entry):
    for url, name in [("/", "index.html"), ("/app/dashboard", "index.html"), ("/" + entry, entry)]:
        served = subprocess.check_output([
            "curl", "-fsS", "--max-time", "8", "--noproxy", "*",
            "--resolve", f"{DOMAIN}:443:127.0.0.1", f"https://{DOMAIN}{url}",
        ])
        if served != (live / name).read_bytes():
            raise RuntimeError(f"Nginx returned unexpected content for {url}")


def compile_site(site):
    subprocess.run(["node_modules/.bin/vite", "build", "--outDir", str(site), "--manifest"],
                   cwd=ROOT, check=True)
    sha = subprocess.check_output(["git", "rev-parse", "--short=12", "HEAD"], cwd=ROOT, text=True).strip()
    with (site / "index.html").open("a", encoding="utf-8") as index:
        index.write(f"<!-- kpi-release:{sha} -->\n")


def publish(root, build=compile_site, check=check_nginx):
    live = root / "dist"
    history = root / ".build" / "frontend"
    history.mkdir(parents=True, exist_ok=True)
    with (history / "publish.lock").open("a") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)
        if live.is_symlink() or not (live / "index.html").is_file():
            raise RuntimeError("Expected an active dist directory for atomic exchange")
        stage = Path(tempfile.mkdtemp(prefix="stage-", dir=history))
        try:
            build(stage)
            stage.chmod(0o755)
            entry = validate(stage)
            retain_assets(live, stage, int(time.time()))
            exchange(stage, live)
        except BaseException:
            shutil.rmtree(stage, ignore_errors=True)
            raise

        # stage now holds the last known good version. Never delete it on rollback failure.
        try:
            check(live, entry)
        except BaseException:
            exchange(stage, live)
            print("Nginx check failed. Previous frontend restored.", flush=True)
            shutil.rmtree(stage, ignore_errors=True)
            raise

        try:
            backup = history / f"previous-{time.time_ns()}"
            stage.rename(backup)
            print(f"Frontend verified by Nginx. Previous version: {backup}", flush=True)
            versions = sorted(p for p in history.iterdir()
                              if re.fullmatch(r"previous-\d{19}", p.name)
                              and not p.is_symlink() and (p / "index.html").is_file())
            for old in versions[:-BACKUPS]:
                shutil.rmtree(old)
        except OSError as error:
            print(f"Warning: could not rotate backups: {error}", flush=True)


if __name__ == "__main__":
    publish(ROOT)
