import { db } from "../../server/src/config.js";

const target = new URL(process.env.DATABASE_URL ?? "postgresql://invalid");
if (process.env.TEST_DATABASE !== "1" || target.hostname !== "127.0.0.1" || target.pathname !== "/twiggy_ci") {
  throw new Error("The browser fixture requires the isolated loopback twiggy_ci database.");
}
try {
  await db.restaurant.update({ where: { id: "R001" }, data: { isOpen: true, openHours: "00:00-24:00" } });
} finally {
  await db.$disconnect();
}
