import type {
  AuditEngagement,
  DocumentCategory,
  DocumentSlotKey,
  EngagementDocument,
} from '../types/audit';

const DB_NAME = 'meridian_engagement_docs_v1';
const DB_VERSION = 1;
const STORE_NAME = 'files';

interface StoredFileRecord {
  storage_key: string;
  doc_id: string;
  engagement_id: string;
  slot_category: DocumentSlotKey;
  file_name: string;
  mime_type: string;
  file_size_bytes: number;
  blob: Blob;
  saved_at: string;
}

export function getDocumentSlotKey(category: DocumentCategory): DocumentSlotKey {
  switch (category) {
    case 'PY_AUDIT_INVOICE':
      return 'invoice_audit';
    case 'PY_COMPILATION_INVOICE':
      return 'invoice_compilation';
    case 'PY_MBRS_INVOICE':
      return 'invoice_mbrs';
    case 'PY_TAX_INVOICE':
      return 'invoice_tax';
    case 'PY_MITRS_INVOICE':
      return 'invoice_mitrs';
    case 'PY_INVOICE_FEE_NOTE':
      return 'invoice_combined';
    case 'CY_QUOTATION':
      return 'quotation';
    case 'TU_AUDIT_CONFIRMATION':
      return 'tu_confirmation_audit';
    case 'TU_COMPILATION_CONFIRMATION':
      return 'tu_confirmation_compilation';
    case 'TU_MBRS_CONFIRMATION':
      return 'tu_confirmation_mbrs';
    case 'TU_TAX_CONFIRMATION':
      return 'tu_confirmation_tax';
    case 'TU_MITRS_CONFIRMATION':
      return 'tu_confirmation_mitrs';
    case 'TU_COMBINED_CONFIRMATION':
      return 'tu_confirmation_combined';
    case 'CY_DRAFT_FS':
    case 'PY_AUDITED_FS':
    case 'OTHER':
    default:
      return 'financial_statements';
  }
}

export function buildDocumentStorageKey(
  engagementId: string,
  category: DocumentCategory,
  docId: string
): string {
  const slot = getDocumentSlotKey(category);
  return `${engagementId}::${slot}::${docId}`;
}

function openDocumentsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is unavailable in this browser environment.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'storage_key' });
        store.createIndex('engagement_id', 'engagement_id', { unique: false });
        store.createIndex('doc_id', 'doc_id', { unique: false });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error || new Error('Failed to open IndexedDB.'));
  });
}

export function dataUrlToBlob(dataUrl: string, fallbackMime = 'application/octet-stream'): Blob {
  if (!dataUrl || !dataUrl.includes(',')) {
    return new Blob([], { type: fallbackMime });
  }
  const [header, payload] = dataUrl.split(',', 2);
  const mimeMatch = header.match(/data:([^;]+)/);
  const mimeType = mimeMatch?.[1] || fallbackMime;
  const isBase64 = header.includes(';base64');

  if (!isBase64) {
    return new Blob([decodeURIComponent(payload || '')], { type: mimeType });
  }

  const binary = atob(payload || '');
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mimeType });
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(reader.error || new Error('Failed to read Blob as data URL.'));
    reader.readAsDataURL(blob);
  });
}

export async function saveEngagementFileToIndexedDB(
  engagementId: string,
  doc: Pick<EngagementDocument, 'id' | 'category' | 'file_name' | 'mime_type' | 'file_size_bytes'>,
  blob: Blob
): Promise<{ storageKey: string; slotCategory: DocumentSlotKey }> {
  const slotCategory = getDocumentSlotKey(doc.category);
  const storageKey = buildDocumentStorageKey(engagementId, doc.category, doc.id);

  try {
    const db = await openDocumentsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record: StoredFileRecord = {
        storage_key: storageKey,
        doc_id: doc.id,
        engagement_id: engagementId,
        slot_category: slotCategory,
        file_name: doc.file_name,
        mime_type: doc.mime_type || blob.type || 'application/octet-stream',
        file_size_bytes: doc.file_size_bytes || blob.size,
        blob,
        saved_at: new Date().toISOString(),
      };
      store.put(record);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error || new Error('IndexedDB write failed.'));
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB save fallback warning:', err);
  }

  return { storageKey, slotCategory };
}

