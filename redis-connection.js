import Redis from "ioredis";

function createRedisConnection() {
  return new Redis({
    host: "localhost",
    port: 6379,
  });
}

// we will create two redis connections, one for publishing and one for subscribing
export const publisher = createRedisConnection();
export const subscriber = createRedisConnection();
// we can also export the redis connection if we want to use it for other purposes like storing the state in redis instead of in memory
// for read and write operations
export const redis = createRedisConnection();
