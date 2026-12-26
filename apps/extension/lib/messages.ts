import type { ArchiveItem, MediaItem, MediaType, SyncProgress } from '@nestmark/core';

export type MediaDownloadType = Extract<MediaType, 'image' | 'video' | 'gif'>;

export interface MediaCaptureEvent {
  type: 'MEDIA_CAPTURE';
  media: Record<string, MediaItem[]>;
}

export interface MediaDownloadRequest {
  type: 'MEDIA_DOWNLOAD';
  tweetId: string;
  handle?: string;
  types: MediaDownloadType[];
}

export interface MediaDownloadFile {
  filename: string;
  type: MediaType;
  downloadId: number;
}

export type MediaDownloadResponse =
  | { ok: true; tweetId: string; files: MediaDownloadFile[]; warnings?: string[] }
  | { ok: false; tweetId: string; error: string; needsCapture?: boolean };

export interface MediaCacheUpdatedEvent {
  type: 'MEDIA_CACHE_UPDATED';
  tweetIds: string[];
}

export type BackgroundRequest =
  | { type: 'CLEAR_LIBRARY' }
  | { type: 'SYNC_START' }
  | { type: 'SYNC_STOP' }
  | { type: 'SYNC_STATUS' }
  | MediaCaptureEvent
  | MediaDownloadRequest;

export type ContentCommand =
  | { type: 'CONTENT_START_SYNC'; runId: string }
  | { type: 'CONTENT_STOP_SYNC'; runId: string };

export type SyncPayload =
  | { type: 'SYNC_BATCH'; items: ArchiveItem[] }
  | { type: 'SYNC_PROGRESS'; captured: number; scrolls: number; message: string }
  | { type: 'SYNC_COMPLETE'; captured: number; scrolls: number; message?: string }
  | { type: 'SYNC_STOPPED'; captured: number; scrolls: number }
  | { type: 'SYNC_ERROR'; error: string; captured: number; scrolls: number };

export type ContentEvent = SyncPayload & { runId: string };

export type RuntimeMessage =
  | BackgroundRequest
  | ContentCommand
  | ContentEvent
  | MediaCacheUpdatedEvent;

export type StartSyncResponse =
  | { ok: true; tabId: number }
  | { ok: false; error: string; opened?: boolean };

export type StopSyncResponse = { ok: boolean; error?: string };

export type StatusResponse = SyncProgress;

export type BatchAck = { ok: true; total: number } | { ok: false; error: string };

export type SimpleAck = { ok: boolean; error?: string };

export type MediaCaptureAck = { ok: true; captured: number } | { ok: false; error: string };
