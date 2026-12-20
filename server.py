"""Автономный сервер 1С:E-Com Academy (ПК + Телефон по Wi-Fi + Облако Amvera 24/7).

Без внешних зависимостей Python (только стандартная библиотека + SQLite).
Обеспечивает:
- Раздачу собранного SPA из web/dist/ с поддержкой PWA (установка на экран телефона)
- Хранение прогресса и настроек в DATA_DIR (локально в папке проекта или в /data на Amvera)
- Опциональную PIN-защиту (включена в облаке через REQUIRE_PIN=1 / APP_PIN, отключена локально)
- Выполнение и автопроверку запросов 1С без конструктора (backend/query_engine.py)
- Выполнение и автопроверку кода BSL (backend/bsl_engine.py)
- Интерактивный мок HTTP-сервиса 1С для e-commerce (backend/mock_1c_api.py)
"""

from __future__ import annotations

import argparse
import ipaddress
import json
import mimetypes
import os
import platform
import socket
import sys
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

from backend.auth import PinAuthManager
from backend.bsl_engine import check_bsl_drill, run_bsl_code
from backend.mock_1c_api import MOCK_1C_SERVICE
from backend.query_engine import (
    DEFAULT_QUERY_PARAMS,
    SCHEMA_INFO,
    check_1c_query_drill,
    execute_1c_query,
)

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8")
if hasattr(sys.stderr, "reconfigure"):
    sys.stderr.reconfigure(encoding="utf-8")

ROOT_DIR = Path(__file__).resolve().parent
DIST_DIR = ROOT_DIR / "web" / "dist"
DATA_DIR = Path(os.environ.get("DATA_DIR", str(ROOT_DIR))).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)
PROGRESS_FILE = DATA_DIR / "progress.json"
PROGRESS_LOCK = threading.Lock()

IS_CLOUD = (
    os.environ.get("CLOUD_MODE", "0") == "1"
    or os.environ.get("AMVERA", "0") == "1"
    or str(DATA_DIR) == "/data"
)
DEFAULT_PORT = int(os.environ.get("PORT", "8785"))
ACTIVE_PORT = DEFAULT_PORT
AUTH_MANAGER = PinAuthManager(
    data_dir=DATA_DIR,
    require_pin=os.environ.get("REQUIRE_PIN", "0") == "1",
)


def detect_lan_ips() -> list[str]:
    """Определяет локальные IPv4-адреса ПК для подключения с телефона в той же Wi-Fi сети."""
    raw_ips: list[str] = []

    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        sock.settimeout(0.5)
        sock.connect(("8.8.8.8", 80))
        primary_ip = sock.getsockname()[0]
        sock.close()
        if primary_ip and not primary_ip.startswith("127."):
            raw_ips.append(primary_ip)
    except OSError:
        pass

    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip in raw_ips or ip.startswith("127.") or ip.startswith("169.254."):
                continue
            try:
                parsed = ipaddress.ip_address(ip)
                if parsed.is_private:
                    raw_ips.append(ip)
            except ValueError:
                continue
    except OSError:
        pass

    # Приоритет: домашний/офисный Wi-Fi (192.168.x.x) выше VPN/WSL-адаптеров (172.x / 10.x)
    def ip_priority(ip: str) -> tuple[int, int]:
        if ip.startswith("192.168."):
            return (0, raw_ips.index(ip))
        if ip.startswith("10."):
            return (1, raw_ips.index(ip))
        return (2, raw_ips.index(ip))

    return sorted(raw_ips, key=ip_priority)


def merge_progress(existing: dict, incoming: dict) -> dict:
    """Сохраняет прогресс в DATA_DIR/progress.json."""
    if not existing:
        return {k: v for k, v in incoming.items() if k != "_forceOverwrite"}
    if incoming.get("_forceOverwrite"):
        return {k: v for k, v in incoming.items() if k != "_forceOverwrite"}
    return incoming


