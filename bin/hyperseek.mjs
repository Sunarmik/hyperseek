#!/usr/bin/env node
import { runCli } from "../src/cli.mjs";
import { appendEventLog } from "../src/event-log.mjs";

runCli().then((event) => {
  // Opt-in local event trace log (see src/event-log.mjs). Inactive unless HSEEK_TRACE or HSEEK_EVENT_LOG is set.
  const tracePath = process.env.HSEEK_TRACE || process.env.HSEEK_EVENT_LOG;
  if (event && event.command && tracePath) {
    appendEventLog(tracePath, event);
  }
}).catch((err) => {
  console.error("❌ Fatal Error:", err.message);
  process.exit(1);
});
