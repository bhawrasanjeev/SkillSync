const NODE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isValidNodeIdentifier(value) {
  return typeof value === 'string' && value.length >= 2 && value.length <= 64 && NODE_ID_PATTERN.test(value);
}

/**
 * Format topic minutes concisely for roadmap node cards and inspector panels.
 */
export function formatTopicDuration(minutes) {
  if (!Number.isInteger(minutes) || minutes <= 0) {
    return 'Self-paced';
  }
  if (minutes < 60) {
    return `${minutes} mins`;
  }
  const hours = minutes / 60;
  const formatted = Number.isInteger(hours) ? String(hours) : hours.toFixed(1);
  return `${formatted} ${hours === 1 ? 'hr' : 'hrs'}`;
}

/**
 * Build deterministic CSS Grid row/column placements from supplied (x, y) coordinates
 * or fall back to topological tiering when layout coordinates are absent.
 */
export function buildRoadmapGridLayout(nodes = [], edges = []) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return { columnCount: 1, rowCount: 1, placementsByNodeId: new Map() };
  }

  const hasAllCoordinates = nodes.every(
    (node) => typeof node.x === 'number' && Number.isFinite(node.x) && typeof node.y === 'number' && Number.isFinite(node.y),
  );

  if (hasAllCoordinates) {
    const uniqueXs = [...new Set(nodes.map((n) => n.x))].sort((a, b) => a - b);
    const uniqueYs = [...new Set(nodes.map((n) => n.y))].sort((a, b) => a - b);
    const colIndexByX = new Map(uniqueXs.map((x, i) => [x, i + 1]));
    const rowIndexByY = new Map(uniqueYs.map((y, i) => [y, i + 1]));

    const placementsByNodeId = new Map();
    for (const node of nodes) {
      placementsByNodeId.set(node.nodeId, {
        col: colIndexByX.get(node.x),
        row: rowIndexByY.get(node.y),
      });
    }

    return {
      columnCount: Math.max(1, uniqueXs.length),
      rowCount: Math.max(1, uniqueYs.length),
      placementsByNodeId,
    };
  }

  // Deterministic topological depth fallback when coordinates are omitted
  const sorted = [...nodes].sort((a, b) => a.displayOrder - b.displayOrder);
  const incomingByNode = new Map(sorted.map((n) => [n.nodeId, []]));
  for (const edge of edges || []) {
    if (incomingByNode.has(edge.toNodeId) && incomingByNode.has(edge.fromNodeId)) {
      incomingByNode.get(edge.toNodeId).push(edge.fromNodeId);
    }
  }

  const depthByNodeId = new Map();
  for (const node of sorted) {
    const parents = incomingByNode.get(node.nodeId) || [];
    let maxParentDepth = -1;
    for (const parentId of parents) {
      const parentDepth = depthByNodeId.get(parentId) ?? 0;
      if (parentDepth > maxParentDepth) {
        maxParentDepth = parentDepth;
      }
    }
    depthByNodeId.set(node.nodeId, maxParentDepth + 1);
  }

  const nodesByRow = new Map();
  let maxRowWidth = 1;
  for (const node of sorted) {
    const row = (depthByNodeId.get(node.nodeId) ?? 0) + 1;
    if (!nodesByRow.has(row)) {
      nodesByRow.set(row, []);
    }
    nodesByRow.get(row).push(node);
    if (nodesByRow.get(row).length > maxRowWidth) {
      maxRowWidth = nodesByRow.get(row).length;
    }
  }

  const columnCount = Math.max(2, Math.min(3, maxRowWidth));
  const placementsByNodeId = new Map();
  let rowCount = 1;

  for (const [row, rowNodes] of nodesByRow.entries()) {
    rowCount = Math.max(rowCount, row);
    if (rowNodes.length === 1 && columnCount === 3) {
      placementsByNodeId.set(rowNodes[0].nodeId, { col: 2, row });
    } else {
      rowNodes.forEach((node, idx) => {
        placementsByNodeId.set(node.nodeId, {
          col: (idx % columnCount) + 1,
          row,
        });
      });
    }
  }

  return { columnCount, rowCount, placementsByNodeId };
}
