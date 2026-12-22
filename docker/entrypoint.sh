#!/bin/sh
set -eu

PLEX_URL="${PLEX_URL:-}"
PLEX_TOKEN="${PLEX_TOKEN:-}"
PLEX_NAME="${PLEX_NAME:-}"
PLEX_PROXY="${PLEX_PROXY:-false}"

# Strip trailing slash from PLEX_URL
PLEX_URL_CLEAN=$(printf '%s' "$PLEX_URL" | sed 's:/*$::')

# Escape single quotes for JS string literals
js_escape() {
  printf '%s' "$1" | sed "s/\\\\/\\\\\\\\/g; s/'/\\\\'/g"
}

PROXY_ENABLED="false"
PROXY_BLOCK=""

if [ "$PLEX_PROXY" = "true" ] && [ -n "$PLEX_URL_CLEAN" ]; then
  PROXY_ENABLED="true"
  PROXY_BLOCK="location /plex-proxy/ {
        proxy_pass ${PLEX_URL_CLEAN}/;
        proxy_http_version 1.1;
        proxy_buffering off;
        proxy_request_buffering off;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
        proxy_set_header Host \$proxy_host;
        proxy_set_header Range \$http_range;
        proxy_set_header If-Range \$http_if_range;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }"
fi

# Generate runtime-config.js
cat <<EOF > /usr/share/nginx/html/runtime-config.js
window.__PLEXTOK_CONFIG__ = {
  defaultServerUrl: '$(js_escape "$PLEX_URL_CLEAN")',
  defaultToken: '$(js_escape "$PLEX_TOKEN")',
  defaultServerName: '$(js_escape "$PLEX_NAME")',
  proxyEnabled: ${PROXY_ENABLED}
};
EOF

# Render Nginx site config
awk -v block="$PROXY_BLOCK" '{
  gsub("__PLEX_PROXY_BLOCK__", block);
  print;
}' /etc/nginx/templates/plextok.conf.template > /etc/nginx/conf.d/default.conf

exec "$@"
