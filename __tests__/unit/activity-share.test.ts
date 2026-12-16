import { describe, expect, it } from "vitest";
import { activityShareData, shareHeaderImages, shareImageMask, type ShareCardData } from "@/lib/share";
import { canSubmitActivityTalk, hasActivityTalkSection } from "@/lib/activities/capabilities";
import { productionMeeting, productionRecruitment } from "@/app/dev/share-preview/production-samples";

describe("activity sharing capabilities", () => {
  it("keeps the published meeting's real talk and speaker together", () => {
    const card = activityShareData(productionMeeting, "cn", new Date("2026-10-15T08:00:00.000Z"));
    expect(card.path).toBe(`/activities/${productionMeeting.id}`);
    expect(card.agenda).toEqual([{ title: "了解游戏的制作与上线", speaker: "吃药图书" }]);
    expect(card.talkSubmissionOpen).toBe(true);
  });

  it("lets a general event accept talks independently of ordinary registration", () => {
    const event = {
      ...productionRecruitment,
      status: "PUBLISHED",
      endTime: "2099-10-11T09:00:00.000Z",
      registrationOpen: false,
      talkSubmissionOpen: true,
      talks: [{ title: "试玩分享", speaker: "小布" }],
    };
    expect(canSubmitActivityTalk(event)).toBe(true);
    expect(hasActivityTalkSection(event)).toBe(true);
    expect(activityShareData(event, "cn").agenda).toEqual([{ title: "试玩分享", speaker: "小布" }]);
    expect(canSubmitActivityTalk({ ...event, talkSubmissionOpen: false })).toBe(false);
    expect(canSubmitActivityTalk({ ...event, status: "DRAFT" })).toBe(false);
    expect(canSubmitActivityTalk({ ...event, endTime: "2020-01-01T00:00:00.000Z" })).toBe(false);
  });
});

describe("活动分享卡片的卡头图片候选", () => {
  it("把议程内配图加入候选，排在封面与海报之后并按 URL 去重", () => {
    const card = activityShareData({
      ...productionMeeting,
      coverImage: "https://cdn.example/cover.png",
      relatedImages: [{ title: "海报", url: "https://cdn.example/poster.png" }],
      talks: [
        { title: "议程一", imageUrl: "https://cdn.example/agenda-a.png" },
        { title: "无配图议程", imageUrl: null },
        { title: "议程一复用", imageUrl: "https://cdn.example/agenda-a.png" },
      ],
      proposals: [
        { title: "分享申请", imageUrl: "https://cdn.example/proposal.png" },
        { title: "复用封面", imageUrl: "https://cdn.example/cover.png" },
      ],
    }, "cn", new Date("2026-10-15T08:00:00.000Z"));
    expect(card.headerImages).toEqual([
      { title: "活动封面", url: "https://cdn.example/cover.png" },
      { title: "海报", url: "https://cdn.example/poster.png" },
      { title: "议程一", url: "https://cdn.example/agenda-a.png" },
      { title: "分享申请", url: "https://cdn.example/proposal.png" },
    ]);
    expect(shareHeaderImages(card)).toEqual(card.headerImages);
  });

  it("没有活动封面时也能用议程配图当卡头", () => {
    const card = activityShareData({
      ...productionMeeting,
      coverImage: null,
      talks: [{ title: "带图议程", imageUrl: "https://cdn.example/agenda.png" }],
      proposals: [],
    }, "cn", new Date("2026-10-15T08:00:00.000Z"));
    expect(card.headerImages).toEqual([{ title: "带图议程", url: "https://cdn.example/agenda.png" }]);
    expect(shareHeaderImages(card)).toHaveLength(1);
  });
});

describe("shareHeaderImages", () => {
  it("uses published work covers for a member card", () => {
    const data: ShareCardData = {
      kind: "member",
      title: "小布",
      path: "/members/x",
      summary: "",
      works: [
        { slug: "a", title: "铅雨2", image: "https://cdn.example/a.png" },
        { slug: "b", title: "无封面", image: null },
        { slug: "c", title: "铅雨2 复用", image: "https://cdn.example/a.png" },
      ],
    };
    expect(shareHeaderImages(data)).toEqual([{ title: "铅雨2", url: "https://cdn.example/a.png" }]);
  });
});

describe("shareImageMask endpoints", () => {
  it("can show the complete image or the complete mask", () => {
    expect(shareImageMask(0, 0)).toBe("linear-gradient(black, black)");
    expect(shareImageMask(100, 100)).toBe("linear-gradient(transparent, transparent)");
  });
});
