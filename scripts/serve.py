"""Serve a production build and refresh the data file while the server is running."""
import json
import os
import subprocess
import sys
from datetime import datetime
import threading
import time
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from sync import FILE, ROOT


class Handler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=ROOT / "dist", **kwargs)

    def translate_path(self, path):
        if path.split("?")[0] == "/models.json":
            return str(FILE)
        return super().translate_path(path)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()


def refresh():
    period = 12 * 3600
    while True:
        try:
            age = period
            if FILE.exists():
                timestamp = json.loads(FILE.read_text())["updated"]
                age = max(0, time.time() - datetime.fromisoformat(timestamp).timestamp())
            if age < period:
                time.sleep(period - age)
            subprocess.run([sys.executable, str(ROOT / 'scripts/sync.py')], check=True)
        except Exception as e:
            print("Keeping last snapshot:", e, flush=True)
            time.sleep(3600)


if __name__ == "__main__":
    server = ThreadingHTTPServer(("0.0.0.0", int(os.environ.get("PORT", 3000))), Handler)
    threading.Thread(target=refresh, daemon=True).start()
    server.serve_forever()
