import "dotenv/config";
import { buildApp } from "./app.js";
async function start() {
  const port = Number(process.env.PORT || 3000);
  const app = await buildApp();
  await app.listen({ port, host: "0.0.0.0" });
  console.log("CampusFlow API listening on http://localhost:" + port + "/docs");
}
start();
