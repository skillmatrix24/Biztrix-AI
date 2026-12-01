'use client';
    
import {
  setDoc,
  addDoc,
  updateDoc,
  deleteDoc,
  CollectionReference,
  DocumentReference,
  SetOptions,
  WriteBatch,
} from 'firebase/firestore';
import { errorEmitter } from '@/firebase/error-emitter';
import {FirestorePermissionError} from '@/firebase/errors';

function isPermissionDeniedError(error: any): boolean {
  if (!error) return false;
  if (error.code === 'permission-denied') return true;
  const msg = typeof error.message === 'string' ? error.message.toLowerCase() : '';
  return msg.includes('permission') || msg.includes('insufficient permissions');
}

/**
 * Recursively strips keys whose value is undefined, which Firestore strictly forbids.
 */
function stripUndefined(obj: any): any {
  if (obj === null || obj === undefined) {
    return obj;
  }
  if (typeof obj !== 'object') {
    return obj;
  }
  // Preserve special Firestore tokens (serverTimestamp, FieldValues, Timestamps, etc.)
  if (obj.constructor && obj.constructor.name !== 'Object' && !Array.isArray(obj)) {
    return obj;
  }
  if (Array.isArray(obj)) {
    return obj.map(item => stripUndefined(item));
  }
  const clean: Record<string, any> = {};
  for (const [key, value] of Object.entries(obj)) {
    if (value !== undefined) {
      clean[key] = stripUndefined(value);
    }
  }
  return clean;
}

/**
 * Initiates a setDoc operation for a document reference.
 * Does NOT await the write operation internally.
 */
export function setDocumentNonBlocking(docRef: DocumentReference | null | undefined, data: any, options?: SetOptions) {
  if (!docRef) return;
  const cleanData = stripUndefined(data);
  try {
    const promise = options ? setDoc(docRef, cleanData, options) : setDoc(docRef, cleanData);
    promise.catch(error => {
      console.error(error);
      if (isPermissionDeniedError(error)) {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: docRef.path,
            operation: options && 'merge' in options ? 'update' : 'write',
            requestResourceData: cleanData,
          })
        );
      }
    });
  } catch (syncError) {
    console.error("setDocumentNonBlocking synchronous error:", syncError);
  }
  // Execution continues immediately
}


/**
 * Initiates an addDoc operation for a collection reference.
 * Does NOT await the write operation internally.
 * Returns the Promise for the new doc ref, but typically not awaited by caller.
 */
export function addDocumentNonBlocking(colRef: CollectionReference | null | undefined, data: any) {
  if (!colRef) return Promise.resolve(undefined);
  const cleanData = stripUndefined(data);
  try {
    const promise = addDoc(colRef, cleanData)
      .catch(error => {
        console.error(error);
        if (isPermissionDeniedError(error)) {
          errorEmitter.emit(
            'permission-error',
            new FirestorePermissionError({
              path: colRef.path,
              operation: 'create',
              requestResourceData: cleanData,
            })
          );
        }
      });
    return promise;
  } catch (syncError) {
    console.error("addDocumentNonBlocking synchronous error:", syncError);
    return Promise.resolve(undefined);
  }
}


/**
 * Initiates an updateDoc operation for a document reference.
 * Does NOT await the write operation internally.
 * If document doesn't exist yet, gracefully falls back to setDoc with merge: true.
 */
export function updateDocumentNonBlocking(docRef: DocumentReference | null | undefined, data: any) {
  if (!docRef) return;
  const cleanData = stripUndefined(data);
  try {
    updateDoc(docRef, cleanData)
      .catch(error => {
        const errorMsg = typeof error?.message === 'string' ? error.message : '';
        if (error?.code === 'not-found' || errorMsg.includes('No document to update')) {
          setDoc(docRef, cleanData, { merge: true }).catch(fallbackError => {
            console.error(fallbackError);
            if (isPermissionDeniedError(fallbackError)) {
              errorEmitter.emit(
                'permission-error',
                new FirestorePermissionError({
                  path: docRef.path,
                  operation: 'update',
                  requestResourceData: cleanData,
                })
              );
            }
          });
          return;
        }

        console.error(error);
        if (isPermissionDeniedError(error)) {
          errorEmitter.emit(
            'permission-error',
            new FirestorePermissionError({
              path: docRef.path,
              operation: 'update',
              requestResourceData: cleanData,
            })
          );
        }
      });
  } catch (syncError) {
    console.error("updateDocumentNonBlocking synchronous error:", syncError);
  }
}


/**
 * Initiates a deleteDoc operation for a document reference.
 * Does NOT await the write operation internally.
 */
export function deleteDocumentNonBlocking(docRef: DocumentReference | null | undefined) {
  if (!docRef) return;
  deleteDoc(docRef)
    .catch(error => {
      console.error(error);
      if (isPermissionDeniedError(error)) {
        errorEmitter.emit(
          'permission-error',
          new FirestorePermissionError({
            path: docRef.path,
            operation: 'delete',
          })
        );
      }
    });
}

/**
 * Commits a write batch and handles permission errors globally.
 */
export function commitBatchNonBlocking(batch: WriteBatch) {
  return batch.commit().catch(error => {
    console.error(error);
    if (isPermissionDeniedError(error)) {
      errorEmitter.emit(
        'permission-error',
        new FirestorePermissionError({
          path: 'batch-operation',
          operation: 'write'
        })
      );
    }
    throw error;
  });
}
