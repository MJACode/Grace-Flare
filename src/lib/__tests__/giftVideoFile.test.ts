import { videoFileProblem } from "@/lib/giftVideoFile";

describe("videoFileProblem", () => {
  const MB = 1024 * 1024;

  it("accepts a short MP4, MOV or WebM", () => {
    expect(videoFileProblem({ type: "video/mp4", size: 5 * MB }, 30)).toBeNull();
    expect(videoFileProblem({ type: "video/quicktime", size: 5 * MB }, 60)).toBeNull();
    expect(videoFileProblem({ type: "video/webm;codecs=vp8,opus", size: 5 * MB }, 12)).toBeNull();
  });

  it("refuses other file types", () => {
    expect(videoFileProblem({ type: "video/x-msvideo", size: MB }, 10)).toMatch(/file type/);
    expect(videoFileProblem({ type: "image/png", size: MB }, 10)).toMatch(/file type/);
  });

  it("refuses files over 100 MB", () => {
    expect(videoFileProblem({ type: "video/mp4", size: 100 * MB + 1 }, 10)).toMatch(/100 MB/);
  });

  it("refuses videos over 60 seconds", () => {
    expect(videoFileProblem({ type: "video/mp4", size: MB }, 61)).toMatch(/up to 60 seconds\. That one is 61/);
  });

  it("refuses a video whose length can't be read", () => {
    expect(videoFileProblem({ type: "video/mp4", size: MB }, null)).toMatch(/couldn't check how long/);
  });
});
