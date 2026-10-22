import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  contentAPI,
  photosAPI,
  videosAPI,
  ACCEPT_ATTR,
  ACCEPTED_IMAGE_TYPES,
  ACCEPTED_VIDEO_TYPES,
  MAX_PHOTOS_PER_POST,
  MAX_UPLOAD_BYTES,
} from '../../services/api';
import { useAuth } from '../../hooks/useAuth';
import { canPost } from '../../utils/permissions';
import '../../styles/Upload.css';

// Talent tier: up to 30 mixed items (photos + videos + GIFs) per post.
// Everyone else keeps the classic 1-video-OR-5-images cap.
const MAX_MEDIA_PER_TALENT_POST = 30;
const CREATE_FOLDER_OPT = '__create__';

const humanSize = (bytes) => {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${bytes} B`;
};

const kindOf = (file) => {
  const t = (file?.type || '').toLowerCase();
  if (ACCEPTED_IMAGE_TYPES.includes(t)) return 'image';
  if (ACCEPTED_VIDEO_TYPES.includes(t)) return 'video';
  return null;
};

/** Pre-validate a picked file. Returns null when OK, else an error string. */
function validate(file) {
  const kind = kindOf(file);
  if (!kind) {
    return `"${file.name}" is not a supported format. Allowed: JPG, PNG, WebP, GIF, HEIC, MP4, MOV, WebM.`;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return `"${file.name}" is ${humanSize(file.size)}. Max upload size is ${humanSize(MAX_UPLOAD_BYTES)}.`;
  }
  if (file.size === 0) return `"${file.name}" is empty.`;
  return null;
}

/**
 * `folder` (optional { id, name }) posts straight into that folder and hides
 * the folder picker — used when posting from inside a folder.
 */
export default function VideoUpload({ onUpload, folder = null }) {
  const { user } = useAuth();
  // Posting roles (talent, agency talent, agency) get mixed-media posts with up to 30 items.
  const isTalentTier = canPost(user);
  const maxItemsForPost = isTalentTier ? MAX_MEDIA_PER_TALENT_POST : MAX_PHOTOS_PER_POST;

  // items: [{ id, file, kind: 'image'|'video', previewUrl }]
  const [items, setItems] = useState([]);
  const [description, setDescription] = useState('');
  const [selectedFolderId, setSelectedFolderId] = useState(folder?.id ?? '');
  const [folders, setFolders] = useState([]);
  // Inline folder-creation form state
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderPrivacy, setNewFolderPrivacy] = useState('public');
  const [error, setError] = useState('');
  const [warning, setWarning] = useState('');
  const [uploadState, setUploadState] = useState('idle'); // 'idle' | 'uploading' | 'success' | 'pending'
  const [progress, setProgress] = useState(0);
  const [isDragging, setIsDragging] = useState(false);

  const fileInputRef = useRef(null);
  const abortRef = useRef(null);
  const dragCounter = useRef(0);

  // Load folders once.
  useEffect(() => {
    (async () => {
      try {
        const data = await contentAPI.getMyContent();
        setFolders([
          ...(data.public?.subfolders || []),
          ...(data.private?.subfolders || []),
        ]);
      } catch (e) {
        // Non-fatal: user can still post to Default.
        console.warn('Could not load folders:', e);
      }
    })();
  }, []);

  // Revoke preview URLs on unmount / when items change out.
  useEffect(() => {
    return () => {
      items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mode = items[0]?.kind || null; // 'image' | 'video' | null

  const clearFiles = useCallback(() => {
    items.forEach((it) => URL.revokeObjectURL(it.previewUrl));
    setItems([]);
    setError('');
    setWarning('');
  }, [items]);

  const addFiles = useCallback((fileList) => {
    setError('');
    setWarning('');
    const incoming = Array.from(fileList || []).filter(Boolean);
    if (!incoming.length) return;

    // Validate each file up front.
    const errors = [];
    const valid = [];
    for (const f of incoming) {
      const msg = validate(f);
      if (msg) errors.push(msg);
      else valid.push(f);
    }
    if (!valid.length) {
      setError(errors[0]);
      return;
    }
    if (errors.length) setWarning(errors.join(' '));

    setItems((prev) => {
      // Talent tier: mixed media allowed — merge images + videos in the same post.
      if (isTalentTier) {
        const merged = [...prev];
        for (const f of valid) {
          const kind = kindOf(f);
          if (!kind) continue;
          const id = `${f.name}-${f.size}-${f.lastModified}`;
          if (merged.some((it) => it.id === id)) continue;
          if (merged.length >= MAX_MEDIA_PER_TALENT_POST) {
            setWarning(`Max ${MAX_MEDIA_PER_TALENT_POST} items per post — extra files ignored.`);
            break;
          }
          merged.push({ id, file: f, kind, previewUrl: URL.createObjectURL(f) });
        }
        return merged;
      }

      // Non-talent: classic 1-video OR up to 5 images/GIFs — no mixing.
      const firstNewKind = kindOf(valid[0]);
      const currentMode = prev[0]?.kind || firstNewKind;

      const filteredValid = valid.filter((f) => kindOf(f) === currentMode);
      if (filteredValid.length !== valid.length) {
        setWarning('A post can be a single video OR up to 5 images/GIFs — extra files were ignored.');
      }

      let next;
      if (currentMode === 'video') {
        prev.forEach((it) => URL.revokeObjectURL(it.previewUrl));
        const chosen = filteredValid[0];
        next = [{
          id: `${chosen.name}-${chosen.size}-${chosen.lastModified}`,
          file: chosen,
          kind: 'video',
          previewUrl: URL.createObjectURL(chosen),
        }];
      } else {
        const merged = [...prev];
        for (const f of filteredValid) {
          const id = `${f.name}-${f.size}-${f.lastModified}`;
          if (merged.some((it) => it.id === id)) continue;
          if (merged.length >= MAX_PHOTOS_PER_POST) {
            setWarning(`Max ${MAX_PHOTOS_PER_POST} images per post — extra files ignored.`);
            break;
          }
          merged.push({ id, file: f, kind: 'image', previewUrl: URL.createObjectURL(f) });
        }
        next = merged;
      }
      return next;
    });
  }, [isTalentTier]);

  const removeItem = (id) => {
    setItems((prev) => {
      const target = prev.find((it) => it.id === id);
      if (target) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((it) => it.id !== id);
    });
    setError('');
  };

  // --- Drag & drop wiring ------------------------------------------------
  const onDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current += 1;
    if (e.dataTransfer?.items?.length) setIsDragging(true);
  };
  const onDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
  };
  const onDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current -= 1;
    if (dragCounter.current <= 0) {
      dragCounter.current = 0;
      setIsDragging(false);
    }
  };
  const onDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current = 0;
    setIsDragging(false);
    if (uploadState === 'uploading') return;
    if (e.dataTransfer?.files?.length) addFiles(e.dataTransfer.files);
  };

  // --- Submit / cancel ----------------------------------------------------
  const canSubmit = items.length > 0 && uploadState !== 'uploading';

  const handleCancel = () => {
    if (abortRef.current) abortRef.current.abort();
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!canSubmit) return;

    // Resolve folder: existing selection OR inline new folder.
    let folderId = null;
    let newFolder = null;
    if (selectedFolderId === CREATE_FOLDER_OPT) {
      const trimmed = newFolderName.trim();
      if (!trimmed) {
        setError('Please give the new folder a name.');
        return;
      }
      newFolder = { name: trimmed, privacy: newFolderPrivacy };
    } else if (selectedFolderId) {
      folderId = selectedFolderId;
    } else {
      setError('Please select a folder or create a new one.');
      return;
    }

    setError('');
    setWarning('');
    setProgress(0);
    setUploadState('uploading');
    const controller = new AbortController();
    abortRef.current = controller;

    try {
      let data;
      if (isTalentTier) {
        // Talent tier — always use the mixed-media endpoint.
        data = await photosAPI.uploadMediaWithProgress(
          items.map((it) => it.file),
          { folderId, newFolder, description },
          { onProgress: setProgress, signal: controller.signal }
        );
      } else if (mode === 'video') {
        data = await videosAPI.uploadVideoWithProgress(items[0].file, folderId, description, {
          onProgress: setProgress,
          signal: controller.signal,
        });
      } else {
        data = await photosAPI.uploadPhotosWithProgress(
          items.map((it) => it.file),
          folderId,
          description,
          { onProgress: setProgress, signal: controller.signal }
        );
      }
      // Agency talents' posts wait for their agency before going live.
      const awaitingApproval = data?.approval_status === 'pending';
      setUploadState(awaitingApproval ? 'pending' : 'success');
      setProgress(1);
      setTimeout(() => {
        clearFiles();
        setDescription('');
        setSelectedFolderId(folder?.id ?? '');
        setNewFolderName('');
        setNewFolderPrivacy('public');
        setUploadState('idle');
        setProgress(0);
        if (onUpload) onUpload(data);
      }, awaitingApproval ? 2500 : 700);
    } catch (err) {
      if (err?.name === 'AbortError') {
        setWarning('Upload cancelled.');
      } else {
        setError(err?.message || 'Upload failed. Please try again.');
      }
      setUploadState('idle');
      setProgress(0);
    } finally {
      abortRef.current = null;
    }
  };

  const progressPct = Math.round(progress * 100);
  const totalBytes = useMemo(() => items.reduce((n, it) => n + it.file.size, 0), [items]);

  // --- Render -------------------------------------------------------------
  return (
    <form onSubmit={handleSubmit} className="upl">
      <header className="upl__header">
        <h2 className="upl__title">Create a post</h2>
        <p className="upl__subtitle">
          {isTalentTier
            ? `Up to ${MAX_MEDIA_PER_TALENT_POST} photos, videos, or GIFs in one post`
            : `Video (single) or up to ${MAX_PHOTOS_PER_POST} photos/GIFs`}
          {' · '}max {Math.round(MAX_UPLOAD_BYTES / 1024 / 1024)} MB each
        </p>
      </header>

      {items.length === 0 ? (
        <button
          type="button"
          className={`upl__dropzone ${isDragging ? 'is-dragging' : ''}`}
          onClick={() => fileInputRef.current?.click()}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
          aria-label="Choose files or drop them here"
        >
          <div className="upl__dropzone-icon" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="42" height="42" fill="none" stroke="currentColor" strokeWidth="1.6">
              <path d="M12 3v12" />
              <path d="M7 8l5-5 5 5" />
              <path d="M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2" />
            </svg>
          </div>
          <div className="upl__dropzone-primary">Drop files here or <span className="upl__link">browse</span></div>
          <div className="upl__dropzone-hint">JPG · PNG · WebP · GIF · HEIC · MP4 · MOV · WebM</div>
        </button>
      ) : (
        <div
          className={`upl__gallery ${isDragging ? 'is-dragging' : ''}`}
          onDragEnter={onDragEnter}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <div className={`upl__grid upl__grid--${mode}`}>
            {items.map((it) => (
              <div key={it.id} className="upl__thumb" data-kind={it.kind}>
                {it.kind === 'image' ? (
                  <img src={it.previewUrl} alt={it.file.name} loading="lazy" />
                ) : (
                  <video src={it.previewUrl} muted playsInline preload="metadata" />
                )}
                <button
                  type="button"
                  className="upl__thumb-remove"
                  onClick={() => removeItem(it.id)}
                  disabled={uploadState === 'uploading'}
                  aria-label={`Remove ${it.file.name}`}
                  title="Remove"
                >
                  ×
                </button>
                <div className="upl__thumb-meta">
                  <span className="upl__thumb-name" title={it.file.name}>{it.file.name}</span>
                  <span className="upl__thumb-size">{humanSize(it.file.size)}</span>
                </div>
              </div>
            ))}
          </div>

          <div className="upl__gallery-actions">
            {isTalentTier && items.length < MAX_MEDIA_PER_TALENT_POST && (
              <button
                type="button"
                className="upl__btn upl__btn--ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadState === 'uploading'}
              >
                + Add more
              </button>
            )}
            {!isTalentTier && mode === 'image' && items.length < MAX_PHOTOS_PER_POST && (
              <button
                type="button"
                className="upl__btn upl__btn--ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadState === 'uploading'}
              >
                + Add more
              </button>
            )}
            {!isTalentTier && mode === 'video' && (
              <button
                type="button"
                className="upl__btn upl__btn--ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadState === 'uploading'}
              >
                Replace video
              </button>
            )}
            <button
              type="button"
              className="upl__btn upl__btn--ghost upl__btn--danger"
              onClick={clearFiles}
              disabled={uploadState === 'uploading'}
            >
              Remove all
            </button>
            <div className="upl__gallery-total">{humanSize(totalBytes)} total</div>
          </div>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept={ACCEPT_ATTR}
        multiple={isTalentTier || mode !== 'video'}
        className="upl__file-input"
        onChange={(e) => {
          addFiles(e.target.files);
          // Reset so the same file can be re-selected after removal.
          e.target.value = '';
        }}
      />

      {folder ? (
        <div className="upl__field">
          <span className="upl__label">Folder</span>
          <div className="upl__input">{folder.name}</div>
        </div>
      ) : (
        <div className="upl__row">
          <label className="upl__field">
            <span className="upl__label">Folder</span>
            <select
              className="upl__input"
              value={selectedFolderId}
              onChange={(e) => setSelectedFolderId(e.target.value)}
              disabled={uploadState === 'uploading'}
              required
            >
              <option value="" disabled>Select a folder…</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>{f.name}</option>
              ))}
              <option value={CREATE_FOLDER_OPT}>+ Create new folder</option>
            </select>
          </label>
        </div>
      )}

      {selectedFolderId === CREATE_FOLDER_OPT && (
        <div className="upl__row" style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
          <label className="upl__field" style={{ flex: '1 1 200px' }}>
            <span className="upl__label">New folder name</span>
            <input
              type="text"
              className="upl__input"
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="e.g. Portfolio Work"
              maxLength={255}
              disabled={uploadState === 'uploading'}
              required
            />
          </label>
          <label className="upl__field" style={{ flex: '0 0 150px' }}>
            <span className="upl__label">Privacy</span>
            <select
              className="upl__input"
              value={newFolderPrivacy}
              onChange={(e) => setNewFolderPrivacy(e.target.value)}
              disabled={uploadState === 'uploading'}
            >
              <option value="public">Public</option>
              <option value="private">Private</option>
              <option value="hidden">Hidden</option>
            </select>
          </label>
        </div>
      )}

      <label className="upl__field">
        <span className="upl__label">Description <span className="upl__label-hint">(optional)</span></span>
        <textarea
          className="upl__input upl__textarea"
          placeholder="Say something about this post…"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          disabled={uploadState === 'uploading'}
          rows={3}
          maxLength={2000}
        />
      </label>

      {error && <div className="upl__msg upl__msg--error" role="alert">{error}</div>}
      {warning && !error && <div className="upl__msg upl__msg--warn" role="status">{warning}</div>}
      {uploadState === 'pending' && (
        <div className="upl__msg upl__msg--warn" role="status">
          Sent to your agency for approval. It will appear on the feed once they approve it.
        </div>
      )}

      {uploadState === 'uploading' && (
        <div className="upl__progress" aria-live="polite">
          <div className="upl__progress-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressPct}>
            <div className="upl__progress-fill" style={{ width: `${progressPct}%` }} />
          </div>
          <div className="upl__progress-meta">
            <span>Uploading… {progressPct}%</span>
            <button type="button" className="upl__btn upl__btn--ghost upl__btn--sm" onClick={handleCancel}>
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="upl__submit-row">
        <button
          type="submit"
          className="upl__btn upl__btn--primary"
          disabled={!canSubmit}
        >
          {uploadState === 'uploading' ? 'Uploading…' : uploadState === 'success' ? 'Posted!' : uploadState === 'pending' ? 'Sent for approval' : 'Post'}
        </button>
      </div>
    </form>
  );
}
