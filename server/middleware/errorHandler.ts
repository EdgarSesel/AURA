import { Request, Response, NextFunction } from "express";

/** Wraps async route handlers so errors propagate to next() automatically */
export const asyncHandler =
  (fn: (req: Request, res: Response, next: NextFunction) => Promise<any>) =>
  (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

/** Central error handler — must be registered last via app.use() */
export const errorHandler = (
  err: any,
  _req: Request,
  res: Response,
  _next: NextFunction
) => {
  console.error("[AURA Error]", err?.message ?? err);
  const status: number = err?.status ?? err?.statusCode ?? 500;
  res.status(status).json({ error: err?.message ?? "An unexpected error occurred" });
};
