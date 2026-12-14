// Owner: Denys Stepanenko (@ezpectus)
// Files: src/app.ts
import { readFileSync } from "node:fs";
import express from "express";
import swaggerUi from "swagger-ui-express";
import { errorHandler } from "./http/error-handler";
import { buildRouter } from "./http/routes";

const openapiDocument = JSON.parse(readFileSync("openapi.json", "utf-8"));

export function createApp() {
  const app = express();
  app.use(express.json());
  app.get("/health", (_req, res) => {
    res.json({ status: "ok" });
  });
  app.use("/api", buildRouter());
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapiDocument));
  app.get("/openapi.json", (_req, res) => {
    res.json(openapiDocument);
  });
  // JSON-404 для невідомих маршрутів: без цього express відповідав
  // HTML-сторінкою, ламаючи єдиний формат помилок {error: CODE} (inc-012).
  app.use((_req, res) => {
    res.status(404).json({ error: "NOT_FOUND" });
  });
  app.use(errorHandler);
  return app;
}
