# TiDB for local development, on Alpine.
# PingCAP publishes TiDB images only on Rocky Linux, so this file copies the tidb-server binary
# from the official image into Alpine. The binary is linked against glibc: gcompat provides it.
# unistore keeps all data in one process (no PD or TiKV), which is enough for development.
ARG TIDB_VERSION=v8.5.8
FROM pingcap/tidb:${TIDB_VERSION} AS official

FROM alpine:3.24
RUN apk add --no-cache gcompat \
    && mkdir -p /data /etc/tidb
COPY --from=official /tidb-server /usr/local/bin/tidb-server
COPY init.sql /etc/tidb/init.sql

# 4000: MySQL protocol. 10080: status API (used by the health check).
EXPOSE 4000 10080
VOLUME /data
ENTRYPOINT ["/usr/local/bin/tidb-server"]
CMD ["--store=unistore", "--path=/data", "--initialize-sql-file=/etc/tidb/init.sql"]
