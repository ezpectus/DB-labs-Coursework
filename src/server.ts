// Owner: Denys Stepanenko (@ezpectus)
// Files: src/server.ts
import { existsSync } from "node:fs";
import { createApp } from "./app";

if (existsSync(".env")) {
  process.loadEnvFile();
}

const port = Number(process.env.PORT ?? 3000);

createApp().listen(port, () => {
  console.log(`fooddelivery api listening on :${port}`);
});
