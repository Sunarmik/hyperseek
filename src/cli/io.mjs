/**
 * CLI I/O abstraction providing injectable streams and terminal color control.
 */
import { format } from "node:util";

export function shouldUseColor(env = process.env, isTTY = Boolean(process.stdout?.isTTY)) {
  if (env?.NO_COLOR) return false;
  if (env?.FORCE_COLOR && env.FORCE_COLOR !== "0") return true;
  return Boolean(isTTY);
}

export function createIo({ stdout, stderr, env = process.env } = {}) {
  const isCustomOut = Boolean(stdout);
  const isCustomErr = Boolean(stderr);
  const outStream = stdout ?? process.stdout;
  const errStream = stderr ?? process.stderr;
  return {
    stdout: outStream,
    stderr: errStream,
    color: shouldUseColor(env, Boolean(outStream?.isTTY)),
    isTTY: Boolean(outStream?.isTTY),
    log: (...args) => (isCustomOut ? outStream.write(format(...args) + "\n") : console.log(...args)),
    error: (...args) => (isCustomErr ? errStream.write(format(...args) + "\n") : console.error(...args)),
    write: (text) => text != null && outStream.write(String(text)),
    writeError: (text) => text != null && errStream.write(String(text)),
  };
}
