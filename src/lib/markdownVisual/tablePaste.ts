import { Fragment, Slice, type Node as ProseNode } from "@milkdown/kit/prose/model";
import type { EditorView } from "@milkdown/kit/prose/view";
import { CellSelection, handlePaste, isInTable, selectedRect, tableNodeTypes } from "@milkdown/kit/prose/tables";
import { Plugin, TextSelection } from "@milkdown/kit/prose/state";
import { $prose } from "@milkdown/kit/utils";

/** GFM requires a header, whereas spreadsheet HTML commonly uses only td.
 * Promote the actual first row before schema fitting can invent an empty one.
 * Do not remove empty rows: they may be authored spreadsheet content. */
export function normalizeClipboardTableHeaders(html: string): string {
  if (!/<table[\s>]/i.test(html)) return html;
  const document = new DOMParser().parseFromString(html, "text/html");
  let changed = false;
  for (const table of document.querySelectorAll("table")) {
    const rows = Array.from(table.rows);
    if (!rows.length || rows.some(row => Array.from(row.cells).some(cell => cell.tagName === "TH"))) continue;
    for (const cell of Array.from(rows[0].cells)) {
      const header = document.createElement("th");
      for (const attribute of Array.from(cell.attributes)) header.setAttribute(attribute.name, attribute.value);
      while (cell.firstChild) header.append(cell.firstChild);
      cell.replaceWith(header);
      changed = true;
    }
  }
  return changed ? document.body.innerHTML : html;
}

export const spreadsheetTableHeaders = $prose(() => new Plugin({
  props: { transformPastedHTML: normalizeClipboardTableHeaders },
}));

/** Spreadsheet TSV, including quoted tabs/newlines and escaped quotes. */
export function parseTableClipboard(text: string): string[][] {
  const rows: string[][] = [[]]; let value = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"' && (quoted || value === "")) {
      if (quoted && text[i + 1] === '"') { value += '"'; i++; }
      else quoted = !quoted;
    } else if (!quoted && (char === "\t" || char === "\n" || char === "\r")) {
      rows.at(-1)!.push(value); value = "";
      if (char !== "\t") { if (char === "\r" && text[i + 1] === "\n") i++; rows.push([]); }
    } else value += char;
  }
  rows.at(-1)!.push(value);
  if (rows.length > 1 && rows.at(-1)!.length === 1 && rows.at(-1)![0] === "" && /[\r\n]$/.test(text)) rows.pop();
  return rows;
}
/** Paste a rectangular cell grid directly into Milkdown's GFM table schema,
 * keeping table_header_row / table_header on row 0 and table_row / table_cell
 * on body rows across tiled CellSelections and header-only table growth. */
function applyTableGrid(view: EditorView, grid: Array<Array<{ content: Fragment; attrs?: Record<string, unknown> }>>): boolean {
  if (!grid.length || !grid[0].length) return false;
  const { schema } = view.state;
  const types = tableNodeTypes(schema);
  const target = selectedRect(view.state);
  const { table, tableStart, map } = target;
  for (let r = 0; r < table.childCount; r++) {
    const row = table.child(r);
    if (row.childCount !== map.width) return false;
    for (let c = 0; c < row.childCount; c++) {
      const attrs = row.child(c).attrs;
      if ((attrs.colspan ?? 1) > 1 || (attrs.rowspan ?? 1) > 1) return false;
    }
  }
  const isCellSel = view.state.selection instanceof CellSelection;
  const srcHeight = grid.length;
  const srcWidth = Math.max(...grid.map(row => row.length));
  const pasteRows = isCellSel ? Math.max(srcHeight, target.bottom - target.top) : srcHeight;
  const pasteCols = isCellSel ? Math.max(srcWidth, target.right - target.left) : srcWidth;
  const totalRows = Math.max(map.height, target.top + pasteRows);
  const totalCols = Math.max(map.width, target.left + pasteCols);
  const headerRowType = table.child(0).type;
  const rows: ProseNode[] = [];
  for (let r = 0; r < totalRows; r++) {
    const rowType = r === 0 ? headerRowType : types.row;
    const cellType = r === 0 ? types.header_cell : types.cell;
    const existingRow = r < table.childCount ? table.child(r) : null;
    const cells: ProseNode[] = [];
    for (let c = 0; c < totalCols; c++) {
      const existingCell = existingRow && c < existingRow.childCount ? existingRow.child(c) : null;
      const colHeader = c < table.child(0).childCount ? table.child(0).child(c) : null;
      if (r >= target.top && r < target.top + pasteRows && c >= target.left && c < target.left + pasteCols) {
        const srcRow = grid[(r - target.top) % srcHeight];
        const src = srcRow[(c - target.left) % srcWidth] ?? { content: Fragment.from(schema.nodes.paragraph.create()) };
        const alignment = existingCell?.attrs.alignment ?? colHeader?.attrs.alignment ?? src.attrs?.alignment ?? null;
        const attrs = { ...(existingCell?.attrs ?? {}), alignment };
        const cellContent = src.content.size ? src.content : Fragment.from(schema.nodes.paragraph.create());
        const created = cellType.createAndFill(attrs, cellContent) ?? cellType.createAndFill(attrs)!;
        cells.push(created);
      } else if (existingCell) {
        cells.push(existingCell);
      } else {
        const alignment = colHeader?.attrs.alignment ?? null;
        cells.push(cellType.createAndFill({ alignment })!);
      }
    }
    rows.push(rowType.create(existingRow?.attrs ?? null, cells));
  }
  const nextTable = table.type.create(table.attrs, rows, table.marks);
  const tablePos = tableStart - 1;
  const tr = view.state.tr.replaceWith(tablePos, tablePos + table.nodeSize, nextTable);
  const cellPos = (rowIndex: number, colIndex: number) => {
    let pos = tableStart;
    for (let r = 0; r < rowIndex; r++) pos += nextTable.child(r).nodeSize;
    pos += 1;
    for (let c = 0; c < colIndex; c++) pos += nextTable.child(rowIndex).child(c).nodeSize;
    return pos;
  };
  if (isCellSel || pasteRows > 1 || pasteCols > 1) {
    const anchorPos = cellPos(target.top, target.left);
    const headPos = cellPos(target.top + pasteRows - 1, target.left + pasteCols - 1);
    tr.setSelection(new CellSelection(tr.doc.resolve(anchorPos), tr.doc.resolve(headPos)));
  } else {
    const start = cellPos(target.top, target.left);
    const cellNode = nextTable.child(target.top).child(target.left);
    tr.setSelection(TextSelection.near(tr.doc.resolve(start + cellNode.nodeSize - 1), -1));
  }
  view.dispatch(tr.setMeta("paste", true).setMeta("uiEvent", "paste").scrollIntoView());
  return true;
}

