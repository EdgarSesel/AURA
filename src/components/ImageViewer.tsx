import React, { useState } from 'react';
import { X, MessageSquare, Copy, Check, ZoomIn, ZoomOut } from 'lucide-react';
import { useNavigate } from 'react-router-dom';

interface ImageViewerProps {
  nodeId: string;
  imageUrl: string;       // relative URL served by backend
  extracted: string;      // AI-extracted text content
  filename?: string;
  onClose: () => void;
  onSaveEdit?: (nodeId: string, content: string) => Promise<void>;
}

export const ImageViewer = ({
  nodeId,
  imageUrl,
  extracted,
  filename,
  onClose,
  onSaveEdit,
}: ImageViewerProps) => {
  const navigate = useNavigate();
  const [editedText, setEditedText] = useState(extracted);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [zoomed, setZoomed] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(editedText);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSave = async () => {
    if (!onSaveEdit || editedText === extracted) return;
    setSaving(true);
    try {
      await onSaveEdit(nodeId, `# ${filename ?? nodeId}\n\n${editedText}`);
    } finally {
      setSaving(false);
    }
  };

  const handleChatAbout = () => {
    navigate('/', { state: { preloadContext: nodeId } });
    onClose();
  };

  // Full API URL for the image (prepend backend origin if needed)
  const fullImageUrl = imageUrl.startsWith('http') ? imageUrl : imageUrl;

  return (
    <div
      className="fixed inset-0 bg-black/70 backdrop-blur-sm z-50 flex items-center justify-center p-4"
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="bg-aura-surface border border-aura-border rounded-2xl shadow-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-aura-border shrink-0">
          <div className="flex items-center gap-3">
            <span className="text-xs font-code text-aura-accent">{nodeId}</span>
            {filename && <span className="text-xs text-slate-500">{filename}</span>}
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleChatAbout}
              className="flex items-center gap-1.5 px-3 py-1.5 text-xs bg-aura-accent/10 border border-aura-accent/30 text-aura-accent rounded-lg hover:bg-aura-accent/20 transition-all"
            >
              <MessageSquare className="w-3.5 h-3.5" />
              Chat about this
            </button>
            <button onClick={onClose} className="p-1.5 text-slate-500 hover:text-white transition-colors rounded-lg hover:bg-white/5">
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body — image + text side by side */}
        <div className="flex flex-1 overflow-hidden">
          {/* Image panel */}
          <div
            className={`relative bg-black/40 flex items-center justify-center transition-all ${zoomed ? 'w-full' : 'w-1/2'} border-r border-aura-border overflow-hidden cursor-zoom-in`}
            onClick={() => setZoomed(v => !v)}
          >
            <img
              src={fullImageUrl}
              alt={filename ?? nodeId}
              className={`max-h-full object-contain transition-all ${zoomed ? 'max-w-full' : 'max-w-full'}`}
            />
            <button
              onClick={(e) => { e.stopPropagation(); setZoomed(v => !v); }}
              className="absolute top-3 right-3 p-1.5 bg-black/50 rounded-lg text-white/70 hover:text-white transition-colors"
              title={zoomed ? 'Split view' : 'Zoom image'}
            >
              {zoomed ? <ZoomOut className="w-4 h-4" /> : <ZoomIn className="w-4 h-4" />}
            </button>
          </div>

          {/* Extracted text panel */}
          {!zoomed && (
            <div className="w-1/2 flex flex-col overflow-hidden">
              <div className="flex items-center justify-between px-4 py-2.5 border-b border-aura-border bg-aura-bg/50 shrink-0">
                <span className="text-xs font-code text-slate-400 uppercase tracking-widest">AI-Extracted Text</span>
                <button
                  onClick={handleCopy}
                  className="flex items-center gap-1.5 px-2 py-1 text-[10px] text-slate-400 hover:text-aura-accent rounded-lg hover:bg-aura-accent/10 transition-all"
                >
                  {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </div>
              <textarea
                value={editedText}
                onChange={(e) => setEditedText(e.target.value)}
                className="flex-1 bg-transparent text-sm text-slate-200 font-code leading-relaxed p-4 resize-none focus:outline-none"
                placeholder="AI extraction will appear here…"
              />
              {onSaveEdit && editedText !== extracted && (
                <div className="px-4 py-3 border-t border-aura-border flex justify-end shrink-0">
                  <button
                    onClick={handleSave}
                    disabled={saving}
                    className="px-4 py-2 bg-aura-accent text-aura-bg rounded-lg text-sm font-medium hover:bg-aura-accent/90 transition-colors disabled:opacity-50"
                  >
                    {saving ? 'Saving…' : 'Save edits'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
