const directLineTranslations = new Map<string, string>([
  ["厨房系列 Kitchen Series", "Linha de Cozinha | Kitchen Series"],
  ["厨房系列", "Linha de Cozinha"],
  ["价格：", "Preço:"],
  ["价格:", "Preço:"],
  ["库存：", "Estoque:"],
  ["库存:", "Estoque:"],
]);

const fragmentTranslations = new Map<string, string>([
  ["硅胶餐具", "utensílios de silicone"],
  ["厨房系列", "Linha de Cozinha"],
  ["包装尺寸", "Dimensões da embalagem"],
  ["销售价格", "Preço de venda"],
  ["装箱数", "Caixa master"],
  ["打蛋器", "batedor"],
  ["漏勺", "escumadeira"],
  ["汤勺", "concha"],
  ["锅铲", "espátula"],
  ["刮刀", "espátula flexível"],
  ["收纳桶", "organizador"],
  ["套装", "kit"],
  ["产品", "produto"],
  ["总", "total "],
  ["硅胶", "silicone"],
  ["餐具", "utensílios"],
  ["件套", " peças"],
  ["单支", "unidade"],
  ["材质", "Material"],
  ["品名", "Produto"],
  ["型号", "Modelo"],
  ["尺寸", "Dimensões"],
  ["克重", "Peso"],
  ["体积", "Volume"],
  ["库存", "Estoque"],
  ["价格", "Preço"],
  ["黑色", "preto"],
  ["红色", "vermelho"],
  ["灰色", "cinza"],
  ["白色", "branco"],
  ["绿色", "verde"],
  ["蓝色", "azul"],
  ["粉色", "rosa"],
  ["勺", "colher"],
  ["铲", "espátula"],
  ["夹", "pegador"],
  ["漏", "vazada"],
  ["锅", "panela"],
]);

const labeledPatterns: Array<{
  expression: RegExp;
  label: string;
}> = [
  { expression: /^\s*型号[:：]?\s*(.+)\s*$/u, label: "Modelo" },
  { expression: /^\s*品名[:：]?\s*(.+)\s*$/u, label: "Produto" },
  { expression: /^\s*材质[:：]?\s*(.+)\s*$/u, label: "Material" },
  { expression: /^\s*克重[:：]?\s*(.+)\s*$/u, label: "Peso" },
  {
    expression: /^\s*包装尺寸[:：]?\s*(.+)\s*$/u,
    label: "Dimensões da embalagem",
  },
  { expression: /^\s*尺寸[:：]?\s*(.+)\s*$/u, label: "Dimensões" },
  { expression: /^\s*体积[:：]?\s*(.+)\s*$/u, label: "Volume" },
  { expression: /^\s*装箱数[:：]?\s*(.+)\s*$/u, label: "Caixa master" },
  { expression: /^\s*库存[:：]?\s*(.*)\s*$/u, label: "Estoque" },
  { expression: /^\s*价格[:：]?\s*(.*)\s*$/u, label: "Preço" },
];

function cleanupTranslation(text: string) {
  return text
    .normalize("NFKC")
    .replace(/\s*\*\s*/g, " x ")
    .replace(/[：﹕]/g, ":")
    .replace(/[，﹐]/g, ",")
    .replace(/[；﹔]/g, ";")
    .replace(/[（]/g, "(")
    .replace(/[）]/g, ")")
    .replace(/[【]/g, "[")
    .replace(/[】]/g, "]")
    .replace(/[“”]/g, "\"")
    .replace(/[‘’]/g, "'")
    .replace(/[–—]/g, "-")
    .replace(/\u00a0/g, " ")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([,:])/g, "$1")
    .trim();
}

export function containsChinese(text: string) {
  return /[\u3400-\u9fff]/u.test(cleanupTranslation(text));
}

export function translateFragments(text: string) {
  let translated = cleanupTranslation(text);

  for (const [source, target] of [...fragmentTranslations.entries()].sort(
    (left, right) => right[0].length - left[0].length,
  )) {
    translated = translated.split(source).join(target);
  }

  translated = cleanupTranslation(translated);

  return translated === cleanupTranslation(text) ? null : translated;
}

export function translateCatalogLine(text: string) {
  const cleaned = cleanupTranslation(text);

  if (!cleaned) {
    return null;
  }

  if (directLineTranslations.has(cleaned)) {
    return directLineTranslations.get(cleaned) ?? null;
  }

  for (const { expression, label } of labeledPatterns) {
    const match = cleaned.match(expression);

    if (!match) {
      continue;
    }

    const value = match[1] ?? "";
    const translatedValue =
      translateFragments(value) ??
      (containsChinese(value) ? null : cleanupTranslation(value));
    const suffix = translatedValue ? `: ${translatedValue}` : ":";

    if (!translatedValue && containsChinese(value)) {
      return null;
    }

    return `${label}${suffix}`;
  }

  if (!containsChinese(cleaned)) {
    return null;
  }

  return translateFragments(cleaned);
}

export function toPdfSafeText(text: string) {
  const cleaned = cleanupTranslation(text);

  if (!cleaned || containsChinese(cleaned)) {
    return null;
  }

  const sanitized = cleaned.replace(/[^\x20-\x7E\u00A0-\u00FF]/g, " ").replace(/\s{2,}/g, " ").trim();

  return sanitized || null;
}
