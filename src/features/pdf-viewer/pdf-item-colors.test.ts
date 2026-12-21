import { describe, expect, it } from "vitest";
import { estimateItemColors } from "./pdf-item-colors";

type RGBA = [number, number, number, number];
function sample(paper: RGBA, ink: RGBA, borderInk = false) {
  const width = 40;
  const height = 20;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const isInk = (x >= 8 && x < 32 && y >= 5 && y < 15) || (borderInk && x < 2);
      data.set(isInk ? ink : paper, (y * width + x) * 4);
    }
  }
  return estimateItemColors(data, width, height);
}

describe("export background sampling", () => {
  it("keeps white paper white despite black glyphs touching the border", () => {
    expect(sample([255,255,255,255], [0,0,0,255], true)).toEqual({
      backgroundColor: { red: 1, green: 1, blue: 1 },
      textColor: { red: 0, green: 0, blue: 0 },
    });
  });

  it("preserves an actual dark background with light text", () => {
    expect(sample([0,0,0,255], [255,255,255,255]).backgroundColor).toEqual({
      red: 0, green: 0, blue: 0,
    });
  });

  it("keeps a coloured background rather than forcing a white rectangle", () => {
    expect(sample([224,240,248,255], [0,0,0,255]).backgroundColor).toEqual({
      red: 224/255, green: 240/255, blue: 248/255,
    });
  });

  it("does not interpret transparent black as a black paper background", () => {
    expect(sample([0,0,0,0], [0,0,0,255]).backgroundColor).toEqual({
      red: 1, green: 1, blue: 1,
    });
  });
});
