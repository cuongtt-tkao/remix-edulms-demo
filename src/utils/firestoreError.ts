import { doc, getDocFromServer } from 'firebase/firestore';
import { auth, db } from '../firebase';
import { isPermissionDeniedError, logUserContext } from './rulesDiagnostics';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: Array<{
      providerId?: string | null;
      email?: string | null;
    }>;
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  if (isPermissionDeniedError(error)) {
    void logUserContext({
      queryPoint: path || 'unknown',
      operation: operationType.toUpperCase(),
      error,
    });
  }
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }
  try {
    await getDocFromServer(doc(db, 'system_config', 'banner'));
  } catch (error) {
    const code = String((error as { code?: string })?.code || '').toLowerCase();
    const msg = error instanceof Error ? error.message.toLowerCase() : String(error || '').toLowerCase();
    if (code.includes('unavailable') || msg.includes('the client is offline')) {
      console.warn('Firestore tạm thời chưa kết nối được tới máy chủ, đang sử dụng bộ nhớ đệm cục bộ.');
    }
  }
}

export function extractFirestoreErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return 'Thử lại sau';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string' && parsed.error) {
      return parsed.error;
    }
  } catch {
    // Không phải JSON FirestoreErrorInfo
  }
  return raw;
}