class Academy1CHandler(BaseHTTPRequestHandler):
    server_version = "1CEComAcademy/1.1"

    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        msg = format % args
        print(f"[HTTP] {self._client_ip()} {msg}")

    def _client_ip(self) -> str:
        fwd = self.headers.get("X-Forwarded-For", "")
        if fwd:
            return fwd.split(",")[0].strip()
        return self.address_string()

    def _is_https(self) -> bool:
        proto = self.headers.get("X-Forwarded-Proto", "").lower()
        return proto == "https"

    def _is_authenticated(self) -> bool:
        return AUTH_MANAGER.is_authenticated(self.headers.get("Cookie", ""))

    def _require_auth(self) -> bool:
        if self._is_authenticated():
            return True
        self._send_json(
            HTTPStatus.UNAUTHORIZED,
            {"error": "AUTH_REQUIRED", "message": "Требуется вход по PIN-коду"},
        )
        return False

    def _send_json(
        self,
        status: int,
        payload: object,
        extra_headers: dict[str, str] | None = None,
    ) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if extra_headers:
            for k, v in extra_headers.items():
                self.send_header(k, v)
        self.end_headers()
        self.wfile.write(body)

    def _read_json_body(self) -> object:
        length_raw = self.headers.get("Content-Length", "0")
        try:
            length = int(length_raw)
        except ValueError:
            return None
        if length <= 0:
            return {}
        if length > 5_000_000:
            return None
        raw = self.rfile.read(length)
        if not raw:
            return {}
        try:
            return json.loads(raw.decode("utf-8"))
        except (UnicodeDecodeError, json.JSONDecodeError):
            return None

    def _serve_static(self, req_path: str) -> None:
        if not DIST_DIR.exists():
            html = (
                "<h1>Веб-интерфейс ещё не собран</h1>"
                "<p>Запусти <code>npm run build</code> в папке <code>web/</code>.</p>"
            ).encode("utf-8")
            self.send_response(HTTPStatus.SERVICE_UNAVAILABLE)
            self.send_header("Content-Type", "text/html; charset=utf-8")
            self.send_header("Content-Length", str(len(html)))
            self.end_headers()
            self.wfile.write(html)
            return

        rel = req_path.lstrip("/")
        target = (DIST_DIR / rel).resolve()
        try:
            target.relative_to(DIST_DIR.resolve())
        except ValueError:
            self.send_error(HTTPStatus.FORBIDDEN)
            return

        if not rel or not target.exists() or target.is_dir():
            target = DIST_DIR / "index.html"

        if not target.exists():
            self.send_error(HTTPStatus.NOT_FOUND)
            return

        mime, _ = mimetypes.guess_type(str(target))
        if target.suffix == ".js":
            mime = "application/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        elif target.suffix == ".webmanifest":
            mime = "application/manifest+json; charset=utf-8"
        elif target.suffix == ".svg":
            mime = "image/svg+xml"
        elif target.suffix == ".wasm":
            mime = "application/wasm"
        elif mime is None:
            mime = "application/octet-stream"

        data = target.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-cache" if target.suffix == ".html" else "public, max-age=300")
        self.end_headers()
        self.wfile.write(data)

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(HTTPStatus.NO_CONTENT)
        self.end_headers()

    def _handle_mock_1c(self, method: str) -> bool:
        parsed = urlparse(self.path)
        prefix = "/api/mock-1c/hs/ecom/v1"
        if parsed.path in {"/api/mock-1c/state", "/api/mock-1c/reset"} or parsed.path.startswith(prefix):
            if not self._require_auth():
                return True
        if parsed.path == "/api/mock-1c/state" and method == "GET":
            self._send_json(HTTPStatus.OK, MOCK_1C_SERVICE.get_snapshot())
            return True
        if parsed.path == "/api/mock-1c/reset" and method == "POST":
            self._send_json(HTTPStatus.OK, MOCK_1C_SERVICE.reset())
            return True
        if parsed.path.startswith(prefix):
            subpath = parsed.path[len(prefix) :] or "/"
            body = self._read_json_body() if method in {"POST", "PATCH", "PUT"} else None
            headers = {k: v for k, v in self.headers.items()}
            status, payload = MOCK_1C_SERVICE.handle(method, subpath, parsed.query, headers, body)
            self._send_json(status, payload)
            return True
        return False

    def do_GET(self) -> None:  # noqa: N802
        if self._handle_mock_1c("GET"):
            return

        parsed = urlparse(self.path)
        path = parsed.path

        if path == "/api/health":
            self._send_json(
                HTTPStatus.OK,
                {
                    "ok": True,
                    "python": platform.python_version(),
                    "port": ACTIVE_PORT,
                    "isCloud": IS_CLOUD,
                    "requirePin": AUTH_MANAGER.require_pin,
                },
            )
            return

        if path == "/api/auth/status":
            self._send_json(
                HTTPStatus.OK,
                {
                    "requirePin": AUTH_MANAGER.require_pin,
                    "hasPin": AUTH_MANAGER.has_pin,
                    "authenticated": self._is_authenticated(),
                    "isCloud": IS_CLOUD,
                    "envPinLocked": AUTH_MANAGER.env_pin_locked,
                },
            )
            return

        if path == "/api/network-info":
            if not self._require_auth():
                return
            ips = [] if IS_CLOUD else detect_lan_ips()
            urls = [f"http://{ip}:{ACTIVE_PORT}" for ip in ips]
            self._send_json(
                HTTPStatus.OK,
                {
                    "isCloud": IS_CLOUD,
                    "port": ACTIVE_PORT,
                    "localUrl": f"http://127.0.0.1:{ACTIVE_PORT}",
                    "lanUrls": urls,
                    "primaryMobileUrl": urls[0] if urls else f"http://127.0.0.1:{ACTIVE_PORT}",
                    "hostname": socket.gethostname(),
                },
            )
            return

        if path == "/api/query/schema":
            if not self._require_auth():
                return
            self._send_json(
                HTTPStatus.OK,
                {"tables": SCHEMA_INFO, "defaultParams": DEFAULT_QUERY_PARAMS},
            )
            return

        if path == "/api/progress":
            if not self._require_auth():
                return
            with PROGRESS_LOCK:
                if not PROGRESS_FILE.exists():
                    self._send_json(HTTPStatus.OK, {})
                    return
                try:
                    data = json.loads(PROGRESS_FILE.read_text(encoding="utf-8"))
                    self._send_json(HTTPStatus.OK, data if isinstance(data, dict) else {})
                except (OSError, json.JSONDecodeError):
                    self._send_json(HTTPStatus.OK, {})
            return

        self._serve_static(path)

    def do_PATCH(self) -> None:  # noqa: N802
        if self._handle_mock_1c("PATCH"):
            return
        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Маршрут не найден"})

    def do_POST(self) -> None:  # noqa: N802
        if self._handle_mock_1c("POST"):
            return

        parsed = urlparse(self.path)
        path = parsed.path
        body = self._read_json_body()
        if not isinstance(body, dict):
            self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Ожидался корректный JSON-объект"})
            return

        # --- Маршруты PIN-авторизации ---
        if path == "/api/auth/setup":
            pin = str(body.get("pin", ""))
            ok, msg = AUTH_MANAGER.setup_pin(pin)
            if not ok:
                self._send_json(HTTPStatus.BAD_REQUEST, {"ok": False, "message": msg})
                return
            token = AUTH_MANAGER.issue_session_token()
            cookie = AUTH_MANAGER.build_set_cookie_header(token, self._is_https())
            self._send_json(
                HTTPStatus.OK,
                {"ok": True, "message": msg},
                extra_headers={"Set-Cookie": cookie},
            )
            return

        if path == "/api/auth/login":
            pin = str(body.get("pin", ""))
            ok, status, msg = AUTH_MANAGER.verify_pin(pin, self._client_ip())
            if not ok:
                self._send_json(status, {"ok": False, "message": msg})
                return
            token = AUTH_MANAGER.issue_session_token()
            cookie = AUTH_MANAGER.build_set_cookie_header(token, self._is_https())
            self._send_json(
                HTTPStatus.OK,
                {"ok": True, "message": msg},
                extra_headers={"Set-Cookie": cookie},
            )
            return

        if path == "/api/auth/logout":
            cookie = AUTH_MANAGER.build_clear_cookie_header(self._is_https())
            self._send_json(
                HTTPStatus.OK,
                {"ok": True},
                extra_headers={"Set-Cookie": cookie},
            )
            return

        if path == "/api/auth/change-pin":
            if not self._require_auth():
                return
            current_pin = str(body.get("currentPin", ""))
            new_pin = str(body.get("newPin", ""))
            ok, status, msg = AUTH_MANAGER.change_pin(current_pin, new_pin, self._client_ip())
            if not ok:
                self._send_json(status, {"ok": False, "message": msg})
                return
            token = AUTH_MANAGER.issue_session_token()
            cookie = AUTH_MANAGER.build_set_cookie_header(token, self._is_https())
            self._send_json(
                HTTPStatus.OK,
                {"ok": True, "message": msg},
                extra_headers={"Set-Cookie": cookie},
            )
            return

        # --- Все рабочие API защищены PIN-кодом в облачном режиме ---
        if not self._require_auth():
            return

        if path == "/api/progress":
            with PROGRESS_LOCK:
                existing = {}
                if PROGRESS_FILE.exists():
                    try:
                        existing = json.loads(PROGRESS_FILE.read_text(encoding="utf-8"))
                    except (OSError, json.JSONDecodeError):
                        existing = {}
                merged = merge_progress(existing if isinstance(existing, dict) else {}, body)
                DATA_DIR.mkdir(parents=True, exist_ok=True)
                PROGRESS_FILE.write_text(
                    json.dumps(merged, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
            self._send_json(HTTPStatus.OK, {"ok": True})
            return

        if path == "/api/query/run":
            query = body.get("query")
            params = body.get("params")
            if not isinstance(query, str):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Поле query обязательно"})
                return
            result = execute_1c_query(query, params if isinstance(params, dict) else None)
            self._send_json(HTTPStatus.OK, result)
            return

        if path == "/api/query/check":
            query = body.get("query")
            ref_query = body.get("referenceQuery")
            params = body.get("params")
            req_kw = body.get("requiredKeywords")
            order_sensitive = bool(body.get("orderSensitive", False))
            if not isinstance(query, str) or not isinstance(ref_query, str):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Нужны поля query и referenceQuery"})
                return
            result = check_1c_query_drill(
                user_query=query,
                reference_query=ref_query,
                params=params if isinstance(params, dict) else None,
                required_keywords=req_kw if isinstance(req_kw, list) else None,
                order_sensitive=order_sensitive,
            )
            self._send_json(HTTPStatus.OK, result)
            return

        if path == "/api/bsl/run":
            code = body.get("code")
            if not isinstance(code, str):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Поле code обязательно"})
                return
            result = run_bsl_code(code)
            self._send_json(HTTPStatus.OK, result)
            return

        if path == "/api/bsl/check":
            code = body.get("code")
            test_code = body.get("testCode", "")
            expected_stdout = body.get("expectedStdout")
            req_map = bool(body.get("requireMapOrIndex", False))
            if not isinstance(code, str):
                self._send_json(HTTPStatus.BAD_REQUEST, {"error": "Поле code обязательно"})
                return
            result = check_bsl_drill(
                code=code,
                test_code=str(test_code or ""),
                expected_stdout=expected_stdout if isinstance(expected_stdout, str) else None,
                require_map_or_index=req_map,
            )
            self._send_json(HTTPStatus.OK, result)
            return

        self._send_json(HTTPStatus.NOT_FOUND, {"error": "Маршрут не найден"})


def main() -> None:
    global ACTIVE_PORT, AUTH_MANAGER
    parser = argparse.ArgumentParser(description="Сервер 1С:E-Com Academy (ПК + Телефон + Amvera)")
    parser.add_argument("--host", type=str, default="0.0.0.0", help="Хост (по умолчанию 0.0.0.0)")
    parser.add_argument("--port", type=int, default=DEFAULT_PORT, help=f"Порт (по умолчанию {DEFAULT_PORT})")
    parser.add_argument("--open", action="store_true", help="Открыть браузер на ПК")
    parser.add_argument("--require-pin", action="store_true", help="Включить вход по PIN-коду")
    args = parser.parse_args()
    ACTIVE_PORT = args.port
    if args.require_pin:
        AUTH_MANAGER = PinAuthManager(data_dir=DATA_DIR, require_pin=True)

    httpd = ThreadingHTTPServer((args.host, args.port), Academy1CHandler)
    local_url = f"http://127.0.0.1:{args.port}"

    print("=" * 64)
    print("1C:E-Com Academy запущена!")
    print(f"  Режим:        {'Облако (Amvera/Docker)' if IS_CLOUD else 'Локальный ПК + Wi-Fi'}")
    print(f"  Хранилище:    {DATA_DIR}")
    print(f"  PIN-защита:   {'ВКЛЮЧЕНА' if AUTH_MANAGER.require_pin else 'Выключена (локальный режим)'}")
    print(f"  Порт:         {args.host}:{args.port}")
    if not IS_CLOUD:
        print(f"  На этом ПК:   {local_url}")
        for ip in detect_lan_ips():
            print(f"  На телефоне:  http://{ip}:{args.port}  (в той же Wi-Fi сети)")
    print("=" * 64)

    if args.open and not IS_CLOUD:
        threading.Timer(0.6, lambda: webbrowser.open(local_url)).start()

    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nСервер остановлен.")
    finally:
        httpd.server_close()


if __name__ == "__main__":
    main()
