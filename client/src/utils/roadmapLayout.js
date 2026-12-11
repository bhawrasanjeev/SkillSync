const NODE_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const CAREER_STAGE_BLUEPRINTS = {
  'full-stack-developer': [
    { stage: 1, label: 'Fundamentals', nodeIds: ['fs-git', 'fs-html-css', 'fs-javascript'] },
    { stage: 2, label: 'Frontend', nodeIds: ['fs-http-api', 'fs-react'] },
    { stage: 3, label: 'Backend', nodeIds: ['fs-express', 'fs-mongodb'] },
    { stage: 4, label: 'Secure and Ship', nodeIds: ['fs-auth', 'fs-docker', 'fs-project'] },
  ],
  'genai-llm-engineer': [
    { stage: 1, label: 'Foundations', nodeIds: ['ga-python', 'ga-git', 'ga-http-api'] },
    { stage: 2, label: 'LLM Core & APIs', nodeIds: ['ga-llm-fund', 'ga-llm-prompt'] },
    { stage: 3, label: 'Semantic RAG', nodeIds: ['ga-semantic', 'ga-rag'] },
    { stage: 4, label: 'Evaluate & Ship', nodeIds: ['ga-eval', 'ga-project'] },
  ],
  'devops-engineer': [
    { stage: 1, label: 'Foundations', nodeIds: ['do-linux', 'do-git', 'do-http-api'] },
    { stage: 2, label: 'Network & Containers', nodeIds: ['do-network', 'do-docker'] },
    { stage: 3, label: 'CI/CD & Deployment', nodeIds: ['do-ci', 'do-deploy'] },
    { stage: 4, label: 'Observe & Ship', nodeIds: ['do-obs', 'do-project'] },
  ],
  'data-analyst': [
    { stage: 1, label: 'Spreadsheets & Data', nodeIds: ['da-sheets', 'da-sql', 'da-git'] },
    { stage: 2, label: 'Python & Stats', nodeIds: ['da-python', 'da-pandas', 'da-stats'] },
    { stage: 3, label: 'BI & Capstone', nodeIds: ['da-viz', 'da-project'] },
  ],
};

/**
 * Format YouTube duration seconds as M:SS or H:MM:SS for thumbnail preview badges.
 */
export function formatVideoDurationBadge(totalSeconds) {
  if (!Number.isInteger(totalSeconds) || totalSeconds <= 0) {
    return null;
  }
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const pad = (val) => String(val).padStart(2, '0');
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${minutes}:${pad(seconds)}`;
}

/**
 * Group sorted roadmap nodes into visual stages with compact (>= 3 nodes) or wide (1-2 nodes) variants.
 */
export function buildStagedRoadmapGroups(nodes = [], careerSlug = '') {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    return [];
  }

  const sorted = [...nodes].sort((a, b) => a.displayOrder - b.displayOrder);
  const hasExplicitStages = sorted.every(
    (node) => typeof node.stage === 'string' || Number.isInteger(node.stage),
  );

  if (hasExplicitStages) {
    const stageMap = new Map();
    for (const node of sorted) {
      const key = String(node.stage);
      if (!stageMap.has(key)) {
        stageMap.set(key, { label: node.stageLabel || String(node.stage), nodes: [] });
      }
      stageMap.get(key).nodes.push(node);
    }
    return [...stageMap.values()].map((entry, idx) => ({
      stageNumber: idx + 1,
      label: entry.label,
      variant: entry.nodes.length >= 3 ? 'compact' : 'wide',
      nodes: [...entry.nodes].sort(
        (a, b) => (a.stageOrder ?? a.displayOrder) - (b.stageOrder ?? b.displayOrder),
      ),
    }));
  }

  const blueprint = CAREER_STAGE_BLUEPRINTS[careerSlug];
  if (blueprint) {
    const nodeById = new Map(sorted.map((node) => [node.nodeId, node]));
    const assignedIds = new Set();
    const stages = [];

    for (const stageDef of blueprint) {
      const stageNodes = stageDef.nodeIds
        .map((id) => nodeById.get(id))
        .filter(Boolean);
      if (stageNodes.length > 0) {
        stageNodes.forEach((n) => assignedIds.add(n.nodeId));
        stages.push({
          stageNumber: stages.length + 1,
          label: stageDef.label,
          variant: stageNodes.length >= 3 ? 'compact' : 'wide',
          nodes: stageNodes,
        });
      }
    }

    const leftovers = sorted.filter((node) => !assignedIds.has(node.nodeId));
    if (leftovers.length > 0) {
      stages.push({
        stageNumber: stages.length + 1,
        label: leftovers[0].groupLabel || 'Additional Topics',
        variant: leftovers.length >= 3 ? 'compact' : 'wide',
        nodes: leftovers,
      });
    }

    if (stages.length > 0) {
      return stages;
    }
  }

  // Fallback: group consecutive nodes sharing the same groupLabel
  const fallbackStages = [];
  for (const node of sorted) {
    const label = node.groupLabel || 'Core Topics';
    const lastStage = fallbackStages[fallbackStages.length - 1];
    if (lastStage && lastStage.label === label) {
      lastStage.nodes.push(node);
    } else {
      fallbackStages.push({ label, nodes: [node] });
    }
  }

  return fallbackStages.map((stage, idx) => ({
    stageNumber: idx + 1,
    label: stage.label,
    variant: stage.nodes.length >= 3 ? 'compact' : 'wide',
    nodes: stage.nodes,
  }));
}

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
