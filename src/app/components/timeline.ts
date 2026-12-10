/** Places blocks on an hourly column, side by side where they overlap. */
export interface Placed<T> {
  item: T;
  top: number;
  height: number;
  /** Left edge and width as percentages of the column. */
  left: number;
  width: number;
}

export const HOUR_PX = 56;

export function place<T>(
  items: T[],
  startMin: (t: T) => number,
  endMin: (t: T) => number,
  originMin: number,
  minHeightPx: number,
): Placed<T>[] {
  const px = HOUR_PX / 60;
  const sorted = items
    .map((item) => {
      const s = startMin(item);
      const height = Math.max(minHeightPx, (endMin(item) - s) * px);
      return { item, s, e: s + height / px, top: (s - originMin) * px, height };
    })
    .sort((a, b) => a.s - b.s);

  const out: Placed<T>[] = [];
  let cluster: { lane: number; b: (typeof sorted)[number] }[] = [];
  let laneEnds: number[] = [];
  let clusterEnd = -Infinity;

  const flush = () => {
    const lanes = laneEnds.length || 1;
    for (const { lane, b } of cluster) {
      out.push({ item: b.item, top: b.top, height: b.height - 3, left: (lane / lanes) * 100, width: 100 / lanes });
    }
    cluster = [];
    laneEnds = [];
  };

  for (const b of sorted) {
    if (b.s >= clusterEnd) {
      flush();
      clusterEnd = -Infinity;
    }
    let lane = laneEnds.findIndex((end) => end <= b.s);
    if (lane === -1) lane = laneEnds.push(b.e) - 1;
    else laneEnds[lane] = b.e;
    cluster.push({ lane, b });
    clusterEnd = Math.max(clusterEnd, b.e);
  }
  flush();
  return out;
}
