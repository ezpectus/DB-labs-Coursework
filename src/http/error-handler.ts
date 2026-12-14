// Owner: Denys Stepanenko (@ezpectus)
// Files: src/http/error-handler.ts
import type { ErrorRequestHandler } from "express";
import { AppError } from "../domain/app-error";

// body-parser кидає SyntaxError з type=entity.parse.failed на битому JSON —
// це помилка КЛІЄНТА (400), не сервера. Без цієї гілки кривий JSON
// відповідався 500 INTERNAL_ERROR (inc-012).
interface BodyParserError {
  type?: string;
  status?: number;
}

function isBodyParserError(error: unknown): error is BodyParserError {
  return (
    typeof error === "object" &&
    error !== null &&
    typeof (error as BodyParserError).type === "string" &&
    (error as BodyParserError).type!.startsWith("entity.")
  );
}

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) return next(error);
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: error.code });
    return;
  }
  if (isBodyParserError(error)) {
    res.status(error.status === 413 ? 413 : 400).json({
      error: error.status === 413 ? "PAYLOAD_TOO_LARGE" : "INVALID_JSON",
    });
    return;
  }
  res.status(500).json({ error: "INTERNAL_ERROR" });
};
