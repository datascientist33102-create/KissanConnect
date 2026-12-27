import type { ReactNode } from "react";

export type Column<Row> = {
  key: string;
  /** The words in the head of the column. */
  label: string;
  cell: (row: Row) => ReactNode;
  /** Numbers stand at the end of the column, so that they can be compared. */
  numeric?: boolean;
};

type Props<Row> = {
  /** Says what the table holds. Hide it on the screen when a title already says it. */
  caption: string;
  hideCaption?: boolean;
  columns: Column<Row>[];
  rows: Row[];
  rowKey: (row: Row) => string | number;
  /** On a phone each row becomes a small block with the column names in front. */
  stacked?: boolean;
};

/** A table whose first column names the row. It scrolls inside its own frame if it is too wide. */
export function Table<Row>({ caption, hideCaption, columns, rows, rowKey, stacked }: Props<Row>) {
  return (
    <div className="table-scroll" tabIndex={0} role="region" aria-label={caption}>
      <table className={stacked ? "is-stacked" : undefined}>
        <caption className={hideCaption ? "visually-hidden" : undefined}>{caption}</caption>
        <thead>
          <tr>
            {columns.map(({ key, label, numeric }) => (
              <th key={key} scope="col" className={numeric ? "is-number" : undefined}>
                {label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={rowKey(row)}>
              {columns.map(({ key, label, cell, numeric }, index) =>
                index === 0 ? (
                  <th key={key} scope="row">
                    {cell(row)}
                  </th>
                ) : (
                  <td key={key} data-label={label} className={numeric ? "is-number" : undefined}>
                    {cell(row)}
                  </td>
                ),
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
