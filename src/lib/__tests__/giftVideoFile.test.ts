import { formatTimeLeft, videoFileProblem } from "@/lib/giftVideoFile";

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

  it("only suggests recording here when the browser can", () => {
    expect(videoFileProblem({ type: "video/mp4", size: MB }, null)).toMatch(/Try recording one here/);
    const noRecorder = videoFileProblem({ type: "video/mp4", size: MB }, null, false);
    expect(noRecorder).toBe("We couldn't check how long that video is. Try a different video, or an MP4.");
  });
});

describe("formatTimeLeft", () => {
  it("shows a full minute as 1:00, not 0:60", () => {
    expect(formatTimeLeft(60)).toBe("1:00");
  });

  it("pads seconds and never goes below zero", () => {
    expect(formatTimeLeft(59)).toBe("0:59");
    expect(formatTimeLeft(9)).toBe("0:09");
    expect(formatTimeLeft(0)).toBe("0:00");
    expect(formatTimeLeft(-3)).toBe("0:00");
  });
});
