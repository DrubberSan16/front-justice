import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";

// Both production deployers call npm run build in the Nginx checkout.
if (process.platform === "linux" && realpathSync(".") === "/var/www/front") {
  execFileSync("python3", ["scripts/publish_frontend.py"], { stdio: "inherit" });
} else {
  const { build } = await import("vite");
  await build();
}
