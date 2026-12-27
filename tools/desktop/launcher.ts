/**
 * PVScale.exe — the entry point of the portable build.
 *
 * One executable, nothing to install: the Python runtime, the API's own sources and the built pages
 * travel inside it as a gzipped tarball. The first run unpacks that tarball into a user-writable
 * directory (`%LOCALAPPDATA%\PVScale\<build>`, or `~/.cache/PVScale/<build>` elsewhere), then starts
 * `api.desktop` on a loopback port and lets it open the browser. Later runs start straight from the
 * unpacked copy, so a double-click reaches the page in about a second.
 *
 * `tools/desktop/build.sh` writes `build-info.ts` beside this file and embeds `payload.tar.gz` into
 * the binary; nothing here is fetched at run time.
 */
import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join, resolve } from "node:path";

import payload from "./payload.tar.gz" with { type: "file" };
import { BUILD_ID, INTERPRETER, NAME, PORT, VERSION } from "./build-info.ts";

/** Where the unpacked runtime lives: a per-user cache, keyed by the build, so a new one is used. */
const dataRoot = (): string => {
  if (process.env.PVSCALE_HOME !== undefined && process.env.PVSCALE_HOME !== "") {
    return resolve(process.env.PVSCALE_HOME);
  }

  const base =
    process.platform === "win32"
      ? (process.env.LOCALAPPDATA ?? process.env.APPDATA ?? tmpdir())
      : (process.env.XDG_CACHE_HOME ?? join(homedir(), ".cache"));

  return join(base, NAME, BUILD_ID);
};

/** Runs once, before the server: the archive is unpacked beside its final name, then renamed. */
const unpack = async (into: string): Promise<void> => {
  const archive = new Bun.Archive(await Bun.file(payload).arrayBuffer());
  const staging = `${into}.unpacking`;

  await rm(staging, { recursive: true, force: true });
  await mkdir(staging, { recursive: true });

  // A first run interrupted halfway leaves `…​.unpacking` behind, never a half-filled runtime.
  const entries = await archive.extract(staging);

  await writeFile(join(staging, ".unpacked"), `${entries}\n`, "utf8");
  await rm(into, { recursive: true, force: true });
  await rename(staging, into);
};

const ready = (into: string): boolean => existsSync(join(into, ".unpacked"));

/** Prints the reason a start failed and, when double-clicked, keeps the window up long enough to read it. */
const fail = async (message: string): Promise<never> => {
  process.stderr.write(`\nPVScale n'a pas pu démarrer.\n\n${message}\n\n`);

  if (process.stdin.isTTY === true) {
    process.stdout.write("Appuyez sur Entrée pour fermer cette fenêtre.");
    await new Promise((done) => {
      process.stdin.once("data", done);
    });
  }

  process.exit(1);
};

const main = async (): Promise<number> => {
  const root = dataRoot();

  process.stdout.write(`PVScale ${VERSION} — préparation dans ${root}\n`);

  try {
    if (!ready(root)) {
      await unpack(root);
    }
  } catch (error) {
    await fail(
      `Le dépaquetage a échoué : ${String(error)}\n` +
        `Effacez le dossier ${root} et relancez PVScale.exe.`
    );
  }

  const python = join(root, INTERPRETER);

  if (!existsSync(python)) {
    await fail(`Le moteur Python manque dans ${root}. Effacez ce dossier et relancez PVScale.exe.`);
  }

  const server = spawn(
    python,
    [join(root, "app", "pvscale.py"), "--web", join(root, "web"), "--port", String(PORT), "--open"],
    {
      cwd: root,
      stdio: "inherit",
      env: {
        ...process.env,
        // The API package sits beside the entry script, so it is importable either way; the variable
        // is what makes it so on a distribution that has no `.pth` file to say it.
        PYTHONPATH: join(root, "app"),
        // French text on a Windows console is mojibake unless the child is told its encoding, and a
        // read-only runtime directory must not grow `__pycache__` it cannot write.
        PYTHONIOENCODING: "utf-8",
        PYTHONUTF8: "1",
        PYTHONDONTWRITEBYTECODE: "1",
      },
    }
  );

  // The server owns the window: closing it, or Ctrl+C, stops the child rather than orphaning it.
  for (const signal of ["SIGINT", "SIGTERM", "SIGBREAK"] as const) {
    try {
      process.on(signal, () => {
        server.kill();
      });
    } catch {
      // A signal this platform does not deliver is not a reason to refuse to start.
    }
  }

  return new Promise<number>((settle) => {
    server.on("error", (error) => {
      void fail(`Le moteur Python n'a pas pu être lancé : ${String(error)}`);
    });

    server.on("exit", (code) => {
      settle(code ?? 1);
    });
  });
};

process.exit(await main());
