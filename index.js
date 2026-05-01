import http from "node:http";
import path from "node:path";

import express from "express";
import { Server } from "socket.io";
import { publisher, subscriber, redis } from "./redis-connection.js";

const CHECKBOX_COUNT = 100;
const CHECKBOX_STATE_KEY = "checkbox-state";

const reateLimitingHashMap = new Map();

// create in memory store for checkbox states
// when new user joins they can get the current state of all checkboxes
// which means whenever server starts all checkboxes will be unchecked, and when user checks/unchecks a checkbox the state will be updated and broadcasted to all users.
/**
    const state = {
        checkboxes: new Array(CHECKBOX_COUNT).fill(false),
    };
    // commenting out as we are moving to redis for state management
*/
// this is the single source of truth for checkbox states
// but this state is on the individual server, so if we have multiple instances of the server running, then other servers will not have the updated state, so we need to use redis to sync the state accross all servers, so whenever there is a change in checkbox state, we will publish it to redis and all servers will subscribe to that channel and update their state accordingly and broadcast it to all users.
// redis will act as a single source of truth for checkbox states, and all servers will subscribe to the changes in checkbox states and update their state accordingly and broadcast it to all users, so that all users will have the same state of checkboxes regardless of which server they are connected to.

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
      //   state.checkboxes[index] = checked; // as we are moving to redis for state management, we will not update state here.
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

      // rate limit logic
      const lastOperationTime = reateLimitingHashMap.get(socket.id);
      if (lastOperationTime) {
        const currentTime = Date.now();
        const timeElapsed = currentTime - lastOperationTime;
        if (timeElapsed < 5000) {
          socket.emit("server:limit:error", {
            error: `please wait for ${5000 - timeElapsed}`,
          });
          return;
        }
      }
      reateLimitingHashMap.set(socket.id, Date.now());

      // now we will move the state management to redis, so even if new server instance comes up, it will get the updated state from redis
      const existingState = await redis.get(CHECKBOX_STATE_KEY);
      if (existingState) {
        const remoteData = JSON.parse(existingState);
        remoteData[data.index] = data.checked;
        await redis.set(CHECKBOX_STATE_KEY, JSON.stringify(remoteData));
      } else {
        // if there is no existing state in redis, then we will create a new state with all checkboxes unchecked means
        await redis.set(
          CHECKBOX_STATE_KEY,
          JSON.stringify(new Array(CHECKBOX_COUNT).fill(false)),
        );
      }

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

  app.get("/checkboxes", async (req, res) => {
    // res.json({ checkboxState: state.checkboxes });
    // now we will get the state from redis and send it to client
    const existingState = await redis.get(CHECKBOX_STATE_KEY);
    if (existingState) {
      const remoteData = JSON.parse(existingState);
      return res.json({ checkboxState: remoteData });
    }
    return res.json({ checkboxState: new Array(CHECKBOX_COUNT).fill(false) });
  });

  server.listen(PORT, () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

main();
