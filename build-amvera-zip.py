"""Собирает чистый ZIP-архив 1c-ecom-deploy-amvera.zip для загрузки в Amvera.

Архив содержит только нужные для контейнера файлы с POSIX-путями (/).
"""

from __future__ import annotations

import shutil
import subprocess
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent
WEB_DIR = ROOT / "web"
DIST_DIR = WEB_DIR / "dist"
OUT_LOCAL = ROOT / "1c-ecom-deploy-amvera.zip"
OUT_PARENT = ROOT.parent / "1c-ecom-deploy-amvera.zip"


def ensure_build() -> None:
    if "--skip-build" in sys.argv and (DIST_DIR / "index.html").exists():
        return
    print("[Amvera ZIP] Собираю production-бандл web/dist ...")
    res = subprocess.run(
        ["npm", "run", "build"],
        cwd=str(WEB_DIR),
        shell=True,
        check=False,
    )
    if res.returncode != 0:
        raise SystemExit("Ошибка сборки фронтенда (npm run build).")


def build_zip() -> None:
    files_to_pack: list[Path] = [
        ROOT / "amvera.yml",
        ROOT / "Dockerfile",
        ROOT / ".dockerignore",
        ROOT / "server.py",
    ]
    for py_file in sorted((ROOT / "backend").glob("*.py")):
        if py_file.name.startswith("test_"):
            continue
        files_to_pack.append(py_file)

    for asset in sorted(DIST_DIR.rglob("*")):
        if asset.is_file():
            files_to_pack.append(asset)

    with zipfile.ZipFile(OUT_LOCAL, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=9) as zf:
        for file_path in files_to_pack:
            arcname = file_path.relative_to(ROOT).as_posix()
            zf.write(file_path, arcname)

    shutil.copy2(OUT_LOCAL, OUT_PARENT)
    size_kb = round(OUT_LOCAL.stat().st_size / 1024, 1)
    print(f"[Amvera ZIP] Готово! Файлов: {len(files_to_pack)}, размер: {size_kb} КБ")
    print(f"  1) {OUT_LOCAL}")
    print(f"  2) {OUT_PARENT}")


if __name__ == "__main__":
    ensure_build()
    build_zip()
