import { createInterface } from "node:readline";

const CANCEL = "\u0003";
const END = "\u0004";
const BACKSPACE = new Set(["\u007f", "\b"]);
const ENTER = new Set(["\r", "\n"]);

let lines = null;
let pending = [];
let waiting = [];
let ended = false;

function pipedLines() {
  if (lines) return;
  lines = createInterface({ input: process.stdin, terminal: false });
  lines.on("line", (line) => {
    const next = waiting.shift();
    if (next) next(line);
    else pending.push(line);
  });
  lines.on("close", () => {
    ended = true;
    for (const next of waiting.splice(0)) next(null);
  });
}

function readPipedLine() {
  pipedLines();
  if (pending.length > 0) return Promise.resolve(pending.shift());
  if (ended) return Promise.resolve(null);
  return new Promise((resolve) => waiting.push(resolve));
}

function readHiddenLine() {
  return new Promise((resolve) => {
    const input = process.stdin;
    let typed = "";
    const finish = (value) => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write("\n");
      resolve(value);
    };
    const onData = (chunk) => {
      for (const char of chunk.toString("utf8")) {
        if (char === CANCEL || char === END) return finish(null);
        if (ENTER.has(char)) return finish(typed);
        if (BACKSPACE.has(char)) typed = typed.slice(0, -1);
        else typed += char;
      }
    };
    input.setRawMode(true);
    input.resume();
    input.on("data", onData);
  });
}

export async function askHidden(question) {
  process.stderr.write(question);
  if (process.stdin.isTTY) return readHiddenLine();
  const line = await readPipedLine();
  process.stderr.write("\n");
  return line;
}

export function closePrompts() {
  lines?.close();
  lines = null;
  pending = [];
}
