import { environment, LaunchType, LocalStorage, showHUD, showToast, Toast, updateCommandMetadata } from "@raycast/api";
import { spawn } from "node:child_process";
import { setTimeout } from "node:timers/promises";

const BINARY_PATH = "/Applications/BetterDisplay.app/Contents/MacOS/BetterDisplay";

export default async function main() {
  await run(environment.launchType);
}

async function run(launchType: LaunchType) {
  const previousState = await LocalStorage.getItem<State>("state");
  const currentState = await getCurrentState();

  if (previousState !== currentState) {
    await LocalStorage.setItem("state", currentState);
    await showHUD(`VG27AQ1A ${currentState.toLowerCase()}`);
    await updateCommandMetadata({ subtitle: capitalize(currentState) });
  }

  if (launchType == LaunchType.Background) return;

  if (currentState === State.Unavailable) return;

  const nextState = currentState === State.Connected ? State.Disconnected : State.Connected;
  await runBetterDisplayCommand([
    "set",
    "-n=VG27AQ1A",
    "-feature=ddc",
    "-vcp=inputSelect",
    `-value=${nextState === State.Connected ? 17 : 15}`,
  ]);
  await showToast({
    title: `${nextState === State.Connected ? "Connecting VG27AQ1A..." : "Disconnecting VG27AQ1A..."}`,
    style: Toast.Style.Animated,
  });

  await setTimeout(1000);

  await run(LaunchType.Background);
}

const State = {
  Unavailable: "UNAVAILABLE",
  Connected: "CONNECTED",
  Disconnected: "DISCONNECTED",
} as const;

type State = (typeof State)[keyof typeof State];

async function runShellScript(command: string, args: string[]) {
  return new Promise<string>((resolve) => {
    let output = "";
    const process = spawn(command, args);
    process.stdout.on("data", (data) => (output += data));
    process.stderr.on("data", (data) => (output += data));
    process.on("close", () => resolve(output));
  });
}

async function runBetterDisplayCommand(args: string[]) {
  const output = await runShellScript(BINARY_PATH, args);
  return output.trim();
}

async function getCurrentState(): Promise<State> {
  const result = await tryUntil(
    () => runBetterDisplayCommand(["get", "-n=VG27AQ1A", "-feature=ddc", "-vcp=inputSelect", "-value"]),
    (result) => /^\d+$/.test(result),
    "Failed to get display's input source via BetterDisplay CLI",
  );

  if (!result) return State.Unavailable;
  if (result === "17") return State.Connected;
  return State.Disconnected;
}

async function tryUntil<T>(
  fn: () => Promise<T>,
  condition: (result: T) => boolean,
  errorMessage: string,
): Promise<T | null> {
  let retries = 0;
  let result = await fn();
  while (!condition(result) && retries < 5) {
    await setTimeout(1000);
    result = await fn();
    retries++;
  }
  if (retries >= 5 && !condition(result)) {
    await showToast({
      title: errorMessage,
      style: Toast.Style.Failure,
    });
    return null;
  }
  return result;
}

function capitalize(string: string): string {
  return string.charAt(0).toUpperCase() + string.slice(1).toLowerCase();
}
