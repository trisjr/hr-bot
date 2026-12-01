import { ExportNameConflictError, type ExportReader, type ExportStore } from '../ports/export-store.js';

export class InMemoryExportStore implements ExportStore, ExportReader {
  readonly files = new Map<string, Uint8Array>();

  save(fileName: string, content: Uint8Array): Promise<{ url: string }> {
    if (this.files.has(fileName)) {
      return Promise.reject(new ExportNameConflictError(fileName));
    }
    this.files.set(fileName, content.slice());
    return Promise.resolve({ url: `memory://HR_Exports/${fileName}` });
  }

  read(fileName: string): Promise<Uint8Array | null> {
    return Promise.resolve(this.files.get(fileName)?.slice() ?? null);
  }
}
