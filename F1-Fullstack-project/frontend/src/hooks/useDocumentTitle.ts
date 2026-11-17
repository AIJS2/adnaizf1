import { useEffect } from 'react';

const DEFAULT_DOCUMENT_TITLE = 'ANALYZIZ | Formula 1 Telemetry & Live Timing';

export function useDocumentTitle(title?: string): void {
  useEffect(() => {
    const previousTitle = document.title;
    document.title = title ? `${title} | ANALYZIZ` : DEFAULT_DOCUMENT_TITLE;
    return () => {
      document.title = previousTitle || DEFAULT_DOCUMENT_TITLE;
    };
  }, [title]);
}
