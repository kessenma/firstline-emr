# Firstline push gateway. Build: docker build -t push-gateway apps/push-gateway
FROM golang:1.23-alpine AS builder

WORKDIR /src
COPY go.mod go.sum ./
RUN go mod download

COPY *.go ./
# Coolify passes the commit as SOURCE_COMMIT; /health reports it as "version".
ARG SOURCE_COMMIT=dev
RUN CGO_ENABLED=0 GOOS=linux go build -trimpath \
      -ldflags="-s -w -X main.version=${SOURCE_COMMIT}" \
      -o /out/push-gateway .

FROM alpine:3.20

RUN apk --no-cache add ca-certificates \
    && adduser -D -H -u 10001 -s /sbin/nologin gateway \
    && mkdir -p /data \
    && chown gateway:gateway /data \
    && chmod 700 /data

# On PATH, so the CLI is `docker exec <container> push-gateway installs list`.
COPY --from=builder /out/push-gateway /usr/local/bin/push-gateway

USER gateway
ENV PORT=8090 \
    GATEWAY_DATA_DIR=/data
VOLUME ["/data"]
EXPOSE 8090

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -q --spider "http://127.0.0.1:${PORT:-8090}/health" || exit 1

CMD ["push-gateway"]
