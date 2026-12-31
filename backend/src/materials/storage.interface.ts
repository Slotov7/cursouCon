export interface ObjectStorageAdapter {
  getPresignedUploadUrl(key: string, contentType: string): Promise<string>;
  getPresignedDownloadUrl(key: string): Promise<string>;
  deleteObject(key: string): Promise<void>;
}
