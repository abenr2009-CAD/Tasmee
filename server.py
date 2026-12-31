"""Serves Tasmee on this computer only: http://localhost:4173"""
import functools, http.server, os, sys, threading, webbrowser

PORT = 4173

class Handler(http.server.SimpleHTTPRequestHandler):
    # Windows can map .js to text/plain, which browsers refuse to run as a module.
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".js": "text/javascript", ".css": "text/css", ".html": "text/html; charset=utf-8"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()
    def log_message(self, *args):
        pass

if __name__ == "__main__":
    root = os.path.dirname(os.path.abspath(__file__))
    server = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), functools.partial(Handler, directory=root))
    print(f"Tasmee is running at http://localhost:{PORT}  (close this window to stop)", flush=True)
    if "--no-open" not in sys.argv:
        threading.Timer(0.5, webbrowser.open, [f"http://localhost:{PORT}"]).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
