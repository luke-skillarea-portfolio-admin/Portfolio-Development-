import { useEffect, useRef, useState } from "react";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import "../styles/BioEdit.css";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import { useAuth } from "../hooks/useAuth";
import { sanitizeBioHtml, BIO_MAX_LENGTH } from "../utils/bio";

/**
 * Bio editor with a small B/I/U toolbar.
 *
 * The editor is a contentEditable div that emits HTML. We sanitize the initial
 * value on mount and rely on the backend + DOMPurify to re-sanitize on save.
 * Length is measured on the raw HTML string (matches the server cap).
 */
export default function EditBio({ onNavigateToMainProfile, onNavigate }) {
  const { user, updateBio } = useAuth();
  const editorRef = useRef(null);
  const [bioHtml, setBioHtml] = useState(() => sanitizeBioHtml(user?.bio || ""));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeMarks, setActiveMarks] = useState({ bold: false, italic: false, underline: false });

  // Seed the editor exactly once — subsequent edits are managed by the browser.
  useEffect(() => {
    if (editorRef.current && editorRef.current.innerHTML !== bioHtml) {
      editorRef.current.innerHTML = bioHtml;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refreshMarks = () => {
    try {
      setActiveMarks({
        bold: document.queryCommandState('bold'),
        italic: document.queryCommandState('italic'),
        underline: document.queryCommandState('underline'),
      });
    } catch { /* jsdom / SSR */ }
  };

  const applyMark = (cmd) => {
    editorRef.current?.focus();
    // execCommand is deprecated but universally supported and the tiniest way to
    // toggle inline formatting inside a contentEditable. When it eventually goes
    // away, this file swaps to a Selection/Range implementation.
    try { document.execCommand(cmd, false); } catch { /* no-op */ }
    setBioHtml(editorRef.current?.innerHTML || "");
    refreshMarks();
  };

  const onInput = () => {
    setBioHtml(editorRef.current?.innerHTML || "");
    setError("");
    refreshMarks();
  };

  // Block runaway input past the cap — prevents pasting a novel.
  const onBeforeInput = (e) => {
    const current = editorRef.current?.innerHTML || "";
    if (current.length >= BIO_MAX_LENGTH && e.inputType !== 'deleteContentBackward' && e.inputType !== 'deleteContentForward') {
      e.preventDefault();
      setError(`Bio can be at most ${BIO_MAX_LENGTH} characters.`);
    }
  };

  const handleSave = async () => {
    setError("");
    const cleaned = sanitizeBioHtml(bioHtml);
    if (cleaned.length > BIO_MAX_LENGTH) {
      setError(`Bio too long (${cleaned.length}/${BIO_MAX_LENGTH}).`);
      return;
    }
    setSaving(true);
    try {
      const result = await updateBio(cleaned);
      if (!result.success) {
        setError(result.error || "Failed to save bio.");
        return;
      }
      if (onNavigateToMainProfile) onNavigateToMainProfile();
    } finally {
      setSaving(false);
    }
  };

  const chars = bioHtml.length;

  return (
    <div className="appShell">
      <SettingsLayout onNavigateToMainProfile={onNavigateToMainProfile}>
        <div className="settings-header">
          <h1>Edit Bio</h1>
        </div>

        <div className="bio-editor">
          <div className="bio-toolbar" role="toolbar" aria-label="Text formatting">
            <button
              type="button"
              className={`bio-tool ${activeMarks.bold ? 'is-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); applyMark('bold'); }}
              aria-label="Bold"
              aria-pressed={activeMarks.bold}
              title="Bold (Ctrl+B)"
            >
              <b>B</b>
            </button>
            <button
              type="button"
              className={`bio-tool ${activeMarks.italic ? 'is-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); applyMark('italic'); }}
              aria-label="Italic"
              aria-pressed={activeMarks.italic}
              title="Italic (Ctrl+I)"
            >
              <i>I</i>
            </button>
            <button
              type="button"
              className={`bio-tool ${activeMarks.underline ? 'is-active' : ''}`}
              onMouseDown={(e) => { e.preventDefault(); applyMark('underline'); }}
              aria-label="Underline"
              aria-pressed={activeMarks.underline}
              title="Underline (Ctrl+U)"
            >
              <u>U</u>
            </button>
          </div>

          <div
            ref={editorRef}
            className="bio-input"
            contentEditable
            role="textbox"
            aria-label="Bio"
            aria-multiline="true"
            onInput={onInput}
            onBeforeInput={onBeforeInput}
            onKeyUp={refreshMarks}
            onMouseUp={refreshMarks}
            data-placeholder="Tell people about yourself…"
            suppressContentEditableWarning
          />

          <div className="bio-meta">
            <span className={`bio-count ${chars > BIO_MAX_LENGTH ? 'is-over' : ''}`}>
              {chars} / {BIO_MAX_LENGTH}
            </span>
          </div>

          {error && <div className="bio-error" role="alert">{error}</div>}

          <button
            type="button"
            className="save-bio-button"
            onClick={handleSave}
            disabled={saving}
          >
            {saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      </SettingsLayout>
      <BottomNav onNavigate={onNavigate} />
    </div>
  );
}
