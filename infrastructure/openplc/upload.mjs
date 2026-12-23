import { request } from "node:https";
import { readFileSync, readdirSync } from "node:fs";
import { setTimeout as wait } from "node:timers/promises";
import { zipSync } from "fflate";

// Trust only the certificate read from this Compose service by pnpm plc:up.
export async function download(files, include) {
  const ca = readFileSync(process.env.PLC_CERT_FILE || ".env.cert");
  const port = Number(process.env.PLC_API_PORT || 8443);
  let token;
  function api(path, body, type = "application/json") {
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: "127.0.0.1",
          port,
          ca,
          path: "/api/" + path,
          method: body ? "POST" : "GET",
          signal: AbortSignal.timeout(6000),
          headers: {
            ...(token && { Authorization: "Bearer " + token }),
            ...(body && {
              "Content-Type": type,
              "Content-Length": Buffer.byteLength(body),
            }),
          },
        },
        (res) => {
          let data = "";
          res.setEncoding("utf8");
          res.on("data", (chunk) => {
            data += chunk;
          });
          res.on("error", reject);
          res.on("end", () => {
            if (res.statusCode !== 200)
              return reject(
                Error("OpenPLC " + path + " returned HTTP " + res.statusCode),
              );
            try {
              resolve(JSON.parse(data));
            } catch {
              reject(Error("Invalid OpenPLC response"));
            }
          });
        },
      );
      req.on("error", reject);
      req.end(body);
    });
  }
  const archive = Object.create(null);
  for (const [name, value] of Object.entries(files))
    archive[name] = Buffer.from(value);
  for (const path of readdirSync(include, {
    recursive: true,
    withFileTypes: true,
  })) {
    if (!path.isFile()) continue;
    const file = path.parentPath + "/" + path.name;
    archive[
      "strucpp_runtime/include/" +
        file.slice(include.length + 1).replaceAll("\\", "/")
    ] = readFileSync(file);
  }
  archive["conf/modbus_master.json"] = readFileSync("modbus.json");
  const boundary = "----IC01OpenPLC";
  const body = Buffer.concat([
    Buffer.from(
      "--" +
        boundary +
        '\r\nContent-Disposition: form-data; name="file"; filename="program.zip"\r\nContent-Type: application/zip\r\n\r\n',
    ),
    zipSync(archive, { level: 1 }),
    Buffer.from("\r\n--" + boundary + "--\r\n"),
  ]);
  token = (
    await api(
      "login",
      JSON.stringify({
        username: "stack29",
        password: readFileSync(".env.engineer", "utf8").trim(),
      }),
    )
  ).access_token;
  if (!token) throw Error("OpenPLC login failed");
  const lease = await fetch(
    "http://127.0.0.1:" + (process.env.PLC_PORT || 9082) + "/available",
    { signal: AbortSignal.timeout(1500), redirect: "error" },
  );
  if (lease.status !== 204)
    throw Error(
      "Rack busy or out of date. Close other PLC tabs and check pnpm plc:up.",
    );
  const response = await api(
    "upload-file",
    body,
    "multipart/form-data; boundary=" + boundary,
  );
  if (response.UploadFileFail || response.CompilationStatus !== "COMPILING")
    throw Error(
      "OpenPLC rejected the project. " +
        (response.UploadFileFail || "Check for another download."),
    );
  for (let i = 0; i < 90; i++) {
    await wait(500);
    const build = await api("compilation-status");
    if (build.status === "FAILED")
      throw Error(
        "Native compilation failed. " +
          build.logs
            ?.filter((x) => /error:/i.test(x))
            .join(" ")
            .slice(0, 300),
      );
    if (build.status !== "SUCCESS") continue;
    for (let j = 0; j < 12; j++) {
      const start = await api("start-plc");
      if (/^START:(OK|ERROR_ALREADY_RUNNING)/.test(start.status)) {
        for (let k = 0; k < 20; k++) {
          await wait(300);
          const health = await fetch(
            "http://127.0.0.1:" + (process.env.PLC_PORT || 9082) + "/health",
            { signal: AbortSignal.timeout(1200) },
          );
          if (health.ok) return;
        }
        throw Error(
          "Program compiled but the rack did not reconnect. Check the Modbus configuration.",
        );
      }
      if (!/BUSY|TRANSITION/.test(start.status))
        throw Error("Cannot start OpenPLC. " + start.status);
      await wait(400);
    }
    break;
  }
  throw Error("OpenPLC timed out. Check its status before retrying.");
}
