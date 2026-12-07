#!/usr/bin/env python3
"""Local dev server for DEV LIFE (and the tower viewer).

Same as `python3 -m http.server`, but every response carries
`Cache-Control: no-store`. Without it the browser keeps ES modules in its
cache, and after a code change it can mix stale modules with new ones: the
module graph then fails to link and the page sits at "Loading… 0%".

    python3 tools/serve.py            # http://127.0.0.1:8000/
    python3 tools/serve.py 9000       # another port
"""
import functools
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

import utils.transport
import utils.session
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


class NoCacheHandler(SimpleHTTPRequestHandler):
    extensions_map = {
        **SimpleHTTPRequestHandler.extensions_map,
        '.js': 'text/javascript', '.mjs': 'text/javascript',
        '.glb': 'model/gltf-binary', '.webp': 'image/webp', '.json': 'application/json',
    }

    def end_headers(self):
        self.send_header('Cache-Control', 'no-store, must-revalidate')
        self.send_header('Expires', '0')
        super().end_headers()

    def log_message(self, fmt, *args):  # keep the terminal quiet except for errors
        if args and str(args[1])[:1] in '45':
            super().log_message(fmt, *args)


def main():
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    handler = functools.partial(NoCacheHandler, directory=ROOT)
    with ThreadingHTTPServer(('127.0.0.1', port), handler) as httpd:
        print(f'DEV LIFE: http://127.0.0.1:{port}/   (tower viewer: /tower/)  — Ctrl+C to stop')
        try:
            httpd.serve_forever()
        except KeyboardInterrupt:
            pass


if __name__ == '__main__':
    main()
