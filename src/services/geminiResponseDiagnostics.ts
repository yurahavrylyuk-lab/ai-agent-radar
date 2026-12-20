import { isApprovedGeminiModel, type ApprovedGeminiModel } from "../config/geminiModels.js";

const errorCategories = [
  "INVALID_ARGUMENT", "FAILED_PRECONDITION", "UNAUTHENTICATED", "PERMISSION_DENIED", "NOT_FOUND",
  "RESOURCE_EXHAUSTED", "UNAVAILABLE", "INTERNAL", "DEADLINE_EXCEEDED",
] as const;
const parsingStates = ["not_parsed", "read_failed", "body_limit", "invalid", "parsed"] as const;

/** Bounded scheduled log evidence. This is separate from the durable cycle snapshot. */
export interface GeminiResponseDiagnostics {
  ordinal: 1 | 2 | 3;
  httpStatus: number | null;
  providerErrorCategory: typeof errorCategories[number] | null;
  apiVersion: "v1beta";
  model: ApprovedGeminiModel;
  responseParsing: typeof parsingStates[number];
  usageAvailable: boolean;
}

const member = <T extends string>(value: unknown, values: readonly T[]): value is T =>
  typeof value === "string" && values.includes(value as T);

export function geminiErrorCategory(value: unknown): GeminiResponseDiagnostics["providerErrorCategory"] {
  return member(value, errorCategories) ? value : null;
}

export function projectGeminiResponseDiagnostics(value: unknown): GeminiResponseDiagnostics | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const keys = ["ordinal", "httpStatus", "providerErrorCategory", "apiVersion", "model", "responseParsing", "usageAvailable"];
  if (Object.keys(value).length !== keys.length || !keys.every(key => Object.hasOwn(value, key))) return undefined;
  const { ordinal, httpStatus, providerErrorCategory, apiVersion, model, responseParsing, usageAvailable } = value as Record<string, unknown>;
  if (!(ordinal === 1 || ordinal === 2 || ordinal === 3) ||
    !(httpStatus === null || (typeof httpStatus === "number" && Number.isInteger(httpStatus) && httpStatus >= 100 && httpStatus <= 599)) ||
    !(providerErrorCategory === null || member(providerErrorCategory, errorCategories)) || apiVersion !== "v1beta" ||
    !isApprovedGeminiModel(model) || !member(responseParsing, parsingStates) || typeof usageAvailable !== "boolean") return undefined;
  return { ordinal, httpStatus, providerErrorCategory, apiVersion, model, responseParsing, usageAvailable };
}
