export interface ModelPrice {
  input: number;
  output: number;
  cachedInput?: number;
}

export interface PriceCatalog {
  updatedAt: string;
  unit: "USD per 1M tokens";
  models: Record<string, Record<string, ModelPrice>>;
}

export interface ModelPriceMatch {
  provider: string;
  model: string;
  price: ModelPrice;
  unit: PriceCatalog["unit"];
  updatedAt: string;
}

/**
 * Built-in pricing catalog (USD per 1M tokens).
 * Structure mirrors `ai-model-compare/public/data/prices.json` so this module
 * can later be swapped to load from a local file or remote JSON endpoint.
 */
const BUILTIN_CATALOG: PriceCatalog = {
  updatedAt: "2026-12-21",
  unit: "USD per 1M tokens",
  models: {
    claude: {
      "Claude Fable 5.2": { input: 8, output: 40, cachedInput: 0.2 },
      "Claude Opus 5.6": { input: 4, output: 20, cachedInput: 0.2 },
      "Claude Sonnet 5.6": { input: 2, output: 10, cachedInput: 0.1 },
      "Claude Sonnet 4.6": { input: 3, output: 15, cachedInput: 0.3 },
      "Claude Haiku 5.5": { input: 0.1, output: 0.5, cachedInput: 0.01 },
      "Claude Haiku 4.5": { input: 1, output: 5, cachedInput: 0.1 },
    },
    openai: {
      "GPT-6.3 Astra": { input: 8, output: 40, cachedInput: 0.4 },
      "GPT-6.2 Sol": { input: 2, output: 10, cachedInput: 0.1 },
      "GPT-6.1 Terra": { input: 1, output: 5, cachedInput: 0.05 },
      "GPT-6 Luna": { input: 0.1, output: 0.5, cachedInput: 0.01 },
      "GPT-5.4 Mini": { input: 0.75, output: 4.5, cachedInput: 0.075 },
      "GPT-5.4 Nano": { input: 0.2, output: 1.25, cachedInput: 0.02 },
    },
    gemini: {
      "gemini-4-carbon": { input: 4, output: 20, cachedInput: 0.2 },
      "gemini-4-neon": { input: 3, output: 15, cachedInput: 0.15 },
      "gemini-4-hydrogen": { input: 1.5, output: 7.5, cachedInput: 0.075 },
      "gemini-3.8-flash": { input: 1.5, output: 7.5, cachedInput: 0.15 },
      "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, cachedInput: 0.03 },
      "gemini-3-flash-preview": { input: 0.5, output: 3, cachedInput: 0.05 },
    },
  },
};

function normalizeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[\s_-]+/g, "");
}

export function getPriceCatalog(): PriceCatalog {
  return BUILTIN_CATALOG;
}

export function findModelPrice(query: string): ModelPriceMatch | null {
  const normalizedQuery = normalizeName(query);
  if (!normalizedQuery) {
    return null;
  }

  const catalog = getPriceCatalog();
  for (const [provider, providerModels] of Object.entries(catalog.models)) {
    for (const [model, price] of Object.entries(providerModels)) {
      if (normalizeName(model) === normalizedQuery) {
        return {
          provider,
          model,
          price,
          unit: catalog.unit,
          updatedAt: catalog.updatedAt,
        };
      }
    }
  }

  return null;
}

export function listAvailableModels(): Record<string, string[]> {
  const catalog = getPriceCatalog();
  const grouped: Record<string, string[]> = {};
  for (const [provider, providerModels] of Object.entries(catalog.models)) {
    grouped[provider] = Object.keys(providerModels);
  }
  return grouped;
}
