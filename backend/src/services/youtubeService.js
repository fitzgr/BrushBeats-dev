const axios = require("axios");
const { inferAgeBucketFromToothCount, clampTeethCount } = require("./ageInferenceService");
const { normalizeCountryCode } = require("./geoLocationService");
const { buildYoutubeSearchRequests, normalizeLanguageTag } = require("./youtubeQueryBuilder");
const { buildDurationMap, rankYoutubeCandidates } = require("./youtubeRankingService");
const { COUNTRY_TERMS, LANGUAGE_TERMS } = require("../config/musicContextConfig");

function buildUserMusicContext(input = {}) {
  const browserLanguage = normalizeLanguageTag(input.browserLanguage || "en-US");
  const countryCode = normalizeCountryCode(input.countryCode || "US");
  const targetBpm = Math.max(60, Math.min(220, Math.round(Number(input.targetBpm) || 120)));
  const toothCount = clampTeethCount(input.toothCount);

  return {
    browserLanguage,
    countryCode,
    ageBucket: inferAgeBucketFromToothCount(toothCount),
    targetBpm,
    genreHint: (input.genreHint || "").trim() || undefined
  };
}

async function fetchVideoDetails(apiKey, videoIds) {
  if (!videoIds.length) {
    return [];
  }

  const response = await axios.get("https://www.googleapis.com/youtube/v3/videos", {
    params: {
      key: apiKey,
      part: "contentDetails",
      id: videoIds.join(","),
      maxResults: Math.min(50, videoIds.length)
    },
    timeout: 8000
  });

  return response.data?.items || [];
}

async function executeSearchVariants(apiKey, requests) {
  const responses = await Promise.all(
    requests.map(async (request) => {
      const response = await axios.get("https://www.googleapis.com/youtube/v3/search", {
        params: {
          key: apiKey,
          ...request.params
        },
        timeout: 8000
      });

      return {
        request,
        items: response.data?.items || []
      };
    })
  );

  return responses;
}

async function searchYoutubeVideosByQuery({ query, maxResults = 8, channelId }) {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    return {
      items: [],
      warning: "YOUTUBE_API_KEY is not configured."
    };
  }

  const safeQuery = String(query || "").trim();
  const safeMaxResults = Math.max(1, Math.min(15, Math.round(Number(maxResults) || 8)));

  if (!safeQuery) {
    return {
      items: []
    };
  }

  const response = await axios.get("https://www.googleapis.com/youtube/v3/search", {
    params: {
      key: apiKey,
      part: "snippet",
      type: "video",
      q: safeQuery,
      ...(channelId && { channelId }),
      maxResults: safeMaxResults,
      videoEmbeddable: "true",
      videoSyndicated: "true",
      safeSearch: "moderate"
    },
    timeout: 8000
  });

  const items = (response.data?.items || [])
    .map((item) => {
      const videoId = item?.id?.videoId || null;
      if (!videoId) {
        return null;
      }

      return {
        videoId,
        title: item?.snippet?.title || null,
        channelTitle: item?.snippet?.channelTitle || null,
        channelId: item?.snippet?.channelId || null,
        publishedAt: item?.snippet?.publishedAt || null,
        thumbnailUrl:
          item?.snippet?.thumbnails?.medium?.url ||
          item?.snippet?.thumbnails?.default?.url ||
          null,
        youtubeUrl: `https://www.youtube.com/watch?v=${videoId}`,
        embedUrl: `https://www.youtube.com/embed/${videoId}`
      };
    })
    .filter(Boolean);

  return {
    items,
    query: safeQuery
  };
}

// Channel IDs confirmed against the artists' YouTube pages.
const artistChannels = new Map([
  ["taylor swift", "UCqECaJ8Gagnn7YCbPEzWH6g"],
  ["the beatles", "UCc4K7bAqpdBP8jh1j9XZAww"]
]);

