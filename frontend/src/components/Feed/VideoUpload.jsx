import React, { useRef, useState } from 'react';
import { videosAPI } from '../../services/api';

const VideoUpload = ({ onUpload }) => {
  const [video, setVideo] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const fileInputRef = useRef(null);

  const handleFileChange = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setError('Only video files are allowed.');
      return;
    }
    // Cloud Run has a ~32 MB request body limit; enforce a safe cap
    const MAX_UPLOAD_MB = 30;
    const sizeMB = file.size / (1024 * 1024);
    if (sizeMB > MAX_UPLOAD_MB) {
      setError(`Video is ${sizeMB.toFixed(1)} MB. Max allowed is ${MAX_UPLOAD_MB} MB.`);
      return;
    }
    setVideo(file);
    setError('');
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!video) {
      setError('Please select a video file.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const data = await videosAPI.uploadVideo(video, title, description);
      setVideo(null);
      setTitle('');
      setDescription('');
      if (onUpload) onUpload(data);
    } catch (e) {
      setError(e?.message || 'Upload failed');
    }
    setLoading(false);
  };

  return (
    <form onSubmit={handleSubmit} className="uploadCard">
      <div className="uploadHeader">
        <div className="uploadTitle">Create a post</div>
        <div className="uploadSubtitle">Upload a short video</div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="video/*"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      <div className="uploadRow">
        <button
          type="button"
          className="uploadButtonSecondary"
          onClick={() => fileInputRef.current?.click()}
          disabled={loading}
        >
          {video ? 'Change video' : 'Choose a video'}
        </button>
        <div className="uploadFileName" title={video?.name || ''}>
          {video ? video.name : 'No file selected'}
        </div>
      </div>

      <input
        className="uploadInput"
        type="text"
        placeholder="Title (optional)"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        disabled={loading}
      />

      <textarea
        className="uploadTextarea"
        placeholder="Description (optional)"
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        disabled={loading}
        rows={4}
      />

      <button type="submit" className="uploadButtonPrimary" disabled={loading || !video}>
        {loading ? 'Uploading…' : 'Post'}
      </button>

      {error ? <div className="uploadError">{error}</div> : null}
    </form>
  );
};

export default VideoUpload;