export function pasteTableClipboard(view: EditorView, event: ClipboardEvent, slice?: Slice) {
  if (!view.editable || !isInTable(view.state)) return false;
  const text = event.clipboardData?.getData("text/plain");
  const html = event.clipboardData?.getData("text/html") ?? "";
  // Run the table handler before Milkdown's generic rich paste replaces the
  // surrounding table structure. The parsed slice retains cell marks/attrs.
  if (/<table[\s>]/i.test(html)) {
    if (!slice) return false;
    let content = slice.content;
    if (content.childCount === 1 && content.firstChild?.type.spec.tableRole === "table") content = content.firstChild.content;
    const rows = Array.from({ length: content.childCount }, (_, index) => content.child(index));
    if (!rows.length || rows.some(row => row.type.spec.tableRole !== "row")) return false;
    const grid = rows.map(row => Array.from({ length: row.childCount }, (_, col) => {
      const cell = row.child(col);
      return { content: cell.content, attrs: cell.attrs as Record<string, unknown> };
    }));
    if (applyTableGrid(view, grid)) return true;
    const types = tableNodeTypes(view.state.schema), target = selectedRect(view.state);
    const fitted = rows.map((row, index) => types.row.create(row.attrs,
      Array.from({ length: row.childCount }, (_, column) => {
        const cell = row.child(column), type = target.top + index === 0 ? types.header_cell : types.cell;
        return type.create(cell.attrs, cell.content, cell.marks);
      })));
    return handlePaste(view, event, new Slice(Fragment.from(fitted), 0, 0));
  }
  if (text?.includes("\t")) {
    const rows = parseTableClipboard(text), width = Math.max(...rows.map(row => row.length));
    if (rows.length * width > 10000) return false; // Preserve oversized input through the normal text paste path.
    const { schema } = view.state;
    const grid = rows.map(row => Array.from({ length: width }, (_, c) => {
      const lines = (row[c] ?? "").split(/\r?\n/).flatMap((line, i) => [...(i ? [schema.nodes.hardbreak.create()] : []), ...(line ? [schema.text(line)] : [])]);
      return { content: Fragment.from(schema.nodes.paragraph.create(null, lines)) };
    }));
    if (applyTableGrid(view, grid)) return true;
    const types = tableNodeTypes(schema), target = selectedRect(view.state);
    const nodes = rows.map((row, r) => types.row.create(null, Array.from({ length: width }, (_, c) => {
      const cell = target.table.nodeAt(target.map.map[Math.min(target.map.width - 1, target.left + c)]);
      const content = (row[c] ?? "").split(/\r?\n/).flatMap((line, i) => [ ...(i ? [schema.nodes.hardbreak.create()] : []), ...(line ? [schema.text(line)] : []) ]);
      return (target.top + r === 0 ? types.header_cell : types.cell).create({ alignment: cell?.attrs.alignment ?? null }, schema.nodes.paragraph.create(null, content));
    })));
    return handlePaste(view, event, new Slice(Fragment.from(types.table.create(null, nodes)), 0, 0));
  }
  // Pasting non-table rich HTML into a CellSelection spanning row 0 would
  // otherwise wrap the slice in table_cell inside table_header_row.
  if (view.state.selection instanceof CellSelection && slice && slice.size > 0 && selectedRect(view.state).top === 0) {
    const { schema } = view.state;
    const content = slice.content.firstChild?.isBlock
      ? slice.content
      : Fragment.from(schema.nodes.paragraph.create(null, slice.content));
    return applyTableGrid(view, [[{ content }]]);
  }
  return false;
}
