export interface PaginationMeta {
  page: number;
  pageSize: number;
  total: number;
}

export interface ResponseMeta {
  requestId: string;
  timestamp: string;
  pagination?: PaginationMeta | null;
}

export interface ApiSuccessEnvelope<T> {
  success: true;
  data: T;
  meta: ResponseMeta;
}

export interface ApiErrorEnvelope {
  success: false;
  error: {
    code: string;
    message: string;
    details?: Record<string, unknown>[];
  };
  meta: ResponseMeta;
}
