// apps/web/components/ui/Table/hiddenColumns.test.ts
//
// A column marked `hidden` is left out of the table, header and cells alike. The admin user
// lists (Existing, Denied, New signups) and Medical Orders hide columns this way behind their
// "Show ..." buttons.
import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Table } from "./Table";
import type { TableColumn } from "./types";

interface Row {
  id: string;
  name: string;
  country: string;
}

const rows: Row[] = [{ id: "r1", name: "Nora", country: "Jordan" }];

function render(countryHidden: boolean): string {
  const columns: TableColumn<Row>[] = [
    { key: "name", header: "Name" },
    { key: "country", header: "Country", hidden: countryHidden },
  ];
  return renderToStaticMarkup(React.createElement(Table<Row>, { data: rows, columns }));
}

describe("Table hidden columns", () => {
  test("a hidden column shows neither its header nor its cells", () => {
    const html = render(true);
    expect(html).toContain("Name");
    expect(html).toContain("Nora");
    expect(html).not.toContain("Country");
    expect(html).not.toContain("Jordan");
  });

  test("the same column shows once it is not hidden", () => {
    const html = render(false);
    expect(html).toContain("Country");
    expect(html).toContain("Jordan");
  });
});
