// The monster sprite sheets and frame blitting. Which layers go where is in
// sim/visibility.js.

export const MONSTER_O_FILES = [
  'ban_male_body.png', 'ban_male_heads.png', 'ban_male_gloves.png',
  'ban_male_neck.png', 'ban_male_mask.png', 'ban_male_mid.png', 'ban_male_far.png',
  'ban_fem_body.png', 'ban_fem_heads.png', 'ban_fem_gloves.png',
  'ban_fem_knife.png', 'ban_fem_mask.png', 'ban_fem_mid.png', 'ban_fem_far.png',
  'icebody.png', 'icebreastplate.png', 'icepole.png', 'iceshield.png', 'ice_mid.png', 'ice_far.png',
  'trollbody.png', 'trollmid.png', 'trollfar.png',
  'wardenbody.png', 'wardenmid.png', 'wardenfar.png',
];

export function blitFrame(ctx, img, frameIdx, frameDiv, dstX, dstY) {
  if (!img || frameDiv <= 0) return;
  const frameW = Math.floor(img.width / frameDiv);
  const frameH = img.height;
  ctx.save();
  ctx.beginPath();
  ctx.rect(dstX, dstY, frameW, frameH);
  ctx.clip();
  ctx.drawImage(img, dstX - frameIdx * frameW, dstY);
  ctx.restore();
}

let cachedMonsterO = null;

function loadImage(src) {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

/** Loads (and caches) the 26 monster sprite sheets. */
export async function loadMonsterSprites() {
  if (cachedMonsterO) return cachedMonsterO;
  cachedMonsterO = await Promise.all(MONSTER_O_FILES.map((f) => loadImage('assets/img/' + f)));
  return cachedMonsterO;
}
