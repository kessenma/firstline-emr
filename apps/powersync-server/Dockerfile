# Official PowerSync service image, pinned to one release so a rebuild never picks up a new
# upstream version unannounced. The tag is for people; the @sha256 digest (the tag's
# multi-arch index digest) is what Docker pulls, since a tag can be moved.
# To update: pick a release, read its digest with
#   docker buildx imagetools inspect journeyapps/powersync-service:<version>
# set both here and in PS_IMAGE of scripts/openemr-test/powersync/up.sh, rebuild, and check
# /probes/liveness.
FROM journeyapps/powersync-service:1.31.1@sha256:c08305a4f413291589de54b1b0ab08dcf41cac8eeb6bb07c81713271f65db62d

# Switch to root for setup
USER root

# curl for health checks; psql for setup-database.sh (starter stack only).
# The upstream image moved from Debian to Alpine (late 2026): support both.
RUN if command -v apk >/dev/null 2>&1; then \
      apk add --no-cache curl postgresql-client; \
    else \
      apt-get update && apt-get install -y --no-install-recommends curl postgresql-client \
      && rm -rf /var/lib/apt/lists/*; \
    fi

# Create config directory
RUN mkdir -p /config

# Copy configuration files (sync-rules only - config.yaml is generated at runtime)
COPY config/sync-rules.yaml /config/sync-rules.yaml
COPY custom-functions/ /config/custom-functions/

# Copy and setup entrypoint script
COPY entrypoint.sh /entrypoint.sh
COPY setup-database.sh /setup-database.sh
# Optional storage compaction, run by hand or on a schedule (see the script's header).
COPY compact.sh /compact.sh
RUN chmod +x /entrypoint.sh /setup-database.sh /compact.sh

# Set environment variable to point to config
ENV POWERSYNC_CONFIG_PATH=/config/config.yaml

# Expose ports
EXPOSE 6061 6062

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=40s --retries=3 \
  CMD curl -f http://localhost:6061/probes/liveness || exit 1

# Use entrypoint to generate config from DATABASE_URL then start PowerSync
ENTRYPOINT ["/entrypoint.sh"]
