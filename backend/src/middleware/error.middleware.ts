import { NextFunction, Request, Response } from 'express';

interface HttpErrorLike {
  statusCode?: number;
  status?: number;
  type?: string;
  message?: string;
}

function isMalformedJsonError(err: unknown): boolean {
  if (!(err instanceof SyntaxError)) {
    return false;
  }

  const candidate = err as HttpErrorLike;
  return candidate.type === 'entity.parse.failed' || candidate.status === 400;
}

function getClientStatusCode(err: unknown): number | null {
  if (typeof err !== 'object' || err === null) {
    return null;
  }

  const candidate = err as HttpErrorLike;
  const rawStatus =
    typeof candidate.statusCode === 'number' ? candidate.statusCode : candidate.status;

  if (typeof rawStatus === 'number' && Number.isInteger(rawStatus) && rawStatus >= 400 && rawStatus < 500) {
    return rawStatus;
  }

  return null;
}

export function errorMiddleware(
  err: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  if (isMalformedJsonError(err)) {
    res.status(400).json({
      status: 'error',
      message: 'Invalid JSON payload',
    });
    return;
  }

  const clientStatus = getClientStatusCode(err);
  if (clientStatus !== null) {
    const message =
      err instanceof Error && err.message.trim().length > 0 ? err.message : 'Request failed';

    res.status(clientStatus).json({
      status: 'error',
      message,
    });
    return;
  }

  res.status(500).json({
    status: 'error',
    message: 'Internal server error',
  });
}
