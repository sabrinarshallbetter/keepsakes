const LIGHT_TEXT = "#fffaf8";
const DARK_TEXT = "#1a1016";

const luminance = (hex) => {
  const channels = [1, 3, 5].map((index) => Number.parseInt(hex.slice(index, index + 2), 16) / 255);
  const linear = channels.map((channel) => (
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4
  ));
  return linear[0] * 0.2126 + linear[1] * 0.7152 + linear[2] * 0.0722;
};

const contrastRatio = (first, second) => {
  const values = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (values[0] + 0.05) / (values[1] + 0.05);
};

export const getCoverTextColor = (coverColor) => {
  if (!/^#[0-9a-f]{6}$/i.test(coverColor || "")) return LIGHT_TEXT;
  return contrastRatio(coverColor, DARK_TEXT) >= contrastRatio(coverColor, LIGHT_TEXT)
    ? DARK_TEXT
    : LIGHT_TEXT;
};
