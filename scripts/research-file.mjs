import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * The research editor's file (dev server only; `npm run research`): reads and writes the draft
 * research tree, docs/research-tree.json (src/research-editor/model.ts). Not part of the build.
 */
export function researchFile() {
  const file = path.resolve(__dirname, "../docs/research-tree.json");
  return {
    name: "vamps-research-file",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use("/__research", (req, res) => {
        const send = (code, body) => {
          res.statusCode = code;
          res.setHeader("Content-Type", "application/json");
          res.end(typeof body === "string" ? body : JSON.stringify(body));
        };
        if (req.method === "GET")
          return fs.existsSync(file)
            ? send(200, fs.readFileSync(file, "utf8"))
            : send(404, { error: "no draft yet" });
        if (req.method !== "PUT") return send(405, { error: "GET or PUT" });
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          try {
            const draft = JSON.parse(body);
            fs.writeFileSync(file, `${JSON.stringify(draft, null, 2)}\n`);
            send(200, { ok: true });
          } catch (err) {
            send(400, { error: String(err) });
          }
        });
      });
    },
  };
}
