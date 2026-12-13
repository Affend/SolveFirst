# SolveFirst API (FastAPI) for production, on Alpine.
# Build from the repository root: docker build -f docker/backend/Dockerfile .
ARG PYTHON_VERSION=3.12
ARG ALPINE_VERSION=3.24

# Stage 1: install the Python packages into a virtual environment.
FROM python:${PYTHON_VERSION}-alpine${ALPINE_VERSION} AS build
ENV PIP_DISABLE_PIP_VERSION_CHECK=1 \
    PIP_NO_CACHE_DIR=1
RUN python -m venv /opt/venv
COPY requirements.txt /tmp/requirements.txt
# - pytest is only for the tests, so the production image leaves it out.
# - pymupdf has no Alpine (musllinux) wheel. Its core package pymupdf-lite has one, at the same
#   version, and gives the same "import pymupdf". The app uses only this core, not the
#   pymupdf4llm and layout extras that the full package adds.
# - --only-binary: every package must come as a prebuilt musllinux wheel. A package without one
#   stops the build here, instead of a long compile that needs a compiler in the image.
RUN grep -v '^pytest' /tmp/requirements.txt \
        | sed 's/^pymupdf==/pymupdf-lite==/' > /tmp/requirements.prod.txt \
    && grep -q '^pymupdf-lite==' /tmp/requirements.prod.txt \
    && /opt/venv/bin/pip install --only-binary=:all: -r /tmp/requirements.prod.txt

# Stage 2: the runtime image, without pip's build leftovers.
FROM python:${PYTHON_VERSION}-alpine${ALPINE_VERSION}
ENV PATH=/opt/venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1
RUN apk add --no-cache libstdc++ tzdata \
    && addgroup -S -g 10003 app \
    && adduser -S -D -H -u 10003 -G app app \
    && mkdir -p /app/uploads \
    && chown app:app /app/uploads
COPY --from=build /opt/venv /opt/venv
WORKDIR /app
COPY app ./app
# The API stores and processes these at startup (see app/samples.py). Same path as in the repository.
COPY frontend/public/sample-decks ./frontend/public/sample-decks
USER app

# uploads/ is only a cache of the PDFs in the S3 bucket. A volume keeps it between restarts.
VOLUME /app/uploads
EXPOSE 8000
HEALTHCHECK --interval=15s --timeout=3s --start-period=20s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8000/health || exit 1
# Uvicorn also reads WEB_CONCURRENCY (number of worker processes) and FORWARDED_ALLOW_IPS
# (the reverse proxies whose X-Forwarded-* headers it trusts) from the environment.
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-server-header"]
