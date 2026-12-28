// apps/web/components/my-cases/importCsv.ts
//
// A spreadsheet (CSV) into the rows POST /api/my-cases/import takes (contract: Import). The
// reader is shared with the CLI (@firstline/shared/my-cases, importCsv.ts), so the web and the
// CLI read a file the same way; this file keeps only the names the web's screens and tests use.

export {
  IMPORT_COLUMNS,
  IMPORT_TEMPLATE_HEADER,
  parseImportCsv,
  normaliseImportDay as normaliseDay,
  type ImportColumn,
  type ParsedImport,
} from "@firstline/shared/my-cases";
