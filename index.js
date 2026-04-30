import http from "node:http";
import path from "node:path";

import express from "express";
import { Server } from "socket.io";

async function main() {
  const PORT = process.env.PORT ?? 8080;

  const app = express();
  const server = http.createServer(app);

  const io = new Server();
  io.attach(server);

  // express handlers
  app.use(express.static(path.resolve("./public")));
  app.get("/health", (req, res) => {
    res.json({ healthy: "OK" });
  });

  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

main();
