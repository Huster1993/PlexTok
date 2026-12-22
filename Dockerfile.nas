# 极速 NAS 部署镜像：直接使用本地已编译好的 dist 静态产物，无需在 NAS 上拉取 npm 依赖
FROM nginx:alpine

COPY dist /usr/share/nginx/html
COPY docker/nginx.conf.template /etc/nginx/templates/plextok.conf.template
COPY docker/entrypoint.sh /docker-entrypoint-plextok.sh
RUN chmod +x /docker-entrypoint-plextok.sh

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/health || exit 1

ENTRYPOINT ["/docker-entrypoint-plextok.sh"]
CMD ["nginx", "-g", "daemon off;"]
