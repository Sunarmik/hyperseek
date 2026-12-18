/**
 * HyperSeek CLI Interface
 * Fast, user-friendly terminal commands for building, querying, and self-documenting.
 */

export { runCli, getPackageVersion, getPackageVersion as version, shouldUseColor } from "./cli/index.mjs";
export { printHelp } from "./cli/help.mjs";
export { formatTable, formatDetail } from "./cli/commands/search.mjs";
export { resolveNearestWorkspaceRoot } from "./cli/engine.mjs";
