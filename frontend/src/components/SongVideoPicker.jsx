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
      <header>
        <h2 id="song-video-picker-title">{t("music.videoPicker.title")}</h2>
        <button type="button" className="action-btn secondary" onClick={onClose}>{t("music.videoPicker.close")}</button>
      </header>
      <p>{song.title} · {song.artist}</p>
      <div role="status">
        {!result && t("music.videoPicker.loading")}
        {result?.warning && t("music.videoPicker.error")}
        {result && !result.warning && !videos.length && t("music.videoPicker.empty")}
        {videos.length > 0 && !videos.some((video) => video.artistChannel) && t("music.videoPicker.noArtistChannel")}
      </div>
      <ul className="song-video-results">
        {videos.map((video) => (
          <li key={video.videoId}>
            {video.thumbnailUrl && <img src={video.thumbnailUrl} alt="" loading="lazy" width="96" height="54" />}
            <div>
              <strong>{video.title}</strong>
              <span>{video.channelTitle || t("music.videoPicker.unknownUploader")}</span>
              {video.artistChannel && <span>{t("music.videoPicker.artistChannel")}</span>}
            </div>
            <button
              type="button"
              className="action-btn secondary"
              aria-label={t("music.videoPicker.queueVideo", { title: video.title, uploader: video.channelTitle || t("music.videoPicker.unknownUploader") })}
              onClick={() => onChoose(video)}
            >
              {t("common.buttons.queue")}
            </button>
          </li>
        ))}
      </ul>
    </dialog>
  );
}
