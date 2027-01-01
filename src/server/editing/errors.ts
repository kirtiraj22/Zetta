export type EditingErrorCode =
  | "invalid-request"
  | "not-found"
  | "conflict"
  | "unsafe-path"
  | "workspace-not-configured"
  | "invalid-workspace"
  | "invalid-path"
  | "not-media"
  | "not-a-file"
  | "ffmpeg-unavailable"
  | "transcription-failed"
  | "media-analysis-failed"
  | "render-unavailable"
  | "invalid-project"
  | "invalid-plan";

export class EditingServiceError extends Error {
  readonly code: EditingErrorCode;

  constructor(code: EditingErrorCode, message: string) {
    super(message);
    this.name = "EditingServiceError";
    this.code = code;
  }
}
