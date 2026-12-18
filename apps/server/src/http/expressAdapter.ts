import path from "node:path";
import fs from "node:fs";
import express, { type Express, type Request, type Response, type NextFunction } from "express";
import { sendApiResponse, toApiRequest } from "./adapterUtils";
import type { Dispatch } from "./dispatch";

export interface ExpressOptions {
  dispatch: Dispatch;
  webDist?: string;
  trustProxy?: boolean;
  allowedOrigins: string[];
}

export function createExpressApp({
  dispatch,
  webDist,
  trustProxy,
  allowedOrigins,
}: ExpressOptions): Express {
  const app = express();
  app.disable("x-powered-by");
  if (trustProxy) app.set("trust proxy", 1);
  app.use("/api", (req, res, next) => {
    const origin = req.headers.origin;
    console.log("[CORS CHECK]", {
      origin,
      allowedOrigins,
    });

    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader("Access-Control-Allow-Methods", "GET, HEAD, POST, PUT, PATCH, DELETE, OPTIONS");
      res.setHeader(
        "Access-Control-Allow-Headers",
        req.headers["access-control-request-headers"] ?? "Content-Type, Authorization"
      );
      res.setHeader("Vary", "Origin");
    }

    if (req.method === "OPTIONS") {
      if (!origin || !allowedOrigins.includes(origin)) {
        return res.sendStatus(403);
      }
      return res.sendStatus(204);
    }

    next();
  });

  app.use("/api", express.json({ limit: "100kb" }));

  // Body-parser failures (bad JSON, too large) become the same JSON error envelope as everything else.
  app.use("/api", (err: { type?: string }, _req: Request, res: Response, next: NextFunction) => {
    if (!err) return next();
    const tooLarge = err.type === "entity.too.large";
    res.status(tooLarge ? 413 : 400).json({
      error: { code: tooLarge ? "PAYLOAD_TOO_LARGE" : "VALIDATION_ERROR", message: tooLarge ? "Request body is too large" : "Request body is not valid JSON" },
    });
  });

  app.all("/api/*", async (req, res) => {
    sendApiResponse(res, await dispatch(toApiRequest(req)));
  });

  if (webDist && fs.existsSync(path.join(webDist, "index.html"))) {
    app.use(express.static(webDist, { index: false, maxAge: "1h" }));
    app.get("*", (_req, res) => res.sendFile(path.join(webDist, "index.html")));
  }
  return app;
}
