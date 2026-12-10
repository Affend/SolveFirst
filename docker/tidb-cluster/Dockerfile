# TiDB cluster for production, on Alpine: one image per component (PD, TiKV, TiDB).
#   docker build --target pd   ...   placement driver: cluster metadata and scheduling
#   docker build --target tikv ...   storage
#   docker build --target tidb ...   SQL layer (MySQL protocol)
# PingCAP publishes these images only on Rocky Linux, so each stage copies the official binary
# into Alpine. The binaries are linked against glibc:
# - PD and TiDB (Go) run on musl through gcompat.
# - TiKV (Rust and C++) needs glibc symbols that gcompat does not have (e.g. __res_init). It
#   runs with the glibc libraries it was built against, copied from the official image into
#   /opt/glibc. Only tikv-server uses them; the rest of the image stays on musl.
# Every component runs as the unprivileged user "tidb".
ARG TIDB_VERSION=v8.5.8
ARG ALPINE_VERSION=3.24

FROM pingcap/pd:${TIDB_VERSION} AS official-pd
FROM pingcap/tikv:${TIDB_VERSION} AS official-tikv
FROM pingcap/tidb:${TIDB_VERSION} AS official-tidb

# The shared libraries of tikv-server (from ldd), and the glibc loader as /opt/glibc/ld.so.
FROM official-tikv AS tikv-glibc
RUN mkdir -p /opt/glibc \
    && for lib in $(ldd /tikv-server | grep -o '/[^ ]*'); do cp -L "$lib" /opt/glibc/; done \
    && cp -L /lib64/libnss_dns.so.2 /lib64/libnss_files.so.2 /opt/glibc/ \
    && mv /opt/glibc/ld-linux-*.so.* /opt/glibc/ld.so

FROM alpine:${ALPINE_VERSION} AS base
RUN apk add --no-cache gcompat tzdata \
    && addgroup -S -g 10002 tidb \
    && adduser -S -D -H -u 10002 -G tidb tidb \
    && mkdir -p /data \
    && chown tidb:tidb /data
WORKDIR /data
USER tidb

FROM base AS pd
COPY --from=official-pd /pd-server /pd-ctl /usr/local/bin/
COPY pd.toml /etc/pd/pd.toml
VOLUME /data
# 2379: client API (TiKV, TiDB, health check). 2380: peer traffic between PD members.
EXPOSE 2379 2380
ENTRYPOINT ["/usr/local/bin/pd-server"]

FROM base AS tikv
COPY --from=tikv-glibc /opt/glibc /opt/glibc
COPY --from=official-tikv /tikv-server /tikv-ctl /usr/local/bin/
# glibc reads this file to resolve host names (pd, tikv). musl ignores it.
COPY --chmod=644 nsswitch.conf /etc/nsswitch.conf
VOLUME /data
# 20160: data traffic from TiDB. 20180: status API (health check, metrics).
EXPOSE 20160 20180
ENTRYPOINT ["/opt/glibc/ld.so", "--library-path", "/opt/glibc", "/usr/local/bin/tikv-server"]

# TiDB keeps no data of its own (the data is in TiKV), so this stage has no volume.
FROM base AS tidb
COPY --from=official-tidb /tidb-server /usr/local/bin/tidb-server
COPY --chmod=755 tidb-entrypoint.sh /usr/local/bin/tidb-entrypoint.sh
COPY tidb.toml /etc/tidb/tidb.toml
# 4000: MySQL protocol. 10080: status API (health check).
EXPOSE 4000 10080
ENTRYPOINT ["/usr/local/bin/tidb-entrypoint.sh"]
