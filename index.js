import http from "node:http";
import path from "node:path";

import express from "express";
import { Server } from "socket.io";
import { publisher, subscriber } from "./redis-connection.js";

const CHECKBOX_COUNT = 100;

// create in memory store for checkbox states
// when new user joins they can get the current state of all checkboxes
const state = {
  checkboxes: new Array(CHECKBOX_COUNT).fill(false),
  // which means whenever server starts all checkboxes will be unchecked, and when user checks/unchecks a checkbox the state will be updated and broadcasted to all users.
};
// this is the single source of truth for checkbox states
// but this state is on the individual server, so if we have multiple instances of the server running, then other servers will not have the updated state, so we need to use redis to sync the state accross all servers, so whenever there is a change in checkbox state, we will publish it to redis and all servers will subscribe to that channel and update their state accordingly and broadcast it to all users.

// **************************************************************************
// this is the main function which will start the server and handle all the logic
async function main() {
  const PORT = process.env.PORT ?? 8080;

  const app = express();
  const server = http.createServer(app);

  const io = new Server();
  io.attach(server);

  // whenever server starts subscribe to this channel
  // which was published
  // internal-server:checkbox:change
  await subscriber.subscribe("internal-server:checkbox:change");
  // whenever there is a message on this channel, we will get the data and broadcast it to all users and update the state
  subscriber.on("message", (channel, message) => {
    if (channel === "internal-server:checkbox:change") {
      const { index, checked } = JSON.parse(message);
      // update the state and broadcast it to all users
      state.checkboxes[index] = checked;
      // broadcast it to all users
      io.emit("server:checkbox:change", { index, checked });
    }
  });

  // socket io handlers
  // socket connections from user
  io.on("connection", (socket) => {
    console.log(`Socket connected`, { id: socket.id });

    socket.on("client:checkbox:change", async (data) => {
      // below we are sending back to client and storing the state
      // io.emit("server:checkbox:change", data);
      // state.checkboxes[data.index] = data.checked;

      // now we have introduced redis, so we will just relay it to the redis server (publish it to server) and the redis server will take care of broadcasting it to all users and updating the state
      await publisher.publish(
        "internal-server:checkbox:change",
        JSON.stringify(data),
      );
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
