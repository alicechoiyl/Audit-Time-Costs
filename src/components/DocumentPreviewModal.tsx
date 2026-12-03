import React, { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, FileText, X } from 'lucide-react';
import type { EngagementDocument } from '../types/audit';
import {
  formatFileSizeLabel,
  getEngagementFileBlob,
  triggerDocumentDownload,
} from '../utils/documentStorage';
import { formatDateDisplay } from '../utils/rpg7';

interface DocumentPreviewModalProps {
  doc: EngagementDocument;
  engagementId: string;
  categoryLabel: string;
  onClose: () => void;
}

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({
  doc,
  engagementId,
  categoryLabel,
  onClose,
}) => {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [textPreview, setTextPreview] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const lowerName = doc.file_name.toLowerCase();
  const isPdf = doc.mime_type.includes('pdf') || lowerName.endsWith('.pdf');
  const isImage =
    doc.mime_type.startsWith('image/') ||
    /\.(png|jpe?g|webp|gif|bmp|svg)$/i.test(lowerName);
  const isTextOrCsv =
    doc.mime_type.startsWith('text/') ||
    doc.mime_type.includes('csv') ||
    /\.(csv|txt|json)$/i.test(lowerName);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    setLoading(true);
    setError('');
    setObjectUrl(null);
    setTextPreview(null);

    getEngagementFileBlob(doc, engagementId)
      .then(async (blob) => {
        if (!active) return;
        if (!blob) {
          setError('Stored file content is unavailable in local IndexedDB for this document.');
          setLoading(false);
          return;
        }
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);

        if (isTextOrCsv && blob.size <= 512 * 1024) {
          const text = await blob.text();
          if (active) {
            setTextPreview(text.slice(0, 12000));
          }
        }
        if (active) setLoading(false);
      })
      .catch(() => {
        if (active) {
          setError('Unable to load document preview.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [doc, engagementId, isTextOrCsv]);

  const handleDownload = () => {
    void triggerDocumentDownload(doc, engagementId);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#303841]/65 p-4"
      onClick={onClose}
    >
      <div
        className="flex w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-[#303841]/25 bg-white shadow-2xl max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-3 bg-[#303841] px-5 py-3.5 text-white">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="rounded bg-[#76ABAE] px-2 py-0.5 text-[10px] font-bold uppercase text-[#303841]">
                {categoryLabel}
              </span>
              <h3 className="truncate text-sm font-bold">{doc.file_name}</h3>
            </div>
            <p className="mt-0.5 text-[11px] text-[#EFE8DD]/75">
              {formatFileSizeLabel(doc.file_size_bytes)} · Uploaded by {doc.uploaded_by_name} on{' '}
              {formatDateDisplay(doc.uploaded_at.slice(0, 10))}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1.5 rounded bg-[#FF5722] px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#e64a19]"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded p-1.5 text-white/80 hover:bg-white/10 hover:text-white"
              aria-label="Close preview"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 overflow-auto bg-[#EFE8DD]/35 p-4">
          {loading ? (
            <div className="flex h-[55vh] items-center justify-center text-xs font-semibold text-[#303841]/70">
              Loading document from browser IndexedDB...
            </div>
          ) : error ? (
            <div className="flex h-[40vh] flex-col items-center justify-center gap-3 text-center text-xs text-[#303841]">
              <FileText className="h-8 w-8 text-[#FF5722]" />
              <p className="font-semibold">{error}</p>
            </div>
          ) : isPdf && objectUrl ? (
            <iframe
              src={objectUrl}
              title={doc.file_name}
              className="h-[68vh] w-full rounded border border-[#303841]/15 bg-white"
            />
          ) : isImage && objectUrl ? (
            <div className="flex min-h-[50vh] items-center justify-center rounded border border-[#303841]/15 bg-white p-3">
              <img
                src={objectUrl}
                alt={doc.file_name}
                className="max-h-[66vh] max-w-full object-contain"
              />
            </div>
          ) : textPreview !== null ? (
            <div className="rounded border border-[#303841]/15 bg-white p-4">
              <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap font-mono text-[11px] leading-relaxed text-[#303841]">
                {textPreview}
              </pre>
            </div>
          ) : (
            <div className="mx-auto my-6 max-w-lg rounded-lg border border-[#303841]/15 bg-white p-6 text-center space-y-4">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#76ABAE]/20 text-[#303841]">
                <FileSpreadsheet className="h-6 w-6 text-[#76ABAE]" />
              </div>
              <div className="space-y-1">
                <h4 className="text-sm font-bold text-[#303841] break-all">{doc.file_name}</h4>
                <p className="text-xs text-[#303841]/70">
                  Spreadsheet and Word files ({doc.mime_type || 'document'}) open best in their
                  native desktop application.
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-md border border-[#EFE8DD] bg-[#EFE8DD]/25 p-3 text-left text-[11px]">
                <div>
                  <span className="text-[#303841]/60">Category:</span>
                  <p className="font-semibold text-[#303841]">{categoryLabel}</p>
                </div>
                <div>
                  <span className="text-[#303841]/60">File Size:</span>
                  <p className="font-mono font-semibold text-[#303841]">
                    {formatFileSizeLabel(doc.file_size_bytes)}
                  </p>
                </div>
                <div>
                  <span className="text-[#303841]/60">Uploaded By:</span>
                  <p className="font-semibold text-[#303841]">{doc.uploaded_by_name}</p>
                </div>
                <div>
                  <span className="text-[#303841]/60">Upload Date:</span>
                  <p className="font-mono font-semibold text-[#303841]">
                    {formatDateDisplay(doc.uploaded_at.slice(0, 10))}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleDownload}
                className="inline-flex items-center gap-2 rounded-md bg-[#303841] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#232a31]"
              >
                <Download className="h-4 w-4 text-[#76ABAE]" />
                Download Original File ({doc.file_name})
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
