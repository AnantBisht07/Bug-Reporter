import { existsSync } from "node:fs"
import { dirname, resolve } from "node:path"
import { loadEnvFile } from "node:process"
import { fileURLToPath } from "node:url"

function findRepoEnvPath() {
  const currentDir = dirname(fileURLToPath(import.meta.url))
  const candidates = [
    resolve(currentDir, "../../../.env"),
    resolve(currentDir, "../../../../.env"),
    resolve(currentDir, "../../.env"),
    resolve(process.cwd(), ".env")
  ]

  return candidates.find((candidate) => existsSync(candidate))
}

const envPath = findRepoEnvPath()

if (envPath) {
  loadEnvFile(envPath)
}
