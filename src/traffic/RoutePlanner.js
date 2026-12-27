/**
 * Connected-graph route planner over directed lane segments and junction connectors.
 * Supports multi-hop random trips, shortest-path routing (BFS), and fallback looping
 * for isolated disconnected road spans.
 */
export class RoutePlanner {
  constructor(laneManager) {
    this.laneManager = laneManager;
  }

  /**
   * Build a connected multi-segment route starting on `startLane` (preferring
   * forward travel through connected junctions without immediate U-turns).
   */
  planTrip(startLane, { maxHops = 5, rng = Math.random } = {}) {
    if (!startLane) return [];
    const route = [startLane];
    const visitedRoads = new Set([startLane.roadId]);
    let current = startLane;

    for (let hop = 0; hop < maxHops; hop++) {
      const connectors = this.laneManager.getOutgoingConnectors(current.id);
      if (!connectors.length) break;

      // Prefer going straight/turning onto unvisited roads so routes feel purposeful.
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
    }

    return route;
  }

  /**
   * Shortest-path route (by segment hops) between two lane IDs using BFS.
   * Returns an alternating array `[lane, connector, lane, ...]` or `[]`.
   */
  findPath(startLaneId, goalLaneId) {
    if (startLaneId === goalLaneId) {
      const single = this.laneManager.getSegment(startLaneId);
      return single ? [single] : [];
    }

    const queue = [[startLaneId]];
    const parentConn = new Map();
    const visited = new Set([startLaneId]);

    while (queue.length) {
      const path = queue.shift();
      const tailId = path[path.length - 1];
      const connectors = this.laneManager.getOutgoingConnectors(tailId);

      for (const conn of connectors) {
        if (visited.has(conn.toLaneId)) continue;
        visited.add(conn.toLaneId);
        parentConn.set(conn.toLaneId, conn);

        const nextPath = [...path, conn.toLaneId];
        if (conn.toLaneId === goalLaneId) {
          const result = [];
          for (let i = 0; i < nextPath.length; i++) {
            const lane = this.laneManager.getSegment(nextPath[i]);
            if (i > 0) result.push(parentConn.get(nextPath[i]));
            if (lane) result.push(lane);
          }
          return result;
        }
        queue.push(nextPath);
      }
    }

    return [];
  }
}
