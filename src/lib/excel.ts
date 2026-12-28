import type { Column } from "exceljs";

interface SheetOptions {
  sheetName: string;
  fileName: string;
  columns: Partial<Column>[];
  rows: Record<string, unknown>[];
  /** Columnas con texto largo (URLs): se ajusta para que no salga de la celda. */
  wrapKeys?: string[];
}

/** Genera un .xlsx con el estilo de la marca y lo descarga en el navegador. */
export async function downloadSheet({
  sheetName,
  fileName,
  columns,
  rows,
  wrapKeys = [],
}: SheetOptions) {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet(sheetName, {
    views: [{ state: "frozen", ySplit: 1 }],
  });
  ws.columns = columns;
  ws.addRows(rows);

  // Header con estilo (navy de marca + texto blanco)
  const header = ws.getRow(1);
  header.height = 24;
  header.eachCell((cell) => {
    cell.font = {
      name: "Arial",
      bold: true,
      color: { argb: "FFFFFFFF" },
      size: 11,
    };
    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: { argb: "FF151B2E" },
    };
    cell.alignment = { vertical: "middle", horizontal: "left" };
  });
  ws.autoFilter = { from: "A1", to: { row: 1, column: columns.length } };

  for (const key of wrapKeys) {
    ws.getColumn(key).alignment = { wrapText: true, vertical: "top" };
  }

  // Zebra + bordes suaves + Arial en datos
  ws.eachRow((row, n) => {
    row.eachCell((cell) => {
      cell.border = {
        bottom: { style: "thin", color: { argb: "FFE5E7EB" } },
      };
      if (n > 1) cell.font = { name: "Arial", size: 10 };
    });
    if (n > 1 && n % 2 === 0) {
      row.eachCell((cell) => {
        cell.fill = {
          type: "pattern",
          pattern: "solid",
          fgColor: { argb: "FFF3F4F6" },
        };
      });
    }
  });

  const buffer = await wb.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  a.click();
  URL.revokeObjectURL(url);
}
