// apps/web/components/create-patient/csvMatch.ts
//
// Matching a typed spreadsheet value to an allowed list, checking a date of birth, and the shape
// of one problem in a row. Pure; shared by the patient upload and the case import (my-cases).

// Case-insensitive match helper - returns the correctly-cased value or null if no match
export function findCaseInsensitiveMatch(value: string, validOptions: string[]): string | null {
  // First try exact match
  if (validOptions.includes(value)) {
    return value;
  }
  // Try case-insensitive match
  const lowerValue = value.toLowerCase();
  const match = validOptions.find((opt) => opt.toLowerCase() === lowerValue);
  return match || null;
}

// Find the closest matching option using various heuristics
export function findClosestMatch(value: string, validOptions: string[]): string | null {
  if (!value || validOptions.length === 0) return null;

  const lowerValue = value.toLowerCase().trim();

  // 1. Try adding "+" prefix (common for country codes)
  if (!value.startsWith("+")) {
    const withPlus = "+" + value;
    if (validOptions.includes(withPlus)) {
      return withPlus;
    }
  }

  // 2. Try removing "+" prefix
  if (value.startsWith("+")) {
    const withoutPlus = value.slice(1);
    const match = validOptions.find((opt) => opt === withoutPlus || opt === "+" + withoutPlus);
    if (match) return match;
  }

  // 3. Check if value is contained within an option (e.g., "Gaza" matches "Palestine - Gaza")
  const containsMatch = validOptions.find((opt) =>
    opt.toLowerCase().includes(lowerValue) || lowerValue.includes(opt.toLowerCase())
  );
  if (containsMatch) return containsMatch;

  // 4. Calculate Levenshtein distance for closest match
  let bestMatch: string | null = null;
  let bestDistance = Infinity;

  for (const option of validOptions) {
    const distance = levenshteinDistance(lowerValue, option.toLowerCase());
    // Only suggest if reasonably close (less than half the length difference)
    if (distance < bestDistance && distance <= Math.max(value.length, option.length) / 2) {
      bestDistance = distance;
      bestMatch = option;
    }
  }

  return bestMatch;
}

// Levenshtein distance algorithm for fuzzy matching
export function levenshteinDistance(a: string, b: string): number {
  const matrix: number[][] = [];

  for (let i = 0; i <= b.length; i++) {
    matrix[i] = [i];
  }
  for (let j = 0; j <= a.length; j++) {
    matrix[0][j] = j;
  }

  for (let i = 1; i <= b.length; i++) {
    for (let j = 1; j <= a.length; j++) {
      if (b.charAt(i - 1) === a.charAt(j - 1)) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1, // substitution
          matrix[i][j - 1] + 1,     // insertion
          matrix[i - 1][j] + 1      // deletion
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

// Validate DOB format (YYYY-MM-DD) and check if it's a valid date
export function validateDOB(value: string): { valid: boolean; suggestedValue?: string } {
  if (!value) return { valid: true }; // Empty is allowed

  // Check format: YYYY-MM-DD
  const dateRegex = /^(\d{4})-(\d{1,2})-(\d{1,2})$/;
  const match = value.match(dateRegex);

  if (!match) {
    return { valid: false };
  }

  const year = parseInt(match[1], 10);
  const month = parseInt(match[2], 10);
  const day = parseInt(match[3], 10);

  // Check if values are in valid ranges
  if (month < 1 || month > 12 || day < 1 || day > 31 || year < 1900 || year > new Date().getFullYear()) {
    return { valid: false };
  }

  // Try to create a date and verify it's valid
  const date = new Date(year, month - 1, day);
  const isValidDate =
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day;

  if (!isValidDate) {
    // Try to suggest a corrected date (e.g., pad single digits)
    const paddedMonth = month.toString().padStart(2, "0");
    const paddedDay = day.toString().padStart(2, "0");
    const suggested = `${year}-${paddedMonth}-${paddedDay}`;

    // Verify the suggested date is valid
    const suggestedDate = new Date(year, month - 1, day);
    if (
      suggestedDate.getFullYear() === year &&
      suggestedDate.getMonth() === month - 1 &&
      suggestedDate.getDate() === day
    ) {
      return { valid: false, suggestedValue: suggested };
    }

    return { valid: false };
  }

  // Check if date needs padding (e.g., "1990-1-5" -> "1990-01-05")
  const paddedMonth = month.toString().padStart(2, "0");
  const paddedDay = day.toString().padStart(2, "0");
  const paddedValue = `${year}-${paddedMonth}-${paddedDay}`;

  if (paddedValue !== value) {
    return { valid: true, suggestedValue: paddedValue };
  }

  return { valid: true };
}

export interface ValidationIssue {
  row: number;
  field: string;
  originalValue: string;
  correctedValue?: string; // If auto-corrected
  suggestedValue?: string; // For errors - closest match suggestion
  message?: string; // For errors - a sentence instead of `field = "value"` (empty required cell)
  type: "error" | "corrected";
}
