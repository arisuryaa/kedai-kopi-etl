"""
Start the dashboard with one command (run from the project root, with the venv's Python):

    .venv\\Scripts\\python run_ui.py

It starts:
  * the FastAPI backend   on http://127.0.0.1:8000  (api/)
  * the React dashboard   on http://localhost:5173  (web/)
and opens the dashboard in the browser. Press Ctrl+C to stop both.
MySQL must already be running, with the databases created and loaded (see README.md).
"""

import os
import shutil
import signal
import subprocess
import sys
import time
import urllib.request
import webbrowser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB = ROOT / "web"
API_URL = "http://127.0.0.1:8000/api/health"
UI_URL = "http://localhost:5173"


def wait_for(url: str, seconds: int) -> bool:
    deadline = time.time() + seconds
    while time.time() < deadline:
        try:
            urllib.request.urlopen(url, timeout=2)
            return True
        except Exception:
            time.sleep(0.5)
    return False


def stop(proc: subprocess.Popen):
    if proc.poll() is not None:
        return
    if os.name == "nt":  # npm starts child processes; kill the whole tree
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(proc.pid)], capture_output=True)
    else:
        proc.send_signal(signal.SIGINT)


def main():
    npm = shutil.which("npm")
    if not npm:
        sys.exit("npm tidak ditemukan. Install Node.js (https://nodejs.org) lalu coba lagi.")
    if not (WEB / "node_modules").exists():
        print("Menginstal dependensi dasbor (hanya saat pertama kali) ...")
        subprocess.run([npm, "install"], cwd=WEB, check=True)

    print("Menjalankan API di http://127.0.0.1:8000 ...")
    api = subprocess.Popen(
        [sys.executable, "-m", "uvicorn", "api.main:app", "--host", "127.0.0.1", "--port", "8000"], cwd=ROOT
    )
    print(f"Menjalankan dasbor di {UI_URL} ...")
    ui = subprocess.Popen([npm, "run", "dev", "--", "--port", "5173", "--strictPort"], cwd=WEB)

    try:
        if not wait_for(API_URL, 30):
            print("API gagal berjalan. Periksa pesan di atas (apakah MySQL berjalan? apakah config.py sudah benar?).")
        elif wait_for(UI_URL, 60):
            print(f"\nDasbor siap: {UI_URL}  (tekan Ctrl+C untuk berhenti)\n")
            if "--no-browser" not in sys.argv:
                webbrowser.open(UI_URL)
        while api.poll() is None and ui.poll() is None:
            time.sleep(0.5)
    except KeyboardInterrupt:
        pass
    finally:
        print("\nMenghentikan ...")
        stop(ui)
        stop(api)


if __name__ == "__main__":
    main()
