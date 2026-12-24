"""Test the HTTPS policy with a temporary local TLS proxy and OpenSSL.

PORT=18091 PUBLIC_HOST=carioca.test REQUIRE_HTTPS=1 TRUSTED_CF_PROXY=host docker compose -p carioca-proxy-test -f compose.yaml -f tests/compose.limits.yaml up -d --build --wait
python3 tests/proxy.py
docker compose -p carioca-proxy-test -f compose.yaml -f tests/compose.limits.yaml down
"""
from http.client import HTTPConnection, HTTPSConnection
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path
import ssl
import subprocess
import tempfile
import threading

ORIGIN = ("127.0.0.1", 18091)
HOST = "carioca.test"


class Proxy(BaseHTTPRequestHandler):
    def do_GET(self):
        upstream = HTTPConnection(*ORIGIN, timeout=5)
        upstream.request("GET", self.path, headers={
            "Host": HOST, "X-Forwarded-Proto": "https",
            "CF-Connecting-IP": self.client_address[0], "X-Real-IP": self.client_address[0],
        })
        result = upstream.getresponse()
        self.send_response(result.status)
        if cookie := result.getheader("Set-Cookie"):
            self.send_header("Set-Cookie", cookie)
        self.end_headers()
        self.wfile.write(result.read())
        upstream.close()


def main():
    paths = ["/", "/api/session", "/css/game.css", "/decks.php", "/sounds.php"]
    for path in paths:
        conn = HTTPConnection(*ORIGIN, timeout=5)
        conn.request("GET", path, headers={"Host": HOST})
        assert conn.getresponse().status == 403, path
        conn.close()
    with tempfile.TemporaryDirectory() as folder, HTTPServer(("127.0.0.1", 0), Proxy) as proxy:
        cert, key = Path(folder)/"test.crt", Path(folder)/"test.key"
        subprocess.run(["openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
                        "-subj", "/CN=localhost", "-addext", "subjectAltName=IP:127.0.0.1",
                        "-days", "1", "-out", cert, "-keyout", key], check=True, stderr=subprocess.PIPE)
        server = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
        server.load_cert_chain(cert, key)
        proxy.socket = server.wrap_socket(proxy.socket, server_side=True)
        threading.Thread(target=proxy.serve_forever, daemon=True).start()
        context = ssl.create_default_context(cafile=cert)
        for path in paths:
            conn = HTTPSConnection(*proxy.server_address, context=context, timeout=5)
            conn.request("GET", path)
            response = conn.getresponse()
            assert response.status == 200 and response.read(), path
            if path == "/api/session":
                assert "; secure" in response.getheader("Set-Cookie", "").lower()
            conn.close()
        proxy.shutdown()
    print("HTTPS: mandatory for HTML, API and resources. Secure cookie verified.")


if __name__ == "__main__":
    main()
