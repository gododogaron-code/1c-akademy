"""Безопасная PIN-авторизация для облачного развёртывания (Amvera / VPS / Docker).

Без внешних зависимостей (только стандартная библиотека Python):
- Хранит солёный PBKDF2-HMAC-SHA256 хэш PIN-кода и секрет подписи сессий в DATA_DIR/auth_config.json
- Поддерживает задание/сброс PIN через переменную окружения APP_PIN (удобно в панели Amvera)
- Выдаёт подписанную HMAC HttpOnly сессионную куку на 90 дней (1 раз вошёл с телефона -> остаёшься в системе)
- Защищает от перебора PIN-кода (rate limit 10 попыток / 5 минут на IP)
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import threading
import time
from http.cookies import SimpleCookie
from pathlib import Path
from typing import Any

COOKIE_NAME = "academy_session"
SESSION_TTL_SECONDS = 90 * 24 * 60 * 60  # 90 дней
PBKDF2_ITERATIONS = 120_000
MAX_ATTEMPTS = 10
WINDOW_SECONDS = 300


class PinAuthManager:
    def __init__(self, data_dir: Path, require_pin: bool = False) -> None:
        self.data_dir = data_dir
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.config_file = self.data_dir / "auth_config.json"
        self.env_pin = os.environ.get("APP_PIN", "").strip()
        self.require_pin = require_pin or bool(self.env_pin)
        self._lock = threading.Lock()
        self._attempts: dict[str, list[float]] = {}
        self._config = self._load_or_init_config()

    def _load_or_init_config(self) -> dict[str, Any]:
        data: dict[str, Any] = {}
        if self.config_file.exists():
            try:
                raw = json.loads(self.config_file.read_text(encoding="utf-8"))
                if isinstance(raw, dict):
                    data = raw
            except (OSError, json.JSONDecodeError):
                data = {}
        changed = False
        if not isinstance(data.get("session_secret"), str) or len(data["session_secret"]) < 32:
            data["session_secret"] = secrets.token_hex(32)
            changed = True
        if changed:
            self._save_config(data)
        return data

    def _save_config(self, data: dict[str, Any]) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.config_file.write_text(
            json.dumps(data, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )

    @property
    def has_pin(self) -> bool:
        if self.env_pin:
            return True
        return bool(self._config.get("pin_hash") and self._config.get("pin_salt"))

    @property
    def env_pin_locked(self) -> bool:
        return bool(self.env_pin)

    def _hash_pin(self, pin: str, salt_hex: str) -> str:
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            pin.encode("utf-8"),
            bytes.fromhex(salt_hex),
            PBKDF2_ITERATIONS,
        )
        return dk.hex()

    def _is_rate_limited(self, ip: str) -> bool:
        now = time.time()
        with self._lock:
            recent = [t for t in self._attempts.get(ip, []) if now - t < WINDOW_SECONDS]
            self._attempts[ip] = recent
            return len(recent) >= MAX_ATTEMPTS

    def _record_failure(self, ip: str) -> None:
        now = time.time()
        with self._lock:
            recent = [t for t in self._attempts.get(ip, []) if now - t < WINDOW_SECONDS]
            recent.append(now)
            self._attempts[ip] = recent

    def _clear_failures(self, ip: str) -> None:
        with self._lock:
            self._attempts.pop(ip, None)

    def setup_pin(self, pin: str) -> tuple[bool, str]:
        clean = pin.strip()
        if self.env_pin:
            return False, "PIN-код уже задан через переменную окружения APP_PIN в Amvera."
        if self.has_pin:
            return False, "PIN-код уже установлен. Используй вход или смену PIN."
        if len(clean) < 4 or len(clean) > 64:
            return False, "PIN-код должен содержать от 4 до 64 символов."

        with self._lock:
            salt = secrets.token_hex(16)
            self._config["pin_salt"] = salt
            self._config["pin_hash"] = self._hash_pin(clean, salt)
            self._save_config(self._config)
        return True, "PIN-код установлен!"

    def verify_pin(self, pin: str, ip: str) -> tuple[bool, int, str]:
        if self._is_rate_limited(ip):
            return False, 429, "Слишком много неверных попыток. Подожди 5 минут и попробуй снова."

        clean = pin.strip()
        if not clean:
            return False, 400, "Введи PIN-код."

        ok = False
        if self.env_pin:
            ok = hmac.compare_digest(clean, self.env_pin)
        elif self.has_pin:
            expected = str(self._config.get("pin_hash", ""))
            salt = str(self._config.get("pin_salt", ""))
            actual = self._hash_pin(clean, salt)
            ok = hmac.compare_digest(actual, expected)
        else:
            return False, 400, "PIN-код ещё не настроен."

        if ok:
            self._clear_failures(ip)
            return True, 200, "Вход выполнен."

        self._record_failure(ip)
        return False, 401, "Неверный PIN-код."

    def change_pin(self, current_pin: str, new_pin: str, ip: str) -> tuple[bool, int, str]:
        if self.env_pin:
            return False, 400, "PIN задаётся переменной окружения APP_PIN — измени его в настройках Amvera."
        ok, status, msg = self.verify_pin(current_pin, ip)
        if not ok:
            return False, status, msg
        clean_new = new_pin.strip()
        if len(clean_new) < 4 or len(clean_new) > 64:
            return False, 400, "Новый PIN должен содержать от 4 до 64 символов."
        with self._lock:
            salt = secrets.token_hex(16)
            self._config["pin_salt"] = salt
            self._config["pin_hash"] = self._hash_pin(clean_new, salt)
            # Ротируем секрет сессий, чтобы старые сессии на чужих устройствах стали недействительны
            self._config["session_secret"] = secrets.token_hex(32)
            self._save_config(self._config)
        return True, 200, "PIN-код успешно обновлён!"

    def issue_session_token(self) -> str:
        issued = str(int(time.time()))
        nonce = secrets.token_hex(12)
        payload = f"{issued}.{nonce}"
        secret = str(self._config["session_secret"]).encode("utf-8")
        sig = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()
        return f"{payload}.{sig}"

    def validate_session_token(self, token: str) -> bool:
        parts = token.split(".")
        if len(parts) != 3:
            return False
        issued_str, nonce, sig = parts
        try:
            issued = int(issued_str)
        except ValueError:
            return False
        if time.time() - issued > SESSION_TTL_SECONDS or issued > time.time() + 300:
            return False
        payload = f"{issued_str}.{nonce}"
        secret = str(self._config["session_secret"]).encode("utf-8")
        expected = hmac.new(secret, payload.encode("utf-8"), hashlib.sha256).hexdigest()
        return hmac.compare_digest(sig, expected)

    def extract_session_from_headers(self, cookie_header: str) -> str:
        if not cookie_header:
            return ""
        cookie = SimpleCookie()
        try:
            cookie.load(cookie_header)
        except Exception:  # noqa: BLE001
            return ""
        morsel = cookie.get(COOKIE_NAME)
        return morsel.value if morsel else ""

    def is_authenticated(self, cookie_header: str) -> bool:
        if not self.require_pin:
            return True
        token = self.extract_session_from_headers(cookie_header)
        if not token:
            return False
        return self.validate_session_token(token)

    def build_set_cookie_header(self, token: str, is_https: bool) -> str:
        parts = [
            f"{COOKIE_NAME}={token}",
            "Path=/",
            f"Max-Age={SESSION_TTL_SECONDS}",
            "HttpOnly",
            "SameSite=Lax",
        ]
        if is_https:
            parts.append("Secure")
        return "; ".join(parts)

    def build_clear_cookie_header(self, is_https: bool) -> str:
        parts = [
            f"{COOKIE_NAME}=",
            "Path=/",
            "Max-Age=0",
            "HttpOnly",
            "SameSite=Lax",
        ]
        if is_https:
            parts.append("Secure")
        return "; ".join(parts)
