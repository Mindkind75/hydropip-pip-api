import assert from "node:assert/strict";
import { Client } from "pg";
import { databaseOptions } from "./databaseTls.js";

for (const query of ["sslmode=disable", "ssl=no-verify", "sslmode=require&sslrootcert=ignored", "ssl=false&sslmode=prefer", "sslmode=verify-ca"]) {
  const options = databaseOptions({
    DATABASE_URL: "postgres://tester:fictional%23password@db.example.test:5432/test?application_name=pip&" + query,
    PIP_DATABASE_SSL: "false",
    NODE_ENV: "production"
  });
  const client = new Client(options);
  assert.equal(client.ssl.rejectUnauthorized, true);
  assert.equal(client.ssl.minVersion, "TLSv1.2");
  assert.equal(client.host, "db.example.test");
  assert.equal(client.password, "fictional#password");
  assert.equal(client.connectionParameters.application_name, "pip");
}
const render = new Client(databaseOptions({DATABASE_URL:"postgresql://tester@dpg-123abc-a/test", RENDER:"true"}));
assert.equal(render.host, "dpg-123abc-a.ohio-postgres.render.com");
assert.equal(render.ssl.rejectUnauthorized, true);
const test = { DATABASE_URL: "postgres://tester@localhost/test", NODE_ENV: "test", PIP_DATABASE_SSL: "false" };
assert.equal(databaseOptions(test).ssl, false);
assert.equal(databaseOptions({...test, NODE_ENV: "production"}).ssl.rejectUnauthorized, true);
assert.equal(databaseOptions({...test, DATABASE_URL:"postgres://db.example.test/test"}).ssl.rejectUnauthorized, true);
assert.equal(databaseOptions({...test, NODE_ENV:"production", PIP_DATABASE_CA_PEM:"a\\nb"}).ssl.ca, "a\nb");
assert.throws(() => databaseOptions({...test, DATABASE_URL:"postgres://localhost/test?host=elsewhere"}));
assert.throws(() => databaseOptions({ DATABASE_URL:"postgres://127.0.0.1/test" }));
console.log("PASS pg uses verified TLS even with URL overrides. Only explicit local test and development connections can opt out.");
