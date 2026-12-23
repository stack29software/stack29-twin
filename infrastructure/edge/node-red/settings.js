module.exports = {
  credentialSecret: process.env.CREDENTIAL_SECRET,
  mqttReconnectTime: 2000,
  flowFilePretty: true,
  logging: { console: { level: "info" } },
};
