import fs from "fs";
import path from "path";
import solc from "solc";

export interface CompiledContract {
  name: string;
  abi: unknown[];
  bytecode: `0x${string}`;
}

const CONTRACTS_SRC = path.resolve(process.cwd(), "contracts/src");
const OZ_ROOT = path.resolve(process.cwd(), "node_modules/@openzeppelin/contracts");
const ARTIFACTS_DIR = path.resolve(process.cwd(), "contracts/artifacts");

function resolveImport(importPath: string): { contents?: string; error?: string } {
  try {
    if (importPath.startsWith("@openzeppelin/contracts/")) {
      const rel = importPath.replace("@openzeppelin/contracts/", "");
      const full = path.join(OZ_ROOT, rel);
      return { contents: fs.readFileSync(full, "utf8") };
    }
    const localCandidate = path.join(CONTRACTS_SRC, importPath.replace(/^\.\//, ""));
    if (fs.existsSync(localCandidate)) {
      return { contents: fs.readFileSync(localCandidate, "utf8") };
    }
    return { error: `File not found: ${importPath}` };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export function compileVeriNasContracts(): Record<string, CompiledContract> {
  const files = ["VeriNasTestUSD.sol", "VeriNasPayments.sol", "VeriNasRegistry.sol"];
  const sources: Record<string, { content: string }> = {};

  for (const f of files) {
    const full = path.join(CONTRACTS_SRC, f);
    sources[f] = { content: fs.readFileSync(full, "utf8") };
  }

  const input = {
    language: "Solidity",
    sources,
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "paris",
      outputSelection: {
        "*": {
          "*": ["abi", "evm.bytecode.object"],
        },
      },
    },
  };

  const rawOutput = solc.compile(JSON.stringify(input), { import: resolveImport });
  const output = JSON.parse(rawOutput) as {
    errors?: Array<{ severity: string; formattedMessage: string }>;
    contracts?: Record<string, Record<string, { abi: unknown[]; evm: { bytecode: { object: string } } }>>;
  };

  const errors = (output.errors || []).filter((e) => e.severity === "error");
  const warnings = (output.errors || []).filter((e) => e.severity === "warning");

  if (warnings.length > 0) {
    for (const w of warnings) {
      console.warn(w.formattedMessage);
    }
  }

  if (errors.length > 0) {
    throw new Error(errors.map((e) => e.formattedMessage).join("\n"));
  }

  fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });
  const compiled: Record<string, CompiledContract> = {};

  for (const file of files) {
    const contractName = file.replace(".sol", "");
    const artifact = output.contracts?.[file]?.[contractName];
    if (!artifact || !artifact.evm?.bytecode?.object) {
      throw new Error(`Missing bytecode output for ${contractName}`);
    }
    const entry: CompiledContract = {
      name: contractName,
      abi: artifact.abi,
      bytecode: `0x${artifact.evm.bytecode.object}`,
    };
    compiled[contractName] = entry;
    fs.writeFileSync(
      path.join(ARTIFACTS_DIR, `${contractName}.json`),
      JSON.stringify(entry, null, 2),
      "utf8"
    );
  }

  return compiled;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const result = compileVeriNasContracts();
  for (const [name, c] of Object.entries(result)) {
    console.log(
      `✓ Compiled ${name}: ABI (${c.abi.length} entries), bytecode (${(c.bytecode.length - 2) / 2} bytes)`
    );
  }
}
