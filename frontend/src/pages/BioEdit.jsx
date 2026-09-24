import { useEffect, useRef, useState } from "react";
import BottomNav from "../components/layout/BottomNav";
import "../styles/Settings.css";
import "../styles/BioEdit.css";
import { SettingsLayout } from "../components/layout/SettingsLayout";
import { useAuth } from "../hooks/useAuth";
import { sanitizeBioHtml, BIO_MAX_LENGTH } from "../utils/bio";

/**
 * Bio editor with a B/I/U + list toolbar. contentEditable div that emits
 * HTML; the initial value is sanitized on mount and the backend + DOMPurify
 * re-sanitize on save. Length is measured on the raw HTML string.
 */
export default function EditBio({ onNavigateToMainProfile, onNavigate }) {
  const { user, updateBio } = useAuth();
  const editorRef = useRef(null);
  const [bioHtml, setBioHtml] = useState(() => sanitizeBioHtml(user?.bio || ""));
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [activeMarks, setActiveMarks] = useState({
    bold: false, italic: false, underline: false,
    ul: false, ol: false,
  });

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
        ul: document.queryCommandState('insertUnorderedList'),
        ol: document.queryCommandState('insertOrderedList'),
      });
    } catch { /* jsdom / SSR */ }
  };

  const applyCmd = (cmd) => {
    editorRef.current?.focus();
    try { document.execCommand(cmd, false); } catch { /* no-op */ }
    setBioHtml(editorRef.current?.innerHTML || "");
    refreshMarks();
  };

  const onInput = () => {
    setBioHtml(editorRef.current?.innerHTML || "");
    setError("");
    refreshMarks();
  };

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
  const pct = Math.min(100, (chars / BIO_MAX_LENGTH) * 100);
  const overLimit = chars > BIO_MAX_LENGTH;

  const ToolButton = ({ cmd, active, label, shortcut, children }) => (
    <button
      type="button"
      className={`bio-tool ${active ? 'is-active' : ''}`}
      onMouseDown={(e) => { e.preventDefault(); applyCmd(cmd); }}
      aria-label={label}
      aria-pressed={active}
      title={shortcut ? `${label} (${shortcut})` : label}
    >
      {children}
    </button>
  );

  return (
    <div className="appShell">
      <SettingsLayout onNavigateToMainProfile={onNavigateToMainProfile}>
        <div className="settings-header">
          <h1>Edit Bio</h1>
        </div>

        <div className="bio-editor">
          <div className="bio-toolbar" role="toolbar" aria-label="Text formatting">
            <ToolButton cmd="bold" active={activeMarks.bold} label="Bold" shortcut="Ctrl+B">
              <b>B</b>
            </ToolButton>
            <ToolButton cmd="italic" active={activeMarks.italic} label="Italic" shortcut="Ctrl+I">
              <i>I</i>
            </ToolButton>
            <ToolButton cmd="underline" active={activeMarks.underline} label="Underline" shortcut="Ctrl+U">
              <u>U</u>
            </ToolButton>
            <span className="bio-toolbar-sep" aria-hidden="true" />
            <ToolButton cmd="insertUnorderedList" active={activeMarks.ul} label="Bulleted list">
              {/* Simple bullet-list glyph — 3 dots + 3 lines */}
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <circle cx="4" cy="5" r="1.4" fill="currentColor" />
                <circle cx="4" cy="10" r="1.4" fill="currentColor" />
                <circle cx="4" cy="15" r="1.4" fill="currentColor" />
                <rect x="8" y="4" width="10" height="2" rx="1" fill="currentColor" />
                <rect x="8" y="9" width="10" height="2" rx="1" fill="currentColor" />
                <rect x="8" y="14" width="10" height="2" rx="1" fill="currentColor" />
              </svg>
            </ToolButton>
            <ToolButton cmd="insertOrderedList" active={activeMarks.ol} label="Numbered list">
              <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <text x="2" y="7" fontSize="5" fontWeight="700" fill="currentColor">1.</text>
                <text x="2" y="12" fontSize="5" fontWeight="700" fill="currentColor">2.</text>
                <text x="2" y="17" fontSize="5" fontWeight="700" fill="currentColor">3.</text>
                <rect x="8" y="4" width="10" height="2" rx="1" fill="currentColor" />
                <rect x="8" y="9" width="10" height="2" rx="1" fill="currentColor" />
                <rect x="8" y="14" width="10" height="2" rx="1" fill="currentColor" />
              </svg>
            </ToolButton>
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
            <div className="bio-progress" aria-hidden="true">
              <div
                className={`bio-progress-bar ${overLimit ? 'is-over' : ''}`}
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className={`bio-count ${overLimit ? 'is-over' : ''}`}>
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
