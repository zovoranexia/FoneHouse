import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Request, Response } from 'express';

/**
 * Uniform error body { statusCode, message, error } and translation of common database errors, so
 * services can let Prisma errors bubble up without leaking internals.
 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const res = ctx.getResponse<Response>();
    const req = ctx.getRequest<Request>();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let body: Record<string, unknown> = { statusCode: status, message: 'Internal server error', error: 'Internal Server Error' };

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const response = exception.getResponse();
      body = typeof response === 'string' ? { statusCode: status, message: response, error: exception.name } : { ...(response as object), statusCode: status };
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      switch (exception.code) {
        case 'P2002': {
          status = HttpStatus.CONFLICT;
          const target = (exception.meta?.target as string[] | string | undefined) ?? 'value';
          const fields = Array.isArray(target) ? target.join(', ') : target;
          body = { statusCode: status, message: `A record with this ${fields} already exists`, error: 'Conflict' };
          break;
        }
        case 'P2025':
          status = HttpStatus.NOT_FOUND;
          body = { statusCode: status, message: 'Record not found', error: 'Not Found' };
          break;
        case 'P2003':
          status = HttpStatus.CONFLICT;
          body = { statusCode: status, message: 'This record is referenced by other data and cannot be changed or removed', error: 'Conflict' };
          break;
        case 'P2004': // CHECK constraint failure (e.g. stock below zero, reserved > stock)
          status = HttpStatus.CONFLICT;
          body = { statusCode: status, message: 'The change violates a data integrity rule (for example stock cannot go below zero)', error: 'Conflict' };
          break;
        default:
          this.logger.error(`${req.method} ${req.url} → Prisma ${exception.code}: ${exception.message}`);
      }
    } else if (exception instanceof Prisma.PrismaClientValidationError) {
      status = HttpStatus.BAD_REQUEST;
      body = { statusCode: status, message: 'Invalid request data', error: 'Bad Request' };
      this.logger.warn(`${req.method} ${req.url} → Prisma validation: ${exception.message.split('\n').slice(-3).join(' ')}`);
    } else {
      this.logger.error(`${req.method} ${req.url} → ${(exception as Error)?.stack ?? String(exception)}`);
    }

    res.status(status).json(body);
  }
}
