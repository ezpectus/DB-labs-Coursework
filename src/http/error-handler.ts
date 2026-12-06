// Owner: Denys Stepanenko (@ezpectus)
// Files: src/http/error-handler.ts
import type { ErrorRequestHandler } from "express";
import { AppError } from "../domain/app-error";

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.code });
    return;
  }
  res.status(500).json({ error: "INTERNAL_ERROR" });
};
