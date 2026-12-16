"""Local preview without browser caching: python3 tools/serve.py [port]"""
import sys; from functools import partial; from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
class H(SimpleHTTPRequestHandler):
    def end_headers(self): self.send_header("Cache-Control", "no-store"); super().end_headers()
    def log_message(self, *a): pass
ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 5340), partial(H, directory=Path(__file__).parent.parent / "public")).serve_forever()
