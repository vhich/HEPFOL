export type InputType = "audio" | "video" | "images" | "pdf";

export type WorkFlowType =
  | "generate_post"
  | "create_post"
  | "connect_channel"
  | "";

export interface FileValidationResult {
  valid: boolean;
  error?: string;
}
