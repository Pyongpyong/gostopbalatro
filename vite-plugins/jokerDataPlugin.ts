import type { Plugin, Connect } from "vite";
import { promises as fs } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const JOKERS_PATH = fileURLToPath(new URL("../src/data/jokers.json", import.meta.url));

function readBody(req: Connect.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => (body += chunk));
    req.on("end", () => resolve(body));
    req.on("error", reject);
  });
}

/**
 * 조커 에디터(#jokers, src/editor/JokerEditorPage.ts) 전용 개발 서버 API.
 * 브라우저는 파일시스템에 쓸 수 없으므로, Vite 개발 서버 프로세스(Node)가
 * 대신 src/data/jokers.json을 읽고 쓴다 — `npm run dev`로 띄운 상태에서만
 * 동작하며, 정적 빌드(vite build)에는 포함되지 않는다.
 */
export function jokerDataPlugin(): Plugin {
  return {
    name: "joker-data-api",
    configureServer(server) {
      server.middlewares.use("/api/jokers", async (req, res) => {
        if (req.method === "GET") {
          try {
            const content = await fs.readFile(JOKERS_PATH, "utf-8");
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(content);
          } catch (err) {
            res.statusCode = 500;
            res.end(JSON.stringify({ ok: false, error: String(err) }));
          }
          return;
        }

        if (req.method === "POST") {
          try {
            const body = await readBody(req);
            const parsed = JSON.parse(body);
            if (!Array.isArray(parsed)) throw new Error("최상위는 배열이어야 합니다");

            const ids = new Set<string>();
            for (const joker of parsed) {
              if (!joker || typeof joker.id !== "string" || !joker.id.trim()) {
                throw new Error("모든 조커는 비어있지 않은 id가 있어야 합니다");
              }
              if (ids.has(joker.id)) throw new Error(`id가 중복됩니다: ${joker.id}`);
              ids.add(joker.id);
            }

            await fs.mkdir(path.dirname(JOKERS_PATH), { recursive: true });
            await fs.writeFile(JOKERS_PATH, JSON.stringify(parsed, null, 2) + "\n", "utf-8");

            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ ok: true, count: parsed.length }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader("Content-Type", "application/json; charset=utf-8");
            res.end(JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }));
          }
          return;
        }

        res.statusCode = 405;
        res.end("Method Not Allowed");
      });
    },
  };
}
