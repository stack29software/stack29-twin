FROM node:22.20.0-bookworm-slim AS bridge
WORKDIR /app
COPY generated/ws node_modules/ws
COPY bridge.mjs .
USER node
CMD ["node","bridge.mjs"]

FROM ghcr.io/autonomy-logic/openplc-runtime:v4.3.2 AS plc
WORKDIR /workdir
COPY generated/program core/generated
COPY modbus.json core/src/drivers/plugins/python/modbus_master/modbus_master.json
RUN sed -n '/^modbus_master,/s/,0,0,/,1,0,/p' plugins_default.conf > plugins.conf && \
    make -j3 -f scripts/Makefile.strucpp && mv build/new_libplc.so build/libplc_cell.so
COPY engineering.py .
CMD ["./venvs/runtime/bin/python3", "engineering.py"]
