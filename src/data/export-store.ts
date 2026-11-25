import type { ExportStore } from '../shared/ports/export-store.js';
import { GraphError, type GraphClient } from './graph/graph-client.js';

/** Đã có file cùng tên trong `HR_Exports` (B14: không ghi đè). */
export class ExportNameConflictError extends Error {
  constructor(readonly fileName: string) {
    super(`HR_Exports đã có file ${fileName}`);
    this.name = 'ExportNameConflictError';
  }
}

/** Thư viện file `HR_Exports`; file nằm ở thư mục gốc của drive. */
export class SharePointExportStore implements ExportStore {
  private driveId: Promise<string> | null = null;

  constructor(
    private readonly graph: GraphClient,
    private readonly siteId: string,
    private readonly exportsListId: string,
  ) {}

  async save(fileName: string, content: Uint8Array): Promise<{ url: string }> {
    const driveId = await this.drive();
    let body: unknown;
    try {
      const res = await this.graph.send({
        method: 'PUT',
        path: `drives/${driveId}/root:/${encodeURIComponent(fileName)}:/content?@microsoft.graph.conflictBehavior=fail`,
        bytes: content,
        // Không thử lại 503: lần đầu có thể đã ghi, lần sau sẽ nhận 409 sai.
        retry: 'throttleOnly',
      });
      body = res.body;
    } catch (e) {
      if (e instanceof GraphError && e.status === 409) throw new ExportNameConflictError(fileName);
      throw e;
    }
    const url = (body as { webUrl?: unknown }).webUrl;
    if (typeof url !== 'string') throw new Error(`Upload ${fileName} không trả webUrl`);
    return { url };
  }

  /** ID drive của thư viện là cấu hình: tra một lần. */
  private drive(): Promise<string> {
    this.driveId ??= this.graph
      .send({ method: 'GET', path: `sites/${this.siteId}/lists/${this.exportsListId}/drive?$select=id` })
      .then((res) => {
        const id = (res.body as { id?: unknown }).id;
        if (typeof id !== 'string') throw new Error('Không đọc được drive của HR_Exports');
        return id;
      })
      .catch((e: unknown) => {
        this.driveId = null;
        throw e;
      });
    return this.driveId;
  }
}
