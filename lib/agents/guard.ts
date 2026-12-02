import type { EvidenceSet, Finding } from "./types";

const HASH = /0x[0-9a-fA-F]{64}/g;
const ADDR = /0x[0-9a-fA-F]{40}(?![0-9a-fA-F])/g;

export function buildEvidence(findings: Finding[], extra: { txHashes?: string[]; addresses?: string[] } = {}): EvidenceSet {
  const txHashes = new Set<string>((extra.txHashes ?? []).map((h) => h.toLowerCase()));
  const addresses = new Set<string>((extra.addresses ?? []).map((a) => a.toLowerCase()));
  for (const f of findings) {
    f.txHashes.forEach((h) => txHashes.add(h.toLowerCase()));
    f.addresses.forEach((a) => addresses.add(a.toLowerCase()));
  }
  return { txHashes, addresses };
}

/** Returns hashes/addresses mentioned in free text that are NOT in the evidence set (i.e. possibly invented). */
export function findUnsupportedRefs(text: string, ev: EvidenceSet): string[] {
  const bad: string[] = [];
  for (const h of text.match(HASH) ?? []) if (!ev.txHashes.has(h.toLowerCase())) bad.push(h);
  for (const a of text.match(ADDR) ?? []) if (!ev.addresses.has(a.toLowerCase())) bad.push(a);
  return bad;
}

/** Drops any model-written item that references a hash/address not present in the retrieved evidence. */
export function filterModelItems<T extends { text: string; txHashes?: string[]; addresses?: string[] }>(
  items: T[], ev: EvidenceSet): { kept: T[]; dropped: number } {
  const kept: T[] = [];
  let dropped = 0;
  for (const it of items) {
    const refs = [...(it.txHashes ?? []), ...(it.addresses ?? [])];
    const badStructured = (it.txHashes ?? []).some((h) => !ev.txHashes.has(h.toLowerCase())) ||
      (it.addresses ?? []).some((a) => !ev.addresses.has(a.toLowerCase()));
    if (badStructured || findUnsupportedRefs(it.text, ev).length || (refs.length === 0 && false)) { dropped++; continue; }
    kept.push(it);
  }
  return { kept, dropped };
}
