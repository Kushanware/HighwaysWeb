/**
 * Lane-aware connected-graph route planner over directed lane segments and
 * lane-specific Bezier junction connectors.
 */
export class RoutePlanner {
  constructor(laneManager) {
    this.laneManager = laneManager;
  }

  /**
   * Plan a multi-hop lane-legal trip starting on `(startLane, startLaneIndex)`.
   * Prefers unvisited roads and continues until reaching an open endpoint or maxHops.
   */
  planTrip(startLane, startLaneIndex = 0, options = {}) {
    // Support older call signature planTrip(startLane, { maxHops, rng }).
    if (typeof startLaneIndex === 'object' && startLaneIndex !== null) {
      options = startLaneIndex;
      startLaneIndex = 0;
    }

    const maxHops = options.maxHops ?? 6;
    const rng = options.rng ?? Math.random;
    if (!startLane) return [];

    const route = [startLane];
    const visitedRoads = new Set([startLane.roadId]);
    let current = startLane;
    let currentLaneIdx = Math.max(0, Math.min(startLane.laneOffsets.length - 1, startLaneIndex));

    for (let hop = 0; hop < maxHops; hop++) {
      // Query strictly legal movements from the vehicle's actual current lane index.
      const laneConns = this.laneManager.getOutgoingConnectors(current.id, currentLaneIdx);
      const connectors = laneConns.length ? laneConns : [];
      if (!connectors.length) break;

      // Prefer going straight/turning onto unvisited roads to avoid short repeated loops.
      const unvisited = connectors.filter((c) => {
        const nextLane = this.laneManager.getSegment(c.toLaneId);
        return nextLane && !visitedRoads.has(nextLane.roadId);
      });
      const pool = unvisited.length ? unvisited : connectors;
      const chosen = pool[Math.floor(rng() * pool.length)];
      const nextLane = this.laneManager.getSegment(chosen.toLaneId);
      if (!nextLane) break;

      route.push(chosen, nextLane);
      visitedRoads.add(nextLane.roadId);
      current = nextLane;
      currentLaneIdx = chosen.toLaneIndex;

      // Stop naturally if we reached an open destination endpoint.
      if (!current.endJunctionId) break;
    }

    return route;
  }

  /**
   * Shortest-path lane-legal BFS between `(startLaneId, startLaneIndex)` and `goalLaneId`.
   * Returns `[lane, connector, lane, ...]` or `[]`.
   */
  findPath(startLaneId, goalLaneId, startLaneIndex = 0) {
    if (startLaneId === goalLaneId) {
      const single = this.laneManager.getSegment(startLaneId);
      return single ? [single] : [];
    }

    const startLane = this.laneManager.getSegment(startLaneId);
    if (!startLane) return [];

    const clampedStart = Math.max(0, Math.min(startLane.laneOffsets.length - 1, startLaneIndex));
    const startKey = `${startLaneId}#${clampedStart}`;

    const queue = [{ laneId: startLaneId, laneIndex: clampedStart, key: startKey }];
    const parent = new Map(); // stateKey -> { prevKey, conn, laneId }
    const visited = new Set([startKey]);

    while (queue.length) {
      const cur = queue.shift();
      const connectors = this.laneManager.getOutgoingConnectors(cur.laneId, cur.laneIndex);

      for (const conn of connectors) {
        const nextKey = `${conn.toLaneId}#${conn.toLaneIndex}`;
        if (visited.has(nextKey)) continue;
        visited.add(nextKey);
        parent.set(nextKey, { prevKey: cur.key, conn, laneId: conn.toLaneId });

        if (conn.toLaneId === goalLaneId) {
          const result = [];
          let traceKey = nextKey;
          while (traceKey !== startKey) {
            const info = parent.get(traceKey);
            const lane = this.laneManager.getSegment(info.laneId);
            if (lane) result.push(lane);
            if (info.conn) result.push(info.conn);
            traceKey = info.prevKey;
          }
          result.push(startLane);
          result.reverse();
          return result;
        }

        queue.push({ laneId: conn.toLaneId, laneIndex: conn.toLaneIndex, key: nextKey });
      }
    }

    return [];
  }
}
