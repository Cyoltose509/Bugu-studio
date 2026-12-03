/**
 * 封面主色 → 卡片底色。
 *
 * 服务端用 sharp 把封面压成 1×1 拿平均色，转成高亮度的浅纯色返回。
 * 卡片直接用这个色值做 background-color，不做模糊、不做渐隐映射，
 * 所以每张卡是干净通透的色块，色相又和右侧那张封面图对得上。
 * 不用给作品另存色值。
 */
const FALLBACK = "hsl(210 16% 94%)";
const cache = new Map<string, string>();

function rgbToHsl(r: number, g: number, b: number): [number, number] {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d === 0) return [0, 0];

  let h: number;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h *= 60;
  if (h < 0) h += 360;

  const l = (max + min) / 2;
  const s = d / (1 - Math.abs(2 * l - 1));
  return [h, s];
}

/** 上传时已生成 w-320 变体，取色只要几 KB，别拉几百 KB 的原图。 */
function thumbnail(url: string): string | null {
  try {
    const u = new URL(url);
    if (u.protocol !== "https:" || u.host !== "cdn.bugoostudio.com") return null;
    if (/\.w-\d+\.webp$/i.test(u.pathname)) return null;
    return `${u.origin}${u.pathname}.w-320.webp`;
  } catch {
    return null;
  }
}

async function averageRgb(url: string): Promise<[number, number, number] | null> {
  const candidates = [thumbnail(url), url].filter(Boolean) as string[];
  for (const candidate of candidates) {
    try {
      const res = await fetch(candidate, {
        cache: "force-cache",
        signal: AbortSignal.timeout(5000),
      });
      const ct = res.headers.get("content-type") ?? "";
      if (!res.ok || !/image|octet-stream|binary/i.test(ct)) continue;

      // 动态引入，避免 native 模块被静态打进 RSC bundle
      const { default: sharp } = await import("sharp");
      const buf = Buffer.from(await res.arrayBuffer());
      const { data } = await sharp(buf, {
        limitInputPixels: 30_000_000,
        failOn: "none",
      })
        .resize({ width: 1, height: 1, fit: "fill" })
        .ensureAlpha()
        .raw()
        .toBuffer({ resolveWithObject: true });

      // 透明像素按白底合成，避免 PNG 透明区被算成黑色
      const a = data[3] / 255;
      return [
        Math.round(data[0] * a + 255 * (1 - a)),
        Math.round(data[1] * a + 255 * (1 - a)),
        Math.round(data[2] * a + 255 * (1 - a)),
      ];
    } catch {
      // 换下一个候选
    }
  }
  return null;
}

/** CDN 不可达 / 非图片时返回中性浅色，别让首页渲染失败。 */
export async function getCoverTint(url: string | null): Promise<string> {
  if (!url || !/^https?:\/\//i.test(url)) return FALLBACK;
  const hit = cache.get(url);
  if (hit) return hit;

  let tint = FALLBACK;
  const rgb = await averageRgb(url);
  if (rgb) {
    const [h, s] = rgbToHsl(...rgb);
    tint =
      s < 0.06
        ? "hsl(210 10% 94%)"
        : `hsl(${Math.round(h)} ${Math.round(Math.min(50, Math.max(14, s * 100 * 1.2)))}% 92%)`;
  }

  cache.set(url, tint);
  return tint;
}