function decodeSearchText(value) {
  return String(value ?? "").replace(/&(amp|apos|quot|lt|gt|#39);/gi, (entity) => ({
    "&amp;": "&", "&apos;": "'", "&quot;": '"', "&lt;": "<", "&gt;": ">", "&#39;": "'"
  })[entity.toLowerCase()]);
}

function normalizeMatchText(value) {
  return String(value ?? "").normalize("NFKD").replace(/\p{M}/gu, "")
    .toLowerCase().replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim();
}

function includesPhrase(text, phrase) {
  return Boolean(phrase) && ` ${normalizeMatchText(text)} `.includes(` ${phrase} `);
}

async function findSongVideos({ title, artist }) {
  const songName = normalizeMatchText(title);
  const artistName = normalizeMatchText(artist);
  const artistChannelId = artistChannels.get(artistName);
  const quotedTitle = `"${title.replaceAll('"', '')}"`;
  const query = `${quotedTitle} "${artist.replaceAll('"', '')}"`;
  const [general, official] = await Promise.all([
    searchYoutubeVideosByQuery({ query, maxResults: 15 }),
    artistChannelId
      ? searchYoutubeVideosByQuery({ query: quotedTitle, channelId: artistChannelId })
      : { items: [] }
  ]);
  if (general.warning) return general;

  const matches = new Map();
  for (const item of [...official.items, ...general.items]) {
    const artistChannel = Boolean(artistChannelId) && item.channelId === artistChannelId;
    const videoTitle = decodeSearchText(item.title);
    const channelTitle = decodeSearchText(item.channelTitle);
    if (!includesPhrase(videoTitle, songName)) continue;
    if (!artistChannel && !includesPhrase(videoTitle, artistName) && !includesPhrase(channelTitle, artistName)) continue;
    matches.set(item.videoId, { ...item, title: videoTitle, channelTitle, artistChannel });
  }

  return { items: [...matches.values()].sort((a, b) => Number(b.artistChannel) - Number(a.artistChannel)) };
}

async function searchYoutubeVideo({ title, artist, context = {} }) {
  const apiKey = process.env.YOUTUBE_API_KEY;

  if (!apiKey) {
    return {
      videoId: null,
      title: null,
      channelTitle: null,
      warning: "YOUTUBE_API_KEY is not configured."
    };
  }

  const userContext = buildUserMusicContext(context);
  const searchRequests = buildYoutubeSearchRequests(userContext, title, artist);
  const searchResponses = await executeSearchVariants(apiKey, searchRequests);
  const items = searchResponses.flatMap((entry) => entry.items || []);

  if (!items.length) {
    return {
      videoId: null,
      title: null,
      channelTitle: null
    };
  }

  const uniqueVideoIds = [...new Set(items.map((item) => item?.id?.videoId).filter(Boolean))].slice(0, 50);
  const videoDetails = await fetchVideoDetails(apiKey, uniqueVideoIds);
  const durationById = buildDurationMap(videoDetails);
  const localeHints = [
    ...(COUNTRY_TERMS[userContext.countryCode] || []),
    ...(LANGUAGE_TERMS[(userContext.browserLanguage || "en").split("-")[0]] || [])
  ];
  const ranked = rankYoutubeCandidates(items, userContext, {
    query: `${title} ${artist}`,
    localeHints,
    targetDurationSeconds: 120,
    durationById
  });

  const best = ranked[0]?.item || items[0];
  const bestVideoId = best?.id?.videoId || null;

  return {
    videoId: bestVideoId,
    title: best.snippet?.title || null,
    channelTitle: best.snippet?.channelTitle || null,
    selectedQueryVariant: searchRequests[0]?.query || null,
    context: userContext,
    rankingScore: ranked[0]?.score || 0,
    durationSeconds: durationById.get(bestVideoId) || null
  };
}

module.exports = {
  searchYoutubeVideo,
  searchYoutubeVideosByQuery,
  findSongVideos,
  buildUserMusicContext
};
