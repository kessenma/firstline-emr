# Build stage
FROM golang:1.23-alpine AS builder

# Install build dependencies
RUN apk add --no-cache git ca-certificates

# Set working directory
WORKDIR /app

# Copy go mod files
COPY go.mod go.sum ./
RUN go mod download

# Copy source code
COPY . .

# Build the application
RUN CGO_ENABLED=0 GOOS=linux go build -ldflags="-s -w" -o telegram-bots .

# Runtime stage
FROM alpine:latest

# Install ca-certificates for HTTPS
RUN apk --no-cache add ca-certificates

# Create a non-privileged user
ARG UID=10001
RUN adduser \
    --disabled-password \
    --gecos "" \
    --home "/bots" \
    --shell "/sbin/nologin" \
    --uid "${UID}" \
    bots || true

# Create app directory
RUN mkdir -p /bots && chown -R bots:bots /bots

# Set working directory
WORKDIR /bots

# Copy binary from builder
COPY --from=builder /app/telegram-bots .

# Change ownership
RUN chown bots:bots telegram-bots

# Switch to non-privileged user
USER bots

# Expose port
EXPOSE 8080

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:8080/health || exit 1

# Run the application
CMD ["./telegram-bots"]
