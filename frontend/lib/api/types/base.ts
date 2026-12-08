export type ApiErrorBody = {
  success: false;
  error: string;
  code?: string;
  details?: Record<string, unknown>;
};

export type ApiEnvelope<T extends object> = { success: true } & T;
