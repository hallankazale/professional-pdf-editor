import type { NextConfig } from "next";

const repositoryName = "professional-pdf-editor";
const isProduction = process.env.NODE_ENV === "production";
const isCapacitorBuild = process.env.CAPACITOR_BUILD === "true";
const isDesktopBuild = process.env.DESKTOP_BUILD === "true";
const isNativeBuild = isCapacitorBuild || isDesktopBuild;

const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: {
    unoptimized: true,
  },
  // Builds nativos carregam os arquivos diretamente do pacote.
  // O GitHub Pages continua usando o subdiretório do repositório.
  basePath: isProduction && !isNativeBuild ? `/${repositoryName}` : "",
  assetPrefix: isProduction && !isNativeBuild ? `/${repositoryName}/` : "",
};

export default nextConfig;
