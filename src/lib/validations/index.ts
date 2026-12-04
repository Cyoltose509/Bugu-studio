/**
 * Zod 验证 Schema
 */

import { z } from "zod";

// ============================================================
// 认证相关
// ============================================================

export const loginSchema = z.object({
  email: z.string().email("邮箱格式不正确").max(255),
  password: z.string().min(8, "密码至少 8 位").max(128),
});

export const registerSchema = z.object({
  email: z.string().email("邮箱格式不正确").max(255),
  password: z
    .string()
    .min(8, "密码至少 8 位")
    .max(128),
  name: z.string().min(1, "昵称不能为空").max(50),
  inviteCode: z.string().max(50).optional(),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1),
    newPassword: z
      .string()
      .min(8, "密码至少 8 位")
      .max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.newPassword === data.confirmPassword, {
    message: "两次密码不一致",
    path: ["confirmPassword"],
  });

/** 邮箱验证码校验 */
export const verifyCodeSchema = z.object({
  email: z.string().email("邮箱格式不正确").max(255),
  code: z.string().length(6, "验证码为 6 位数字").regex(/^\d{6}$/, "验证码格式不正确"),
});

/** 忘记密码 — 申请重置 */
export const forgotPasswordSchema = z.object({
  email: z.string().email("邮箱格式不正确").max(255),
});

/** 重置密码 — 执行重置 */
export const resetPasswordSchema = z
  .object({
    token: z.string().min(1, "令牌不能为空"),
    password: z.string().min(8, "密码至少 8 位").max(128),
    confirmPassword: z.string(),
  })
  .refine((data) => data.password === data.confirmPassword, {
    message: "两次密码不一致",
    path: ["confirmPassword"],
  });

// ============================================================
// 作品相关
// ============================================================

export const linkEntrySchema = z.object({
  label: z.string().min(1, "链接标签不能为空").max(50),
  url: z.string().url("请输入有效的 URL"),
});

export const projectCreateSchema = z.object({
  title: z.string().min(1, "标题不能为空").max(200),
  subtitle: z.string().max(300).optional(),
  description: z.string().min(10, "简介至少 10 字").max(10000),
  type: z.enum(["IN_DEVELOPMENT", "TRIAL_DEMO", "OFFICIAL_RELEASE"]),
  developYear: z
    .number()
    .int()
    .min(2000)
    .max(new Date().getFullYear() + 1),
  links: z.array(linkEntrySchema).max(20).default([]),
  coverImage: z.string().max(2048).optional(),
  techStack: z.array(z.string().max(50)).max(20).default([]),
  tagIds: z.array(z.string()).default([]),
  customTags: z.array(z.string().min(1).max(30)).default([]),
  memberRoles: z
    .array(
      z
        .object({
          memberId: z.string().optional(),
          userId: z.string().optional(),
          externalName: z.string().max(100).optional(),
          roles: z.array(z.string().max(30)).min(1).default(["制作"]),
        })
        .refine((d) => d.memberId || d.userId || d.externalName, {
          message: "必须提供 memberId（社团成员）、userId（登录用户）或 externalName（外部成员）",
        })
    )
    .max(50)
    .default([]),
  images: z
    .array(
      z.object({
        url: z.string().max(2048),
        altText: z.string().max(200).optional(),
      })
    )
    .max(20)
    .optional(),
  awards: z.array(z.string().max(100)).default([]),
  aiUsages: z.array(z.string().max(50)).max(10).default([]),
  platforms: z.array(z.string().max(50)).max(10).default([]),
  /** true = 标记为已鸽；false = 重启（清空停更标记） */
  shelved: z.boolean().optional(),
  shelvedReason: z.string().max(300).optional(),
});

export const projectUpdateSchema = projectCreateSchema.partial();

export const reviewSchema = z.object({
  approved: z.boolean(),
  note: z.string().max(2000).optional(),
});

// ============================================================
// 作品更新日志（ProjectLog）
// ============================================================

