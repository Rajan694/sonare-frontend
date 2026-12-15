// Artwork placeholder gradients, one per variant.
export const coverGradient = {
  a1: '[background:linear-gradient(145deg,#2a5aa8_0%,#16305c_45%,#0a1526_100%)]',
  a2: '[background:linear-gradient(145deg,#0f7a5e_0%,#0a4034_48%,#04150f_100%)]',
  a3: '[background:linear-gradient(145deg,#6b3fa0_0%,#33195c_46%,#12081f_100%)]',
  a4: '[background:linear-gradient(145deg,#a8365a_0%,#5a1a30_46%,#1e0912_100%)]',
  a5: '[background:linear-gradient(145deg,#1f6e7a_0%,#0e3a42_46%,#05171b_100%)]',
  a6: '[background:linear-gradient(145deg,#a86b25_0%,#5c3812_46%,#1f1206_100%)]',
  a7: '[background:linear-gradient(145deg,#4a4a5c_0%,#26262f_46%,#0d0d11_100%)]',
  a8: '[background:linear-gradient(145deg,#a8472a_0%,#5c2115_46%,#1f0b06_100%)]',
  a9: '[background:linear-gradient(145deg,#2e7d4f_0%,#144028_46%,#07160d_100%)]',
  a10: '[background:linear-gradient(145deg,#8a3f7a_0%,#461c3d_46%,#170a14_100%)]',
  a11: '[background:linear-gradient(145deg,#3b5bd9_0%,#1c2a6b_46%,#090e22_100%)]',
  a12: '[background:linear-gradient(145deg,#c08a2e_0%,#684616_46%,#221707_100%)]',
} as const;
export type ArtVariant = keyof typeof coverGradient;
