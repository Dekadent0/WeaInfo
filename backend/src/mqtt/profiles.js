export const GATEWAY_NODE_ID = 'central-01';
export const NODE_PROFILES = new Set(['weather', 'air_quality']);
export const MAX_REMOTE_NODES = 8;
export const REMOTE_NODE_ID_PATTERN = /^sensor-(0[1-9]|[1-9][0-9])$/;

export const REGISTRY_SET_TOPIC = `weather/gateways/${GATEWAY_NODE_ID}/nodes/set`;
export const REGISTRY_STATE_TOPIC = `weather/gateways/${GATEWAY_NODE_ID}/nodes/state`;

export function isRemoteNodeId(nodeId) {
  return typeof nodeId === 'string' && REMOTE_NODE_ID_PATTERN.test(nodeId);
}

export function isNodeProfile(profile) {
  return NODE_PROFILES.has(profile);
}

export function profileForNode(nodeId, profile) {
  if (isNodeProfile(profile)) return profile;
  if (nodeId === GATEWAY_NODE_ID) return 'weather';
  return null;
}
