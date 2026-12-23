import { ZodError } from "zod";

export class AppError extends Error {
  constructor(public code: string, message: string, public status = 400) {
    super(message);
  }
}
export function failure(error: unknown) {
  if (error instanceof AppError) return { code: error.code, message: error.message, status: error.status };
  if (error instanceof ZodError) return { code: "INVALID_INPUT", message: error.issues.map(issue =>
    [issue.path.join("."), issue.message].filter(Boolean).join(": ")
  ).join("; "), status: 400 };
  return { code: "INTERNAL_ERROR", message: "The service could not complete the request.", status: 500 };
}
export function requireValue<T>(value: T | null | undefined, name: string): T {
  if (value == null) throw new AppError("NOT_FOUND", `${name} was not found.`, 404);
  return value;
}
