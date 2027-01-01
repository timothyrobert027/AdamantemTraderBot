// The page is the same template the Python version uses; without embedded data it polls /data.
import { copyFileSync, mkdirSync } from "node:fs";
mkdirSync("public", { recursive: true });
copyFileSync("../src/papersquad/dashboard.html", "public/index.html");