/** B 站 BV 号：BV + 10 位字母数字 */
const BV_ID_RE = /^BV[0-9A-Za-z]{10}$/;

const logMediaUrl = z.string().min(1).max(2048);

const logStageEnum = z.enum([
  "IN_DEVELOPMENT",
  "TRIAL_DEMO",
  "OFFICIAL_RELEASE",
]);

export const projectLogCreateSchema = z
  .object({
    kind: z.enum(["POST", "STAGE", "MILESTONE"]).default("POST"),
    title: z.string().max(120, "标题最多 120 字").optional(),
    bodyText: z.string().max(20000, "正文最多 20000 字").default(""),
    coverImage: logMediaUrl.optional(),
    images: z.array(logMediaUrl).max(12, "最多 12 张图").default([]),
    bvId: z.string().regex(BV_ID_RE, "BV 号格式不正确").optional(),
    linkUrl: z.string().url("链接格式不正确").max(2048).optional(),
    linkLabel: z.string().max(20, "链接名称最多 20 字").optional(),
    stageFrom: logStageEnum.optional(),
    stageTo: logStageEnum.optional(),
    isPinned: z.boolean().default(false),
    /** true = 先存成草稿，只有作品可编辑者看得到；默认直接发布 */
    isDraft: z.boolean().default(false),
  })
  .superRefine((d, ctx) => {
    // 阶段字段只属于 STAGE；反过来 STAGE 必须说明变到哪一档（与库里的 CHECK 约束一致）
    if (d.kind === "STAGE") {
      if (!d.stageTo) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["stageTo"],
          message: "阶段变更要指明变到哪一档",
        });
      }
      return;
    }
    if (d.stageFrom || d.stageTo) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["kind"],
        message: "只有阶段变更能带阶段字段",
      });
    }
    // 草稿是半成品，正文可以空着；但整条不能什么都没有
    if (d.isDraft) {
      if (!d.bodyText.trim() && !d.title?.trim()) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["bodyText"],
          message: "草稿至少要有个标题或正文",
        });
      }
      return;
    }
    // 发布的日志正文不能为空：只有标题没有正文，读者点进去是空的
    if (!d.bodyText.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["bodyText"],
        message: "正文不能为空",
      });
    }
  });

/** 编辑日志：只改内容，kind 与阶段字段创建后固定 */
export const projectLogUpdateSchema = z.object({
  title: z.string().max(120, "标题最多 120 字").optional(),
  /** 正文下限交给接口判：草稿可以空，发布时必须有 */
  bodyText: z.string().trim().max(20000, "正文最多 20000 字").optional(),
  coverImage: logMediaUrl.nullable().optional(),
  images: z.array(logMediaUrl).max(12, "最多 12 张图").optional(),
  bvId: z.string().regex(BV_ID_RE, "BV 号格式不正确").nullable().optional(),
  linkUrl: z
    .string()
    .url("链接格式不正确")
    .max(2048)
    .nullable()
    .optional(),
  linkLabel: z.string().max(20, "链接名称最多 20 字").nullable().optional(),
  isPinned: z.boolean().optional(),
  /** true = 撤回成草稿；false = 发布（草稿首次发布时打上 publishedAt） */
  isDraft: z.boolean().optional(),
});

// ============================================================
// 成员相关
// ============================================================

export const memberUpdateSchema = z.object({
  displayName: z.string().min(1).max(100).optional(),
  bio: z.string().max(2000).optional(),
  grade: z.number().int().min(2000).max(2100).optional(),
  joinYear: z.number().int().min(2000).max(2100).optional(),
  skills: z.array(z.string().max(30)).max(20).optional(),
});

// ============================================================
// 分页查询
// ============================================================

export const paginationSchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

export const projectQuerySchema = paginationSchema.extend({
  q: z.string().max(200).optional(),
  type: z
    .enum(["IN_DEVELOPMENT", "TRIAL_DEMO", "OFFICIAL_RELEASE"])
    .optional(),
  tag: z.string().optional(),
  year: z.coerce.number().int().optional(),
});
