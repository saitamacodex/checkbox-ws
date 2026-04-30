import http from "node:http";
import path from "node:path";

import express from "express";
import { Server } from "socket.io";

const CHECKBOX_COUNT = 100;

// create in memory store for checkbox states
// when new user joins they can get the current state of all checkboxes
const state = {
  checkboxes: new Array(CHECKBOX_COUNT).fill(false),
  // which means whenever server starts all checkboxes will be unchecked, and when user checks/unchecks a checkbox the state will be updated and broadcasted to all users.
};

async function main() {
  const PORT = process.env.PORT ?? 8080;

  const app = express();
  const server = http.createServer(app);

  const io = new Server();
  io.attach(server);

  // socket io handlers
  io.on("connection", (socket) => {
    console.log(`Socket connected`, { id: socket.id });

    socket.on("client:checkbox:change", (data) => {
      io.emit("server:checkbox:change", data);
      state.checkboxes[data.index] = data.checked;
    });
  });

  // express handlers
  app.use(express.static(path.resolve("./public")));
  app.get("/health", (req, res) => {
    res.json({ healthy: "OK" });
  });
  app.get("/checkboxes", (req, res) => {
    res.json({ checkboxState: state.checkboxes });
  });

  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

main();
