import {
  ArgumentsHost,
  CallHandler,
  Catch,
  ExceptionFilter,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { ERROR_CODES, type ErrorCode, type PaginationMeta } from '@mengine/contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import { Observable, map } from 'rxjs';
import { ZodError } from 'zod';

export class DomainHttpException extends HttpException {
  readonly errorCode: ErrorCode | string;
  readonly details?: Record<string, unknown>[];

  constructor(
    status: number,
    errorCode: ErrorCode | string,
    message: string,
    details?: Record<string, unknown>[],
  ) {
    super({ code: errorCode, message, details }, status);
    this.errorCode = errorCode;
    this.details = details;
  }
}

export interface PaginatedPayload<T> {
  __paginated: true;
  items: T[];
  pagination: PaginationMeta;
}

export function paginated<T>(items: T[], page: number, pageSize: number, total: number): PaginatedPayload<T> {
  return {
    __paginated: true,
    items,
    pagination: { page, pageSize, total },
  };
}

@Injectable()
export class ResponseEnvelopeInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<FastifyRequest & { id?: string }>();
    const res = context.switchToHttp().getResponse<FastifyReply>();
    const requestId = req.id || String(req.headers['x-request-id'] || 'req-local');

    return next.handle().pipe(
      map((payload: unknown) => {
        if (res.sent || res.statusCode === HttpStatus.NO_CONTENT || payload === undefined || Buffer.isBuffer(payload)) {
          return payload;
        }
        if (
          typeof payload === 'object' &&
          payload !== null &&
          '__paginated' in payload &&
          (payload as PaginatedPayload<unknown>).__paginated === true
        ) {
          const p = payload as PaginatedPayload<unknown>;
          return {
            success: true,
            data: p.items,
            meta: {
              requestId,
              timestamp: new Date().toISOString(),
              pagination: p.pagination,
            },
          };
        }
        return {
          success: true,
          data: payload,
          meta: {
            requestId,
            timestamp: new Date().toISOString(),
            pagination: null,
          },
        };
      }),
    );
  }
}

@Catch()
export class GlobalHttpExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const reply = ctx.getResponse<FastifyReply>();
    const req = ctx.getRequest<FastifyRequest & { id?: string }>();
    const requestId = req?.id || String(req?.headers?.['x-request-id'] || 'req-local');

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let code: string = ERROR_CODES.INTERNAL_ERROR;
    let message = 'Internal server error';
    let details: Record<string, unknown>[] | undefined;

    if (exception instanceof DomainHttpException) {
      status = exception.getStatus();
      code = exception.errorCode;
      message = exception.message;
      details = exception.details;
    } else if (exception instanceof ZodError) {
      status = HttpStatus.BAD_REQUEST;
      code = ERROR_CODES.VALIDATION_ERROR;
      message = exception.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
      details = exception.issues.map((i) => ({ path: i.path.join('.'), message: i.message }));
    } else if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      message = typeof body === 'string' ? body : (body as { message?: string }).message || exception.message;
      code = status === 401 ? ERROR_CODES.UNAUTHORIZED : status === 403 ? ERROR_CODES.FORBIDDEN : status === 404 ? ERROR_CODES.NOT_FOUND : ERROR_CODES.VALIDATION_ERROR;
    } else if (typeof exception === 'object' && exception !== null) {
      const errObj = exception as { code?: string; message?: string };
      if (errObj.code === 'P2002') {
        status = HttpStatus.CONFLICT;
        code = ERROR_CODES.CONFLICT;
        message = 'Unique constraint conflict';
      } else if (errObj.code === 'P2025') {
        status = HttpStatus.NOT_FOUND;
        code = ERROR_CODES.NOT_FOUND;
        message = 'Requested resource was not found';
      } else if (errObj.message?.includes('check constraint') || errObj.code === '23514') {
        status = HttpStatus.BAD_REQUEST;
        code = ERROR_CODES.VALIDATION_ERROR;
        message = 'Database constraint violation';
      } else if (errObj.message) {
        message = errObj.message;
      }
    }

    reply.status(status).send({
      success: false,
      error: {
        code,
        message,
        ...(details ? { details } : {}),
      },
      meta: {
        requestId,
        timestamp: new Date().toISOString(),
        pagination: null,
      },
    });
  }
}
