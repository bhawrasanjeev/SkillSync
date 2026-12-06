import { ROADMAP_NODE_REQUIREMENTS } from '../models/roadmapModel.js';

const KEBAB_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const REQUIREMENT_SET = new Set(ROADMAP_NODE_REQUIREMENTS);

/**
 * Validate a roadmap DAG's nodes, edges, canonical topic references, displayOrder,
 * acyclicity, required topic connectivity, and reachability to the capstone node.
 */
export function validateRoadmapGraph({
  nodes,
  edges,
  topicsById,
  expectedRequiredTopicIds = null,
  requireCapstoneReachability = true,
}) {
  if (!Array.isArray(nodes) || nodes.length === 0) {
    throw new Error('Roadmap must contain a non-empty nodes array.');
  }
  if (!Array.isArray(edges)) {
    throw new Error('Roadmap edges must be an array.');
  }

  const nodeById = new Map();
  const seenTopicIds = new Set();
  const seenDisplayOrders = new Set();
  const requiredNodes = [];

  for (let idx = 0; idx < nodes.length; idx++) {
    const node = nodes[idx];
    if (!node || typeof node !== 'object') {
      throw new Error(`nodes[${idx}] must be an object.`);
    }

    const { nodeId, topicId, requirement, displayOrder, x, y, groupLabel } = node;

    if (typeof nodeId !== 'string' || nodeId.length < 2 || nodeId.length > 64 || !KEBAB_ID_PATTERN.test(nodeId)) {
      throw new Error(`nodes[${idx}].nodeId "${nodeId}" must be valid lowercase kebab-case.`);
    }
    if (nodeById.has(nodeId)) {
      throw new Error(`Duplicate nodeId "${nodeId}" in roadmap.`);
    }

    if (typeof topicId !== 'string' || topicId.length < 2 || topicId.length > 80 || !KEBAB_ID_PATTERN.test(topicId)) {
      throw new Error(`nodes[${idx}].topicId "${topicId}" must be valid lowercase kebab-case.`);
    }
    if (seenTopicIds.has(topicId)) {
      throw new Error(`Duplicate canonical topicId "${topicId}" in roadmap; each topic must appear once.`);
    }

    if (!REQUIREMENT_SET.has(requirement)) {
      throw new Error(`nodes[${idx}].requirement "${requirement}" is invalid.`);
    }

    if (!Number.isInteger(displayOrder) || displayOrder < 1) {
      throw new Error(`nodes[${idx}].displayOrder must be a positive integer.`);
    }
    if (seenDisplayOrders.has(displayOrder)) {
      throw new Error(`Duplicate displayOrder "${displayOrder}" in roadmap.`);
    }

    if (x !== undefined && x !== null && (typeof x !== 'number' || !Number.isFinite(x))) {
      throw new Error(`nodes[${idx}].x must be a finite number or null.`);
    }
    if (y !== undefined && y !== null && (typeof y !== 'number' || !Number.isFinite(y))) {
      throw new Error(`nodes[${idx}].y must be a finite number or null.`);
    }
    if (groupLabel !== undefined && groupLabel !== null && (typeof groupLabel !== 'string' || groupLabel.length > 80)) {
      throw new Error(`nodes[${idx}].groupLabel must be a string <= 80 chars or null.`);
    }

    const topicDoc = topicsById.get(topicId);
    if (!topicDoc) {
      throw new Error(`nodes[${idx}] references missing canonical topic "${topicId}".`);
    }
    if (!Number.isInteger(topicDoc.estimatedMinutes) || topicDoc.estimatedMinutes < 1) {
      throw new Error(`Canonical topic "${topicId}" must have a positive integer estimatedMinutes.`);
    }

    nodeById.set(nodeId, node);
    seenTopicIds.add(topicId);
    seenDisplayOrders.add(displayOrder);

    if (requirement === 'required') {
      requiredNodes.push(node);
    }
  }

  for (let order = 1; order <= nodes.length; order++) {
    if (!seenDisplayOrders.has(order)) {
      throw new Error(`Roadmap displayOrder must be contiguous from 1 to ${nodes.length} (missing ${order}).`);
    }
  }

  if (requiredNodes.length === 0) {
    throw new Error('Roadmap must contain at least one required topic node.');
  }

  const requiredTopicIds = new Set(requiredNodes.map((n) => n.topicId));
  if (expectedRequiredTopicIds) {
    const expectedSet = new Set(expectedRequiredTopicIds);
    if (requiredTopicIds.size !== expectedSet.size) {
      throw new Error(
        `Required topic count mismatch: expected ${expectedSet.size}, found ${requiredTopicIds.size}.`,
      );
    }
    for (const expectedId of expectedSet) {
      if (!requiredTopicIds.has(expectedId)) {
        throw new Error(`Roadmap is missing expected required canonical topic "${expectedId}".`);
      }
    }
  }

  // Validate edges, uniqueness, acyclicity, and displayOrder alignment
  const seenEdgeKeys = new Set();
  const adjacency = new Map([...nodeById.keys()].map((id) => [id, []]));
  const inDegree = new Map([...nodeById.keys()].map((id) => [id, 0]));
  const reverseRequiredAdj = new Map(requiredNodes.map((n) => [n.nodeId, []]));
  const requiredNodeIdSet = new Set(requiredNodes.map((n) => n.nodeId));

  for (let idx = 0; idx < edges.length; idx++) {
    const edge = edges[idx];
    if (!edge || typeof edge !== 'object') {
      throw new Error(`edges[${idx}] must be an object.`);
    }
    const { fromNodeId, toNodeId } = edge;
    const fromNode = nodeById.get(fromNodeId);
    const toNode = nodeById.get(toNodeId);

    if (!fromNode || !toNode) {
      throw new Error(`edges[${idx}] (${fromNodeId} -> ${toNodeId}) references unknown node endpoint.`);
    }
    if (fromNodeId === toNodeId) {
      throw new Error(`edges[${idx}] (${fromNodeId} -> ${toNodeId}) is a self-referencing edge.`);
    }

    const edgeKey = `${fromNodeId}->${toNodeId}`;
    if (seenEdgeKeys.has(edgeKey)) {
      throw new Error(`Duplicate edge "${edgeKey}" in roadmap.`);
    }
    seenEdgeKeys.add(edgeKey);

    adjacency.get(fromNodeId).push(toNodeId);
    inDegree.set(toNodeId, inDegree.get(toNodeId) + 1);

    if (requiredNodeIdSet.has(fromNodeId) && requiredNodeIdSet.has(toNodeId)) {
      reverseRequiredAdj.get(toNodeId).push(fromNodeId);
    }
  }

  // Kahn's topological sort cycle detection
  const queue = [];
  for (const [nodeId, deg] of inDegree.entries()) {
    if (deg === 0) {
      queue.push(nodeId);
    }
  }
  let visitedCount = 0;
  while (queue.length > 0) {
    const current = queue.shift();
    visitedCount += 1;
    for (const neighbor of adjacency.get(current)) {
      const nextDeg = inDegree.get(neighbor) - 1;
      inDegree.set(neighbor, nextDeg);
      if (nextDeg === 0) {
        queue.push(neighbor);
      }
    }
  }
  if (visitedCount !== nodeById.size) {
    throw new Error('Roadmap graph contains a cycle.');
  }

  // Verify deterministic displayOrder respects recommended dependency direction
  for (const edge of edges) {
    const fromNode = nodeById.get(edge.fromNodeId);
    const toNode = nodeById.get(edge.toNodeId);
    if (fromNode.displayOrder >= toNode.displayOrder) {
      throw new Error(
        `displayOrder violation on edge ${edge.fromNodeId} (${fromNode.displayOrder}) -> ${edge.toNodeId} (${toNode.displayOrder}).`,
      );
    }
  }

  // Connectivity & capstone reachability across required nodes
  if (requireCapstoneReachability && requiredNodes.length > 1) {
    const capstoneNode = requiredNodes.reduce((latest, candidate) =>
      candidate.displayOrder > latest.displayOrder ? candidate : latest,
    );

    const reachableToCapstone = new Set([capstoneNode.nodeId]);
    const bfsQueue = [capstoneNode.nodeId];
    while (bfsQueue.length > 0) {
      const current = bfsQueue.shift();
      for (const prevRequiredId of reverseRequiredAdj.get(current) || []) {
        if (!reachableToCapstone.has(prevRequiredId)) {
          reachableToCapstone.add(prevRequiredId);
          bfsQueue.push(prevRequiredId);
        }
      }
    }

    for (const reqNode of requiredNodes) {
      if (!reachableToCapstone.has(reqNode.nodeId)) {
        throw new Error(
          `Required node "${reqNode.nodeId}" (${reqNode.topicId}) is disconnected or cannot reach capstone "${capstoneNode.nodeId}".`,
        );
      }
    }
  }

  let totalRequiredMinutes = 0;
  for (const topicId of requiredTopicIds) {
    totalRequiredMinutes += topicsById.get(topicId).estimatedMinutes;
  }

  return {
    valid: true,
    totalNodeCount: nodes.length,
    requiredTopicIds,
    requiredTopicCount: requiredTopicIds.size,
    totalRequiredMinutes,
    estimatedHours: Number((totalRequiredMinutes / 60).toFixed(1)),
  };
}