export async function getEngagementFileBlob(
  doc: Pick<EngagementDocument, 'id' | 'category' | 'storage_key' | 'mime_type' | 'data_url'>,
  engagementId?: string
): Promise<Blob | null> {
  const candidateKey =
    doc.storage_key ||
    (engagementId ? buildDocumentStorageKey(engagementId, doc.category, doc.id) : '');

  try {
    const db = await openDocumentsDb();

    if (candidateKey) {
      const byKey = await new Promise<StoredFileRecord | undefined>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(candidateKey);
        req.onsuccess = () => resolve(req.result as StoredFileRecord | undefined);
        req.onerror = () => reject(req.error);
      });
      if (byKey?.blob) {
        db.close();
        return byKey.blob;
      }
    }

    const byDocId = await new Promise<StoredFileRecord | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const idx = tx.objectStore(STORE_NAME).index('doc_id');
      const req = idx.get(doc.id);
      req.onsuccess = () => resolve(req.result as StoredFileRecord | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();

    if (byDocId?.blob) {
      return byDocId.blob;
    }
  } catch {
    // Fallback to embedded data_url if IndexedDB is unavailable
  }

  if (doc.data_url && doc.data_url.startsWith('data:')) {
    return dataUrlToBlob(doc.data_url, doc.mime_type || 'application/octet-stream');
  }

  return null;
}

export async function deleteEngagementFileFromIndexedDB(
  doc: Pick<EngagementDocument, 'id' | 'category' | 'storage_key'>,
  engagementId?: string
): Promise<void> {
  const candidateKey =
    doc.storage_key ||
    (engagementId ? buildDocumentStorageKey(engagementId, doc.category, doc.id) : '');

  try {
    const db = await openDocumentsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      if (candidateKey) {
        store.delete(candidateKey);
      }
      const idx = store.index('doc_id');
      const cursorReq = idx.openCursor(IDBKeyRange.only(doc.id));
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          cursor.delete();
          cursor.continue();
        }
      };
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch (err) {
    console.warn('IndexedDB delete warning:', err);
  }
}

export async function hydrateDocumentsWithDataUrls(
  engagementId: string,
  documents: EngagementDocument[]
): Promise<EngagementDocument[]> {
  return Promise.all(
    documents.map(async (doc) => {
      if (doc.data_url && doc.data_url.startsWith('data:')) {
        return doc;
      }
      const blob = await getEngagementFileBlob(doc, engagementId);
      if (!blob) return doc;
      const dataUrl = await blobToDataUrl(blob);
      return {
        ...doc,
        data_url: dataUrl,
      };
    })
  );
}

export async function triggerDocumentDownload(
  doc: EngagementDocument,
  engagementId?: string
): Promise<boolean> {
  const blob = await getEngagementFileBlob(doc, engagementId);
  if (blob) {
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = objectUrl;
    link.download = doc.file_name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(() => URL.revokeObjectURL(objectUrl), 1500);
    return true;
  }

  if (doc.data_url && doc.data_url.startsWith('data:')) {
    const link = document.createElement('a');
    link.href = doc.data_url;
    link.download = doc.file_name;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    return true;
  }

  return false;
}

export function stripDocumentBinariesForLocalStorage(
  engagements: AuditEngagement[]
): AuditEngagement[] {
  return engagements.map((eng) => {
    if (!eng.documents || eng.documents.length === 0) return eng;
    const hasHeavyStored = eng.documents.some((d) => Boolean(d.storage_key && d.data_url));
    if (!hasHeavyStored) return eng;
    return {
      ...eng,
      documents: eng.documents.map((d) =>
        d.storage_key ? { ...d, data_url: '' } : d
      ),
    };
  });
}

export async function migrateLegacyEngagementsToIndexedDB(
  engagements: AuditEngagement[]
): Promise<{ engagements: AuditEngagement[]; migratedCount: number }> {
  let migratedCount = 0;
  const nextEngagements = await Promise.all(
    engagements.map(async (eng) => {
      if (!eng.documents || eng.documents.length === 0) return eng;
      let changed = false;
      const nextDocs = await Promise.all(
        eng.documents.map(async (doc) => {
          if (doc.storage_key || !doc.data_url || !doc.data_url.startsWith('data:')) {
            return doc;
          }
          const blob = dataUrlToBlob(doc.data_url, doc.mime_type);
          const { storageKey, slotCategory } = await saveEngagementFileToIndexedDB(
            eng.engagement_id,
            doc,
            blob
          );
          changed = true;
          migratedCount++;
          return {
            ...doc,
            slot_category: slotCategory,
            storage_key: storageKey,
            data_url: '',
          };
        })
      );
      return changed ? { ...eng, documents: nextDocs } : eng;
    })
  );

  return { engagements: nextEngagements, migratedCount };
}

export function formatFileSizeLabel(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  }
  return `${Math.max(0.1, bytes / 1024).toFixed(1)} KB`;
}
