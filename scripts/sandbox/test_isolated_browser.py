"""Local smoke test: python3 -E -B scripts/sandbox/test_isolated_browser.py"""

import os
import subprocess
import tempfile
import threading
import unittest
from unittest.mock import patch
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from playwright.sync_api import sync_playwright
from isolated_browser import address, main, open_session


class Fixture(BaseHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        if self.path == '/?token=synthetic':
            self.server.received.append(self.headers.get('Cookie'))
            self.send_response(303)
            self.send_header('Set-Cookie', 'sandbox=only; Path=/; HttpOnly; SameSite=Strict')
            self.send_header('Location', '/')
        else:
            self.send_response(200 if self.headers.get('Cookie') == 'sandbox=only' else 403)
            self.send_header('Content-Type', 'text/html')
        self.end_headers()


class Isolation(unittest.TestCase):
    def test_navigation_error_is_redacted(self):
        with patch('isolated_browser.open_session', side_effect=RuntimeError('URL: /?token=synthetic')):
            with self.assertRaises(SystemExit) as failure:
                main(Path('.'))
            self.assertNotIn('synthetic', str(failure.exception))
            self.assertIn('Could not open isolated Chrome', str(failure.exception))

    def test_refuse_daily_and_mismatched_ports(self):
        with tempfile.TemporaryDirectory() as td:
            root = Path(td)
            (root / 'sandbox.pid').write_text(str(os.getpid()))
            (root / 'sandbox.log').write_text('http://127.0.0.1:3080/?token=synthetic')
            for port in ('3080', '3098'):
                (root / 'sandbox.port').write_text(port)
                with self.assertRaises(ValueError):
                    address(root)
                result = subprocess.run(['bash', str(Path(__file__).resolve().parents[1] / 'dev-instance.sh'), 'open'],
                                        env=dict(os.environ, KB_DEV_ROOT=td), capture_output=True, timeout=10)
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn(b'synthetic', result.stdout + result.stderr)

    def test_two_fresh_chrome_sessions(self):
        with tempfile.TemporaryDirectory() as td, ThreadingHTTPServer(('127.0.0.1', 0), Fixture) as server:
            root = Path(td)
            (root / 'sandbox.port').write_text(str(server.server_port))
            (root / 'sandbox.log').write_text(f'http://127.0.0.1:{server.server_port}/?token=synthetic')
            server.received = []
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                with sync_playwright() as pw:
                    for _ in range(2):
                        browser, context, page = open_session(pw, root, headless=True)
                        try:
                            self.assertEqual(page.url, f'http://127.0.0.1:{server.server_port}/')
                            self.assertEqual([c['name'] for c in context.cookies()], ['sandbox'])
                        finally:
                            browser.close()
                self.assertEqual(server.received, [None, None])
            finally:
                server.shutdown()


if __name__ == '__main__':
    unittest.main()
