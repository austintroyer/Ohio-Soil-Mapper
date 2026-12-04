import http.server, json, sys
class H(http.server.BaseHTTPRequestHandler):
    def do_POST(self):
        n = int(self.headers.get("content-length", 0)); body = self.rfile.read(n)
        open("/tmp/fakemail.json", "wb").write(body)
        self.send_response(200); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(b'{"id":"test"}')
    def log_message(self, *a): pass
http.server.HTTPServer(("127.0.0.1", 8799), H).serve_forever()
