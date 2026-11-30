import { apiRequest } from "./client";
import type {
  UploadEnqueueResponse,
  UploadJobInfo,
  UploadStatusResponse,
} from "./types";

/**
 * Enqueues background processing for one or more files.
 *
 * Backend rules (`backend/src/routes/upload.ts`):
 * - 1 file  → any allowed media/document type
 * - 2+ files → every file must be an image (max `MAX_FILES_PER_REQUEST`)
 *
 * The server replies `202` immediately with one job per file; poll each job via
 * `getUploadStatus`. Files are sent under the `files` field name.
 */
export async function uploadFiles(files: File[]): Promise<UploadJobInfo[]> {
  if (files.length === 0) {
    throw new Error("Select at least one file to upload.");
  }

  const formData = new FormData();
  for (const file of files) {
    formData.append("files", file, file.name);
  }

  const response = await apiRequest<UploadEnqueueResponse>("/upload", {
    method: "POST",
    body: formData,
  });

  if (!response.jobs?.length) {
    throw new Error("The server did not create any upload jobs.");
  }

  return response.jobs;
}

/** Reads the current state of a single background upload job. */
export async function getUploadStatus(
  jobId: string,
): Promise<UploadStatusResponse> {
  if (!jobId) {
    throw new Error("A job id is required to check upload status.");
  }

  return apiRequest<UploadStatusResponse>(
    `/upload-status/${encodeURIComponent(jobId)}`,
  );
}
