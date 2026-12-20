FROM python:3.12-slim

WORKDIR /app

# Копируем минимальный набор: сервер, движки 1С и собранный веб-интерфейс
COPY server.py ./
COPY backend/ ./backend/
COPY web/dist/ ./web/dist/

RUN mkdir -p /data

ENV PYTHONUNBUFFERED=1
ENV PYTHONIOENCODING=utf-8
ENV PYTHONUTF8=1
ENV PORT=3000
ENV DATA_DIR=/data
ENV CLOUD_MODE=1
ENV REQUIRE_PIN=1

EXPOSE 3000

CMD ["python", "server.py", "--host", "0.0.0.0", "--port", "3000"]
