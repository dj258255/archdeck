// both made by scripts/build.mjs. Fonts: piece file name -> base64
declare module 'archdeck-fonts' {
  const pieces: Record<string, string>;
  export default pieces;
}
// The icon packs: JSON, deflated, base64
declare module 'archdeck-icons' {
  const packs: string;
  export default packs;
}
