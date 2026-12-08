// Owner: Denys Stepanenko (@ezpectus)
// Files: src/domain/app-error.ts
export class AppError extends Error {
  constructor(
    public readonly code: string,
    public readonly statusCode: number,
  ) {
    super(code);
    this.name = "AppError";
  }
}
