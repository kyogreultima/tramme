// The places a film is published to (plan D8): this file only holds their
// figures, so that when a platform changes its limits one line here changes.
// Each says where its figures were read and when; check them again before
// changing them. Loudness: -14 LUFS for what plays on phones and the web, -23
// for a master (EBU R128). The hidden zones are the shares of the frame each
// app's interface covers (its bar at the top, its buttons on the right, the
// caption at the bottom), for the safe-zone check.

import { m } from './i18n/index.ts';

export interface Destination {
  id: string;
  /** a key of the catalog (publish.dest.*) */
  label: string;
  group: 'video' | 'social' | 'message' | 'web' | 'edit';
  width: number;
  /** none: the film's own proportions at this width */
  height?: number;
  fps: number;
  /** seconds at most */
  maxSeconds?: number;
  /** bytes at most: the export aims under it */
  maxBytes?: number;
  format: 'mp4' | 'webm' | 'gif';
  /** LUFS aimed at; null: no sound */
  loudness: number | null;
  /** plays in a loop without sound (a website's background) */
  silentLoop?: boolean;
  /** what the app's interface covers, as shares of the frame */
  hidden?: { top: number; right: number; bottom: number; left: number };
  /** where the figures were read, and when */
  source: { url: string; checked: string };
}

const CHECKED = '2026-12-24';
/** the social verticals' interface: the top bar, the column of buttons, the caption and the account (TikTok, Reels, Shorts) */
const VERTICAL_UI = { top: 0.14, right: 140 / 1080, bottom: 0.35, left: 0.06 };

