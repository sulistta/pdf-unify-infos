"use client";

import { useDeferredValue, useState, useTransition } from "react";

import type { ProcessingResult, VariantStrategy } from "@/lib/catalog/types";

interface UploadZoneProps {
  accept: string;
  helper: string;
  file: File | null;
  label: string;
  onFileSelect: (file: File | null) => void;
}

function formatBytes(size: number) {
  if (size < 1024) {
    return `${size} B`;
  }

  if (size < 1024 * 1024) {
    return `${(size / 1024).toFixed(1)} KB`;
  }

  return `${(size / (1024 * 1024)).toFixed(2)} MB`;
}

function matchLabel(kind: ProcessingResult["products"][number]["priceMatch"]["kind"]) {
  switch (kind) {
    case "exact":
      return "Match exato";
    case "base-uniform":
      return "Base com preço único";
    case "base-range":
      return "Base com faixa";
    case "base-min":
      return "Base pelo menor preço";
    case "base-max":
      return "Base pelo maior preço";
    default:
      return "Sem preço";
  }
}

function matchTone(kind: ProcessingResult["products"][number]["priceMatch"]["kind"]) {
  switch (kind) {
    case "exact":
      return "bg-emerald-100 text-emerald-900";
    case "base-uniform":
    case "base-range":
    case "base-min":
    case "base-max":
      return "bg-amber-100 text-amber-900";
    default:
      return "bg-rose-100 text-rose-900";
  }
}

function downloadGeneratedPdf(result: ProcessingResult) {
  const anchor = document.createElement("a");

  anchor.href = result.downloadUrl;
  anchor.download = result.fileName;
  anchor.click();
}

function UploadZone({
  accept,
  helper,
  file,
  label,
  onFileSelect,
}: UploadZoneProps) {
  const [isHovering, setIsHovering] = useState(false);

  return (
    <label
      className={`group flex min-h-52 cursor-pointer flex-col justify-between rounded-[28px] border p-5 transition ${
        isHovering
          ? "border-[#d46a2a] bg-[#fff4ea]"
          : "border-black/10 bg-white/90 hover:border-black/20 hover:bg-white"
      }`}
      onDragEnter={() => setIsHovering(true)}
      onDragLeave={() => setIsHovering(false)}
      onDragOver={(event) => {
        event.preventDefault();
        setIsHovering(true);
      }}
      onDrop={(event) => {
        event.preventDefault();
        setIsHovering(false);
        onFileSelect(event.dataTransfer.files[0] ?? null);
      }}
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between">
          <span className="rounded-full bg-black px-3 py-1 text-xs font-semibold uppercase tracking-[0.22em] text-white">
            Upload
          </span>
          <span className="text-xs uppercase tracking-[0.18em] text-black/45">
            {accept}
          </span>
        </div>
        <div>
          <h3 className="text-xl font-semibold text-[#14110f]">{label}</h3>
          <p className="mt-2 max-w-sm text-sm leading-6 text-black/62">{helper}</p>
        </div>
      </div>

      <div className="space-y-3">
        {file ? (
          <div className="rounded-2xl border border-black/10 bg-[#f7efe8] px-4 py-3">
            <div className="truncate text-sm font-medium text-[#14110f]">{file.name}</div>
            <div className="mt-1 text-xs uppercase tracking-[0.18em] text-black/45">
              {formatBytes(file.size)}
            </div>
          </div>
        ) : (
          <div className="rounded-2xl border border-dashed border-black/15 bg-[#faf6f1] px-4 py-6 text-sm text-black/55">
            Arraste o arquivo aqui ou clique para selecionar.
          </div>
        )}

        <input
          accept={accept}
          className="hidden"
          onChange={(event) => onFileSelect(event.target.files?.[0] ?? null)}
          type="file"
        />
        {file ? (
          <button
            className="w-full rounded-full border border-black/10 px-4 py-3 text-sm font-medium text-[#14110f] transition hover:border-black/25"
            onClick={(event) => {
              event.preventDefault();
              onFileSelect(null);
            }}
            type="button"
          >
            Remover arquivo
          </button>
        ) : null}
      </div>
    </label>
  );
}

