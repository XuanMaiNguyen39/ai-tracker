// Writes generated/tools.json, which research.py copies into each agent. Run: npm run agents:tools
import { writeFileSync } from "node:fs";
import { toolFile } from "./submissions.ts";
writeFileSync(new URL("../../generated/tools.json", import.meta.url), JSON.stringify(toolFile(), null, 1) + "\n");
