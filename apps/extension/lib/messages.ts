import type { ArchiveItem, SyncProgress } from '@nestmark/core';

export type BackgroundRequest =
  | { type: 'SYNC_START' }
  | { type: 'SYNC_STOP' }
  | { type: 'SYNC_STATUS' };

export type ContentCommand =
  | { type: 'CONTENT_START_SYNC' }
  | { type: 'CONTENT_STOP_SYNC' };

export type ContentEvent =
  | { type: 'SYNC_BATCH'; items: ArchiveItem[] }
  | { type: 'SYNC_PROGRESS'; captured: number; scrolls: number; message: string }
  | { type: 'SYNC_COMPLETE'; captured: number; scrolls: number; message?: string }
  | { type: 'SYNC_STOPPED'; captured: number; scrolls: number }
  | { type: 'SYNC_ERROR'; error: string; captured: number; scrolls: number };

export type RuntimeMessage = BackgroundRequest | ContentCommand | ContentEvent;

export type StartSyncResponse =
  | { ok: true; tabId: number }
  | { ok: false; error: string; opened?: boolean };

export type StopSyncResponse = { ok: boolean; error?: string };

export type StatusResponse = SyncProgress;

export type BatchAck = { ok: true; total: number } | { ok: false; error: string };

export type SimpleAck = { ok: boolean; error?: string };