function StatCard({
  label,
  value,
}: {
  label: string;
  value: number | string;
}) {
  return (
    <div className="rounded-[24px] border border-black/10 bg-white px-5 py-4">
      <div className="text-xs uppercase tracking-[0.18em] text-black/45">{label}</div>
      <div className="mt-2 text-3xl font-semibold tracking-tight text-[#14110f]">{value}</div>
    </div>
  );
}

export function CatalogWorkbench() {
  const [catalogPdf, setCatalogPdf] = useState<File | null>(null);
  const [priceWorkbook, setPriceWorkbook] = useState<File | null>(null);
  const [skuPattern, setSkuPattern] = useState("[A-Z]{1,6}-\\d{2,6}[A-Z0-9]*(?:-[A-Z0-9]+)*");
  const [currency, setCurrency] = useState("BRL");
  const [translatePdf, setTranslatePdf] = useState(true);
  const [variantStrategy, setVariantStrategy] = useState<VariantStrategy>("range");
  const [result, setResult] = useState<ProcessingResult | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [isPending, startTransition] = useTransition();
  const deferredSearchQuery = useDeferredValue(searchQuery);

  const query = deferredSearchQuery.trim().toUpperCase();
  const filteredProducts = result
    ? result.products.filter((product) => {
        const title = product.title?.toUpperCase() ?? "";
        const translatedTitle = product.titleTranslated?.toUpperCase() ?? "";

        return (
          !query ||
          product.sku.toUpperCase().includes(query) ||
          product.baseSku.toUpperCase().includes(query) ||
          title.includes(query) ||
          translatedTitle.includes(query)
        );
      })
    : [];

  function handleProcess() {
    if (!catalogPdf || !priceWorkbook) {
      setErrorMessage("Selecione o PDF do catálogo e a planilha XLSX antes de processar.");
      return;
    }

    setErrorMessage(null);

    startTransition(async () => {
      const formData = new FormData();

      formData.set("catalogPdf", catalogPdf);
      formData.set("priceWorkbook", priceWorkbook);
      formData.set("skuPattern", skuPattern);
      formData.set("currency", currency);
      formData.set("translatePdf", String(translatePdf));
      formData.set("variantStrategy", variantStrategy);

      const response = await fetch("/api/process", {
        method: "POST",
        body: formData,
      });
      const payload = (await response.json()) as ProcessingResult & {
        message?: string;
      };

      if (!response.ok) {
        setResult(null);
        setErrorMessage(payload.message ?? "Falha ao processar os arquivos enviados.");
        return;
      }

      setResult(payload);
      setSearchQuery("");
    });
  }

  return (
    <div className="min-h-screen bg-[radial-gradient(circle_at_top_left,_rgba(255,201,156,0.42),_transparent_32%),linear-gradient(180deg,#fbf6f1_0%,#f3ece3_100%)] text-[#14110f]">
      <div className="mx-auto flex w-full max-w-7xl flex-col gap-10 px-5 py-8 sm:px-8 lg:px-12">
        <section className="overflow-hidden rounded-[36px] border border-black/10 bg-[#fdfaf6]/90 shadow-[0_25px_80px_rgba(20,17,15,0.08)]">
          <div className="grid gap-8 px-6 py-8 lg:grid-cols-[1.35fr_0.9fr] lg:px-8 lg:py-10">
            <div className="space-y-7">
              <div className="flex flex-wrap items-center gap-3">
                <span className="rounded-full bg-[#14110f] px-4 py-2 text-xs font-semibold uppercase tracking-[0.24em] text-white">
                  PDF + XLSX
                </span>
                <span className="rounded-full border border-black/10 px-4 py-2 text-xs uppercase tracking-[0.18em] text-black/55">
                  UX focada em catálogo
                </span>
              </div>

              <div className="max-w-3xl space-y-4">
                <h1 className="max-w-3xl text-4xl font-semibold tracking-[-0.04em] text-[#14110f] sm:text-5xl lg:text-6xl">
                  Gere um novo PDF com preços sincronizados por SKU e tradução local
                  para pt-BR.
                </h1>
                <p className="max-w-2xl text-base leading-7 text-black/65 sm:text-lg">
                  Envie o catálogo do fornecedor em PDF e a planilha com SKU/preço.
                  O app encontra os SKUs no layout original, cruza com a planilha,
                  adiciona os preços no PDF e ainda aplica uma tradução local dos
                  rótulos chineses mais recorrentes.
                </p>
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div className="rounded-[24px] border border-black/10 bg-white px-5 py-5">
                  <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                    1. Entrada
                  </div>
                  <p className="mt-2 text-sm leading-6 text-black/65">
                    PDF do catálogo + planilha XLSX com as colunas de SKU e preço.
                  </p>
                </div>
                <div className="rounded-[24px] border border-black/10 bg-white px-5 py-5">
                  <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                    2. Matching
                  </div>
                  <p className="mt-2 text-sm leading-6 text-black/65">
                    Match exato e fallback por SKU base quando houver variantes.
                  </p>
                </div>
                <div className="rounded-[24px] border border-black/10 bg-white px-5 py-5">
                  <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                    3. Saída
                  </div>
                  <p className="mt-2 text-sm leading-6 text-black/65">
                    PDF final pronto para download, além do relatório de itens sem preço.
                  </p>
                </div>
              </div>
            </div>

            <div className="rounded-[30px] border border-black/10 bg-[#14110f] p-6 text-white">
              <div className="flex items-center justify-between">
                <div>
                  <div className="text-xs uppercase tracking-[0.22em] text-white/50">
                    Motor local
                  </div>
                  <h2 className="mt-2 text-2xl font-semibold tracking-tight">
                    Regras de tradução + overlay preciso de preço
                  </h2>
                </div>
                <div className="rounded-full border border-white/12 px-3 py-1 text-xs uppercase tracking-[0.18em] text-white/70">
                  sem API
                </div>
              </div>

              <div className="mt-8 space-y-4 text-sm leading-6 text-white/72">
                <p>
                  A tradução é offline e baseada em glossário e padrões locais. Ela é
                  ideal para campos recorrentes do catálogo, como <strong>Modelo</strong>,
                  <strong> Produto</strong>, <strong>Material</strong>,
                  <strong> Peso</strong> e <strong>Preço</strong>.
                </p>
                <p>
                  Se o PDF mostrar apenas o SKU base, o app pode usar a faixa, o menor
                  ou o maior preço encontrado nas variantes da planilha.
                </p>
              </div>

              <div className="mt-8 grid gap-3">
                <div className="rounded-2xl bg-white/8 px-4 py-3">
                  <div className="text-xs uppercase tracking-[0.18em] text-white/45">
                    Melhor para
                  </div>
                  <div className="mt-2 text-sm text-white/80">
                    Catálogos com texto selecionável e SKUs visíveis no PDF.
                  </div>
                </div>
                <div className="rounded-2xl bg-white/8 px-4 py-3">
                  <div className="text-xs uppercase tracking-[0.18em] text-white/45">
                    Observação
                  </div>
                  <div className="mt-2 text-sm text-white/80">
                    A tradução cobre rótulos frequentes; termos muito específicos podem
                    permanecer no idioma original.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 xl:grid-cols-[1.02fr_1.28fr]">
          <div className="space-y-6 rounded-[32px] border border-black/10 bg-[#fcfaf7] p-5 shadow-[0_20px_60px_rgba(20,17,15,0.05)] sm:p-6">
            <div>
              <div className="text-xs uppercase tracking-[0.22em] text-black/45">
                Arquivos
              </div>
              <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#14110f]">
                Configure a entrada
              </h2>
              <p className="mt-2 text-sm leading-6 text-black/62">
                Selecione o PDF do catálogo e a planilha XLSX. Depois ajuste como o app
                deve lidar com variantes e tradução.
              </p>
            </div>

            <div className="grid gap-4">
              <UploadZone
                accept=".pdf,application/pdf"
                file={catalogPdf}
                helper="PDF original do fornecedor, com os SKUs posicionados no layout."
                label="Catálogo em PDF"
                onFileSelect={setCatalogPdf}
              />
              <UploadZone
                accept=".xlsx,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel"
                file={priceWorkbook}
                helper="Planilha com SKU e preço. O app detecta automaticamente os cabeçalhos."
                label="Planilha de preços"
                onFileSelect={setPriceWorkbook}
              />
            </div>

            <div className="grid gap-4 rounded-[28px] border border-black/10 bg-white p-5">
              <div>
                <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                  Regras
                </div>
                <h3 className="mt-2 text-xl font-semibold text-[#14110f]">
                  Matching e tradução
                </h3>
              </div>

              <label className="space-y-2">
                <span className="text-sm font-medium text-[#14110f]">Regex de SKU</span>
                <input
                  className="w-full rounded-2xl border border-black/10 bg-[#faf6f1] px-4 py-3 text-sm text-[#14110f] outline-none transition focus:border-[#d46a2a]"
                  onChange={(event) => setSkuPattern(event.target.value)}
                  placeholder="[A-Z]{1,6}-\d{2,6}[A-Z0-9]*(?:-[A-Z0-9]+)*"
                  value={skuPattern}
                />
                <p className="text-xs leading-5 text-black/48">
                  Ajuste só se o catálogo usar um padrão de código diferente.
                </p>
              </label>

              <div className="grid gap-4 md:grid-cols-2">
                <label className="space-y-2">
                  <span className="text-sm font-medium text-[#14110f]">Moeda</span>
                  <select
                    className="w-full rounded-2xl border border-black/10 bg-[#faf6f1] px-4 py-3 text-sm text-[#14110f] outline-none transition focus:border-[#d46a2a]"
                    onChange={(event) => setCurrency(event.target.value)}
                    value={currency}
                  >
                    <option value="BRL">BRL (R$)</option>
                    <option value="USD">USD ($)</option>
                    <option value="EUR">EUR (€)</option>
                  </select>
                </label>

                <label className="space-y-2">
                  <span className="text-sm font-medium text-[#14110f]">
                    Variantes do SKU base
                  </span>
                  <select
                    className="w-full rounded-2xl border border-black/10 bg-[#faf6f1] px-4 py-3 text-sm text-[#14110f] outline-none transition focus:border-[#d46a2a]"
                    onChange={(event) =>
                      setVariantStrategy(event.target.value as VariantStrategy)
                    }
                    value={variantStrategy}
                  >
                    <option value="range">Mostrar faixa de preços</option>
                    <option value="min">Usar menor preço</option>
                    <option value="max">Usar maior preço</option>
                  </select>
                </label>
              </div>

              <label className="flex items-start gap-3 rounded-2xl border border-black/10 bg-[#faf6f1] px-4 py-4">
                <input
                  checked={translatePdf}
                  className="mt-1 h-4 w-4 rounded border-black/20 text-[#d46a2a] focus:ring-[#d46a2a]"
                  onChange={(event) => setTranslatePdf(event.target.checked)}
                  type="checkbox"
                />
                <span>
                  <span className="block text-sm font-medium text-[#14110f]">
                    Aplicar tradução local no PDF final
                  </span>
                  <span className="mt-1 block text-xs leading-5 text-black/52">
                    Traduz campos recorrentes do chinês para pt-BR sem usar API. O
                    conteúdo muito específico pode permanecer original.
                  </span>
                </span>
              </label>
            </div>

            {errorMessage ? (
              <div className="rounded-[22px] border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
                {errorMessage}
              </div>
            ) : null}

            <button
              className="flex w-full items-center justify-between rounded-full bg-[#d46a2a] px-6 py-4 text-left text-sm font-semibold text-white transition hover:bg-[#b8571d] disabled:cursor-not-allowed disabled:bg-[#e7b08f]"
              disabled={isPending}
              onClick={handleProcess}
              type="button"
            >
              <span>{isPending ? "Processando catálogo..." : "Gerar PDF final"}</span>
              <span className="rounded-full bg-white/14 px-3 py-1 text-xs uppercase tracking-[0.18em]">
                {isPending ? "aguarde" : "rodar"}
              </span>
            </button>
          </div>

          <div className="space-y-6 rounded-[32px] border border-black/10 bg-white/88 p-5 shadow-[0_20px_60px_rgba(20,17,15,0.05)] sm:p-6">
            <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
              <div>
                <div className="text-xs uppercase tracking-[0.22em] text-black/45">
                  Resultado
                </div>
                <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#14110f]">
                  Prévia do processamento
                </h2>
                <p className="mt-2 text-sm leading-6 text-black/62">
                  Revise os matches antes de baixar o PDF gerado. Itens sem preço ficam
                  destacados para correção rápida.
                </p>
              </div>

              {result ? (
                <button
                  className="rounded-full border border-black/10 bg-[#14110f] px-5 py-3 text-sm font-semibold text-white transition hover:bg-black"
                  onClick={() => downloadGeneratedPdf(result)}
                  type="button"
                >
                  Baixar {result.fileName}
                </button>
              ) : null}
            </div>

            {result ? (
              <>
                <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                  <StatCard label="Páginas do PDF" value={result.summary.pageCount} />
                  <StatCard label="Produtos detectados" value={result.summary.productCount} />
                  <StatCard label="Match exato" value={result.summary.exactMatches} />
                  <StatCard label="Match por base" value={result.summary.baseMatches} />
                  <StatCard label="Sem preço" value={result.summary.unmatched} />
                  <StatCard
                    label="Linhas traduzíveis"
                    value={result.summary.translatedLines}
                  />
                </div>

                <div className="grid gap-4 lg:grid-cols-[1.08fr_0.92fr]">
                  <div className="rounded-[28px] border border-black/10 bg-[#fcfaf7] p-5">
                    <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                      <div>
                        <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                          Busca rápida
                        </div>
                        <h3 className="mt-2 text-xl font-semibold text-[#14110f]">
                          Filtrar itens detectados
                        </h3>
                      </div>
                      <input
                        className="w-full rounded-full border border-black/10 bg-white px-4 py-3 text-sm text-[#14110f] outline-none transition focus:border-[#d46a2a] md:max-w-xs"
                        onChange={(event) => setSearchQuery(event.target.value)}
                        placeholder="Buscar por SKU ou título"
                        value={searchQuery}
                      />
                    </div>

                    <div className="mt-5 space-y-4">
                      {filteredProducts.slice(0, 18).map((product) => (
                        <article
                          className="rounded-[24px] border border-black/10 bg-white p-4"
                          key={product.id}
                        >
                          <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                            <div>
                              <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                                Página {product.page}
                              </div>
                              <h4 className="mt-2 text-lg font-semibold text-[#14110f]">
                                {product.sku}
                              </h4>
                              <p className="mt-1 text-sm text-black/62">
                                {product.titleTranslated || product.title || "Produto detectado"}
                              </p>
                            </div>

                            <div className="flex flex-col items-start gap-2 md:items-end">
                              <span
                                className={`rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-[0.16em] ${matchTone(
                                  product.priceMatch.kind,
                                )}`}
                              >
                                {matchLabel(product.priceMatch.kind)}
                              </span>
                              <div className="text-lg font-semibold text-[#14110f]">
                                {product.priceMatch.displayPrice ?? "Sem preço"}
                              </div>
                            </div>
                          </div>

                          <div className="mt-4 grid gap-2">
                            {product.previewFields.slice(0, 5).map((field, index) => (
                              <div
                                className="rounded-2xl bg-[#faf6f1] px-3 py-3 text-sm"
                                key={`${product.id}-${index}`}
                              >
                                <div className="text-black/88">{field.original}</div>
                                {field.translated ? (
                                  <div className="mt-1 text-black/52">
                                    {field.translated}
                                  </div>
                                ) : null}
                              </div>
                            ))}
                          </div>

                          {product.priceMatch.matchedSkus.length > 1 ? (
                            <p className="mt-4 text-xs leading-5 text-black/48">
                              Variantes usadas: {product.priceMatch.matchedSkus.slice(0, 6).join(", ")}
                              {product.priceMatch.matchedSkus.length > 6 ? "..." : ""}
                            </p>
                          ) : null}
                        </article>
                      ))}
                    </div>
                  </div>

                  <div className="space-y-4">
                    <div className="rounded-[28px] border border-black/10 bg-[#14110f] p-5 text-white">
                      <div className="text-xs uppercase tracking-[0.18em] text-white/45">
                        Workbook
                      </div>
                      <h3 className="mt-2 text-xl font-semibold">
                        Colunas detectadas automaticamente
                      </h3>
                      <div className="mt-5 grid gap-3">
                        <div className="rounded-2xl bg-white/8 px-4 py-3">
                          <div className="text-xs uppercase tracking-[0.16em] text-white/45">
                            SKU
                          </div>
                          <div className="mt-2 text-sm">{result.workbook.skuColumn}</div>
                        </div>
                        <div className="rounded-2xl bg-white/8 px-4 py-3">
                          <div className="text-xs uppercase tracking-[0.16em] text-white/45">
                            Preço
                          </div>
                          <div className="mt-2 text-sm">{result.workbook.priceColumn}</div>
                        </div>
                        <div className="rounded-2xl bg-white/8 px-4 py-3">
                          <div className="text-xs uppercase tracking-[0.16em] text-white/45">
                            Linhas úteis
                          </div>
                          <div className="mt-2 text-sm">{result.workbook.rowCount}</div>
                        </div>
                      </div>
                    </div>

                    <div className="rounded-[28px] border border-black/10 bg-[#fcfaf7] p-5">
                      <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                        Atenção
                      </div>
                      <h3 className="mt-2 text-xl font-semibold text-[#14110f]">
                        Itens sem preço mapeado
                      </h3>
                      <div className="mt-4 space-y-2">
                        {result.unmatchedSkus.length ? (
                          result.unmatchedSkus.slice(0, 24).map((sku) => (
                            <div
                              className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900"
                              key={sku}
                            >
                              {sku}
                            </div>
                          ))
                        ) : (
                          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900">
                            Todos os produtos detectados receberam preço.
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              <div className="grid gap-4 lg:grid-cols-[1.04fr_0.96fr]">
                <div className="rounded-[28px] border border-dashed border-black/15 bg-[#fcfaf7] p-6">
                  <div className="text-xs uppercase tracking-[0.18em] text-black/45">
                    Sem processamento ainda
                  </div>
                  <h3 className="mt-3 text-2xl font-semibold text-[#14110f]">
                    O app está pronto para cruzar seu catálogo com a planilha.
                  </h3>
                  <p className="mt-3 max-w-xl text-sm leading-6 text-black/62">
                    Assim que você processar os arquivos, esta área mostra estatísticas,
                    prévia dos produtos, SKUs sem preço e o botão para baixar o novo PDF.
                  </p>
                </div>

                <div className="rounded-[28px] border border-black/10 bg-[#14110f] p-6 text-white">
                  <div className="text-xs uppercase tracking-[0.18em] text-white/45">
                    Dicas
                  </div>
                  <div className="mt-4 space-y-4 text-sm leading-6 text-white/78">
                    <p>Use PDFs com texto selecionável para detectar o SKU com precisão.</p>
                    <p>
                      Se a planilha tiver variantes por cor ou tamanho, escolha se o PDF
                      deve receber a faixa, o menor ou o maior preço.
                    </p>
                    <p>
                      A tradução local cobre termos recorrentes. O original continua
                      preservado na prévia para validação rápida.
                    </p>
                  </div>
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
