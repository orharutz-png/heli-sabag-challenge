import { describe, expect, it } from "vitest";
import { parseVideoUrl, UnsupportedVideoError } from "@/lib/video";

describe("video allowlist", () => {
  it.each([
    ["https://www.youtube.com/watch?v=M7lc1UVf-VE", "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?rel=0"],
    ["https://youtu.be/M7lc1UVf-VE", "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?rel=0"],
    ["https://www.youtube.com/shorts/M7lc1UVf-VE", "https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?rel=0"],
    ["https://vimeo.com/76979871", "https://player.vimeo.com/video/76979871?dnt=1"],
    ["https://vimeo.com/76979871/abcdef1234", "https://player.vimeo.com/video/76979871?dnt=1&h=abcdef1234"],
    ["https://player.vimeo.com/video/76979871?h=abcdef1234", "https://player.vimeo.com/video/76979871?dnt=1&h=abcdef1234"],
  ])("%s", (url, embed) => {
    expect(parseVideoUrl(url).embedUrl).toBe(embed);
  });

  it.each([
    "http://youtube.com/watch?v=M7lc1UVf-VE",
    "https://evil.example.com/embed/M7lc1UVf-VE",
    "https://youtube.com.evil.com/watch?v=M7lc1UVf-VE",
    "https://www.youtube.com/watch?v=bad",
    "https://vimeo.com/channels/staff",
    "javascript:alert(1)",
    "not a url",
  ])("rejects %s", (url) => {
    expect(() => parseVideoUrl(url)).toThrow(UnsupportedVideoError);
  });
});
