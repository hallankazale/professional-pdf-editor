"use client";

import type { PDFPageProxy } from "pdfjs-dist";
import { useEffect, useState } from "react";

import type {
  InspectedTextItem,
  PdfPageTextStatus,
  PdfRgbColor,
} from "./pdf-inspector.types";

import { sampleItemColors } from "./pdf-item-colors";

type TextSpan = InspectedTextItem;

type PdfTextLayerProps = {
  page: PDFPageProxy | null;
  canvas: HTMLCanvasElement | null;
  scale: number;
  selectedItemId: string | null;
  previewEdits: Record<string, string>;
  onSelectItem: (item: InspectedTextItem) => void;
  onPageStatusChange: (status: PdfPageTextStatus) => void;
};

type PdfJsFontInfo = {
  loadedName?: string;
  fallbackName?: string;
  name?: string;
  bold?: boolean;
  black?: boolean;
  italic?: boolean;
};

type PdfPageWithCommonObjects = PDFPageProxy & {
  commonObjs?: {
    get: (id: string) => PdfJsFontInfo | undefined;
  };
};

function detectFontWeight(
  fontName: string,
  fontFamily: string,
  fontInfo?: PdfJsFontInfo,
): "normal" | "bold" {
  if (fontInfo?.bold || fontInfo?.black) return "bold";
  const descriptor = `${fontInfo?.name ?? ""} ${fontInfo?.fallbackName ?? ""} ${fontName} ${fontFamily}`.toLowerCase();
  return /bold|black|heavy|semibold|demi|700|800|900/.test(descriptor) ? "bold" : "normal";
}

function detectFontStyle(
  fontName: string,
  fontFamily: string,
  fontInfo?: PdfJsFontInfo,
): "normal" | "italic" {
  if (fontInfo?.italic) return "italic";
  const descriptor = `${fontInfo?.name ?? ""} ${fontInfo?.fallbackName ?? ""} ${fontName} ${fontFamily}`.toLowerCase();
  return /italic|oblique|slanted/.test(descriptor) ? "italic" : "normal";
}

function resolveCssFontFamily(fontFamily: string, fontInfo?: PdfJsFontInfo): string {
  const families = [fontInfo?.loadedName, fontInfo?.fallbackName, fontFamily]
    .filter((value): value is string => Boolean(value?.trim()))
    .map((value) => `"${value.replaceAll('"', "")}"`);

  return families.length ? `${families.join(", ")}, sans-serif` : "sans-serif";
}

function getFontInfo(page: PDFPageProxy, fontName: string): PdfJsFontInfo | undefined {
  try {
    return (page as PdfPageWithCommonObjects).commonObjs?.get(fontName);
  } catch {
    return undefined;
  }
}

function cssRgb(color: PdfRgbColor): string {
  return `rgb(${Math.round(color.red * 255)}, ${Math.round(color.green * 255)}, ${Math.round(color.blue * 255)})`;
}

/**
 * Cria uma camada textual sobre o canvas sem modificar o PDF.
 * A prévia reutiliza a fonte já carregada pelo PDF.js quando ela está disponível,
 * preservando peso e estilo em vez de tentar reconstruí-los apenas pelo nome.
 */
export function PdfTextLayer({
  page,
  canvas,
  scale,
  selectedItemId,
  previewEdits,
  onSelectItem,
  onPageStatusChange,
}: PdfTextLayerProps) {
  const [items, setItems] = useState<TextSpan[]>([]);

  useEffect(() => {
    let cancelled = false;

    async function buildTextLayer() {
      if (!page || !canvas) {
        setItems([]);
        onPageStatusChange("loading");
        return;
      }

      onPageStatusChange("loading");

      const viewport = page.getViewport({ scale });
      const textContent = await page.getTextContent();
      const styles = textContent.styles;

      const nextItems = textContent.items.flatMap((item, index) => {
        if (!("str" in item) || !item.str.trim()) return [];

        const [a, b, , d, e, f] = item.transform;
        const x = viewport.transform[0] * e + viewport.transform[2] * f + viewport.transform[4];
        const y = viewport.transform[1] * e + viewport.transform[3] * f + viewport.transform[5];
        const fontSize = Math.max(1, Math.hypot(b, d) * scale);
        const angle = Math.atan2(b, a) * (180 / Math.PI);
        const fontName = item.fontName || "";
        const fontFamily = styles[fontName]?.fontFamily || "sans-serif";
        const fontInfo = getFontInfo(page, fontName);
        const cssFontFamily = resolveCssFontFamily(fontFamily, fontInfo);
        const fontWeight = detectFontWeight(fontName, fontFamily, fontInfo);
        const fontStyle = detectFontStyle(fontName, fontFamily, fontInfo);
        const width = Math.max(fontSize, (item.width || item.str.length * fontSize * 0.5) * scale);
        const height = Math.max(fontSize, (item.height || fontSize / scale) * scale);
        const geometry = {
          left: x,
          top: y - fontSize,
          width,
          height,
        };
        const colors = sampleItemColors(canvas, geometry, viewport.width, viewport.height);

        return [{
          id: `${index}-${e}-${f}`,
          text: item.str,
          ...geometry,
          fontSize,
          angle,
          fontFamily,
          cssFontFamily,
          fontName,
          fontWeight,
          fontStyle,
          ...colors,
        }];
      });

      if (!cancelled) {
        setItems(nextItems);
        onPageStatusChange(nextItems.length > 0 ? "digital" : "scanned");
      }
    }

    void buildTextLayer().catch(() => {
      if (!cancelled) {
        setItems([]);
        onPageStatusChange("scanned");
      }
    });

    return () => {
      cancelled = true;
    };
  }, [onPageStatusChange, page, canvas, scale]);

  if (!page || !canvas) return null;

  return (
    <div className="pdf-text-layer" aria-label="Camada de texto selecionável">
      {items.map((item) => {
        const previewText = previewEdits[item.id];
        const hasPreview = previewText !== undefined && previewText !== item.text;

        return (
          <button
            type="button"
            key={item.id}
            className={`pdf-text-item${selectedItemId === item.id ? " is-selected" : ""}${hasPreview ? " has-preview" : ""}`}
            style={{
              left: item.left,
              top: item.top,
              width: item.width,
              minHeight: item.height,
              fontSize: item.fontSize,
              fontFamily: item.cssFontFamily || item.fontFamily,
              fontWeight: item.fontWeight,
              fontStyle: item.fontStyle,
              color: hasPreview ? cssRgb(item.textColor) : undefined,
              backgroundColor: hasPreview ? cssRgb(item.backgroundColor) : undefined,
              transform: `rotate(${item.angle}deg)`,
            }}
            onClick={() => onSelectItem(item)}
            title={`Inspecionar: ${item.text}`}
          >
            {hasPreview ? previewText : item.text}
          </button>
        );
      })}
    </div>
  );
}