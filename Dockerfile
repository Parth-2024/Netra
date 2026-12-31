FROM node:22-slim AS web
WORKDIR /app/web
COPY web/package.json web/package-lock.json ./
RUN npm ci
COPY web ./
RUN npm run build

FROM python:3.13-slim
WORKDIR /app
COPY server/requirements.txt server/
RUN pip install --no-cache-dir -r server/requirements.txt
COPY server/netra server/netra
COPY --from=web /app/web/dist web/dist
USER nobody
EXPOSE 8000
CMD ["uvicorn", "netra.main:create_app", "--factory", "--app-dir", "server", "--host", "0.0.0.0", "--port", "8000"]
