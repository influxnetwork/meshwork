/** The heading of a column a list of devices can be sorted by. */
import type { Dispatch, SetStateAction } from 'react';
import { ArrowDown, ArrowUp } from 'lucide-react';
import type { SortKey } from './sort';

/** The column a list is sorted by, upwards (1) or downwards (-1). */
export interface Sort {
  key: SortKey;
  dir: 1 | -1;
}

/** The sort after a click on a column: the other way round on the column already sorted by; else that column upwards, but risk and last seen downwards. */
export const nextSort = (s: Sort, key: SortKey): Sort => ({ key, dir: s.key === key ? (s.dir === 1 ? -1 : 1) : key === 'risk' || key === 'seen' ? -1 : 1 });

/** A column heading: a click sorts by it, and an arrow tells the direction on the column sorted by. */
export function SortHeader({ sort, setSort, column, label }: { sort: Sort; setSort: Dispatch<SetStateAction<Sort>>; column: SortKey; label: string }) {
  return (
    <th aria-sort={sort.key === column ? (sort.dir === 1 ? 'ascending' : 'descending') : 'none'}>
      <button onClick={() => setSort((s) => nextSort(s, column))}>
        {label}
        {sort.key === column &&
          (sort.dir === 1 ? <ArrowUp className="icon" style={{ width: 12, height: 12 }} /> : <ArrowDown className="icon" style={{ width: 12, height: 12 }} />)}
      </button>
    </th>
  );
}
