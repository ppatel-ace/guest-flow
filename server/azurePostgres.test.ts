import test from "node:test";
import assert from "node:assert/strict";
import {
  isAzureDatabaseHost,
  resolveAppSsl,
  resolveDbAuthMode,
  resolveSessionSsl,
} from "./azurePostgres";

test("database auth stays on the password path unless azure-identity is selected", () => {
  assert.equal(resolveDbAuthMode({}), "password");
  assert.equal(resolveDbAuthMode({ DB_AUTH_MODE: "password" }), "password");
  assert.equal(resolveDbAuthMode({ DB_AUTH_MODE: "azure-identity" }), "azure-identity");
  assert.throws(() => resolveDbAuthMode({ DB_AUTH_MODE: "entra" }), /DB_AUTH_MODE/);
});

test("verify-full is the default only for Azure Database hosts", () => {
  assert.equal(isAzureDatabaseHost("psql-ace-dev.postgres.database.usgovcloudapi.net"), true);
  assert.equal(isAzureDatabaseHost("db.internal"), false);
  assert.deepEqual(
    resolveAppSsl("psql-ace-dev.postgres.database.usgovcloudapi.net", null, false, false),
    { rejectUnauthorized: true },
  );
  assert.equal(resolveAppSsl("db.internal", null, false, false), "require");
  assert.equal(resolveAppSsl("localhost", null, true, false), false);
  assert.equal(
    resolveAppSsl("psql-ace-dev.postgres.database.usgovcloudapi.net", "disable", false, false),
    false,
  );
  assert.deepEqual(
    resolveSessionSsl("psql-ace-dev.postgres.database.usgovcloudapi.net", null, false),
    { rejectUnauthorized: true },
  );
  assert.deepEqual(resolveSessionSsl("db.internal", null, false), { rejectUnauthorized: false });
});
