"use client";

import { ChangeEvent, useState } from "react";

import { validatePdfFile } from "@/core/files/validate-pdf-file";
import { PdfViewer } from "@/features/pdf-viewer/PdfViewer";

export default function HomePage() {
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isValidating, setIsValidating] = useState(false);

  async function handleFileSelection(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const file = input.files?.[0];

    setError(null);
    if (!file) return;

    setSelectedFile(file);
    setIsValidating(true);

    try {
      const validation = await validatePdfFile(file);
      if (!validation.isValid) {
        setSelectedFile(null);
        setError(validation.message);
        input.value = "";
      }
    } catch {
      setSelectedFile(null);
      setError("Não foi possível analisar este arquivo.");
      input.value = "";
    } finally {
      setIsValidating(false);
    }
  }

  function handleCloseDocument() {
    setSelectedFile(null);
    setError(null);
  }

  if (selectedFile) {
    return (
      <main className="app-shell is-editing">
        <PdfViewer
          key={`${selectedFile.name}-${selectedFile.size}-${selectedFile.lastModified}`}
          file={selectedFile}
          onClose={handleCloseDocument}
        />
      </main>
    );
  }

  return (
    <main className="home-shell">
      <header className="home-topbar">
        <div className="home-brand">
          <div className="home-brand-mark" aria-hidden="true">P</div>
          <div className="home-brand-copy">
            <strong>Professional PDF Editor</strong>
            <span>Desktop & Mobile</span>
          </div>
        </div>

        <div className="home-top-actions">
          <span className="home-security">● Processamento local</span>
          <span className="home-version">v0.6</span>
        </div>
      </header>

      <section className="home-main" aria-labelledby="home-title">
        <div className="home-hero">
          <div className="home-copy">
            <span className="home-kicker">Editor de PDF profissional</span>
            <h1 id="home-title">Edite seus PDFs com rapidez e precisão.</h1>
            <p>
              Abra um arquivo, selecione o texto que deseja alterar e exporte uma nova versão. Tudo acontece no seu computador.
            </p>

            <div className="home-feature-row" aria-label="Principais recursos">
              <span>✓ Edição visual</span>
              <span>✓ Busca por texto</span>
              <span>✓ Exportação em PDF</span>
              <span>✓ Original preservado</span>
            </div>
          </div>

          <div className="home-upload-card">
            <div className="home-card-header">
              <div>
                <span className="home-card-eyebrow">Novo documento</span>
                <h2>Abrir PDF</h2>
              </div>
              <span className="home-card-badge">LOCAL</span>
            </div>

            <label className="home-dropzone" htmlFor="pdf-file" aria-disabled={isValidating}>
              <span className="home-pdf-icon" aria-hidden="true">PDF</span>
              <div className="home-drop-copy">
                <strong>{isValidating ? "Preparando documento…" : "Clique para escolher seu PDF"}</strong>
                <span>Arquivos PDF de até 50 MB. O editor abre automaticamente.</span>
              </div>
              <span className="home-drop-arrow" aria-hidden="true">→</span>
            </label>

            <label className="home-select-button" htmlFor="pdf-file" aria-disabled={isValidating}>
              {isValidating ? "Abrindo documento…" : "Selecionar PDF"}
            </label>
            <input
              id="pdf-file"
              className="visually-hidden"
              type="file"
              accept="application/pdf,.pdf"
              onChange={(event) => void handleFileSelection(event)}
              disabled={isValidating}
            />

            <div className="home-proof">
              <div><strong>Privado</strong><span>Seu arquivo não é enviado</span></div>
              <div><strong>Rápido</strong><span>Abre direto no editor</span></div>
              <div><strong>Seguro</strong><span>Exporta uma cópia nova</span></div>
            </div>

            {error && <p className="home-error" role="alert">{error}</p>}
          </div>
        </div>
      </section>

      <footer className="home-footer">
        <span>Professional PDF Editor</span>
        <span>Pronto para Windows</span>
      </footer>
    </main>
  );
}
