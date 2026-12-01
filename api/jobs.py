"""
Runs the existing command-line scripts (etl.main, scripts.simulate_changes) as background
processes and keeps their console output so the dashboard can show it live.
Only one job may run at a time.
"""

import os
import subprocess
import sys
import threading
import time
from dataclasses import dataclass, field
from pathlib import Path

from api.translate import tr_log

ROOT = Path(__file__).resolve().parent.parent


@dataclass
class Job:
    id: int
    kind: str  # "etl" | "simulate"
    label: str
    command: list[str]
    status: str = "running"  # running | success | failed
    step: str | None = None  # extract | transform | load | done (ETL only)
    lines: list[str] = field(default_factory=list)
    started_at: float = field(default_factory=time.time)
    finished_at: float | None = None
    return_code: int | None = None

    def view(self, since: int = 0) -> dict:
        end = self.finished_at or time.time()
        return {
            "id": self.id,
            "kind": self.kind,
            "label": self.label,
            "command": "python " + " ".join(self.command),
            "status": self.status,
            "step": self.step,
            "lines": self.lines[since:],
            "line_count": len(self.lines),
            "elapsed_seconds": round(end - self.started_at, 1),
            "return_code": self.return_code,
        }


_lock = threading.Lock()
_current: Job | None = None
_next_id = 1
on_finish: list = []  # callbacks run after any job ends (the API uses this to clear its cache)


class JobBusy(Exception):
    pass


def current() -> Job | None:
    return _current


def start(kind: str, label: str, module_args: list[str]) -> Job:
    global _current, _next_id
    with _lock:
        if _current and _current.status == "running":
            raise JobBusy(f"'{_current.label}' is still running")
        job = Job(id=_next_id, kind=kind, label=label, command=["-m", *module_args])
        _next_id += 1
        _current = job
    threading.Thread(target=_run, args=(job,), daemon=True).start()
    return job


def _run(job: Job):
    env = {**os.environ, "PYTHONIOENCODING": "utf-8", "PYTHONUNBUFFERED": "1"}
    status = "failed"
    try:
        proc = subprocess.Popen(
            [sys.executable, "-u", *job.command],
            cwd=ROOT,
            env=env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
        for raw in proc.stdout:
            line = tr_log(raw.rstrip("\n"))
            job.lines.append(line)
            if job.kind == "etl":
                if "[1/3]" in line:
                    job.step = "extract"
                elif "[2/3]" in line:
                    job.step = "transform"
                elif "[3/3]" in line:
                    job.step = "load"
        job.return_code = proc.wait()
        status = "success" if job.return_code == 0 else "failed"
    except Exception as e:  # e.g. the interpreter could not be started
        job.lines.append(f"Could not start the job: {e}")
    finally:
        # clear cached results first, so the dashboard never reloads stale data after seeing "finished"
        for callback in on_finish:
            callback()
        job.finished_at = time.time()
        if status == "success" and job.kind == "etl":
            job.step = "done"
        job.status = status
