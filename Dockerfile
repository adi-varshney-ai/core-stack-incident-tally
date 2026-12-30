FROM node:22-alpine AS frontend
WORKDIR /fe
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
COPY docs/explainers/ /docs/explainers/
RUN npm run build

FROM python:3.11-slim
WORKDIR /app
RUN pip install --no-cache-dir uv
COPY pyproject.toml uv.lock ./
RUN uv sync --no-dev
ARG GIT_SHA=unknown
ENV GIT_SHA=$GIT_SHA
COPY app.py ./
COPY tally/ ./tally/
COPY --from=frontend /fe/dist ./frontend/dist
ENV PORT=8080
ENV SQLITE_PATH=/app/data/tally.sqlite
CMD ["uv", "run", "gunicorn", "--bind", "0.0.0.0:8080", "--workers", "1", "--threads", "8", "--timeout", "300", "app:app"]
