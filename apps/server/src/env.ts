import fs from "node:fs";
import path from "node:path";

/** Parses KEY=VALUE lines (comments, blank lines and surrounding quotes handled). */
export function parseEnvFile(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq < 1) continue;
    const key = line.slice(0, eq).trim();
    let value = line.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) value = value.slice(1, -1);
    out[key] = value;
  }
  return out;
}

/**
 * Loads the nearest .env (current folder or up to three parents) into process.env.
 * Real environment variables win over the file. Returns the path used, if any.
 */
export function loadDotEnv(startDir = process.cwd(), env: NodeJS.ProcessEnv = process.env): string | null {
  let dir = startDir;
  for (let i = 0; i < 4; i++) {
    const file = path.join(dir, ".env");
    if (fs.existsSync(file)) {
      for (const [k, v] of Object.entries(parseEnvFile(fs.readFileSync(file, "utf8")))) if (env[k] === undefined) env[k] = v;
      return file;
    }
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return null;
}
