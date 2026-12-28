// lib/enumField.ts
// A request value on its way into a Postgres enum column.
//
// Postgres refuses a value outside the enum's list, and the route then answers 500 with no
// hint. Check the value first and answer 400 with the field named. The list is the column's
// own (the drizzle column made from the pgEnum), so there is no second copy to keep equal.

/** The part of a drizzle enum column this needs: its list, and whether it may be empty. */
interface EnumColumn {
  enumValues: readonly string[];
  notNull: boolean;
}

/**
 * Null when `value` can be stored in `column`; otherwise the sentence for a 400 answer.
 * A missing field (undefined) is the caller's to skip or to require.
 */
export function enumValueProblem(field: string, value: unknown, column: EnumColumn): string | null {
  if (value === null && !column.notNull) return null;
  if (typeof value === "string" && column.enumValues.includes(value)) return null;
  return `${field} must be one of: ${column.enumValues.join(", ")}`;
}
