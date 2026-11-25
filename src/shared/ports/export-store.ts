/** Thư viện file `HR_Exports`. */
export interface ExportStore {
  save(fileName: string, content: Uint8Array): Promise<{ url: string }>;
}