export const DESTINATIONS: Destination[] = [
  // the five of before, their ids kept (the assistant's tool names them)
  { id: 'short', label: m('publish.short'), group: 'social', width: 1080, height: 1920, fps: 30, maxSeconds: 60, format: 'mp4', loudness: -14, hidden: VERTICAL_UI, source: { url: 'https://support.google.com/youtube/answer/15424877', checked: CHECKED } },
  { id: 'square', label: m('publish.square'), group: 'social', width: 1080, height: 1080, fps: 30, maxSeconds: 60, format: 'mp4', loudness: -14, source: { url: 'https://www.socialmediatoday.com/news/instagram-officially-expands-reels-length-to-3-minutes/737766/', checked: CHECKED } },
  { id: 'landscape', label: m('publish.landscape'), group: 'video', width: 1920, height: 1080, fps: 30, format: 'mp4', loudness: -14, source: { url: 'https://support.google.com/youtube/answer/15424877', checked: CHECKED } },
  { id: 'master', label: m('publish.master'), group: 'edit', width: 3840, height: 2160, fps: 30, format: 'mp4', loudness: -23, source: { url: 'https://tech.ebu.ch/publications/r128', checked: CHECKED } },
  { id: 'gif', label: m('publish.gif'), group: 'web', width: 640, fps: 15, maxSeconds: 15, format: 'gif', loudness: null, source: { url: 'https://www.w3.org/Graphics/GIF/spec-gif89a.txt', checked: CHECKED } },
  // video sites
  { id: 'youtube-1440', label: m('publish.dest.youtube1440'), group: 'video', width: 2560, height: 1440, fps: 30, format: 'mp4', loudness: -14, source: { url: 'https://support.google.com/youtube/answer/15424877', checked: CHECKED } },
  { id: 'youtube-4k', label: m('publish.dest.youtube4k'), group: 'video', width: 3840, height: 2160, fps: 30, format: 'mp4', loudness: -14, source: { url: 'https://support.google.com/youtube/answer/15424877', checked: CHECKED } },
  // Shorts: up to three minutes, square or vertical
  { id: 'youtube-shorts', label: m('publish.dest.youtubeShorts'), group: 'social', width: 1080, height: 1920, fps: 30, maxSeconds: 180, format: 'mp4', loudness: -14, hidden: VERTICAL_UI, source: { url: 'https://support.google.com/youtube/answer/15424877', checked: CHECKED } },
  // TikTok: every account posts 3 minutes (some 10), 4 GB at most, 23 to 60 fps
  { id: 'tiktok', label: m('publish.dest.tiktok'), group: 'social', width: 1080, height: 1920, fps: 30, maxSeconds: 180, maxBytes: 4e9, format: 'mp4', loudness: -14, hidden: VERTICAL_UI, source: { url: 'https://developers.tiktok.com/doc/content-posting-api-media-requirements', checked: CHECKED } },
  // Instagram: Reels up to three minutes since Jan 18, 2025; a Story shows 60 s at a time
  { id: 'reels', label: m('publish.dest.reels'), group: 'social', width: 1080, height: 1920, fps: 30, maxSeconds: 180, format: 'mp4', loudness: -14, hidden: VERTICAL_UI, source: { url: 'https://www.socialmediatoday.com/news/instagram-officially-expands-reels-length-to-3-minutes/737766/', checked: CHECKED } },
  { id: 'story', label: m('publish.dest.story'), group: 'social', width: 1080, height: 1920, fps: 30, maxSeconds: 60, format: 'mp4', loudness: -14, hidden: { top: 0.12, right: 0.06, bottom: 0.18, left: 0.06 }, source: { url: 'https://clipchamp.com/en/blog/instagram-video-length-limit-reels-igtv-stories-lives/', checked: CHECKED } },
  { id: 'instagram-portrait', label: m('publish.dest.instagramPortrait'), group: 'social', width: 1080, height: 1350, fps: 30, maxSeconds: 180, format: 'mp4', loudness: -14, source: { url: 'https://www.socialmediatoday.com/news/instagram-officially-expands-reels-length-to-3-minutes/737766/', checked: CHECKED } },
  // Facebook: a Reel has no length at most, vertical or horizontal, MP4
  { id: 'facebook', label: m('publish.dest.facebook'), group: 'social', width: 1080, height: 1920, fps: 30, format: 'mp4', loudness: -14, hidden: VERTICAL_UI, source: { url: 'https://creators.facebook.com/tools/reels', checked: CHECKED } },
  // LinkedIn: 15 minutes, 5 GB, 1:2.4 to 2.4:1, 10 to 60 fps
  { id: 'linkedin', label: m('publish.dest.linkedin'), group: 'social', width: 1920, height: 1080, fps: 30, maxSeconds: 900, maxBytes: 5e9, format: 'mp4', loudness: -14, source: { url: 'https://www.socialmediatoday.com/news/linkedin-video-posting-tips-specs-2025/746552/', checked: CHECKED } },
  // X: 140 s and 512 MB without a subscription
  { id: 'x', label: m('publish.dest.x'), group: 'social', width: 1920, height: 1080, fps: 30, maxSeconds: 140, maxBytes: 512e6, format: 'mp4', loudness: -14, source: { url: 'https://help.x.com/en/using-x/x-videos', checked: CHECKED } },
  // messages: WhatsApp sends a video of 16 MB at most as a video; Discord takes 20 MB without Nitro (since Aug 2026); an e-mail, 25 MB with its text
  { id: 'whatsapp', label: m('publish.dest.whatsapp'), group: 'message', width: 1280, fps: 30, maxBytes: 15.5e6, format: 'mp4', loudness: -14, source: { url: 'https://docs.aws.amazon.com/social-messaging/latest/userguide/supported-media-types.html', checked: CHECKED } },
  { id: 'discord', label: m('publish.dest.discord'), group: 'message', width: 1280, fps: 30, maxBytes: 19.5e6, format: 'mp4', loudness: -14, source: { url: 'https://support.discord.com/hc/en-us/articles/25444343291031', checked: CHECKED } },
  { id: 'email', label: m('publish.dest.email'), group: 'message', width: 1280, fps: 30, maxBytes: 20e6, format: 'mp4', loudness: -14, source: { url: 'https://support.google.com/mail/answer/6584', checked: CHECKED } },
  // the web: a background that loops without sound, MP4 and WebM; a banner with transparency
  { id: 'web-loop', label: m('publish.dest.webLoop'), group: 'web', width: 1920, fps: 30, format: 'mp4', loudness: null, silentLoop: true, source: { url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video', checked: CHECKED } },
  { id: 'web-loop-webm', label: m('publish.dest.webLoopWebm'), group: 'web', width: 1920, fps: 30, format: 'webm', loudness: null, silentLoop: true, source: { url: 'https://developer.mozilla.org/en-US/docs/Web/HTML/Reference/Elements/video', checked: CHECKED } },
  { id: 'banner', label: m('publish.dest.banner'), group: 'web', width: 1280, fps: 30, format: 'webm', loudness: null, source: { url: 'https://developer.mozilla.org/en-US/docs/Web/Media/Guides/Formats/Video_codecs', checked: CHECKED } },
];
