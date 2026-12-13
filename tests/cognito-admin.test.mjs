import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { mapCognitoUser, matchesCognitoUser, readCognitoAttribute } from "../src/features/cognito-admin/model.ts";
import { parseCreateCognitoUserInput, parseDeleteCognitoUserInput, parsePatchCognitoUserInput } from "../src/features/cognito-admin/input.ts";
import { getRegisteredDatabaseProjects } from "../src/features/database-explorer/registry.ts";

test("normaliza atributos e estado do usuário Cognito", () => {
  const user = mapCognitoUser({
    Username: "abc-123",
    Attributes: [
      { Name: "email", Value: "cliente@example.com" },
      { Name: "email_verified", Value: "true" },
    ],
    UserStatus: "CONFIRMED",
    Enabled: true,
    UserCreateDate: new Date("2026-11-01T10:00:00.000Z"),
    UserLastModifiedDate: new Date("2026-11-02T11:00:00.000Z"),
  });

  assert.equal(user.username, "abc-123");
  assert.equal(user.email, "cliente@example.com");
  assert.equal(user.emailVerified, true);
  assert.equal(user.status, "CONFIRMED");
  assert.equal(user.enabled, true);
  assert.equal(user.createdAt, "2026-11-01T10:00:00.000Z");
});

test("atributo ausente e busca são tratados sem expor outros campos", () => {
  assert.equal(readCognitoAttribute([{ Name: "sub", Value: "privado" }], "email"), null);
  const user = mapCognitoUser({ Username: "user-1", Attributes: [], UserStatus: "FORCE_CHANGE_PASSWORD", Enabled: false });
  assert.equal(user.email, null);
  assert.equal(user.emailVerified, false);
  assert.equal(user.enabled, false);
  assert.equal(matchesCognitoUser(user, "change_password"), true);
  assert.equal(matchesCognitoUser(user, "cliente@example.com"), false);
});

test("valida e normaliza comandos administrativos", () => {
  assert.deepEqual(
    parseCreateCognitoUserInput({ targetId: "oficina-mais", email: " Cliente@Example.com " }),
    { targetId: "oficina-mais", email: "cliente@example.com" },
  );
  assert.deepEqual(
    parsePatchCognitoUserInput({ action: "set-enabled", targetId: "oficina-mais", username: "user-1", enabled: false }),
    { action: "set-enabled", targetId: "oficina-mais", username: "user-1", enabled: false },
  );
  assert.deepEqual(
    parseDeleteCognitoUserInput({ targetId: "oficina-mais", username: "user-1" }),
    { targetId: "oficina-mais", username: "user-1" },
  );
});

test("bloqueia projeto, ação e senha inválidos antes do SDK", () => {
  assert.throws(() => parseCreateCognitoUserInput({ targetId: "arn:aws:iam::admin", email: "a@example.com" }), /Projeto inválido/);
  assert.throws(() => parsePatchCognitoUserInput({ action: "delete-pool", targetId: "oficina-mais", username: "user-1" }), /Ação administrativa inválida/);
  assert.throws(() => parsePatchCognitoUserInput({ action: "set-password", targetId: "oficina-mais", username: "user-1", password: "curta", permanent: true }), /pelo menos 8/);
  assert.throws(() => parseDeleteCognitoUserInput({ targetId: "oficina-mais", username: "" }), /Informe o usuário/);
});

test("organiza Authentication pelo mesmo projeto e database do explorador", () => {
  const projects = getRegisteredDatabaseProjects().projects;
  assert.deepEqual(projects.map((project) => [project.id, project.databaseName]), [
    ["ph-outlet", "prodexy_ph_outlet"],
    ["oficina-mais", "prodexy_oficina_mais"],
    ["espaco-soni", "prodexy_espaco_soni"],
  ]);

  const registrySource = readFileSync(
    new URL("../src/features/cognito-admin/registry.ts", import.meta.url),
    "utf8",
  );
  assert.match(registrySource, /projectId: "ph-outlet"[\s\S]*poolScope: "shared-dedicated"/);
  assert.match(registrySource, /projectId: "oficina-mais"[\s\S]*poolScope: "product"/);
  assert.match(registrySource, /projectId: "espaco-soni"[\s\S]*poolId: "us-east-1_X8bWl2y2H"[\s\S]*poolScope: "project"/);
  assert.match(registrySource, /from "\.\.\/database-explorer\/registry"/);
});

test("usuário criado pelo administrador nasce com e-mail verificado", () => {
  const serverSource = readFileSync(new URL("../src/features/cognito-admin/server.ts", import.meta.url), "utf8");
  assert.match(serverSource, /AdminCreateUserCommand\(\{[\s\S]*\{ Name: "email_verified", Value: "true" \}[\s\S]*DesiredDeliveryMediums/);
});
