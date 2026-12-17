FROM python:3.12-slim

RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY requirements-service.txt ./
RUN pip install --no-cache-dir -r requirements-service.txt

COPY *.py mist.yml ./

RUN useradd --create-home --uid 10001 --shell /usr/sbin/nologin mist \
    && mkdir -p /data \
    && chown -R mist:mist /app /data \
    && chmod 0700 /data

USER mist

EXPOSE 8765

CMD ["python3", "-B", "mist_service.py", "--host", "0.0.0.0", "--port", "8765", "--db", "/data/sessions.sqlite3"]
