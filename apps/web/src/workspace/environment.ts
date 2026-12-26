// Replaced at build time in both the packaged UI and its search worker.
// An ordinary website cannot switch this on through a URL or local storage.
declare const __NESTMARK_EMBEDDED__: boolean;
export const embedded = typeof __NESTMARK_EMBEDDED__ !== 'undefined' && __NESTMARK_EMBEDDED__;
