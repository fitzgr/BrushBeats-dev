import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { getSongVideos } from "../api/client";
import { normalizePlayerVideoId } from "../lib/playerVideoId";

export default function SongVideoPicker({ song, onClose, onChoose }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const [result, setResult] = useState(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  useEffect(() => {
    let active = true;
    getSongVideos(song).then(
      (response) => {
        if (active) setResult(response);
      },
      () => {
        if (active) setResult({ warning: true });
      }
    );
    return () => { active = false; };
  }, [song]);

  const videos = (result?.items || []).filter((video) => normalizePlayerVideoId(video.videoId));

  return (
    <dialog
      ref={dialogRef}
      className="song-video-picker"
      aria-labelledby="song-video-picker-title"
      onCancel={onClose}
    >
      <header className="song-video-picker-header">
        <div>
          <h2 id="song-video-picker-title">{t("music.videoPicker.title")}</h2>
          <p>{song.title} · {song.artist}</p>
        </div>
        <button type="button" className="action-btn secondary" onClick={onClose}>{t("music.videoPicker.close")}</button>
      </header>
      <div className="song-video-picker-body">
        <div className="song-video-status" role="status">
          {!result && t("music.videoPicker.loading")}
          {result?.warning && t("music.videoPicker.error")}
          {result && !result.warning && !videos.length && t("music.videoPicker.empty")}
          {videos.length > 0 && !videos.some((video) => video.artistChannel) && t("music.videoPicker.noArtistChannel")}
        </div>
        <ul className="song-video-results">
          {videos.map((video) => {
            const uploader = video.channelTitle || t("music.videoPicker.unknownUploader");
            return (
              <li key={video.videoId}>
                {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy" width="96" height="54" />}
                <div className="song-video-details">
                  <strong>{uploader}</strong>
                  {video.artistChannel && <span className="song-video-channel-label">{t("music.videoPicker.artistChannel")}</span>}
                  <span className="song-video-title">{video.title}</span>
                </div>
                <button
                  type="button"
                  className="action-btn secondary"
                  aria-label={t("music.videoPicker.queueVideo", { title: video.title, uploader })}
                  onClick={() => onChoose(video)}
                >
                  {t("common.buttons.queue")}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </dialog>
  );
}
